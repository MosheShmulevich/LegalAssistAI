
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "LegalAssist AI server is running",
  });
});

app.listen(PORT, () => {
  console.log(`LegalAssist AI server running on port ${PORT}`);
});
