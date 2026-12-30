// ============================================================================
// pay-log.js — Every payment on your debts and credit cards. View only:
//   payments are added, changed and undone in Payments or Transactions, so the
//   bill, the wallet and the balance always move together.
// ============================================================================
(function () {
  const h = React.createElement, M = Money, SHOW = 15;

  // Newest first, each with what was left once it was made. Works back from
  // today's balance, so the top row always matches the table above it.
  function logOf(state, x, credit) {
    const signed = t => credit ? (t.creditId === x.id ? -t.amount : 0) + (t.chargedCreditId === x.id ? t.amount : 0) : -M.debtMonths(x, t) * (x.monthlyPayment || 0);
    const list = state.transactions.filter(t => credit ? t.creditId === x.id || t.chargedCreditId === x.id : t.debtId === x.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    let left = credit ? x.balance || 0 : M.debtRemaining(x);
    const rows = list.map(t => { const row = { t, x, left: M.r2(Math.max(0, left)), charge: credit && t.chargedCreditId === x.id }; left -= signed(t); return row; });
    return { rows, before: credit ? M.r2(Math.max(0, left)) : M.r2(Math.max(0, (x.paidMonths || 0) * (x.monthlyPayment || 0) + M.sum(list, signed))) };
  }

  function PayLog({ credit }) {
    const { state } = useStore(), [pick, setPick] = useState(""), [all, setAll] = useState(false);
    const items = credit ? state.creditAccounts : state.debts, one = items.find(x => x.id === pick);
    const logs = (one ? [one] : items).map(x => logOf(state, x, credit));
    const rows = logs.flatMap(l => l.rows).sort((a, b) => b.t.date.localeCompare(a.t.date) || (b.t.createdAt || 0) - (a.t.createdAt || 0)), shown = all ? rows : rows.slice(0, SHOW);
    const paid = M.r2(M.sum(rows.filter(r => !r.charge), r => r.t.amount)), charged = M.r2(M.sum(rows.filter(r => r.charge), r => r.t.amount)), money = n => fmtMoney(n, { dec: 2 });
    return h("section", { className: "lx-card" },
      h("div", { className: "lx-pad lx-row lx-wrap", style: { justifyContent: "space-between" } },
        h("div", null, h("h2", { className: "lx-h" }, "Payment log"), h("div", { className: "lx-small lx-muted" }, rows.length ? money(paid) + " paid" + (charged ? ", " + money(charged) + " charged" : "") + ". " : "", "View only. To fix a payment, open it in " + (credit ? "Transactions" : "Payments") + ".")),
        h("div", { style: { minWidth: 180 } }, h(Select, { value: pick, onChange: v => { setPick(v); setAll(false); }, "aria-label": credit ? "Card to show" : "Debt to show", options: [{ value: "", label: credit ? "All cards" : "All debts" }, ...items.map(x => ({ value: x.id, label: x.name }))] }))),
      !rows.length ? h("div", { className: "lx-line lx-muted" }, "No payments yet. They show here once you mark a bill paid.")
        : shown.map(({ t, x, left, charge }) => {
          const a = state.cashAccounts.find(c => c.id === t.accountId), pe = t.plannedExpenseId && state.plannedExpenses.find(e => e.id === t.plannedExpenseId);
          const about = [charge ? "Charged: " + t.particular : pe && "for the " + fmtDate(pe.dueDate) + " bill", a && "from " + a.name].filter(Boolean).join(", ");
          return h("div", { key: t.id + (charge ? "c" : ""), className: "lx-line pl-row" }, h("span", { className: "lx-small lx-muted pl-d" }, fmtDate(t.date, { year: true })),
            h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("div", { className: "lx-cut" }, x.name), about && h("div", { className: "lx-small lx-muted" }, about)),
            h("div", { style: { textAlign: "right" } }, h("div", { className: "lx-num", style: { fontWeight: 600, color: charge ? "var(--down)" : "var(--up)" } }, (charge ? "+" : "−") + money(t.amount)), h("div", { className: "lx-small lx-muted lx-num" }, money(left) + " left")));
        }),
      rows.length > shown.length && h("div", { className: "lx-line" }, h(Button, { onClick: () => setAll(true) }, "Show all " + rows.length)),
      one && logs[0].before > 0.5 && h("div", { className: "lx-line lx-small lx-muted" }, credit ? money(logs[0].before) + " was already owed before the entries here." : money(logs[0].before) + " was already paid before the entries here."));
  }
  Object.assign(window, { PayLog });
})();
