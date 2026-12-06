// core/canvas-api/client.js
// Minimal Canvas REST client. Tools add their own endpoint helpers in api.js.
import { createAuth } from "./auth.js";
import { readPackageVersion } from "../workspace.js";

const fetchApi = (...args) => globalThis.fetch(...args);

export function createCanvasClient(env = process.env) {
  const baseUrl = env.CANVAS_BASE_URL;
  if (!baseUrl) throw new Error("Missing CANVAS_BASE_URL.");

  const root = baseUrl.replace(/\/+$/, "");
  const auth = createAuth(env);
  const userAgent =
    env.CANVAS_USER_AGENT || `canvas-toolkit/${readPackageVersion()}`;

  async function request(method, path, body) {
    const headers = {
      Accept: "application/json",
      "User-Agent": userAgent,
      ...(await auth.getAuthHeader()),
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await fetchApi(`${root}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Canvas API failed (${res.status}) ${method} ${path}\n${text}`.trim(),
      );
    }
    return res.json();
  }

  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    put: (path, body) => request("PUT", path, body),
  };
}
