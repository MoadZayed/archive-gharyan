import assert from "node:assert/strict";

function origin(value) {
  const url = new URL(value);
  assert(url.protocol === "https:" && url.href === `${url.origin}/`, "Use an HTTPS origin");
  return url.origin;
}

async function request(base, path, options) {
  return fetch(new URL(path, base), { signal: AbortSignal.timeout(45_000), redirect: "manual", ...options });
}

try {
  const app = origin(process.argv[2]);
  const api = origin(process.argv[3]);
  const page = await request(app, "/terms");
  assert.equal(page.status, 200, "Terms route");
  assert((await page.text()).includes("منصة طالب"), "Brand in deployed HTML");
  const csp = page.headers.get("content-security-policy");
  assert(csp?.includes("frame-ancestors 'none'") && csp.includes(api), "Expected CSP with API origin");
  const health = await request(api, "/healthz");
  assert.equal(health.status, 200, "API liveness");
  assert.equal((await health.json()).status, "ok", "Health response");
  const ready = await request(api, "/readyz");
  assert.equal(ready.status, 200, "Database readiness");
  const stats = await request(api, "/api/trpc/stats.getPlatformStats", { headers: { Origin: app } });
  assert.equal(stats.status, 200, "Public counts");
  assert.equal(stats.headers.get("access-control-allow-origin"), app, "CORS origin");
  const counts = (await stats.json()).result?.data?.json;
  assert(Number.isInteger(counts?.students) && Number.isInteger(counts?.files), "Real counter response");
  console.log("OK: brand, CSP, API liveness, readiness, CORS and public counts");
} catch (error) {
  console.error(error instanceof assert.AssertionError ? error.message.split("\n")[0] : "Smoke check failed. Verify the two HTTPS origins and service availability.");
  process.exitCode = 1;
}
