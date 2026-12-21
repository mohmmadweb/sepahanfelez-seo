/* رصد سئو سپاهان فلز — vanilla JS, no dependencies. All third-party strings go through textContent. */
(function () {
  "use strict";
  var D = window.SF || {};
  var HOST = "https://sepahanfelez.ir";

  // ------------------------------------------------------------------ helpers
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v; // only ever used with our own static markup
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }
  function add(n, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(n, x); }); return; }
    n.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
  var FA = "۰۱۲۳۴۵۶۷۸۹";
  function fd(s) { return String(s).replace(/[0-9]/g, function (d) { return FA[d]; }); }
  function fn(n, dec) {
    if (n == null || n === "" || isNaN(n)) return "—";
    return Number(n).toLocaleString("fa-IR", { maximumFractionDigits: dec == null ? 0 : dec });
  }
  function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }
  function short(u) {
    if (!u) return "";
    try { u = decodeURI(u); } catch (e) {}
    return u.replace(/^https?:\/\/(www\.)?sepahanfelez\.ir/, "") || "/";
  }
  function norm(s) {
    return (s || "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/‌/g, " ").replace(/[-_]/g, " ")
      .replace(/[۰-۹]/g, function (d) { return FA.indexOf(d); }).replace(/\s+/g, " ").trim().toLowerCase();
  }
  function link(u, label) {
    var full = u && u.indexOf("http") === 0 ? u : HOST + (u || "/");
    return el("a", { href: full, target: "_blank", rel: "noopener", class: "url" }, label || short(u));
  }
  function sec(title, lead) {
    return [el("h2", { class: "sec", text: title }), lead ? el("p", { class: "lead", text: lead }) : null];
  }
  function card(title, sub, body, act) {
    return el("section", { class: "card" },
      el("div", { class: "card-h" }, el("h3", { text: title }), sub ? el("span", { class: "sub", text: sub }) : null,
        act ? el("span", { class: "act" }, act) : null), body);
  }
  function tile(label, value, foot, opts) {
    opts = opts || {};
    return el("div", { class: "card tile" + (opts.pending ? " pending" : "") },
      el("div", { class: "lbl", text: label }),
      el("div", { class: "val" }, value, opts.unit ? el("small", { text: opts.unit }) : null),
      foot ? el("div", { class: "foot" }, foot) : null);
  }
  var SEV = { critical: "بحرانی", high: "مهم", medium: "متوسط", low: "جزئی" };
  function sevChip(s) { return el("span", { class: "sev " + s, text: SEV[s] || s }); }
  var ST = { ok: "وصل", blocked: "مسدود", pending: "در انتظار", stale: "داده‌ی قدیمی", waiting: "منتظر شما",
    todo: "در صف", done: "انجام شد", ready: "آماده", partial: "نیمه‌آماده" };
  function stChip(s) { return el("span", { class: "st " + s, text: ST[s] || s }); }
  function empty(text) { return el("div", { class: "empty", text: text }); }
  var TYPE_FA = {};
  ((D.site || {}).page_types || []).forEach(function (t) { TYPE_FA[t.type] = t.label_fa; });
  TYPE_FA.other = "سایر";
  function jd(iso) { // gregorian ISO → jalali label using Intl
    if (!iso) return "—";
    try { return new Date(iso.length <= 10 ? iso + "T12:00:00" : iso).toLocaleDateString("fa-IR-u-ca-persian", { month: "long", day: "numeric" }); }
    catch (e) { return iso; }
  }


  // exact Jalali date + time (Tehran), for every "checked at"
  function jdt(iso, withSec) {
    if (!iso) return "—";
    try {
      var d = new Date(iso);
      var day = d.toLocaleDateString("fa-IR-u-ca-persian", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
      var t = d.toLocaleTimeString("fa-IR", { timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", second: withSec ? "2-digit" : undefined, hour12: false });
      return day + " ساعت " + t;
    } catch (e) { return iso; }
  }
  function checked(iso, label) { return el("span", { class: "small muted", text: (label || "آخرین بررسی") + ": " + jdt(iso) }); }
  var API = window.SFAPI || { get: function () { return Promise.reject(new Error("offline")); }, post: function () { return Promise.reject(new Error("offline")); } };
  function reloadKeepTab() { location.reload(); }

  function openModal(title, body, onClose) {
    var back = el("div", { class: "modal-back", role: "dialog", "aria-modal": "true", "aria-label": title });
    function close() { back.remove(); document.removeEventListener("keydown", esc); if (onClose) onClose(); }
    function esc(e) { if (e.key === "Escape") close(); }
    var box = el("div", { class: "modal" },
      el("div", { class: "modal-h" }, el("h3", { text: title }), el("button", { class: "btn small", type: "button", onclick: close, "aria-label": "بستن" }, "بستن ✕")),
      el("div", { class: "modal-b" }, body));
    back.appendChild(box);
    back.addEventListener("click", function (e) { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    document.body.appendChild(back);
    var f = box.querySelector("input,button"); if (f) f.focus();
    return { close: close, body: box.querySelector(".modal-b") };
  }

  var STAGE_FA = { plan: "برنامه‌ریزی", brief: "بریف", write: "نوشتن", qa: "کنترل کیفیت", design: "طراحی", approve: "تأیید", publish: "انتشار", measure: "سنجش" };
  function traceButton(id, label) {
    if (!id) return null;
    return el("button", { type: "button", class: "trace-btn", onclick: function (e) { e.stopPropagation(); showTrace(id, label); } }, "روند تولید این محتوا");
  }
  function showTrace(id, label) {
    var holder = el("div", { class: "muted", text: "در حال خواندن…" });
    openModal("روند تولید: " + (label || id), holder);
    API.get("/api/trace/" + encodeURIComponent(id)).then(function (t) {
      holder.textContent = ""; holder.className = "";
      var stages = {}; t.steps.forEach(function (s) { stages[s.stage] = 1; });
      holder.appendChild(el("p", { class: "small ink2", style: "margin-top:0" },
        fn(t.steps.length) + " مرحله ثبت شده · مراحل: " + Object.keys(stages).map(function (k) { return STAGE_FA[k] || k; }).join(" ← ")));
      holder.appendChild(el("ol", { class: "timeline" }, t.steps.map(function (s, i) {
        return el("li", null,
          el("div", { class: "when" }, fd(i + 1) + ". " + (STAGE_FA[s.stage] || s.stage) + " · " + jdt(s.ts, true)),
          el("div", null, el("b", { text: s.title }), s.detail ? el("span", { class: "ink2", text: " — " + fd(s.detail) }) : null),
          s.decision ? el("div", { class: "why" }, el("b", { text: "چرا: " }), fd(s.decision)) : null,
          s.alternatives && s.alternatives.length ? el("div", { class: "small muted", text: "گزینه‌های دیگر: " + s.alternatives.join("، ") }) : null);
      })));
    }).catch(function (e) { holder.textContent = e.message; });
  }

  // ------------------------------------------------------------------ data indexes
  var crawl = D.crawl || { pages: [] };
  var pages = (crawl.pages || []).filter(function (p) { return p.status === 200 && !p.redirect_to; });
  var byPath = {};
  (crawl.pages || []).forEach(function (p) { byPath[short(p.url)] = p; });
  var issues = (D.issues && D.issues.issues) || [];
  var issuesByPath = {};
  issues.forEach(function (i) { (i.urls || []).forEach(function (u) { (issuesByPath[u] = issuesByPath[u] || []).push(i); }); });
  var gsc = D.gsc || {}, gscOk = gsc.status === "ok";
  var ga4 = D.ga4 || {}, ga4Ok = ga4.status === "ok";
  var psi = D.psi || {}, psiOk = psi.status === "ok";
  var gscQ = {}, gscP = {};
  if (gscOk) {
    (gsc.queries || []).forEach(function (q) { gscQ[norm(q.query)] = q; });
    (gsc.pages || []).forEach(function (p) { gscP[short(p.page)] = p; });
  }
  var KW = D.keywords || {};
  var products = KW.products || [];
  var comp = D.competitors || {};
  var compCfg = (comp.config && comp.config.competitors) || [];
  var compWatch = {};
  ((comp.watch && comp.watch.competitors) || []).forEach(function (c) { compWatch[c.id] = c; });
  var hist = D.history || [];
  var brandTerms = ((D.site || {}).brand_terms || []).map(norm);
  function isBrand(q) { q = norm(q); return brandTerms.some(function (b) { return q.indexOf(b) >= 0; }); }

  // ------------------------------------------------------------------ table with sort + filter
  function table(cols, rows, opts) {
    opts = opts || {};
    var state = { key: opts.sortKey || null, dir: opts.sortDir || "desc", limit: opts.limit || 60 };
    var wrap = el("div");
    function render() {
      wrap.textContent = "";
      var data = rows.slice();
      if (state.key) {
        var col = cols.filter(function (c) { return c.key === state.key; })[0];
        var val = col.sort || function (r) { return r[col.key]; };
        data.sort(function (a, b) {
          var x = val(a), y = val(b);
          if (x == null) return 1; if (y == null) return -1;
          var r = typeof x === "number" ? x - y : String(x).localeCompare(String(y), "fa");
          return state.dir === "asc" ? r : -r;
        });
      }
      var tb = el("tbody");
      data.slice(0, state.limit).forEach(function (r) {
        var tr = el("tr", opts.detail ? { class: "clk", tabindex: "0" } : null);
        cols.forEach(function (c) {
          var v = c.render ? c.render(r) : r[c.key];
          tr.appendChild(el("td", { class: c.num ? "n" : null }, v == null ? "—" : v));
        });
        tb.appendChild(tr);
        if (opts.detail) {
          var open = null;
          var toggle = function () {
            if (open) { open.remove(); open = null; return; }
            open = el("tr", { class: "detail" }, el("td", { colspan: String(cols.length) }, opts.detail(r)));
            tr.after(open);
          };
          tr.addEventListener("click", toggle);
          tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
        }
      });
      var thr = el("tr");
      cols.forEach(function (c) {
        var th = el("th", { class: (c.num ? "n " : "") + (c.nosort ? "" : "sort"), text: c.label, scope: "col" });
        if (!c.nosort) {
          if (state.key === c.key) th.setAttribute("data-dir", state.dir);
          th.addEventListener("click", function () {
            state.dir = state.key === c.key && state.dir === "desc" ? "asc" : "desc";
            state.key = c.key; render();
          });
        }
        thr.appendChild(th);
      });
      wrap.appendChild(el("div", { class: "tbl-wrap" }, el("table", null, el("thead", null, thr), tb)));
      if (!data.length) wrap.appendChild(el("div", { class: "empty mt", text: opts.emptyText || "موردی نیست." }));
      if (data.length > state.limit) {
        wrap.appendChild(el("div", { class: "more" }, el("button", {
          class: "theme-btn", style: "color:var(--ink);border-color:var(--border-2)",
          onclick: function () { state.limit += 100; render(); }
        }, "نمایش " + fn(Math.min(100, data.length - state.limit)) + " ردیف دیگر از " + fn(data.length))));
      }
    }
    render();
    return wrap;
  }

  // ------------------------------------------------------------------ charts (SVG, crosshair tooltip)
  var SERIES = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6", "--s7", "--s8"];
  function cssv(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function niceMax(v) {
    if (v <= 0) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  function lineChart(opt) {
    // opt: {x:[labels], series:[{name, values, color}], height, yfmt, minZero}
    var W = 640, H = opt.height || 220, L = 44, R = 12, T = 10, B = 28;
    var box = el("div", { class: "chart" });
    var n = opt.x.length;
    if (!n) return empty("هنوز داده‌ای نیست.");
    if (opt.series.length > 1) {
      box.appendChild(el("div", { class: "legend" }, opt.series.map(function (s, i) {
        return el("span", null, el("i", { style: "background:var(" + (s.color || SERIES[i]) + ")" }), s.name);
      })));
    }
    var all = [];
    opt.series.forEach(function (s) { s.values.forEach(function (v) { if (v != null) all.push(v); }); });
    var mx = niceMax(Math.max.apply(null, all.concat([opt.minMax || 0])) || 1);
    var mn = opt.minZero === false ? Math.min.apply(null, all) : 0;
    var invert = !!opt.invert; // for "position" (lower is better)
    function X(i) { return n === 1 ? (L + (W - R)) / 2 : W - R - (i * (W - L - R)) / (n - 1); } // RTL: first date on the right
    function Y(v) { var t = (v - mn) / (mx - mn || 1); return invert ? T + t * (H - T - B) : H - B - t * (H - T - B); }
    var ns = "http://www.w3.org/2000/svg";
    function s(tag, a) { var e = document.createElementNS(ns, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opt.label || "" });
    for (var g = 0; g <= 4; g++) {
      var v = mn + ((mx - mn) * g) / 4, y = Y(v);
      svg.appendChild(s("line", { x1: L, x2: W - R, y1: y, y2: y, class: g === 0 && !invert ? "axis-l" : "grid-l" }));
      var tx = s("text", { x: L - 6, y: y + 4, "text-anchor": "end" });
      tx.textContent = opt.yfmt ? opt.yfmt(v) : fn(v, v < 10 ? 1 : 0);
      svg.appendChild(tx);
    }
    var step = Math.max(1, Math.ceil(n / 6));
    for (var i = 0; i < n; i += step) {
      var t = s("text", { x: X(i), y: H - 8, "text-anchor": "middle" }); t.textContent = opt.x[i]; svg.appendChild(t);
    }
    opt.series.forEach(function (se, si) {
      var col = "var(" + (se.color || SERIES[si]) + ")", d = "", pen = false;
      se.values.forEach(function (v, i) {
        if (v == null) { pen = false; return; }
        d += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); pen = true;
      });
      if (opt.area && opt.series.length === 1) {
        var first = se.values.findIndex(function (v) { return v != null; });
        if (first >= 0) svg.appendChild(s("path", { d: d + "L" + X(n - 1) + " " + Y(mn) + "L" + X(first) + " " + Y(mn) + "Z", fill: col, "fill-opacity": ".10", stroke: "none" }));
      }
      svg.appendChild(s("path", { d: d, class: "line", stroke: col }));
      // end dot + selective direct label on the latest value
      var last = -1; se.values.forEach(function (v, i) { if (v != null) last = i; });
      if (last >= 0) {
        svg.appendChild(s("circle", { cx: X(last), cy: Y(se.values[last]), r: 4, fill: col, class: "dot" }));
        if (n === 1 || opt.series.length === 1) {
          var lt = s("text", { x: X(last) - 8, y: Y(se.values[last]) - 8, "text-anchor": "end", style: "fill:var(--ink);font-weight:700" });
          lt.textContent = opt.yfmt ? opt.yfmt(se.values[last]) : fn(se.values[last], 1); svg.appendChild(lt);
        }
      }
    });
    var xh = s("line", { y1: T, y2: H - B, class: "xh", style: "display:none" });
    svg.appendChild(xh);
    box.appendChild(svg);
    var tip = el("div", { class: "tip", role: "status" });
    box.appendChild(tip);
    function show(clientX) {
      var r = svg.getBoundingClientRect(), px = ((clientX - r.left) / r.width) * W, best = 0, bd = 1e9;
      for (var i = 0; i < n; i++) { var dd = Math.abs(X(i) - px); if (dd < bd) { bd = dd; best = i; } }
      xh.setAttribute("x1", X(best)); xh.setAttribute("x2", X(best)); xh.style.display = "";
      tip.textContent = "";
      tip.appendChild(el("div", { class: "muted", text: opt.x[best] }));
      opt.series.forEach(function (se, si) {
        var v = se.values[best];
        tip.appendChild(el("div", null, el("span", { class: "key", style: "background:var(" + (se.color || SERIES[si]) + ")" }),
          el("span", { class: "tv", text: v == null ? "—" : (opt.yfmt ? opt.yfmt(v) : fn(v, 1)) }), " ", el("span", { class: "muted", text: se.name })));
      });
      tip.style.display = "block";
      var left = (X(best) / W) * r.width;
      tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, left - tip.offsetWidth / 2)) + "px";
      tip.style.top = "0px";
    }
    svg.addEventListener("pointermove", function (e) { show(e.clientX); });
    svg.addEventListener("pointerleave", function () { tip.style.display = "none"; xh.style.display = "none"; });
    return box;
  }
  function spark(values, w, h) {
    w = w || 90; h = h || 22;
    var v = values.filter(function (x) { return x != null; });
    var svgns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(svgns, "svg");
    svg.setAttribute("width", w); svg.setAttribute("height", h); svg.setAttribute("class", "spark");
    svg.setAttribute("aria-hidden", "true");
    if (v.length < 2) return svg;
    var mx = Math.max.apply(null, v), mn = Math.min.apply(null, v);
    var d = v.map(function (x, i) {
      var X = w - (i * (w - 4)) / (v.length - 1) - 2, Y = h - 3 - ((x - mn) / ((mx - mn) || 1)) * (h - 6);
      return (i ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1);
    }).join("");
    var p = document.createElementNS(svgns, "path");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "var(--s1)"); p.setAttribute("stroke-width", "2");
    svg.appendChild(p);
    return svg;
  }
  function bars(items, fmt) { // [{label, value, sub}]
    var mx = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return el("div", { class: "bars" }, items.map(function (i) {
      return el("div", { class: "b", title: i.label + ": " + (fmt ? fmt(i.value) : fn(i.value)) },
        el("span", { class: "clip", text: i.label }),
        el("span", { class: "track" }, el("i", { style: "width:" + Math.max(1, (100 * i.value) / mx) + "%" + (i.color ? ";background:var(" + i.color + ")" : "") })),
        el("span", { class: "num ink2", text: fmt ? fmt(i.value) : fn(i.value) }));
    }));
  }

  // ------------------------------------------------------------------ views
  function priorityRows() {
    var list = products.length ? products : ((D.content_plan || {}).priority || []).map(function (p) {
      return { id: p.rank, name_fa: p.name, target_url: null };
    });
    return list.map(function (p) {
      var pg = p.target_url ? byPath[short(p.target_url)] : null;
      var g = pg ? gscP[short(pg.url)] : null;
      var q = p.primary ? gscQ[norm(p.primary)] : null;
      var competitors = [];
      compCfg.forEach(function (c) { if ((c.owner_products || []).indexOf(p.id) >= 0) competitors.push(c.name_fa || c.domain); });
      var inTitle = pg && p.primary ? norm(pg.title).indexOf(norm(p.primary)) >= 0 || norm(p.primary).split(" ").every(function (w) { return norm(pg.title).indexOf(w) >= 0; }) : null;
      return { id: p.id, name: p.name_fa, url: p.target_url, page: pg, primary: p.primary, secondary: p.secondary || [],
        words: pg ? pg.words : null, inTitle: inTitle, gscPos: q ? q.position : null, gscImpr: g ? g.impressions : null,
        gscClicks: g ? g.clicks : null, competitors: competitors, ideas: p.article_ideas || [] };
    });
  }

  function viewOverview() {
    var v = [];
    var health = (D.issues || {}).health;
    var prev = hist.length > 1 ? hist[hist.length - 2].health : null;
    var sevCount = { critical: 0, high: 0, medium: 0, low: 0 };
    issues.forEach(function (i) { sevCount[i.severity]++; });
    var last = hist[hist.length - 1] || {};
    var articles = pages.filter(function (p) { return p.type === "article"; }).length;
    var prods = pages.filter(function (p) { return p.type === "product"; }).length;

    v.push(sec("نمای کلی", "وضعیت امروز سایت sepahanfelez.ir: سلامت فنی، کلمات کلیدی ۱۳ محصول اولویت‌دار، رقبا و برنامه‌ی انتشار. این صفحه هر روز صبح خودکار به‌روز می‌شود."));
    var cb = connectionsBanner();
    if (cb) v.push(cb);
    v.push(el("div", { class: "grid g2" }, briefSection(), tasksSection()));
    v.push(el("div", { class: "mt" }));
    v.push(el("div", { class: "grid g2" },
      el("section", { class: "card" },
        el("div", { class: "card-h" }, el("h3", { text: "امتیاز سلامت سئو" }), el("span", { class: "sub", text: "از ۱۰۰ — خزش " + jdt(crawl.crawled_at) })),
        el("div", { class: "hero" },
          el("div", { class: "big" }, health == null ? "—" : fn(health), el("small", { text: " / ۱۰۰" })),
          el("div", { style: "flex:1;min-width:200px" },
            el("div", { class: "meter", role: "meter", "aria-valuenow": health || 0, "aria-valuemin": "0", "aria-valuemax": "100" },
              el("i", { style: "width:" + (health || 0) + "%" })),
            el("div", { class: "small ink2 mt" },
              prev == null ? "روند از اجرای فردا محاسبه می‌شود." :
                el("span", { class: health >= prev ? "delta-up" : "delta-down" }, (health >= prev ? "▲ " : "▼ ") + fn(Math.abs(health - prev)) + " نسبت به دیروز")),
            el("div", { class: "mt", style: "display:flex;gap:6px;flex-wrap:wrap" },
              ["critical", "high", "medium", "low"].map(function (s) { return el("span", { class: "sev " + s }, SEV[s] + " " + fn(sevCount[s])); }))))),
      el("div", { class: "grid g2 tiles2" },
        tile("صفحات زنده‌ی قابل ایندکس", fn(pages.length), "نقشه‌ی سایت: " + fn((crawl.sitemap || {}).count) + " نشانی"),
        tile("مقاله‌ها / صفحات محصول", fn(articles) + " / " + fn(prods), "۸۳ نوع کالا، فقط " + fn(prods) + " صفحه"),
        tile("عمر جدیدترین قیمت", last.price_age_days == null ? "—" : fn(last.price_age_days), "سرتیتر /price «لحظه‌ای» است", { unit: "روز" }),
        gscOk ? tile("کلیک گوگل (۲۸ روز)", fn(last.gsc && last.gsc.clicks), "ایمپرشن " + fn(last.gsc && last.gsc.impressions) + " · رتبه‌ی میانگین " + fn(last.gsc && last.gsc.position, 1))
          : tile("کلیک گوگل (۲۸ روز)", "در انتظار اتصال سرچ کنسول", el("a", { href: "#integrations", text: "راهنمای اتصال" }), { pending: true }))));

    var top = issues.filter(function (i) { return i.severity === "critical" || i.severity === "high"; }).slice(0, 6);
    v.push(el("div", { class: "grid g2 mt" },
      card("مهم‌ترین کارها", fn(issues.length) + " مشکل باز", el("div", null, top.map(issueCard)), el("a", { href: "#issues", text: "همه‌ی مشکلات ←" })),
      card("رقبا — تغییرات امروز", "صفحات تازه در نقشه‌ی سایت رقبا", competitorToday(), el("a", { href: "#competitors", text: "رصد کامل ←" }))));

    var rows = priorityRows();
    v.push(el("div", { class: "mt" }, card("۱۳ محصول اولویت‌دار (لیست دست‌نویس کارفرما)", "صفحه‌ی هدف، کلمه‌ی کلیدی اصلی و رقبای نام‌برده",
      table([
        { key: "id", label: "#", num: true },
        { key: "name", label: "محصول" },
        { key: "url", label: "صفحه‌ی هدف", render: function (r) { return r.url ? link(r.url) : el("span", { class: "no", text: "ندارد" }); }, sort: function (r) { return r.url || ""; } },
        { key: "primary", label: "کلمه‌ی کلیدی اصلی", render: function (r) { return r.primary || "—"; } },
        { key: "inTitle", label: "در عنوان؟", render: function (r) { return r.inTitle == null ? "—" : el("span", { class: r.inTitle ? "yes" : "no", text: r.inTitle ? "✓ بله" : "✗ نه" }); }, sort: function (r) { return r.inTitle ? 1 : 0; } },
        { key: "words", label: "کلمات صفحه", num: true, render: function (r) { return fn(r.words); } },
        { key: "gscPos", label: "رتبه (GSC)", num: true, render: function (r) { return gscOk ? fn(r.gscPos, 1) : "…"; } },
        { key: "competitors", label: "رقبای نام‌برده", nosort: true, render: function (r) { return r.competitors.length ? r.competitors.map(function (c) { return el("span", { class: "tag", text: c }); }) : "—"; } }
      ], rows, { sortKey: "id", sortDir: "asc", limit: 20 }))));

    v.push(el("div", { class: "mt" }, card("سه روز کاری بعد", "از صف انتشار", upcoming(3), el("a", { href: "#content", text: "تقویم کامل ←" }))));
    return v;
  }

  function issueCard(i) {
    return el("div", { class: "issue" },
      el("div", { class: "row1" }, sevChip(i.severity), el("span", { class: "t", text: fd(i.title) }),
        el("span", { class: "tag", text: i.category }), i.status === "waiting-owner" ? stChip("waiting") : null),
      i.detail ? el("div", { class: "d", text: fd(i.detail) }) : null,
      i.fix ? el("div", { class: "fix" }, el("b", { text: "راه‌حل: " }), i.fix) : null,
      i.urls && i.urls.length ? el("details", null, el("summary", { text: fn(i.urls.length) + " نشانی" }),
        el("div", { class: "urls" }, i.urls.map(function (u) { return link(u); }))) : null);
  }

  function competitorToday() {
    var list = compCfg.map(function (c) { var w = compWatch[c.id] || {}; return { c: c, w: w }; })
      .filter(function (x) { return x.w.urls_total != null; });
    if (!list.length) return empty("اولین اجرای رصد رقبا هنوز انجام نشده.");
    var firstRun = list.every(function (x) { return x.w.first_run; });
    var changed = list.filter(function (x) { return (x.w.new_today || []).length; });
    return el("div", null,
      firstRun ? el("p", { class: "small ink2", text: "امروز خط مبنای نقشه‌ی سایت " + fn(list.length) + " رقیب ثبت شد؛ از فردا هر صفحه‌ی تازه‌ای که منتشر کنند همین‌جا می‌آید." }) : null,
      changed.length ? el("ul", { class: "small", style: "margin:0;padding-inline-start:18px" }, changed.map(function (x) {
        return el("li", null, el("b", { text: x.c.name_fa || x.c.domain }), " — " + fn(x.w.new_today.length) + " صفحه‌ی جدید: ",
          x.w.new_today.slice(0, 2).map(function (u) { return el("a", { href: u, target: "_blank", rel: "noopener", class: "url", text: short(u).slice(0, 60) + " " }); }));
      })) : (!firstRun ? el("p", { class: "small muted", text: "امروز هیچ رقیبی صفحه‌ی تازه‌ای منتشر نکرد." }) : null),
      bars(list.sort(function (a, b) { return b.w.urls_total - a.w.urls_total; }).slice(0, 8).map(function (x) {
        return { label: x.c.name_fa || x.c.domain, value: x.w.urls_total };
      }), function (n) { return fn(n) + " صفحه"; }));
  }

  function upcoming(nDays) {
    var items = ((D.content_plan || {}).items || []);
    if (!items.length) return empty("صف انتشار هنوز ساخته نشده.");
    var days = [];
    items.forEach(function (it) { if (days.indexOf(it.date) < 0) days.push(it.date); });
    var cal = {};
    ((D.calendar || {}).days || []).forEach(function (d) { cal[d.date] = d; });
    return el("div", { class: "grid g3" }, days.slice(0, nDays).map(function (d) {
      var c = cal[d] || {};
      return el("div", { class: "day" },
        el("h4", null, (c.weekday_fa || "") + " " + (c.jalali_label ? fd(c.jalali_label) : jd(d)),
          c.events && c.events.length ? el("span", { class: "ev", text: c.events.slice(0, 2).join("، ") }) : null),
        items.filter(function (it) { return it.date === d; }).sort(function (a, b) { return a.time.localeCompare(b.time); }).map(slotRow));
    }));
  }
  function mediaUrl(m) {
    if (!m) return null;
    if (m.indexOf("drive/") === 0) return "/media/photos/" + m.slice(6).split("/").map(encodeURIComponent).join("/");
    if (/\.(mp4)$/.test(m)) return null;
    var enc = function (p) { return p.split("/").map(encodeURIComponent).join("/"); };
    if (m.indexOf("/") > 0 && !/^(banner|toloue|videos|assets)/.test(m)) return "/media/proto/assets/products/" + enc(m.replace("photo-", "thumb-"));
    return "/media/proto/" + enc(m);
  }
  function pickNetAndSend(it) {
    var kind = it.kind === "story" ? "story" : "post";
    API.get("/api/accounts").then(function (r) {
      var ok = r.accounts.filter(function (a) { return a.status && a.status.logged_in && (CAN[a.net] || []).indexOf(kind) >= 0; });
      if (!ok.length) { alert("هنوز هیچ حسابی وارد نشده است (تب اتصالات و تنظیمات)."); return; }
      var m;
      var box = el("div", { class: "stack" }, el("p", { class: "small ink2", text: "با کدام حساب منتشر شود؟ متن را در مرحله‌ی بعد می‌نویسید؛ ارسال در «روند تولید» همین آیتم ثبت می‌شود." }),
        el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, ok.map(function (a) {
          return el("button", { class: "btn", type: "button", text: a.net_fa + " · " + (a.label || "") + " " + (a.phone || (a.username ? "@" + a.username : "")), onclick: function () {
            m.close(); actModal(a.net, a.net_fa, { kind: kind, media: it.media && !/\.mp4$/.test(it.media) && it.media.indexOf("/") > 0 && !/^(banner|toloue|videos)/.test(it.media) ? it.media : null,
              item_id: it.id, content_type: it.type, product: it.product }, a.id); } });
        })));
      m = openModal("ارسال دستی: " + it.type + " — " + (it.product || ""), box);
    }, function (e) { alert(e.message); });
  }

  function slotRow(it) {
    var mu = mediaUrl(it.media);
    var kindFa = { story: "استوری", telegram: "کانال", article: "مقاله" }[it.kind] || it.kind;
    return el("div", { class: "slot" },
      el("span", { class: "num ink2", text: fd(it.time) }),
      mu ? el("img", { src: mu, alt: it.product || "", loading: "lazy", width: "44", height: "44" })
        : el("span", { class: "ph", text: it.media && /mp4$/.test(it.media) ? "ویدئو" : "خبر" }),
      el("div", null, el("span", { class: "kind " + it.kind, text: kindFa }), " ", el("b", { text: it.type }),
        el("div", { class: "small ink2" }, it.title || it.product || "", it.occasion ? " — " + it.occasion : ""),
        el("span", { style: "display:inline-flex;gap:10px" }, traceButton(it.id, kindFa + " " + (it.jalali ? fd(it.jalali) : "") + " " + fd(it.time)),
          it.kind !== "article" ? el("button", { type: "button", class: "trace-btn", onclick: function () { pickNetAndSend(it); } }, "ارسال دستی") : null)));
  }

  function viewIssues() {
    var v = sec("مشکلات", "هر چیزی که امروز جلوی رتبه یا فروش را می‌گیرد، به ترتیب اهمیت، با راه‌حل. مشکلاتی که از خزش خودکار پیدا نمی‌شوند (دسترسی، تصمیم‌های کارفرما) هم با برچسب «منتظر شما» آمده‌اند.");
    var state = { sev: "all", cat: "all", q: "" };
    var cats = []; issues.forEach(function (i) { if (cats.indexOf(i.category) < 0) cats.push(i.category); });
    var list = el("div");
    function render() {
      list.textContent = "";
      var f = issues.filter(function (i) {
        return (state.sev === "all" || i.severity === state.sev) && (state.cat === "all" || i.category === state.cat) &&
          (!state.q || norm(i.title + " " + i.detail + " " + (i.urls || []).join(" ")).indexOf(norm(state.q)) >= 0);
      });
      if (!f.length) list.appendChild(empty("با این فیلتر مشکلی نیست."));
      f.forEach(function (i) { list.appendChild(issueCard(i)); });
    }
    var seg = el("div", { class: "seg", role: "group", "aria-label": "شدت" }, ["all", "critical", "high", "medium", "low"].map(function (s) {
      var b = el("button", { type: "button", "aria-pressed": s === "all" ? "true" : "false", text: s === "all" ? "همه" : SEV[s] + " " + fn(issues.filter(function (i) { return i.severity === s; }).length) });
      b.addEventListener("click", function () { state.sev = s; seg.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); render(); });
      return b;
    }));
    var sel = el("select", { "aria-label": "دسته", onchange: function (e) { state.cat = e.target.value; render(); } },
      el("option", { value: "all", text: "همه‌ی دسته‌ها" }), cats.map(function (c) { return el("option", { value: c, text: c }); }));
    var q = el("input", { type: "search", placeholder: "جستجو در مشکلات یا نشانی…", oninput: function (e) { state.q = e.target.value; render(); } });
    render();
    var log = D.issues_log || {};
    var resolved = Object.keys(log).filter(function (k) { return log[k].resolved; }).map(function (k) { return log[k]; });
    return [v, el("div", { style: "margin:-8px 0 12px" }, checked((D.issues || {}).checked_at || crawl.crawled_at, "آخرین تحلیل")), el("div", { class: "filters" }, seg, sel, q), list,
      resolved.length ? el("div", { class: "mt2" }, card("حل‌شده‌ها", fn(resolved.length) + " مورد",
        el("ul", { class: "small" }, resolved.map(function (r) { return el("li", null, fd(r.title), el("span", { class: "muted", text: " — حل شد " + jd(r.resolved) })); })))) : null];
  }

  function viewPages() {
    var v = sec("صفحات", "همه‌ی صفحاتی که خزنده امروز پیدا کرد (نقشه‌ی سایت + لینک‌های داخلی). روی هر ردیف بزنید تا جزئیات، کلمه‌ی کلیدی هدف و مشکلات همان صفحه باز شود.");
    var state = { type: "all", q: "", onlyIssues: false };
    var types = {}; (crawl.pages || []).forEach(function (p) { types[p.type] = (types[p.type] || 0) + 1; });
    var holder = el("div");
    var rows = (crawl.pages || []).map(function (p) {
      var sp = short(p.url), g = gscP[sp] || {};
      return { p: p, path: sp, type: p.type, title: p.title || "", tlen: (p.title || "").length, dlen: (p.description || "").length,
        words: p.words, inl: p.inlinks, sec: p.seconds, status: p.redirect_to ? 301 : p.status,
        issues: (issuesByPath[sp] || []).length, clicks: g.clicks, impr: g.impressions, pos: g.position, schema: (p.schema || []).length };
    });
    function render() {
      holder.textContent = "";
      var f = rows.filter(function (r) {
        return (state.type === "all" || r.type === state.type) && (!state.onlyIssues || r.issues) &&
          (!state.q || norm(r.path + " " + r.title).indexOf(norm(state.q)) >= 0);
      });
      var th = D.site.thresholds || {};
      holder.appendChild(table([
        { key: "path", label: "نشانی", render: function (r) { return el("span", { class: "url", text: r.path }); } },
        { key: "type", label: "نوع", render: function (r) { return TYPE_FA[r.type] || r.type; } },
        { key: "status", label: "وضعیت", num: true, render: function (r) { return el("span", { class: r.status === 200 ? "" : "no", text: fd(r.status || "خطا") }); } },
        { key: "title", label: "عنوان", render: function (r) { return el("span", { class: "clip", title: r.title, text: r.title || "— بدون عنوان —" }); } },
        { key: "tlen", label: "طول عنوان", num: true, render: function (r) { return el("span", { class: r.tlen > th.title_max || r.tlen < th.title_min ? "no" : "", text: fn(r.tlen) }); } },
        { key: "dlen", label: "طول توضیح", num: true, render: function (r) { return el("span", { class: !r.dlen || r.dlen > th.desc_max ? "no" : "", text: fn(r.dlen) }); } },
        { key: "words", label: "کلمات", num: true, render: function (r) { return fn(r.words); } },
        { key: "inl", label: "لینک ورودی", num: true, render: function (r) { return fn(r.inl); } },
        { key: "schema", label: "اسکیما", num: true, render: function (r) { return fn(r.schema); } },
        { key: "sec", label: "پاسخ (ث)", num: true, render: function (r) { return fn(r.sec, 2); } },
        { key: "impr", label: "ایمپرشن", num: true, render: function (r) { return gscOk ? fn(r.impr) : "…"; } },
        { key: "pos", label: "رتبه", num: true, render: function (r) { return gscOk ? fn(r.pos, 1) : "…"; } },
        { key: "issues", label: "مشکل", num: true, render: function (r) { return r.issues ? el("span", { class: "no", text: fn(r.issues) }) : el("span", { class: "yes", text: "✓" }); } }
      ], f, { sortKey: "issues", limit: 80, detail: pageDetail, emptyText: "صفحه‌ای با این فیلتر نیست." }));
    }
    var sel = el("select", { "aria-label": "نوع صفحه", onchange: function (e) { state.type = e.target.value; render(); } },
      el("option", { value: "all", text: "همه‌ی انواع (" + fn((crawl.pages || []).length) + ")" }),
      Object.keys(types).map(function (t) { return el("option", { value: t, text: (TYPE_FA[t] || t) + " (" + fn(types[t]) + ")" }); }));
    var q = el("input", { type: "search", placeholder: "جستجوی نشانی یا عنوان…", oninput: function (e) { state.q = e.target.value; render(); } });
    var cb = el("label", null, el("input", { type: "checkbox", onchange: function (e) { state.onlyIssues = e.target.checked; render(); } }), "فقط صفحات دارای مشکل");
    render();
    var typeBars = bars(Object.keys(types).map(function (t) { return { label: TYPE_FA[t] || t, value: types[t] }; }).sort(function (a, b) { return b.value - a.value; }));
    return [v, el("div", { class: "grid g3" },
      tile("صفحات خزش‌شده", fn((crawl.pages || []).length), "در " + fn(crawl.duration_s) + " ثانیه"),
      tile("ریدایرکت / خطا", fn((crawl.redirects || []).length) + " / " + fn((crawl.broken || []).length), "لینک‌های داخلی که به ۲۰۰ نمی‌رسند"),
      card("ترکیب صفحات", null, typeBars)), el("div", { class: "filters mt" }, sel, q, cb), holder];
  }

  function pageDetail(r) {
    var p = r.p, iss = issuesByPath[r.path] || [];
    var t = null;
    products.forEach(function (x) { if (x.target_url && short(x.target_url) === r.path) t = x; });
    var pairs = gscOk ? (gsc.pairs || []).filter(function (x) { return short(x.page) === r.path; }).slice(0, 15) : [];
    return el("div", { class: "grid g2" },
      el("div", { class: "stack small" },
        el("div", null, el("b", { text: "عنوان: " }), p.title || "—"),
        el("div", null, el("b", { text: "توضیح متا: " }), p.description || "—"),
        el("div", null, el("b", { text: "H1: " }), (p.h1 || []).join(" | ") || "—"),
        p.h2 && p.h2.length ? el("div", null, el("b", { text: "H2ها: " }), p.h2.join(" · ")) : null,
        el("div", null, el("b", { text: "canonical: " }), p.canonical ? el("span", { class: "url", text: short(p.canonical) }) : "—"),
        el("div", null, el("b", { text: "اسکیما: " }), (p.schema || []).map(function (s) { return el("span", { class: "tag ltr", text: s }); })),
        el("div", null, el("b", { text: "تصاویر بدون alt: " }), fn(p.images_no_alt) + " از " + fn(p.images)),
        p.redirect_to ? el("div", null, el("b", { text: "ریدایرکت به: " }), link(p.redirect_to)) : null,
        p.linked_from && p.linked_from.length ? el("div", null, el("b", { text: "لینک‌شده از: " }), p.linked_from.map(function (u) { return el("span", { class: "tag" }, short(u)); })) : null,
        el("div", null, link(p.url, "باز کردن صفحه ↗"), " ", checked(p.checked_at || crawl.crawled_at))),
      el("div", { class: "stack small" },
        t ? el("div", { class: "note" }, el("b", { text: "هدف: " }), t.primary, " — فرعی: ", (t.secondary || []).join("، ")) : null,
        iss.length ? el("div", null, el("b", { text: "مشکلات این صفحه:" }), el("ul", { style: "margin:4px 0;padding-inline-start:18px" }, iss.map(function (i) { return el("li", null, sevChip(i.severity), " ", fd(i.title)); }))) : el("div", { class: "yes", text: "✓ مشکلی ثبت نشده" }),
        pairs.length ? el("div", null, el("b", { text: "کوئری‌های گوگل برای این صفحه (۲۸ روز):" }),
          el("ul", { style: "margin:4px 0;padding-inline-start:18px" }, pairs.map(function (x) { return el("li", null, x.query, el("span", { class: "muted", text: " — رتبه " + fn(x.position, 1) + " · " + fn(x.impressions) + " ایمپرشن · " + fn(x.clicks) + " کلیک" })); }))) :
          el("div", { class: "muted", text: gscOk ? "در ۲۸ روز گذشته ایمپرشنی نداشته." : "کوئری‌های گوگل پس از اتصال سرچ کنسول نمایش داده می‌شود." })));
  }

  function viewKeywords() {
    var v = sec("کلمات کلیدی", "کلمات کلیدی هر صفحه و کل سایت. منبع: لیست دست‌نویس اولویت‌های کارفرما + پیشنهادهای جستجوی گوگل (Autocomplete، ایران، فارسی) + سرچ کنسول. حجم جستجوی دقیق برای ایران در ابزارهای رایگان وجود ندارد؛ «رتبه در پیشنهاد گوگل» نشانه‌ی محبوبیت است.");
    var out = [v];
    if (KW.method_fa) out.push(el("details", { class: "small ink2", style: "margin:0 0 14px" }, el("summary", { style: "cursor:pointer;color:var(--s1)", text: "روش جمع‌آوری و محدودیت‌ها" }), el("p", { text: KW.method_fa })));
    if (!products.length) out.push(empty("تحقیق کلمات کلیدی در حال اجراست؛ در بیلد بعدی اینجا پر می‌شود."));
    out.push(el("div", { class: "grid g3" }, products.map(function (p) {
      var pg = p.target_url ? byPath[short(p.target_url)] : null;
      return el("section", { class: "card" },
        el("div", { class: "card-h" }, el("span", { class: "tag", text: "#" + fd(p.id) }), el("h3", { text: p.name_fa })),
        el("div", { class: "small" }, el("b", { text: "اصلی: " }), p.primary || "—"),
        el("div", { class: "small ink2" }, (p.secondary || []).map(function (s) { return el("span", { class: "tag", text: s }); })),
        el("div", { class: "small mt" }, el("b", { text: "صفحه: " }), p.target_url ? link(p.target_url) : el("span", { class: "no", text: "صفحه‌ی هدف ندارد" })),
        pg ? el("div", { class: "small muted", text: "عنوان فعلی: " + (pg.title || "—") }) : null,
        (p.article_ideas || []).length ? el("details", { class: "small mt" }, el("summary", { text: fn(p.article_ideas.length) + " ایده‌ی مقاله" }),
          el("ol", { class: "steps" }, p.article_ideas.map(function (a) { return el("li", null, a.title, " ", el("span", { class: "tag", text: a.type })); }))) : null);
    })));

    var tr = (KW.trends || {}).head_terms || {};
    var gapPages = KW.gap_pages || [];
    if (tr.status === "ok" || gapPages.length) {
      out.push(el("div", { class: "grid g2 mt2" },
        tr.status === "ok" ? card("تقاضای نسبی جستجو", "گوگل ترندز، ایران، ۱۲ ماه — عدد نسبی است نه حجم",
          el("div", null, bars(Object.keys(tr.mean_interest || {}).map(function (k) { return { label: k, value: tr.mean_interest[k] }; })
            .sort(function (a, b) { return b.value - a.value; }), function (v) { return fn(v, v < 10 ? 1 : 0); }),
            tr.note_fa ? el("p", { class: "small muted", style: "margin:10px 0 0", text: tr.note_fa }) : null)) : empty("ترندز در دسترس نبود."),
        card("صفحه‌هایی که باید ساخته شوند", "کلمات کلیدی بدون صفحه، گروه‌بندی‌شده بر اساس صفحه‌ی پیشنهادی",
          table([
            { key: "title", label: "صفحه‌ی پیشنهادی", render: function (g) { return el("span", null, el("b", { text: g.title }), el("div", { class: "small muted", text: (g.keywords || []).slice(0, 4).join("، ") })); } },
            { key: "type", label: "نوع", render: function (g) { return el("span", { class: "tag", text: { category: "دسته", "category-section": "بخش دسته", landing: "لندینگ", article: "مقاله" }[g.type] || g.type }); } },
            { key: "kw_count", label: "کلمه", num: true, render: function (g) { return fn(g.kw_count || (g.keywords || []).length); } }
          ], gapPages, { sortKey: "kw_count", limit: 8 }))));
    }

    var kws = (KW.keywords || []).map(function (k) {
      var g = gscQ[norm(k.kw)] || {};
      return Object.assign({}, k, { pos: g.position, impr: g.impressions, clicks: g.clicks });
    });
    if (kws.length) {
      var state = { cl: "all", intent: "all", gap: false, q: "" };
      var holder = el("div");
      var pname = {}; products.forEach(function (p) { pname[p.id] = p.name_fa; });
      var INT = { transactional: "خرید", commercial: "بررسی خرید", informational: "اطلاعاتی", navigational: "برند/ناوبری" };
      var render = function () {
        holder.textContent = "";
        var f = kws.filter(function (k) {
          return (state.cl === "all" || String(k.cluster) === state.cl) && (state.intent === "all" || k.intent === state.intent) &&
            (!state.gap || k.gap) && (!state.q || norm(k.kw).indexOf(norm(state.q)) >= 0);
        });
        holder.appendChild(table([
          { key: "kw", label: "کلمه‌ی کلیدی" },
          { key: "cluster", label: "خوشه", render: function (k) { return pname[k.cluster] || k.cluster; } },
          { key: "intent", label: "نیت", render: function (k) { return INT[k.intent] || k.intent; } },
          { key: "funnel", label: "قیف", render: function (k) { return el("span", { class: "ltr", text: k.funnel || "" }); } },
          { key: "target_url", label: "صفحه‌ی هدف", render: function (k) { return k.target_url ? link(k.target_url) : el("span", { class: "no", text: k.suggested_page ? "شکاف: " + (k.suggested_page.title || k.suggested_page.type || "") : "ندارد" }); }, sort: function (k) { return k.target_url || ""; } },
          { key: "suggest_rank", label: "رتبه در پیشنهاد", num: true, render: function (k) { return fn(k.suggest_rank); } },
          { key: "seen_count", label: "تکرار", num: true, render: function (k) { return fn(k.seen_count); } },
          { key: "pos", label: "رتبه‌ی ما", num: true, render: function (k) { return gscOk ? fn(k.pos, 1) : "…"; } },
          { key: "impr", label: "ایمپرشن", num: true, render: function (k) { return gscOk ? fn(k.impr) : "…"; } }
        ], f, { sortKey: "seen_count", limit: 100 }));
      };
      var cl = el("select", { "aria-label": "خوشه", onchange: function (e) { state.cl = e.target.value; render(); } },
        el("option", { value: "all", text: "همه‌ی خوشه‌ها (" + fn(kws.length) + ")" }),
        products.map(function (p) { return el("option", { value: String(p.id), text: p.name_fa }); }),
        el("option", { value: "head", text: "عمومی" }), el("option", { value: "brand", text: "برند" }));
      var it = el("select", { "aria-label": "نیت", onchange: function (e) { state.intent = e.target.value; render(); } },
        el("option", { value: "all", text: "همه‌ی نیت‌ها" }), Object.keys(INT).map(function (k) { return el("option", { value: k, text: INT[k] }); }));
      var gp = el("label", null, el("input", { type: "checkbox", onchange: function (e) { state.gap = e.target.checked; render(); } }), "فقط شکاف‌ها (بدون صفحه)");
      var q = el("input", { type: "search", placeholder: "جستجوی کلمه…", oninput: function (e) { state.q = e.target.value; render(); } });
      render();
      var gaps = kws.filter(function (k) { return k.gap; }).length;
      out.push(el("div", { class: "grid g4 mt2" },
        tile("کلمات کلیدی مرتبط", fn(kws.length)),
        tile("بدون صفحه‌ی هدف (شکاف)", fn(gaps), fn(pct(gaps, kws.length)) + "٪ کل"),
        tile("نیت خرید", fn(kws.filter(function (k) { return k.intent === "transactional"; }).length)),
        tile("اطلاعاتی (خوراک مقاله)", fn(kws.filter(function (k) { return k.intent === "informational"; }).length))));
      out.push(el("div", { class: "filters mt" }, cl, it, gp, q), holder);
    }

    if (gscOk) {
      var qs = (gsc.queries || []).map(function (q) { var w = null; (gsc.queries_7d || []).forEach(function (x) { if (x.query === q.query) w = x.position; }); return Object.assign({ brand: isBrand(q.query), pos7: w }, q); });
      out.push(el("div", { class: "mt2" }, card("کوئری‌های واقعی از سرچ کنسول", "۲۸ روز — " + fn(qs.length) + " کوئری",
        table([
          { key: "query", label: "کوئری", render: function (q) { return el("span", null, q.query, q.brand ? el("span", { class: "tag", text: "برند" }) : null); } },
          { key: "clicks", label: "کلیک", num: true, render: function (q) { return fn(q.clicks); } },
          { key: "impressions", label: "ایمپرشن", num: true, render: function (q) { return fn(q.impressions); } },
          { key: "ctr", label: "CTR ٪", num: true, render: function (q) { return fn(q.ctr, 1); } },
          { key: "position", label: "رتبه ۲۸ روز", num: true, render: function (q) { return fn(q.position, 1); } },
          { key: "pos7", label: "رتبه ۷ روز", num: true, render: function (q) { return fn(q.pos7, 1); } }
        ], qs, { sortKey: "impressions", limit: 60 }))));
    } else {
      out.push(el("div", { class: "note warn mt2", text: "رتبه، ایمپرشن و کلیک هر کلمه پس از اتصال سرچ کنسول در همین جدول‌ها پر می‌شود (ستون‌های «…»)." }));
    }
    return out;
  }

  function viewCompetitors() {
    var base = viewCompetitorsWatch();
    return [base[0], candidatesSection(), serpSection()].concat(base.slice(1));
  }

  function candidatesSection() {
    var C = D.competitor_candidates || {}, list = Object.keys(C.candidates || {}).map(function (k) { return C.candidates[k]; });
    list.sort(function (a, b) { return (b.new - a.new) || (b.keyword_count - a.keyword_count) || (a.best_pos - b.best_pos); });
    var nNew = list.filter(function (c) { return c.new; }).length;
    function act(c, action, btn) {
      btn.disabled = true;
      API.post("/api/competitors/" + encodeURIComponent(c.domain) + "/" + action, {}).then(reloadKeepTab, function (e) { btn.disabled = false; alert(e.message); });
    }
    return el("div", { class: "mt" }, card("رقبای تازه در نتایج جستجو", fn(list.length) + " سایت" + (nNew ? " · " + fn(nNew) + " مورد امروز پیدا شد" : ""),
      list.length ? el("div", null,
        el("p", { class: "small ink2", style: "margin-top:0", text: "سایت‌هایی که امروز در ۱۰ نتیجه‌ی اول یکی از کلمات کلیدی شما هستند و هنوز در فهرست رصد نیستند. «افزودن» آن‌ها را به رصد روزانه‌ی نقشه‌ی سایت اضافه می‌کند؛ «نادیده» دیگر پیشنهادشان نمی‌کند." }),
        table([
          { key: "domain", label: "سایت", render: function (c) { return el("span", null, el("a", { href: "https://" + c.domain, target: "_blank", rel: "noopener", class: "ltr", text: c.domain }), c.new ? el("span", { class: "sev critical", style: "margin-inline-start:6px", text: "تازه" }) : null); } },
          { key: "keyword_count", label: "تعداد کلمه", num: true, render: function (c) { return fn(c.keyword_count); } },
          { key: "best_pos", label: "بهترین رتبه", num: true, render: function (c) { return fn(c.best_pos); } },
          { key: "kws", label: "کلمات و رتبه", nosort: true, render: function (c) { return Object.keys(c.keywords).slice(0, 4).map(function (k) { return el("span", { class: "tag", text: k + " · " + fd(c.keywords[k].pos) }); }); } },
          { key: "first_seen", label: "اولین دیده‌شدن", render: function (c) { return el("span", { class: "small nowrap", text: jdt(c.first_seen) }); } },
          { key: "act", label: "", nosort: true, render: function (c) {
            var a = el("button", { class: "btn small primary", type: "button", text: "افزودن به رصد" }), b = el("button", { class: "btn small", type: "button", text: "نادیده" });
            a.onclick = function () { act(c, "accept", a); }; b.onclick = function () { act(c, "ignore", b); };
            return el("span", { style: "display:flex;gap:6px" }, a, b); } }
        ], list, { sortKey: "keyword_count", limit: 15 })) : empty("رصد نتایج جستجو هنوز اجرا نشده."),
      C.updated ? checked(C.updated) : null));
  }

  function serpSection() {
    var S = D.serp || {}, kws = S.keywords || [];
    if (!kws.length) return null;
    var hist = S.history || {};
    return el("div", { class: "mt" }, card("جایگاه در نتایج جستجو", S.provider_note || "",
      el("div", null, table([
        { key: "kw", label: "کلمه‌ی کلیدی", render: function (r) { return el("b", { text: r.kw }); } },
        { key: "our_position", label: "رتبه‌ی ما", num: true, render: function (r) { return r.our_position ? el("span", { class: r.our_position <= 10 ? "yes" : "", text: fn(r.our_position) }) : el("span", { class: "no", text: "بالای ۲۰" }); }, sort: function (r) { return r.our_position || 99; } },
        { key: "trend", label: "روند", nosort: true, render: function (r) { return spark((hist[r.kw] || []).map(function (h) { return h.pos ? -h.pos : -25; })); } },
        { key: "top", label: "سه نفر اول", nosort: true, render: function (r) { return r.top.slice(0, 3).map(function (t, i) { return el("div", { class: "small" }, fd(i + 1) + ". ", el("a", { href: t.url, target: "_blank", rel: "noopener", class: "ltr", text: t.domain })); }); } },
        { key: "provider", label: "منبع", render: function (r) { return el("span", { class: "tag ltr", text: r.provider || "—" }); } },
        { key: "checked_at", label: "زمان بررسی", render: function (r) { return el("span", { class: "small nowrap", text: jdt(r.checked_at) }); } }
      ], kws, { sortKey: "our_position", sortDir: "asc", limit: 30 }),
      S.checked_at ? checked(S.checked_at) : null)));
  }

  function viewCompetitorsWatch() {
    var out = sec("رقبا", "رقبای لیست دست‌نویس کارفرما و بررسی ۱۶ مرداد، با رصد روزانه‌ی نقشه‌ی سایتشان: هر صفحه‌ای که منتشر یا حذف کنند فردا صبح اینجاست.");
    if (!compCfg.length) return [out, empty("تحقیق رقبا در حال اجراست؛ در بیلد بعدی اینجا پر می‌شود.")];
    var TH = { high: "بالا", medium: "متوسط", low: "کم" };
    var rows = compCfg.map(function (c) {
      var w = compWatch[c.id] || {}, h = ((comp.history || {})[c.id] || {}).history || [];
      var new7 = h.slice(-7).reduce(function (a, x) { return a + (x.new || 0); }, 0);
      var cover = Object.keys(c.product_pages || {}).filter(function (k) { return c.product_pages[k]; }).length;
      return { c: c, name: c.name_fa || c.domain, domain: c.domain, threat: c.threat, total: w.urls_total || c.urls_total || null,
        blog: (c.urls_by_type || {}).blog != null ? c.urls_by_type.blog : (w.by_type || {}).blog, new7: h.length > 1 ? new7 : null, cover: cover,
        price: c.has_price_table, reach: w.urls_total != null ? w.reachable : c.reachable, h: h, owner: (c.owner_products || []).length };
    });
    out = [out, table([
      { key: "name", label: "رقیب", render: function (r) { return el("span", null, el("b", { text: r.name }), el("br"), el("a", { href: "https://" + r.domain, target: "_blank", rel: "noopener", class: "ltr small", text: r.domain })); } },
      { key: "threat", label: "تهدید", render: function (r) { return r.threat ? el("span", { class: "sev " + (r.threat === "high" ? "critical" : r.threat === "medium" ? "medium" : "low"), text: TH[r.threat] || r.threat }) : "—"; }, sort: function (r) { return { high: 3, medium: 2, low: 1 }[r.threat] || 0; } },
      { key: "owner", label: "در لیست کارفرما", num: true, render: function (r) { return r.owner ? fn(r.owner) + " محصول" : "—"; } },
      { key: "total", label: "کل صفحات", num: true, render: function (r) { return fn(r.total); } },
      { key: "blog", label: "مقاله", num: true, render: function (r) { return fn(r.blog); } },
      { key: "new7", label: "جدید ۷ روز", num: true, render: function (r) { return r.new7 == null ? el("span", { class: "muted", text: "از فردا" }) : fn(r.new7); } },
      { key: "cover", label: "پوشش ۱۳ محصول", num: true, render: function (r) { return fn(r.cover) + " / ۱۳"; } },
      { key: "price", label: "جدول قیمت", render: function (r) { return r.price === "yes" ? el("span", { class: "yes", text: "✓ دارد" }) : r.price === "no" ? el("span", { class: "muted", text: "ندارد" }) : "؟"; } },
      { key: "trend", label: "روند صفحات", nosort: true, render: function (r) { return spark(r.h.map(function (x) { return x.urls; })); } },
      { key: "reach", label: "دسترسی", render: function (r) { return r.reach === false ? el("span", { class: "no", text: "باز نشد" }) : el("span", { class: "yes", text: "✓" }); } },
      { key: "chk", label: "آخرین بررسی", render: function (r) { return el("span", { class: "small nowrap", text: jdt((compWatch[r.c.id] || {}).checked_at) }); }, sort: function (r) { return (compWatch[r.c.id] || {}).checked_at || ""; } }
    ], rows, { sortKey: "owner", limit: 40, detail: function (r) {
      var c = r.c, w = compWatch[c.id] || {};
      return el("div", { class: "grid g2 small" },
        el("div", { class: "stack" },
          c.notes_fa ? el("div", { class: "note", text: c.notes_fa }) : null,
          el("div", null, el("b", { text: "عنوان صفحه‌ی اصلی: " }), w.home_title || c.home_title || "—"),
          el("div", null, el("b", { text: "تلفن: " }), el("span", { class: "ltr", text: (c.phones || []).join(" · ") || "—" })),
          el("div", null, el("b", { text: "CMS: " }), c.cms || "—"),
          c.blog_latest && c.blog_latest.url ? el("div", null, el("b", { text: "آخرین مقاله: " }), el("a", { href: c.blog_latest.url, target: "_blank", rel: "noopener", text: short(c.blog_latest.url).slice(0, 70) }), " ", c.blog_latest.date ? jd(c.blog_latest.date) : "") : null),
        el("div", null, el("b", { text: "صفحه‌ی آن‌ها برای هر محصول ما:" }),
          el("ul", { style: "margin:4px 0;padding-inline-start:18px" }, Object.keys(c.product_pages || {}).map(function (k) {
            var pp = c.product_pages[k]; if (!pp) return null;
            var pn = (products.filter(function (p) { return String(p.id) === String(k); })[0] || {}).name_fa || ("#" + k);
            return el("li", null, pn + ": ", el("a", { href: pp.url, target: "_blank", rel: "noopener", text: pp.title || short(pp.url) }));
          }))));
    } })];

    // coverage matrix
    var prodList = products.length ? products : [];
    if (prodList.length) {
      var head = el("tr", null, el("th", { text: "محصول" }), compCfg.map(function (c) { return el("th", { text: c.name_fa || c.domain, title: c.domain }); }));
      var body = el("tbody", null, prodList.map(function (p) {
        return el("tr", null, el("td", { class: "nowrap" }, fd(p.id) + ". " + p.name_fa), compCfg.map(function (c) {
          var pp = (c.product_pages || {})[String(p.id)];
          var named = (c.owner_products || []).indexOf(p.id) >= 0;
          return el("td", { style: "text-align:center" + (named ? ";background:var(--med-soft)" : ""), title: named ? "کارفرما این رقیب را برای این محصول نام برده" : "" },
            pp ? el("a", { href: pp.url, target: "_blank", rel: "noopener", class: "yes", text: "✓", "aria-label": "صفحه دارد" }) : el("span", { class: "muted", text: "·" }));
        }));
      }));
      out.push(el("div", { class: "mt2" }, card("ماتریس پوشش محصولات", "✓ = رقیب برای این محصول صفحه‌ی اختصاصی دارد · خانه‌ی زرد = رقیبی که کارفرما برای همین محصول نام برده",
        el("div", { class: "tbl-wrap" }, el("table", null, el("thead", null, head), body)))));
    }

    // feed of new pages
    var feed = [];
    Object.keys(comp.history || {}).forEach(function (id) {
      var c = compCfg.filter(function (x) { return x.id === id; })[0] || {};
      ((comp.history[id] || {}).new_log || []).forEach(function (n) { feed.push({ date: n.date, url: n.url, type: n.type, name: c.name_fa || c.domain }); });
    });
    feed.sort(function (a, b) { return b.date.localeCompare(a.date); });
    out.push(el("div", { class: "mt2" }, card("صفحات تازه‌ی رقبا", "از نقشه‌ی سایت، روزانه",
      feed.length ? table([
        { key: "date", label: "تاریخ", render: function (r) { return jd(r.date); } },
        { key: "name", label: "رقیب" },
        { key: "type", label: "نوع", render: function (r) { return { blog: "مقاله", product: "محصول", category: "دسته", other: "سایر" }[r.type] || r.type; } },
        { key: "url", label: "صفحه", render: function (r) { return el("a", { href: r.url, target: "_blank", rel: "noopener", class: "url", text: short(r.url) }); } }
      ], feed, { sortKey: "date", limit: 50 }) : empty("خط مبنا امروز ثبت شد؛ صفحات تازه از اجرای فردا ظاهر می‌شوند."))));
    return out;
  }

  function viewContent() {
    var plan = D.content_plan || {}, items = plan.items || [];
    var out = sec("تولید محتوا", "تقویم انتشار روزهای کاری (شنبه تا چهارشنبه، از تقویم رسمی time.ir): سه استوری در روز ساعت ۹، ۱۳ و ۱۶، خبر کانال، و مقاله‌ی سایت با رشد پلکانی. محصول هر روز از لیست اولویت کارفرما و عکس از پوشه‌ی همان دسته انتخاب می‌شود.");
    var stories = items.filter(function (i) { return i.kind === "story"; }).length;
    var arts = items.filter(function (i) { return i.kind === "article"; }).length;
    var articles = pages.filter(function (p) { return p.type === "article"; });
    out = [out, el("div", { class: "grid g4" },
      tile("مقاله‌های منتشرشده", fn(articles.length), "روی سایت زنده"),
      tile("استوری در ۴ هفته‌ی آینده", fn(stories), "۵ شبکه برای هر کدام"),
      tile("مقاله در ۴ هفته‌ی آینده", fn(arts), "۳ ← ۵ ← ۶ در هفته"),
      tile("عکس محصول آماده", fn(((plan.priority || []).reduce(function (a, p) { return a + (p.photos || 0); }, 0))), "تا اتصال درایو: عکس‌های پروتوتایپ"))];
    var artHolder = el("div", { class: "mt2 small muted", text: "در حال خواندن مقاله‌های سایت…" });
    out.push(artHolder);
    articlesSection(artHolder);
    var newsHolder = el("div", { class: "mt2 small muted", text: "در حال خواندن خبرهای سایت…" });
    out.push(newsHolder);
    newsSection(newsHolder);
    var queueHolder = el("div", { class: "mt2 small muted", text: "در حال خواندن صف انتشار…" });
    out.push(queueHolder);
    queueSection(queueHolder);
    var seoHolder = el("div", { class: "mt2 small muted", text: "…" });
    out.push(seoHolder);
    seoSection(seoHolder);

    // calendar next 10 working days
    var days = []; items.forEach(function (it) { if (days.indexOf(it.date) < 0) days.push(it.date); });
    out.push(el("div", { class: "mt2" }, card("تقویم ۱۰ روز کاری آینده", "شنبه تا چهارشنبه ۹–۱۸، پنجشنبه ۹–۱۳؛ جمعه و تعطیلات رسمی حذف شده‌اند · تقویم: " + jdt((D.calendar || {}).checked_at), el("div", { class: "grid g2" }, days.slice(0, 10).map(function (d) {
      var c = (((D.calendar || {}).days || []).filter(function (x) { return x.date === d; })[0]) || {};
      return el("div", { class: "day" }, el("h4", null, (c.weekday_fa || "") + " " + fd(c.jalali_label || d),
        c.events && c.events.length ? el("span", { class: "ev", text: c.events.slice(0, 2).join("، ") }) : null),
        items.filter(function (it) { return it.date === d; }).sort(function (a, b) { return a.time.localeCompare(b.time); }).map(slotRow));
    })))));

    // holidays ahead
    var hol = ((D.calendar || {}).days || []).filter(function (d) { return d.holiday && d.events.length && new Date(d.date).getDay() !== 5; });
    if (hol.length) out.push(el("div", { class: "mt" }, el("div", { class: "note", text: "تعطیلات رسمی پیش رو (انتشار خودکار متوقف می‌شود): " + hol.map(function (d) { return fd(d.jalali_label) + " — " + d.events[0]; }).join(" · ") })));

    // mix
    var mix = {}; items.forEach(function (i) { mix[i.type] = (mix[i.type] || 0) + 1; });
    out.push(el("div", { class: "grid g2 mt2" },
      card("۱۱ نوع محتوا", "هدف هر نوع", el("div", { class: "stack small" }, (plan.types || []).map(function (t) {
        return el("div", null, el("b", { text: t.fa }), " — ", el("span", { class: "ink2", text: t.goal }), " ", el("span", { class: "tag", text: fn(mix[t.fa] || 0) + " در ۴ هفته" }));
      }))),
      card("سهم هر محصول در ۴ هفته", "وزن‌دهی بر اساس اولویت کارفرما", bars((plan.priority || []).map(function (p) {
        return { label: fd(p.rank) + ". " + p.name, value: items.filter(function (i) { return i.product_rank === p.rank; }).length };
      })))));

    // coverage of existing articles per priority product
    var cov = (products.length ? products : (plan.priority || []).map(function (p) { return { id: p.rank, name_fa: p.name, primary: p.name }; })).map(function (p) {
      var key = norm((p.name_fa || "").replace(/\(.*?\)/g, "")).split(" ").slice(0, 2).join(" ");
      var hits = articles.filter(function (a) { return norm(a.title + " " + (a.h1 || []).join(" ")).indexOf(key) >= 0; });
      return { id: p.id, name: p.name_fa, n: hits.length, hits: hits, ideas: (p.article_ideas || []).length };
    });
    out.push(el("div", { class: "mt2" }, card("پوشش مقاله‌ها روی محصولات اولویت‌دار", "مقاله‌هایی که نام محصول در عنوان یا H1 دارند",
      table([
        { key: "id", label: "#", num: true },
        { key: "name", label: "محصول" },
        { key: "n", label: "مقاله‌ی موجود", num: true, render: function (r) { return el("span", { class: r.n ? "" : "no", text: fn(r.n) }); } },
        { key: "hits", label: "مقاله‌ها", nosort: true, render: function (r) { return r.hits.slice(0, 3).map(function (a) { return el("div", null, link(a.url, (a.title || short(a.url)).slice(0, 60))); }); } },
        { key: "ideas", label: "ایده‌ی آماده", num: true, render: function (r) { return fn(r.ideas); } }
      ], cov, { sortKey: "id", sortDir: "asc", limit: 20 }))));

    out.push(el("div", { class: "mt2" }, card("مقاله‌های موجود سایت", fn(articles.length) + " مقاله",
      table([
        { key: "title", label: "عنوان", render: function (a) { return link(a.url, a.title || short(a.url)); } },
        { key: "cat", label: "دسته‌ی مجله", render: function (a) { return short(a.url).split("/")[2] || ""; }, sort: function (a) { return short(a.url).split("/")[2] || ""; } },
        { key: "words", label: "کلمات", num: true, render: function (a) { return fn(a.words); } },
        { key: "inlinks", label: "لینک ورودی", num: true, render: function (a) { return fn(a.inlinks); } },
        { key: "imp", label: "ایمپرشن", num: true, render: function (a) { var g = gscP[short(a.url)]; return gscOk ? fn(g && g.impressions) : "…"; }, sort: function (a) { var g = gscP[short(a.url)]; return g ? g.impressions : 0; } }
      ], articles, { sortKey: "words", limit: 50 }))));
    return out;
  }

  function viewAutomation() {
    var A = D.automation || {};
    var out = [sec("اتوماسیون محتوا", "نقشه‌ی اجرایی: چه چیزی کاملاً خودکار می‌شود، چه چیزی «یک‌لمسی»، و برای شروع چه چیزی از شما لازم است."),
      A.principle ? el("div", { class: "note", text: A.principle }) : null];
    if ((A.samples || []).length) {
      out.push(el("div", { class: "mt2" }, card("نمونه‌ی خروجی — سه استوری یک روز کاری", "ساخته‌شده خودکار از عکس واقعی محصول، با قالب برند؛ همین فایل‌ها به اینستاگرام و «یک‌لمسی» به روبیکا/ایتا/بله/واتساپ می‌روند",
        el("div", { class: "grid g3" }, A.samples.map(function (s) {
          return el("figure", { style: "margin:0" }, el("a", { href: s.src, target: "_blank", rel: "noopener" },
            el("img", { src: s.src, alt: s.caption, loading: "lazy", width: "360", height: "640", style: "width:100%;height:auto;border-radius:12px;border:1px solid var(--border)" })),
            el("figcaption", { class: "small ink2", style: "margin-top:6px", text: s.caption }));
        })))));
    }
    out.push(el("div", { class: "mt2" }, card("زنجیره‌ی تولید", null, el("div", { class: "stack" }, (A.pipeline || []).map(function (p) {
      return el("div", { style: "display:flex;gap:10px;align-items:flex-start" }, stChip(p.status), el("div", null, el("b", { text: p.step + " " }), el("span", { class: "ink2", text: p.what })));
    })))));
    var AUTO = { full: "کاملاً خودکار", partial: "نیمه‌خودکار", "one-tap": "یک‌لمسی" };
    out.push(el("div", { class: "mt2" }, card("کانال‌ها و روش انتشار", "ریسک = احتمال محدودیت یا بن اکانت", table([
      { key: "channel", label: "کانال", render: function (c) { return el("b", { text: c.channel }); } },
      { key: "auto", label: "سطح", render: function (c) { return el("span", { class: "st " + (c.auto === "full" ? "ok" : c.auto === "one-tap" ? "waiting" : "partial"), text: AUTO[c.auto] || c.auto }); } },
      { key: "method", label: "روش", render: function (c) { return el("span", { class: "small ink2", text: c.method }); } },
      { key: "risk", label: "ریسک", render: function (c) { return el("span", { class: "sev " + (c.risk === "low" ? "low" : c.risk === "medium" ? "medium" : "critical"), text: c.risk === "low" ? "کم" : c.risk === "medium" ? "متوسط" : "بالا اگر خودکار شود" }); } },
      { key: "needs", label: "لازم برای شروع", render: function (c) { return el("span", { class: "small", text: c.needs }); } }
    ], A.channels || [], { limit: 20 }))));
    out.push(el("div", { class: "grid g2 mt2" },
      card("ریتم یک روز کاری", null, el("div", { class: "stack small" }, (A.daily_rhythm || []).map(function (r) { return el("div", null, el("b", { class: "num", text: r.time + " " }), r.what); }))),
      card("رشد پلکانی مقاله‌ها", null, el("div", { class: "stack small" }, (A.article_ramp || []).map(function (r) {
        return el("div", null, el("b", { text: r.period }), " — " + fn(r.per_week) + " مقاله در هفته · ", el("span", { class: "ink2", text: r.approval }));
      }), el("p", { class: "muted", text: "کیفیت پیش از کمیت: گوگل محتوای انبوه کم‌ارزش را جریمه می‌کند؛ هر مقاله باید اطلاعات واقعی کارخانه (مشخصات، قیمت، عکس اصلی) داشته باشد." })))));
    out.push(el("div", { class: "mt2" }, card("ایده‌های بیشتر برای رشد ارگانیک و پلکانی", null, table([
      { key: "title", label: "ایده", render: function (r) { return el("b", { text: r.title }); } },
      { key: "why", label: "چرا", render: function (r) { return el("span", { class: "small ink2", text: r.why }); } },
      { key: "effort", label: "زحمت" }
    ], A.more_ideas || [], { limit: 30 }))));
    out.push(el("div", { class: "mt2" }, card("برای شروع از شما لازم است", null, el("ol", { class: "steps", style: "font-size:14.5px;color:var(--ink)" }, (A.needs_from_owner || []).map(function (n) { return el("li", { text: n }); })))));
    return out;
  }

  function viewTech() {
    var c = crawl.checks || {};
    var out = [sec("فنی و سرعت", "بررسی‌های سطح سایت، سرعت واقعی از PageSpeed/CrUX و پوشش داده‌ی ساختاریافته.")];
    var tls = c.tls || {};
    var chk = [
      { name: "robots.txt", ok: (c.robots || {}).status === 200 && (c.robots || {}).has_sitemap, v: (c.robots || {}).status === 200 ? "در دسترس، با Sitemap" : "مشکل" },
      { name: "http → https", ok: /^30[1278]$/.test(String((c.http || {}).status)) && /^https:/.test((c.http || {}).location || ""), v: fd((c.http || {}).status || "—") + " → " + ((c.http || {}).location || "") },
      { name: "www.sepahanfelez.ir", ok: true, v: (c.www || {}).status ? fd(c.www.status) + " → " + (c.www.location || "") : "رکورد DNS ندارد (مشکلی نیست؛ همه‌ی لینک‌ها بدون www)" },
      { name: "گواهی SSL", ok: tls.days_left > 21, v: tls.expires ? fd(tls.days_left) + " روز مانده (" + jd(tls.expires) + ") — " + (tls.issuer || "") : tls.error || "—" },
      { name: "نقشه‌ی سایت", ok: !(crawl.sitemap || {}).error, v: fn((crawl.sitemap || {}).count) + " نشانی" }
    ];
    (c.foreign_hosts || []).forEach(function (f) {
      chk.push({ name: "دامنه‌ی غریبه " + f.host, ok: !f.serves_our_content, v: f.serves_our_content ? "محتوای ما را نشان می‌دهد!" : "محتوای ما را نشان نمی‌دهد (" + (f.status ? fd(f.status) : "بسته") + ")" });
    });
    out.push(el("div", { class: "grid g2" },
      card("بررسی‌های سطح سایت", jdt(crawl.crawled_at), el("div", { class: "stack small" }, chk.map(function (x) {
        return el("div", { style: "display:flex;gap:8px" }, el("span", { class: x.ok ? "yes" : "no", text: x.ok ? "✓" : "✗" }), el("b", { text: x.name }), el("span", { class: "ink2", text: x.v }));
      }))),
      card("زمان پاسخ سرور به تفکیک نوع صفحه", "میانگین ثانیه، از خزش امروز (سرور در اروپا)", bars(Object.keys(TYPE_FA).map(function (t) {
        var ps = pages.filter(function (p) { return p.type === t; });
        return ps.length ? { label: TYPE_FA[t], value: ps.reduce(function (a, p) { return a + p.seconds; }, 0) / ps.length } : null;
      }).filter(Boolean).sort(function (a, b) { return b.value - a.value; }), function (v) { return fn(v, 2) + " ث"; }))));

    // PSI
    if (psiOk) {
      var res = (psi.results || []).filter(function (r) { return r.status === "ok"; });
      out.push(el("div", { class: "mt2" }, card("PageSpeed Insights", (psi.stale ? "داده‌ی قدیمی · " : "") + "امتیاز آزمایشگاهی + داده‌ی واقعی کاربران (CrUX)", table([
        { key: "url", label: "صفحه", render: function (r) { return link(r.url); } },
        { key: "strategy", label: "دستگاه", render: function (r) { return r.strategy === "mobile" ? "موبایل" : "دسکتاپ"; } },
        { key: "perf", label: "سرعت", num: true, render: function (r) { var s = r.scores.performance; return el("span", { class: s >= 90 ? "yes" : s < 50 ? "no" : "", text: fn(s) }); }, sort: function (r) { return r.scores.performance; } },
        { key: "seo", label: "سئو", num: true, render: function (r) { return fn(r.scores.seo); }, sort: function (r) { return r.scores.seo; } },
        { key: "a11y", label: "دسترس‌پذیری", num: true, render: function (r) { return fn(r.scores.accessibility); }, sort: function (r) { return r.scores.accessibility; } },
        { key: "lcp", label: "LCP (ث)", num: true, render: function (r) { return fn((r.lab["largest-contentful-paint"] || 0) / 1000, 1); }, sort: function (r) { return r.lab["largest-contentful-paint"]; } },
        { key: "cls", label: "CLS", num: true, render: function (r) { return fn(r.lab["cumulative-layout-shift"], 3); }, sort: function (r) { return r.lab["cumulative-layout-shift"]; } },
        { key: "field", label: "کاربران واقعی", render: function (r) { return r.field_overall ? el("span", { class: "tag ltr", text: r.field_overall }) : el("span", { class: "muted", text: "داده‌ی کافی نیست" }); } },
        { key: "opp", label: "بزرگ‌ترین فرصت", nosort: true, render: function (r) { var o = (r.opportunities || [])[0]; return o ? el("span", { class: "small", text: o.title + " (" + fn(o.savings_ms / 1000, 1) + " ث)" }) : "—"; } }
      ], res, { sortKey: "perf", sortDir: "asc", limit: 20 }))));
    } else {
      out.push(el("div", { class: "note warn mt2", text: "PageSpeed Insights: " + (psi.reason || "هنوز اجرا نشده") + " — اجرای روزانه در GitHub Actions این را پر می‌کند." }));
    }

    // schema coverage
    var types = ["home", "price", "category", "product", "article"];
    var schemaRows = types.map(function (t) {
      var ps = pages.filter(function (p) { return p.type === t; });
      var s = {}; ps.forEach(function (p) { (p.schema || []).forEach(function (x) { s[x] = (s[x] || 0) + 1; }); });
      return { t: TYPE_FA[t], n: ps.length, s: s };
    });
    out.push(el("div", { class: "grid g2 mt2" },
      card("پوشش داده‌ی ساختاریافته", "تعداد صفحات هر نوع که هر اسکیما را دارند", el("div", { class: "stack small" }, schemaRows.map(function (r) {
        return el("div", null, el("b", { text: r.t + " (" + fn(r.n) + "): " }), Object.keys(r.s).filter(function (k) { return ["ContactPoint", "ImageObject", "ListItem"].indexOf(k) < 0; }).map(function (k) { return el("span", { class: "tag ltr", text: k + " " + r.s[k] }); }));
      }))),
      card("ریدایرکت‌ها و خطاها", "لینک‌های داخلی که مستقیم به ۲۰۰ نمی‌رسند", (crawl.redirects || []).length + (crawl.broken || []).length ? el("div", { class: "stack small" },
        (crawl.broken || []).map(function (b) { return el("div", null, el("span", { class: "no", text: fd(b.status || "خطا") + " " }), el("span", { class: "url", text: short(b.url) }), el("span", { class: "muted", text: " ← لینک از " + (b.linked_from || []).map(short).slice(0, 2).join("، ") })); }),
        (crawl.redirects || []).map(function (b) { return el("div", null, el("span", { class: "ink2", text: fd(b.status) + " " }), el("span", { class: "url", text: short(b.url) }), " → ", el("span", { class: "url", text: short(b.to) }), el("span", { class: "muted", text: " (" + fn(b.inlinks) + " لینک ورودی)" })); })) : el("div", { class: "yes", text: "✓ همه‌ی لینک‌های داخلی سالم‌اند" }))));
    return out;
  }

  function viewTrends() {
    var out = [sec("روند روزانه", "هر اجرای روزانه یک ردیف به تاریخچه اضافه می‌کند. نمودارها با گذشت روزها معنادار می‌شوند.")];
    if (hist.length < 2) out.push(el("div", { class: "note warn", style: "margin-bottom:14px", text: "امروز اولین روز ثبت است (" + fd(hist.length ? hist[0].jalali : "") + "). از فردا خط روند کشیده می‌شود." }));
    var x = hist.map(function (h) { return fd((h.jalali || "").slice(5)); });
    function col(f) { return hist.map(f); }
    out.push(el("div", { class: "grid g2" },
      card("امتیاز سلامت", "از ۱۰۰", lineChart({ x: x, series: [{ name: "سلامت", values: col(function (h) { return h.health; }) }], minMax: 100, area: true, label: "امتیاز سلامت روزانه" })),
      card("مشکلات بر اساس شدت", null, lineChart({ x: x, series: [
        { name: "بحرانی", values: col(function (h) { return h.issues.critical; }), color: "--critical" },
        { name: "مهم", values: col(function (h) { return h.issues.high; }), color: "--serious" },
        { name: "متوسط", values: col(function (h) { return h.issues.medium; }), color: "--s4" }], label: "تعداد مشکلات" })),
      card("صفحات زنده و مقاله‌ها", null, lineChart({ x: x, series: [
        { name: "صفحات زنده", values: col(function (h) { return h.pages; }) },
        { name: "مقاله‌ها", values: col(function (h) { return h.articles; }) },
        { name: "صفحات محصول", values: col(function (h) { return h.products; }) }], label: "صفحات" })),
      card("عمر جدیدترین قیمت", "روز — هدف: صفر", lineChart({ x: x, series: [{ name: "روز", values: col(function (h) { return h.price_age_days; }), color: "--s2" }], label: "عمر قیمت" })),
      card("کلیک گوگل (۲۸ روز غلتان)", gscOk ? null : "پس از اتصال سرچ کنسول", gscOk ? lineChart({ x: x, series: [{ name: "کلیک", values: col(function (h) { return h.gsc ? h.gsc.clicks : null; }) }], area: true, label: "کلیک" }) : empty("در انتظار اتصال")),
      card("ایمپرشن گوگل (۲۸ روز غلتان)", gscOk ? null : "پس از اتصال سرچ کنسول", gscOk ? lineChart({ x: x, series: [{ name: "ایمپرشن", values: col(function (h) { return h.gsc ? h.gsc.impressions : null; }), color: "--s3" }], area: true, label: "ایمپرشن" }) : empty("در انتظار اتصال")),
      card("میانگین زمان پاسخ سرور", "ثانیه", lineChart({ x: x, series: [{ name: "ثانیه", values: col(function (h) { return h.avg_seconds; }), color: "--s7" }], label: "زمان پاسخ" })),
      card("میانگین کلمات هر صفحه", null, lineChart({ x: x, series: [{ name: "کلمه", values: col(function (h) { return h.avg_words; }) }], label: "کلمات" }))));
    if (gscOk && (gsc.daily || []).length) {
      var dd = gsc.daily;
      out.push(el("div", { class: "grid g2 mt2" },
        card("کلیک روزانه — ۹۰ روز", "سرچ کنسول", lineChart({ x: dd.map(function (d) { return jd(d.date); }), series: [{ name: "کلیک", values: dd.map(function (d) { return d.clicks; }) }], area: true })),
        card("رتبه‌ی میانگین روزانه — ۹۰ روز", "پایین‌تر = بهتر", lineChart({ x: dd.map(function (d) { return jd(d.date); }), series: [{ name: "رتبه", values: dd.map(function (d) { return d.position; }), color: "--s2" }], invert: true, minZero: false }))));
    }
    if (ga4Ok) {
      var byDate = {};
      (ga4.daily || []).forEach(function (r) { var k = r.date; byDate[k] = byDate[k] || { all: 0, org: 0 }; byDate[k].all += r.sessions; if (r.sessionDefaultChannelGroup === "Organic Search") byDate[k].org += r.sessions; });
      var ks = Object.keys(byDate).sort();
      out.push(el("div", { class: "mt2" }, card("جلسات سایت — ۹۰ روز", "GA4", lineChart({ x: ks.map(function (k) { return jd(k.slice(0, 4) + "-" + k.slice(4, 6) + "-" + k.slice(6)); }),
        series: [{ name: "همه", values: ks.map(function (k) { return byDate[k].all; }) }, { name: "ارگانیک", values: ks.map(function (k) { return byDate[k].org; }) }] }))));
    }
    // competitor small multiples
    var ch = comp.history || {};
    var ids = Object.keys(ch).filter(function (id) { return (ch[id].history || []).length; });
    if (ids.length) {
      out.push(el("div", { class: "mt2" }, card("رشد صفحات رقبا", "هر رقیب مقیاس خودش", el("div", { class: "grid g4" }, ids.map(function (id) {
        var c = compCfg.filter(function (x) { return x.id === id; })[0] || {}, h = ch[id].history;
        return el("div", { class: "card flat" }, el("div", { class: "small", text: c.name_fa || c.domain }),
          el("div", { class: "num", style: "font-weight:700" }, fn(h[h.length - 1].urls)), spark(h.map(function (x) { return x.urls; }), 120, 26));
      })))));
    }
    return out;
  }

  function viewRoadmap() {
    var R = D.roadmap || {};
    return [sec("نقشه‌ی راه", "کارها به ترتیب اثر؛ هر فاز پیش‌نیاز فاز بعد است. وضعیت‌ها همراه با پیشرفت کار به‌روز می‌شوند."),
      el("div", { class: "grid g2" }, (R.phases || []).map(function (p) {
        var done = p.tasks.filter(function (t) { return t.status === "done"; }).length;
        return el("section", { class: "card phase" },
          el("div", { class: "card-h" }, el("h3", { text: p.title }), el("span", { class: "sub", text: p.when }), el("span", { class: "act num ink2", text: fn(done) + "/" + fn(p.tasks.length) })),
          el("p", { class: "small ink2", style: "margin:0 0 8px", text: p.goal }),
          el("ul", { class: "tasks" }, p.tasks.map(function (t) { return el("li", null, stChip(t.status), el("span", { text: t.t }), el("span", { class: "who", text: t.owner })); })));
      }))];
  }

  var SOCIAL = [["telegram", "تلگرام", "TELEGRAM_API_ID"], ["instagram", "اینستاگرام", "INSTAGRAM_USERNAME"], ["linkedin", "لینکدین", "LINKEDIN_CLIENT_ID"], ["bale", "بله"], ["eitaa", "ایتا"], ["rubika", "روبیکا"], ["whatsapp", "واتساپ"]];
  var CAN = { telegram: ["post", "story", "message"], instagram: ["post", "story", "message"], linkedin: ["post"],
    bale: ["post", "story", "message"], eitaa: ["post", "story", "message"], rubika: ["post", "story", "message"], whatsapp: ["story", "message"] };
  var KIND = { post: "پست در کانال / صفحه", story: "استوری", message: "پیام به یک نفر / گفتگو" };
  var TARGET_HINT = { telegram: "@کانال یا @نام‌کاربری — خالی: کانال تنظیمات · me: پیام‌های ذخیره‌شده", instagram: "برای پیام: @نام‌کاربری",
    linkedin: "خالی: پروفایل شما · org: صفحه‌ی شرکت", bale: "@کانال یا نام گفتگو — me: پیام‌های ذخیره‌شده", eitaa: "@کانال یا نام گفتگو — me: پیام‌های ذخیره‌شده",
    rubika: "@کانال یا نام گفتگو — me: پیام‌های ذخیره‌شده", whatsapp: "شماره (۰۹…) — me: پیام به خودتان" };

  function watchJob(area, msgs, startPromise, onDone) {
    var timer = null, lastPrompt = null;
    function draw(j) {
      msgs.textContent = "";
      (j.messages || []).forEach(function (t) {
        var m = /^لینک: (https?:\S+)/.exec(t);
        msgs.appendChild(m ? el("div", null, "لینک: ", el("a", { href: m[1], target: "_blank", rel: "noopener", class: "ltr", text: m[1] })) : el("div", { text: t }));
      });
      if (j.link_code) msgs.appendChild(el("div", { class: "code-big", text: j.link_code }));
      if (j.qr) msgs.appendChild(el("div", { style: "text-align:center;margin:10px 0" },
        el("img", { src: "data:image/png;base64," + j.qr, alt: "QR واتساپ", style: "width:260px;max-width:100%;background:#fff;padding:12px;border-radius:10px;border:1px solid var(--border-2)" }),
        el("div", { class: "small muted", text: "QR هر چند ثانیه تازه می‌شود؛ همین را با گوشی اسکن کنید." })));
      if (j.phase === "waiting" && j.prompt !== lastPrompt) {
        lastPrompt = j.prompt; area.textContent = "";
        var inp = el("input", { type: j.secret ? "password" : "text", inputmode: j.secret ? null : (/حرف/.test(j.prompt || "") ? "text" : "numeric"), autocomplete: "one-time-code",
          style: "width:100%;padding:10px;border:1px solid var(--border-2);border-radius:8px;font-size:20px;letter-spacing:3px;direction:ltr;text-align:center;background:var(--surface)" });
        var send = el("button", { class: "btn primary", type: "submit", text: "ارسال" });
        var f = el("form", { class: "stack" }, el("label", { class: "small", text: j.prompt }), inp, send);
        f.onsubmit = function (e) { e.preventDefault(); send.disabled = true; API.post("/api/social/answer", { answer: inp.value }).then(function () { area.textContent = "در حال ادامه…"; }, function (er) { send.disabled = false; alert(er.message); }); };
        area.appendChild(f); inp.focus();
      } else if (j.phase === "running" && lastPrompt === null) {
        area.textContent = "در حال انجام… (" + fd(j.elapsed) + " ثانیه)";
      } else if (j.phase === "done" || j.phase === "error") {
        clearInterval(timer); area.textContent = "";
        var doneTxt = j.action === "check" ? (j.ok ? "✓ این حساب وارد است." : "این حساب وارد نیست — «ورود» را بزنید.")
          : j.action === "logout" ? (j.ok ? "✓ خارج شدید." : "✗ خروج انجام نشد.")
          : j.action === "login" ? (j.ok ? "✓ وارد شدید. حالا روی کارت همین حساب «تست کامل» را بزنید تا همه‌ی توانایی‌ها واقعاً امتحان شود." : "✗ ورود انجام نشد.")
          : j.action === "validate" ? (j.ok ? "✓ همه‌ی تست‌ها موفق بود." : "بعضی تست‌ها موفق نبود — جدول زیر را ببینید.") : (j.ok ? "✓ انجام شد." : "✗ انجام نشد.");
        area.appendChild(el("div", { class: "note " + (j.ok || j.action === "check" ? "" : "warn"), text: doneTxt }));
        area.appendChild(el("div", { class: "mt" }, el("button", { class: "btn primary", type: "button", text: "بستن و تازه‌سازی", onclick: reloadKeepTab })));
        if (onDone) onDone(j);
      }
    }
    function follow(j) {
      draw(j);
      timer = setInterval(function () { API.get("/api/social/job").then(function (r) { if (r.job) draw(r.job); }); }, 1500);
    }
    startPromise.then(follow, function (e) {
      // a job is already running (e.g. its window was closed while it waited for the code): reopen it here
      API.get("/api/social/job").then(function (r) {
        var j = r.job;
        if (!j || (j.phase !== "running" && j.phase !== "waiting")) { area.textContent = e.message; return; }
        var banner = el("div", { class: "stack small" },
          el("div", { class: "note warn", text: "یک ورود قبلی هنوز باز است و همین‌جا ادامه پیدا می‌کند. اگر کدش را ندارید، «لغو و شروع دوباره» را بزنید." }),
          el("div", { class: "row" }, el("button", { class: "btn small", type: "button", text: "لغو و شروع دوباره", onclick: function () {
            API.post("/api/social/cancel", {}).then(function () { clearInterval(timer); banner.textContent = ""; area.textContent = "لغو شد؛ این پنجره را ببندید و دوباره «ورود» را بزنید."; }); } })));
        if (msgs.parentNode) msgs.parentNode.insertBefore(banner, msgs);
        follow(j);
      }, function () { area.textContent = e.message; });
    });
    return function () { clearInterval(timer); };
  }

  function actModal(net, netFa, preset, acctId) {
    preset = preset || {};
    var kinds = CAN[net] || [];
    var kindSel = el("select", { style: "min-height:38px;border:1px solid var(--border-2);border-radius:8px;padding:4px 8px;background:var(--surface)" },
      kinds.map(function (k) { return el("option", { value: k, text: KIND[k], selected: preset.kind === k ? "" : null }); }));
    var target = el("input", { type: "text", placeholder: TARGET_HINT[net] || "", value: preset.target || "", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface)" });
    var text = el("textarea", { rows: "5", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface);font:inherit" }, preset.text || "");
    var link = el("input", { type: "url", placeholder: "https://sepahanfelez.ir/… (اختیاری؛ استوری اینستاگرام: استیکر لینک)", value: preset.link || "", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;direction:ltr;background:var(--surface)" });
    var file = el("input", { type: "file", accept: "image/*,video/mp4,video/quicktime" });
    var mediaRef = preset.media || null;
    var mediaInfo = el("div", { class: "small muted", text: mediaRef ? "رسانه: " + mediaRef : "بدون رسانه" });
    if (mediaRef && mediaUrl(mediaRef)) mediaInfo.appendChild(el("img", { src: mediaUrl(mediaRef), alt: "", style: "display:block;max-width:120px;border-radius:8px;margin-top:6px" }));
    file.onchange = function () {
      if (!file.files[0]) return;
      var fdta = new FormData(); fdta.append("file", file.files[0]);
      mediaInfo.textContent = "در حال بارگذاری…";
      fetch("/api/upload", { method: "POST", body: fdta, credentials: "same-origin", headers: { "X-Requested-With": "sf" } })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || "خطا"); return d; }); })
        .then(function (d) { mediaRef = d.ref; mediaInfo.textContent = "✓ بارگذاری شد (" + fn(Math.round(d.size / 1024)) + " KB)"; }, function (e) { mediaInfo.textContent = e.message; });
    };
    var confirmBox = el("input", { type: "checkbox" });
    var go = el("button", { class: "btn primary", type: "submit", text: "انتشار" });
    var msgs = el("div", { class: "stack small", style: "margin:8px 0" }), area = el("div");
    function lbl(t, x) { return el("label", { class: "stack small", style: "display:block" }, el("span", { class: "ink2", text: t }), x); }
    var form = el("form", { class: "stack" }, lbl("نوع", kindSel), lbl("مقصد", target), lbl("متن / کپشن", text), lbl("لینک", link),
      lbl("عکس یا ویدئو", el("div", null, file, mediaInfo)),
      el("label", { class: "small", style: "display:flex;gap:6px;align-items:center" }, confirmBox, "می‌دانم این واقعاً در " + netFa + " منتشر می‌شود"),
      go, msgs, area);
    form.onsubmit = function (e) {
      e.preventDefault();
      if (!confirmBox.checked) { alert("تیک تأیید را بزنید."); return; }
      if (kindSel.value !== "message" && kindSel.value !== "post" && !mediaRef) { alert("استوری به عکس یا ویدئو نیاز دارد."); return; }
      go.disabled = true;
      watchJob(area, msgs, API.post("/api/social/" + net + "/act", { account: acctId || null, kind: kindSel.value, target: target.value, text: text.value, link: link.value,
        media: mediaRef, confirm: true, item_id: preset.item_id || null, content_type: preset.content_type || null, product: preset.product || null }));
    };
    openModal("ارسال در " + netFa, form);
  }

  function linkedinConnect(acctId) {
    API.get("/api/linkedin/start?account=" + encodeURIComponent(acctId || "")).then(function (r) {
      var box = el("div", { class: "stack small" },
        el("p", { text: "در صفحه‌ی لینکدین وارد شوید و Allow بزنید؛ خودکار به داشبورد برمی‌گردید." }),
        el("p", { class: "muted" }, "این نشانی باید در اپ لینکدین شما به‌عنوان Redirect URL ثبت باشد: ", el("code", { text: r.redirect_uri })),
        el("a", { href: r.auth_url, class: "btn primary", text: "ورود با لینکدین ↗" }));
      openModal("اتصال لینکدین", box);
    }, function (e) { alert(e.message); });
  }

  function socialModal(net, netFa, action, acctId) {
    if (net === "linkedin" && action === "login") { linkedinConnect(acctId); return; }
    var box = el("div"), msgs = el("div", { class: "stack small", style: "margin:8px 0" }), area = el("div");
    box.appendChild(el("p", { class: "small ink2", style: "margin-top:0", text: action === "login" ? "کد تأیید به شماره‌ی ثبت‌شده در تنظیمات فرستاده می‌شود. این پنجره را تا پایان باز نگه دارید." : "" }));
    box.appendChild(msgs); box.appendChild(area);
    var stop = null;
    openModal((action === "login" ? "ورود به " : action === "logout" ? "خروج از " : "بررسی ") + netFa, box, function () { if (stop) stop(); });
    stop = watchJob(area, msgs, API.post("/api/social/" + net + "/" + action + (acctId ? "?account=" + encodeURIComponent(acctId) : ""), {}));
  }

  function driveModal() {
    var box = el("div", { class: "stack small" }, el("div", { class: "muted", text: "در حال ساخت لینک ورود گوگل…" }));
    openModal("اتصال گوگل درایو (mohmmadweb@gmail.com)", box);
    API.post("/api/drive/start", {}).then(function (s) {
      box.textContent = "";
      if (s.phase !== "waiting") { box.appendChild(el("div", { class: "note warn", text: s.message || "خطا" })); return; }
      var paste = el("input", { type: "url", placeholder: "http://127.0.0.1:53682/?state=…&code=…", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;direction:ltr;background:var(--surface)" });
      var go = el("button", { class: "btn primary", type: "submit", text: "تکمیل اتصال" });
      var res = el("div");
      var f = el("form", { class: "stack" }, el("label", { text: "۳. آدرس صفحه‌ی آخر را این‌جا بچسبانید:" }), paste, go, res);
      f.onsubmit = function (e) { e.preventDefault(); go.disabled = true; res.textContent = "در حال اتصال…";
        API.post("/api/drive/finish", { url: paste.value }).then(function (r) { res.textContent = ""; res.appendChild(el("div", { class: "note", text: "✓ " + r.message + " همگام‌سازی عکس‌ها شروع شد." })); res.appendChild(el("button", { class: "btn mt", type: "button", text: "بستن و تازه‌سازی", onclick: reloadKeepTab })); },
          function (er) { go.disabled = false; res.textContent = er.message; }); };
      box.appendChild(el("ol", { class: "steps", style: "color:var(--ink)" },
        el("li", null, el("a", { href: s.auth_url, target: "_blank", rel: "noopener", class: "btn primary", text: "باز کردن صفحه‌ی ورود گوگل ↗" })),
        el("li", { text: "با mohmmadweb@gmail.com وارد شوید و Allow را بزنید. صفحه‌ی آخر می‌گوید «این سایت در دسترس نیست» — طبیعی است." })));
      box.appendChild(f);
    }, function (e) { box.textContent = e.message; });
  }

  function envSection(holder) {
    holder.textContent = "در حال خواندن تنظیمات…";
    API.get("/api/env").then(function (groups) {
      holder.textContent = "";
      holder.appendChild(el("p", { class: "small ink2", style: "margin-top:0", text: "هر چه این‌جا وارد کنید مستقیم در فایل .env روی سرور ذخیره می‌شود. مقدار رمزها و توکن‌ها هیچ‌وقت به مرورگر برنمی‌گردد؛ فقط «تنظیم شده» نشان داده می‌شود. خالی گذاشتن یعنی دست نخوردن." }));
      groups.forEach(function (g) {
        var inputs = {};
        var nSet = g.vars.filter(function (v) { return v.set; }).length;
        var form = el("form", { class: "mt" }, g.vars.map(function (v) {
          var inp = el("input", { type: v.secret ? "password" : "text", autocomplete: "off", disabled: v.read_only,
            placeholder: v.secret ? (v.set ? "تنظیم شده ✓ — برای تغییر مقدار تازه بنویسید" : "خالی") : (v.default || ""), value: v.secret ? "" : (v.value || "") });
          inputs[v.name] = { el: inp, v: v };
          return el("div", { class: "field" },
            el("div", null, el("div", { class: "nm", text: v.name }), el("div", { class: "small " + (v.set ? "yes" : "muted"), text: v.set ? "✓ تنظیم شده" : "خالی" })),
            el("div", null, inp, v.help ? el("div", { class: "small muted", style: "margin-top:3px", text: v.help }) : null,
              v.read_only ? el("div", { class: "small muted", text: "فقط‌خواندنی: تغییرش پشتیبان‌های رمزشده را غیرقابل‌بازکردن می‌کند." }) : null));
        }), el("div", { class: "mt" }, el("button", { class: "btn primary", type: "submit", text: "ذخیره در .env" }), el("span", { class: "small muted", style: "margin-inline-start:10px" })));
        form.onsubmit = function (e) {
          e.preventDefault();
          var changes = {}, out = form.querySelector("span.small.muted:last-child");
          Object.keys(inputs).forEach(function (k) { var x = inputs[k]; if (x.v.read_only) return; var val = x.el.value.trim();
            if (x.v.secret ? val !== "" : val !== (x.v.value || "")) changes[k] = val; });
          if (!Object.keys(changes).length) { out.textContent = "تغییری نبود."; return; }
          API.post("/api/env", { values: changes }).then(function (r) {
            out.textContent = "✓ ذخیره شد: " + r.changed.join("، ");
            if (r.changed.indexOf("SF_DASHBOARD_PASSWORD") >= 0) setTimeout(function () { location.reload(); }, 900);
          }, function (er) { out.textContent = er.message; });
        };
        holder.appendChild(el("details", { class: "card flat mt", open: g.group.indexOf("داشبورد") >= 0 ? null : null },
          el("summary", { style: "cursor:pointer;font-weight:700" }, g.group, el("span", { class: "small muted", text: "  ·  " + fn(nSet) + " از " + fn(g.vars.length) + " تنظیم شده" })), form));
      });
    }, function (e) { holder.textContent = e.message; });
  }

  function runsSection(holder) {
    API.get("/api/runs").then(function (R) {
      holder.textContent = "";
      var boxes = {};
      var row = el("div", { style: "display:flex;flex-wrap:wrap;gap:10px 18px" }, Object.keys(R.steps).map(function (k) {
        var cb = el("input", { type: "checkbox", value: k }); boxes[k] = cb;
        return el("label", { class: "small", style: "display:inline-flex;gap:6px;align-items:center;cursor:pointer" }, cb, R.steps[k]);
      }));
      var go = el("button", { class: "btn primary", type: "button", text: R.busy ? "یک اجرا در جریان است…" : "اجرا", disabled: R.busy });
      go.onclick = function () { var st = Object.keys(boxes).filter(function (k) { return boxes[k].checked; }); if (!st.length) return;
        go.disabled = true; API.post("/api/run", { steps: st }).then(function () { runsSection(holder); }, function (e) { alert(e.message); go.disabled = false; }); };
      holder.appendChild(row); holder.appendChild(el("div", { class: "mt" }, go));
      var list = Object.keys(R.runs).sort().reverse().slice(0, 8).map(function (k) { var r = R.runs[k];
        return el("details", { class: "small mt" }, el("summary", null, el("span", { class: "st " + (r.state === "done" ? "ok" : r.state === "running" ? "waiting" : "blocked"), text: r.state === "done" ? "تمام" : r.state === "running" ? "در جریان" : "خطا" }),
          " " + r.steps.map(function (x) { return R.steps[x] || x; }).join("، ") + " — شروع " + jdt(r.started, true) + (r.finished ? " · پایان " + jdt(r.finished, true) : "")),
          r.log ? el("pre", { style: "white-space:pre-wrap;direction:ltr;text-align:left;font-size:11.5px;max-height:240px;overflow:auto;background:var(--surface-2);padding:8px;border-radius:8px", text: r.log }) : null); });
      if (list.length) holder.appendChild(el("div", { class: "mt" }, list));
      if (R.busy) setTimeout(function () { runsSection(holder); }, 5000);
    }, function (e) { holder.textContent = e.message; });
  }

  var SAFETY = null;
  function alertsBox(net) {
    var holder = el("div", { class: "small" });
    function fill() {
      var a = SAFETY && SAFETY.alerts[net];
      if (!a) return;
      holder.appendChild(el("div", { class: "note warn", style: "margin-top:8px" }, "⏸ متوقف تا " + jdt(a.until) + " به‌خاطر هشدار «" + a.kind + "». ",
        el("button", { class: "btn small", type: "button", text: "ادامه‌ی دستی", onclick: function () { if (confirm("هشدار پلتفرم را نادیده بگیریم؟ ریسک محدودیت حساب بالا می‌رود.")) API.post("/api/social/" + net + "/clear-alert", {}).then(reloadKeepTab); } })));
    }
    if (SAFETY) fill(); else API.get("/api/social/safety").then(function (r) { SAFETY = r; fill(); }, function () {});
    return holder;
  }


  var VST = { ok: ["ok", "✓"], fail: ["blocked", "✗"], skip: ["pending", "—"] };
  function validationTable(v) {
    return table([
      { key: "name", label: "توانایی", render: function (r) { return el("b", { text: r.name + (r.public ? " (عمومی)" : "") }); } },
      { key: "status", label: "نتیجه", render: function (r) { var c = VST[r.status] || ["pending", r.status]; return el("span", { class: "st " + c[0], text: c[1] + " " + ({ ok: "کار می‌کند", fail: "کار نکرد", skip: "تست نشد" }[r.status] || "") }); } },
      { key: "detail", label: "جزئیات", render: function (r) { return el("span", { class: "small ink2", text: r.detail }); } }
    ], v.steps || [], { limit: 20 });
  }
  function validateModal(net, netFa, a) {
    var who = a.label + " " + (a.phone || (a.username ? "@" + a.username : ""));
    var pub = el("input", { type: "checkbox" });
    var go = el("button", { class: "btn primary", type: "button", text: "شروع تست" });
    var msgs = el("div", { class: "stack small", style: "margin:8px 0" }), area = el("div"), res = el("div");
    var canPublic = net === "instagram" || net === "linkedin";
    var box = el("div", { class: "stack small" },
      el("p", { style: "margin-top:0", text: "هر کاری که این حساب باید بکند واقعاً انجام می‌شود، ولی خصوصی: پیام و عکس به «پیام‌های ذخیره‌شده»، استوری فقط برای خودتان/دوستان نزدیک. بعد از تست، روی گوشی همان حساب نتیجه را ببینید." }),
      canPublic ? el("label", { style: "display:flex;gap:6px;align-items:center" }, pub, net === "instagram" ? "تست پست عمومی هم انجام شود (پست منتشر و بلافاصله آرشیو می‌شود)" : "تست پست عمومی هم انجام شود (پست منتشر و بلافاصله حذف می‌شود)") : null,
      go, msgs, area, res);
    var m = openModal("تست کامل — " + netFa + " · " + who, box);
    go.onclick = function () {
      go.disabled = true;
      watchJob(area, msgs, API.post("/api/social/" + net + "/validate?account=" + encodeURIComponent(a.id) + (pub.checked ? "&public=1" : ""), {}), function (j) {
        if (j.result) { res.textContent = ""; res.appendChild(validationTable(j.result)); }
      });
    };
  }
  // ------------------------------------------------------------------ site: panel, Google, URLs, articles
  var SITE = null;
  function siteData() { return SITE ? Promise.resolve(SITE) : API.get("/api/site").then(function (s) { SITE = s; return s; }); }
  function siteJob(title, action, params, onDone) {
    var box = el("div"), msgs = el("div", { class: "stack small", style: "margin:8px 0" }), area = el("div");
    box.appendChild(msgs); box.appendChild(area);
    var stop = null;
    openModal(title, box, function () { if (stop) stop(); });
    stop = watchJob(area, msgs, API.post("/api/site/" + action, params || {}), onDone);
  }
  var DRAFT_ST = { draft: ["ready", "آماده‌ی تأیید"], needs_fix: ["blocked", "نیاز به اصلاح"], approved: ["ok", "تأییدشده"],
    published: ["done", "منتشر شد"], rejected: ["pending", "رد شد"], expired: ["pending", "گذشت — منتشر نشد"] };

  function sitePanelSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var st = s.panel || {};
      var mob = el("input", { type: "tel", value: s.mobile || "", placeholder: "0913…", style: "width:160px;padding:6px 8px;border:1px solid var(--border-2);border-radius:8px;direction:ltr;background:var(--surface)" });
      holder.appendChild(card("پنل مدیریت سایت (sepahanfelez.ir)", "انتشار مقاله و اصلاح نشانی‌ها فقط از راه فرم‌های خود پنل",
        el("div", { class: "stack small" },
          el("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
            st.logged_in ? stChip("ok") : el("span", { class: "st pending", text: "وارد نشده" }),
            el("span", { class: "muted", text: st.checked ? "بررسی: " + jdt(st.checked) : "هنوز وارد نشده" })),
          el("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
            el("span", { class: "ink2", text: "موبایل مدیر سایت:" }), mob,
            st.logged_in ? null : el("button", { class: "btn primary small", type: "button", text: "ورود", onclick: function () {
              if (!mob.value.trim()) { alert("شماره‌ی موبایل مدیر را وارد کنید."); return; }
              siteJob("ورود به پنل سایت", "login", { mobile: mob.value.trim() }); } }),
            el("button", { class: "btn small", type: "button", text: "بررسی", onclick: function () { siteJob("بررسی پنل سایت", "check"); } }),
            st.logged_in ? el("button", { class: "btn small", type: "button", text: "خروج", onclick: function () { if (confirm("نشست پنل سایت پاک شود؟")) siteJob("خروج از پنل سایت", "logout"); } }) : null),
          el("p", { class: "muted", style: "margin:0", text: "کد پیامکی به همین شماره می‌آید (همان ورود همیشگی شما به پنل). سایت هر ۱۰ دقیقه فقط ۳ کد می‌فرستد. بعد از یک بار ورود، نشست با بازدید خودکار هر چند ساعت زنده می‌ماند." }))));
    }, function (e) { holder.textContent = e.message; });
  }

  function googleSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var g = s.google || {};
      function line(name, x) {
        return el("div", null, el("b", { text: name + ": " }), x.status === "ok" ? stChip("ok") : el("span", { class: "st blocked", text: "وصل نیست" }),
          x.reason ? el("span", { class: "small muted ltr", text: " " + x.reason }) : null);
      }
      var pushed = g.secrets_pushed;
      var btn = el("button", { class: "btn primary small", type: "button", text: "ارسال کلیدها به GitHub و اجرای جمع‌آوری", onclick: function () {
        if (!confirm("سه مقدار (کلید حساب سرویس گوگل، کلید API و کلید رمزگذاری) رمزشده در Secrets مخزن GitHub ذخیره و جمع‌آوری یک بار اجرا شود؟")) return;
        btn.disabled = true;
        API.post("/api/google/push-secrets", {}).then(function (r) { alert("✓ ذخیره شد و جمع‌آوری شروع شد. حدود ۵ دقیقه بعد «بررسی دوباره»ی داده‌ی گوگل را از «ماشین‌ها» بزنید."); SITE = null; googleSection(holder); },
          function (e) { btn.disabled = false; alert(e.message); }); } });
      holder.appendChild(card("سرچ کنسول و آنالیتیکس گوگل", "گوگل به IP این سرور جواب نمی‌دهد؛ داده را GitHub Actions هر روز ۰۶:۳۰ رمزشده می‌آورد",
        el("div", { class: "stack small" },
          line("Search Console", g.gsc || {}), line("Analytics (GA4)", g.ga4 || {}),
          el("ol", { class: "steps" },
            el("li", null, "در Search Console (پراپرتی sepahanfelez.ir) → Settings → Users and permissions → Add user: ",
              el("code", { class: "ltr", text: g.service_account || "—" }), " با دسترسی Full."),
            el("li", null, "در Google Analytics → Admin → Property access management → + : همین ایمیل با نقش Viewer (پراپرتی‌ای که تگ ",
              el("code", { class: "ltr", text: g.measurement_id || "G-…" }), " دارد؛ شناسه‌ی پراپرتی خودکار پیدا می‌شود)."),
            el("li", null, "این دکمه را بزنید: ", btn,
              pushed ? el("span", { class: "muted", text: " · آخرین ارسال " + jdt(pushed.at) }) : null)))));
    }, function (e) { holder.textContent = e.message; });
  }

  var URL_KIND = { blog_category: "دسته‌ی مجله", product_category: "دسته‌ی کالا", article: "مقاله", body_links: "لینک داخل متن",
    redirect_add: "ریدایرکت تازه", redirect_fix: "اصلاح ریدایرکت", missing: "پیدا نشد" };
  function urlSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var u = s.urlfix || {}, pl = u.plan, res = u.result;
      var live = pl && pl.middleware_live;
      var body = el("div", { class: "stack small" });
      body.appendChild(el("p", { style: "margin:0", text: "۴۱ مقاله‌ی قدیمی نشانی‌های نامرتب دارند: انگلیسی و فارسی قاطی، «؟» در نشانی، حروف بزرگ، خط‌تیره‌ی دوتایی، دسته‌ی اشتباه. نقشه‌ی اصلاح، هر نشانی قدیمی را با ۳۰۱ به نشانی تازه می‌برد تا اعتبار گوگل و لینک‌های بیرونی از دست نرود." }));
      body.appendChild(el("div", { class: "note " + (live ? "" : "warn") },
        live ? "✓ میان‌افزار ۳۰۱ روی سایت زنده فعال است." :
          "قدم ۱ (یک بار، کار شما): ریدایرکت‌های فعلی پنل روی sepahanfelez.ir اصلاً کار نمی‌کنند (۳۰۲ هستند و نشانی فارسی را نمی‌گیرند). فایل sepahanfelez-redirects.zip (۳ فایل، از ~/projects/sepahanfelez-seo/media/golive) را در cPanel → File Manager → پوشه‌ی /home/ahanamnc آپلود و Extract کنید (Overwrite). بعد «بررسی نقشه» را بزنید."));
      body.appendChild(el("div", { class: "row" },
        el("button", { class: "btn small", type: "button", text: "بررسی نقشه (فقط خواندن)", onclick: function () { siteJob("بررسی نقشه‌ی نشانی‌ها", "urlfix-plan", {}, function () { SITE = null; }); } }),
        el("button", { class: "btn primary small", type: "button", text: "اعمال روی سایت", disabled: !live || null, onclick: function () {
          if (!confirm("نامک‌ها در پنل عوض و ریدایرکت‌های ۳۰۱ ثبت شود؟ از هر فرم قبل از ذخیره پشتیبان گرفته می‌شود.")) return;
          siteJob("اعمال اصلاح نشانی‌ها", "urlfix-apply", {}, function () { SITE = null; }); } })));
      if (pl) {
        var c = pl.counts || {};
        body.appendChild(el("div", { class: "muted", text: "نقشه‌ی " + jdt(pl.at) + ": " + fn(c.article || 0) + " مقاله، " + fn((c.blog_category || 0) + (c.product_category || 0)) + " دسته، " +
          fn((c.redirect_add || 0) + (c.redirect_fix || 0)) + " ریدایرکت، " + fn(c.body_links || 0) + " مقاله با لینک قدیمی در متن" + (c.missing ? "، " + fn(c.missing) + " مورد پیدا نشد" : "") }));
        body.appendChild(table([
          { key: "kind", label: "نوع", render: function (r) { return el("span", { class: "tag", text: URL_KIND[r.kind] || r.kind }); } },
          { key: "from", label: "از", render: function (r) { return el("span", { class: "small ltr", text: r.from || r.title || r.what || "" }); } },
          { key: "to", label: "به", render: function (r) { return el("span", { class: "small ltr", text: r.to || (r.links ? r.links.length + " لینک" : "") }); } },
          { key: "why", label: "چرا", nosort: true, render: function (r) { return el("span", { class: "small ink2", text: r.why || "" }); } }
        ], pl.steps || [], { limit: 200 }));
        if ((pl.keep_owner_redirects || []).length) body.appendChild(el("div", { class: "note" }, el("b", { text: "تصمیم‌های قبلی تیم شما در پنل که حالا اجرا می‌شوند: " }),
          el("ul", null, pl.keep_owner_redirects.map(function (k) { return el("li", null, el("span", { class: "ltr", text: k.from + " → " + k.to }), " — ", k.why); }))));
        if ((pl.merge_suggestions || []).length) body.appendChild(el("details", null, el("summary", { text: "پیشنهاد ادغام مقاله‌های هم‌موضوع (اجرا نمی‌شود؛ تصمیم با شما)" }),
          el("ul", null, pl.merge_suggestions.map(function (m) { return el("li", null, m.pages.join(" + "), " — ", m.why); }))));
      }
      if (res) {
        var bad = (res.verify || []).filter(function (v) { return !v.ok; });
        body.appendChild(el("div", { class: "note " + (bad.length ? "warn" : "") , text: "اعمال‌شده " + jdt(res.at) + ": " + fn(res.applied) + " تغییر · بررسی روی سایت: " + fn((res.verify || []).length - bad.length) + " از " + fn((res.verify || []).length) + " نشانی قدیمی درست ۳۰۱ می‌دهند." }));
      }
      holder.appendChild(card("اصلاح نشانی‌های مقاله‌ها و دسته‌ها (URL)", "اسلاگ فارسی تمیز + ریدایرکت ۳۰۱ از هر نشانی قدیمی", body));
    }, function (e) { holder.textContent = e.message; });
  }

  function draftModal(id) {
    var box = el("div", { class: "muted", text: "در حال خواندن…" });
    var isNews = id.indexOf("-news-") > 0;
    var m = openModal(isNews ? "پیش‌نمایش خبر" : "پیش‌نمایش مقاله", box);
    API.get("/api/site/drafts/" + encodeURIComponent(id)).then(function (d) {
      box.textContent = ""; box.className = "stack small";
      var f = d.fields || {};
      if (isNews && d.source) box.appendChild(el("div", { class: "muted" }, "منبع: ", link(d.source.url, d.source.source_name + " — " + (d.source.title || ""))));
      if (d.note) box.appendChild(el("div", { class: "note warn", text: d.note }));
      box.appendChild(el("div", null, el("b", { text: f.title || "" }), " ", el("span", { class: "tag", text: d.product || "" }), " ", el("span", { class: "tag", text: d.blog_category || "" })));
      box.appendChild(el("div", { class: "ltr small", text: "/blog/…/" + (f.slug || "") }));
      box.appendChild(el("div", null, el("b", { text: "عنوان سئو: " }), f.meta_title || ""));
      box.appendChild(el("div", null, el("b", { text: "توضیح متا: " }), f.meta_description || ""));
      box.appendChild(el("div", null, el("b", { text: "خلاصه: " }), f.description || ""));
      box.appendChild(el("div", { style: "display:flex;gap:4px;flex-wrap:wrap" }, (d.gate || []).map(function (g) {
        return el("span", { class: "st " + (g.ok ? "ok" : "blocked"), title: g.detail, text: (g.ok ? "✓ " : "✗ ") + g.name + (g.ok ? "" : " — " + g.detail) }); })));
      var fr = el("iframe", { sandbox: "", title: "متن مقاله", style: "width:100%;height:55vh;border:1px solid var(--border-2);border-radius:8px;background:#fff" });
      fr.srcdoc = '<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><body style="font-family:Tahoma,sans-serif;line-height:1.9;padding:12px 18px;color:#222">' + (f.body || "") + "</body></html>";
      box.appendChild(fr);
      var row = el("div", { class: "row" });
      if (d.status !== "published") {
        if (d.status === "draft") row.appendChild(el("button", { class: "btn primary small", type: "button", text: "تأیید (انتشار در زمان برنامه)", onclick: function () {
          API.post("/api/site/drafts/" + id + "/approve", {}).then(function () { m.close(); SITE = null; reloadKeepTab(); }, function (e) { alert(e.message); }); } }));
        if (d.status === "draft" || d.status === "approved") row.appendChild(el("button", { class: "btn small", type: "button", text: "انتشار همین حالا", onclick: function () {
          if (!confirm("همین حالا روی sepahanfelez.ir منتشر شود؟")) return;
          var go = function () { m.close(); siteJob("انتشار مقاله", "publish", { item_id: id }, function () { SITE = null; }); };
          if (d.status === "draft") API.post("/api/site/drafts/" + id + "/approve", {}).then(go, function (e) { alert(e.message); }); else go(); } }));
        if (!isNews) row.appendChild(el("button", { class: "btn small", type: "button", text: "دوباره بنویس", onclick: function () {
          m.close(); siteJob("نوشتن دوباره", "write", { item_id: id }, function () { SITE = null; }); } }));
        if (d.status !== "rejected") row.appendChild(el("button", { class: "btn small danger", type: "button", text: "رد", onclick: function () {
          var why = prompt("چرا رد می‌شود؟ (برای ثبت در روند تولید)") || "";
          API.post("/api/site/drafts/" + id + "/reject", { why: why }).then(function () { m.close(); SITE = null; reloadKeepTab(); }, function (e) { alert(e.message); }); } }));
      } else row.appendChild(el("a", { class: "btn small", href: d.url, target: "_blank", rel: "noopener", text: "دیدن روی سایت ↗" }));
      row.appendChild(traceButton(id, f.title));
      box.appendChild(row);
    }, function (e) { box.textContent = e.message; });
  }

  function articlesSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var nx = s.next_item;
      var head = el("div", { class: "stack small" },
        el("div", null, "حالت انتشار: ", el("b", { text: s.autopublish ? "خودکار — پیش‌نویسِ قبول‌شده در کنترل کیفیت، سر ساعت برنامه منتشر می‌شود" : "با تأیید شما — هیچ مقاله‌ای بدون «تأیید» منتشر نمی‌شود" }),
          el("span", { class: "muted", text: " (تنظیم SITE_AUTOPUBLISH در «تنظیمات»)" })),
        el("div", null, "پنل سایت: ", (s.panel || {}).logged_in ? stChip("ok") : el("span", { class: "st waiting", text: "وارد نشده — از «اتصالات و تنظیمات»" })),
        nx ? el("div", { class: "row" }, el("span", { text: "مقاله‌ی بعدی برنامه: " + fd(nx.jalali || nx.date) + " — " + (nx.title || nx.product) }),
          el("button", { class: "btn primary small", type: "button", text: "نوشتن همین حالا", onclick: function () { siteJob("نوشتن مقاله", "write", { item_id: nx.id }, function () { SITE = null; }); } })) : null);
      var list = table([
        { key: "date", label: "تاریخ", render: function (r) { return fd(r.jalali || r.date) + " " + fd(r.time || ""); } },
        { key: "title", label: "عنوان", render: function (r) { return el("a", { href: "#", onclick: function (e) { e.preventDefault(); draftModal(r.id); }, text: r.title || "—" }); } },
        { key: "product", label: "محصول" },
        { key: "status", label: "وضعیت", render: function (r) { var c = DRAFT_ST[r.status] || ["pending", r.status]; return el("span", { class: "st " + c[0], title: (r.gate_fail || []).join("، ") || r.last_error || "", text: c[1] }); } },
        { key: "act", label: "", nosort: true, render: function (r) { return el("span", null, el("button", { class: "btn small", type: "button", text: r.status === "published" ? "مشاهده" : "پیش‌نمایش و تأیید", onclick: function () { draftModal(r.id); } }), " ", traceButton(r.id, r.title)); } }
      ], s.drafts || [], { sortKey: "date", sortDir: "desc", limit: 30 });
      holder.appendChild(card("مقاله‌های سایت", fn((s.drafts || []).length) + " پیش‌نویس/منتشرشده · نوشتن: Claude روی همین سرور · انتشار: از راه پنل خود سایت",
        el("div", null, head, el("div", { class: "mt" }, (s.drafts || []).length ? list : el("div", { class: "muted small", text: "هنوز پیش‌نویسی نیست — هر روز صبح مقاله‌ی روز کاری بعد نوشته می‌شود." })))));
    }, function (e) { holder.textContent = e.message; });
  }

  var NEWS_ST = { draft: ["ready", "آماده‌ی انتشار"], approved: ["ok", "تأییدشده"], published: ["done", "منتشر شد"], dropped: ["pending", "رد کنترل کیفیت"],
    rejected: ["pending", "رد شد"], sample: ["pending", "نمونه‌ی آزمایشی"], expired: ["pending", "گذشت — منتشر نشد"], needs_fix: ["blocked", "نیاز به اصلاح"] };
  function newsSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var cfg = s.news_cfg || {}, src = (s.news_sources || {}).sources || {};
      var okSrc = Object.keys(src).filter(function (k) { return src[k].ok; }).length;
      var head = el("div", { class: "stack small" },
        el("div", null, "روزی " + fn(cfg.per_day || 1) + " خبر، ساعت " + fd(cfg.time || "10:00") + " (جز جمعه) در دسته‌ی «" + (cfg.category || "") + "» مجله؛ " +
          (s.autopublish ? "انتشار خودکار" : "با تأیید شما") + " · خلاصه‌اش ۲۰ دقیقه بعد در کانال‌های تلگرام، بله، ایتا، روبیکا و لینکدین."),
        el("div", { class: "muted" }, "منابع (هر ساعت خوانده می‌شوند): " + (cfg.sources || []).join("، ") + " — " + fn(okSrc) + " از " + fn(Object.keys(src).length) + " در دسترس" +
          ((s.news_sources || {}).checked ? " · " + jdt(s.news_sources.checked, true) : "")),
        el("div", { class: "muted" }, "قالب ثابت: لید ← «در یک نگاه» ← «جزئیات» ← «برداشت سپاهان فلز برای خریداران» ← امضای تحریریه و لینک منبع. کنترل کیفیت: بدون کپی (هیچ ۹ کلمه‌ی پشت‌سرهم از منبع)، بدون عدد ساختگی، فقط خبرهای مرتبط با آهن، فولاد، مفتول و توری."),
        el("div", { class: "row" }, el("button", { class: "btn small", type: "button", text: "پیدا کردن و نوشتن خبر همین حالا", onclick: function () {
          siteJob("خبر تازه", "news-write", {}, function () { SITE = null; }); } })));
      var rows = (s.news || []).slice().reverse();
      var list = table([
        { key: "date", label: "تاریخ", render: function (r) { return fd(r.date) + " " + fd(r.time || ""); } },
        { key: "title", label: "تیتر ما", render: function (r) { return el("a", { href: "#", onclick: function (e) { e.preventDefault(); draftModal(r.id); }, text: r.title || "—" }); } },
        { key: "source", label: "منبع", render: function (r) { return r.source_url ? link(r.source_url, r.source) : (r.source || ""); } },
        { key: "status", label: "وضعیت", render: function (r) { var c = NEWS_ST[r.status] || ["pending", r.status]; return el("span", { class: "st " + c[0], title: (r.gate_fail || []).join("، ") || r.last_error || r.note || "", text: c[1] }); } },
        { key: "act", label: "", nosort: true, render: function (r) { return el("span", null, el("button", { class: "btn small", type: "button", text: r.status === "published" ? "مشاهده" : "پیش‌نمایش", onclick: function () { draftModal(r.id); } }), " ", traceButton(r.id, r.title)); } }
      ], rows, { sortKey: "date", sortDir: "desc", limit: 30 });
      holder.appendChild(card("خبرهای بازار آهن روی سایت", fn(rows.length) + " خبر در آرشیو · بازنویسی با امضای سپاهان فلز، نه کپی",
        el("div", null, head, el("div", { class: "mt" }, rows.length ? list : el("div", { class: "muted small", text: "هنوز خبری نوشته نشده." })))));
    }, function (e) { holder.textContent = e.message; });
  }

  var SEO_ST = { draft: ["ready", "آماده‌ی تأیید"], needs_fix: ["blocked", "رد کنترل کیفیت"], approved: ["waiting", "در حال اعمال"],
    applied: ["done", "اعمال شد"], rejected: ["pending", "رد شد"] };
  function seoSection(holder) {
    siteData().then(function (s) {
      holder.textContent = "";
      var g = (s.google || {}).gsc || {};
      var rows = s.seo || [];
      var body = rows.length ? table([
        { key: "path", label: "صفحه", render: function (r) { return el("div", null, link(r.url, r.path), el("div", { class: "small muted", text: "رتبه " + fn(r.gsc.position, 1) + " · " + fn(r.gsc.impressions) + " نمایش · CTR " + fn(r.gsc.ctr, 2) + "٪" })); } },
        { key: "new", label: "پیشنهاد", nosort: true, render: function (r) { return el("div", { class: "small" },
          el("div", null, el("span", { class: "muted", text: "قبلی: " }), r.old.meta_title || "—"),
          el("div", null, el("b", { text: "تازه: " }), r.new.meta_title), el("div", { class: "ink2", text: r.new.meta_description }),
          r.why ? el("div", { class: "muted", text: "چرا: " + r.why }) : null); } },
        { key: "status", label: "وضعیت", render: function (r) { var c = SEO_ST[r.status] || ["pending", r.status]; return el("span", { class: "st " + c[0], text: c[1] }); } },
        { key: "act", label: "", nosort: true, render: function (r) { return r.status === "draft" ? el("span", null,
          el("button", { class: "btn primary small", type: "button", text: "تأیید و اعمال", onclick: function () {
            API.post("/api/site/seo/" + r.id + "/approve", {}).then(function (j) { SITE = null; var box = el("div"), msgs = el("div", { class: "stack small" }), area = el("div");
              box.appendChild(msgs); box.appendChild(area); openModal("اعمال در پنل سایت", box); watchJob(area, msgs, Promise.resolve(j)); }, function (e) { alert(e.message); }); } }), " ",
          el("button", { class: "btn small", type: "button", text: "رد", onclick: function () { API.post("/api/site/seo/" + r.id + "/reject", {}).then(function () { SITE = null; seoSection(holder); }); } })) : traceButton("seo-" + r.id, r.path); } }
      ], rows, { limit: 30 }) : el("div", { class: "small muted", text: g.status === "ok" ? "امروز صفحه‌ای با نمایش زیاد و کلیک کم پیدا نشد." : "بعد از وصل شدن سرچ کنسول، هر روز صبح تا ۲ صفحه‌ای که در صفحه‌ی اول گوگل‌اند ولی کم کلیک می‌خورند این‌جا با عنوان و توضیح تازه پیشنهاد می‌شوند." });
      holder.appendChild(card("کار روزانه‌ی سئو از سرچ کنسول", "پیشنهاد ← تأیید شما ← اعمال در پنل ← سنجش نرخ کلیک ۲۸ روز بعد در «سیر تغییرات»", body));
    }, function (e) { holder.textContent = e.message; });
  }

  var NET_FA_Q = { instagram: "اینستاگرام", telegram: "تلگرام", bale: "بله", eitaa: "ایتا", rubika: "روبیکا", whatsapp: "واتساپ", linkedin: "لینکدین" };
  var Q_ST = { draft: ["ready", "آماده‌ی تأیید"], needs_fix: ["blocked", "نیاز به اصلاح"], approved: ["ok", "تأییدشده"], done: ["done", "منتشر شد"],
    partial: ["waiting", "بخشی منتشر شد"], rejected: ["pending", "رد شد"], expired: ["pending", "گذشت — منتشر نشد"],
    waiting: ["waiting", "منتظر ورود حساب"], operator: ["waiting", "منتظر یک لمس شما"] };
  var R_ST = { published: ["ok", "✓"], "sent-to-operator": ["waiting", "↪ ذخیره‌شده (یک لمس)"], skipped: ["pending", "منتظر ورود"],
    waiting: ["pending", "منتظر ورود"], failed: ["blocked", "✗"], expired: ["pending", "گذشت"] };
  function netChips(r) {
    return el("span", { style: "display:inline-flex;gap:4px;flex-wrap:wrap" }, (r.nets || []).map(function (n) {
      var res = (r.results || {})[n], c = res ? (R_ST[res.status] || ["pending", res.status]) : null;
      return el("span", { class: "st " + (c ? c[0] : "pending"), title: res ? (res.detail || "") : "", text: NET_FA_Q[n] + (c ? " " + c[1] : "") });
    }));
  }
  function queueModal(r, holder) {
    var box = el("div", { class: "stack small" });
    var m = openModal((r.kind === "story" ? "استوری" : "پست") + " · " + fd(r.jalali || r.date) + " " + fd(r.after || r.time), box);
    if (r.has_media) box.appendChild(el("img", { src: "/api/social/queue/" + encodeURIComponent(r.id) + "/card?t=" + Date.now(), alt: "تصویر", style: "max-width:" + (r.kind === "story" ? "260px" : "340px") + ";border-radius:10px;border:1px solid var(--border-2)" }));
    box.appendChild(el("div", null, el("b", { text: r.type || "" }), r.product ? " · " + r.product : "", r.source ? el("span", { class: "muted", text: " · منبع: " + r.source }) : null));
    box.appendChild(netChips(r));
    var ta = el("textarea", { rows: "8", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface);font:inherit" });
    ta.value = r.text || "";
    box.appendChild(ta);
    if ((r.gate_fail || []).length) box.appendChild(el("div", { class: "note warn", text: "کنترل کیفیت: " + r.gate_fail.join("، ") }));
    function act(a, body) { return API.post("/api/social/queue/" + encodeURIComponent(r.id) + "/" + a, body || {}); }
    var row = el("div", { class: "row" });
    if (["done", "rejected"].indexOf(r.status) < 0) {
      row.appendChild(el("button", { class: "btn small", type: "button", text: "ذخیره‌ی متن", onclick: function () { act("edit", { text: ta.value }).then(function () { m.close(); queueSection(holder); }, function (e) { alert(e.message); }); } }));
      if (r.status === "draft") row.appendChild(el("button", { class: "btn primary small", type: "button", text: "تأیید", onclick: function () { act("approve").then(function () { m.close(); queueSection(holder); }, function (e) { alert(e.message); }); } }));
      row.appendChild(el("button", { class: "btn small", type: "button", text: "انتشار همین حالا", onclick: function () {
        if (!confirm("همین حالا روی شبکه‌های وصل منتشر شود؟")) return;
        act("send-now").then(function (j) { m.close(); var b = el("div"), ms = el("div", { class: "stack small" }), ar = el("div"); b.appendChild(ms); b.appendChild(ar);
          openModal("انتشار", b); watchJob(ar, ms, Promise.resolve(j)); }, function (e) { alert(e.message); }); } }));
      row.appendChild(el("button", { class: "btn small danger", type: "button", text: "رد", onclick: function () { act("reject", { why: prompt("چرا؟") || "" }).then(function () { m.close(); queueSection(holder); }); } }));
    }
    row.appendChild(traceButton(r.id, r.type));
    box.appendChild(row);
  }
  function queueSection(holder) {
    API.get("/api/social/queue").then(function (s) {
      holder.textContent = "";
      var days = [];
      s.items.forEach(function (q) { if (days.indexOf(q.date) < 0) days.push(q.date); });
      var body = el("div", { class: "stack small" },
        el("div", null, "حالت انتشار: ", el("b", { text: s.autopublish ? "خودکار — هر مورد قبول‌شده در کنترل کیفیت سر ساعتش منتشر می‌شود" : "با تأیید شما — موردِ تأییدنشده منتشر نمی‌شود" }),
          el("span", { class: "muted", text: " (SOCIAL_AUTOPUBLISH در «تنظیمات») · هر روز صبح موارد فردا آماده می‌شود؛ هر ۱۰ دقیقه (۹ تا ۱۸) موارد سررسیده منتشر می‌شوند." })));
      if (!s.items.length) body.appendChild(el("div", { class: "muted", text: "هنوز موردی آماده نشده." }));
      days.forEach(function (d) {
        var its = s.items.filter(function (q) { return q.date === d; });
        var drafts = its.filter(function (q) { return q.status === "draft"; }).length;
        body.appendChild(el("div", { class: "mt" }, el("div", { class: "row", style: "align-items:center" }, el("b", { text: fd((its[0] || {}).jalali || d) }),
          drafts ? el("button", { class: "btn primary small", type: "button", text: "تأیید همه‌ی این روز (" + fn(drafts) + ")", onclick: function () {
            API.post("/api/social/queue/approve-day", { date: d }).then(function () { queueSection(holder); }); } }) : null),
          table([
            { key: "time", label: "ساعت", render: function (r) { return el("span", null, fd(r.at || r.after || r.time),
              r.retry_at ? el("div", { class: "small muted", text: "زمان تازه: " + jdt(r.retry_at, true) }) : null); } },
            { key: "type", label: "محتوا", render: function (r) { return el("a", { href: "#", onclick: function (e) { e.preventDefault(); queueModal(r, holder); } },
              (r.kind === "story" ? "استوری · " : r.kind === "share" ? "اشتراک مقاله · " : "کانال · ") + (r.type || "")); } },
            { key: "product", label: "محصول/موضوع", render: function (r) { return el("span", { class: "small ink2", text: (r.product || "").slice(0, 40) }); } },
            { key: "nets", label: "شبکه‌ها", nosort: true, render: netChips },
            { key: "status", label: "وضعیت", render: function (r) { var c = Q_ST[r.status] || ["pending", r.status]; return el("span", { class: "st " + c[0], title: (r.gate_fail || []).join("، "), text: c[1] }); } }
          ], its, { sortKey: "time", sortDir: "asc", limit: 30 })));
      });
      holder.appendChild(card("صف انتشار شبکه‌ها", "استوری‌ها، پست‌های کانال، قیمت روز و اشتراک مقاله‌ها — با پیش‌نمایش تصویر و متن", body));
    }, function (e) { holder.textContent = e.message; });
  }

  var NET_ORDER = ["telegram", "instagram", "linkedin", "bale", "eitaa", "rubika", "whatsapp"];
  function addAccountModal(net, netFa) {
    var f = {};
    function inp(name, label, type, ph, hint) {
      f[name] = el("input", { type: type || "text", placeholder: ph || "", autocomplete: "off", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface)" + (type === "tel" || name !== "label" ? ";direction:ltr;text-align:left" : "") });
      return el("label", { class: "stack small", style: "display:block" }, el("span", { class: "ink2", text: label }), f[name], hint ? el("span", { class: "muted", text: hint }) : null);
    }
    var fields = [inp("label", "نام دلخواه (مثلاً «شماره‌ی فروش» یا «پیج اصلی»)", "text", "")];
    if (["telegram", "bale", "eitaa", "rubika", "whatsapp"].indexOf(net) >= 0) fields.push(inp("phone", "شماره‌ی موبایل", "tel", "0912…", "کد ورود به همین شماره فرستاده می‌شود"));
    if (net === "instagram") {
      fields.push(inp("username", "نام کاربری اینستاگرام", "text", "sepahanfelez"));
      fields.push(inp("password", "رمز", "password", "", "فقط در .env سرور ذخیره می‌شود؛ هیچ‌وقت نشان داده نمی‌شود"));
      fields.push(inp("totp", "کلید ورود دومرحله‌ای (اختیاری)", "password", "", "اگر با اپ احراز هویت وارد می‌شوید؛ وگرنه خالی بگذارید و کد را هنگام ورود وارد کنید"));
      fields.push(inp("proxy", "پراکسی ثابت (پیشنهادی)", "password", "http://user:pass@ip:port", "یک IP ثابت ایران برای هر حساب؛ ورود از IP خارجی ریسک بررسی امنیتی دارد"));
    }
    if (net === "linkedin") fields.push(el("p", { class: "small muted", text: "بعد از افزودن، «اتصال» را بزنید تا با حساب لینکدین مورد نظر وارد شوید. (پیش‌نیاز: LINKEDIN_CLIENT_ID و SECRET در تنظیمات و دامنه‌ی زنده)" }));
    var msg = el("div", { class: "small", style: "color:var(--critical)" });
    var go = el("button", { class: "btn primary", type: "submit", text: "افزودن" });
    var form = el("form", { class: "stack" }, fields, go, msg);
    var m = openModal("افزودن حساب " + netFa, form);
    form.onsubmit = function (e) {
      e.preventDefault(); go.disabled = true; msg.textContent = "";
      var body = { net: net }; Object.keys(f).forEach(function (k) { body[k] = f[k].value; });
      API.post("/api/accounts", body).then(function (a) {
        m.close();
        if (confirm("حساب اضافه شد. همین حالا وارد شویم؟")) socialModal(net, netFa, "login", a.id); else reloadKeepTab();
      }, function (er) { go.disabled = false; msg.textContent = er.message; });
    };
  }

  function accountsSection(holder) {
    API.get("/api/accounts").then(function (r) {
      holder.textContent = "";
      NET_ORDER.forEach(function (net) {
        var netFa = r.nets[net], list = r.accounts.filter(function (a) { return a.net === net; });
        var head = el("div", { class: "card-h" }, el("h3", { text: netFa }), el("span", { class: "sub", text: fn(list.length) + " حساب" }),
          el("span", { class: "act" }, el("button", { class: "btn small", type: "button", text: "+ افزودن حساب", onclick: function () { addAccountModal(net, netFa); } })));
        var cards = list.length ? el("div", { class: "grid g3" }, list.map(function (a) {
          var st = a.status || {}, who = a.phone || (a.username ? "@" + a.username : "");
          return el("div", { class: "card flat net-card" },
            el("div", { style: "display:flex;gap:6px;align-items:center;flex-wrap:wrap" }, el("b", { text: a.label || netFa }),
              st.logged_in ? stChip("ok") : el("span", { class: "st pending", text: "وارد نشده" }), a.default ? el("span", { class: "tag", text: "پیش‌فرض انتشار" }) : null),
            el("div", { class: "small ltr", style: "margin-top:4px", text: who }),
            el("div", { class: "small muted", text: st.checked ? "بررسی: " + jdt(st.checked) + (st.detail && !st.logged_in ? " · " + ({ "no session": "نشستی ذخیره نشده", "logged out": "نشست منقضی/خارج‌شده", "logged out by user": "خارج شدید", "logged out from dashboard": "خارج شدید", challenge: "اینستاگرام تأیید در اپ می‌خواهد", "bad password": "رمز اشتباه" }[st.detail] || st.detail) : "") : "هنوز بررسی نشده" }),
            a.net === "instagram" ? el("div", { class: "small muted", text: "رمز " + (a.has_password ? "✓" : "✗") + " · دومرحله‌ای " + (a.has_totp ? "✓" : "—") + " · پراکسی " + (a.has_proxy ? "✓" : "—") }) : null,
            a.validation ? el("div", { class: "small", style: "margin-top:6px;display:flex;gap:4px;flex-wrap:wrap;align-items:center" },
              el("span", { class: "muted", text: "آخرین تست " + jdt(a.validation.at) + ":" }),
              (a.validation.steps || []).map(function (st) { var c = VST[st.status] || ["pending", "?"]; return el("span", { class: "st " + c[0], title: st.detail, text: c[1] + " " + st.name }); })) : null,
            alertsBox(a.id),
            el("div", { class: "row" },
              st.logged_in ? el("button", { class: "btn primary small", type: "button", text: "تست کامل", onclick: function () { validateModal(net, netFa, a); } }) : null,
              st.logged_in ? el("button", { class: "btn small", type: "button", text: "ارسال / اقدام", onclick: function () { actModal(net, netFa + " — " + (a.label || who), null, a.id); } }) : null,
              st.logged_in ? null : el("button", { class: "btn primary small", type: "button", text: net === "linkedin" ? "اتصال" : "ورود", onclick: function () { socialModal(net, netFa, "login", a.id); } }),
              el("button", { class: "btn small", type: "button", text: "بررسی", onclick: function () { socialModal(net, netFa, "check", a.id); } }),
              st.logged_in ? el("button", { class: "btn small", type: "button", text: "خروج", onclick: function () { if (confirm("از این حساب خارج شویم؟ نشست روی سرور پاک می‌شود ولی حساب در فهرست می‌ماند.")) socialModal(net, netFa, "logout", a.id); } }) : null,
              a.default ? null : el("button", { class: "btn small", type: "button", text: "پیش‌فرض کن", onclick: function () { API.post("/api/accounts/" + a.id + "/default", {}).then(reloadKeepTab, function (e) { alert(e.message); }); } }),
              el("button", { class: "btn small danger", type: "button", text: "حذف حساب", onclick: function () {
                if (!confirm("حساب «" + (a.label || who) + "» کامل حذف شود؟ نشست، رمزها در .env و وضعیتش پاک می‌شود. تاریخچه‌ی انتشارش می‌ماند.")) return;
                API.post("/api/accounts/" + a.id + "/delete", {}).then(reloadKeepTab, function (e) { alert(e.message); }); } })));
        })) : el("div", { class: "small muted", text: "هنوز حسابی اضافه نشده." });
        holder.appendChild(el("section", { class: "card mt" }, head, cards));
      });
    }, function (e) { holder.textContent = e.message; });
  }

  var CONN_ST = { ok: ["ok", "✓ وصل"], warn: ["waiting", "! توجه"], broken: ["blocked", "✗ قطع"], missing: ["pending", "— وصل نشده"], standby: ["pending", "کنار گذاشته"] };
  function connectionsBanner() {
    var C = D.connections || {}, bad = C.broken || [];
    var missing = (C.rows || []).filter(function (r) { return r.state === "missing"; });
    if (!bad.length && !missing.length) return null;
    return el("div", { class: "note warn mt", style: bad.length ? "border-color:var(--critical)" : "" },
      bad.length ? el("div", null, el("b", { style: "color:var(--critical)", text: "⚠ " + fn(bad.length) + " اتصال قطع است — دوباره وصل کنید:" }),
        el("ul", { style: "margin:6px 0 0;padding-inline-start:20px" }, bad.map(function (r) {
          return el("li", null, el("b", { text: r.name }), ": " + (r.detail || "") + (r.since ? " (از " + jdt(r.since, true) + ")" : ""),
            r.fix ? el("div", { class: "small ink2", text: "← " + r.fix }) : null); }))) : null,
      missing.length ? el("div", { class: bad.length ? "small mt" : "small" }, "هنوز وصل نشده: " + missing.map(function (r) { return r.name; }).join("، ") + " ") : null,
      el("a", { href: "#integrations", text: "رفتن به «اتصالات و تنظیمات» ←" }));
  }
  function connectionsSection(holder) {
    API.get("/api/connections").then(function (C) {
      holder.textContent = "";
      var btn = el("button", { class: "btn small", type: "button", text: C.running ? "در حال بررسی…" : "بررسی همین حالا", disabled: C.running ? "disabled" : null, onclick: function () {
        btn.disabled = true; btn.textContent = "در حال بررسی… (چند دقیقه)";
        API.post("/api/connections/check", {}).then(function () { var t = setInterval(function () {
          API.get("/api/connections").then(function (c2) { if (!c2.running) { clearInterval(t); D.connections = c2; connectionsSection(holder); } }); }, 8000); },
          function (e) { btn.disabled = false; alert(e.message); }); } });
      var rows = (C.rows || []).slice().sort(function (a, b) { var o = { broken: 0, warn: 1, missing: 2, ok: 3, standby: 4 }; return o[a.state] - o[b.state]; });
      holder.appendChild(card("وضعیت همه‌ی اتصال‌ها", "هر روز ۰۷:۴۰، ۱۲:۴۰ و ۱۷:۴۰ خودکار بررسی می‌شود؛ پنل سایت هر ۲ ساعت · آخرین بررسی " + (C.checked ? jdt(C.checked, true) : "—") +
          (C.alert && C.alert.ready ? " · گزارش همه‌ی این‌ها هر صبح در یک پیام: ربات @sepahanfelezbot به شماره‌ی …" + fd(C.alert.to) : " · گزارش تلگرامی: گیرنده پیدا نشد (SF_ALERT_CHAT_ID در .env)"),
        rows.length ? table([
          { key: "group", label: "بخش" },
          { key: "name", label: "اتصال", render: function (r) { return el("b", { text: r.name }); } },
          { key: "state", label: "وضعیت", render: function (r) { var c = CONN_ST[r.state] || ["pending", r.state]; return el("span", { class: "st " + c[0], text: c[1] }); } },
          { key: "detail", label: "جزئیات و کار لازم", nosort: true, render: function (r) { return el("div", null, r.detail || "",
            r.fix ? el("div", { class: "small ink2", text: "← " + r.fix }) : null,
            r.state !== "ok" && r.last_ok ? el("div", { class: "small muted", text: "آخرین بار سالم: " + jdt(r.last_ok, true) }) : null); } }
        ], rows, { limit: 40 }) : el("div", { class: "small muted", text: "هنوز بررسی نشده — «بررسی همین حالا» را بزنید." }), btn));
    }, function (e) { holder.textContent = e.message; });
  }

  function viewIntegrations() {
    var S = D.social_status || {};
    var out = [sec("اتصالات و تنظیمات", "پنل سایت (انتشار مقاله و اصلاح نشانی‌ها)، سرچ کنسول و آنالیتیکس، و هر تعداد حساب در هر شبکه: افزودن، ورود با کد، خروج، حذف، و انتخاب حساب پیش‌فرض برای انتشار. به‌علاوه‌ی اتصال درایو، کلیدها و اجرای دستی بررسی‌ها.")];
    out.push(el("p", { class: "small ink2", text: "ایمنی هر شبکه: یک کار در لحظه، سقف روزانه و فاصله‌ی حداقل برای هر نوع اقدام، و توقف خودکار ۲۴ ساعته با اولین هشدار پلتفرم (همان قواعدی که پیج لنزیت را سالم نگه داشت). هر ارسال در «تاریخچه‌ی انتشار» و «روند تولید» ثبت می‌شود." }));
    var connHolder = el("div", { class: "small muted", text: "…" });
    out.push(connHolder);
    connectionsSection(connHolder);
    var siteHolder = el("div", { class: "mt small muted", text: "…" }), googleHolder = el("div", { class: "mt small muted", text: "…" }),
      urlHolder = el("div", { class: "mt small muted", text: "…" });
    out.push(el("div", { class: "grid g2" }, siteHolder, googleHolder));
    out.push(urlHolder);
    sitePanelSection(siteHolder); googleSection(googleHolder); urlSection(urlHolder);
    var acctHolder = el("div", { class: "small muted", text: "در حال خواندن حساب‌ها…" });
    out.push(acctHolder);
    accountsSection(acctHolder);

    var driveBox = el("div", { class: "small muted", text: "…" });
    API.get("/api/drive").then(function (d) {
      driveBox.textContent = ""; driveBox.className = "";
      var sy = d.sync || {};
      driveBox.appendChild(el("div", { class: "card-h" }, el("h3", { text: "گوگل درایو — عکس محصولات" }), d.configured ? stChip("ok") : el("span", { class: "st pending", text: "وصل نیست" })));
      driveBox.appendChild(el("div", { class: "small ink2", text: d.configured ? ("اتصال با mohmmadweb@gmail.com (فقط‌خواندنی)." + (sy.synced_at ? " آخرین همگام‌سازی: " + jdt(sy.synced_at) + " — " + fn((sy.folders || []).reduce(function (a, f) { return a + f.photos; }, 0)) + " عکس در " + fn((sy.folders || []).length) + " پوشه" : "")) : "عکس‌های پوشه‌ی هر دسته در درایو مستقیم وارد تقویم محتوا می‌شوند. اتصال فقط‌خواندنی است." }));
      if (sy.folders && sy.folders.length) driveBox.appendChild(el("div", { class: "small mt" }, sy.folders.map(function (f) { return el("span", { class: "tag", text: f.folder + " → " + (f.category || "نامشخص") + " (" + fd(f.photos) + ")" }); })));
      driveBox.appendChild(el("div", { class: "row mt" }, el("button", { class: "btn primary small", type: "button", text: d.configured ? "اتصال دوباره" : "اتصال با mohmmadweb@gmail.com", onclick: driveModal })));
    }, function (e) { driveBox.textContent = e.message; });
    out.push(el("section", { class: "card net-card mt" }, driveBox));

    var envHolder = el("div"), runHolder = el("div", { class: "small muted", text: "…" });
    out.push(el("div", { class: "mt2" }, card("اجرای دستی بررسی‌ها", "هر روز ساعت ۰۷:۱۵ خودکار اجرا می‌شوند؛ این‌جا هر وقت خواستید", runHolder)));
    out.push(el("div", { class: "mt2" }, card("تنظیمات و کلیدها (.env)", null, envHolder)));
    envSection(envHolder); runsSection(runHolder);

    var rows = (D.integrations || []).filter(function (r) { return SOCIAL.every(function (n) { return n[0] !== r.id; }) && r.id !== "drive"; });
    out.push(el("div", { class: "grid g2 mt2" },
      card("منابع داده", null, el("div", { class: "stack small" }, rows.map(function (r) {
        return el("div", null, el("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" }, stChip(r.status), el("b", { text: r.name })),
          r.detail ? el("div", { class: "ink2", style: "margin-top:2px", text: r.detail }) : null,
          r.steps && r.steps.length && r.status !== "ok" ? el("ol", { class: "steps" }, r.steps.map(function (x) { return el("li", { text: x }); })) : null);
      }))),
      card("اتصال سرچ کنسول و آنالیتیکس", null, el("ol", { class: "steps", style: "color:var(--ink)" },
        el("li", { text: "Search Console → Add property → URL prefix → https://sepahanfelez.ir/ → روش HTML file → فایل را در cPanel داخل public_html آپلود کنید → VERIFY" }),
        el("li", { text: "Settings → Users and permissions → Add user → ایمیل سرویس‌اکانت با دسترسی Owner" }),
        el("li", { text: "Google Analytics → Admin → Property access management → همان ایمیل با نقش Viewer؛ Property ID را در تنظیمات بالا (GA4_PROPERTY_ID) وارد کنید" }),
        el("li", { text: "GitHub → sepahanfelez-seo → Settings → Secrets: GOOGLE_SERVICE_ACCOUNT، GOOGLE_API_KEY، SF_STATE_KEY" })))));
    return out;
  }

  var NETS = [["site", "سایت"], ["telegram", "تلگرام"], ["instagram", "اینستاگرام"], ["bale", "بله"], ["eitaa", "ایتا"], ["rubika", "روبیکا"], ["whatsapp", "واتساپ"]];
  var KIND_FA = { article: "مقاله", post: "پست", story: "استوری", reel: "ریلز", carousel: "کاروسل", message: "پیام کانال", comment: "کامنت", like: "لایک" };
  var PUB_ST = { published: ["ok", "منتشر شد"], "sent-to-operator": ["waiting", "منتظر اپراتور"], failed: ["blocked", "ناموفق"], scheduled: ["pending", "زمان‌بندی‌شده"], deleted: ["pending", "حذف‌شده"] };

  function viewHistory() {
    var P = D.published || {}, S = D.social_status || {};
    var out = [sec("تاریخچه‌ی انتشار", "هر چیزی که روی سایت و شبکه‌ها منتشر می‌شود — خودکار یا یک‌لمسی — همین‌جا ثبت می‌شود: کِی، کجا، چه نوع محتوایی، برای کدام محصول، با کدام عکس، و نتیجه‌اش.")];
    var weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    out.push(el("div", { class: "grid g4" }, NETS.map(function (n) {
      var rows = P[n[0]] || [], ok = rows.filter(function (r) { return r.status === "published"; });
      var last = rows.length ? rows[rows.length - 1] : null, st = Object.keys(S).map(function (k) { return S[k]; }).filter(function (v) { return v.net === n[0] && v.logged_in; })[0];
      return el("div", { class: "card tile" },
        el("div", { class: "lbl" }, n[1], " ", n[0] !== "site" ? (st && st.logged_in ? el("span", { class: "st ok", text: "وصل" }) : el("span", { class: "st pending", text: "وارد نشده" })) : null),
        el("div", { class: "val" }, fn(ok.length), el("small", { text: "منتشرشده" })),
        el("div", { class: "foot" }, "۷ روز اخیر: " + fn(ok.filter(function (r) { return r.ts >= weekAgo; }).length) + (last ? " · آخرین: " + jd(last.ts) : "")));
    })));
    var state = { net: "all", kind: "all", q: "" };
    var all = [];
    NETS.forEach(function (n) { (P[n[0]] || []).forEach(function (r) { all.push(r); }); });
    all.sort(function (a, b) { return b.ts.localeCompare(a.ts); });
    var holder = el("div");
    function render() {
      holder.textContent = "";
      var f = all.filter(function (r) {
        return (state.net === "all" || r.network === state.net) && (state.kind === "all" || r.kind === state.kind) &&
          (!state.q || norm((r.text || "") + " " + (r.product || "") + " " + (r.content_type || "")).indexOf(norm(state.q)) >= 0);
      });
      if (!all.length) { holder.appendChild(empty("هنوز چیزی منتشر نشده. اولین انتشار پس از ورود به شبکه‌ها و تأیید شما شروع می‌شود؛ از آن لحظه هر پست، استوری و مقاله اینجا ثبت می‌شود.")); return; }
      holder.appendChild(table([
        { key: "ts", label: "زمان دقیق", render: function (r) { return el("span", { class: "nowrap", text: jdt(r.ts) }); } },
        { key: "network", label: "شبکه", render: function (r) { return (NETS.filter(function (n) { return n[0] === r.network; })[0] || [0, r.network])[1]; } },
        { key: "kind", label: "قالب", render: function (r) { return KIND_FA[r.kind] || r.kind; } },
        { key: "content_type", label: "نوع محتوا", render: function (r) { return r.content_type || "—"; } },
        { key: "product", label: "محصول", render: function (r) { return r.product || "—"; } },
        { key: "text", label: "متن", nosort: true, render: function (r) { return el("span", { class: "clip", title: r.text || "", text: r.text || "—" }); } },
        { key: "media", label: "رسانه", nosort: true, render: function (r) { var m = mediaUrl(r.media); return m ? el("img", { src: m, alt: "", width: "40", height: "40", loading: "lazy", style: "border-radius:6px;object-fit:cover" }) : "—"; } },
        { key: "url", label: "لینک", nosort: true, render: function (r) { return r.url ? el("a", { href: r.url, target: "_blank", rel: "noopener", text: "مشاهده ↗" }) : "—"; } },
        { key: "status", label: "وضعیت", render: function (r) { var s = PUB_ST[r.status] || ["pending", r.status]; return el("span", { class: "st " + s[0], title: r.error || "", text: s[1] }); } },
        { key: "result", label: "نتیجه (۲۴س / ۷روز)", nosort: true, render: function (r) {
          var e = (D.results || {})[r.network + ":" + r.message_id]; if (!e) return el("span", { class: "muted small", text: r.network === "telegram" || r.network === "instagram" ? "در انتظار ۲۴ ساعت" : "قابل سنجش نیست" });
          return el("span", { class: "small" }, fn((e.h24 || {}).views) + " / " + fn((e.d7 || {}).views) + " بازدید · هدف " + fn(e.goal_views) + " ", e.verdict ? el("span", { class: "st " + (e.verdict === "met" ? "ok" : "blocked"), text: e.verdict === "met" ? "رسید" : "نرسید" }) : null); } },
        { key: "trace", label: "روند", nosort: true, render: function (r) { return traceButton(r.plan_ref, (r.content_type || "") + " " + jdt(r.ts)); } }
      ], f, { sortKey: "ts", limit: 100, emptyText: "با این فیلتر موردی نیست." }));
    }
    var seg = el("div", { class: "seg", role: "group", "aria-label": "شبکه" }, [["all", "همه"]].concat(NETS).map(function (n) {
      var b = el("button", { type: "button", "aria-pressed": n[0] === "all" ? "true" : "false", text: n[1] });
      b.addEventListener("click", function () { state.net = n[0]; seg.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); render(); });
      return b;
    }));
    var kind = el("select", { "aria-label": "قالب", onchange: function (e) { state.kind = e.target.value; render(); } },
      el("option", { value: "all", text: "همه‌ی قالب‌ها" }), Object.keys(KIND_FA).map(function (k) { return el("option", { value: k, text: KIND_FA[k] }); }));
    var q = el("input", { type: "search", placeholder: "جستجو در متن یا محصول…", oninput: function (e) { state.q = e.target.value; render(); } });
    render();
    out.push(el("div", { class: "filters mt2" }, seg, kind, q), holder);
    return out;
  }


  // ------------------------------------------------------------------ daily analysis, tasks, goals, machines, changes
  var LIGHT = { good: ["ok", "خوب"], warn: ["stale", "متوسط"], bad: ["blocked", "بد"] };
  var VERD = { met: ["ok", "رسید"], on_track: ["pending", "در مسیر"], behind: ["blocked", "عقب"], missed: ["blocked", "نرسید"], unmeasured: ["waiting", "سنجیده نشده"] };
  var DAYV = { met: "✅", on_track: "⏳", behind: "❌" };

  function briefBody(b) {
    if (!b || !b.headline) return empty("تحلیل امروز هنوز نوشته نشده؛ بعد از اجرای ۰۷:۱۵ می‌آید.");
    return el("div", { class: "stack" },
      el("div", { class: "small muted", text: "روز: " + fd(b.jalali || "") + " · نوشته‌شده " + jdt(b.made_at) + " · " + (b.written_by === "claude-sonnet" ? "نویسنده: هوش مصنوعی از روی عددهای کد" : "نوشته‌شده با کد") }),
      el("div", { style: "font-weight:700;font-size:16px", text: fd(b.headline) }),
      el("ul", { style: "margin:0;padding-inline-start:20px" }, (b.bullets || []).map(function (x) { return el("li", { text: fd(x) }); })),
      el("div", { class: "grid g4" }, (b.lights || []).map(function (l) {
        var c = LIGHT[l.state] || ["pending", l.state];
        return el("div", { class: "card flat" }, el("div", { class: "small ink2", text: l.name }), el("div", { style: "margin-top:4px" }, el("span", { class: "st " + c[0], text: c[1] })), el("div", { class: "small", style: "margin-top:4px", text: l.text }));
      })));
  }

  function briefSection() {
    var body = el("div"), b = D.brief || {};
    body.appendChild(briefBody(b));
    var idx = D.brief_index || [];
    var picker = el("select", { "aria-label": "روز", onchange: function (e) {
      body.textContent = "…";
      API.get("/api/brief?date=" + e.target.value).then(function (x) { body.textContent = ""; body.appendChild(briefBody(x)); }, function (er) { body.textContent = er.message; });
    } }, idx.map(function (d) { return el("option", { value: d.date, selected: d.date === b.date ? "" : null, text: (DAYV[d.verdict] || "—") + " " + fd(d.jalali || d.date) }); }));
    return card("تحلیل امروز", "هر صبح بعد از بررسی‌ها؛ عددها را کد می‌سازد", body, idx.length > 1 ? picker : null);
  }

  function tasksSection() {
    var t = (D.brief || {}).tasks || [];
    return card("کارهای تو و هشدارها", fn(t.length) + " مورد", t.length ? el("div", { class: "stack small" }, t.slice(0, 10).map(function (x) {
      return el("div", { style: "display:flex;gap:8px;align-items:flex-start" }, sevChip(x.sev), el("div", { style: "flex:1;min-width:0;overflow-wrap:anywhere" }, el("b", { text: x.title }), el("div", { class: "muted", text: x.why })),
        el("a", { href: "#" + x.tab, class: "btn small", text: "برو" }));
    }), t.length > 10 ? el("div", { class: "muted", text: "و " + fn(t.length - 10) + " مورد دیگر" }) : null) : el("div", { class: "yes", text: "✓ کاری لازم نیست و هشداری هم نیست." }));
  }

  function viewGoals() {
    var G = D.goals || {}, out = [sec("برنامه و اهداف", "هدف‌های ماه، هفته و امروز با عدد مشخص؛ هر روز کد می‌سنجد. «عقب» یعنی پیشرفت از زمانِ گذشته خیلی کمتر است. عدد هدف را می‌توانید عوض کنید؛ تغییر در «سیر تغییرات» ثبت می‌شود.")];
    if (!G.periods) return [out, empty("اهداف هنوز سنجیده نشده‌اند.")];
    out.push(el("div", { style: "margin:-8px 0 12px" }, checked(G.checked_at, "آخرین سنجش")));
    G.periods.forEach(function (p) {
      var kindFa = { month: "ماه", week: "هفته", day: "امروز" }[p.kind];
      out.push(el("div", { class: "mt" }, card(kindFa + " — " + fd(p.label),
        "پیشرفت " + (p.progress == null ? "—" : fn(p.progress) + "٪") + " · زمان گذشته " + fn(p.time_pct) + "٪ · " + fn(p.counts.met) + " رسید، " + fn(p.counts.on_track) + " در مسیر، " + fn(p.counts.behind) + " عقب، " + fn(p.counts.unmeasured) + " سنجیده نشده",
        table([
          { key: "title", label: "هدف", render: function (g) { return el("b", { text: g.title }); } },
          { key: "target", label: "هدف عددی", num: true, render: function (g) {
            var b = el("button", { class: "trace-btn", type: "button", title: "تغییر عدد هدف", text: (g.op === ">=" ? "≥ " : "≤ ") + fn(g.target, 1) + " " + (g.unit || "") });
            b.onclick = function () { var v = prompt("عدد تازه‌ی هدف «" + g.title + "»:", g.target); if (v == null) return; var why = prompt("چرا؟ (در سیر تغییرات ثبت می‌شود)", "") || "";
              API.post("/api/goals/" + g.id, { target: v, why: why }).then(reloadKeepTab, function (e) { alert(e.message); }); };
            return b; }, sort: function (g) { return g.target; } },
          { key: "value", label: "واقعی", num: true, render: function (g) { return g.value == null ? "—" : fn(g.value, 1) + " " + (g.unit || ""); } },
          { key: "progress", label: "پیشرفت", render: function (g) { return g.progress == null ? "—" : el("span", { class: "bar-cell" }, el("i", { style: "width:" + Math.max(2, g.progress * 0.8) + "px" }), fn(g.progress) + "٪"); }, sort: function (g) { return g.progress || 0; } },
          { key: "status", label: "وضعیت", render: function (g) { var v = VERD[g.status] || ["pending", g.status]; return el("span", { class: "st " + v[0], text: v[1] }); } }
        ], p.goals, { limit: 30 }))));
    });
    return out;
  }

  function viewMachines() {
    var M = D.machines || {}, out = [sec("ماشین‌ها", "هر بررسی خودکار یک «ماشین» است: کِی اجرا شد، سر وقت بود یا نه، چه گفت. نگهبان هر ۱۵ دقیقه سرور و تونل سایت را اگر خاموش شده باشند دوباره روشن می‌کند و ماشینی را که جا مانده یا خطا داده یک‌بار دوباره اجرا می‌کند؛ خطای ورود دوباره اجرا نمی‌شود چون کار شماست.")];
    if (!M.steps) return [out, empty("هنوز گزارش سلامتی ثبت نشده.")];
    var VM = { ok: ["ok", "سالم"], error: ["blocked", "خطا"], missed: ["blocked", "جا ماند"], auth: ["waiting", "نیاز به ورود"], pending: ["pending", "هنوز اجرا نشده"] };
    out.push(el("div", { style: "margin:-8px 0 12px" }, checked(M.checked_at)));
    if ((M.outcomes || []).length) out.push(el("div", { class: "note warn", style: "margin-bottom:12px" }, M.outcomes.map(function (o) { return el("div", { text: o }); })));
    out.push(card("مراحل اجرای روزانه", "زمان‌بند ۰۷:۱۵ تهران", table([
      { key: "name", label: "ماشین", render: function (r) { return el("b", { text: r.name }); } },
      { key: "verdict", label: "وضعیت", render: function (r) { var v = VM[r.verdict] || ["pending", r.verdict]; return el("span", { class: "st " + v[0], text: v[1] }); } },
      { key: "why", label: "نتیجه / خطا", render: function (r) { return el("span", { class: "small ink2", text: fd(r.why || "") }); } },
      { key: "last", label: "آخرین اجرا", render: function (r) { return el("span", { class: "small nowrap", text: jdt(r.last, true) }); } },
      { key: "seconds", label: "مدت (ث)", num: true, render: function (r) { return fn(r.seconds, 1); } },
      { key: "fail_streak", label: "خطای پیاپی", num: true, render: function (r) { return fn(r.fail_streak); } },
      { key: "act", label: "", nosort: true, render: function (r) { return el("button", { class: "btn small", type: "button", text: "اجرای دوباره", onclick: function (e) {
        e.target.disabled = true; API.post("/api/run", { steps: [r.id] }).then(function () { e.target.textContent = "در صف…"; }, function (er) { alert(er.message); e.target.disabled = false; }); } }); } }
    ], M.steps, { limit: 30 })));
    out.push(el("div", { class: "mt" }, card("سرویس‌ها", null, table([
      { key: "name", label: "سرویس", render: function (r) { return el("b", { text: r.name }); } },
      { key: "state", label: "وضعیت", render: function (r) { return el("span", { class: "st " + (r.ok ? "ok" : "blocked"), text: r.ok ? "روشن" : (r.state || "?") }); } },
      { key: "next", label: "اجرای بعد / آخرین", render: function (r) { return el("span", { class: "small nowrap", text: r.next ? jdt(r.next) : "—" }); } }
    ], M.services || [], { limit: 10 }))));
    out.push(el("div", { class: "mt" }, card("آخرین اجراها", null, el("div", { class: "stack small" }, (M.runs || []).slice().reverse().map(function (r) {
      var res = r.results || {}, bad = Object.keys(res).filter(function (k) { return !res[k].ok; });
      return el("div", null, el("b", { text: jdt(r.started, true) }), " · ", { timer: "خودکار", watchdog: "نگهبان", dashboard: "از داشبورد", manual: "دستی" }[r.trigger] || r.trigger,
        " · " + fn(Object.keys(res).length) + " مرحله" + (bad.length ? " · خطا: " + bad.join("، ") : " · بدون خطا"));
    })))));
    return out;
  }

  function viewChanges() {
    var C = (D.changes || []).slice().reverse(), out = [sec("سیر تغییرات", "هر تغییر روی سایت (خودکار از خزش روزانه: عنوان، توضیح، H1، حجم متن، صفحه‌ی تازه/حذف‌شده) و هر تصمیم ما، با اینکه کدام عدد را باید جابه‌جا کند و بعد از چند روز چه شد.")];
    var VC = { waiting: ["pending", "در حال سنجش"], effective: ["ok", "مؤثر"], no_effect: ["waiting", "بی‌اثر"], worse: ["blocked", "بدتر"] };
    var n = { effective: 0, no_effect: 0, worse: 0 }; C.forEach(function (c) { if (n[c.verdict] != null) n[c.verdict]++; });
    out.push(el("div", { class: "grid g4" }, tile("تغییر ثبت‌شده", fn(C.length)), tile("مؤثر", fn(n.effective)), tile("بی‌اثر", fn(n.no_effect)), tile("بدتر", fn(n.worse))));
    out.push(el("div", { class: "mt2" }, card("تغییرها", "جدیدترین اول", C.length ? table([
      { key: "date", label: "تاریخ", render: function (c) { return el("span", { class: "nowrap small", text: jdt(c.ts) }); } },
      { key: "title", label: "تغییر", render: function (c) { return el("div", null, el("b", { text: fd(c.title) }), c.old != null || c.new != null ? el("div", { class: "small muted", text: "قبل: " + String(c.old == null ? "—" : c.old).slice(0, 80) + " ← بعد: " + String(c.new == null ? "—" : c.new).slice(0, 80) }) : null); } },
      { key: "why", label: "چرا", render: function (c) { return el("span", { class: "small ink2", text: c.why }); } },
      { key: "metric", label: "شاخص", render: function (c) { return el("span", { class: "small", text: c.metric_fa || c.metric || "—" }); } },
      { key: "ba", label: "قبل ← بعد", nosort: true, render: function (c) { return el("span", { class: "nowrap", text: fn(c.before, 1) + " ← " + (c.after != null ? fn(c.after, 1) : "—") }); } },
      { key: "verdict", label: "نتیجه", render: function (c) { var v = VC[c.verdict] || ["pending", c.verdict];
        return el("div", null, el("span", { class: "st " + v[0], text: v[1] }), c.verdict === "waiting" && c.metric ? el("div", { class: "small muted", text: "تا " + jd(c.eval_on) + " صبر می‌کنیم؛ فعلاً: " + fn(c.current, 1) }) : null); } }
    ], C, { limit: 50 }) : empty("از فردا هر تغییری روی سایت خودکار این‌جا ثبت می‌شود (امروز خط مبنا گرفته شد)."))));
    // add a decision
    var metrics = [["", "بدون شاخص"], ["health", "امتیاز سلامت"], ["critical_issues", "مشکل بحرانی"], ["serp_top20", "کلمات در ۲۰ نتیجه‌ی اول"], ["price_age_days", "عمر قیمت (روز)"], ["product_pages", "صفحه‌ی محصول"], ["networks_connected", "شبکه‌های وصل"], ["stories_vs_plan_pct", "٪ استوری منتشرشده از برنامه"]];
    var t = el("input", { type: "text", placeholder: "چه تصمیمی/تغییری؟", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface)" });
    var w = el("input", { type: "text", placeholder: "چرا؟", style: "width:100%;padding:8px;border:1px solid var(--border-2);border-radius:8px;background:var(--surface)" });
    var m = el("select", null, metrics.map(function (x) { return el("option", { value: x[0], text: x[1] }); }));
    var dir = el("select", null, el("option", { value: "up", text: "باید بالا برود" }), el("option", { value: "down", text: "باید پایین بیاید" }));
    var days = el("input", { type: "number", value: "14", min: "1", max: "90", style: "width:80px" });
    var f = el("form", { class: "stack small" }, t, w, el("div", { class: "filters", style: "margin:0" }, m, dir, el("label", null, "سنجش بعد از ", days, " روز")), el("button", { class: "btn primary", type: "submit", text: "ثبت تغییر" }));
    f.onsubmit = function (e) { e.preventDefault(); API.post("/api/changes", { title: t.value, why: w.value, metric: m.value, direction: dir.value, eval_days: days.value }).then(reloadKeepTab, function (er) { alert(er.message); }); };
    out.push(el("div", { class: "mt2" }, card("ثبت یک تصمیم", "مثل «استوری‌ها را از ۳ به ۴ در روز بردیم»", f)));
    return out;
  }

  // ------------------------------------------------------------------ router
  var nCrit = issues.filter(function (i) { return i.severity === "critical"; }).length;
  var TABS = [
    { id: "overview", fa: "نمای کلی", view: viewOverview },
    { id: "goals", fa: "برنامه و اهداف", view: viewGoals },
    { id: "machines", fa: "ماشین‌ها", view: viewMachines },
    { id: "issues", fa: "مشکلات", view: viewIssues, badge: nCrit },
    { id: "pages", fa: "صفحات", view: viewPages },
    { id: "keywords", fa: "کلمات کلیدی", view: viewKeywords },
    { id: "competitors", fa: "رقبا", view: viewCompetitors },
    { id: "content", fa: "تولید محتوا", view: viewContent },
    { id: "automation", fa: "اتوماسیون", view: viewAutomation },
    { id: "history", fa: "تاریخچه‌ی انتشار", view: viewHistory },
    { id: "tech", fa: "فنی و سرعت", view: viewTech },
    { id: "trends", fa: "روند روزانه", view: viewTrends },
    { id: "changes", fa: "سیر تغییرات", view: viewChanges },
    { id: "roadmap", fa: "نقشه‌ی راه", view: viewRoadmap },
    { id: "integrations", fa: "اتصالات و تنظیمات", view: viewIntegrations }
  ];
  var nav = document.getElementById("tabs"), view = document.getElementById("view");
  var pick = el("select", { class: "tab-pick", "aria-label": "همه‌ی بخش‌ها", onchange: function (e) { location.hash = e.target.value; } },
    TABS.map(function (t) { return el("option", { value: t.id, text: t.fa }); }));
  nav.appendChild(pick);
  TABS.forEach(function (t) {
    nav.appendChild(el("a", { href: "#" + t.id, "data-tab": t.id }, t.fa, t.badge ? el("span", { class: "badge", text: fn(t.badge), "aria-label": fn(t.badge) + " بحرانی" }) : null));
  });
  function route() {
    var id = (location.hash || "#overview").slice(1);
    var t = TABS.filter(function (x) { return x.id === id; })[0] || TABS[0];
    nav.querySelectorAll("a").forEach(function (a) { if (a.getAttribute("data-tab") === t.id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    pick.value = t.id;
    view.textContent = "";
    try { add(view, t.view()); } catch (e) { view.appendChild(empty("خطا در نمایش این بخش: " + e.message)); console.error(e); }
    var cur = nav.querySelector('[aria-current="page"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  window.addEventListener("hashchange", function () { route(); window.scrollTo(0, 0); });
  document.getElementById("updated").textContent = "داده‌ها: " + jdt((D.crawl || {}).crawled_at || D.generated);
  document.getElementById("foot").textContent = "داده‌ها: خزش روزانه‌ی sepahanfelez.ir، نقشه‌ی سایت رقبا، پیشنهادهای جستجوی گوگل، time.ir" + (gscOk ? "، Search Console" : "") + (ga4Ok ? "، GA4" : "") + (psiOk ? "، PageSpeed" : "") + " — این صفحه noindex است.";
  var themes = ["auto", "light", "dark"], TFA = { auto: "پوسته: خودکار", light: "پوسته: روشن", dark: "پوسته: تیره" };
  var th = document.getElementById("theme");
  var cur = document.documentElement.getAttribute("data-theme") || "auto";
  th.textContent = TFA[cur];
  th.addEventListener("click", function () {
    cur = themes[(themes.indexOf(cur) + 1) % 3];
    if (cur === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", cur);
    try { if (cur === "auto") localStorage.removeItem("sf-theme"); else localStorage.setItem("sf-theme", cur); } catch (e) {}
    th.textContent = TFA[cur]; route();
  });
  route();
})();
