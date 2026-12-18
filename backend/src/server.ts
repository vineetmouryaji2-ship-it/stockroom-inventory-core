
import express from "express";
import cors from "cors";
import { Pool } from "pg";

const app = express();
const PORT = process.env.PORT || 5000;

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
  res.json({ status: "OK", message: "StockRoom API is running!" });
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
    res.status(500).json({ status: "ERROR", message: "Database connection failed" });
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

app.listen(PORT, () => {
  console.log(`StockRoom API running on port ${PORT}`);
});
