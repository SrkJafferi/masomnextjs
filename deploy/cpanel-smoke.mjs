import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

const appRoot = process.argv[2];
assert.ok(appRoot, "Pass the staged application directory");

const port = process.env.CPANEL_SMOKE_PORT || "3100";
const base = `http://127.0.0.1:${port}`;
const writable = process.env.CPANEL_SMOKE_WRITABLE === "1";
const fixtureKey = "masom-cpanel-smoke-key";
const posterName = "fixture-poster.webp";
const programTitle = "Poster fixture program";
const httpsHeaders = { "X-Forwarded-Proto": "https" };
const publicOrigin = "https://masom.example";
const message = "MASOM cPanel announcement fixture";
const announcement = {
  id: "04cdb787-7bba-4b49-ae23-8a458168a82d",
  message,
  link_url: null,
  link_label: null,
  starts_at: null,
  expires_at: null,
};

const testUser = {
  id: "ee54363b-3c91-44c5-bdc5-646164aa96db",
  aud: "authenticated",
  role: "authenticated",
  email: "admin@masom.example",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2025-01-01T00:00:00Z",
};
const password = "synthetic-ci-password";
const accessToken = [
  { alg: "HS256", typ: "JWT" },
  {
    sub: testUser.id,
    aud: testUser.aud,
    role: testUser.role,
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
  "test-signature",
]
  .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
  .join(".");
let signedOut = false;
let unexpectedWrites = 0;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

const fixture = createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, base);
  if (request.headers.apikey !== fixtureKey) {
    response.writeHead(403).end();
    return;
  }
  if (pathname === "/auth/v1/token" && request.method === "POST") {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const input = JSON.parse(raw);
    if (
      searchParams.get("grant_type") !== "password" ||
      input.email !== testUser.email ||
      input.password !== password
    ) {
      json(response, 400, { code: "invalid_credentials", message: "Invalid login" });
      return;
    }
    json(response, 200, {
      access_token: accessToken,
      refresh_token: "fixture-refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      user: testUser,
    });
    return;
  }
  const authenticated = request.headers.authorization === `Bearer ${accessToken}`;
  if (pathname === "/auth/v1/logout" && request.method === "POST") {
    signedOut = authenticated && searchParams.get("scope") === "local";
    response.writeHead(signedOut ? 204 : 403).end();
    return;
  }
  if (pathname === "/storage/v1/object/list/programs" && request.method === "POST") {
    request.resume();
    json(
      response,
      authenticated ? 200 : 401,
      authenticated
        ? [
            {
              id: "fixture-poster-id",
              name: posterName,
              created_at: "2025-01-01T00:00:00Z",
              metadata: { size: 12000 },
            },
          ]
        : {},
    );
    return;
  }
  if (request.method !== "GET") {
    unexpectedWrites++;
    response.writeHead(403).end();
    return;
  }
  if (pathname === "/auth/v1/user") {
    json(response, authenticated ? 200 : 401, authenticated ? testUser : {});
    return;
  }
  if (!pathname.startsWith("/rest/v1/")) {
    response.writeHead(404).end();
    return;
  }
  let rows = [];
  if (pathname === "/rest/v1/announcements") rows = [announcement];
  if (pathname === "/rest/v1/profiles" && authenticated) rows = [{ role: "admin" }];
  if (pathname === "/rest/v1/programs" && authenticated) {
    rows = [{ title: programTitle, poster_path: posterName }];
  }
  json(response, 200, rows);
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");

const app = spawn(
  process.execPath,
  ["--disable-wasm-trap-handler", path.join(appRoot, "app.js")],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PORT: port,
      SUPABASE_URL: `http://127.0.0.1:${fixture.address().port}`,
      SUPABASE_ANON_KEY: fixtureKey,
      MASOM_STAGING: "1",
      MASOM_READ_ONLY: writable ? "0" : "1",
      MASOM_APP_ORIGIN: publicOrigin,
    },
  },
);
const closed = once(app, "close");

