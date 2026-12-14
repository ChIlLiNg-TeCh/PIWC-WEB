import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import proxyApi from "../netlify/functions/api.mjs";

const originalApiOrigin = process.env.API_ORIGIN;
const originalFetch = globalThis.fetch;
const originalConsoleError = console.error;

afterEach(() => {
  if (originalApiOrigin === undefined) delete process.env.API_ORIGIN;
  else process.env.API_ORIGIN = originalApiOrigin;
  globalThis.fetch = originalFetch;
  console.error = originalConsoleError;
});

test("returns a clear unavailable response when API_ORIGIN is unset", async () => {
  delete process.env.API_ORIGIN;

  const response = await proxyApi(
    new Request("https://piwc.example/api/auth/session"),
    {},
  );

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "API service is not configured for this deployment",
  });
});

test("rejects non-HTTPS or path-based API_ORIGIN values", async () => {
  process.env.API_ORIGIN = "http://api.example.test/base";
  console.error = () => {};
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return new Response();
  };

  const response = await proxyApi(
    new Request("https://piwc.example/api/auth/session"),
    {},
  );

  assert.equal(response.status, 500);
  assert.equal(fetchCalled, false);
});

test("forwards API requests, client cookies, origin, and upstream session cookies", async () => {
  process.env.API_ORIGIN = "https://api.example.test";
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = {
      url: String(url),
      method: options.method,
      cookie: options.headers.get("cookie"),
      origin: options.headers.get("origin"),
      forwardedFor: options.headers.get("x-forwarded-for"),
      body: Buffer.from(options.body).toString(),
    };
    return new Response(JSON.stringify({ user: { role: "Admin" } }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "set-cookie": "piwc_session=token; HttpOnly; Secure; SameSite=Strict",
      },
    });
  };

  const response = await proxyApi(
    new Request("https://piwc.example/api/auth/login?mode=staff", {
      method: "POST",
      headers: {
        cookie: "existing_session=old",
        "content-type": "application/json",
        origin: "https://piwc.example",
      },
      body: JSON.stringify({ email: "officer@example.test" }),
    }),
    { ip: "203.0.113.25" },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(captured, {
    url: "https://api.example.test/api/auth/login?mode=staff",
    method: "POST",
    cookie: "existing_session=old",
    origin: "https://piwc.example",
    forwardedFor: "203.0.113.25",
    body: JSON.stringify({ email: "officer@example.test" }),
  });
  assert.match(response.headers.get("set-cookie"), /piwc_session=token/);
  assert.deepEqual(await response.json(), { user: { role: "Admin" } });
});

test("returns a gateway error when the backend cannot be reached", async () => {
  process.env.API_ORIGIN = "https://api.example.test";
  console.error = () => {};
  globalThis.fetch = async () => {
    throw new Error("connection failed");
  };

  const response = await proxyApi(
    new Request("https://piwc.example/api/auth/session"),
    {},
  );

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    error: "API service is unavailable",
  });
});
