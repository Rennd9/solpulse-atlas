// SolPulse Atlas core — pure analytics logic, testable in Node and browser.
// Distinct from SolCheck: this is ecosystem-level momentum/liquidity analytics,
// not a per-token pre-swap safety checker.
(function (global) {
  "use strict";

  var STABLE_SYMBOLS = ["usdt","usdc","dai","busd","tusd","usdp","usdd","frax","lusd","pyusd","usdy","usdg","usds","fdusd","eurc","usde"];

  function isStableSymbol(sym) {
    return STABLE_SYMBOLS.indexOf(String(sym || "").toLowerCase()) !== -1;
  }
  function num(v) { return (typeof v === "number" && isFinite(v)) ? v : null; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function fmtUsd(n) {
    if (num(n) === null) return "—";
    var a = Math.abs(n);
    if (a >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
    if (a >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    if (a >= 1) return "$" + n.toFixed(2);
    if (n === 0) return "$0";
    return "$" + n.toPrecision(3);
  }
  function fmtPct(n, digits) {
    if (num(n) === null) return "—";
    return (n >= 0 ? "+" : "") + n.toFixed(digits == null ? 2 : digits) + "%";
  }
  function median(arr) {
    var xs = (arr || []).filter(function (v) { return num(v) !== null; }).slice().sort(function (a, b) { return a - b; });
    if (!xs.length) return null;
    var m = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  }
  // 24h volume / market cap. Null when either side is missing — never guessed.
  function turnover(volume24h, marketCap) {
    if (num(volume24h) === null || num(marketCap) === null || marketCap <= 0) return null;
    return volume24h / marketCap;
  }
  // Std-dev of hourly log returns from CoinGecko's 7d sparkline, in %.
  function sparklineVolatility(prices) {
    if (!Array.isArray(prices) || prices.length < 8) return null;
    var rets = [];
    for (var i = 1; i < prices.length; i++) {
      if (prices[i] > 0 && prices[i - 1] > 0) rets.push(Math.log(prices[i] / prices[i - 1]));
    }
    if (rets.length < 7) return null;
    var mean = rets.reduce(function (s, r) { return s + r; }, 0) / rets.length;
    var varr = rets.reduce(function (s, r) { return s + (r - mean) * (r - mean); }, 0) / rets.length;
    return Math.sqrt(varr) * 100;
  }
  // Transparent momentum score 0..100 with a full component breakdown.
  // Missing inputs contribute 0 and are flagged, never imputed.
  function momentumScore(t) {
    t = t || {};
    var parts = [];
    function add(name, pts, max, note) { parts.push({ name: name, points: Math.round(pts * 10) / 10, max: max, note: note }); }
    var c1 = num(t.change1h), c24 = num(t.change24h), c7 = num(t.change7d);
    add("1h trend", c1 === null ? 0 : clamp((c1 + 5) / 10, 0, 1) * 15, 15, c1 === null ? "unavailable" : fmtPct(c1));
    add("24h trend", c24 === null ? 0 : clamp((c24 + 15) / 30, 0, 1) * 30, 30, c24 === null ? "unavailable" : fmtPct(c24));
    add("7d trend", c7 === null ? 0 : clamp((c7 + 40) / 80, 0, 1) * 30, 30, c7 === null ? "unavailable" : fmtPct(c7));
    var tv = num(t.turnover);
    // log scale: turnover 0.001 -> ~0, 0.01 -> 5, 0.1 -> 10, >=1 -> 15
    add("Liquidity turnover (vol/mcap)", tv === null || tv <= 0 ? 0 : clamp((Math.log10(tv) + 3) / 3, 0, 1) * 15, 15,
        tv === null ? "unavailable" : tv.toFixed(3) + "×");
    var vol = num(t.volatility);
    add("Stability (low sparkline volatility)", vol === null ? 0 : clamp(1 - vol / 3, 0, 1) * 10, 10,
        vol === null ? "unavailable" : vol.toFixed(2) + "%/h σ");
    var score = parts.reduce(function (s, p) { return s + p.points; }, 0);
    score = Math.round(clamp(score, 0, 100));
    var label = score >= 70 ? "Strong momentum" : score >= 55 ? "Positive" : score >= 45 ? "Neutral" : score >= 30 ? "Weak" : "Falling";
    return { score: score, label: label, parts: parts };
  }
  // Quadrant on the momentum map: x = 7d change, y = 24h change.
  function quadrant(change7d, change24h) {
    if (num(change7d) === null || num(change24h) === null) return "Unknown";
    if (change7d >= 0 && change24h >= 0) return "Leading";
    if (change7d >= 0 && change24h < 0) return "Cooling";
    if (change7d < 0 && change24h >= 0) return "Rebounding";
    return "Lagging";
  }
  // Ecosystem breadth + concentration from the token rows actually loaded.
  function breadth(rows) {
    rows = rows || [];
    var with24 = rows.filter(function (r) { return num(r.change24h) !== null; });
    var green = with24.filter(function (r) { return r.change24h > 0; }).length;
    var vols = rows.map(function (r) { return num(r.total_volume) || 0; }).sort(function (a, b) { return b - a; });
    var totalVol = vols.reduce(function (s, v) { return s + v; }, 0);
    var top5 = vols.slice(0, 5).reduce(function (s, v) { return s + v; }, 0);
    return {
      count: rows.length,
      greenPct: with24.length ? (green / with24.length) * 100 : null,
      median24h: median(rows.map(function (r) { return r.change24h; })),
      median7d: median(rows.map(function (r) { return r.change7d; })),
      totalVolume: totalVol || null,
      top5VolumeSharePct: totalVol > 0 ? (top5 / totalVol) * 100 : null
    };
  }
  function csvEscape(v) {
    var s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) {
    var head = ["rank","symbol","name","price_usd","change_1h_pct","change_24h_pct","change_7d_pct","market_cap_usd","volume_24h_usd","turnover","volatility_pct_per_h","momentum_score","quadrant"];
    var lines = [head.join(",")];
    (rows || []).forEach(function (r) {
      lines.push([r.market_cap_rank, r.symbol, r.name, r.current_price, r.change1h, r.change24h, r.change7d,
        r.market_cap, r.total_volume, r.turnover, r.volatility, r.momentum && r.momentum.score, r.quadrant].map(csvEscape).join(","));
    });
    return lines.join("\n") + "\n";
  }
  // Solana getRecentPerformanceSamples -> average TPS (non-vote if present).
  function avgTps(samples) {
    if (!Array.isArray(samples) || !samples.length) return null;
    var tx = 0, secs = 0;
    samples.forEach(function (s) {
      var n = num(s.numNonVoteTransactions);
      if (n === null) n = num(s.numTransactions);
      if (n !== null && num(s.samplePeriodSecs)) { tx += n; secs += s.samplePeriodSecs; }
    });
    return secs > 0 ? tx / secs : null;
  }

  var api = { STABLE_SYMBOLS: STABLE_SYMBOLS, isStableSymbol: isStableSymbol, fmtUsd: fmtUsd, fmtPct: fmtPct,
    median: median, turnover: turnover, sparklineVolatility: sparklineVolatility, momentumScore: momentumScore,
    quadrant: quadrant, breadth: breadth, toCsv: toCsv, csvEscape: csvEscape, avgTps: avgTps, clamp: clamp };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SolPulseCore = api;
})(typeof window !== "undefined" ? window : globalThis);
