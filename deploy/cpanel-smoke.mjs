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
const fixtureKey = "masom-cpanel-smoke-key";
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

const fixture = createServer((request, response) => {
  const { pathname } = new URL(request.url, base);
  if (request.method !== "GET" || request.headers.apikey !== fixtureKey) {
    response.writeHead(403).end();
    return;
  }
  if (!pathname.startsWith("/rest/v1/")) {
    response.writeHead(404).end();
    return;
  }

  const rows = pathname === "/rest/v1/announcements" ? [announcement] : [];
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(rows));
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
      MASOM_READ_ONLY: "1",
      MASOM_APP_ORIGIN: publicOrigin,
    },
  },
);
const closed = once(app, "close");

function request(route, headers) {
  return fetch(`${base}${route}`, {
    headers,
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
  const blockedWrite = await fetch(`${base}/contacts`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(blockedWrite.status, 405, "Staging blocks form writes");
  assert.equal(blockedWrite.headers.get("allow"), "GET, HEAD");
  await blockedWrite.text();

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
  const login = await request(loginUrl.pathname + loginUrl.search);
  assert.equal(login.status, 200, "Admin login");
  assert.ok((await login.text()).includes("Welcome back"), "Expected the login form");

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
