// mock/canvas-mock.js
//
// A small fake Canvas for building and testing on a personal machine without
// touching any real Canvas. Serves:
//   REST API   GET /api/v1/courses/:id, GET /api/v1/courses/:id/settings
//   OAuth2     GET /login/oauth2/auth (auto-approves), POST /login/oauth2/token
//   UI         GET / (dashboard when signed in), /login/canvas sign-in form,
//              /courses/:id (course nav), /courses/:id/external_tools/:id
//              (tool iframe) and a made-up Atomic Assessments stand-in
//              (mock/atomic-mock.html) that records imports and saves in
//              `atomic` so tests can check what a tool did
//
// Accepted credentials: PAT "mock-pat-token"; OAuth2 client "mock-client" /
// "mock-secret", refresh token "mock-refresh"; UI user "student" / "password".
//
//   npm run mock               (port 4010, or MOCK_PORT)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const MOCK = {
  pat: "mock-pat-token",
  clientId: "mock-client",
  clientSecret: "mock-secret",
  refreshToken: "mock-refresh",
  authCode: "mock-code",
  user: "student",
  password: "password",
};

export const ATOMIC_TOOL_ID = 77;

export function startMock({ port = 0, fixtures } = {}) {
  const data = fixtures || JSON.parse(fs.readFileSync(path.join(here, "fixtures.json"), "utf8"));
  const accessTokens = new Set([MOCK.pat]);
  const sessions = new Set();
  const requests = [];
  // Atomic Assessments stand-in: activities created by QTI imports, and saved assessments.
  const atomic = { imports: [], saves: [], activities: {}, titles: {} };
  let issued = 0;

  const json = (res, status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  const html = (res, status, body, headers = {}) => res.writeHead(status, { "Content-Type": "text/html", ...headers }).end(`<!doctype html><html><body>${body}</body></html>`);
  const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const cookie = (req) => /mock_session=([^;]+)/.exec(req.headers.cookie || "")?.[1];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://mock");
    requests.push({ method: req.method, path: url.pathname, userAgent: req.headers["user-agent"] });

    // ---- REST API
    const api = /^\/api\/v1\/courses\/(\d+)(\/settings)?$/.exec(url.pathname);
    if (api && req.method === "GET") {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
      if (!token || !accessTokens.has(token)) return json(res, 401, { errors: [{ message: "Invalid access token." }] });
      const course = data.courses[api[1]];
      if (!course) return json(res, 404, { errors: [{ message: "The specified resource does not exist." }] });
      return json(res, 200, api[2] ? course.settings : course.details);
    }

    // ---- OAuth2
    if (url.pathname === "/login/oauth2/auth") {
      if (url.searchParams.get("client_id") !== MOCK.clientId) return html(res, 400, "unknown client");
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", MOCK.authCode);
      return res.writeHead(302, { Location: back.toString() }).end();
    }
    if (url.pathname === "/login/oauth2/token" && req.method === "POST") {
      const p = new URLSearchParams(await readBody(req));
      if (p.get("client_id") !== MOCK.clientId || p.get("client_secret") !== MOCK.clientSecret) return json(res, 401, { error: "invalid_client" });
      const okGrant =
        (p.get("grant_type") === "refresh_token" && p.get("refresh_token") === MOCK.refreshToken) ||
        (p.get("grant_type") === "authorization_code" && p.get("code") === MOCK.authCode);
      if (!okGrant) return json(res, 400, { error: "invalid_grant" });
      const access = `mock-access-${++issued}`;
      accessTokens.add(access);
      return json(res, 200, { access_token: access, token_type: "Bearer", expires_in: 3600, ...(p.get("grant_type") === "authorization_code" ? { refresh_token: MOCK.refreshToken } : {}) });
    }

    // ---- UI
    if (url.pathname === "/login/canvas" && req.method === "GET") {
      return html(res, 200, `<form method="post" action="/login/canvas">
        <input id="pseudonym_session_unique_id" name="u"><input id="pseudonym_session_password" name="p" type="password">
        <button type="submit">Log in</button></form>`);
    }
    if (url.pathname === "/login/canvas" && req.method === "POST") {
      const p = new URLSearchParams(await readBody(req));
      if (p.get("u") !== MOCK.user || p.get("p") !== MOCK.password) return html(res, 401, "Invalid username or password");
      const id = `s${Math.random().toString(36).slice(2)}`;
      sessions.add(id);
      return res.writeHead(302, { Location: "/", "Set-Cookie": `mock_session=${id}; Path=/; HttpOnly` }).end();
    }
    // ---- Course pages and the Atomic Assessments stand-in (signed-in users only)
    const coursePage = /^\/courses\/(\d+)(?:\/external_tools\/(\d+))?$/.exec(url.pathname);
    if (coursePage || url.pathname.startsWith("/mock-atomic/")) {
      if (!sessions.has(cookie(req))) return res.writeHead(302, { Location: "/login/canvas" }).end();
    }
    if (coursePage && !coursePage[2]) {
      return html(res, 200, `<nav><a id="global_nav_dashboard_link" href="/">Dashboard</a></nav>
        <nav id="section-tabs"><a href="/courses/${coursePage[1]}">Home</a><a href="/courses/${coursePage[1]}/external_tools/${ATOMIC_TOOL_ID}">Atomic Assessments</a></nav>`);
    }
    if (coursePage) {
      return html(res, 200, `<nav><a id="global_nav_dashboard_link" href="/">Dashboard</a></nav>
        <iframe id="tool_content" name="tool_content" src="/mock-atomic/app?course=${coursePage[1]}" width="1200" height="800"></iframe>`);
    }
    if (url.pathname === "/mock-atomic/app") {
      return res.writeHead(200, { "Content-Type": "text/html" }).end(fs.readFileSync(path.join(here, "atomic-mock.html")));
    }
    if (url.pathname === "/mock-atomic/import" && req.method === "POST") {
      const course = url.searchParams.get("course");
      const body = JSON.parse(await readBody(req));
      atomic.imports.push({ course, ...body });
      if (body.format !== "QTI" || !/\.zip$/i.test(body.name)) return json(res, 400, { error: "expected a QTI zip" });
      // The real tool reads the quiz title from the package; the stand-in uses the
      // title the test registered for this file name, or the file name.
      const title = atomic.titles?.[body.name] || body.name.replace(/\.zip$/i, "");
      (atomic.activities[course] ||= []).push(title);
      return json(res, 200, { activity: title });
    }
    if (url.pathname === "/mock-atomic/activities") {
      return json(res, 200, atomic.activities[url.searchParams.get("course")] || []);
    }
    if (url.pathname === "/mock-atomic/save" && req.method === "POST") {
      atomic.saves.push({ course: url.searchParams.get("course"), ...JSON.parse(await readBody(req)) });
      return json(res, 200, { ok: true });
    }

    if (url.pathname === "/") {
      if (!sessions.has(cookie(req))) return res.writeHead(302, { Location: "/login/canvas" }).end();
      return html(res, 200, `<nav><a id="global_nav_dashboard_link" href="/">Dashboard</a></nav><h1>Dashboard</h1>`);
    }
    return html(res, 404, "Page not found");
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({ url, requests, atomic, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = await startMock({ port: Number(process.env.MOCK_PORT || 4010) });
  console.log(`Mock Canvas running at ${m.url}`);
  console.log(`Use CANVAS_BASE_URL=${m.url} with CANVAS_AUTH_MODE=pat and CANVAS_TOKEN=${MOCK.pat}`);
}
