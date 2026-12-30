// ============================================================================
// home.js — Overview: the wallet, live rate, and the month at a glance
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const Seg = ({ value, options, onChange, label }) => h("div", { className: "seg", role: "group", "aria-label": label }, options.map(o => h("button", { key: o[0], type: "button", "aria-pressed": value === o[0], onClick: () => onChange(o[0]) }, o[1])));
  const Head = ({ title, sub, children }) => h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, title), sub && h("div", { className: "lx-small lx-muted" }, sub)), children);

  // --------------------------------------------------------------------------
  function RateCard() {
    const fx = useFx(), [usd, setUsd] = useState(1000), [flip, setFlip] = useState(false), [q, setQ] = useState(null), [busy, setBusy] = useState(false);
    const amt = +usd || 0, dollars = flip ? amt / fx.rate : amt, money = (n, c) => (c === "USD" ? "$" : "₱") + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // The fee depends on the amount, so ask Wise once typing stops.
    useEffect(() => {
      if (!fx.live || dollars < 1 || dollars > 1e6) return setQ(null);
      let on = true; const t = setTimeout(() => wiseQuote(Math.round(dollars * 100) / 100).then(x => on && setQ(x), () => on && setQ(null)), 500);
      return () => { on = false; clearTimeout(t); };
    }, [Math.round(dollars * 100), fx.live, fx.rate]);
    const d = fx.prev ? fx.rate - fx.prev.rate : 0;
    return h("section", { className: "lx-card rate" },
      h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("h2", { className: "lx-h" }, "US dollar to peso"),
        h("button", { type: "button", className: "live" + (fx.live ? " on" : ""), onClick: () => { setBusy(true); fxRefresh().finally(() => setBusy(false)); }, title: "Check again" }, h("i"), busy ? "Checking…" : fx.live ? "Live" : "Not live")),
      h("div", { className: "rate-n", "aria-live": "off" }, "₱", fx.rate.toFixed(fx.live ? 3 : 2)),
      h("div", { className: "lx-small lx-muted" }, fxNote(fx), fx.prev && Math.abs(d) >= .005 && h(F, null, ". ", h("strong", { style: { color: "var(--text)" } }, (d > 0 ? "Up ₱" : "Down ₱") + Math.abs(d).toFixed(2)), " since " + M.shortDate(M.iso(new Date(fx.prev.at)))), "."),
      h("div", { className: "conv" },
        h("label", null, h("span", null, flip ? "₱" : "$"), h("input", { type: "number", min: 0, value: usd, "aria-label": flip ? "Pesos to convert" : "US dollars to convert", onChange: e => setUsd(e.target.value) })),
        h("button", { type: "button", className: "swap", title: "Swap currencies", "aria-label": "Swap currencies", onClick: () => { setUsd(Math.round((flip ? amt / fx.rate : amt * fx.rate) * 100) / 100); setFlip(!flip); } }, h(Glyph, { d: "M4 6H13L10 3 M12 10H3L6 13", size: 16 })),
        h("output", null, flip ? money(amt / fx.rate, "USD") : money(amt * fx.rate, "PHP"))),
      q && !flip && h("div", { className: "lx-small" }, "Wise would pay out ", h("strong", null, money(q.received, "PHP")), " after its ", money(q.fee, "USD"), " fee."),
      fx.source === "daily" && h("a", { className: "lx-small", href: "https://www.exchangerate-api.com", target: "_blank", rel: "noopener" }, "Rates by ExchangeRate-API"));
  }

  // --------------------------------------------------------------------------
  function Hero({ setActive, onRecap }) {
    const { state, computed } = useStore(), fx = useFx(), today = todayISO(), [i, setI] = useState(0), [open, setOpen] = useState(false);
    const talk = useMemo(() => walletTalk(state, computed, fx, today), [state, computed, fx.live, fx.rate, today]), t = talk[i % talk.length];
    const from = today.slice(0, 8) + "01", pays = M.periodsFor(state, from, M.addDays(M.shiftMonth(today.slice(0, 7), 1) + "-01", -1), { includeBeforeStart: true });
    const notes = useMemo(() => Object.values(pays.filter(p => p.received || p.payDate >= today).reduce((o, p) => {
      const k = p.source.id, n = o[k] = o[k] || { id: k, color: p.source.color, label: p.source.name, amount: 0, received: true };
      n.amount += p.received ? p.actual : p.amount; n.received = n.received && p.received; return o; }, {})), [state, today]);
    const got = computed.monthIncome, spent = computed.monthExpense, mood = talk.some(x => x.mood === "worried") && t.mood !== "worried" && i === 0 ? "worried" : t.mood;
    return h("section", { className: "hero" },
      h("div", { className: "hero-w" }, h(Wallet, { mood, size: 270, notes, open, onClick: () => { setI(i + 1); setOpen(true); setTimeout(() => setOpen(false), 900); }, label: "Hear the next thing", onNote: () => setActive("earnings") })),
      h("div", { className: "hero-t" },
        h("div", { className: "say", key: t.text, "aria-live": "polite" }, t.text),
        h("div", { className: "lx-row lx-wrap" },
          t.action && h(Button, { variant: "primary", onClick: () => setActive(t.action.screen, t.action.detail) }, t.action.label),
          talk.length > 1 && h(Button, { onClick: () => setI(i + 1) }, "What else?"),
          state.transactions.length > 0 && h(Button, { onClick: onRecap }, "Play my recap")),
        h("dl", { className: "facts" },
          [["In this month", got], ["Out this month", spent], ["Kept", got - spent], ["Cash on hand", computed.cashOnHand]].map(x => h("div", { key: x[0] }, h("dt", null, x[0]), h("dd", null, h(Roll, { value: x[1] })))))));
  }

  // --------------------------------------------------------------------------
  function FlowPanel({ setActive }) {
    const { state } = useStore(), today = todayISO(), [span, setSpan] = useState(30), [pick, setPick] = useState(null);
    const days = useMemo(() => {
      const end = M.addDays(today, span - 1), by = {}, at = d => by[d] = by[d] || { in: 0, out: 0, items: [] };
      const tag = x => x.late ? ", late since " + M.shortDate(x.payDate || x.dueDate) : "";
      for (const p of M.openPays(state, today, end)) { const d = at(p.on); d.in += p.amount; d.items.push({ name: p.source.name + " payday" + tag(p), amount: p.amount, in: true }); }
      for (const b of M.openBills(state, today, end)) { const d = at(b.on); d.out += b.amount; if (b.late) d.late = (d.late || 0) + b.amount; d.items.push({ name: b.name + tag(b), amount: b.amount }); }
      let run = 0; return Array.from({ length: span }, (_, k) => { const date = M.addDays(today, k), d = by[date] || { in: 0, out: 0, items: [] }; run += d.in - d.out; return { date, ...d, run }; });
    }, [state, span, today]);
    const sel = days.find(d => d.date === pick) || days.find(d => d.items.length), low = days.reduce((a, b) => b.run < a.run ? b : a, days[0]);
    if (!days.some(d => d.items.length)) return null;
    return h("section", { className: "lx-card" }, h(Head, { title: "What's coming", sub: (days[0].late ? fmtMoney(days[0].late) + " in late bills is counted today. " : "") + (low.run < 0 ? "Bills outrun paydays by up to " + fmtMoney(-low.run) + ", on " + M.shortDate(low.date) + ". Keep that much in cash." : "Paydays stay ahead of bills the whole way.") }, h(Seg, { label: "Days shown", value: span, onChange: setSpan, options: [[14, "2 weeks"], [30, "30 days"], [60, "60 days"]] })),
      h("div", { className: "side" }, h(FlowBars, { days, picked: sel && sel.date, onPick: setPick }),
        sel && h("div", { className: "day", key: sel.date }, h("h3", null, M.parse(sel.date).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" })),
          h("ul", null, sel.items.length ? sel.items.map((x, k) => h("li", { key: k }, h("i", { style: { background: x.in ? "var(--in)" : "var(--out)" } }), h("span", null, x.name), h("b", null, (x.in ? "+" : "−") + fmtMoney(x.amount)))) : h("li", null, "Nothing planned.")),
          sel.out > 0 && h(Button, { size: "sm", onClick: () => setActive("payments", { month: sel.date.slice(0, 7), id: sel.date }) }, "Open in Payments"))));
  }

  // --------------------------------------------------------------------------
  function HistoryPanel({ onEdit }) {
    const { state } = useStore(), now = todayISO().slice(0, 7), [span, setSpan] = useState(6), [month, setMonth] = useState(now), [hover, setHover] = useState(null), [cat, setCat] = useState(null);
    const data = useMemo(() => Array.from({ length: span }, (_, k) => {
      const id = M.shiftMonth(now, k - span + 1), tx = state.transactions.filter(t => (t.date || "").slice(0, 7) === id), d = M.parse(id + "-01");
      return { id, x: d.toLocaleDateString("en-PH", { month: "short" }), title: monthLabel(id), in: M.sum(tx.filter(t => t.kind === "income"), t => t.amount), out: M.sum(tx.filter(t => t.kind === "expense"), t => t.amount) };
    }), [state.transactions, span, now]);
    const tx = state.transactions.filter(t => (t.date || "").slice(0, 7) === month && t.kind === "expense");
    const parts = useMemo(() => {
      const m = {}; for (const t of tx) { const id = t.categoryId || "none"; m[id] = (m[id] || 0) + t.amount; }
      const l = Object.entries(m).map(([id, value]) => { const c = state.categories.find(x => x.id === id); return { id, value, name: c ? c.name : "Uncategorized", color: c ? c.color : "var(--faint)" }; }).sort((a, b) => b.value - a.value);
      return l;
    }, [state.transactions, state.categories, month]);
    const total = M.sum(parts, p => p.value), list = tx.filter(t => (t.categoryId || "none") === cat).sort((a, b) => b.amount - a.amount), cur = parts.find(p => p.id === cat);
    return h("div", { className: "lx-two even" },
      h("section", { className: "lx-card" }, h(Head, { title: "In and out by month", sub: "Pick a month to see where it went." }, h(Seg, { label: "Months shown", value: span, onChange: setSpan, options: [[6, "6 months"], [12, "12 months"]] })),
        h("div", { className: "lx-pad" }, h(Columns, { data, label: "Money in and out by month", picked: month, onPick: k => { setMonth(data[k].id); setCat(null); }, series: [{ key: "in", label: "In", color: "var(--in)" }, { key: "out", label: "Out", color: "var(--out)" }] }))),
      h("section", { className: "lx-card" }, h(Head, { title: "Where " + monthLabel(month).split(" ")[0] + " went", sub: cur ? cur.name + ", " + list.length + (list.length === 1 ? " entry" : " entries") : "Pick a slice to see what's in it." }, cur && h(Button, { size: "sm", onClick: () => setCat(null) }, "All categories")),
        !parts.length ? h(Empty, { title: "No spending logged", body: "Pay a bill or add a transaction and it shows up here.", padding: 40 })
          : h("div", { className: "split-d" }, h(Donut, { parts, picked: cat, hover, onHover: setHover, onPick: id => setCat(cat === id ? null : id), caption: "spent" }),
            cur ? h("ul", { className: "plist", key: cat }, list.map(t => h("li", { key: t.id }, h("button", { type: "button", onClick: () => onEdit(t) }, h("span", null, t.particular), h("small", null, M.shortDate(t.date)), h("b", null, fmtMoney(t.amount))))))
              : h("ul", { className: "plist" }, parts.map(p => h("li", { key: p.id }, h("button", { type: "button", className: hover === p.id ? "on" : "", onPointerEnter: () => setHover(p.id), onPointerLeave: () => setHover(null), onClick: () => setCat(p.id) }, h("i", { style: { background: p.color } }), h("span", null, p.name), h("small", null, Math.round(p.value / total * 100) + "%"), h("b", null, fmtMoney(p.value)))))))));
  }

  // --------------------------------------------------------------------------
  // Total still owed, month by month: at the chosen pace, and at 1× only.
  function DebtCurve({ debts, pace = {}, height = 210, from = todayISO() }) {
    const data = useMemo(() => {
      const live = debts.filter(d => d.status === "active"), l = live.map(d => ({ a: M.debtRemaining(d), b: M.debtRemaining(d), one: d.monthlyPayment || 0, x: (pace[d.id] || d.multiplier || 1) * (d.monthlyPayment || 0) })), out = [];
      let m = from.slice(0, 7);
      for (let k = 0; k < 61; k++) {
        out.push({ x: M.parse(m + "-01").toLocaleDateString("en-PH", { month: "short", year: "2-digit" }), title: monthLabel(m), a: M.r2(M.sum(l, d => d.a)), b: M.r2(M.sum(l, d => d.b)) });
        if (out[k].a <= 0 && out[k].b <= 0) break;
        for (const d of l) { d.a = Math.max(0, d.a - d.x); d.b = Math.max(0, d.b - d.one); }
        m = M.shiftMonth(m, 1);
      }
      return out;
    }, [debts, pace, from]);
    return h(AreaChart, { data, height, label: "Loans still owed by month", lines: [{ key: "a", label: "Your pace", color: "var(--in)", fill: .1 }, { key: "b", label: "Paying 1× only", color: "var(--faint)", dotted: true }] });
  }

  // --------------------------------------------------------------------------
  function OverviewScreen({ setActive, openAddTx }) {
    const { state, computed } = useStore(), [edit, setEdit] = useState(null), [film, setFilm] = useState(false);
    const recent = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6), debts = state.debts.filter(d => d.status === "active");
    if (computed.isEmpty) return h("div", { className: "lx" }, h("div", { className: "top" }, h("section", { className: "hero" }, h("div", { className: "hero-w" }, h(Wallet, { mood: "sleepy", size: 250 })),
      h("div", { className: "hero-t" }, h("div", { className: "say" }, "I'm empty! Tell me who pays you and what you pay."), h("div", { className: "lx-row lx-wrap" }, h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setActive("earnings") }, "Add who pays you"), h(Button, { onClick: () => setActive("settings") }, "Add cash account"), h(Button, { onClick: openAddTx }, "Log transaction"), h(ImportPlanButton)))), h(RateCard)));
    return h("div", { className: "lx" },
      h("div", { className: "top" }, h(Hero, { setActive, onRecap: () => setFilm(true) }), h(RateCard)),
      h(FlowPanel, { setActive }),
      h(HistoryPanel, { onEdit: setEdit }),
      h("div", { className: "lx-split" },
        h("div", { className: "lx", style: { padding: 0 } }, debts.length > 0 && h("section", { className: "lx-card" }, h(Head, { title: "Loans, all the way to zero", sub: fmtMoney(computed.remainingPrincipal) + " left, " + fmtPct(computed.debtPaidPct, 0) + " paid" }, h(Button, { size: "sm", onClick: () => setActive("payments") }, "Change the pace")), h("div", { className: "lx-pad" }, h(DebtCurve, { from: M.logDate(state, todayISO()), debts }))),
          h("section", { className: "lx-card" }, h(Head, { title: "Latest transactions" }, h("div", { className: "lx-row" }, h(Button, { size: "sm", onClick: () => setActive("transactions") }, "See all " + state.transactions.length), h(Button, { size: "sm", icon: ICONS.plus, onClick: openAddTx }, "Add"))), recent.length ? h(TransactionsTable, { rows: recent, onEdit: setEdit }) : h(Empty, { title: "Nothing logged yet", padding: 30 }))),
        h("div", { className: "lx", style: { padding: 0 } }, h(NeedsAttention, { setActive }),
          state.goals.length > 0 && h("section", { className: "lx-card" }, h(Head, { title: "Goals" }, h(Button, { size: "sm", onClick: () => setActive("goals") }, "Open")), h("div", { className: "lx-pad goals" }, state.goals.slice(0, 4).map(g => { const p = Math.min(1, (g.saved || 0) / (g.target || 1)); return h("div", { key: g.id }, h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("span", { className: "lx-cut" }, g.name), h("b", { className: "lx-num" }, fmtPct(p, 0))), h("div", { className: "lx-meter" }, h("i", { style: { width: p * 100 + "%", background: "var(--up)" } })), h("div", { className: "lx-small lx-muted" }, fmtMoney(g.saved || 0) + " of " + fmtMoney(g.target))); }))))),
      h(TransactionForm, { open: !!edit, onClose: () => setEdit(null), tx: edit }),
      film && h(RecapModal, { onClose: () => setFilm(false) }));
  }
  Object.assign(window, { OverviewScreen, DebtCurve, RateCard, Seg });
})();
