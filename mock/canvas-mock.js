// mock/canvas-mock.js
//
// A small fake Canvas for building and testing on a personal machine without
// touching any real Canvas. Serves:
//   REST API   GET /api/v1/courses/:id, GET /api/v1/courses/:id/settings
//   OAuth2     GET /login/oauth2/auth (auto-approves), POST /login/oauth2/token
//   UI         GET / (dashboard when signed in), /login/canvas sign-in form,
//              /courses/:id (course home with course menu)
//   SSO        GET /login sends the browser to a Microsoft-style sign-in page
//              served on "localhost" (Canvas itself is on 127.0.0.1), so it
//              counts as a different host, like a real identity provider
//   Session API GET /api/v1/users/self/profile and /api/v1/courses/:id with
//              the browser's session cookie, "while(1);" prefix like Canvas
//
// Accepted credentials: PAT "mock-pat-token"; OAuth2 client "mock-client" /
// "mock-secret", refresh token "mock-refresh"; UI users "student" and
// "teacher", both with password "password" (see "users" in fixtures.json).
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

export function startMock({ port = 0, fixtures } = {}) {
  const data = fixtures || JSON.parse(fs.readFileSync(path.join(here, "fixtures.json"), "utf8"));
  const accessTokens = new Set([MOCK.pat]);
  const sessions = new Map(); // session id -> UI username
  const ssoCodes = new Map();
  const users = data.users || {};
  const isUser = (u) => u && !u.startsWith("_") && users[u];
  const requests = [];
  let issued = 0;

  const json = (res, status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  const html = (res, status, body, headers = {}) => res.writeHead(status, { "Content-Type": "text/html", ...headers }).end(`<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`);
  const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
  const cookie = (req) => /mock_session=([^;]+)/.exec(req.headers.cookie || "")?.[1];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://mock");
    requests.push({ method: req.method, path: url.pathname, userAgent: req.headers["user-agent"] });

    // ---- Session-cookie API (what a signed-in browser can see)
    const me = users[sessions.get(cookie(req))];
    if (me && !req.headers.authorization && url.pathname.startsWith("/api/v1/")) {
      const guarded = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end("while(1);" + JSON.stringify(body));
      if (url.pathname === "/api/v1/users/self/profile") return guarded(200, { id: me.id, name: me.name, login_id: me.login_id });
      const c = /^\/api\/v1\/courses\/(\d+)$/.exec(url.pathname);
      if (c) {
        const role = me.enrollments?.[c[1]];
        if (!data.courses[c[1]]) return guarded(404, { errors: [{ message: "The specified resource does not exist." }] });
        if (!role) return guarded(401, { status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] });
        return guarded(200, { ...data.courses[c[1]].details, enrollments: [{ type: role.replace("Enrollment", "").toLowerCase(), role, enrollment_state: "active" }] });
      }
    }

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

    // ---- SSO: Canvas on 127.0.0.1 hands off to a sign-in page on localhost
    const port = req.socket.localPort;
    if (url.pathname === "/login" && req.headers.host?.startsWith("127.0.0.1")) {
      return res.writeHead(302, { Location: `http://localhost:${port}/mock-idp/authorize` }).end();
    }
    if (url.pathname === "/mock-idp/authorize") {
      return html(res, 200, `<h2>Sign in (mock identity provider)</h2><form method="post" action="/mock-idp/user">
        <input name="loginfmt" type="text"><input id="idSIButton9" type="submit" value="Next"></form>`);
    }
    if (url.pathname === "/mock-idp/user" && req.method === "POST") {
      const login = new URLSearchParams(await readBody(req)).get("loginfmt") || "";
      return html(res, 200, `<p>${login.replace(/[<>&"]/g, "")}</p><form method="post" action="/mock-idp/pass">
        <input type="hidden" name="login" value="${login.replace(/[<>&"]/g, "")}"><input name="passwd" type="password">
        <input id="idSIButton9" type="submit" value="Sign in"></form>`);
    }
    if (url.pathname === "/mock-idp/pass" && req.method === "POST") {
      const p = new URLSearchParams(await readBody(req));
      if (!isUser(p.get("login")) || p.get("passwd") !== MOCK.password) return html(res, 200, `<p role="alert">Your account or password is incorrect.</p>`);
      const code = Math.random().toString(36).slice(2);
      ssoCodes.set(code, p.get("login"));
      const back = `http://127.0.0.1:${port}/login/callback?code=${code}`;
      return html(res, 200, `<p>Stay signed in?</p><a id="idBtn_Back" href="${back}">No</a> <a id="idSIButton9" href="${back}">Yes</a>`);
    }
    if (url.pathname === "/login/callback") {
      const login = ssoCodes.get(url.searchParams.get("code"));
      ssoCodes.delete(url.searchParams.get("code"));
      if (!login) return html(res, 401, "Invalid sign-in code");
      const id = `s${Math.random().toString(36).slice(2)}`;
      sessions.set(id, login);
      return res.writeHead(302, { Location: "/", "Set-Cookie": `mock_session=${id}; Path=/; HttpOnly` }).end();
    }

    // ---- UI
    if (url.pathname === "/login/canvas" && req.method === "GET") {
      return html(res, 200, `<form method="post" action="/login/canvas">
        <input id="pseudonym_session_unique_id" name="u"><input id="pseudonym_session_password" name="p" type="password">
        <button type="submit">Log in</button></form>`);
    }
    if (url.pathname === "/login/canvas" && req.method === "POST") {
      const p = new URLSearchParams(await readBody(req));
      if (!isUser(p.get("u")) || p.get("p") !== MOCK.password) return html(res, 401, "Invalid username or password");
      const id = `s${Math.random().toString(36).slice(2)}`;
      sessions.set(id, p.get("u"));
      return res.writeHead(302, { Location: "/", "Set-Cookie": `mock_session=${id}; Path=/; HttpOnly` }).end();
    }
    if (url.pathname === "/") {
      if (!sessions.has(cookie(req))) return res.writeHead(302, { Location: "/login/canvas" }).end();
      return html(res, 200, `<nav><a id="global_nav_dashboard_link" href="/">Dashboard</a></nav><h1>Dashboard</h1>`);
    }
    const page = /^\/courses\/(\d+)(\/[a-z]+)?$/.exec(url.pathname);
    if (page) {
      if (!me) return res.writeHead(302, { Location: "/login/canvas" }).end();
      const role = me.enrollments?.[page[1]];
      if (!role) return html(res, 401, "<h1>Unauthorized</h1><p>You don't have access to this course.</p>");
      const kind = role === "StudentEnrollment" ? "student" : "teacher";
      const course = data.courses[page[1]].details;
      const nav = (data.courseNav?.[kind] || []).map((t) => `<li><a href="/courses/${page[1]}/${t.toLowerCase()}">${t}</a></li>`).join("");
      return html(res, 200, `<nav><a id="global_nav_dashboard_link" href="/">Dashboard</a> · ${me.name}</nav>
        <ul id="section-tabs">${nav}</ul><h1>${page[2] ? page[2].slice(1) : course.name}</h1>
        <p>Welcome to ${course.name}.</p>${kind === "teacher" ? "<button>Student View</button>" : ""}`);
    }
    return html(res, 404, "Page not found");
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({ url, requests, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = await startMock({ port: Number(process.env.MOCK_PORT || 4010) });
  console.log(`Mock Canvas running at ${m.url}`);
  console.log(`Use CANVAS_BASE_URL=${m.url} with CANVAS_AUTH_MODE=pat and CANVAS_TOKEN=${MOCK.pat}`);
}
