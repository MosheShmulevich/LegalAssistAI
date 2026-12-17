const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createSearchBudget } = require("../services/searchBudget");
const { createClassificationCache } = require("../services/classificationCache");

function temporaryFile(t) {
  const directory = mkdtempSync(join(tmpdir(), "legal-budget-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, "budget.sqlite");
}

test("disabled or invalid configuration never opens the database", (t) => {
  const file = temporaryFile(t);
  for (const [enabled, limit] of [
    [undefined, "5"], ["false", "5"], ["yes", "5"], ["true", undefined],
    ["true", "0"], ["true", "-1"], ["true", "1.5"], ["true", "20x"],
    ["true", "9007199254740992"],
  ]) assert.equal(createSearchBudget({ enabled, limit, file }).reserve(), false);
  assert.equal(existsSync(file), false);
});

test("storage failure denies searches", (t) => {
  const file = join(temporaryFile(t), "missing", "budget.sqlite");
  assert.equal(createSearchBudget({ enabled: "true", limit: "10", file }).reserve(), false);
});

for (const midnight of ["2026-01-12T22:00:00Z", "2026-07-12T21:00:00Z"]) {
  test("shared quota resets at Israeli midnight " + midnight, (t) => {
    let time = Date.parse(midnight) - 1;
    const options = { enabled: "true", limit: "2", file: temporaryFile(t), now: () => new Date(time) };
    const a = createSearchBudget(options);
    const b = createSearchBudget(options);
    assert.equal(a.reserve(), true);
    assert.equal(b.reserve(), true);
    assert.equal(a.reserve(), false);
    time++;
    assert.equal(b.reserve(), true);
    assert.equal(a.reserve(), true);
    assert.equal(b.reserve(), false);
  });
}

test("classification expires at 24 hours without sliding on reads", async () => {
  let time = 0;
  const cache = createClassificationCache({ now: () => time });
  const check = (label) => cache("model", "domain", "question", () => label);
  assert.equal(await check("IN_SCOPE"), "IN_SCOPE");
  time = 86400000 - 1;
  assert.equal(await check("AMBIGUOUS"), "IN_SCOPE");
  time++;
  assert.equal(await check("AMBIGUOUS"), "AMBIGUOUS");
});

test("bounded cache evicts oldest and does not retain errors", async () => {
  const cache = createClassificationCache({ capacity: 2 });
  const check = (question, label) => cache("model", "domain", question, () => label);
  assert.equal(await check("a", null), null);
  assert.equal(await check("a", "OUT_OF_SCOPE"), "OUT_OF_SCOPE");
  await check("b", "IN_SCOPE");
  await check("c", "AMBIGUOUS");
  assert.equal(await check("a", "AMBIGUOUS"), "AMBIGUOUS");
  await assert.rejects(cache("model", "domain", "d", () => { throw new Error("mock"); }));
  assert.equal(await check("d", "IN_SCOPE"), "IN_SCOPE");
});
