
import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "OK",
    message: "StockRoom API is running successfully!"
  });
});

app.listen(PORT, () => {
  console.log(`StockRoom API running on port ${PORT}`);
});
