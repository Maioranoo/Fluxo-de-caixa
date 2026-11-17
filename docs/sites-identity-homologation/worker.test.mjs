import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const env = {
  DIAGNOSTIC_ENVIRONMENT: "isolated-homologation",
  DIAGNOSTIC_ENABLED: "true",
  DIAGNOSTIC_HOSTS: "probe.example.invalid",
  DIAGNOSTIC_ALLOWED_TEST_EMAIL: "allowed-synthetic@example.invalid",
};
const req = (path = "observe", headers = {}, options = {}) => new Request(`https://probe.example.invalid/__sites_identity_probe_v1/${path}`, { ...options, headers });

test("disabled by default; cannot enable or configure through request inputs", async () => {
  assert.equal((await worker.fetch(req("observe?DIAGNOSTIC_ENABLED=true", { DIAGNOSTIC_ENABLED: "true" }))).status, 404);
  assert.equal((await worker.fetch(req(), { ...env, DIAGNOSTIC_ALLOWED_TEST_EMAIL: undefined })).status, 503);
  assert.equal((await worker.fetch(new Request("https://other.example.invalid/__sites_identity_probe_v1/observe"), env)).status, 403);
});

test("only explicit diagnostic routes and GET; no body or URL identity fallback", async () => {
  assert.equal((await worker.fetch(req("protected?email=allowed-synthetic@example.invalid", { "x-user-email": env.DIAGNOSTIC_ALLOWED_TEST_EMAIL }), env)).status, 401);
  assert.equal((await worker.fetch(req("protected", {}, { method: "POST", body: JSON.stringify({ email: env.DIAGNOSTIC_ALLOWED_TEST_EMAIL }) }), env)).status, 405);
  assert.equal((await worker.fetch(req("other"), env)).status, 404);
});

test("protected policy: absent identity and identity-less bypass 401, unknown email 403", async () => {
  for (const headers of [{}, { "OAI-Sites-Authorization": "Bearer synthetic-not-a-token" }, { "oai-authenticated-user-id": "synthetic-id", "oai-authenticated-user-full-name": "Synthetic Owner" }]) {
    assert.equal((await worker.fetch(req("protected", headers), env)).status, 401);
  }
  assert.equal((await worker.fetch(req("protected", { "oai-authenticated-user-email": "unknown-synthetic@example.invalid" }), env)).status, 403);
  assert.equal((await worker.fetch(req("protected", { "oai-authenticated-user-email": " ALLOWED-SYNTHETIC@EXAMPLE.INVALID " }), env)).status, 200);
});

test("only booleans are returned, with no identity values and cache disabled", async () => {
  const response = await worker.fetch(req("observe", { "oai-authenticated-user-email": env.DIAGNOSTIC_ALLOWED_TEST_EMAIL, Cookie: "synthetic-cookie=do-not-echo", Authorization: "Bearer synthetic-do-not-echo" }), env);
  const text = await response.text();
  assert.ok(Object.values(JSON.parse(text)).every(value => typeof value === "boolean"));
  for (const forbidden of [env.DIAGNOSTIC_ALLOWED_TEST_EMAIL, "do-not-echo", "Bearer", "Cookie"]) assert.equal(text.includes(forbidden), false);
  for (const name of ["Cache-Control", "CDN-Cache-Control", "Cloudflare-CDN-Cache-Control"]) assert.match(response.headers.get(name), /no-store/);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("canary detects unmodified client input; this is NOT evidence of edge protection", async () => {
  const response = await worker.fetch(req("observe", { "oai-authenticated-user-email": "client-supplied-canary@example.invalid" }), env);
  const indicators = await response.json();
  assert.equal(indicators.clientCanaryReachedWorker, true);
  assert.equal(indicators.testMemberAuthorized, false);
  // Direct invocation has no managed edge: a forged allowed address is accepted.
  // This explicit negative control prevents interpreting local passing tests as
  // proof that visitor-provided headers cannot impersonate a member in hosting.
  assert.equal((await worker.fetch(req("protected", { "oai-authenticated-user-email": env.DIAGNOSTIC_ALLOWED_TEST_EMAIL }), env)).status, 200);
});
