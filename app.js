// SolPulse Atlas app — live CoinGecko markets + read-only Solana RPC.
// Every figure is fetched live; failures are shown, never papered over.
(function () {
  "use strict";
  var C = window.SolPulseCore;
  var CG = "https://api.coingecko.com/api/v3";
  var RPC = "https://api.mainnet-beta.solana.com";
  var state = { rows: [], loadedAt: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function cls(n) { return typeof n !== "number" ? "" : n >= 0 ? "pos" : "neg"; }

  function enrich(c) {
    var spark = c.sparkline_in_7d && c.sparkline_in_7d.price;
    var row = {
      id: c.id, symbol: (c.symbol || "").toUpperCase(), name: c.name, image: c.image,
      market_cap_rank: c.market_cap_rank, current_price: c.current_price,
      change1h: c.price_change_percentage_1h_in_currency,
      change24h: c.price_change_percentage_24h_in_currency != null ? c.price_change_percentage_24h_in_currency : c.price_change_percentage_24h,
      change7d: c.price_change_percentage_7d_in_currency,
      market_cap: c.market_cap, total_volume: c.total_volume,
      sparkline: spark || [], last_updated: c.last_updated
    };
    row.turnover = C.turnover(row.total_volume, row.market_cap);
    row.volatility = C.sparklineVolatility(spark);
    row.quadrant = C.quadrant(row.change7d, row.change24h);
    row.momentum = C.momentumScore(row);
    return row;
  }
  function visibleRows() {
    var q = $("q").value.trim().toLowerCase();
    var hideStable = $("hide-stable").checked;
    var rows = state.rows.filter(function (r) {
      if (hideStable && C.isStableSymbol(r.symbol)) return false;
      if (q && (r.name + " " + r.symbol).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var key = $("sort").value;
    var val = {
      momentum: function (r) { return r.momentum.score; },
      volume: function (r) { return r.total_volume || 0; },
      change24h: function (r) { return r.change24h == null ? -1e9 : r.change24h; },
      change7d: function (r) { return r.change7d == null ? -1e9 : r.change7d; },
      turnover: function (r) { return r.turnover || 0; },
      mcap: function (r) { return r.market_cap || 0; }
    }[key];
    return rows.slice().sort(function (a, b) { return val(b) - val(a); });
  }

  function renderKpis(rows) {
    var b = C.breadth(rows);
    var items = [
      [b.count, "tokens tracked (after filters)"],
      [b.greenPct === null ? "unavailable" : b.greenPct.toFixed(0) + "%", "green in 24h (breadth)"],
      [C.fmtPct(b.median24h), "median 24h change"],
      [C.fmtPct(b.median7d), "median 7d change"],
      [C.fmtUsd(b.totalVolume), "combined 24h volume"],
      [b.top5VolumeSharePct === null ? "unavailable" : b.top5VolumeSharePct.toFixed(1) + "%", "volume share of top 5"]
    ];
    $("kpis").innerHTML = items.map(function (it) {
      return '<div class="kpi"><div class="v">' + esc(it[0]) + '</div><div class="l">' + esc(it[1]) + "</div></div>";
    }).join("");
  }

  function renderMap(rows) {
    var pts = rows.filter(function (r) { return typeof r.change7d === "number" && typeof r.change24h === "number"; });
    if (!pts.length) { $("map").innerHTML = "<p class='sub'>Momentum map unavailable — no tokens with both 24h and 7d data.</p>"; return; }
    // Clip axes at the 5th/95th percentile-ish bounds so outliers don't flatten the map; clipped points sit on the edge and are counted in the note.
    function bound(vals, fallback) {
      var xs = vals.slice().sort(function (a, b) { return a - b; });
      var lo = xs[Math.floor(xs.length * 0.03)], hi = xs[Math.ceil(xs.length * 0.97) - 1];
      if (!(hi > lo)) { lo = -fallback; hi = fallback; }
      return [Math.min(lo, -1), Math.max(hi, 1)];
    }
    var xb = bound(pts.map(function (r) { return r.change7d; }), 40);
    var yb = bound(pts.map(function (r) { return r.change24h; }), 15);
    var W = 720, H = 440, P = 46;
    var x = function (v) { return P + (C.clamp(v, xb[0], xb[1]) - xb[0]) / (xb[1] - xb[0]) * (W - 2 * P); };
    var y = function (v) { return H - P - (C.clamp(v, yb[0], yb[1]) - yb[0]) / (yb[1] - yb[0]) * (H - 2 * P); };
    var maxVol = Math.max.apply(null, pts.map(function (r) { return r.total_volume || 0; }).concat([1]));
    var clipped = 0;
    var circles = pts.map(function (r) {
      if (r.change7d < xb[0] || r.change7d > xb[1] || r.change24h < yb[0] || r.change24h > yb[1]) clipped++;
      var rad = 4 + 13 * Math.sqrt((r.total_volume || 0) / maxVol);
      var fill = r.quadrant === "Leading" ? "#2ee6a8" : r.quadrant === "Lagging" ? "#ff6b81" : r.quadrant === "Rebounding" ? "#ffc857" : "#7c5cff";
      return '<circle data-id="' + esc(r.id) + '" cx="' + x(r.change7d).toFixed(1) + '" cy="' + y(r.change24h).toFixed(1) +
        '" r="' + rad.toFixed(1) + '" fill="' + fill + '"><title>' + esc(r.symbol) + " · 24h " + C.fmtPct(r.change24h) +
        " · 7d " + C.fmtPct(r.change7d) + " · vol " + C.fmtUsd(r.total_volume) + "</title></circle>";
    }).join("");
    $("map").innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" role="img">' +
      '<line x1="' + x(0) + '" y1="' + P + '" x2="' + x(0) + '" y2="' + (H - P) + '" stroke="#263157"/>' +
      '<line x1="' + P + '" y1="' + y(0) + '" x2="' + (W - P) + '" y2="' + y(0) + '" stroke="#263157"/>' +
      '<text x="' + (W - P) + '" y="' + (P - 14) + '" text-anchor="end">Leading →</text>' +
      '<text x="' + P + '" y="' + (H - 12) + '">← Lagging</text>' +
      '<text x="' + (W - P) + '" y="' + (H - 12) + '" text-anchor="end">7d change →</text>' +
      '<text x="6" y="' + (P - 14) + '">24h ↑</text>' + circles + "</svg>";
    $("map-note").textContent = pts.length + " tokens plotted" + (clipped ? "; " + clipped + " outlier(s) clipped to the edge (exact values in the table)." : ".");
    Array.prototype.forEach.call($("map").querySelectorAll("circle"), function (el) {
      el.addEventListener("click", function () { showDetail(el.getAttribute("data-id")); });
    });
  }

  function renderTable(rows) {
    var tb = $("tokens").querySelector("tbody");
    if (!rows.length) { tb.innerHTML = '<tr><td colspan="11">No tokens match the current filters.</td></tr>'; return; }
    tb.innerHTML = rows.map(function (r) {
      return '<tr data-id="' + esc(r.id) + '" tabindex="0">' +
        '<td><span class="tok">' + (r.image ? '<img src="' + esc(r.image) + '" alt="" width="22" height="22" loading="lazy">' : "") +
        "<span><strong>" + esc(r.symbol) + "</strong> <small>" + esc(r.name) + (r.market_cap_rank ? " · #" + r.market_cap_rank : "") + "</small></span></span></td>" +
        "<td>" + C.fmtUsd(r.current_price) + "</td>" +
        '<td class="' + cls(r.change1h) + '">' + C.fmtPct(r.change1h) + "</td>" +
        '<td class="' + cls(r.change24h) + '">' + C.fmtPct(r.change24h) + "</td>" +
        '<td class="' + cls(r.change7d) + '">' + C.fmtPct(r.change7d) + "</td>" +
        "<td>" + C.fmtUsd(r.market_cap) + "</td><td>" + C.fmtUsd(r.total_volume) + "</td>" +
        "<td>" + (r.turnover === null ? "—" : r.turnover.toFixed(3) + "×") + "</td>" +
        "<td>" + (r.volatility === null ? "—" : r.volatility.toFixed(2) + "%") + "</td>" +
        '<td><span class="pill">' + esc(r.quadrant) + "</span></td>" +
        '<td><span class="score">' + r.momentum.score + '</span> <small>' + esc(r.momentum.label) + '</small><div class="bar"><i style="width:' + r.momentum.score + '%"></i></div></td></tr>';
    }).join("");
    Array.prototype.forEach.call(tb.querySelectorAll("tr"), function (tr) {
      tr.addEventListener("click", function () { showDetail(tr.getAttribute("data-id")); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter") showDetail(tr.getAttribute("data-id")); });
    });
    $("table-note").textContent = rows.length + " tokens shown. Click a row for the full score breakdown and 7-day sparkline.";
  }

  function sparkSvg(prices) {
    if (!prices || prices.length < 2) return "<p class='sub'>Sparkline unavailable.</p>";
    var W = 640, H = 140, min = Math.min.apply(null, prices), max = Math.max.apply(null, prices);
    var span = max - min || 1;
    var pts = prices.map(function (p, i) {
      return (i / (prices.length - 1) * W).toFixed(1) + "," + (H - 8 - (p - min) / span * (H - 16)).toFixed(1);
    }).join(" ");
    var up = prices[prices.length - 1] >= prices[0];
    return '<svg viewBox="0 0 ' + W + " " + H + '" style="width:100%;height:auto" role="img" aria-label="7 day price sparkline">' +
      '<polyline points="' + pts + '" fill="none" stroke="' + (up ? "#2ee6a8" : "#ff6b81") + '" stroke-width="2"/></svg>';
  }

  function showDetail(id) {
    var r = state.rows.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var d = $("detail");
    d.hidden = false;
    d.innerHTML = "<h2>" + esc(r.symbol) + " — " + esc(r.name) + "</h2>" +
      '<p class="sub">Price ' + C.fmtUsd(r.current_price) + " · 24h " + C.fmtPct(r.change24h) + " · 7d " + C.fmtPct(r.change7d) +
      " · market cap " + C.fmtUsd(r.market_cap) + " · volume " + C.fmtUsd(r.total_volume) +
      " · quadrant <strong>" + esc(r.quadrant) + "</strong></p>" + sparkSvg(r.sparkline) +
      "<h3>Momentum score " + r.momentum.score + "/100 — " + esc(r.momentum.label) + "</h3>" +
      '<div class="parts">' + r.momentum.parts.map(function (p) {
        return '<div class="kpi"><div class="v">' + p.points + '<small>/' + p.max + '</small></div><div class="l">' +
          esc(p.name) + " · " + esc(p.note) + "</div></div>";
      }).join("") + "</div>" +
      '<p class="sub">Descriptive analytics from live CoinGecko data — not financial advice. Data timestamp from CoinGecko: ' + esc(r.last_updated || "unavailable") + ".</p>";
    d.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function render() {
    var rows = visibleRows();
    renderKpis(rows); renderMap(rows); renderTable(rows);
  }

  function loadMarkets() {
    var status = $("status");
    status.className = ""; status.textContent = "Loading live CoinGecko data…";
    var url = CG + "/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h,7d";
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("CoinGecko HTTP " + res.status + (res.status === 429 ? " (rate limited — wait a minute and refresh)" : ""));
      return res.json();
    }).then(function (data) {
      if (!Array.isArray(data) || !data.length) throw new Error("CoinGecko returned no tokens");
      state.rows = data.map(enrich);
      state.loadedAt = new Date();
      status.textContent = "Live data loaded " + state.loadedAt.toLocaleString() + " · top " + state.rows.length +
        " Solana-ecosystem tokens by 24h volume · market data by CoinGecko.";
      render();
    }).catch(function (err) {
      status.className = "error";
      status.textContent = "Market data unavailable: " + err.message + ". Nothing is shown rather than invented numbers — please refresh shortly.";
      $("kpis").innerHTML = ""; $("map").innerHTML = ""; renderTable([]);
    });
  }

  function rpc(method, params) {
    return fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] }) })
      .then(function (res) { if (!res.ok) throw new Error("RPC HTTP " + res.status); return res.json(); })
      .then(function (j) { if (j.error) throw new Error("RPC error: " + (j.error.message || j.error.code)); return j.result; });
  }
  function loadNetwork() {
    Promise.all([rpc("getRecentPerformanceSamples", [10]), rpc("getEpochInfo"), rpc("getSlot")])
      .then(function (out) {
        var tps = C.avgTps(out[0]), epoch = out[1] || {}, slot = out[2];
        var epochPct = epoch.slotsInEpoch ? (epoch.slotIndex / epoch.slotsInEpoch * 100) : null;
        $("network").innerHTML = '<div class="net">' +
          '<div class="kpi"><div class="v">' + (tps === null ? "unavailable" : Math.round(tps).toLocaleString()) + '</div><div class="l">avg non-vote TPS (last ~10 min of samples)</div></div>' +
          '<div class="kpi"><div class="v">' + (typeof slot === "number" ? slot.toLocaleString() : "unavailable") + '</div><div class="l">current slot</div></div>' +
          '<div class="kpi"><div class="v">' + (epoch.epoch != null ? epoch.epoch : "unavailable") + '</div><div class="l">epoch</div></div>' +
          '<div class="kpi"><div class="v">' + (epochPct === null ? "unavailable" : epochPct.toFixed(1) + "%") + '</div><div class="l">epoch progress</div></div></div>';
      })
      .catch(function (err) {
        $("network").innerHTML = '<p class="sub">Network pulse unavailable: ' + esc(err.message) +
          ". Market analytics above are unaffected; no values are estimated.</p>";
      });
  }

  $("refresh").addEventListener("click", function () { loadMarkets(); loadNetwork(); });
  ["q", "hide-stable", "sort"].forEach(function (id) {
    $(id).addEventListener("input", render); $(id).addEventListener("change", render);
  });
  $("csv").addEventListener("click", function () {
    var blob = new Blob([C.toCsv(visibleRows())], { type: "text/csv" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "solpulse-atlas-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".csv";
    a.click(); URL.revokeObjectURL(a.href);
  });

  loadMarkets(); loadNetwork();
})();
