const path = require("node:path");

const israelDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jerusalem" });

function createSearchBudget({
  enabled, limit, file = path.join(__dirname, "..", "search-budget.sqlite"),
  now = () => new Date(),
}) {
  const quota = Number(limit);
  const active = enabled === "true" && /^[1-9]\d*$/.test(limit) && Number.isSafeInteger(quota);

  return {
    reserve() {
      if (!active) return false;
      let db;
      try {
        const { DatabaseSync } = require("node:sqlite");
        db = new DatabaseSync(file, { timeout: 1000 });
        db.exec("CREATE TABLE IF NOT EXISTS searches (day TEXT PRIMARY KEY, attempts INTEGER NOT NULL)");
        // One atomic write commits the attempt before any network activity.
        const result = db.prepare(`
          INSERT INTO searches (day, attempts) VALUES (?, 1)
          ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1
          WHERE attempts < ?
        `).run(israelDate.format(now()), quota);
        return result.changes === 1;
      } catch {
        // Never authorize an unmetered search if persistence is unavailable.
        return false;
      } finally {
        db?.close();
      }
    },
  };
}

module.exports = { createSearchBudget };
