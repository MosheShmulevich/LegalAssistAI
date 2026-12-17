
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

const allowedDomains = ["הוצאה לפועל", "דיני תעבורה"];

app.post("/api/ask", (req, res) => {
  const { domain, question } = req.body ?? {};

  if (typeof domain !== "string" || !domain.trim()) {
    return res.status(400).json({ error: "Domain must be a non-empty string." });
  }

  const trimmedDomain = domain.trim();
  if (!allowedDomains.includes(trimmedDomain)) {
    return res.status(400).json({ error: "Unsupported legal domain." });
  }

  if (typeof question !== "string" || !question.trim()) {
    return res.status(400).json({ error: "Question must be a non-empty string." });
  }

  res.json({
    success: true,
    domain: trimmedDomain,
    answer: "This is a temporary test response.",
  });
});

app.listen(PORT, () => {
  console.log(`LegalAssist AI server running on port ${PORT}`);
});
