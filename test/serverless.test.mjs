import assert from "node:assert/strict";
import test from "node:test";
import { serverlessHandler } from "../src/interfaces/serverless.ts";

function response() {
  const headers = {};
  return { statusCode: 200, headers, setHeader: (name, value) => { headers[name] = value; }, end(body) { this.body = body; } };
}

test("a failed start answers 503, and the next request starts again", async (context) => {
  context.mock.method(console, "error", () => undefined);
  let starts = 0;
  let served = 0;
  const handler = serverlessHandler(async () => {
    starts += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (starts === 1) throw new Error("database away: mongodb://secret");
    return { server: { emit: () => { served += 1; return true; } } };
  });
  const both = [response(), response()];
  await Promise.all(both.map((item) => handler({}, item)));
  assert.equal(starts, 1);
  for (const item of both) {
    assert.equal(item.statusCode, 503);
    assert.match(item.headers["content-type"], /json/);
    assert.deepEqual(Object.keys(JSON.parse(item.body)), ["error"]);
    assert.doesNotMatch(item.body, /secret/);
  }
  await Promise.all([handler({}, response()), handler({}, response())]);
  await handler({}, response());
  assert.equal(starts, 2);
  assert.equal(served, 3);
});
