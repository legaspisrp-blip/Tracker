// ============================================================================
// start-date.js — One start date for all records (state.trackFrom)
//   Money.periodsFor and Money.billsFor leave out everything before it.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment;
  // In December people start with January; otherwise with the current month.
  const nextStartDate = () => { const t = todayISO(); return (t.slice(5, 7) === "12" ? Money.shiftMonth(t.slice(0, 7), 1) : t.slice(0, 7)) + "-01"; };
  function StartDate({ banner }) {
    const { state, actions } = useStore(), toast = useToast(), [f, setF] = useState(null), T = state.trackFrom;
    if (banner && T) return null;
    const show = () => setF({ date: T || nextStartDate(), amount: String(state.opening ? state.opening.amount : 0) });
    const save = () => {
      if (!f.date || f.amount === "" || isNaN(+f.amount)) return toast("Add a date and an amount.", "error");
      actions.setStart(f.date, Money.r2(+f.amount)); toast("Your records now start on " + fmtDate(f.date, { year: true }) + ".", "success"); setF(null);
    };
    const eve = f && f.date && Money.addDays(f.date, -1);
    const modal = f && h(Modal, { open: true, onClose: () => setF(null), width: 480, title: "Start date", footer: h(F, null, h(Button, { variant: "ghost", onClick: () => setF(null) }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save start date")) },
      h("div", { className: "lx-form" },
        h(Field, { label: "Records start on" }, h(Input, { type: "date", value: f.date, onChange: date => setF({ ...f, date }) })),
        h(Field, { label: "Cash you had then (₱)" }, h(Input, { type: "number", mono: true, step: "0.01", value: f.amount, onChange: amount => setF({ ...f, amount }) })),
        f.date && h("div", { className: "wide lx-note" }, "Unpaid paydays, bills and reminders before " + fmtDate(f.date, { year: true }) + " disappear. A payday on " + fmtDate(eve) + " moves to " + fmtDate(f.date) + ", and so does any invoice or timesheet that was due earlier. Anything you already recorded stays.")));
    return banner ? h("section", { className: "lx-card lx-pad" }, h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between" } }, h("div", null, h("h2", { className: "lx-h" }, "When do your records start?"), h("div", { className: "lx-small lx-muted" }, "Set one date and everything before it disappears.")), h(Button, { variant: "primary", onClick: show }, "Set start date")), modal)
      : h(F, null, T && h(Button, { onClick: show }, "Starts " + fmtDate(T, { year: true })), modal);
  }
  Object.assign(window, { nextStartDate, StartDate });
})();
