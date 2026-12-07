#!/usr/bin/env node
/**
 * Headless end-to-end smoke test (playwright-core + a local Chrome) against the real engine.
 *
 *   npm run dev  (client)  +  engine on :3000   →   npm run smoke   (screenshots in ./smoke-shots, exit 1 on any problem)
 *
 * Env: CLIENT (default http://localhost:5174), ENGINE, OUT, CHROME.
 * Walks: loading → intro → idle → base spin (balance) → cascade rig (mid-cascade + multiplier step) → mystery rig →
 * big win rig (title + skip) → free spins rig (intro, a free spin, outro) → buy → multiplier above x16 → turbo →
 * quick stop (tap) → autoplay x3 → failed /spin (rollback) → portrait. Uses the dev hook `window.__game`.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CLIENT = process.env.CLIENT || "http://localhost:5174";
const ENGINE = process.env.ENGINE || "http://localhost:3000";
const OUT = path.resolve(process.env.OUT || "./smoke-shots");
const CHROME =
  process.env.CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error("No Chrome/Edge found — set CHROME=<path to chrome.exe>");
fs.mkdirSync(OUT, { recursive: true });

const url = `${CLIENT}/?engine=${encodeURIComponent(ENGINE)}&playerId=smoke-${Date.now()}`;
const problems = [];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
let expectSpinFailure = false;
page.on("console", (m) => {
  if (m.type() !== "error") return;
  const t = m.text();
  if (expectSpinFailure && (t.includes("/spin failed") || t.includes("engine unreachable"))) return;
  problems.push(`console.error: ${t.slice(0, 200)}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("requestfailed", (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on("response", (r) => {
  if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`);
});

const state = () => page.evaluate(() => globalThis.__game?.fsm.activeKey ?? null);
const ctx = (expr) => page.evaluate((e) => new Function("g", `return (${e})`)(globalThis.__game), expr);
const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, name) });
  log("shot", name);
};
const waitState = async (want, timeoutMs, label) => {
  const t0 = Date.now();
  const list = Array.isArray(want) ? want : [want];
  while (Date.now() - t0 < timeoutMs) {
    const s = await state();
    if (list.includes(s)) return s;
    await sleep(60);
  }
  const s = await state();
  problems.push(`${label}: expected ${list.join("|")}, got ${s} after ${timeoutMs}ms`);
  return s;
};
const tap = () => {
  const v = page.viewportSize();
  return page.mouse.click(v.width / 2, v.height * 0.47);
};
/** Plays out whatever round is running (taps through the free-spins popups) until Idle. */
const settle = async (label, timeoutMs = 240000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state();
    if (s === "idle" && !(await ctx("g.ctx.autoplay.active"))) return true;
    if (s === "fsIntro" || s === "fsOutro") await tap();
    await sleep(250);
  }
  problems.push(`${label}: round did not settle (state ${await state()})`);
  return false;
};
/** One round with a one-shot `mode` (rig / buy) from Idle. */
const play = (mode) => ctx(`(g.ctx.mode = ${mode ? JSON.stringify(mode) : "null"}, g.fsm.go("spinning"), 1)`);
const balanceCheck = async (label, before, cost) => {
  const r = await ctx("({win: g.ctx.response?.roundWin, bal: g.ctx.displayBalance, srv: g.ctx.response?.balance})");
  if (Math.abs(before - cost + r.win - r.bal) > 0.005 || Math.abs(r.bal - r.srv) > 0.005) problems.push(`${label}: balance ${before} - ${cost} + ${r.win} != ${r.bal} (server ${r.srv})`);
  return r;
};

