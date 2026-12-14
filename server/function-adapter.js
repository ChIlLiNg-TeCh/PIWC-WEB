import serverless from "serverless-http";

const bodylessStatuses = new Set([204, 205, 304]);

export function createApiHandler(app) {
  const handle = serverless(app, {
    request: (request, event) => {
      request.websiteOrigin = event.websiteOrigin;
    },
  });

  return async (request, context) => {
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers);
    delete headers["content-length"];
    delete headers["transfer-encoding"];
    const event = {
      version: "2.0",
      rawPath: url.pathname,
      rawQueryString: url.search.slice(1),
      websiteOrigin: url.origin,
      headers,
      requestContext: {
        http: { method: request.method, sourceIp: context?.ip },
      },
      body: request.body ? Buffer.from(await request.arrayBuffer()) : "",
    };
    const result = await handle(event);
    const responseHeaders = new Headers(result.headers);
    responseHeaders.delete("transfer-encoding");
    responseHeaders.delete("content-length");
    responseHeaders.set("cache-control", "no-store");
    for (const cookie of result.cookies)
      responseHeaders.append("set-cookie", cookie);
    const body =
      request.method === "HEAD" || bodylessStatuses.has(result.statusCode)
        ? null
        : result.isBase64Encoded
          ? Buffer.from(result.body, "base64")
          : result.body;
    return new Response(body, {
      status: result.statusCode,
      headers: responseHeaders,
    });
  };
}
