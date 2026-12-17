const approvedDomains = ["kolzchut.org.il", "gov.il", "court.gov.il"];
const sourcePolicies = new Map([
  ["הוצאה לפועל", approvedDomains],
  ["דיני תעבורה", approvedDomains],
]);

function isTrustedSource(url, domain) {
  const hosts = sourcePolicies.get(domain);
  if (!hosts || typeof url !== "string" || !/^https:\/\//i.test(url) ||
      /[\s\\\u0000-\u001f]/u.test(url)) return false;

  // Reject encoded authorities, credentials and Unicode lookalikes before
  // URL normalization. Only the explicitly listed www aliases are permitted.
  const authority = url.slice(8).split(/[/?#]/, 1)[0];
  if (!/^[a-z0-9.-]+(?::443)?$/i.test(authority)) return false;
  try {
    const { hostname } = new URL(url);
    return hosts.some((host) => hostname === host || hostname === 'www.' + host);
  } catch {
    return false;
  }
}

function searchHosts(domain) {
  // Search filters also include subdomains. Narrow discovery to public www
  // hosts and still enforce exact hostname checks on everything returned.
  return (sourcePolicies.get(domain) ?? []).map((host) => "www." + host);
}

const governmentPublishers = new Map([
  ["משרד המשפטים", allowedForBoth()],
  ["הרשות השופטת", allowedForBoth()],
  ["רשות האכיפה והגבייה", ["הוצאה לפועל"]],
  ["משטרת ישראל", ["דיני תעבורה"]],
  ["משרד התחבורה והבטיחות בדרכים", ["דיני תעבורה"]],
]);

function allowedForBoth() {
  return [...sourcePolicies.keys()];
}

// Publisher identity describes the page, never the validity of a legal claim.
function sourceAuthority(url, domain, publisher) {
  if (!isTrustedSource(url, domain)) return null;
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (host === "kolzchut.org.il") {
    if (publisher && !["כל זכות", "כל-זכות"].includes(publisher)) return null;
    return { publisher: "כל זכות", sourceType: "SUPPORTING" };
  }
  if (host === "court.gov.il") {
    if (publisher && publisher !== "הרשות השופטת") return null;
    return { publisher: "הרשות השופטת", sourceType: "JUDICIAL" };
  }
  if (host !== "gov.il" || !governmentPublishers.get(publisher)?.includes(domain)) return null;
  return { publisher, sourceType: publisher === "הרשות השופטת" ? "JUDICIAL" : "OFFICIAL" };
}

module.exports = { isTrustedSource, searchHosts, sourceAuthority };
