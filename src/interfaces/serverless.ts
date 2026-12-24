import type { IncomingMessage, ServerResponse } from "node:http";

type App = { server: { emit: (event: "request", request: IncomingMessage, response: ServerResponse) => boolean } };

/** Starts the API once and shares it. A failed start is forgotten, so the next request tries again from the beginning. */
export function serverlessHandler(start: () => Promise<App>) {
  let started: Promise<App> | undefined;

  return async function handler(request: IncomingMessage, response: ServerResponse) {
    const attempt = (started ??= start());
    let app: App;
    try {
      app = await attempt;
    } catch (error) {
      if (started === attempt) started = undefined;
      console.error("The API could not start. The next request will try again.", error);
      response.statusCode = 503;
      response.setHeader("content-type", "application/json; charset=utf-8");
      response.setHeader("cache-control", "no-store");
      response.setHeader("retry-after", "2");
      response.end(JSON.stringify({ error: "The service is starting. Try again in a moment." }));
      return;
    }
    app.server.emit("request", request, response);
  };
}
