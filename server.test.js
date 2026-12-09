import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, test } from "node:test";
import { createServer } from "./server.js";

const webhookSecret = "test-webhook-secret";
const logs = [];
const server = createServer({
  webhookSecret,
  logger: { log: (message) => logs.push(JSON.parse(message)) },
});
let baseUrl;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

function signature(body) {
  return `sha256=${createHmac("sha256", webhookSecret).update(body).digest("hex")}`;
}

test("health endpoint reports readiness", async () => {
  const response = await fetch(`${baseUrl}/healthz`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("root endpoint logs when the server is reached", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "running" });
  assert.deepEqual(logs.at(-1), {
    event: "http.request",
    method: "GET",
    path: "/",
  });
});

test("valid opened pull request webhook logs PR metadata", async () => {
  const payload = JSON.stringify({
    action: "opened",
    repository: { full_name: "octo-org/example" },
    pull_request: {
      number: 42,
      title: "Add a feature",
      html_url: "https://github.com/octo-org/example/pull/42",
    },
  });
  const response = await fetch(`${baseUrl}/webhooks/github`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-github-event": "pull_request",
      "x-hub-signature-256": signature(payload),
    },
    body: payload,
  });

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { received: true });
  assert.deepEqual(logs.filter((entry) => entry.event === "pull_request.opened"), [
    {
      event: "pull_request.opened",
      repository: "octo-org/example",
      number: 42,
      title: "Add a feature",
      url: "https://github.com/octo-org/example/pull/42",
    },
  ]);
});

test("rejects webhooks with an invalid signature", async () => {
  const response = await fetch(`${baseUrl}/webhooks/github`, {
    method: "POST",
    headers: {
      "x-github-event": "pull_request",
      "x-hub-signature-256": `sha256=${"0".repeat(64)}`,
    },
    body: "{}",
  });

  assert.equal(response.status, 401);
});
