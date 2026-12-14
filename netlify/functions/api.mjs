const forwardedRequestHeaders = [
  "accept",
  "content-type",
  "cookie",
  "origin",
  "user-agent",
];
const hopByHopHeaders = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function getApiOrigin() {
  const value = process.env.API_ORIGIN;
  if (!value) return null;

  const origin = new URL(value);
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("API_ORIGIN must be a bare HTTPS origin");

  return origin.origin;
}

export default async function proxyApi(request, context) {
  let apiOrigin;
  try {
    apiOrigin = getApiOrigin();
  } catch (error) {
    console.error("Invalid Netlify API proxy configuration", error);
    return jsonError(500, "API proxy is misconfigured");
  }
  if (!apiOrigin)
    return jsonError(503, "API service is not configured for this deployment");

  const incomingUrl = new URL(request.url);
  if (
    incomingUrl.pathname !== "/healthz" &&
    !incomingUrl.pathname.startsWith("/api/")
  )
    return jsonError(404, "Route not found");

  const upstreamUrl = new URL(
    `${incomingUrl.pathname}${incomingUrl.search}`,
    apiOrigin,
  );
  const headers = new Headers();
  for (const name of forwardedRequestHeaders) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("x-forwarded-proto", "https");
  if (context.ip) headers.set("x-forwarded-for", context.ip);

  try {
    const hasBody = !["GET", "HEAD"].includes(request.method);
    const upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
    });
    const responseHeaders = new Headers(upstreamResponse.headers);
    for (const name of hopByHopHeaders) responseHeaders.delete(name);
    responseHeaders.set("Cache-Control", "no-store");

    if (typeof upstreamResponse.headers.getSetCookie === "function") {
      const cookies = upstreamResponse.headers.getSetCookie();
      if (cookies.length) {
        responseHeaders.delete("set-cookie");
        for (const cookie of cookies)
          responseHeaders.append("set-cookie", cookie);
      }
    }

    const hasNoResponseBody =
      request.method === "HEAD" ||
      upstreamResponse.status === 204 ||
      upstreamResponse.status === 304;
    return new Response(hasNoResponseBody ? null : upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Netlify API proxy request failed", error);
    return jsonError(502, "API service is unavailable");
  }
}

export const config = {
  path: ["/api/*", "/healthz"],
};
