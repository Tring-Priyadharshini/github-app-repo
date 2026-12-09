# GitHub App Webhook POC

A small Node.js HTTP server that receives GitHub webhooks and logs metadata when
a pull request is opened. It uses only Node.js built-ins.

## Run locally

Requires Node.js 18 or newer.

```sh
export GITHUB_WEBHOOK_SECRET='your-local-webhook-secret'
npm start
```

The server listens on port `3000` by default. Set `PORT` to use another port.
Open `http://localhost:3000/` to verify the server is reachable; this logs a
request in the terminal. Check readiness at `http://localhost:3000/healthz`.

Please follow the steps to connect to the GitHub App..

## Connect a GitHub App

1. In the GitHub App settings, set the webhook URL to the publicly reachable
   `/webhooks/github` endpoint (a tunnel can expose the local server).
2. Set a webhook secret and use the same value for `GITHUB_WEBHOOK_SECRET`.
3. Subscribe to the **Pull requests** event. No repository write permission is
   needed for this POC.
4. Install the app on a test repository and open a pull request.

The server verifies `X-Hub-Signature-256` before processing the request. It
responds with `202` to valid events and logs a JSON line for `pull_request`
events with the `opened` action. Other valid webhook events are acknowledged
without logging PR details.

## Test

```sh
npm test
```

This is all about the readme file to understand this repo.

updated Readme....