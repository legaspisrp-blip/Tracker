// ============================================================================
// pay-savings.js — Savings set aside from a client's paycheck
//   state.savingPlans: [{ id, sourceId, half, goalId, rates, only }], one per
//   client, column (1 = the 1st, 2 = the 15th) and goal. `rates` holds the amount
//   from a month on, `only` the amount for one month. Ticking one logs a normal
//   savings entry with planKey "planId|month" (goals.js), so goal totals and
//   account balances follow and deleting the entry unticks it.
//   The math is Money.savingsFor.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const money = n => fmtMoney(n, { dec: n % 1 ? 2 : 0 });

  // One box per goal, for one client's paycheck.
  function PaySavingsModal({ env, half, month, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), s = env.source, due = half === 1 ? "1st" : "15th";
    const was = id => M.savingAmount((state.savingPlans || []).find(p => p.id === M.savingPlanId(s.id, half, id)), month), done = id => env.savings.find(x => x.goal.id === id && x.entry);
    const [f, setF] = useState(() => Object.fromEntries(state.goals.map(g => [g.id, was(g.id) || ""]))), [every, setEvery] = useState(true);
    const room = M.r2(env.expected - env.assigned), total = M.r2(M.sum(state.goals, g => done(g.id) ? done(g.id).entry.amount : Math.max(0, +f[g.id] || 0))), free = M.r2(room - total);
    const save = () => {
      if (state.goals.some(g => +f[g.id] < 0)) return toast("Use amounts of zero or more.", "error");
      actions.planSavings(s.id, half, month, Object.fromEntries(state.goals.filter(g => !done(g.id) && M.r2(+f[g.id] || 0) !== was(g.id)).map(g => [g.id, M.r2(+f[g.id] || 0)])), every);
      toast("Savings from " + s.name + " saved.", "success"); onClose();
    };
    if (!state.goals.length) return h(Modal, { open: true, onClose, width: 440, title: "Savings from " + s.name, footer: h(Button, { variant: "primary", onClick: onClose }, "Close") }, "Add a goal on the Goals page first. Then you can set money aside for it here.");
    return h(Modal, { open: true, onClose, width: 480, title: "Savings from " + s.name, footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save savings")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 14 }, onKeyDown: e => { if (e.key === "Enter" && e.target.type === "number") { e.preventDefault(); save(); } } },
        h("div", null, "After the bills due the " + due + ", ", h("strong", { className: "lx-num" }, money(Math.abs(room))), room < 0 ? " is missing from this paycheck." : " is left from this paycheck. How much goes to each goal?"),
        h("div", { style: { border: "1px solid var(--border)", borderRadius: "var(--radius)" } }, state.goals.map((g, i) => { const d = done(g.id);
          return h("label", { key: g.id, className: "lx-line" }, h("span", { className: "lx-grow", style: { minWidth: 0 } }, g.name, h("span", { className: "lx-small lx-muted", style: { display: "block" } }, money(g.saved || 0) + " of " + money(g.target || 0) + " saved")),
            d ? h("span", { className: "lx-num" }, money(d.entry.amount) + " saved") : h("span", { style: { width: 130 } }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f[g.id], placeholder: "0", "aria-label": "Amount for " + g.name, autoFocus: !i, onChange: v => setF(x => ({ ...x, [g.id]: v })) }))); })),
        h("div", { role: "status", className: "lx-row", style: { justifyContent: "space-between" } }, h("span", null, "Really free"), h("strong", { className: "lx-num", style: { fontSize: 18, color: free < 0 ? "var(--down)" : "var(--text)" } }, free < 0 ? money(-free) + " short" : money(free))),
        h("div", { className: "seg", style: { alignSelf: "flex-start" } }, [[true, "Every month"], [false, "Only " + monthLabel(month)]].map(x => h("button", { key: x[1], type: "button", "aria-pressed": every === x[0], onClick: () => setEvery(x[0]) }, x[1]))),
        h("div", { className: "lx-small lx-muted" }, every ? "Repeats each month from " + monthLabel(month) + " on. Earlier months stay as they are." : "Other months keep their own amounts.")));
  }

  // The rows under a paycheck's bills.
  function PaySavings({ env, half, month }) {
    const { state, actions } = useStore(), toast = useToast(), [plan, setPlan] = useState(false), [entry, setEntry] = useState(null);
    const tick = x => {
      if (x.entry) { actions.deleteSaving(x.entry.id); return toast(x.goal.name + " is back to not saved. The money is back where it came from."); }
      setEntry({ goalId: x.goal.id, amount: x.amount, date: M.logDate(state, todayISO()), note: "From " + env.source.name, planKey: x.key });
    };
    return h(F, null,
      env.savings.map(x => h("div", { key: x.key, className: "lx-bill ps-row" + (x.entry ? " done" : "") }, h(Tick, { on: !!x.entry, onClick: () => tick(x), label: x.entry ? "Undo saving for " + x.goal.name : "Save for " + x.goal.name + " now" }),
        h("button", { type: "button", className: "lx-linkbtn lx-grow lx-cut lx-name", onClick: () => setPlan(true) }, x.goal.name), h(Chip, { tone: "accent" }, x.entry ? "saved" : "savings"), h("span", { className: "lx-num" }, money(x.entry ? x.entry.amount : x.amount)))),
      h("div", { className: "ps-add" }, h("button", { type: "button", className: "lx-linkbtn lx-small", onClick: () => setPlan(true) }, env.savings.length ? "Change savings" : "+ Add savings")),
      plan && h(PaySavingsModal, { env, half, month, onClose: () => setPlan(false) }), entry && h(SavingEntryModal, { start: entry, onClose: () => setEntry(null) }));
  }
  Object.assign(window, { PaySavings });
})();
