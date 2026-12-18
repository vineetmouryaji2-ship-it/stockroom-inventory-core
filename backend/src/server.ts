
import express from "express";
import cors from "cors";
import { Pool } from "pg";

const app = express();
const PORT = process.env.PORT || 5000;

// PostgreSQL connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

app.use(cors());
app.use(express.json());

// Backend health check
app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "OK",
    message: "StockRoom API is running successfully!",
  });
});

// Database health check
app.get("/db-health", async (_req, res) => {
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({
      status: "ERROR",
      message: "Database URL is not configured",
    });
  }

  try {
    const result = await pool.query("SELECT NOW() AS database_time");

    res.status(200).json({
      status: "OK",
      message: "PostgreSQL connected successfully!",
      databaseTime: result.rows[0].database_time,
    });
  } catch (error) {
    console.error("Database connection failed:", error);

    res.status(500).json({
      status: "ERROR",
      message: "Database connection failed",
    });
  }
});

app.listen(PORT, () => {
  console.log(`StockRoom API running on port ${PORT}`);
});

