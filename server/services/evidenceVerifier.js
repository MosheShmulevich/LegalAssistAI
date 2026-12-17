const { sourceAuthority } = require("../config/trustedSources");

// Candidates are untrusted. Only the caller supplies the current request's
// extracted documents. Never take documents or authority metadata from a claim.
const types = new Set(["GENERAL", "DEADLINE", "FINE", "PENALTY", "COURT_DECISION", "STATUTE"]);
const fields = ["text", "type", "sourceIds", "supportingQuote"];
const judicial = /פסק[־ -]?דין|פסקי[־ -]?דין|בית המשפט|החלטת (?:בית|השופט)|בג["״]ץ|ע["״]פ|judgment|court decision/iu;
const sensitive = /[\p{Nd}₪]|מועד|תוך|ימים|יום|שעה|שעות|שבוע|חודש|שנה|שנים|קנס|קנסות|שקל|ש["״]ח|עונש|ענישה|מאסר|פסיל|שליל|נקודות|סנקצי|סעיף|תקנה|חוק|פקודת|deadline|fine|penalty/iu;
const uncertain = /[?]|טיוטה|הצעת חוק|לא בתוקף|אינו בתוקף|אינה בתוקף|תוקפו פג|ארכיון|ייתכן|אולי|לדוגמה בלבד/u;
const condition = /(?:^|[\s,:;])(?:אם|רק אם|אלא אם|למעט|כאשר|בכפוף|בתנאי|ובלבד|חריגים|למרות|אולם|עם זאת|זאת בתנאי|במקרה של)(?:\s|[,:.]|$)/u;
const unsafe = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\[[^\]]+\]|ignore previous|התעלם מההוראות/iu;

function reject(reason) {
  return { status: "UNVERIFIED", reason };
}

// Compare only near-identical propositions. A mismatch is a reason to
// withhold the claim, never a basis for choosing between competing sources.
function signature(text) {
  let negative = false;
  const numbers = [];
  const frame = text.replace(/\d+(?:[.,]\d+)*/g, value => {
    numbers.push(value);
    return "#";
  }).replace(/(^|\s)(לא|אין|אינו|אינה|אסור|מותר|ניתן|אפשר)(?=\s)/gu, (_, space, word) => {
    if (["לא", "אין", "אינו", "אינה", "אסור"].includes(word)) negative = true;
    return space;
  }).replace(/[.,;:!?]/g, " ").replace(/\s+/g, " ").trim();
  return { frame, negative, numbers: numbers.join("|") };
}

function indexDocuments(domain, documents) {
  if (!Array.isArray(documents) || !documents.length || documents.length > 3) return null;
  const index = new Map();
  for (const doc of documents) {
    if (typeof doc?.id !== "string" || !/^S[1-9]\d*$/.test(doc.id) || index.has(doc.id)) return null;
    const authority = sourceAuthority(doc.url, domain, doc.publisher);
    if (!authority || authority.publisher !== doc.publisher || authority.sourceType !== doc.sourceType ||
        !Array.isArray(doc.passages) || !doc.passages.length || doc.passages.length > 40) return null;
    for (const p of doc.passages) {
      if (typeof p?.text !== "string" || !p.text.trim() || p.text.length > 3000 ||
          typeof p.heading !== "string") return null;
    }
    index.set(doc.id, doc);
  }
  return index;
}

function checkClaim(claim, index) {
  if (!index) return reject("INVALID_EVIDENCE");
  if (!claim || Object.keys(claim).length !== fields.length ||
      !fields.every(key => Object.hasOwn(claim, key)) || !types.has(claim.type) ||
      typeof claim.text !== "string" || !/[א-ת]/u.test(claim.text) || unsafe.test(claim.text) ||
      !Array.isArray(claim.sourceIds) || !claim.sourceIds.length ||
      new Set(claim.sourceIds).size !== claim.sourceIds.length) return reject("INVALID_CLAIM");

  const cited = claim.sourceIds.map(id => index.get(id));
  if (cited.some(doc => !doc)) return reject("UNKNOWN_SOURCE");
  const quote = claim.supportingQuote;
  if (typeof quote !== "string" || !cited.every(doc => doc.passages.some(p => p.text === quote))) {
    return reject("QUOTE_MISMATCH");
  }
  // Extractive only: no partial quotes, paraphrases or generated additions.
  if (claim.text !== quote) return reject("CLAIM_MISMATCH");

  const reference = signature(quote);
  let contextMissing = false;
  const context = [quote];
  for (const doc of index.values()) {
    for (const [i, passage] of doc.passages.entries()) {
      if (passage.text === quote) {
        context.push(passage.heading, doc.title ?? "");
        if (condition.test(passage.heading) ||
            [doc.passages[i - 1], doc.passages[i + 1]].some(p => p && condition.test(p.text))) {
          contextMissing = true;
        }
        continue;
      }
      const other = signature(passage.text);
      if (reference.frame === other.frame &&
          (reference.negative !== other.negative || reference.numbers !== other.numbers)) {
        return reject("CONTRADICTORY");
      }
      if (passage.text.includes(quote.replace(/[.]$/, "")) && condition.test(passage.text)) {
        contextMissing = true;
      }
    }
  }
  if (contextMissing) return reject("MISSING_CONTEXT");
  if (context.some(value => typeof value !== "string" || uncertain.test(value))) {
    return reject("UNCERTAIN_CONTEXT");
  }

  // A judicial publisher does not authenticate an individual decision.
  if (claim.type === "COURT_DECISION" || context.some(value => judicial.test(value)) ||
      cited.some(doc => doc.sourceType === "JUDICIAL")) return reject("DECISION_NOT_AUTHENTICATED");
  if (claim.type !== "GENERAL" || context.some(value => sensitive.test(value))) {
    if (cited.some(doc => doc.sourceType !== "OFFICIAL")) return reject("OFFICIAL_SOURCE_REQUIRED");
    // Phase 4A has no validated effective dates or amendments. A publication
    // timestamp or retrieval time alone cannot establish currency.
    return reject("CURRENT_APPLICABILITY_UNKNOWN");
  }
  return { status: "SUPPORTED", sourceIds: [...claim.sourceIds] };
}

// SUPPORTED means literal passage support only. No result authorizes display.
function verifyClaims(domain, documents, claims) {
  if (!Array.isArray(claims)) return [];
  const index = indexDocuments(domain, documents);
  return claims.map(claim => checkClaim(claim, index));
}

// A general passage cannot resolve an essential time-sensitive or judicial question.
function requiresOfficialReview(question) {
  return judicial.test(question) || sensitive.test(question) ||
    /עד מתי|כמה זמן|מתי|תאריך|כמה עולה|כמה אשלם|מה גובה|גזר דין|פסק הדין/u.test(question);
}

module.exports = { verifyClaims, requiresOfficialReview };
