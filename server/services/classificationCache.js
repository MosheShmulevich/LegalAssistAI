const { createHmac, randomBytes } = require("node:crypto");

function createClassificationCache({ capacity = 256, now = Date.now } = {}) {
  const secret = randomBytes(32);
  const entries = new Map();
  const ttl = 24 * 60 * 60 * 1000;

  return async function cachedClassification(model, domain, sanitizedQuestion, classify) {
    const key = createHmac("sha256", secret)
      .update(JSON.stringify([model, domain, sanitizedQuestion]))
      .digest("hex");
    const hit = entries.get(key);
    if (hit && hit.expires > now()) return hit.label;
    entries.delete(key);

    const label = await classify();
    if (label) {
      if (entries.size >= capacity) entries.delete(entries.keys().next().value);
      entries.set(key, { label, expires: now() + ttl });
    }
    return label;
  };
}

module.exports = { createClassificationCache };