for (let i = 0; ; i++) {
  try {
    await page.goto(url, { waitUntil: "load", timeout: 10000 });
    break;
  } catch (e) {
    if (i > 10) throw e;
    await sleep(1000);
  }
}
log("loaded", url);
await page.waitForFunction(() => !!document.querySelector("canvas"), null, { timeout: 30000 });
await sleep(300);
await shot("00a-loading.png");
await page.waitForLoadState("networkidle", { timeout: 90000 }).catch(() => {});
await sleep(1500);
await shot("00b-intro.png");
for (let i = 0; i < 60 && !(await page.evaluate(() => !!globalThis.__game)); i++) {
  await tap();
  await sleep(700);
}
await waitState("idle", 15000, "boot");
await sleep(1000);
await shot("01-idle-landscape.png");

// base spin (space bar)
let before = await ctx("g.ctx.displayBalance");
await page.keyboard.press("Space");
await sleep(250);
await shot("02-spinning.png");
await settle("spin #1");
await balanceCheck("spin #1", before, await ctx("g.ctx.bet"));

// cascade rig: mid-cascade + multiplier step
before = await ctx("g.ctx.displayBalance");
await play("Cascade");
await waitState("tumble", 10000, "cascade tumble");
await sleep(1400);
await shot("03-cascade-wins.png");
await sleep(1500);
await shot("04-cascade-fall.png");
await settle("cascade");
const casc = await balanceCheck("cascade", before, await ctx("g.ctx.bet"));
log("cascade", JSON.stringify(await ctx("({drops: g.ctx.base.drops.length, step: g.ctx.base.drops.at(-1).step, win: g.ctx.response.roundWin})")), casc.win);
await shot("05-after-cascade.png");

// mystery rig
await play("Mystery");
await waitState("tumble", 10000, "mystery tumble");
await sleep(700);
await shot("06-mystery.png");
await settle("mystery");

// big win rig: the title (placeholder) + skip
before = await ctx("g.ctx.displayBalance");
await play("BigWin");
const bw = await waitState(["roundWin", "idle", "fsIntro"], 60000, "big win");
if (bw === "roundWin") {
  const odd = await ctx("g.ctx.response.roundWin / g.ctx.bet");
  await sleep(2800);
  await shot("07-big-win.png");
  if (odd >= 20) {
    await sleep(odd >= 40 ? 4000 : 1200);
    await shot("07b-big-win-tier2.png");
  }
  if (odd >= 40) {
    await sleep(5600);
    await shot("07c-big-win-tier3.png");
  }
  await tap();
  await sleep(600);
  await shot("08-big-win-skipped.png");
}
await settle("big win");
log("big win", JSON.stringify(await ctx("({win: g.ctx.response.roundWin, odd: g.ctx.response.roundWin / g.ctx.bet})")));

// free spins rig
before = await ctx("g.ctx.displayBalance");
await play("FreeSpins");
await waitState("fsIntro", 120000, "fs intro");
await sleep(2500);
await shot("09-fs-intro.png");
const fsInfo = await ctx("({spins: g.ctx.freeSpins.spins, n: g.ctx.freeSpins.spinsList.length})");
await tap();
await waitState("fsSpin", 10000, "fs spin");
await sleep(2200);
await shot("10-free-spin.png");
await waitState("fsOutro", 300000, "fs outro");
await sleep(1300);
await shot("11a-fs-outro-in.png");
await sleep(2500);
await shot("11-fs-outro.png");
await settle("free spins");
await balanceCheck("free spins", before, await ctx("g.ctx.bet"));
log("free spins", JSON.stringify(fsInfo));
if (fsInfo.spins !== fsInfo.n) problems.push(`free spins: ${fsInfo.spins} awarded, ${fsInfo.n} played`);

// bonus buy (100x) at the smallest bet
await ctx("(g.ctx.bet = g.ctx.bets[0], g.ctx.updateUI(), 1)");
before = await ctx("g.ctx.displayBalance");
await play("buy:FS_3SC");
await settle("buy");
await balanceCheck("buy FS_3SC", before, 100 * (await ctx("g.ctx.bet")));
await ctx("(g.ctx.bet = 1, g.ctx.updateUI(), 1)");

