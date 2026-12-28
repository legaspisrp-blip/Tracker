// ============================================================================
// charts.js — Interactive charts: AreaChart, Columns, FlowBars, Donut
//   All fit their container, read out on hover, touch and arrow keys, and take
//   their colors from theme.js (--in and --out are the money in / out pair).
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment;

  function useWidth() {
    const ref = useRef(null), [w, setW] = useState(0);
    useEffect(() => {
      if (!ref.current) return;
      const ro = new ResizeObserver(e => setW(Math.floor(e[0].contentRect.width)));
      ro.observe(ref.current); return () => ro.disconnect();
    }, []);
    return [ref, w];
  }
  // Round tick values that cover [min, max]
  function ticks(min, max, n) {
    const raw = (max - min || 1) / (n || 4), p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw - 1e-9), out = [];
    for (let v = Math.floor(min / step) * step; v < max + step - 1e-6; v += step) out.push(Math.round(v * 100) / 100);
    return out;
  }
  function short(n) {
    const v = Math.abs(n), s = n < 0 ? "−" : "";
    return v >= 1e6 ? s + +(v / 1e6).toFixed(1) + "M" : v >= 1e4 ? s + +(v / 1e3).toFixed(1) + "K" : s + v.toLocaleString("en-US");
  }
  const colTop = (x, y, w, H, r) => { r = Math.min(r, w / 2, H); return `M${x},${y + H}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + H}Z`; };
  const colDown = (x, y, w, H, r) => { r = Math.min(r, w / 2, H); return `M${x},${y}V${y + H - r}Q${x},${y + H} ${x + r},${y + H}H${x + w - r}Q${x + w},${y + H} ${x + w},${y + H - r}V${y}Z`; };

  function Tip({ x, w, title, rows, foot }) {
    const right = x > w / 2;
    return h("div", { className: "ch-tip", role: "status", style: right ? { right: w - x + 14 } : { left: x + 14 } },
      h("div", { className: "ch-tip-t" }, title),
      rows.map((r, i) => h("div", { key: i, className: "ch-tip-r" }, r.color && h("i", { style: { background: r.color, opacity: r.dim ? .45 : 1 } }), h("b", null, r.value), h("span", null, r.label))),
      foot && h("div", { className: "ch-tip-f" }, foot));
  }
  function Legend({ items, off, toggle }) {
    return h("div", { className: "ch-legend" }, items.map(s => toggle
      ? h("button", { key: s.key, type: "button", "aria-pressed": !off.includes(s.key), onClick: () => toggle(s.key) }, h("i", { className: s.line ? "ln" : "", style: { background: s.color } }), s.label)
      : h("span", { key: s.key }, h("i", { className: s.line ? "ln" : "", style: { background: s.color } }), s.label)));
  }
  // Pointer + keyboard selection over n evenly spaced slots
  function useSlots(n, at, onPick) {
    const [i, setI] = useState(null);
    const find = e => { const b = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, at(e.clientX - b.left))); };
    return [i, {
      tabIndex: 0,
      onPointerMove: e => setI(find(e)), onPointerDown: e => setI(find(e)), onPointerLeave: () => setI(null), onBlur: () => setI(null),
      onClick: e => onPick && onPick(find(e)),
      onKeyDown: e => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (d) { e.preventDefault(); setI(x => Math.max(0, Math.min(n - 1, x == null ? (d > 0 ? 0 : n - 1) : x + d))); }
        else if ((e.key === "Enter" || e.key === " ") && i != null && onPick) { e.preventDefault(); onPick(i); }
        else if (e.key === "Escape") setI(null);
      }
    }];
  }

  // --------------------------------------------------------------------------
  // Lines over time. data: [{ x, title?, [key]: number }]
  function AreaChart({ data, height = 220, lines = [], label = "Chart", format = fmtMoney }) {
    const [ref, w] = useWidth(), [off, setOff] = useState([]);
    const L = 46, R = 14, T = 12, B = 26, n = (data || []).length;
    const step = (w - L - R) / Math.max(1, n - 1);
    const [i, bind] = useSlots(n, px => Math.round((px - L) / step));
    const on = lines.filter(l => !off.includes(l.key)), vals = (data || []).flatMap(d => on.map(l => d[l.key])).filter(v => v != null && !isNaN(v));
    if (!n || !lines.length) return h("div", { className: "ch-none" }, "No data yet");
    const tk = ticks(Math.min(0, ...vals), Math.max(1, ...vals)), lo = tk[0], hi = tk[tk.length - 1], H = height - T - B;
    const X = k => L + k * step, Y = v => T + (1 - (v - lo) / (hi - lo)) * H, d = i != null && data[i];
    // Thin the labels so they never touch
    const marked = data.map((p, k) => p.x ? k : -1).filter(k => k >= 0), skip = Math.max(1, Math.ceil(marked.length * 46 / Math.max(1, w - L - R)));
    return h("div", { ref, className: "ch" }, w > 0 && h(F, null,
      h("svg", { width: w, height, role: "img", "aria-label": label + ". Use the left and right arrow keys to read values.", ...bind },
        tk.map(v => h("g", { key: v }, h("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), className: v === 0 ? "ch-zero" : "ch-grid" }), h("text", { x: L - 8, y: Y(v) + 4, textAnchor: "end" }, short(v)))),
        marked.filter((k, j) => j % skip === 0).map(k => h("text", { key: k, x: X(k), y: height - 7, textAnchor: k === 0 ? "start" : k === n - 1 ? "end" : "middle" }, data[k].x)),
        on.map(l => {
          const pts = data.map((p, k) => p[l.key] == null ? null : [X(k), Y(p[l.key])]).filter(Boolean); if (!pts.length) return null;
          const path = "M" + pts.map(p => p.join(",")).join("L");
          return h("g", { key: l.key }, l.fill != null && h("path", { d: path + `L${pts[pts.length - 1][0]},${Y(0)}L${pts[0][0]},${Y(0)}Z`, fill: l.color, opacity: l.fill }),
            h("path", { d: path, className: "ch-line", stroke: l.color, strokeDasharray: l.dotted ? "6 4" : undefined }));
        }),
        d && h("g", { pointerEvents: "none" }, h("line", { x1: X(i), x2: X(i), y1: T, y2: T + H, className: "ch-cross" }), on.map(l => d[l.key] != null && h("circle", { key: l.key, cx: X(i), cy: Y(d[l.key]), r: 5, fill: l.color, className: "ch-ring" })))),
      d && h(Tip, { x: X(i), w, title: d.title || d.x, rows: on.map(l => ({ color: l.color, value: format(d[l.key]), label: l.label || l.key })) }),
      lines.length > 1 && h(Legend, { items: lines.map(l => ({ ...l, label: l.label || l.key, line: true })), off, toggle: k => setOff(o => o.includes(k) ? o.filter(x => x !== k) : o.length < lines.length - 1 ? [...o, k] : o) })));
  }

  // --------------------------------------------------------------------------
  // Money in and out side by side, per month. Click a month to focus it.
  function Columns({ data, series, height = 230, picked, onPick, label }) {
    const [ref, w] = useWidth(), [off, setOff] = useState([]);
    const L = 46, R = 6, T = 14, B = 28, n = data.length, slot = (w - L - R) / Math.max(1, n);
    const [i, bind] = useSlots(n, px => Math.floor((px - L) / slot), onPick);
    const on = series.filter(s => !off.includes(s.key)), tk = ticks(0, Math.max(1, ...data.flatMap(d => on.map(s => d[s.key])))), hi = tk[tk.length - 1], H = height - T - B;
    const bw = Math.min(24, (slot * .7 - 2) / on.length), Y = v => T + (1 - v / hi) * H, d = i != null && data[i];
    return h("div", { ref, className: "ch" }, w > 0 && h(F, null,
      h("svg", { width: w, height, role: "img", style: { cursor: "pointer" }, "aria-label": label + ". Arrow keys read each month, Enter selects it.", ...bind },
        tk.map(v => h("g", { key: v }, h("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), className: v === 0 ? "ch-zero" : "ch-grid" }), h("text", { x: L - 8, y: Y(v) + 4, textAnchor: "end" }, short(v)))),
        data.map((m, k) => {
          const x0 = L + slot * k + (slot - bw * on.length - 2 * (on.length - 1)) / 2;
          return h("g", { key: m.id }, (k === i || m.id === picked) && h("rect", { x: L + slot * k + 2, y: T - 8, width: slot - 4, height: H + 8, rx: 8, className: m.id === picked ? "ch-pick" : "ch-hov" }),
            on.map((s, j) => m[s.key] > 0 && h("path", { key: s.key, d: colTop(x0 + j * (bw + 2), Y(m[s.key]), bw, T + H - Y(m[s.key]), 4), fill: s.color, className: "ch-col", style: { animationDelay: k * 35 + "ms", transformOrigin: "0 " + (T + H) + "px" } })),
            (n <= 6 || slot > 34 || k % 2 === (n - 1) % 2) && h("text", { x: L + slot * (k + .5), y: height - 8, textAnchor: "middle", className: m.id === picked ? "on" : "" }, m.x));
        })),
      d && h(Tip, { x: L + slot * (i + .5), w, title: d.title, rows: series.map(s => ({ color: s.color, value: fmtMoney(d[s.key]), label: s.label })), foot: fmtMoney(Math.abs(d.in - d.out)) + (d.in >= d.out ? " kept" : " overspent") }),
      h(Legend, { items: series, off, toggle: k => setOff(o => o.includes(k) ? o.filter(x => x !== k) : o.length < series.length - 1 ? [...o, k] : o) })));
  }

  // --------------------------------------------------------------------------
  // Paydays rise above the line, bills hang below it, one slot per day.
  // days: [{ date, in, out, run, items: [{ name, amount }] }]
  function FlowBars({ days, height = 230, picked, onPick }) {
    const [ref, w] = useWidth(), L = 46, R = 6, T = 10, B = 24, n = days.length, slot = (w - L - R) / Math.max(1, n);
    const [i, bind] = useSlots(n, px => Math.floor((px - L) / slot), k => onPick(days[k].date));
    const tk = ticks(-Math.max(1, ...days.map(d => d.out)), Math.max(1, ...days.map(d => d.in)), 4), lo = tk[0], hi = tk[tk.length - 1], H = height - T - B;
    const Y = v => T + (1 - (v - lo) / (hi - lo)) * H, bw = Math.max(3, Math.min(20, slot - 3)), d = i != null && days[i], every = Math.max(1, Math.ceil(46 / slot));
    return h("div", { ref, className: "ch" }, w > 0 && h(F, null,
      h("svg", { width: w, height, role: "img", style: { cursor: "pointer" }, "aria-label": "Money in and out by day. Arrow keys read each day, Enter shows what is on it.", ...bind },
        tk.map(v => h("g", { key: v }, h("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), className: v === 0 ? "ch-zero" : "ch-grid" }), h("text", { x: L - 8, y: Y(v) + 4, textAnchor: "end" }, short(Math.abs(v))))),
        days.map((p, k) => {
          const x = L + slot * k + (slot - bw) / 2, z = Y(0);
          return h("g", { key: p.date }, (k === i || p.date === picked) && h("rect", { x: L + slot * k, y: T, width: slot, height: H, rx: 5, className: p.date === picked ? "ch-pick" : "ch-hov" }),
            p.in > 0 && h("path", { d: colTop(x, Y(p.in), bw, z - Y(p.in) - 1, 4), fill: "var(--in)", className: "ch-col", style: { animationDelay: k * 14 + "ms", transformOrigin: "0 " + z + "px" } }),
            p.out > 0 && h("path", { d: colDown(x, z + 1, bw, Y(-p.out) - z - 1, 4), fill: "var(--out)", className: "ch-col", style: { animationDelay: k * 14 + "ms", transformOrigin: "0 " + z + "px" } }),
            k % every === 0 && L + slot * (k + .5) < w - 16 && h("text", { x: L + slot * (k + .5), y: height - 6, textAnchor: "middle", className: p.date === picked ? "on" : "" }, k === 0 ? "Today" : Money.shortDate(p.date)));
        })),
      d && h(Tip, { x: L + slot * (i + .5), w, title: Money.parse(d.date).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" }),
        rows: [d.in > 0 && { color: "var(--in)", value: fmtMoney(d.in), label: "in" }, d.out > 0 && { color: "var(--out)", value: fmtMoney(d.out), label: "out" }].filter(Boolean),
        foot: (d.in || d.out ? "" : "Nothing planned. ") + (d.run < 0 ? "−" : "+") + fmtMoney(Math.abs(d.run)) + " since today" }),
      h(Legend, { items: [{ key: "in", label: "Paydays", color: "var(--in)" }, { key: "out", label: "Bills", color: "var(--out)" }] })));
  }

  // --------------------------------------------------------------------------
  // parts: [{ id, name, value, color }]. Hover or pick a slice.
  function Donut({ parts, size = 190, picked, onPick, hover, onHover, caption }) {
    const total = parts.reduce((s, p) => s + p.value, 0), r = size / 2 - 16, c = size / 2; let a = 0;
    const act = parts.find(p => p.id === (hover || picked)), one = parts.length === 1;
    const arc = (s, e) => { const g = one ? 0 : Math.min(1.2 / r, (e - s) / 4), p = t => [c + r * Math.sin(t), c - r * Math.cos(t)], A = p(s + g), Z = p(Math.min(e - g, s + Math.PI * 1.9999)); return `M${A}A${r},${r} 0 ${e - s > Math.PI ? 1 : 0} 1 ${Z}`; };
    return h("div", { className: "ch-donut", style: { width: size, height: size } },
      h("svg", { width: size, height: size, role: "group", "aria-label": caption }, parts.map(p => {
        const s = a, e = a = a + p.value / (total || 1) * Math.PI * 2, on = act && act.id === p.id;
        return h("path", { key: p.id, d: arc(s, e), fill: "none", stroke: p.color, strokeWidth: on ? 28 : 21, opacity: act && !on ? .35 : 1, role: "button", tabIndex: 0, "aria-pressed": picked === p.id, "aria-label": p.name + ", " + fmtMoney(p.value) + ", " + Math.round(p.value / total * 100) + "%",
          onPointerEnter: () => onHover(p.id), onPointerLeave: () => onHover(null), onFocus: () => onHover(p.id), onBlur: () => onHover(null), onClick: () => onPick(p.id), onKeyDown: ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(p.id); } } });
      })),
      h("div", { className: "ch-mid", "aria-hidden": true }, h("b", null, fmtMoney(act ? act.value : total)), h("span", null, act ? act.name : caption), act && h("span", null, Math.round(act.value / total * 100) + "%")));
  }
  Object.assign(window, { AreaChart, Columns, FlowBars, Donut });
})();
