import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { config } from "../netlify/functions/api.mjs";
import { createQueries } from "../db/queries.js";
import { createApp } from "../server/index.js";
import { createApiHandler } from "../server/function-adapter.js";

const origin = "https://preview.example.test";

test(
  "Netlify routes API requests and PostgreSQL persists the portal workflows",
  { timeout: 30000 },
  async (context) => {
    assert.deepEqual(config.path, ["/api", "/api/*", "/healthz"]);
    const postgres = new PGlite();
    context.after(() => postgres.close());
    const migrations = new URL(
      "../netlify/database/migrations/",
      import.meta.url,
    );
    for (const directory of (await readdir(migrations, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort())
      await postgres.exec(
        await readFile(
          new URL(`${directory}/migration.sql`, migrations),
          "utf8",
        ),
      );

    const queries = createQueries(drizzle({ client: postgres }));
    const adminEmail = "portal-admin@example.test";
    const adminPassword = randomBytes(24).toString("base64url");
    const officerPassword = randomBytes(24).toString("base64url");
    const makeHandler = () =>
      createApiHandler(createApp(queries, { adminEmail, adminPassword }));
    let handler = makeHandler();
    let session;
    const request = async (
      path,
      status,
      {
        method = "GET",
        payload,
        headers,
        ip = "203.0.113.2",
        authenticated = true,
      } = {},
    ) => {
      const response = await handler(
        new Request(`${origin}${path}`, {
          method,
          headers: {
            ...(authenticated && session ? { cookie: session } : {}),
            ...(payload !== undefined
              ? { "content-type": "application/json" }
              : {}),
            ...headers,
          },
          body:
            payload === undefined
              ? undefined
              : typeof payload === "string"
                ? payload
                : JSON.stringify(payload),
        }),
        { ip },
      );
      const body =
        status === 204 || method === "HEAD" ? null : await response.json();
      assert.equal(
        response.status,
        status,
        `${method} ${path}: ${body?.error ?? "unexpected status"}`,
      );
      assert.equal(response.headers.get("cache-control"), "no-store");
      return { body, headers: response.headers };
    };

    assert.deepEqual((await request("/healthz", 200)).body, { status: "ok" });
    await request("/healthz", 200, { method: "HEAD" });
    await request("/api", 404);
    await request("/api/members", 401);
    await request("/api/auth/login", 403, {
      method: "POST",
      payload: {},
      headers: { origin: "https://elsewhere.example.test" },
    });
    await request("/api/auth/login", 400, { method: "POST", payload: "{" });
    await request("/api/auth/login", 413, {
      method: "POST",
      payload: JSON.stringify(" ".repeat(4 * 1024 * 1024)),
    });
    await request("/api/auth/login", 415, {
      method: "POST",
      payload: {},
      headers: { "content-type": "application/json; charset=latin1" },
    });

    const login = await request("/api/auth/login", 200, {
      method: "POST",
      payload: { email: adminEmail, password: adminPassword },
      headers: { origin },
    });
    const cookie = login.headers.getSetCookie()[0];
    assert.ok(cookie?.startsWith("piwc_session="));
    assert.ok(
      cookie?.includes("HttpOnly") &&
        cookie?.includes("Secure") &&
        cookie?.includes("SameSite=Strict"),
    );
    session = cookie.split(";", 1)[0];
    handler = makeHandler();
    assert.equal(
      (await request("/api/auth/session", 200)).body.user.role,
      "Admin",
    );

    const officerRecord = {
      name: "Test Officer",
      email: "officer@example.test",
      password: officerPassword,
      role: "Secretary",
      is_shepherd: true,
    };
    const officer = (
      await request("/api/users", 201, {
        method: "POST",
        payload: officerRecord,
      })
    ).body;
    await request("/api/users", 409, {
      method: "POST",
      payload: officerRecord,
    });
    await request("/api/users/not-a-number", 400, { method: "DELETE" });
    const officerLogin = await request("/api/auth/login", 200, {
      method: "POST",
      payload: officerRecord,
    });
    await request("/api/users", 403, {
      headers: {
        cookie: officerLogin.headers.getSetCookie()[0].split(";", 1)[0],
      },
    });

    const today = new Date().toISOString().slice(0, 10);
    const memberRecord = {
      full_name: "Test Member",
      date_of_birth: `2000${today.slice(4)}`,
      membership_status: "Active",
      shepherd_id: officer.id,
    };
    await request("/api/members", 201, {
      method: "POST",
      payload: memberRecord,
    });
    const [member] = (await request("/api/members?search=test+member", 200))
      .body;
    assert.equal(member.full_name, memberRecord.full_name);
    await request(`/api/members/${member.id}`, 200);
    assert.equal(
      (await request("/api/birthdays/today", 200)).body[0].id,
      member.id,
    );
    assert.equal((await request("/api/dashboard", 200)).body.totalMembers, 1);
    assert.equal(
      (await request("/api/shepherds", 200)).body[0].assigned_members,
      1,
    );
    await request(`/api/users/${officer.id}`, 409, { method: "DELETE" });

    await request("/api/members/import", 400, {
      method: "POST",
      headers: { "content-type": "text/csv" },
      payload: "full_name\n",
    });
    assert.deepEqual(
      (
        await request("/api/members/import", 201, {
          method: "POST",
          headers: { "content-type": "text/csv" },
          payload: "full_name\nImported Member\n",
        })
      ).body,
      { imported: 1 },
    );
    const homecellRecord = {
      name: "Test Homecell",
      leader_member_id: member.id,
    };
    const homecell = (
      await request("/api/homecells", 201, {
        method: "POST",
        payload: homecellRecord,
      })
    ).body;
    await request("/api/homecells", 409, {
      method: "POST",
      payload: homecellRecord,
    });
    await request(`/api/members/${member.id}`, 200, {
      method: "PUT",
      payload: { ...memberRecord, homecell_id: homecell.id },
    });
    assert.equal(
      (await request("/api/homecells", 200)).body[0].total_members,
      1,
    );
    await request("/api/departments", 200);

    const serviceType = "Sunday Service";
    const attendance = {
      serviceDate: today,
      serviceType,
      otherCount: 3,
      records: [{ memberId: member.id, present: true }],
    };
    await request("/api/attendance", 200, {
      method: "POST",
      payload: attendance,
    });
    await request("/api/attendance", 200, {
      method: "POST",
      payload: { ...attendance, otherCount: 2 },
    });
    assert.equal(
      (await request(`/api/attendance?date=${today}`, 200)).body.length,
      1,
    );
    assert.deepEqual(
      (
        await request(
          `/api/attendance/other-count?date=${today}&serviceType=${encodeURIComponent(serviceType)}`,
          200,
        )
      ).body,
      { count: 2 },
    );
    assert.deepEqual((await request("/api/attendance/summary", 200)).body, [
      { month: today.slice(0, 7), records: 3, present: 3 },
    ]);
    await request("/api/announcements", 201, {
      method: "POST",
      payload: { title: "Test Notice", body: "Portal verification" },
    });
    assert.equal(
      (await request("/api/announcements", 200)).body[0].title,
      "Test Notice",
    );
    await request(`/api/members/${member.id}`, 200, { method: "DELETE" });
    assert.equal(
      (await request("/api/homecells", 200)).body[0].leader,
      "Unassigned",
    );
    assert.deepEqual(
      (await request(`/api/attendance?date=${today}`, 200)).body,
      [],
    );
    await request(`/api/users/${officer.id}`, 200, { method: "DELETE" });
    await request("/api/auth/session", 401, {
      headers: {
        cookie: officerLogin.headers.getSetCookie()[0].split(";", 1)[0],
      },
    });
    assert.equal(
      (
        await request("/api/auth/logout", 204, { method: "POST" })
      ).headers.getSetCookie().length,
      1,
    );

    const rateLimitedLogin = {
      method: "POST",
      payload: { email: "nobody@example.test", password: officerPassword },
      ip: "203.0.113.9",
    };
    for (let attempt = 0; attempt < 8; attempt++)
      await request("/api/auth/login", 401, rateLimitedLogin);
    handler = makeHandler();
    assert.ok(
      Number(
        (await request("/api/auth/login", 429, rateLimitedLogin)).headers.get(
          "retry-after",
        ),
      ) > 0,
    );
  },
);
