
import "dotenv/config";
import express from "express";
import cors from "cors";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client";

const app = express();
const PORT = process.env.PORT || 5000;

const prisma = new PrismaClient();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : undefined,
});

app.use(cors());
app.use(express.json());

// Health check
app.get("/health", (_req, res) => {
  res.json({
    status: "OK",
    message: "StockRoom API is running!",
  });
});

// Database health check
app.get("/db-health", async (_req, res) => {
  try {
    const result = await pool.query("SELECT NOW() AS database_time");

    res.json({
      status: "OK",
      message: "PostgreSQL connected successfully!",
      databaseTime: result.rows[0].database_time,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "ERROR",
      message: "Database connection failed",
    });
  }
});

// Team login - staging demonstration
app.post("/login", (req, res) => {
  const { username, password } = req.body;

  const teamUsername = process.env.TEAM_USERNAME;
  const teamPassword = process.env.TEAM_PASSWORD;

  if (!teamUsername || !teamPassword) {
    return res.status(503).json({
      message: "Team login credentials are not configured.",
    });
  }

  if (username === teamUsername && password === teamPassword) {
    return res.json({
      status: "OK",
      message: "Login successful!",
    });
  }

  return res.status(401).json({
    status: "ERROR",
    message: "Invalid username or password.",
  });
});

// Get inventory from PostgreSQL
app.get("/inventory", async (_req, res) => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory (
        id SERIAL PRIMARY KEY,
        item_name VARCHAR(100) NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0,
        location VARCHAR(100) NOT NULL
      )
    `);

    const count = await pool.query("SELECT COUNT(*) FROM inventory");

    if (Number(count.rows[0].count) === 0) {
      await pool.query(`
        INSERT INTO inventory (item_name, quantity, location)
        VALUES
          ('Samsung Galaxy', 25, 'Warehouse A'),
          ('iPhone 15', 15, 'Warehouse B'),
          ('OnePlus Nord', 30, 'Warehouse A')
      `);
    }

    const result = await pool.query(
      "SELECT * FROM inventory ORDER BY id"
    );

    res.json({
      status: "OK",
      inventory: result.rows,
    });
  } catch (error) {
    console.error("Inventory error:", error);

    res.status(500).json({
      status: "ERROR",
      message: "Unable to retrieve inventory.",
    });
  }
});

// Create a new transfer (initial status: DRAFT)
app.post("/transfers", async (req, res) => {
  try {
    const {
      itemName,
      quantity,
      sourceWarehouse,
      destination,
    } = req.body;

    if (
      typeof itemName !== "string" ||
      !itemName.trim() ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      typeof sourceWarehouse !== "string" ||
      !sourceWarehouse.trim() ||
      typeof destination !== "string" ||
      !destination.trim()
    ) {
      return res.status(400).json({
        status: "ERROR",
        message: "Provide a valid itemName, positive quantity, sourceWarehouse and destination.",
      });
    }

    if (sourceWarehouse.trim() === destination.trim()) {
      return res.status(400).json({
        status: "ERROR",
        message: "Source and destination warehouses must be different.",
      });
    }

    const transfer = await prisma.transfer.create({
      data: {
        itemName: itemName.trim(),
        quantity,
        sourceWarehouse: sourceWarehouse.trim(),
        destination: destination.trim(),
      },
    });

    return res.status(201).json({
      status: "OK",
      message: "Transfer created successfully.",
      transfer,
    });
  } catch (error) {
    console.error("Create transfer error:", error);

    return res.status(500).json({
      status: "ERROR",
      message: "Unable to create transfer.",
    });
  }
});

// Get all transfers and calculate stock in transit
app.get("/transfers", async (_req, res) => {
  try {
    const transfers = await prisma.transfer.findMany({
      orderBy: {
        createdAt: "desc",
      },
    });

    const transit = await prisma.transfer.aggregate({
      where: {
        status: "DISPATCHED",
      },
      _sum: {
        quantity: true,
      },
    });

    const stockInTransit = transit._sum.quantity ?? 0;

    return res.json({
      status: "OK",
      totalTransfers: transfers.length,
      stockInTransit,
      transfers,
    });
  } catch (error) {
    console.error("Get transfers error:", error);

    return res.status(500).json({
      status: "ERROR",
      message: "Unable to retrieve transfers.",
    });
  }
});

// Dispatch a transfer: DRAFT -> DISPATCHED
app.patch("/transfers/:id/dispatch", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: "ERROR",
        message: "Invalid transfer ID.",
      });
    }

    const result = await prisma.transfer.updateMany({
      where: {
        id,
        status: "DRAFT",
      },
      data: {
        status: "DISPATCHED",
      },
    });

    if (result.count === 0) {
      const existing = await prisma.transfer.findUnique({
        where: { id },
      });

      if (!existing) {
        return res.status(404).json({
          status: "ERROR",
          message: "Transfer not found.",
        });
      }

      return res.status(400).json({
        status: "ERROR",
        message: `Cannot dispatch a transfer with status ${existing.status}.`,
      });
    }

    const transfer = await prisma.transfer.findUnique({
      where: { id },
    });

    const transit = await prisma.transfer.aggregate({
      where: { status: "DISPATCHED" },
      _sum: { quantity: true },
    });

    return res.json({
      status: "OK",
      message: "Transfer dispatched successfully.",
      transfer,
      stockInTransit: transit._sum.quantity ?? 0,
    });
  } catch (error) {
    console.error("Dispatch transfer error:", error);

    return res.status(500).json({
      status: "ERROR",
      message: "Unable to dispatch transfer.",
    });
  }
});

// Receive a transfer: DISPATCHED -> RECEIVED
app.patch("/transfers/:id/receive", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: "ERROR",
        message: "Invalid transfer ID.",
      });
    }

    const result = await prisma.transfer.updateMany({
      where: {
        id,
        status: "DISPATCHED",
      },
      data: {
        status: "RECEIVED",
      },
    });

    if (result.count === 0) {
      const existing = await prisma.transfer.findUnique({
        where: { id },
      });

      if (!existing) {
        return res.status(404).json({
          status: "ERROR",
          message: "Transfer not found.",
        });
      }

      return res.status(400).json({
        status: "ERROR",
        message: `Cannot receive a transfer with status ${existing.status}. Dispatch it first.`,
      });
    }

    const transfer = await prisma.transfer.findUnique({
      where: { id },
    });

    const transit = await prisma.transfer.aggregate({
      where: { status: "DISPATCHED" },
      _sum: { quantity: true },
    });

    return res.json({
      status: "OK",
      message: "Transfer received successfully.",
      transfer,
      stockInTransit: transit._sum.quantity ?? 0,
    });
  } catch (error) {
    console.error("Receive transfer error:", error);

    return res.status(500).json({
      status: "ERROR",
      message: "Unable to receive transfer.",
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`StockRoom API running on port ${PORT}`);
});

