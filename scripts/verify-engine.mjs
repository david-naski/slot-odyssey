#!/usr/bin/env node
/**
 * verify-engine — drives real rounds against an engine and asserts the wire
 * invariants the Odyssey client relies on (odyssey engine = Sands of Ra's wire with digit ids, single call).
 *
 *   node scripts/verify-engine.mjs [engineUrl] [rounds]   (default: the local engine on :3000, 400)
 *
 * Per round:
 *   money     balance moves by roundWin − cost; roundWin = min(base + free spins, maxWin × bet)
 *   drops     every drop's win = Σ its wins = Σ odd × multiplier × bet; a drop without wins ends its chain
 *   cascade   the NEXT panel is exactly what the client draws: per reel the survivors (cells not
 *             removed, plus the wilds at wildFrom / heroWild) fall to the bottom in order, the refills sit on top
 *   heroes    heroWild exactly when the drop paid H1 ("1"); jump exactly when it paid H2 ("2"), step +2
 *   ladder    the next drop pays with LADDER[step of the previous drop]; steps only climb; base starts at x1
 *   ids       every panel / mystery / win symbol is a known wire id (1-10, 50, 100): no export name, no rn1..rn5
 *   free      3+ scatters on the last base panel ⇔ free spins; spins = 7 + 2 × (scatters − 3); the
 *             multiplier carries from spin to spin; spinWin = Σ spins
 */
