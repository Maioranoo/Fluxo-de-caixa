// Standalone, removable diagnostic Worker. Never import into the finance app.
// No D1, outbound requests, logging, cookies, sessions, or identity echo.
const PREFIX = "/__sites_identity_probe_v1";
const CANARY = "client-supplied-canary@example.invalid";

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ? email : null;
}

function reply(status, indicators = {}) {
  return new Response(JSON.stringify(indicators), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "CDN-Cache-Control": "no-store",
      "Cloudflare-CDN-Cache-Control": "no-store",
      "Pragma": "no-cache",
      "Vary": "Cookie, oai-authenticated-user-email",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

const diagnosticWorker = {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    // Only server-side deployment bindings enable the probe. No query/body/header
    // can enable it, choose an allowlist, change its canary, or supply another identity.
    if (env.DIAGNOSTIC_ENVIRONMENT !== "isolated-homologation" || env.DIAGNOSTIC_ENABLED !== "true") {
      return reply(404, { enabled: false });
    }
    const hosts = (env.DIAGNOSTIC_HOSTS || "").split(",").map(host => host.trim().toLowerCase()).filter(Boolean);
    if (!hosts.includes(url.hostname.toLowerCase())) return reply(403, { hostAllowed: false });
    // Host restriction is defense in depth, NOT proof of a trusted edge.
    if (![`${PREFIX}/observe`, `${PREFIX}/protected`].includes(url.pathname)) return reply(404, { routeFound: false });
    if (request.method !== "GET") return reply(405, { methodAllowed: false });

    const allowedEmail = normalizeEmail(env.DIAGNOSTIC_ALLOWED_TEST_EMAIL);
    if (!allowedEmail || allowedEmail === CANARY) return reply(503, { configured: false });
    const rawEmail = request.headers.get("oai-authenticated-user-email");
    const email = normalizeEmail(rawEmail);
    const indicators = {
      emailHeaderPresent: rawEmail !== null && rawEmail.trim() !== "",
      emailValid: email !== null,
      externalIdPresent: Boolean(request.headers.get("oai-authenticated-user-id")?.trim()),
      clientCanaryReachedWorker: email === CANARY,
      testMemberAuthorized: email !== null && email === allowedEmail,
    };
    // Conditional application policy only: authenticity MUST come from Sites.
    // /observe intentionally reports absence too, if the platform lets it through.
    if (url.pathname === `${PREFIX}/protected`) {
      if (!email) return reply(401, indicators);
      if (!indicators.testMemberAuthorized) return reply(403, indicators);
    }
    return reply(200, indicators);
  },
};

export default diagnosticWorker;
