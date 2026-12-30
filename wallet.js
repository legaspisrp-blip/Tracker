// ============================================================================
// wallet.js — Pita, the wallet: a character driven by the real numbers.
//   Banknotes in the pocket are paydays. The face follows the bills.
// ============================================================================
(function () {
  const h = React.createElement, M = Money;
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cheer = () => window.dispatchEvent(new Event("ledger:cheer"));

  // notes: [{ id, color, label, amount, received }]
  function Wallet({ mood = "happy", size = 260, notes = [], open, onClick, onNote, label }) {
    const ref = useRef(null), [party, setParty] = useState(false), [hot, setHot] = useState(null);
    useEffect(() => {
      let t; const f = () => { setParty(true); clearTimeout(t); t = setTimeout(() => setParty(false), 1500); };
      window.addEventListener("ledger:cheer", f); return () => { window.removeEventListener("ledger:cheer", f); clearTimeout(t); };
    }, []);
    useEffect(() => { // eyes follow the pointer
      let raf; const f = e => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
        const el = ref.current; if (!el) return; const b = el.getBoundingClientRect(), x = e.clientX - (b.left + b.width * .45), y = e.clientY - (b.top + b.height * .6), d = Math.hypot(x, y) || 1, k = Math.min(1, d / 160) * 6;
        el.style.setProperty("--ex", x / d * k + "px"); el.style.setProperty("--ey", y / d * k + "px"); }); };
      window.addEventListener("pointermove", f, { passive: true }); return () => { window.removeEventListener("pointermove", f); cancelAnimationFrame(raf); };
    }, []);
    const n = notes.length, face = party ? "party" : mood, act = notes.find(x => x.id === hot);
    return h("div", { ref, className: "wl" + (open ? " open" : ""), "data-mood": face, style: { width: size, "--s": size / 320 } },
      h("div", { className: "wl-body" },
        h("div", { dangerouslySetInnerHTML: { __html: WALLET_ART.back } }),
        h("div", { className: "wl-notes" }, notes.map((x, i) => h("button", { key: x.id, type: "button", className: "wl-note" + (x.received ? "" : " due"), "aria-label": x.label + ", " + fmtMoney(x.amount) + (x.received ? " received" : " expected"),
          style: { "--c": x.color, "--x": (n > 1 ? (i / (n - 1) - .5) * Math.min(130, n * 30) : 0) + "px", "--r": (n > 1 ? (i / (n - 1) - .5) * Math.min(34, n * 9) : -4) + "deg", "--up": (i % 2 ? 10 : 0) + "px", animationDelay: 120 + i * 70 + "ms" },
          onPointerEnter: () => setHot(x.id), onPointerLeave: () => setHot(null), onFocus: () => setHot(x.id), onBlur: () => setHot(null), onClick: () => onNote && onNote(x) }, h("i", null, "₱")))),
        onClick ? h("button", { type: "button", className: "wl-hit", onClick, "aria-label": label || "Ask the wallet" }, h("span", { dangerouslySetInnerHTML: { __html: WALLET_ART.front } })) : h("div", { className: "wl-hit", "aria-hidden": true, dangerouslySetInnerHTML: { __html: WALLET_ART.front } })),
      act && h("div", { className: "ch-tip wl-tip", role: "status" }, h("div", { className: "ch-tip-t" }, act.label), h("div", { className: "ch-tip-r" }, h("i", { style: { background: act.color } }), h("b", null, fmtMoney(act.amount)), h("span", null, act.received ? "received" : "expected"))));
  }

  // A coin hops from what was tapped into the wallet on screen.
  function flyCoin(el) {
    const w = document.querySelector(".wl"); if (!el || !w || still()) return cheer();
    const a = el.getBoundingClientRect(), b = w.getBoundingClientRect(), c = document.createElement("div");
    if (b.bottom < 0 || b.top > innerHeight) return cheer();
    c.className = "coin"; c.textContent = "₱"; c.style.left = a.left + "px"; c.style.top = a.top + "px"; document.body.appendChild(c);
    const dx = b.left + b.width * .45 - a.left, dy = b.top + b.height * .35 - a.top, up = Math.min(0, dy) - 70;
    c.animate([{ transform: "none" }, { transform: `translate(${dx * .55}px,${up}px) rotateY(360deg)`, offset: .55, easing: "ease-in" }, { transform: `translate(${dx}px,${dy}px) rotateY(720deg) scale(.7)` }], { duration: 720, easing: "ease-out" }).finished.catch(() => {}).then(() => { c.remove(); cheer(); });
  }

  // Counts to its new value when the value changes. Exact on first render.
  function Roll({ value, format = fmtMoney }) {
    const [v, setV] = useState(value), from = useRef(value);
    useEffect(() => {
      const a = from.current, t0 = performance.now(); from.current = value;
      if (a === value || still() || document.hidden) return setV(value);
      let id; const f = t => { const p = Math.min(1, (t - t0) / 550), e = 1 - Math.pow(1 - p, 3); setV(p < 1 ? Math.round(a + (value - a) * e) : value); if (p < 1) id = requestAnimationFrame(f); };
      id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
    }, [value]);
    return h("span", { className: "lx-num" }, format(v));
  }

  // What the wallet has to say, most urgent first. Every line is a real figure.
  function walletTalk(state, computed, fx, today) {
    const out = [], rem = M.reminders(state, today), late = rem.filter(r => r.daysOut < 0), money = fmtMoney;
    const say = (text, mood, action) => out.push({ text, mood, action });
    for (const r of late.slice(0, 2)) say(`${r.title}. It's ${r.when}.`, "worried", { label: "Sort it out", screen: r.screen, detail: r });
    const bill = rem.find(r => r.kind === "bill" && r.daysOut >= 0), send = rem.find(r => r.kind === "send" && r.daysOut >= 0), tax = rem.find(r => r.kind === "tax");
    if (send) say(`${send.title} ${send.when}. That one is worth ${money(send.amount)}.`, "happy", { label: "Open Earnings", screen: "earnings", detail: send });
    if (bill) say(`${money(bill.amount)} in bills ${bill.daysOut === 0 ? "is due today" : bill.when === "tomorrow" ? "is due tomorrow" : "is due " + bill.when}.`, "happy", { label: "See bills", screen: "payments", detail: bill });
    if (tax) say(`${tax.title} ${tax.when}. ${tax.detail}.`, "happy", { label: "Open Taxes", screen: "tax" });
    const next = M.periodsFor(state, today, M.addDays(today, 45)).find(p => !p.received);
    if (next) say(`${next.source.name} pays ${money(next.amount)} ${M.when(M.diffDays(next.payDate, today))}.`, "happy", { label: "Open Earnings", screen: "earnings" });
    const top = computed.byCategory[0];
    if (top && computed.monthExpense) say(`${top.category ? top.category.name : "Uncategorized"} took the most this month: ${money(top.amount)}, or ${Math.round(top.amount / computed.monthExpense * 100)}% of spending.`, "happy");
    const ends = state.debts.filter(d => d.status === "active").map(d => M.debtPayoff(d, d.multiplier || 1, M.logDate(state, today))).filter(Boolean).map(p => p.month).sort();
    if (ends.length) say(`Keep this pace and your last loan ends in ${monthLabel(ends[ends.length - 1])}.`, "happy", { label: "Try paying faster", screen: "payments" });
    if (fx.live) say(`A US dollar is worth ₱${(fx.rate + 1e-6).toFixed(2)} right now.`, "happy");
    if (!out.length) say(computed.isEmpty ? "I'm empty! Tell me who pays you and what you pay." : "Nothing is due. Enjoy the quiet.", computed.isEmpty ? "sleepy" : "happy");
    return out;
  }
  Object.assign(window, { Wallet, Roll, flyCoin, walletCheer: cheer, walletTalk });
})();
