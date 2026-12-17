const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeQuestion } = require("../utils/privacyFilter");

for (const [text, expected] of [
  ["ת״ז 123456782", "ת״ז [מזהה]"],
  ["תעודת זהות: 12345678", "תעודת זהות: [מזהה]"],
  ["עיקול 123456782", "עיקול [מזהה]"],
  ["פנייה ל-test+case@example.org.", "פנייה ל-[דוא״ל]."],
  ["050-123-4567", "[טלפון]"],
  ["+972 50 123 4567", "[טלפון]"],
  ["(02) 1234567", "[טלפון]"],
  ["חשבון הבנק שלי: 123-456789", "חשבון הבנק שלי: [חשבון]"],
  ["מספר חשבון 123456", "מספר חשבון [חשבון]"],
  ["מספר רכב: 1234567", "מספר רכב: [רישוי]"],
  ["12-345-67, 123-45-678", "[רישוי], [רישוי]"],
  ["050\u200f1234567", "[טלפון]"],
]) {
  test("redaction: " + text, () => {
    assert.equal(sanitizeQuestion(text), expected);
    assert.equal(sanitizeQuestion(expected), expected);
  });
}

test("preserves legal numbers and context", () => {
  const question = "בתיק 12345-01-24 הוטל קנס של 1500 ש״ח ביום 12/01/2024. האם יש 30 ימים?";
  assert.equal(sanitizeQuestion(question), question);
});
