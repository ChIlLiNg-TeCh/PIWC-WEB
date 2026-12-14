import { getDatabase } from "@netlify/database";
import { drizzle } from "drizzle-orm/netlify-db";
import { createQueries } from "../../db/queries.js";
import { createApp } from "../../server/index.js";
import { createApiHandler } from "../../server/function-adapter.js";

let handleApi;

function createHandler() {
  const database = getDatabase();
  database.pool.on("error", (error) => {
    console.error(
      "Idle API database connection failed",
      error.code ?? error.name,
    );
  });
  return createApiHandler(
    createApp(createQueries(drizzle({ client: database })), {
      adminEmail: process.env.INITIAL_ADMIN_EMAIL,
      adminPassword: process.env.INITIAL_ADMIN_PASSWORD,
      adminName: process.env.INITIAL_ADMIN_NAME,
    }),
  );
}

export default async function api(request, context) {
  try {
    handleApi ??= createHandler();
    return await handleApi(request, context);
  } catch (error) {
    console.error("API function failed", error.code ?? error.name);
    return Response.json(
      { error: "API service is unavailable" },
      {
        status: 503,
        headers: { "cache-control": "no-store" },
      },
    );
  }
}

export const config = {
  path: ["/api", "/api/*", "/healthz"],
};
