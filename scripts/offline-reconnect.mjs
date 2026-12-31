// Run in a disposable checkout without dist. No production files or project settings are changed.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "vite";
function certificate() {
  const temp = fs.mkdtempSync(path.resolve(".offline-cert-"));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
      ],
      { cwd: temp, stdio: "pipe" },
    );
    return {
      key: fs.readFileSync(path.join(temp, "key.pem")),
      cert: fs.readFileSync(path.join(temp, "cert.pem")),
    };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function scenario(host, withdraw) {
  const require = createRequire(import.meta.url);
  require("tsx/cjs");
  const { startGameViaPlayBall } = require("../e2e/utils/helpers.flows.ts");
  const { waitForLogLines } = require("../e2e/utils/helpers.gameplay.ts");

  const tls = certificate();
  const spki = new crypto.X509Certificate(tls.cert).publicKey.export({
    type: "spki",
    format: "der",
  });
  const pin = crypto.createHash("sha256").update(spki).digest("base64");
  const id = "019b7530-5d00-7001-8000-000000860553",
    at = Math.floor(Date.now() / 86400000) * 86400000;
  let outage = false,
    leases = 0,
    revoked = 0,
    hold = false,
    delayed = [],
    sent = [];
  const origin = host === "blipit.net" ? "https://blipit.net" : "https://legends.blipit.net";
  const server = https.createServer(tls, (req, res) => {
    const host = req.headers.host;
    const url = new URL(req.url, "https://" + host);
    if (host === "e.gumlark.com") {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-methods", "POST,OPTIONS");
      res.setHeader(
        "access-control-allow-headers",
        req.headers["access-control-request-headers"] || "*",
      );
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
      }
      if (url.pathname === "/i/v1/analytics/events") {
        assert.equal(req.headers.authorization, "Bearer phc_synthetic");
        let raw = "";
        req.on("data", (d) => (raw += d));
        req.on("end", () => {
          const { batch } = JSON.parse(raw);
          assert.equal(batch.length, 1);
          const [ev] = batch;
          sent.push(ev);
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ results: { [ev.uuid]: { result: "ok" } } }));
        });
        return;
      }
      res.writeHead(204);
      return res.end();
    }
    if (host === "profiles.blipit.net") {
      if (req.headers.origin !== origin) {
        res.writeHead(403);
        return res.end();
      }
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-credentials", "true");
      res.setHeader("access-control-allow-methods", "POST");
      res.setHeader("access-control-allow-headers", "x-blipit-intent");
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
      }
      if (url.pathname === "/api/withdraw") {
        revoked++;
        res.writeHead(204);
        return res.end();
      }
      leases++;
      if (outage) {
        res.writeHead(503);
        return res.end();
      }
      if (hold) {
        delayed.push(res);
        return;
      }
      return res.end(
        JSON.stringify({
          checkedAt: Date.now() - 2000,
          expiresAt: at + 365 * 86400000,
          binding: crypto.createHash("sha256").update(id).digest("hex"),
        }),
      );
    }
    if (
      !["blipit.net", "legends.blipit.net"].includes(host) ||
      url.pathname.startsWith("/_vercel")
    ) {
      res.writeHead(204);
      return res.end();
    }
    let file = path.resolve(
      "dist",
      "." + url.pathname,
      url.pathname.endsWith("/") ? "index.html" : "",
    );
    if (!file.startsWith(path.resolve("dist") + path.sep)) return res.end();

    if (!fs.existsSync(file)) file = path.resolve("dist/index.html");
    const type =
      {
        ".html": "text/html",
        ".js": "application/javascript",
        ".css": "text/css",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
        ".woff2": "font/woff2",
        ".png": "image/png",
      }[path.extname(file)] || "application/octet-stream";
    res.setHeader("Content-Type", type);
    if (file.endsWith("visits.js"))
      return res.end(fs.readFileSync(file, "utf8").replace(/phc_\w+/g, "phc_synthetic"));
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let b;
  try {
    b = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: [
        "--host-resolver-rules=MAP * 127.0.0.1:" + server.address().port,
        "--ignore-certificate-errors-spki-list=" + pin,
        "--disable-quic",
        "--no-proxy-server",
        "--disable-background-networking",
      ],
    });

    const ctx = await b.newContext({
      baseURL: origin,
      userAgent: "Synthetic gameplay",
      storageState: {
        cookies: [],
        origins: [
          {
            origin,
            localStorage: [
              { name: "ballgame:studioIntroSeen", value: "1" },
              { name: "gameView", value: '"classic"' },
            ],
          },
        ],
      },
    });
    // Observe only synthetic event metadata before encryption to check identity across reloads.
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { value: false });
      const encode = TextEncoder.prototype.encode;
      TextEncoder.prototype.encode = function (input) {
        if (typeof input === "string" && input.startsWith("[{") && input.includes("game_started")) {
          try {
            const row = JSON.parse(input).find((x) => x.event?.name === "game_started");
            if (row && !window.original) window.original = { uuid: row.uuid, time: row.time };
          } catch {
            /* Ignore non-queue encodings. */
          }
        }
        return encode.call(this, input);
      };
    });
    await ctx.addCookies([
      {
        name: "blipit_player",
        value: encodeURIComponent(JSON.stringify({ a: "yes", at })),
        domain: ".blipit.net",
        path: "/",
      },
      { name: "blipit_id", value: id, domain: ".blipit.net", path: "/" },
    ]);
    const p = await ctx.newPage();
    p.setDefaultTimeout(16000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.name));

    await p.goto("/", { waitUntil: "domcontentloaded" });
    await p.getByTestId("home-screen").waitFor();
    await p.waitForFunction((id) => window.blipitReport?.browserProfileId?.() === id, id);
    if (withdraw) {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.getByTestId("header-more").click();
      await p.getByTestId("header-settings").click();
    } else {
      await p.getByRole("button", { name: "Settings" }).click();
    }
    const toggle = p.getByRole("checkbox", { name: "Count offline play" });
    await expect(toggle).toBeChecked();
    const backup = p.getByRole("link", { name: "Back up or restore progress" });
    const recording = p.getByRole("checkbox", { name: "Record my visits" });
    await expect(backup).toBeVisible();
    await expect(recording).toBeVisible();
    const backupBox = await backup.boundingBox();
    const recordingBox = await recording.boundingBox();
    assert.ok(backupBox.y + backupBox.height <= recordingBox.y);
    await p.waitForFunction(() => localStorage.getItem("blipit:offlineRevision") === "1");
    if (withdraw) {
      await toggle.scrollIntoViewIfNeeded();
      await toggle.focus();
      await p.keyboard.press("Space");
      await expect(toggle).not.toBeChecked();
      await p.waitForFunction(() => !localStorage.getItem("blipit:offlineRevision"));
      await toggle.check();
      await p.waitForFunction(() => localStorage.getItem("blipit:offlineRevision") === "3");
    }
    await p.keyboard.press("Escape");
    if (withdraw) await p.setViewportSize({ width: 1280, height: 720 });
    await p.evaluate(() => navigator.serviceWorker.register("/sw.js").then(() => true));
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      timeout: 35000,
    });
    outage = true;
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.getByTestId("home-screen").waitFor();
    assert.equal(await p.evaluate(() => window.blipitReport?.browserProfileId?.()), undefined);
    await ctx.setOffline(true);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.getByTestId("home-screen").waitFor();
    const baseline = leases;
    await startGameViaPlayBall(p, { seed: "offline", pacing: "fast" });
    await waitForLogLines(p, 3, 25000);
    assert.equal(leases, baseline);
    await p.waitForFunction(() => !!window.original);
    const original = await p.evaluate(() => window.original);
    await p.evaluate(() => navigator.locks.request("blipit:offline:legends", () => true));
    assert.equal(sent.length, 0);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => !!window.blipitReport);
    await ctx.setOffline(false);
    await expect.poll(() => leases).toBeGreaterThan(baseline);
    assert.equal(sent.length, 0);
    outage = false;
    hold = true;
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => !!window.blipitReport);
    await expect.poll(() => delayed.length).toBeGreaterThan(0);
    assert.equal(sent.length, 0);
    const before = revoked;
    if (withdraw) await p.evaluate(() => window.blipitReport.setAnswer("no"));
    hold = false;
    for (const res of delayed.splice(0))
      res.end(
        JSON.stringify({
          checkedAt: Date.now() - 1000,
          expiresAt: at + 365 * 86400000,
          binding: crypto.createHash("sha256").update(id).digest("hex"),
        }),
      );
    if (withdraw) {
      await p.waitForFunction(() => !localStorage.getItem("blipit:profileWithdrawal"));
      assert.ok(revoked > before);
    } else {
      await expect.poll(() => sent.filter((x) => x.event === "game_started").length).toBe(1);
      assert.equal(sent.filter((x) => x.event === "game_started").length, 1);
      const ev = sent.find((x) => x.event === "game_started");
      assert.equal(ev.uuid, original.uuid);
      assert.equal(Date.parse(ev.timestamp), original.time);
      assert.equal(ev.distinct_id, id);
    }
    await ctx.setOffline(true);
    await ctx.setOffline(false);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => !!window.blipitReport);
    if (!withdraw) await p.waitForFunction(() => !!window.blipitReport.browserProfileId?.());
    await p.evaluate(() => navigator.locks.request("blipit:offline:legends", () => true));
    assert.equal(sent.filter((x) => x.event === "game_started").length, withdraw ? 0 : 1);
    if (withdraw) {
      assert.equal(sent.length, 0);
      assert.equal(
        await p.evaluate(async () =>
          (await indexedDB.databases()).some((d) => d.name === "blipit:offline:legends"),
        ),
        false,
      );
    }
    assert.deepEqual(errors, []);
    process.stdout.write(
      host +
        " " +
        (withdraw
          ? "late approval after withdrawal, DB removed, no sends"
          : "delayed approval, one original game_started, stable UUID/time, no duplicate after reload") +
        "\n",
    );
  } finally {
    await b?.close();
    server.closeAllConnections();
    server.close();
  }
}

// An existing build is never overwritten. The test uses the normal game build.
assert.ok(fs.existsSync("src/shared/utils/offline.ts"));
fs.mkdirSync("dist");
try {
  await build({ logLevel: "warn" });
  await scenario("blipit.net", false);
  await scenario("legends.blipit.net", true);
} finally {
  fs.rmSync("dist", { recursive: true, force: true });
}
