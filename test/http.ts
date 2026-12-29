import assert from "node:assert/strict";
import { once } from "node:events";
import type { Express } from "express";

export async function startHttpServer(app: Express) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;

  return {
    async request(method: string, path: string, expectedStatus: number, body?: unknown) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
      const json: unknown = await response.json();
      assert.equal(response.status, expectedStatus, `${method} ${path} ${JSON.stringify(json)}`);
      return json;
    },
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}
