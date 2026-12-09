import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const WEBHOOK_PATH = "/webhooks/github";
const MAX_BODY_BYTES = 1_048_576;

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

function hasValidSignature(body, signature, secret) {
  if (typeof signature !== "string" || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  const expected = Buffer.from(
    `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
  );
  const received = Buffer.from(signature);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function logOpenedPullRequest(payload, logger) {
  const pullRequest = payload.pull_request;
  const repository = payload.repository;

  if (
    !pullRequest ||
    typeof pullRequest.title !== "string" ||
    typeof pullRequest.html_url !== "string" ||
    !Number.isSafeInteger(pullRequest.number) ||
    !repository ||
    typeof repository.full_name !== "string"
  ) {
    return false;
  }

  logger.log(
    JSON.stringify({
      event: "pull_request.opened",
      repository: repository.full_name,
      number: pullRequest.number,
      title: pullRequest.title,
      url: pullRequest.html_url,
    }),
  );
  return true;
}

export function createServer({ webhookSecret, logger = console }) {
  console.log("Starting GitHub webhook server...");
  
  if (!webhookSecret) {
    throw new Error("GITHUB_WEBHOOK_SECRET is required");
  }

  return createHttpServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    if (request.method === "GET" && url.pathname === "/") {
      logger.log(JSON.stringify({ event: "http.request", method: "GET", path: "/" }));
      sendJson(response, 200, { status: "running" });
      return;
    }

    if (request.method === "GET" && url.pathname === "/healthz") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (url.pathname !== WEBHOOK_PATH) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }

    if (request.method !== "POST") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }

    try {
      const body = await readBody(request);
      if (!hasValidSignature(body, request.headers["x-hub-signature-256"], webhookSecret)) {
        sendJson(response, 401, { error: "Invalid webhook signature" });
        return;
      }

      let payload;
      try {
        payload = JSON.parse(body.toString("utf8"));
      } catch {
        sendJson(response, 400, { error: "Invalid JSON payload" });
        return;
      }

      if (
        request.headers["x-github-event"] === "pull_request" &&
        payload.action === "opened" &&
        !logOpenedPullRequest(payload, logger)
      ) {
        sendJson(response, 400, { error: "Invalid pull request payload" });
        return;
      }

      sendJson(response, 202, { received: true });
    } catch (error) {
      sendJson(response, error.statusCode ?? 400, { error: error.message });
    }
  });
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("Set GITHUB_WEBHOOK_SECRET before starting the server.");
    process.exitCode = 1;
  } else {
    const port = Number(process.env.PORT ?? 3000);
    const server = createServer({ webhookSecret });
    server.listen(port, () => {
      console.log(`GitHub webhook server listening on port ${port}`);
    });
  }
}
