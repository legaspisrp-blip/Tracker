// ============================================================================
// cash-records.js — Opening cash, bills whose money goes into a goal, and
// correction files
//   state.opening: { date, amount }. Later months follow from the records.
//   A savings entry with txId is a bill counted as spending while the money
//   stays yours, in a goal. Undoing the payment removes the entry too.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, r2 = M.r2, low = s => (s || "").trim().toLowerCase();

  // Goal movements that change cash without being income or spending.
  const goalCash = state => (state.savingsLog || []).filter(e => e.txId && e.kind === "in" || e.kind === "out" && !e.accountId).map(e => ({ id: e.id, date: e.date, goalId: e.goalId, amount: e.kind === "in" ? e.amount : -e.amount }));
  function cashFlows(state) {
    return [...state.transactions.filter(t => t.date && !t.chargedCreditId).map(t => ({ date: t.date, n: t.kind === "income" ? t.amount : -t.amount })), ...goalCash(state).map(e => ({ date: e.date, n: e.amount }))];
  }
  // Opening and closing cash for a month, and cash no record explains.
  function cashFor(state, month, cashNow) {
    const from = month + "-01", next = M.shiftMonth(month, 1) + "-01", all = cashFlows(state), add = ok => r2(M.sum(all.filter(x => ok(x.date)), x => x.n));
    const inMonth = add(d => d >= from && d < next), later = all.some(x => x.date >= next), o = state.opening;
    if (!o) { const closing = r2(cashNow - add(d => d >= next)); return { opening: r2(closing - inMonth), closing, gap: 0 }; }
    const opening = r2(o.amount + (from >= o.date ? add(d => d >= o.date && d < from) : -add(d => d >= from && d < o.date)));
    const known = next > o.date && !later;
    return { opening, closing: r2(opening + inMonth), gap: known ? r2(cashNow - opening - inMonth) : 0, set: true };
  }
  // Where a bill's money goes, if its rule names a goal.
  function setAsideFor(state, bill) {
    const rec = bill && bill.type === "rec" && state.recurring.find(r => r.id === bill.refId); if (!rec || !rec.goalId) return null;
    const G = id => state.goals.find(g => g.id === id), a = G(rec.goalId), b = G(rec.thenGoalId), g = a && a.deadline && b && bill.dueDate > a.deadline ? b : a;
    return g ? { goalId: g.id, place: rec.goalPlace || "" } : null;
  }
  function setAsideEntry(state, tx, to) {
    if (!to || !to.goalId || !state.goals.some(g => g.id === to.goalId)) return null;
    const a = state.cashAccounts.find(x => low(x.name) === low(to.place));
    return { id: "sav_" + tx.id, txId: tx.id, goalId: to.goalId, kind: "in", date: tx.date, amount: tx.amount, place: a ? a.name : to.place || "", to: "", accountId: null, already: false, acct: a ? { [a.id]: tx.amount } : {}, note: tx.particular, addedAt: Date.now() };
  }

  function GoalPick({ value, onChange }) {
    const { state } = useStore(), v = value || { goalId: "", place: "" }, places = state.cashAccounts.map(a => a.name);
    if (!state.goals.length) return null;
    return h(F, null,
      h(Field, { label: "Money goes into a goal" }, h(Select, { value: v.goalId, onChange: goalId => onChange({ ...v, goalId }), options: [{ value: "", label: "No, it's spent" }, ...state.goals.map(g => ({ value: g.id, label: g.name }))] })),
      v.goalId && h(Field, { label: "Kept in" }, h(Select, { value: v.place, onChange: place => onChange({ ...v, place }), options: [{ value: "", label: "Not in an account yet" }, ...places.map(p => ({ value: p, label: p })), ...(v.place && !places.includes(v.place) ? [{ value: v.place, label: v.place }] : [])] })));
  }
  // On a paid bill: where its money went, or a way to say so now.
  function PaidGoal({ tx }) {
    const { state, actions } = useStore(), toast = useToast(), [to, setTo] = useState({ goalId: "", place: "" }), e = (state.savingsLog || []).find(x => x.txId === tx.id);
    if (e) return h("div", { className: "lx-small" }, "This money is in the goal ", h("strong", null, (state.goals.find(g => g.id === e.goalId) || {}).name), e.place && ", kept in " + e.place, ".");
    return state.goals.length ? h("div", { className: "lx-form", style: { alignItems: "end" } }, h(GoalPick, { value: to, onChange: setTo }), to.goalId && h("div", { className: "wide" }, h(Button, { onClick: () => { actions.setAside(tx.id, to); toast("Added to the goal. It still counts as spending.", "success"); } }, "Add it to the goal"))) : null;
  }

  function OpeningCash() {
    const { state, actions } = useStore(), toast = useToast(), [open, setOpen] = useState(false), [f, setF] = useState(null);
    const show = () => { setF({ amount: "0", date: todayISO().slice(0, 4) + "-01-01", ...state.opening }); setOpen(true); };
    const save = () => { if (f.amount === "" || isNaN(+f.amount) || !f.date) return toast("Add an amount and a date.", "error"); actions.setOpening({ date: f.date, amount: r2(+f.amount) }); toast("Opening cash saved.", "success"); setOpen(false); };
    return h(F, null, h(Button, { size: "sm", onClick: show }, state.opening ? "Change opening cash" : "Set opening cash"),
      open && h(Modal, { open: true, onClose: () => setOpen(false), width: 460, title: "Opening cash", footer: h(F, null, h(Button, { variant: "ghost", onClick: () => setOpen(false) }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save opening cash")) },
        h("p", { style: { margin: "0 0 14px" } }, "What you had when these records start. Every month after that follows from your entries."),
        h("div", { className: "lx-form" }, h(Field, { label: "Amount (₱)" }, h(Input, { type: "number", mono: true, step: "0.01", value: f.amount, onChange: amount => setF({ ...f, amount }) })), h(Field, { label: "At the start of" }, h(Input, { type: "date", value: f.date, onChange: date => setF({ ...f, date }) })))));
  }

  // --- Correction files -----------------------------------------------------
  // A private file that puts named records right. It describes the end result,
  // so loading it twice changes nothing the second time.
  function applyFix(state, fix) {
    const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), hit = (x, w) => low(x.name) === low(w.name) || !!w.match && new RegExp(w.match, "i").test(x.name);
    let s = { ...state, savingsLog: [...(state.savingsLog || [])] };
    if (fix.opening) s.opening = fix.opening;
    const p = fix.pay, was = p && (s.payLog || {})[p.from];
    if (was && was.received && s.incomeSources.some(x => x.id === p.source)) {
      const tx = s.transactions.find(t => t.payKey === p.from), src = s.incomeSources.find(x => x.id === p.source), id = "tx_inc_" + p.to;
      const { received, actual, receivedDate, txId, sent, ...rest } = was;
      s.payLog = { ...s.payLog, [p.from]: rest, [p.to]: { ...s.payLog[p.to], sent: true, received: true, actual, receivedDate, txId: id } };
      if (tx) s.transactions = s.transactions.map(t => t === tx ? { ...t, id, particular: src.name, sourceId: src.id, categoryId: src.categoryId || t.categoryId, payKey: p.to, note: p.note || "" } : t);
      s.incomeSources = s.incomeSources.map(x => x === src && p.startDate && x.startDate > p.startDate ? { ...x, startDate: p.startDate } : x);
    }
    if (p && p.payDate && (s.payLog[p.to] || {}).received) s.payLog = { ...s.payLog, [p.to]: { ...s.payLog[p.to], payDate: p.payDate } };
    // Paydays and income on one date move to another; later paydays keep their schedule.
    if (fix.shift) {
      const { from, to } = fix.shift, log = { ...s.payLog };
      for (const q of M.periodsFor(s, from, from)) log[q.key] = { ...log[q.key], payDate: to };
      for (const k in log) if (log[k].receivedDate === from) log[k] = { ...log[k], receivedDate: to };
      s.payLog = log;
      s.transactions = s.transactions.map(t => t.kind === "income" && t.date === from ? { ...t, date: to } : t);
      s.expectedIncome = s.expectedIncome.map(e => e.expectedDate === from ? { ...e, expectedDate: to } : e);
    }
    const acc = {}, goal = {};
    for (const w of fix.accounts || []) {
      let a = s.cashAccounts.find(x => low(x.name) === low(w.name)) || s.cashAccounts.find(x => hit(x, w));
      if (a) s.cashAccounts = s.cashAccounts.map(x => x.id === a.id ? { ...x, balance: w.balance } : x); else { a = { id: uid("acct"), name: w.name, kind: w.kind, balance: w.balance }; s.cashAccounts = [...s.cashAccounts, a]; }
      acc[w.name] = a;
    }
    for (const w of fix.goals || []) {
      let g = s.goals.find(x => low(x.name) === low(w.name)) || s.goals.find(x => hit(x, w));
      if (!g) { g = { id: uid("goal"), name: w.name, target: w.target, deadline: w.deadline, saved: 0 }; s.goals = [...s.goals, g]; }
      goal[w.name] = g.id;
      // "Say where it is" entries become plain additions; balances are set above.
      s.savingsLog = s.savingsLog.map(e => e.goalId !== g.id ? e : { ...e, acct: e.acct || {}, ...(e.kind === "move" && !e.place ? { kind: "in", place: e.to, to: "" } : {}) });
    }
    const saved = (id, n) => { s.goals = s.goals.map(g => g.id === id ? { ...g, saved: r2(n) } : g); }, mine = id => s.savingsLog.filter(e => e.goalId === id), logged = id => M.sum(mine(id), M.savingEffect), total = id => s.goals.find(g => g.id === id).saved || 0;
    const entry = o => { s.savingsLog = [...s.savingsLog, { id: uid("sav"), to: "", accountId: null, already: false, acct: {}, addedAt: Date.now(), ...o }]; }, place = n => n ? acc[n].name : "";
    for (const t of fix.income || []) if (!s.transactions.some(x => x.id === t.id || x.kind === "income" && x.amount === t.amount && low(x.particular) === low(t.particular)))
      s.transactions = [...s.transactions, { id: t.id, createdAt: Date.now(), logger: "system", date: t.date, particular: t.particular, amount: t.amount, kind: "income", categoryId: t.categoryId, accountId: t.account ? acc[t.account].id : null, note: "" }];
    for (const w of fix.setAside || []) {
      const id = goal[w.goal], tx = s.transactions.find(t => t.plannedExpenseId === w.bill);
      s.recurring = s.recurring.map(r => r.id === w.rule ? { ...r, goalId: id, thenGoalId: w.then ? goal[w.then] : null, goalPlace: place(w.place) } : r);
      if (!tx || mine(id).some(e => e.txId === tx.id)) continue;
      const same = mine(id).find(e => e.kind === "in" && !e.txId && e.amount === tx.amount), loose = Math.max(0, total(id) - logged(id));
      if (same) s.savingsLog = s.savingsLog.map(e => e === same ? { ...e, txId: tx.id } : e);
      else { entry({ goalId: id, txId: tx.id, kind: "in", date: tx.date, amount: tx.amount, place: place(w.place), note: tx.particular }); saved(id, logged(id) + Math.max(0, loose - tx.amount)); }
    }
    for (const w of fix.savings || []) {
      const id = goal[w.goal], have = M.savingsPlacement(s.goals, s.savingsLog)[id], left = new Map([...have].map(x => [low(x[0]), x[1]])), used = new Set();
      for (const x of w.entries) { const k = low(place(x.place)), got = Math.min(Math.max(0, left.get(k) || 0), x.amount); left.set(k, r2((left.get(k) || 0) - got)); used.add(k); if (x.amount > got) entry({ goalId: id, kind: "in", date: x.date, amount: r2(x.amount - got), place: place(x.place), note: x.note || "" }); }
      for (const k of used) if (left.get(k) > 0) entry({ goalId: id, kind: "out", date: w.entries[0].date, amount: left.get(k), place: s.cashAccounts.find(a => low(a.name) === k).name, accountId: "corrected", note: "Corrected" });
      saved(id, logged(id));
    }
    return s;
  }
  function FixModal({ fix, ready, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), next = useMemo(() => applyFix(state, fix), [state, fix]), money = n => fmtMoney(n || 0, { dec: 2 });
    const cash = s => computeStats(s).cashOnHand, month = fix.opening.date.slice(0, 7), A = cashFor(state, month, cash(state)), B = cashFor(next, month, cash(next)), rows = [["Opening cash", A.opening, B.opening], ["Cash on hand", cash(state), cash(next)]];
    for (const a of next.cashAccounts) { const o = state.cashAccounts.find(x => x.id === a.id); if (!o || o.balance !== a.balance) rows.push([a.name + (o ? "" : " (new account)"), o ? o.balance : null, a.balance]); }
    for (const g of next.goals) { const o = state.goals.find(x => x.id === g.id); if (!o || o.saved !== g.saved) rows.push([g.name + (o ? " goal" : " (new goal)"), o ? o.saved : null, g.saved]); }
    const moved = fix.shift ? M.periodsFor(state, fix.shift.from, fix.shift.from).filter(q => (next.payLog[q.key] || {}).payDate === fix.shift.to && !(fix.pay && q.key === fix.pay.from && q.received)).map(q => q.source.name) : [];
    const again = fix.pay && (state.payLog[fix.pay.from] || {}).received ? next.incomeSources.filter(x => x.id === fix.pay.from.split("|")[0]).map(x => x.name) : [], movers = [...new Set([...moved, ...again])];
    const texts = [...(movers.length && fix.shift ? ["Paydays on " + fmtDate(fix.shift.from, { year: true }) + " move to " + fmtDate(fix.shift.to, { year: true }) + ": " + movers.join(", ") + ". Later paydays keep their schedule"] : []), ...next.transactions.filter(t => !state.transactions.some(x => x.id === t.id)).map(t => { const old = fix.pay && t.payKey === fix.pay.to && state.transactions.find(x => x.payKey === fix.pay.from); return old ? money(t.amount) + " pay changes from " + old.particular + " to " + t.particular : t.particular + " of " + money(t.amount) + " is added as income"; }),
      ...next.savingsLog.filter(e => e.txId && !(state.savingsLog || []).some(x => x.txId === e.txId)).map(e => next.transactions.find(t => t.id === e.txId).particular + " of " + money(e.amount) + " stays an expense, and its money goes into " + next.goals.find(g => g.id === e.goalId).name)];
    const changed = texts.length || SyncMerge.canon(SyncMerge.shared(state)) !== SyncMerge.canon(SyncMerge.shared(next));
    const run = () => { downloadBackup(state); actions.backupNow(); actions.applyFix(fix); toast("Records corrected. A backup of the old ones just downloaded.", "success"); onClose(); };
    return h(Modal, { open: true, onClose, width: 600, title: fix.name, footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, changed ? "Cancel" : "Close"), changed && h(Button, { variant: "primary", disabled: !ready, onClick: run }, "Correct my records")) },
      !changed ? "Your records already match this file. There's nothing to change." : h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } },
        h("table", { className: "lx-table" }, h("thead", null, h("tr", null, h("th", null, ""), h("th", { className: "r" }, "Now"), h("th", { className: "r" }, "After"))), h("tbody", null, rows.map(r => h("tr", { key: r[0] }, h("td", null, r[0]), h("td", { className: "r lx-num lx-muted" }, r[1] == null ? "" : money(r[1])), h("td", { className: "r lx-num" }, h("strong", null, money(r[2]))))))),
        texts.length > 0 && h("ul", { style: { margin: 0, paddingLeft: 18, lineHeight: 1.6 } }, texts.map(t => h("li", { key: t }, t))),
        B.gap !== 0 && h("div", { className: "lx-note" }, B.gap > 0 ? money(B.gap) + " of your cash still has no record. It shows as its own line on the Cash flow report until you tap Reconcile and say what it was." : "Your records say you should have " + money(-B.gap) + " more than your balances show. It's its own line on the Cash flow report."),
        h("div", { className: "lx-small lx-muted" }, "Nothing else changes. A backup of your current records downloads first."), !ready && h("div", { className: "lx-note bad" }, "Waiting for this device to sync first.")));
  }
  Object.assign(window, { goalCash, cashFor, setAsideFor, setAsideEntry, GoalPick, PaidGoal, OpeningCash, applyFix, FixModal });
})();
