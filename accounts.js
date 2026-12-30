// ============================================================================
// accounts.js — The accounts list on Cash Checker, and the one-time question
// about savings logged before they were tied to account balances
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;

  function SavingsCheck() {
    const { state, actions } = useStore(), toast = useToast(), late = M.unlinkedSavings(state), rows = Object.entries(late);
    if (!rows.length) return null;
    const name = id => state.cashAccounts.find(a => a.id === id).name;
    const answer = add => { actions.linkSavings(add); toast(add ? "Added to your balances." : "Balances left as they were.", "success"); };
    return h("section", { className: "lx-card lx-pad", style: { display: "flex", flexDirection: "column", gap: 12 } },
      h("div", null, h("h2", { className: "lx-h" }, "Are these savings already in your balances?"), h("div", { className: "lx-small lx-muted" }, "You logged them on Goals before savings were linked to accounts.")),
      h("div", null, rows.map(([id, n]) => { const a = state.cashAccounts.find(x => x.id === id); return h("div", { key: id, className: "lx-num" }, h("strong", null, name(id)), ": " + fmtMoney(n, { dec: 2 }) + " saved, balance is " + fmtMoney(a.balance, { dec: 2 })); })),
      h("div", { className: "lx-row lx-wrap" }, h(Button, { variant: "primary", onClick: () => answer(true) }, "No, add them"), h(Button, { onClick: () => answer(false) }, "Yes, already included")));
  }

  function AccountsPanel() {
    const { state, computed } = useStore(), [form, setForm] = useState(null), held = M.savedByPlace(state), list = state.cashAccounts, last = [...(state.reconciliations || [])].sort((a, b) => b.at - a.at)[0];
    const total = (label, n, sub) => h("div", { className: "lx-line" }, h("div", { className: "lx-grow" }, label, sub && h("div", { className: "lx-small lx-muted" }, sub)), h("strong", { className: "lx-num" }, fmtMoney(n, { dec: 2 })));
    return h("section", { className: "lx-card" },
      h("div", { className: "hd" }, h("h2", { className: "lx-h" }, "Accounts"), h("div", { className: "lx-row lx-wrap" }, list.length > 0 && h(MoveMoneyButton, { size: "sm", variant: "primary" }), list.length > 0 && h(ReconcileButton, { size: "sm" }), h(Button, { size: "sm", icon: ICONS.plus, onClick: () => setForm("new") }, "Add account"))),
      list.length > 0 && list.every(a => !a.balance) && h("div", { className: "lx-small lx-muted", style: { padding: "0 18px 12px" } }, "Enter what each account holds today. Paydays, bills and savings move it from there."),
      list.map(a => { const s = held.get(a.name.toLowerCase()) || 0;
        return h("div", { key: a.id, className: "lx-line" }, h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("strong", null, a.name), s > 0 && h("div", { className: "lx-small lx-muted" }, fmtMoney(s) + " of goal savings kept here")),
          h("strong", { className: "lx-num", style: a.balance < 0 ? { color: "var(--down)" } : null }, fmtMoney(a.balance, { dec: 2 })), h(IconBtn, { icon: ICONS.edit, title: "Edit " + a.name, onClick: () => setForm(a) })); }),
      computed.savingsOutside > 0 && total("Savings outside these accounts", computed.savingsOutside, "Say which account holds them on Goals"),
      total(h("strong", null, "Cash on hand"), computed.cashOnHand, last && "Last reconciled " + fmtDate(last.date, { year: true })),
      h(AccountForm, { open: !!form, account: form === "new" ? null : form, onClose: () => setForm(null) }));
  }
  Object.assign(window, { SavingsCheck, AccountsPanel });
})();