const URL = process.argv[2] || "http://localhost:3000";
const ROUNDS = Number(process.argv[3] || 400);
const GAME = "odyssey";
const IDS = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "50", "100"]);
let topMult = 1, above16 = 0;
const PLAYER = `verify-${Date.now()}`;
const COST = { bet: 1.5, "buy:FS_3SC": 100, "buy:FS_RANDOM": 200 };
let failures = 0;
const fail = (t, m) => { failures++; if (failures < 40) console.error(`✗ [${t}] ${m}`); };
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e;
const post = async (path, body) => {
  const r = await fetch(`${URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
  return r.json();
};

function checkChain(t, drops, bet, startMult, capped) {
  let mult = startMult, total = 0;
  for (const [i, d] of drops.entries()) {
    for (const id of [...d.panel.flat(), ...(d.mystery ?? []).map((m) => m.symbol), ...d.wins.map((w) => w.symbol)]) if (!IDS.has(id)) fail(t, `drop ${i}: unknown symbol id ${id}`);
    if (d.multiplier > topMult) topMult = d.multiplier;
    if (d.multiplier > 16) above16++;
    if (d.multiplier !== mult) fail(t, `drop ${i}: multiplier ${d.multiplier} != expected ${mult}`);
    const sum = d.wins.reduce((s, w) => s + w.win, 0);
    if (!near(sum, d.win)) fail(t, `drop ${i}: Σ wins ${sum} != ${d.win}`);
    for (const w of d.wins) if (!near(w.win, w.odd * d.multiplier * bet)) fail(t, `drop ${i}: ${w.symbol} ${w.win} != ${w.odd}×${d.multiplier}×${bet}`);
    total += d.win;
    const next = drops[i + 1];
    if (!d.wins.length) { if (next) fail(t, `drop ${i}: no win but the chain goes on`); break; }
    if (!next) { if (!capped) fail(t, `drop ${i}: a winning drop ends the chain without the cap`); break; }
    const paid = (id) => d.wins.some((w) => w.symbol === id);
    if (!!d.heroWild !== paid("1")) fail(t, `drop ${i}: heroWild ${JSON.stringify(d.heroWild)} but H1 paid ${paid("1")}`);
    if (!!d.jump !== paid("2")) fail(t, `drop ${i}: jump ${d.jump} but H2 paid ${paid("2")}`);
    const prevStep = i ? drops[i - 1].step : Math.log2(mult);
    if (d.step !== prevStep + (d.jump ? 2 : 1)) fail(t, `drop ${i}: step ${d.step} after ${prevStep} (jump ${d.jump})`);
    const wilds = [d.wildFrom, d.heroWild].filter(Boolean);
    if (d.heroWild && d.wildFrom && d.heroWild.reel === d.wildFrom.reel && d.heroWild.row === d.wildFrom.row) fail(t, `drop ${i}: heroWild = wildFrom`);
    // The client's avalanche: survivors (+ wilds) fall, refills on top.
    for (let reel = 0; reel < 5; reel++) {
      const col = d.panel[reel];
      const gone = new Set(d.removed.filter((c) => c.reel === reel).map((c) => c.row));
      const surv = [];
      for (let row = 0; row < 3; row++) {
        if (wilds.some((w) => w.reel === reel && w.row === row)) surv.push("50");
        else if (!gone.has(row)) surv.push(col[row]);
      }
      const bottom = next.panel[reel].slice(3 - surv.length);
      if (JSON.stringify(bottom) !== JSON.stringify(surv)) fail(t, `drop ${i} reel ${reel}: survivors ${surv} vs next ${next.panel[reel]}`);
    }
    for (const w of wilds) if (!d.removed.some((c) => c.reel === w.reel && c.row === w.row)) fail(t, `drop ${i}: wild ${JSON.stringify(w)} is not a removed cell`);
    mult = 2 ** d.step;
  }
  return { total, mult };
}

const init = await post("/init", { gameId: GAME, playerId: PLAYER });
let balance = init.balance;
if (init.wildSymbol !== "50" || init.scatterSymbols?.[0] !== "100") fail("init", `wild ${init.wildSymbol} / scatter ${init.scatterSymbols}`);
for (const id of Object.keys(init.paytable)) if (!IDS.has(id)) fail("init", `paytable id ${id}`);
for (const id of init.panel.flat()) if (!IDS.has(id)) fail("init", `panel id ${id}`);
const rigs = Object.keys(init.rigData ?? {});
const plan = [
  ...rigs.map((r) => ({ mode: r, bet: 1 })),
  ...["buy:FS_3SC", "buy:FS_RANDOM"].flatMap((m) => Array.from({ length: 6 }, () => ({ mode: m, bet: 0.2 }))),
  ...Array.from({ length: 60 }, () => ({ mode: "bet", bet: 1 })),
  ...Array.from({ length: ROUNDS }, (_, i) => ({ mode: null, bet: [0.2, 1, 2][i % 3] })),
];
let fsSeen = 0, cascades = 0, mysteries = 0;
for (const [i, p] of plan.entries()) {
  const t = `#${i} ${p.mode ?? "spin"}`;
  const d = await post("/spin", { gameId: GAME, playerId: PLAYER, bet: p.bet, ...(p.mode ? { rig: p.mode } : {}) });
  const base = d.bocSubSpins?.find((s) => s.kind === "base");
  const fs = d.bocSubSpins?.find((s) => s.kind === "freespins");
  const cost = (COST[p.mode] ?? 1) * p.bet;
  if (!near(d.balance, balance - cost + d.roundWin)) fail(t, `balance`);
  balance = d.balance;
  if (!base) { fail(t, "no base"); continue; }
  const b = checkChain(t, base.drops, p.bet, 1, d.capped);
  if (!near(b.total, base.spinWin) && !d.capped) fail(t, `base Σ ${b.total} != spinWin ${base.spinWin}`);
  cascades += base.drops.length - 1;
  mysteries += base.drops.reduce((s, x) => s + (x.mystery?.length ?? 0), 0);
  const last = base.drops[base.drops.length - 1].panel.flat().filter((s) => s === "100").length;
  if (!!fs !== (last >= 3) && !d.capped) fail(t, `scatters ${last} vs free spins ${!!fs}`);
  if (fs) {
    fsSeen++;
    if (fs.spins !== 7 + 2 * (fs.scatters - 3)) fail(t, `spins ${fs.spins} for ${fs.scatters} scatters`);
    let mult = 1, sum = 0;
    for (const [k, sp] of fs.spinsList.entries()) {
      const r = checkChain(`${t} fs${k}`, sp.drops, p.bet, mult, d.capped);
      if (!near(r.total, sp.win) && !d.capped) fail(t, `fs ${k}: Σ ${r.total} != ${sp.win}`);
      mult = r.mult; sum += sp.win;
    }
    if (!d.capped && fs.spinsList.length !== fs.spins) fail(t, `played ${fs.spinsList.length} of ${fs.spins}`);
    if (!near(sum, fs.spinWin) && !d.capped) fail(t, `fs Σ ${sum} != ${fs.spinWin}`);
  }
  const total = base.spinWin + (fs?.spinWin ?? 0);
  if (!near(d.roundWin, Math.min(total, init.maxWin * p.bet))) fail(t, `roundWin ${d.roundWin} vs ${total}`);
}
console.log(`${plan.length} rounds · rigs: ${rigs.join(", ")} · free spins played: ${fsSeen} · cascades: ${cascades} · mystery cells: ${mysteries} · top multiplier x${topMult} · drops paying above x16: ${above16}`);
if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log("✓ every wire invariant holds");
