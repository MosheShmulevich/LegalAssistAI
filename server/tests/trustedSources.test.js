const test = require("node:test");
const assert = require("node:assert/strict");
const { isTrustedSource } = require("../config/trustedSources");

for (const domain of ["הוצאה לפועל", "דיני תעבורה"]) {
  test(domain + " permits only approved public hosts and www aliases", () => {
    for (const host of ["gov.il", "court.gov.il", "kolzchut.org.il"]) {
      assert.ok(isTrustedSource("https://" + host + "/he/מידע", domain));
      assert.ok(isTrustedSource("https://WWW." + host + ":443/service", domain));
    }
  });
  test(domain + " rejects unapproved and deceptive URLs", () => {
    for (const url of [
      "https://example.org/gov.il", "https://gov.il.example.org",
      "https://fakegov.il", "https://other.court.gov.il", "https://x.kolzchut.org.il",
      "https://gov.il@evil.example", "https://evil.example@gov.il",
      "https://gov.il:8080", "http://gov.il", "javascript:alert(1)",
      "https://gоv.il", "https://gov%2eil", "https://gov.il\\@evil.example",
      "https://gov.il.", "//gov.il", null, {},
    ]) assert.equal(isTrustedSource(url, domain), false, String(url));
  });
}

test("unknown legal domain has no trusted sources", () => {
  assert.equal(isTrustedSource("https://gov.il", "other"), false);
});