// multiplier above the art's x16 (presentation only, from Idle)
await ctx("(g.ctx.ladder.advance(6, false), 1)");
await sleep(3500);
await shot("12-multiplier-x64.png");
await ctx("(g.ctx.ladder.reset([]), 1)");
await sleep(1000);

// turbo
await ctx("(g.ctx.turbo = true, 1)");
let t0 = Date.now();
await play("Cascade");
await settle("turbo");
log(`turbo cascade round in ${Date.now() - t0}ms`);
await ctx("(g.ctx.turbo = false, 1)");

// quick stop by screen tap during the cascade
t0 = Date.now();
await play("Cascade");
await waitState("tumble", 10000, "quick-stop tumble");
await sleep(200);
await tap();
await settle("quick stop");
log(`quick-stopped cascade round in ${Date.now() - t0}ms`);

// autoplay x3
await ctx("(g.ctx.autoplay = { armed: 3, remaining: 3, active: false }, g.ctx.ui.setAutoplayCount(3), 1)");
await page.evaluate(() => {
  const g = globalThis.__game;
  g.spins = 0;
  const go = g.fsm.go.bind(g.fsm);
  g.fsm.go = (k, p) => {
    if (k === "spinning") g.spins++;
    return go(k, p);
  };
});
await page.keyboard.press("Space");
await sleep(500);
await settle("autoplay", 300000);
const apSpins = await ctx("g.spins");
log(`autoplay ran ${apSpins} spins`);
if (apSpins !== 3) problems.push(`autoplay x3 ran ${apSpins} spins`);

// failed /spin: rollback + recovery
before = await ctx("g.ctx.displayBalance");
expectSpinFailure = true;
await ctx("(g.ctx.connector.__spin = g.ctx.connector.spin, g.ctx.connector.spin = () => Promise.reject(new Error('engine unreachable (test)')), 1)");
await page.keyboard.press("Space");
await sleep(900);
await shot("13-failed-spin.png");
await waitState("idle", 15000, "recover after failed spin");
const after = await ctx("g.ctx.displayBalance");
if (Math.abs(before - after) > 0.005) problems.push(`balance not rolled back after failed spin: ${before} → ${after}`);
await ctx("(g.ctx.connector.spin = g.ctx.connector.__spin, 1)");
expectSpinFailure = false;

// portrait (fresh load)
await page.setViewportSize({ width: 480, height: 960 });
await page.reload({ waitUntil: "load" });
await page.waitForLoadState("networkidle", { timeout: 90000 }).catch(() => {});
await sleep(1500);
await shot("14-intro-portrait.png");
for (let i = 0; i < 60 && !(await page.evaluate(() => !!globalThis.__game)); i++) {
  await page.mouse.click(240, 480);
  await sleep(700);
}
await waitState("idle", 15000, "portrait boot");
await sleep(1000);
await shot("15-idle-portrait.png");
await play("Cascade");
await waitState("tumble", 10000, "portrait tumble");
await sleep(1400);
await shot("16-portrait-cascade.png");
await settle("portrait cascade");
await play("BigWin");
if ((await waitState(["roundWin", "idle", "fsIntro"], 60000, "portrait big win")) === "roundWin") {
  await sleep(2800);
  await shot("17-portrait-big-win.png");
  await page.mouse.click(240, 480);
}
await settle("portrait big win");
await play("FreeSpins");
await waitState("fsIntro", 120000, "portrait fs intro");
await sleep(2500);
await shot("18-portrait-fs-intro.png");
await page.mouse.click(240, 480);
await waitState("fsOutro", 300000, "portrait fs outro");
await sleep(3800);
await shot("19-portrait-fs-outro.png");
await page.mouse.click(240, 480);
await settle("portrait free spins");

await browser.close();
console.log(`\n${problems.length} problem(s)`);
for (const p of problems) console.log("  " + p);
process.exit(problems.length ? 1 : 0);
