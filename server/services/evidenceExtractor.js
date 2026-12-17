const { parse } = require("parse5");
const { isTrustedSource, sourceAuthority } = require("../config/trustedSources");

const maxBytes = 1024 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);
const excluded = new Set(["script", "style", "noscript", "template", "nav", "footer",
  "aside", "form", "iframe", "object", "svg", "canvas", "dialog", "button"]);
const attr = (node, name) => node.attrs?.find((entry) => entry.name === name)?.value;

function* visibleNodes(node) {
  if (excluded.has(node.tagName) || attr(node, "hidden") !== undefined ||
      attr(node, "aria-hidden") === "true" ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attr(node, "style"))) return;
  yield node;
  for (const child of node.childNodes ?? []) yield* visibleNodes(child);
}

function text(node) {
  return [...visibleNodes(node)].filter(n => n.nodeName === "#text")
    .map(n => n.value).join(" ").replace(/\s+/gu, " ").trim();
}

function extractPage(html, url, domain) {
  const document = parse(html);
  const nodes = [...visibleNodes(document)];
  const head = nodes.find(n => n.tagName === "head");
  const titleNode = head?.childNodes.find(n => n.tagName === "title");
  const title = titleNode && text(titleNode);
  if (!title || title.length > 400) return null;

  const publishers = new Set();
  for (const node of head.childNodes) {
    if (node.tagName !== "meta") continue;
    if (attr(node, "http-equiv")?.toLowerCase() === "refresh") return null;
    const name = attr(node, "name")?.toLowerCase();
    if (["publisher", "dc.publisher", "dcterms.publisher"].includes(name)) {
      publishers.add(attr(node, "content")?.trim());
    }
  }
  if (title.includes("|")) publishers.add(title.split("|").at(-1).trim());
  if (publishers.size > 1) return null;
  const authority = sourceAuthority(url, domain, [...publishers][0]);
  if (!authority) return null;

  const main = nodes.find(n => n.tagName === "main" || attr(n, "role") === "main")
    ?? nodes.find(n => n.tagName === "article" || attr(n, "id") === "mw-content-text");
  if (!main) return null;
  const passages = [];
  let heading = "";
  for (const node of visibleNodes(main)) {
    if (/^h[1-6]$/.test(node.tagName)) heading = text(node);
    if (!["p", "li"].includes(node.tagName)) continue;
    const passage = text(node);
    if (passage.length >= 15 && passage.length <= 3000 && /[א-ת]/u.test(passage)) {
      passages.push({ heading, text: passage });
    }
    if (passages.length === 40) break;
  }
  if (!passages.length) return null;
  return { url, title, ...authority, passages, retrievedAt: new Date().toISOString(),
    publishedAt: null, status: "UNVERIFIED" };
}

async function readHtml(response) {
  const type = response.headers.get("content-type") ?? "";
  if (response.status !== 200 || !/^text\/html(?:;|$)/i.test(type) ||
      /charset\s*=/i.test(type) && !/charset\s*=\s*["']?utf-?8\b/i.test(type) ||
      response.headers.has("content-disposition") ||
      Number(response.headers.get("content-length")) > maxBytes) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

async function loadPage(url, domain, request) {
  const signal = AbortSignal.timeout(5000);
  const seen = new Set();
  while (seen.size < 4) {
    if (!isTrustedSource(url, domain) || seen.has(url)) return null;
    seen.add(url);
    const response = await request(url, {
      redirect: "manual", credentials: "omit", headers: { accept: "text/html" }, signal,
    });
    try {
      if (response.redirected) return null;
      if (!redirects.has(response.status)) {
        const html = await readHtml(response);
        return html ? extractPage(html, url, domain) : null;
      }
      const location = response.headers.get("location");
      if (!location || /[\s\\]/u.test(location)) return null;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(location) &&
          !isTrustedSource(location.startsWith("//") ? "https:" + location : location, domain)) return null;
      url = new URL(location, url).href;
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
  }
  return null;
}

async function extractEvidence(sources, domain, request = fetch) {
  const pages = await Promise.all(sources.slice(0, 3).map(async ({ url }) => {
    try {
      return await loadPage(url, domain, request);
    } catch {
      // Inaccessible, malformed or oversized pages provide no usable evidence.
      return null;
    }
  }));
  const unique = new Map(pages.filter(Boolean).map(page => [page.url, page]));
  return [...unique.values()].map((page, index) => ({ id: "S" + (index + 1), ...page }));
}

module.exports = { extractEvidence };
