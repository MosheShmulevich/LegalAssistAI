const test = require("node:test");
const assert = require("node:assert/strict");
const { verifyClaims } = require("../services/evidenceVerifier");
const { extractEvidence } = require("../services/evidenceExtractor");

// Synthetic statements only. No external documents or API clients.
const domain = "דיני תעבורה";
const general = "ניתן להגיש את טופס הבדיקה באופן מקוון.";
const official = {
  url: "https://www.gov.il/he/service/test",
  publisher: "משטרת ישראל", sourceType: "OFFICIAL",
};
const supporting = {
  url: "https://www.kolzchut.org.il/he/test",
  publisher: "כל זכות", sourceType: "SUPPORTING",
};
function doc(text = general, source = official, id = "S1") {
  return { ...source, id, passages: [{ text, heading: "" }] };
}
function claim(text = general, type = "GENERAL") {
  return { text, type, sourceIds: ["S1"], supportingQuote: text };
}
function check(candidate, documents = [doc()]) {
  return verifyClaims(domain, documents, [candidate])[0];
}

test("checks individual claims against extracted HTML without trusting citation titles", async () => {
  const pages = await extractEvidence([official], domain, async () => new Response(
    `<title>בדיקה | משטרת ישראל</title><main><p>${general}</p></main>`,
    { headers: { "content-type": "text/html" } }
  ));
  assert.deepEqual(verifyClaims(domain, pages, [claim(), claim("ציטוט שלא הופיע במסמך")]), [
    { status: "SUPPORTED", sourceIds: ["S1"] },
    { status: "UNVERIFIED", reason: "QUOTE_MISMATCH" },
  ]);
  assert.equal(pages[0].status, "UNVERIFIED");
});

test("accepts a full general passage from a supporting source", () => {
  assert.equal(check(claim(), [doc(general, supporting)]).status, "SUPPORTED");
});

for (const [name, candidate, documents, reason] of [
  ["unknown ID", { ...claim(), sourceIds: ["S99"] }, [doc()], "UNKNOWN_SOURCE"],
  ["mixed fake ID", { ...claim(), sourceIds: ["S1", "S2"] }, [doc()], "UNKNOWN_SOURCE"],
  ["duplicate IDs", claim(), [doc(), doc()], "INVALID_EVIDENCE"],
  ["URL alone", claim(), [{ ...official, id: "S1" }], "INVALID_EVIDENCE"],
  ["unapproved URL", claim(), [{ ...doc(), url: "https://gov.il.fake.org" }], "INVALID_EVIDENCE"],
  ["invented citation", { ...claim(), url: official.url }, [doc()], "INVALID_CLAIM"],
  ["invented quote", { ...claim(), supportingQuote: "ציטוט מומצא" }, [doc()], "QUOTE_MISMATCH"],
  ["changed wording", { ...claim(), text: "חובה להגיש את הטופס" }, [doc()], "CLAIM_MISMATCH"],
  ["wrong domain publisher", claim(), [{ ...doc(), publisher: "רשות האכיפה והגבייה" }], "INVALID_EVIDENCE"],
  ["forged authority", claim(), [{ ...doc(general, supporting), sourceType: "OFFICIAL" }], "INVALID_EVIDENCE"],
  ["missing quote in second source", { ...claim(), sourceIds: ["S1", "S2"] },
    [doc(), doc("תוכן אחר במסמך נוסף", supporting, "S2")], "QUOTE_MISMATCH"],
  ["null claim", null, [doc()], "INVALID_CLAIM"],
]) {
  test("rejects " + name, () => {
    assert.deepEqual(check(candidate, documents), { status: "UNVERIFIED", reason });
  });
}

for (const [text, type] of [
  ["יש להגיש את טופס הדוגמה תוך 17 ימים.", "DEADLINE"],
  ["קנס הבדיקה הוא 321 שקלים.", "FINE"],
  ["עונש הדוגמה כולל פסילת רישיון.", "PENALTY"],
  ["סעיף 123 בחוק לדוגמה חל על המקרה.", "STATUTE"],
]) {
  test(type + " requires official evidence even when mislabeled", () => {
    for (const label of [type, "GENERAL"]) {
      assert.equal(check(claim(text, label), [doc(text, supporting)]).reason, "OFFICIAL_SOURCE_REQUIRED");
      assert.equal(check(claim(text, label), [doc(text)]).reason, "CURRENT_APPLICABILITY_UNKNOWN");
      assert.equal(check(claim(text, label)).reason, "QUOTE_MISMATCH");
    }
  });
}

test("judicial page and court references cannot authenticate a decision", () => {
  const judicial = { url: "https://court.gov.il/test", sourceType: "JUDICIAL", publisher: "הרשות השופטת" };
  const text = "בית המשפט קיבל את בקשת הדוגמה.";
  for (const publisher of [judicial, official, supporting]) {
    assert.equal(check(claim(text), [doc(text, publisher)]).reason, "DECISION_NOT_AUTHENTICATED");
  }
  assert.equal(check(claim(general, "COURT_DECISION"), [doc(general, judicial)]).status, "UNVERIFIED");
});

for (const [first, second] of [
  [general, "לא ניתן להגיש את טופס הבדיקה באופן מקוון."],
  ["מותר לשלוח את המסמך.", "אסור לשלוח את המסמך."],
  ["המועד הוא 14 ימים.", "המועד הוא 21 ימים."],
  ["קנס הבדיקה הוא 300 שקלים.", "קנס הבדיקה הוא 400 שקלים."],
]) {
  test("withholds conflicting passages: " + first, () => {
    assert.equal(check(claim(first), [doc(first), doc(second, supporting, "S2")]).reason, "CONTRADICTORY");
  });
}

test("rejects uncertain or archived material and checks sensitive headings", () => {
  assert.equal(check(claim(), [{ ...doc(), title: "ארכיון" }]).reason, "UNCERTAIN_CONTEXT");
  const question = "האם ניתן להגיש את הטופס?";
  assert.equal(check(claim(question), [doc(question)]).reason, "UNCERTAIN_CONTEXT");
  const source = doc(general, supporting);
  source.passages[0].heading = "תשלום קנסות";
  assert.equal(check(claim(), [source]).reason, "OFFICIAL_SOURCE_REQUIRED");
});

test("rejects omitted conditions within a passage, adjacent text or heading", () => {
  const conditional = "אם התקבל אישור, " + general;
  assert.equal(check(claim(), [doc(conditional)]).status, "UNVERIFIED");
  assert.equal(check(claim(), [doc(), doc(conditional, supporting, "S2")]).reason, "MISSING_CONTEXT");
  const page = doc();
  page.passages[0].heading = "בכפוף לקבלת אישור";
  assert.equal(check(claim(), [page]).reason, "MISSING_CONTEXT");
  page.passages[0].heading = "";
  page.passages.push({ heading: "", text: "זאת בתנאי שהתקבל אישור מראש." });
  assert.equal(check(claim(), [page]).reason, "MISSING_CONTEXT");
});
