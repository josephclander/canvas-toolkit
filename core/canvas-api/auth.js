// core/canvas-api/auth.js
//
// Canvas REST API authentication, shared by every tool that calls the API.
// Two modes, chosen by CANVAS_AUTH_MODE in the workspace .env:
//   pat    - personal access token (CANVAS_TOKEN)
//   oauth2 - developer key + refresh token, obtained once with `npm run auth:api`
//
// Behaviour and error messages are kept identical to canvas-course-qa-unit
// v1.0.1 so existing .env files work unchanged. The only difference is where
// the token file lives: <workspace>/.auth/canvas-api-token.json.
import fs from "node:fs";
import path from "node:path";
import { wsPath } from "../workspace.js";

const fetchApi = (...args) => globalThis.fetch(...args);

export function tokenFile() {
  return wsPath(".auth", "canvas-api-token.json");
}

export function readTokenFromDisk() {
  try {
    const parsed = JSON.parse(fs.readFileSync(tokenFile(), "utf8"));
    if (!parsed?.access_token || !parsed?.expires_at) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeTokenToDisk(tokenObj) {
  fs.mkdirSync(path.dirname(tokenFile()), { recursive: true });
  fs.writeFileSync(tokenFile(), JSON.stringify(tokenObj, null, 2), {
    mode: 0o600,
  });
}

export function createAuth(env = process.env) {
  const authMode = env.CANVAS_AUTH_MODE;
  const baseUrl = env.CANVAS_BASE_URL?.replace(/\/+$/, "");

  if (!authMode) throw new Error("Missing CANVAS_AUTH_MODE, oauth2 or pat");
  if (!baseUrl) throw new Error("Missing CANVAS_BASE_URL.");

  if (authMode === "pat") {
    const token = env.CANVAS_TOKEN;
    if (!token) throw new Error("Missing CANVAS_TOKEN (PAT auth).");
    return {
      async getAuthHeader() {
        return { Authorization: `Bearer ${token}` };
      },
    };
  }

  if (authMode === "oauth2") {
    const clientId = env.CANVAS_CLIENT_ID;
    const clientSecret = env.CANVAS_CLIENT_SECRET;
    const redirectUri = env.REDIRECT_URI;

    if (!clientId || !clientSecret || !redirectUri) {
      throw new Error(
        "Missing CANVAS_CLIENT_ID, CANVAS_CLIENT_SECRET or REDIRECT_URI (OAuth2 auth).",
      );
    }

    const cached = readTokenFromDisk();
    let accessToken = cached?.access_token || null;
    let refreshToken = cached?.refresh_token || null;
    let tokenExpiry = cached?.expires_at || 0;

    async function refreshAccessToken() {
      if (!refreshToken) {
        throw new Error(
          "No refresh_token found. Run `npm run oauth2:login` to obtain tokens.",
        );
      }
      const res = await fetchApi(`${baseUrl}/login/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          refresh_token: refreshToken,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`OAuth2 refresh failed: ${text}`);
      }
      const data = await res.json();
      accessToken = data.access_token;
      refreshToken = data.refresh_token || refreshToken;
      tokenExpiry = Date.now() + (data.expires_in ?? 3600) * 1000;
      writeTokenToDisk({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: tokenExpiry,
      });
      return accessToken;
    }

    async function ensureAccessToken() {
      if (!accessToken) {
        throw new Error(
          "No access token present. Run `npm run oauth2:login` to authenticate.",
        );
      }
      if (Date.now() >= tokenExpiry) await refreshAccessToken();
      return accessToken;
    }

    return {
      async getAuthHeader() {
        const token = await ensureAccessToken();
        return { Authorization: `Bearer ${token}` };
      },
    };
  }

  throw new Error(`Unknown CANVAS_AUTH_MODE: ${authMode}`);
}
