// ============================================================================
// reconcile.js — Compare each account with what it really holds
//   state.reconciliations: [{ id, date, rows: [{ accountId, name, book, actual, how }], gap }]
//   A difference is recorded as income or spending in that account, or only the
//   balance is corrected. What the records can't explain in total (the gap) can
//   be recorded too; it has no account, because the balances are already right.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, r2 = M.r2, money = n => fmtMoney(n, { dec: 2 }), signed = n => (n > 0 ? "+" : "") + money(n);

  // Cash held minus cash the records explain. Needs an opening amount.
  function cashGap(state) {
    const o = state.opening; if (!o) return null;
    const flows = [...state.transactions.filter(t => !t.chargedCreditId).map(t => ({ date: t.date, n: t.kind === "income" ? t.amount : -t.amount })), ...goalCash(state).map(e => ({ date: e.date, n: e.amount }))];
    return r2(computeStats(state).cashOnHand - o.amount - M.sum(flows.filter(x => x.date >= o.date), x => x.n));
  }
  function applyReconcile(state, a) {
    const tx = (key, n, name, accountId) => ({ type: "ADD_TRANSACTION", payload: { id: "tx_" + a.id + "_" + key, date: a.date, particular: name || (n > 0 ? "Missing income" : "Missing spending"), amount: Math.abs(n), kind: n > 0 ? "income" : "expense", categoryId: n > 0 ? "cat-other-inc" : "cat-other-exp", accountId, note: "From reconciling" } });
    let s = state; const rows = [];
    for (const r of a.rows) {
      const x = s.cashAccounts.find(c => c.id === r.accountId); if (!x) continue;
      const book = r2(x.balance || 0), diff = r2(r.actual - book), how = !diff ? "ok" : r.how;
      if (how === "record") s = reducer(s, tx(x.id, diff, r.name, x.id)); else if (diff) s = { ...s, cashAccounts: s.cashAccounts.map(c => c === x ? { ...c, balance: r.actual } : c) };
      rows.push({ accountId: x.id, name: x.name, book, actual: r.actual, how });
    }
    const left = cashGap(s);
    if (a.gapHow === "record" && left) s = reducer(s, tx("gap", left, a.gapName, null));
    return { ...s, reconciliations: [...(s.reconciliations || []), { id: a.id, date: a.date, at: Date.now(), rows, gap: cashGap(s) }] };
  }

  function ReconcileModal({ onClose }) {
    const { state, actions } = useStore(), toast = useToast(), accounts = state.cashAccounts, today = todayISO(), start = state.opening ? state.opening.date : "";
    const [v, setV] = useState({}), [date, setDate] = useState(start > today ? start : today), [gap, setGap] = useState({ how: "", name: "" });
    const set = (id, k) => x => setV(o => ({ ...o, [id]: { ...o[id], [k]: x } }));
    const rows = accounts.map(a => { const f = v[a.id] || {}, typed = f.actual !== undefined && f.actual !== "" && !isNaN(+f.actual), actual = typed ? r2(+f.actual) : r2(a.balance || 0); return { a, f, typed, actual, diff: r2(actual - (a.balance || 0)), how: f.how || "record" }; });
    const now = cashGap(state), left = now === null ? null : r2(now + M.sum(rows.filter(r => r.how === "fix"), r => r.diff)), checked = rows.filter(r => r.typed).length;
    const save = () => {
      if (!date) return toast("Add a date.", "error");
      if (checked < rows.length) return toast("Type what each account holds. If it matches, tap Same.", "error");
      actions.reconcile({ id: "rec_" + Date.now().toString(36), date, rows: rows.map(r => ({ accountId: r.a.id, actual: r.actual, how: r.how, name: (r.f.name || "").trim() })), gapHow: gap.how, gapName: gap.name.trim() });
      toast("Reconciled.", "success"); onClose();
    };
    const recordAs = n => n > 0 ? "Record it as income" : "Record it as spending";
    return h(Modal, { open: true, onClose, width: 620, title: "Reconcile", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save, disabled: !accounts.length }, "Finish reconciling")) },
      !accounts.length ? "Add your accounts on Cash Checker first." : h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
        h("div", null, "Open your bank app and count your cash. Type what each account really holds."),
        h("div", { style: { border: "1px solid var(--border)", borderRadius: "var(--radius)" } }, rows.map(({ a, f, typed, diff, how }) => h("div", { key: a.id, className: "lx-line rcn" },
          h("div", { className: "lx-grow", style: { minWidth: 120 } }, h("strong", null, a.name), h("div", { className: "lx-small lx-muted lx-num" }, "Ledger says " + money(a.balance || 0))),
          h(Button, { size: "sm", onClick: () => set(a.id, "actual")(String(r2(a.balance || 0))) }, "Same"),
          h("div", { style: { width: 140 } }, h(Input, { type: "number", mono: true, step: "0.01", value: f.actual === undefined ? "" : f.actual, onChange: set(a.id, "actual"), placeholder: "Really holds", "aria-label": a.name + " really holds" })),
          typed && h("div", { className: "lx-small lx-num rcn-d", role: "status", style: { color: !diff ? "var(--up)" : "var(--text)" } }, !diff ? "Matches" : signed(diff)),
          diff !== 0 && h("div", { className: "lx-form", style: { flexBasis: "100%" } },
            h(Select, { value: how, onChange: set(a.id, "how"), options: [{ value: "record", label: recordAs(diff) }, { value: "fix", label: "Only correct the balance" }], "aria-label": "What to do for " + a.name }),
            how === "record" && h(Input, { value: f.name || "", onChange: set(a.id, "name"), placeholder: diff > 0 ? "What was it? For example, interest" : "What was it? For example, groceries", "aria-label": "Name for " + a.name }))))),
        left !== null && left !== 0 && h("div", { className: "lx-note", style: { display: "flex", flexDirection: "column", gap: 10 } },
          h("div", null, left > 0 ? "In total you hold " + money(left) + " more than your records explain." : "In total you hold " + money(-left) + " less than your records say."),
          h("div", { className: "lx-form" }, h(Select, { value: gap.how, onChange: how => setGap({ ...gap, how }), options: [{ value: "", label: "Leave it for now" }, { value: "record", label: recordAs(left) }], "aria-label": "What to do with the total difference" }),
            gap.how && h(Input, { value: gap.name, onChange: name => setGap({ ...gap, name }), placeholder: left > 0 ? "What was it? For example, salary" : "What was it? For example, groceries", "aria-label": "Name for the total difference" }))),
        left === 0 && checked === rows.length && h("div", { className: "lx-small", style: { color: "var(--up)" } }, "Your records and your cash agree."),
        now === null && h("div", { className: "lx-small lx-muted" }, "To check the total against your records too, set your opening cash on Monthly Reports, Cash flow."),
        h("div", { style: { maxWidth: 220 } }, h(Field, { label: "Date" }, h(Input, { type: "date", value: date, onChange: setDate })))));
  }
  function ReconcileButton(props) {
    const [open, setOpen] = useState(false);
    return h(F, null, h(Button, { ...props, onClick: () => setOpen(true) }, "Reconcile"), open && h(ReconcileModal, { onClose: () => setOpen(false) }));
  }
  function ReconcileHistory() {
    const { state } = useStore(), [all, setAll] = useState(false), list = [...(state.reconciliations || [])].sort((a, b) => b.at - a.at); if (!list.length) return null;
    return h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Reconciliations"), h("div", { className: "lx-small lx-muted" }, "Each time you checked Ledger against your real balances."))),
      (all ? list : list.slice(0, 4)).map(r => { const off = r.rows.filter(x => x.how !== "ok");
        return h("div", { key: r.id, className: "lx-line sv-e" }, h("span", { className: "lx-small lx-muted sv-d" }, fmtDate(r.date)), h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("div", null, off.length ? off.map(x => x.name + " " + signed(r2(x.actual - x.book)) + (x.how === "record" ? ", recorded" : ", balance corrected")).join(". ") : "Every account matched"), r.gap ? h("div", { className: "lx-small lx-muted" }, money(Math.abs(r.gap)) + (r.gap > 0 ? " more than the records explained" : " less than the records said")) : null)); }),
      list.length > 4 && h("div", { className: "lx-line" }, h(Button, { size: "sm", onClick: () => setAll(!all) }, all ? "Show fewer" : "Show all " + list.length)));
  }
  Object.assign(window, { cashGap, applyReconcile, ReconcileModal, ReconcileButton, ReconcileHistory });
})();
