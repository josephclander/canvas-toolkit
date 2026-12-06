// core/canvas-api/oauth2-login.js
//
// One-time OAuth2 sign-in for the Canvas API (CANVAS_AUTH_MODE=oauth2).
// Starts a tiny local server on REDIRECT_URI's port, opens the Canvas consent
// page, swaps the returned code for tokens and saves them in the workspace.
// Same flow as canvas-course-qa-unit's tools/oauth2-login.js, without express.
import http from "node:http";
import { writeTokenToDisk, tokenFile } from "./auth.js";
import { openUrl } from "../open-url.js";

const fetchApi = (...args) => globalThis.fetch(...args);

export function buildAuthUrl(env = process.env) {
  const baseUrl = env.CANVAS_BASE_URL?.replace(/\/+$/, "");
  const authUrl = new URL(`${baseUrl}/login/oauth2/auth`);
  authUrl.searchParams.set("client_id", env.CANVAS_CLIENT_ID);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", env.REDIRECT_URI);
  const scope = env.CANVAS_OAUTH_SCOPE?.trim();
  if (scope) authUrl.searchParams.set("scope", scope);
  return authUrl.toString();
}

/**
 * Resolves with the saved token file path once tokens are stored.
 * `open` is injectable so tests can follow the redirect themselves.
 */
export function runOAuth2Login({ env = process.env, open = openUrl, log = console.log } = {}) {
  const baseUrl = env.CANVAS_BASE_URL?.replace(/\/+$/, "");
  const { CANVAS_CLIENT_ID: clientId, CANVAS_CLIENT_SECRET: clientSecret, REDIRECT_URI: redirectUri } = env;

  if (!baseUrl || !clientId || !clientSecret || !redirectUri) {
    return Promise.reject(
      new Error("Missing one of: CANVAS_BASE_URL, CANVAS_CLIENT_ID, CANVAS_CLIENT_SECRET, REDIRECT_URI."),
    );
  }

  const redirect = new URL(redirectUri);
  const port = Number(redirect.port || 3000);

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, redirectUri);
      if (url.pathname !== redirect.pathname) {
        res.writeHead(404).end("Not found");
        return;
      }
      const send = (status, text) => res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(text);
      const finish = (err, value) => {
        setTimeout(() => server.close(), 100);
        err ? reject(err) : resolve(value);
      };

      const error = url.searchParams.get("error");
      if (error) {
        const desc = url.searchParams.get("error_description") || "";
        send(400, `OAuth error from Canvas: ${error}${desc ? ` – ${desc}` : ""}`);
        return finish(new Error(`OAuth error from Canvas: ${error} ${desc}`.trim()));
      }
      const code = url.searchParams.get("code");
      if (!code) return send(400, "Missing authorization code.");

      try {
        const tokenRes = await fetchApi(`${baseUrl}/login/oauth2/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            code,
          }),
        });
        if (!tokenRes.ok) {
          const text = await tokenRes.text();
          send(500, `Token exchange failed: ${text}`);
          return finish(new Error(`Token exchange failed: ${text}`));
        }
        const data = await tokenRes.json();
        writeTokenToDisk({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
        });
        send(200, "Token acquired and saved. You can close this window.");
        log(`Token saved to ${tokenFile()}`);
        finish(null, tokenFile());
      } catch (e) {
        send(500, String(e));
        finish(e);
      }
    });

    server.on("error", reject);
    server.listen(port, async () => {
      const authUrl = buildAuthUrl(env);
      log("Opening Canvas sign-in in your browser…");
      log(`If nothing opens, visit:\n  ${authUrl}`);
      try {
        await open(authUrl);
      } catch {
        /* the URL is printed above */
      }
    });
  });
}
