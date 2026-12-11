// Small, dependency-free chart helpers. All labels are inserted with
// textContent, because names come from the Spotify API.

const SVG_NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "style") node.style.cssText = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

/* ---------------- tooltip ---------------- */

const tip = () => document.getElementById("tooltip");

function showTip(target, value, label) {
  const t = tip();
  t.replaceChildren(el("div", { class: "tv", text: value }), el("div", { class: "tl", text: label }));
  t.hidden = false;
  const r = target.getBoundingClientRect();
  const w = t.offsetWidth, h = t.offsetHeight;
  let x = r.left + r.width / 2 - w / 2;
  let y = r.top - h - 8;
  if (y < 8) y = r.bottom + 8;
  x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  t.style.left = `${x}px`;
  t.style.top = `${y}px`;
}
function hideTip() { tip().hidden = true; }

function bindTip(node, value, label) {
  node.setAttribute("tabindex", "0");
  node.setAttribute("aria-label", `${label}: ${value}`);
  const on = () => showTip(node, value, label);
  node.addEventListener("pointerenter", on);
  node.addEventListener("focus", on);
  node.addEventListener("pointerleave", hideTip);
  node.addEventListener("blur", hideTip);
}
window.addEventListener("scroll", hideTip, { passive: true });

/* ---------------- helpers ---------------- */

function niceTicks(max) {
  const raw = Math.max(max, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((s) => s * p).find((s) => s >= raw));
  const n = Math.ceil(max / step) || 1;
  return Array.from({ length: n + 1 }, (_, i) => i * step);
}

// Column with a 4px rounded top and a square baseline.
function columnPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/* ---------------- column chart ---------------- */

/**
 * data: [{ key, label, value }]
 * opts: { tickEvery, xTick(d), describe(d) -> [valueText, labelText], title }
 */
export function columnChart(host, data, opts) {
  host.replaceChildren();
  const W = Math.max(280, host.clientWidth);
  const H = 220;
  const m = { t: 22, r: 4, b: 26, l: 28 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const yOf = (v) => m.t + ih - (v / top) * ih;

  const root = svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": opts.title });

  for (const t of ticks) {
    const y = Math.round(yOf(t)) + 0.5;
    root.append(svg("line", { class: "grid-line", x1: m.l, x2: W - m.r, y1: y, y2: y }));
    const label = svg("text", { class: "axis-text", x: m.l - 8, y: y + 4, "text-anchor": "end" });
    label.textContent = t.toLocaleString();
    root.append(label);
  }

  const band = iw / data.length;
  const bw = Math.max(2, Math.min(24, band - 2)); // 2px surface gap between neighbours
  const peak = data.reduce((a, d) => (d.value > a.value ? d : a), data[0]);

  data.forEach((d, i) => {
    const x = m.l + i * band + (band - bw) / 2;
    const h = (d.value / top) * ih;
    const [valueText, labelText] = opts.describe(d);

    // Hit target: the whole band, full plot height (bigger than the mark).
    const hit = svg("rect", { class: "hit", x: m.l + i * band, y: m.t, width: band, height: ih });
    bindTip(hit, valueText, labelText);
    root.append(hit);
    if (h > 0) root.append(svg("path", { class: "col", d: columnPath(x, m.t + ih - h, bw, h) }));
    else root.append(svg("rect", { class: "col", x, y: m.t + ih - 1, width: bw, height: 0 }));

    if (i % opts.tickEvery === 0) {
      const t = svg("text", { class: "axis-text", x: x + bw / 2, y: H - 6, "text-anchor": "middle" });
      t.textContent = opts.xTick(d);
      root.append(t);
    }
    // Label only the peak, on its cap.
    if (d === peak && d.value > 0) {
      const t = svg("text", { class: "value-text", x: x + bw / 2, y: m.t + ih - h - 6, "text-anchor": "middle" });
      t.textContent = d.value.toLocaleString();
      root.append(t);
    }
  });

  host.append(root);
}

/* ---------------- horizontal bar list ---------------- */

/** rows: [{ label, value }], describe(row) -> [valueText, labelText] */
export function barList(host, rows, describe) {
  host.replaceChildren();
  const max = Math.max(1, ...rows.map((r) => r.value));
  const list = el("div", { class: "barlist" });
  for (const r of rows) {
    const track = el("div", { class: "bl-track" },
      el("div", { class: "bl-bar", style: `--p:${r.value / max}` }),
      el("span", { class: "bl-value", text: r.value.toLocaleString() }));
    const [v, l] = describe(r);
    bindTip(track, v, l);
    list.append(el("div", { class: "bl-label", text: r.label, title: r.label }), track);
  }
  host.append(list);
}

/* ---------------- table view ---------------- */

export function table(host, headers, rows) {
  host.replaceChildren(
    el("div", { class: "table-wrap" },
      el("table", { class: "data-table" },
        el("thead", {}, el("tr", {}, headers.map((h) => el("th", { text: h })))),
        el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => el("td", { text: String(c) }))))))));
}

export function empty(host, message) {
  host.replaceChildren(el("p", { class: "empty", text: message }));
}