function request(route, headers) {
  return fetch(`${base}${route}`, {
    headers: { ...httpsHeaders, ...headers },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
}

try {
  let home;
  const deadline = Date.now() + 30_000;
  while (!home && Date.now() < deadline) {
    assert.equal(
      app.exitCode,
      null,
      "The standalone server exited before serving requests",
    );
    home = await request("/").catch(() => undefined);
    if (!home) await setTimeout(250);
  }
  assert.ok(home, "The standalone server did not start");
  assert.equal(home.status, 200, "Homepage");
  assert.equal(home.headers.get("x-robots-tag"), "noindex, nofollow");
  const writeProbe = await fetch(`${base}/api/admin/programs/posters`, {
    method: "POST",
    headers: httpsHeaders,
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(writeProbe.status, 405, "The poster API supports GET only");
  assert.equal(await writeProbe.text(), writable ? "" : "This deployment is read-only.");

  const guestPosters = await request("/api/admin/programs/posters");
  assert.equal(guestPosters.status, 401, "The poster list requires an admin session");
  await guestPosters.text();

  const html = await home.text();
  assert.ok(html.includes(message), "Homepage should render the Supabase fixture");
  const stylesheet = html.match(/href="(\/_next\/static\/[^"\s]+\.css(?:\?[^"\s]*)?)"/);
  assert.ok(stylesheet, "Expected a stylesheet URL in the homepage");
  const css = await request(stylesheet[1]);
  assert.equal(css.status, 200, "Next.js stylesheet");
  assert.match(css.headers.get("content-type"), /^text\/css/);
  assert.ok((await css.text()).length > 0, "Expected a nonempty stylesheet");

  const programs = await request("/events-schedule");
  assert.equal(programs.status, 200, "Events schedule");
  assert.ok(
    (await programs.text()).includes("<title>Program Calendar | MASOM</title>"),
    "Expected the program calendar",
  );

  const admin = await request("/admin");
  assert.equal(admin.status, 307, "Guest access to admin");
  const loginUrl = new URL(admin.headers.get("location"), base);
  assert.equal(loginUrl.origin, publicOrigin, "Guest redirect uses the public hostname");
  assert.equal(loginUrl.pathname, "/admin/login");
  assert.equal(loginUrl.searchParams.get("redirectTo"), "/admin");
  const insecureLogin = await fetch(`${base}${loginUrl.pathname}${loginUrl.search}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(insecureLogin.status, 307, "HTTP login upgrades to HTTPS");
  assert.equal(insecureLogin.headers.get("location"), loginUrl.href);
  await insecureLogin.text();

  const login = await request(loginUrl.pathname + loginUrl.search);
  assert.equal(login.status, 200, "Admin login");
  assert.ok((await login.text()).includes('action="/api/admin/session"'), "Login form");

  function postSession(fields, origin = publicOrigin, cookie = "") {
    return fetch(`${base}/api/admin/session`, {
      method: "POST",
      headers: { ...httpsHeaders, Origin: origin, Cookie: cookie },
      body: new URLSearchParams(fields),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
  }

  const foreign = await postSession({}, "https://unrelated.example");
  assert.equal(foreign.status, 403, "Cross-origin sign-in is denied");
  await foreign.text();

  const badLogin = await postSession({
    email: testUser.email,
    password: "wrong-password",
  });
  assert.equal(badLogin.status, 303, "Invalid sign-in returns to the form");
  const badLoginUrl = new URL(badLogin.headers.get("location"));
  assert.equal(badLoginUrl.searchParams.get("error"), "credentials");
  await badLogin.text();
  const retry = await request(badLoginUrl.pathname + badLoginUrl.search, httpsHeaders);
  assert.equal(retry.status, 200, "Login error page");
  assert.ok((await retry.text()).includes("Incorrect email or password."));

  const successful = await postSession({
    email: testUser.email,
    password,
    redirectTo: "/admin/programs",
  });
  assert.equal(successful.status, 303, "Successful sign-in redirects");
  assert.equal(successful.headers.get("location"), publicOrigin + "/admin/programs");
  const sessionCookies = successful.headers.getSetCookie();
  assert.ok(sessionCookies.some((cookie) => /; Secure(?:;|$)/i.test(cookie)));
  const cookie = sessionCookies.map((value) => value.split(";")[0]).join("; ");
  assert.ok(cookie, "Supabase session cookie");
  await successful.text();

  const posters = await request("/api/admin/programs/posters", { Cookie: cookie });
  assert.equal(posters.status, 200, "An admin can read the poster library");
  assert.equal(posters.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await posters.json(), [
    {
      name: posterName,
      url: `http://127.0.0.1:${fixture.address().port}/storage/v1/object/public/programs/${posterName}`,
      createdAt: "2025-01-01T00:00:00Z",
      sizeBytes: 12000,
      usedBy: [programTitle],
    },
  ]);

  const knownAdmin = await request("/admin/login", { Cookie: cookie });
  assert.equal(knownAdmin.status, 307, "The login page recognizes the signed-in admin");
  assert.equal(new URL(knownAdmin.headers.get("location"), base).pathname, "/admin");
  await knownAdmin.text();

  const logout = await postSession({ intent: "sign-out" }, publicOrigin, cookie);
  assert.equal(logout.status, 303, "Signed-out session returns to the login page");
  assert.equal(logout.headers.get("location"), publicOrigin + "/admin/login");
  assert.ok(signedOut, "Staging signs out only the active session");
  assert.equal(unexpectedWrites, 0, "No app data writes occur during authentication");
  await logout.text();

  const image = await request("/_next/image?url=%2Fbrand%2Flogin-mosque.jpg&w=640&q=75", {
    Accept: "image/webp",
  });
  assert.equal(image.status, 200, "Next.js optimized image");
  assert.equal(image.headers.get("content-type"), "image/webp");
  assert.ok((await image.arrayBuffer()).byteLength > 1000, "Expected an optimized image");

  console.log(
    "Verified homepage data, CSS, events, admin guard, login and image optimizer",
  );
} finally {
  app.kill();
  try {
    await closed;
  } finally {
    const fixtureClosed = once(fixture, "close");
    fixture.close();
    await fixtureClosed;
  }
}
