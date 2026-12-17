
const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");
const path = require("node:path");
const { allowedDomains, classifyQuestion, scopeMessage, localReply } = require("./services/scopeGuard");
const { createClassificationCache } = require("./services/classificationCache");
const { createSearchBudget } = require("./services/searchBudget");
const { sanitizeQuestion } = require("./utils/privacyFilter");
const { searchLegalSources } = require("./services/legalSearch");
const { extractEvidence } = require("./services/evidenceExtractor");
const { buildAnswer } = require("./services/answerBuilder");

const app = express();
app.locals.cachedClassification = createClassificationCache();

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "LegalAssist AI server is running",
  });
});

const verificationUnavailable = "כרגע אין באפשרותי לאמת את המידע המשפטי באמצעות המקורות המאושרים. כדי להימנע מהטעיה, איני יכול לספק תשובה משפטית מהימנה בשלב זה.";

// Temporary 502 diagnostics. Never serialize SDK objects or free-form text.
function logOpenAIFailure({ error, response }) {
  const details = {};
  const failure = error ?? response?.error;
  const requestId = error?.requestID ?? response?._request_id;
  const className = error?.constructor?.name;
  if (typeof className === "string" && /^[A-Z][a-zA-Z]{0,48}Error$|^Error$/.test(className)) {
    details.errorClass = className;
  }
  if (Number.isInteger(error?.status) && error.status >= 100 && error.status <= 599) {
    details.status = error.status;
  }
  if (typeof requestId === "string" && /^req_[a-zA-Z0-9_-]{1,96}$/.test(requestId)) {
    details.requestId = requestId;
  }
  for (const [key, value] of Object.entries({
    code: failure?.code,
    type: failure?.type,
    responseStatus: response?.status,
    incompleteReason: response?.incomplete_details?.reason,
  })) {
    if (typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value)) {
      details[key] = value;
    }
  }
  console.error(details);
}

app.post("/api/ask", async (req, res) => {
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

  const sanitizedQuestion = sanitizeQuestion(question);
  if (!sanitizedQuestion) {
    return res.status(400).json({ error: "Question must be a non-empty string." });
  }
  const reply = localReply(sanitizedQuestion);
  if (reply) return res.json({ success: true, domain: trimmedDomain, answer: reply });

  const { openai, model, cachedClassification, searchBudget } = req.app.locals;
  if (!openai || !model) {
    return res.status(503).json({ error: "שירות המענה אינו זמין כרגע." });
  }

  let classification;
  try {
    classification = await cachedClassification(model, trimmedDomain, sanitizedQuestion,
      () => classifyQuestion(openai, model, trimmedDomain, sanitizedQuestion));
    if (classification !== "IN_SCOPE") {
      const answer = scopeMessage(classification, trimmedDomain);
      if (!answer) {
        return res.status(502).json({ error: "לא ניתן לסווג את השאלה כרגע. נסו שוב." });
      }
      return res.json({ success: true, domain: trimmedDomain, answer });
    }

    if (!searchBudget?.reserve()) {
      return res.json({ success: true, domain: trimmedDomain, answer: verificationUnavailable,
        answerStatus: "UNAVAILABLE", sources: [] });
    }
    const sources = await searchLegalSources(
      openai, req.app.locals.searchModel || model, trimmedDomain, sanitizedQuestion
    );
    const evidence = await extractEvidence(sources, trimmedDomain, req.app.locals.fetchDocument);
    const result = await buildAnswer(openai, model, trimmedDomain, sanitizedQuestion, evidence);

    return res.json({
      success: true,
      domain: trimmedDomain,
      ...result,
    });
  } catch (error) {
    if (error instanceof OpenAI.RateLimitError || error.status === 429) {
      return res.status(429).json({ error: "יש עומס על השירות. נסו שוב מאוחר יותר." });
    }
    if (error instanceof OpenAI.APIConnectionTimeoutError ||
        error.status === 408 || error.status === 504) {
      return res.status(504).json({ error: "זמן ההמתנה לתשובה הסתיים. נסו שוב." });
    }
    if (classification === "IN_SCOPE") logOpenAIFailure({ error });
    return res.status(502).json({ error: "שירות המענה נתקל בשגיאה. נסו שוב מאוחר יותר." });
  }
});

if (require.main === module) {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
  const port = process.env.PORT || 3001;
  app.locals.searchBudget = createSearchBudget({
    enabled: process.env.WEB_SEARCH_ENABLED,
    limit: process.env.WEB_SEARCH_DAILY_LIMIT,
  });
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim();
  if (apiKey && model) {
    app.locals.model = model;
    app.locals.searchModel = process.env.OPENAI_SEARCH_MODEL?.trim() || model;
    app.locals.openai = new OpenAI({ apiKey, timeout: 30000, maxRetries: 0, logLevel: "off" });
  }
  app.listen(port, () => {
    console.log(`LegalAssist AI server running on port ${port}`);
  });
}

module.exports = app;
