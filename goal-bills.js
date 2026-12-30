// ============================================================================
// goal-bills.js — Paying a bill: how much, when and from where, and for bills
// whose money is kept, which goal and wallet
//   The mark is `keep` on the monthly bill, or on a one-time bill itself. The
//   last answer is remembered on it (goalId, goalPlace) and offered next time.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, NEW = "__new", low = s => (s || "").trim().toLowerCase();
  const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // Where a bill keeps its mark: the monthly rule, or the one-time bill.
  const ruleOf = (state, b) => !b ? null : b.type === "rec" ? state.recurring.find(r => r.id === b.refId) : b.type === "once" ? state.plannedExpenses.find(e => e.id === b.id) : null;
  const asksGoal = (state, b) => !!(ruleOf(state, b) || {}).keep;
  // The planned rows on Expected vs Actual, as a bill.
  const billOf = e => ({ id: e.id, type: e.recurringId ? "rec" : e.debtId ? "debt" : e.creditId ? "cred" : "once", refId: e.recurringId || null, name: e.particular, amount: e.amount, dueDate: e.dueDate });

  function PayModal({ bill, start, onPay, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), asks = asksGoal(state, bill), rule = ruleOf(state, bill) || {}, last = setAsideFor(state, bill) || (state.goals.some(g => g.id === rule.goalId) ? { goalId: rule.goalId, place: rule.goalPlace || "" } : {}), names = state.cashAccounts.map(a => a.name);
    const known = last.place && names.find(n => low(n) === low(last.place));
    const [f, setF] = useState({ amount: bill.amount, date: M.logDate(state, todayISO()), accountId: M.defaultAccount(state), goalId: last.goalId || (state.goals.length ? "" : NEW), place: known || last.place || (names.length ? "" : NEW), goalName: "", target: "", placeName: "", ...start });
    const set = k => v => setF(x => ({ ...x, [k]: v }));
    const pay = kept => {
      if (!(+f.amount > 0) || !f.date) return toast("Add an amount and a date.", "error");
      let goal = asks ? null : undefined;
      if (kept) {
        const gName = f.goalName.trim(), pName = f.placeName.trim();
        if (!f.goalId || f.goalId === NEW && !gName) return toast(f.goalId ? "Name the new goal." : "Choose a goal.", "error");
        if (f.goalId === NEW && !(+f.target > 0)) return toast("Add how much you want to save in the new goal.", "error");
        if (!f.place || f.place === NEW && !pName) return toast(f.place ? "Name the new wallet." : "Choose a wallet.", "error");
        const sameGoal = f.goalId === NEW && state.goals.find(g => low(g.name) === low(gName)), samePlace = f.place === NEW && names.find(n => low(n) === low(pName));
        goal = { goalId: f.goalId === NEW ? sameGoal ? sameGoal.id : uid("goal") : f.goalId, place: f.place === NEW ? samePlace || pName : f.place };
        if (f.goalId === NEW && !sameGoal) actions.addGoal({ id: goal.goalId, name: gName, target: +f.target, deadline: "" });
        if (f.place === NEW && !samePlace) actions.addCashAccount({ id: uid("acct"), name: pName, balance: 0 });
        const patch = { goalId: goal.goalId, goalPlace: goal.place, ...(last.goalId === goal.goalId ? {} : { thenGoalId: null }) };
        if (bill.type === "rec") actions.updateRecurring(bill.refId, patch);
      }
      onPay({ date: f.date, amount: +f.amount, accountId: f.accountId || null, goal });
      if (f.accountId) actions.setSetting("lastAccount", f.accountId);
      if (kept) walletCheer();
      toast(bill.name + " paid " + fmtMoney(+f.amount, { dec: +f.amount % 1 ? 2 : 0 }) + "." + (kept ? " " + fmtMoney(+f.amount) + " added to " + (f.goalId === NEW ? f.goalName.trim() : state.goals.find(g => g.id === f.goalId).name) + ", in " + goal.place + "." : !asks && last.goalId ? " Added to " + state.goals.find(g => g.id === last.goalId).name + "." : ""), "success"); onClose();
    };
    const amount = h(Field, { label: "How much did you pay? (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount"), autoFocus: !asks })), diff = M.r2((+f.amount || 0) - bill.amount);
    const changed = diff !== 0 && +f.amount > 0 && h("div", { className: "wide lx-note", role: "status" }, "Planned " + fmtMoney(bill.amount, { dec: 2 }) + ", so that's " + fmtMoney(Math.abs(diff), { dec: 2 }) + (diff > 0 ? " more." : " less.") + " Only this month's payment changes.");
    const when = h(Field, { label: "Date paid" }, h(Input, { type: "date", value: f.date, onChange: set("date") })), from = h("div", { className: "wide" }, h(Field, { label: "Paid from" }, h(Select, { value: f.accountId, onChange: set("accountId"), options: accountOptions(state) })));
    const enter = e => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); pay(asks); } };
    if (!asks) return h(Modal, { open: true, onClose, width: 460, title: "Pay " + bill.name, footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: () => pay(false) }, "Mark paid")) }, h("div", { className: "lx-form", onKeyDown: enter }, amount, when, from, changed));
    const places = [...names, ...(last.place && !known ? [last.place] : [])];
    return h(Modal, { open: true, onClose, width: 520, title: "Pay " + bill.name, footer: h(F, null, h(Button, { onClick: () => pay(false), style: { marginRight: "auto" } }, "Paid, not for a goal"), h(Button, { variant: "primary", onClick: () => pay(true) }, "Pay and add to goal")) },
      h("div", { className: "lx-form", onKeyDown: enter }, amount, when,
        h(Field, { label: "Add it to this goal" }, h(Select, { value: f.goalId, onChange: set("goalId"), "aria-label": "Goal", options: [...(f.goalId ? [] : [{ value: "", label: "Choose a goal" }]), ...state.goals.map(g => ({ value: g.id, label: g.name })), { value: NEW, label: "New goal" }] })),
        h(Field, { label: "Keep it in this wallet" }, h(Select, { value: f.place, onChange: set("place"), "aria-label": "Wallet", options: [...(f.place ? [] : [{ value: "", label: "Choose a wallet" }]), ...places.map(n => ({ value: n, label: n })), { value: NEW, label: "New wallet" }] })),
        f.goalId === NEW && h(F, null, h(Field, { label: "Name of the goal" }, h(Input, { value: f.goalName, onChange: set("goalName") })), h(Field, { label: "How much to save (₱)" }, h(Input, { type: "number", mono: true, min: "0", value: f.target, onChange: set("target") }))),
        f.place === NEW && h("div", { className: "wide" }, h(Field, { label: "Name of the wallet" }, h(Input, { value: f.placeName, onChange: set("placeName"), placeholder: "For example, GCash" }))),
        from, changed,
        h("div", { className: "wide lx-small lx-muted" }, "It still counts as an expense. The money shows in your goal and your wallet, and undoing the payment takes it out again.")));
  }

  // On a paid bill: put the amount right.
  function PaidAmount({ tx, planned }) {
    const { actions } = useStore(), toast = useToast(), [v, setV] = useState(tx.amount);
    useEffect(() => { setV(tx.amount); }, [tx.amount]);
    return h("div", { className: "lx-form", style: { alignItems: "end" } }, h(Field, { label: "How much did you pay? (₱)", hint: "Planned " + fmtMoney(planned, { dec: 2 }) }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: v, onChange: setV })),
      +v !== tx.amount && h("div", { style: { alignSelf: "center" } }, h(Button, { onClick: () => { if (!(+v > 0)) return toast("Enter the amount you paid.", "error"); actions.updateTransaction(tx.id, { amount: +v }); toast("Payment changed to " + fmtMoney(+v, { dec: 2 }) + ".", "success"); } }, "Save amount")));
  }

  // Pick which bills ask.
  function GoalBills({ bills }) {
    const { state, actions } = useStore(), [open, setOpen] = useState(false);
    const seen = new Set(), rows = [...state.recurring.filter(r => r.kind !== "income").map(r => ({ id: r.id, name: r.particular, amount: r.amount, on: !!r.keep, rec: true })), ...bills.filter(b => b.type === "once").map(b => ({ id: b.id, name: b.name, amount: b.amount, on: asksGoal(state, b) }))].filter(r => !seen.has(r.id) && seen.add(r.id)).sort((a, b) => a.name.localeCompare(b.name));
    if (!rows.length) return null;
    return h(F, null, h(Button, { onClick: () => setOpen(true) }, "Bills for goals"),
      open && h(Modal, { open: true, onClose: () => setOpen(false), width: 480, title: "Bills for goals", footer: h(Button, { variant: "primary", onClick: () => setOpen(false) }, "Done") },
        h("p", { style: { margin: "0 0 12px" } }, "Tick the bills whose money you keep. Each time you mark one paid, Ledger asks which goal and which wallet."),
        h("div", { style: { border: "1px solid var(--border)", borderRadius: "var(--radius)" } }, rows.map(r => h("label", { key: r.id, className: "lx-line", style: { cursor: "pointer" } },
          h("input", { type: "checkbox", checked: r.on, onChange: e => r.rec ? actions.updateRecurring(r.id, { keep: e.target.checked }) : actions.updatePlannedExpense(r.id, { keep: e.target.checked }) }), h("span", { className: "lx-grow lx-cut" }, r.name), h("span", { className: "lx-num lx-muted" }, fmtMoney(r.amount)))))));
  }
  Object.assign(window, { asksGoal, billOf, PayModal, PaidAmount, GoalBills });
})();
