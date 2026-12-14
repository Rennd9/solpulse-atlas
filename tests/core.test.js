// Node unit tests, no dependencies: node tests/core.test.js
"use strict";
const assert = require("assert");
const C = require("../core.js");
let passed = 0;
function t(name, fn) { fn(); passed++; console.log("ok - " + name); }

t("stablecoin detection", () => {
  assert.strictEqual(C.isStableSymbol("USDC"), true);
  assert.strictEqual(C.isStableSymbol("sol"), false);
  assert.strictEqual(C.isStableSymbol(null), false);
});
t("median handles even/odd/missing", () => {
  assert.strictEqual(C.median([3, 1, 2]), 2);
  assert.strictEqual(C.median([1, 2, 3, 4]), 2.5);
  assert.strictEqual(C.median([null, undefined]), null);
});
t("turnover null-safe", () => {
  assert.strictEqual(C.turnover(50, 100), 0.5);
  assert.strictEqual(C.turnover(50, 0), null);
  assert.strictEqual(C.turnover(null, 100), null);
});
t("sparkline volatility: flat = 0, short = null", () => {
  assert.strictEqual(C.sparklineVolatility(new Array(50).fill(10)), 0);
  assert.strictEqual(C.sparklineVolatility([1, 2, 3]), null);
  const jumpy = Array.from({ length: 60 }, (_, i) => 100 * (i % 2 ? 1.05 : 0.95));
  assert.ok(C.sparklineVolatility(jumpy) > 1);
});
t("momentum score: strong token scores high with breakdown summing to total", () => {
  const r = C.momentumScore({ change1h: 4, change24h: 14, change7d: 38, turnover: 0.8, volatility: 0.3 });
  assert.ok(r.score >= 85, "score " + r.score);
  assert.strictEqual(r.label, "Strong momentum");
  const sum = r.parts.reduce((s, p) => s + p.points, 0);
  assert.ok(Math.abs(sum - r.score) <= 1);
  assert.strictEqual(r.parts.length, 5);
});
t("momentum score: falling token low, missing data flagged not imputed", () => {
  const r = C.momentumScore({ change1h: -4, change24h: -14, change7d: -38, turnover: 0.0005, volatility: 4 });
  assert.ok(r.score <= 15, "score " + r.score);
  const empty = C.momentumScore({});
  assert.strictEqual(empty.score, 0);
  assert.ok(empty.parts.every(p => p.note === "unavailable"));
});
t("quadrants", () => {
  assert.strictEqual(C.quadrant(5, 5), "Leading");
  assert.strictEqual(C.quadrant(5, -5), "Cooling");
  assert.strictEqual(C.quadrant(-5, 5), "Rebounding");
  assert.strictEqual(C.quadrant(-5, -5), "Lagging");
  assert.strictEqual(C.quadrant(null, 5), "Unknown");
});
t("breadth + concentration", () => {
  const rows = [
    { change24h: 10, change7d: 20, total_volume: 500 },
    { change24h: -2, change7d: -5, total_volume: 300 },
    { change24h: 4, change7d: 8, total_volume: 100 },
    { change24h: null, change7d: null, total_volume: 100 }
  ];
  const b = C.breadth(rows);
  assert.strictEqual(b.count, 4);
  assert.ok(Math.abs(b.greenPct - 66.67) < 0.1);
  assert.strictEqual(b.median24h, 4);
  assert.strictEqual(b.totalVolume, 1000);
  assert.strictEqual(b.top5VolumeSharePct, 100);
  assert.strictEqual(C.breadth([]).greenPct, null);
});
t("csv escaping and shape", () => {
  const csv = C.toCsv([{ market_cap_rank: 1, symbol: "SOL", name: 'Solana, "the" chain', current_price: 200,
    change1h: 1, change24h: 2, change7d: 3, market_cap: 1000, total_volume: 100, turnover: 0.1,
    volatility: 0.5, momentum: { score: 70 }, quadrant: "Leading" }]);
  assert.ok(csv.startsWith("rank,symbol,name,"));
  assert.ok(csv.includes('"Solana, ""the"" chain"'));
  assert.strictEqual(csv.trim().split("\n").length, 2);
});
t("avgTps from performance samples", () => {
  assert.strictEqual(C.avgTps([{ numNonVoteTransactions: 120000, samplePeriodSecs: 60 },
                               { numNonVoteTransactions: 60000, samplePeriodSecs: 60 }]), 1500);
  assert.strictEqual(C.avgTps([]), null);
  assert.strictEqual(C.avgTps(null), null);
});
t("formatting", () => {
  assert.strictEqual(C.fmtUsd(1.5e9), "$1.50B");
  assert.strictEqual(C.fmtUsd(null), "—");
  assert.strictEqual(C.fmtPct(-3.456), "-3.46%");
  assert.strictEqual(C.fmtPct(null), "—");
});
console.log("\n" + passed + " tests passed");
