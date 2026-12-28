// ============================================================================
// recap.js — "My recap": the month as a short HyperFrames film
//   motion/recap.html is the film; it reads window.LEDGER_RECAP from this page.
//   The player (1.1 MB with its runtime) only loads when someone opens it.
// ============================================================================
(function () {
  const h = React.createElement, M = Money;
  let loading = null;
  const loadPlayer = () => loading = loading || new Promise((ok, no) => {
    if (customElements.get("hyperframes-player")) return ok();
    const s = document.createElement("script"); s.src = "vendor/hyperframes-player.global.js"; s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error("player")); }; document.head.appendChild(s);
  });
  function recapData(state, month) {
    const tx = state.transactions.filter(t => (t.date || "").slice(0, 7) === month), cat = id => state.categories.find(c => c.id === id);
    const top = (list, key, name, color) => { const m = {}; for (const t of list) { const k = key(t) || "Other"; m[k] = m[k] || { name: name(t), color: color(t), amount: 0 }; m[k].amount += t.amount; } const l = Object.values(m).sort((a, b) => b.amount - a.amount), rest = l.slice(4); return rest.length > 1 ? [...l.slice(0, 4), { name: "Everything else", color: "#8a94ad", amount: M.sum(rest, x => x.amount) }] : l.slice(0, 5); };
    const src = t => state.incomeSources.find(s => t.payKey && t.payKey.startsWith(s.id + "|")), inc = tx.filter(t => t.kind === "income"), exp = tx.filter(t => t.kind === "expense");
    return {
      month: M.parse(month + "-01").toLocaleDateString("en-PH", { month: "long" }), year: month.slice(0, 4), in: M.sum(inc, t => t.amount), out: M.sum(exp, t => t.amount),
      sources: top(inc, t => src(t) ? src(t).id : t.categoryId || t.particular, t => src(t) ? src(t).name : t.particular || "Income", t => src(t) ? src(t).color : "#2f7de1"),
      spent: top(exp, t => t.categoryId, t => (cat(t.categoryId) || { name: "Uncategorized" }).name, t => (cat(t.categoryId) || { color: "#8a94ad" }).color)
    };
  }
  function RecapModal({ onClose }) {
    const { state } = useStore(), box = useRef(null), [fail, setFail] = useState(false);
    const months = useMemo(() => [...new Set(state.transactions.map(t => (t.date || "").slice(0, 7)).filter(m => m && m <= todayISO().slice(0, 7)))].sort().reverse().slice(0, 12), []);
    const [month, setMonth] = useState(months[0]);
    useEffect(() => {
      if (!month) return; let live = true; setFail(false);
      window.LEDGER_RECAP = recapData(state, month);
      loadPlayer().then(() => {
        if (!live || !box.current) return;
        const p = document.createElement("hyperframes-player");
        for (const [k, v] of Object.entries({ src: "motion/recap.html?m=" + month, width: 1280, height: 720, controls: "", "audio-locked": "", class: "film" })) p.setAttribute(k, v);
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) p.setAttribute("autoplay", "");
        p.addEventListener("error", () => live && setFail(true)); box.current.replaceChildren(p);
      }).catch(() => live && setFail(true));
      return () => { live = false; if (box.current) box.current.replaceChildren(); };
    }, [month]);
    return h(Modal, { open: true, onClose, title: "Your month in 13 seconds", width: 900 },
      months.length > 1 && h("div", { style: { marginBottom: 12, maxWidth: 220 } }, h(Select, { value: month, onChange: setMonth, options: months.map(m => ({ value: m, label: monthLabel(m) })) })),
      month ? h("div", { ref: box, className: "film" }) : h(Empty, { title: "No months to show yet", body: "Log a payday or a bill first." }),
      fail && h("div", { className: "lx-note bad", style: { marginTop: 12 } }, "The film couldn't load. Refresh the page and try again."));
  }
  Object.assign(window, { RecapModal });
})();
