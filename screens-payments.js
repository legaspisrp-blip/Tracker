// ============================================================================
// screens-payments.js — Monthly bills, grouped by the paycheck that covers them
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;

  function BillModal({ bill, month, file, once, onClose, onKeep, onAdded }) {
    const { state, actions } = useStore(), toast = useToast(), isNew = !bill, [saving, setSaving] = useState(false);
    const [f, setF] = useState(bill ? { name: bill.name, amount: bill.paid ? bill.actual : bill.amount, dueDate: bill.dueDate, fundedBy: bill.fundedBy || "", payDate: M.logDate(state, todayISO()), accountId: M.defaultAccount(state), every: false, categoryId: bill.categoryId || "", goal: setAsideFor(state, bill) }
      : { name: "", amount: "", dueDate: month + "-01", fundedBy: "", accountId: "", every: !once, categoryId: "cat-other-exp" }), [del, setDel] = useState(false), one = !!bill && bill.type === "once" && !(state.plannedExpenses.find(e => e.id === bill.id) || {}).recurringId;
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const rc = useReceipt(bill || {}, bill ? bill.paid ? bill.actual : bill.amount : 0, file);
    // Saves the receipt first, so a failure leaves the bill as it was and the dialog open.
    const withReceipt = then => async () => {
      if (rc.d) { setSaving(true); try { await rc.save(); } catch (e) { toast("Couldn't save the receipt: " + e.message, "error"); setSaving(false); return; } }
      then();
    };
    const sources = [{ value: "", label: "Not assigned" }, ...state.incomeSources.filter(s => !s.archived).map(s => ({ value: s.id, label: s.name }))];
    const rule = bill && (bill.type === "rec" ? "recurring" : bill.type === "debt" ? "debts" : null);
    const valid = () => !(f.name.trim() && +f.amount > 0 && f.dueDate) ? (toast("Add a name, an amount and a due date.", "error"), false)
      : state.trackFrom && f.dueDate < state.trackFrom ? (toast("Your records start on " + fmtDate(state.trackFrom, { year: true }) + ". Pick a due date from then on.", "error"), false) : true;
    // The same bill, already in the month it is due.
    const low = s => s.trim().toLowerCase(), twin = isNew && f.name.trim() && f.dueDate ? M.billsFor(state, f.dueDate.slice(0, 7), todayISO()).find(b => low(b.name) === low(f.name) && !b.skipped) : null;
    const save = () => { if (valid()) withReceipt(saveBill)(); }, pay = () => { if (valid()) withReceipt(payBill)(); };
    // "Every month" also remembers the goal. The follow-on goal stays unless the goal changed.
    const goalRule = () => { const was = setAsideFor(state, bill) || {}, g = f.goal || {}; return (was.goalId || "") === (g.goalId || "") ? { goalPlace: g.place || "" } : { goalId: g.goalId || null, goalPlace: g.place || "", thenGoalId: null }; };
    const saveBill = () => {
      if (isNew) {
        const base = { particular: f.name.trim(), amount: +f.amount, categoryId: f.categoryId, fundedBy: f.fundedBy || null };
        if (f.every) actions.addRecurring({ ...base, kind: "expense", frequency: "monthly", dueDay: +f.dueDate.slice(8), startMonth: f.dueDate.slice(0, 7), accountId: null });
        else actions.addPlannedExpense({ ...base, dueDate: f.dueDate, custom: true, note: "" });
      } else {
        const patch = { dueDate: f.dueDate, fundedBy: f.fundedBy };
        if (+f.amount !== bill.amount) { patch.amount = +f.amount; patch.custom = true; }
        if (one) { patch.particular = f.name.trim(); patch.categoryId = f.categoryId || null; }
        actions.setBill(bill, patch);
        if (f.every && bill.type === "rec") actions.updateRecurring(bill.refId, { amount: +f.amount, fundedBy: f.fundedBy || null, dueDay: +f.dueDate.slice(8), ...goalRule() });
        if (f.every && bill.type === "debt") actions.updateDebt(bill.refId, { fundedBy: f.fundedBy || null, dueDay: +f.dueDate.slice(8) });
      }
      toast(isNew ? f.name.trim() + " added, due " + fmtDate(f.dueDate, { year: true }) + "." : "Bill saved.", "success"); if (isNew && onAdded) onAdded(f.dueDate.slice(0, 7)); onClose();
    };
    const part = !!bill && bill.got > 0;
    const payBill = () => {
      // Ask for the goal here too, unless one is already picked in this window.
      // The same for part of it: that window asks about the rest.
      if (part || +f.amount < bill.amount || asksGoal(state, bill) && !(f.goal && f.goal.goalId)) { onKeep({ ...bill, fundedBy: f.fundedBy }, { amount: part ? bill.left : +f.amount, date: f.payDate, accountId: f.accountId }); return onClose(); }
      if (f.every && bill.type === "rec") actions.updateRecurring(bill.refId, goalRule());
      actions.payBill({ ...bill, fundedBy: f.fundedBy }, { date: f.payDate, amount: +f.amount, accountId: f.accountId || null, goal: f.goal && f.goal.goalId ? f.goal : null });
      if (f.accountId) actions.setSetting("lastAccount", f.accountId);
      toast(bill.name + " paid.", "success"); onClose();
    };
    const txs = bill ? state.transactions.filter(t => t.plannedExpenseId === bill.id) : [], tx = txs.length === 1 ? txs[0] : null, many = txs.length > 1 && h(BillPayments, { bill, list: txs });
    if (bill && bill.paid) return h(Modal, { open: true, onClose, title: bill.name, width: 520, footer: h(F, null, h(Button, { danger: true, style: { marginRight: "auto" }, onClick: () => { actions.unpayBill(bill.id); toast("Payment removed."); onClose(); } }, many ? "Undo all payments" : "Undo payment"), rc.d ? h(Button, { variant: "primary", disabled: rc.busy || saving, onClick: withReceipt(() => { toast("Receipt saved.", "success"); rc.clear(); setSaving(false); }) }, saving ? "Saving…" : "Save receipt") : h(Button, { variant: "primary", onClick: onClose }, "Close")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 18 } }, many, tx && h(PaidAmount, { tx, planned: bill.amount }), h("div", { style: { fontSize: 13.5, lineHeight: 1.6 } }, "Undoing puts the money back in its account and the bill back to unpaid."), tx && h(PaidGoal, { tx }),
        h(ReceiptBox, { bill, rc, tx, paid: bill.actual, useLabel: "Change the payment to match", onUse: tx && (amount => { actions.updateTransaction(tx.id, { amount }); toast("Payment changed to " + fmtMoney(amount, { dec: 2 }) + ".", "success"); }) })));
    return h(Modal, { open: true, onClose, title: isNew ? "Add bill" : bill.name, width: 600,
      footer: h("div", { className: "lx-row lx-wrap", style: { width: "100%", justifyContent: "flex-end" } }, part ? h(Button, { style: { marginRight: "auto" }, onClick: () => { actions.setBill(bill, { part: false }); toast(bill.name + " is done. Nothing more is owed.", "success"); onClose(); } }, "I don't owe the rest") : !isNew && h(Button, { onClick: () => { actions.setBill(bill, { status: bill.skipped ? "pending" : "skipped" }); onClose(); }, style: bill.type === "once" || bill.type === "rec" ? null : { marginRight: "auto" } }, bill.skipped ? "Bring back" : "Skip this month"),
        !isNew && !part && (bill.type === "once" || bill.type === "rec") && h(Button, { danger: true, icon: ICONS.trash, onClick: () => receiptsFor(state, bill.id).length ? toast("Remove this bill's receipt first.", "error") : setDel(true) }, "Delete"),
        h(Button, { onClick: save, disabled: rc.busy || saving }, isNew ? "Add bill" : "Save changes"), !isNew && !bill.skipped && h(Button, { variant: "primary", onClick: pay, disabled: rc.busy || saving }, saving ? "Saving…" : "Pay " + fmtMoney(part ? bill.left : +f.amount || 0))) },
      h("div", { className: "lx-form" },
        part && h("div", { className: "wide" }, h(BillPayments, { bill, list: txs })),
        h(ConfirmDialog, { open: del, onClose: () => setDel(false), danger: true, title: "Delete " + (bill || {}).name + "?", confirmLabel: "Delete bill", body: bill && bill.type === "rec" ? "It stops from " + monthLabel(bill.dueDate.slice(0, 7)) + " on. Earlier months and payments stay. To leave it out for one month only, use Skip this month." : "It's removed for good. No payment was logged for it.",
          onConfirm: () => { actions.removeBill(bill); toast(bill.name + " deleted.", "success"); onClose(); } }),
        (isNew || one) && h("div", { className: "wide" }, h(Field, { label: "Bill" }, h(Input, { value: f.name, onChange: v => set("name", v), autoFocus: isNew }))),
        twin && h("div", { className: "wide lx-note bad", role: "status" }, "You already have " + twin.name + " for " + fmtMoney(twin.amount, { dec: 2 }) + ", due " + fmtDate(twin.dueDate) + ". Adding it again makes two."),
        h(Field, { label: part ? "Full amount (₱)" : "Amount (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: v => set("amount", v) })),
        h(Field, { label: "Due" }, h(Input, { type: "date", value: f.dueDate, onChange: v => set("dueDate", v) })),
        h(Field, { label: "Paycheck that covers it" }, h(Select, { value: f.fundedBy, onChange: v => set("fundedBy", v), options: sources })),
        (isNew || one) && h(Field, { label: "Category" }, h(Select, { value: f.categoryId, onChange: v => set("categoryId", v), options: state.categories.filter(c => c.kind === "expense").map(c => ({ value: c.id, label: c.name })) })),
        !isNew && h(F, null, h(Field, { label: "Date paid" }, h(Input, { type: "date", value: f.payDate, onChange: v => set("payDate", v) })), h(Field, { label: "Paid from" }, h(Select, { value: f.accountId, onChange: v => set("accountId", v), options: accountOptions(state) })), h(GoalPick, { value: f.goal, onChange: v => set("goal", v) })),
        (isNew || rule) && h("label", { className: "wide lx-row lx-small" }, h("input", { type: "checkbox", checked: f.every, onChange: e => set("every", e.target.checked) }), isNew ? "Repeat every month" : bill.type === "debt" ? "Use this due day and paycheck every month" : "Use these details every month"),
        !isNew && !bill.skipped && h("div", { className: "wide" }, h(ReceiptBox, { bill, rc, paid: +f.amount || 0, useLabel: "Use the receipt's amount and date", onUse: (amount, date) => setF(x => ({ ...x, amount, payDate: date || x.payDate, every: false })) }))));
  }

  function LoanRow({ debt, onPace }) {
    const { state, actions } = useStore(), today = M.logDate(state, todayISO()), saved = debt.multiplier || 1;
    const [x, setX] = useState(saved);
    useEffect(() => { setX(saved); onPace(null); }, [saved]);
    const rem = M.debtRemaining(debt), now = M.debtPayoff(debt, x, today), slow = M.debtPayoff(debt, 1, today);
    const total = (debt.monthlyPayment || 0) * (debt.totalMonths || 0), pct = total ? 1 - rem / total : 0;
    const max = Math.max(5, Math.ceil(saved)), commit = () => x !== saved && actions.updateDebt(debt.id, { multiplier: x });
    const sooner = now && slow ? slow.payments - now.payments : 0;
    return h("div", { className: "lx-line", style: { display: "block", padding: "14px 16px" } },
      h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("strong", { className: "lx-cut" }, debt.name), h("span", { className: "lx-num" }, fmtMoney(rem) + " left")),
      h("div", { className: "lx-meter", style: { height: 6 }, title: Math.round(pct * 100) + "% paid" }, h("i", { style: { width: pct * 100 + "%", background: "var(--up)" } })),
      h("div", { className: "lx-row", style: { marginTop: 10 } },
        h("input", { type: "range", min: 1, max, step: 0.5, value: x, "aria-label": debt.name + " payment, times the installment", "aria-valuetext": x + " times, " + fmtMoney(debt.monthlyPayment * x) + " a month", onChange: e => { setX(+e.target.value); onPace(+e.target.value); }, onPointerUp: commit, onKeyUp: commit, onBlur: commit }),
        h("span", { className: "lx-num", style: { width: 38, textAlign: "right", fontWeight: 600 } }, x + "×")),
      h("div", { className: "lx-small lx-muted" }, h("span", { className: "lx-num" }, fmtMoney(Math.min(rem, debt.monthlyPayment * x))), " a month", now && [" · done ", h("strong", { key: 1, style: { color: "var(--text)" } }, monthLabel(now.month))], sooner > 0 && " · " + sooner + (sooner === 1 ? " month" : " months") + " sooner than 1×"));
  }

  function PaymentsScreen({ focusMonth }) {
    const { state, actions } = useStore(), toast = useToast(), today = todayISO();
    const [month, setMonth] = useState(() => focusMonth || (state.trackFrom > today ? state.trackFrom.slice(0, 7) : today.slice(8) > "20" ? M.shiftMonth(today.slice(0, 7), 1) : today.slice(0, 7)));
    const [open, setOpen] = useState(null), [fileOver, setFileOver] = useState(null), [drag, setDrag] = useState(null), [over, setOver] = useState(null);
    const soon = e => { const l = e.pays.filter(p => !p.received).map(p => fmtDate(p.payDate)); return l.length ? (e.received ? ", more" : "") + " on " + l.join(", ") + (M.extraPays(e.pays).length ? ". That's an extra paycheck" : "") : ""; };
    const halves = useMemo(() => M.budgetFor(state, month, today), [state, month, today]);
    const bills = halves.flatMap(x => x.bills), live = bills.filter(b => !b.skipped);
    const total = M.sum(live, b => b.paid ? b.actual : b.amount), paid = M.sum(live, b => b.paid ? b.actual : b.got);
    const paidBills = live.filter(b => b.paid), opened = open && open !== "new" ? bills.find(b => b.id === open.id) : null;
    const loans = state.debts.filter(d => d.status === "active");

    const [pace, setPace] = useState({}), late = live.some(b => !b.paid && b.dueDate < today), done = total > 0 && paid >= total;
    const [keep, setKeep] = useState(null);
    const past = useMemo(() => M.openBills(state, today, M.addDays(month + "-01", -1)).filter(b => b.late), [state, today, month]);
    const toggle = (b, el) => {
      if (!b.paid) return setKeep({ bill: b, el });
      actions.unpayBill(b.id); toast(b.name + " back to unpaid.");
    };
    const drop = env => {
      const b = drag; setDrag(null); setOver(null);
      if (!b || (b.fundedBy || "none") === env.id) return;
      actions.setBill(b, { fundedBy: env.source ? env.source.id : "" });
      toast(b.name + " moved to " + (env.source ? env.source.name : "not assigned") + ".", "success");
    };
    const envelope = (e, half, span) => {
      const id = half + e.id, short = e.free < 0 && e.source, base = Math.max(e.expected, e.assigned + e.aside, 1), over_ = Math.max(0, -e.free), keptS = Math.max(0, e.aside - over_), dueS = Math.max(0, e.assigned - e.paid - (over_ - (e.aside - keptS)));
      return h("article", { key: id, className: "lx-env" + (over === id ? " over" : ""),
        onDragOver: ev => { if (drag) { ev.preventDefault(); setOver(id); } }, onDragLeave: ev => { if (!ev.currentTarget.contains(ev.relatedTarget)) setOver(null); }, onDrop: ev => { ev.preventDefault(); drop(e); } },
        h("header", null,
          h("div", { className: "lx-row" }, h("span", { className: "lx-dot", style: { background: e.source ? e.source.color : "var(--faint)" } }),
            h("strong", { className: "lx-grow lx-cut", style: { fontSize: 13.5 } }, e.source ? e.source.name : "Not assigned"),
            e.source && !(e.quiet && !e.bills.length) && h("span", { className: "lx-num", style: { fontSize: 13, fontWeight: 600, color: short ? "var(--down)" : "var(--text)" } }, short ? fmtMoney(-e.free) + " short" : fmtMoney(e.free) + " free")),
          e.source && !(e.quiet && !e.bills.length) && h("div", { className: "lx-meter", "aria-hidden": true }, h("i", { style: { width: e.paid / base * 100 + "%", background: "var(--up)" } }), h("i", { style: { width: dueS / base * 100 + "%", background: "var(--border-hi)" } }), h("i", { style: { width: keptS / base * 100 + "%", background: "var(--in)" } }), short && h("i", { style: { width: -e.free / base * 100 + "%", background: "var(--down)" } })),
          h("div", { className: "lx-small lx-muted", style: { marginTop: 6 } }, e.quiet ? [e.bills.length ? fmtMoney(e.assigned) + " in bills. " : "", "No payday here.", e.next ? " Next is " + fmtDate(e.next) + "." : "", e.left && (e.left.removed ? " You deleted the one on " : " The one on ") + fmtDate(e.left.date) + (e.left.removed ? "." : " is before your start date.")] : e.source ? [fmtMoney(e.assigned), " in bills", e.aside ? " and " + fmtMoney(e.aside) + " in savings" : "", " from ", fmtMoney(e.expected), e.received ? " (received " + fmtMoney(e.received) + ")" : " expected", soon(e)] : "Drag a bill onto a paycheck, or open it to choose one."),
          e.left && h(Button, { size: "sm", style: { marginTop: 8 }, onClick: () => { actions.logPay(e.left.key, e.left.removed ? { removed: false } : { payDate: state.trackFrom }); toast(e.source.name + " payday added.", "success"); } }, e.left.removed ? "Bring it back" : "Count it on " + fmtDate(state.trackFrom))),
        e.bills.map(b => h("div", { key: b.id, className: "lx-bill" + (b.paid ? " done" : b.skipped ? " skip" : "") + (drag && drag.id === b.id ? " drag" : "") + (fileOver === b.id ? " file" : ""),
          onDragOver: ev => { if (!drag && !b.skipped && [...ev.dataTransfer.types].includes("Files")) { ev.preventDefault(); setFileOver(b.id); } }, onDragLeave: ev => { if (!ev.currentTarget.contains(ev.relatedTarget)) setFileOver(null); }, onDrop: ev => { if (fileOver !== b.id) return; ev.preventDefault(); ev.stopPropagation(); setFileOver(null); setOpen({ id: b.id, file: ev.dataTransfer.files[0] }); },
          draggable: !b.paid, onDragStart: ev => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", b.id); setDrag(b); }, onDragEnd: () => { setDrag(null); setOver(null); } },
          b.skipped ? h("span", { style: { width: 24 } }) : h(Tick, { on: b.paid, onClick: e => toggle(b, e.currentTarget), label: b.paid ? "Undo payment of " + b.name : "Mark " + b.name + " paid" }),
          h("button", { type: "button", className: "lx-linkbtn lx-grow lx-cut lx-name", onClick: () => setOpen({ id: b.id }) }, b.name, b.accountLabel && h("span", { className: "lx-muted lx-small" }, "  " + b.accountLabel), b.got > 0 && !b.skipped && h("span", { className: "lx-small lx-muted lx-num", style: { display: "block" } }, fmtMoney(b.got) + " of " + fmtMoney(b.amount) + " paid")),
          !b.paid && !b.skipped && asksGoal(state, b) && h(Chip, null, "goal"),
          !b.paid && !b.skipped && b.dueDate < today && h(Chip, { tone: "down" }, "late"),
          b.paid && (n => h("button", { type: "button", className: "lx-linkbtn rcpt-i" + (n ? " on" : ""), title: n ? "Receipt saved" : "Add receipt", "aria-label": (n ? "See receipt for " : "Add receipt for ") + b.name, onClick: () => setOpen({ id: b.id }) }, h(Glyph, { d: "M3.5 2V14L5 13L6.5 14L8 13L9.5 14L11 13L12.5 14V2Z M6 5.5H10 M6 8.5H10", size: 16 })))(receiptsFor(state, b.id).length),
          !b.skipped && b.dueDate.slice(8) !== (half === 1 ? "01" : "15") && h("span", { className: "lx-small lx-muted lx-num", style: { whiteSpace: "nowrap" } }, "due " + fmtDate(b.dueDate)),
          b.paid && M.r2(b.actual) !== M.r2(b.amount) && h("span", { className: "lx-small lx-muted lx-num" }, "planned " + fmtMoney(b.amount)),
          h("span", { className: "lx-num" }, b.skipped ? "skipped" : fmtMoney(b.paid ? b.actual : b.left)))),
        e.source && (!e.quiet || e.savings.length > 0) && h(PaySavings, { env: e, half, month, from: span.from, to: span.to }));
    };

    return h("div", { className: "lx" },
      past.length > 0 && h("div", { className: "lx-note bad lx-row lx-wrap", role: "status" }, h("span", { className: "lx-grow" }, fmtMoney(M.sum(past, b => b.amount)) + " in " + past.length + (past.length === 1 ? " bill" : " bills") + " from earlier is still unpaid."), h(Button, { size: "sm", onClick: () => setMonth(past[0].dueDate.slice(0, 7)) }, "Open " + monthLabel(past[0].dueDate.slice(0, 7)))),
      h("section", { className: "lx-card lx-pad" },
        h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between", alignItems: "flex-end" } },
          h("div", { className: "lx-row", style: { gap: 20 } }, h(Wallet, { size: 118, mood: late ? "worried" : "happy" }), h("div", null, h("div", { className: "lx-small lx-muted" }, done ? "All paid" : "Left to pay"), h("div", { className: "lx-big" }, h(Roll, { value: total - paid })), h("div", { className: "lx-small lx-muted lx-num" }, fmtMoney(paid) + " paid of " + fmtMoney(total)), paidBills.length > 0 && h("div", { className: "lx-small lx-muted" }, "Receipts saved for " + paidBills.filter(b => receiptsFor(state, b.id).length).length + " of " + paidBills.length + " paid bills"))),
          h("div", { className: "lx-row lx-wrap" }, h(Stepper, { label: monthLabel(month), onPrev: () => setMonth(m => M.shiftMonth(m, -1)), onNext: () => setMonth(m => M.shiftMonth(m, 1)), onToday: () => setMonth(M.logDate(state, today).slice(0, 7)) }), h(GoalBills, { bills }), h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setOpen("new") }, "Add bill"))),
        h("div", { className: "lx-meter", style: { height: 10, marginTop: 14 }, role: "progressbar", "aria-label": "Bills paid", "aria-valuenow": Math.round(total ? paid / total * 100 : 0), "aria-valuemin": 0, "aria-valuemax": 100 }, h("i", { style: { width: (total ? paid / total * 100 : 0) + "%", background: "var(--up)" } }))),
      !bills.length && !state.incomeSources.length ? h("div", { className: "lx-card" }, h(Empty, { icon: ICONS.expenses, title: "No bills for " + monthLabel(month), body: "Add your monthly bills, or load your 2027 plan file to bring in everything from your sheet.", padding: 50, action: h(ImportPlanButton, null) }))
        : h("div", { className: "lx-split" },
          h("div", { className: "lx-two" }, halves.map(x => h("div", { key: x.half, style: { display: "flex", flexDirection: "column", gap: 10 } },
            h("div", null, h("h2", { className: "lx-h" }, "Due the " + (x.half === 1 ? "1st" : "15th")), h("div", { className: "lx-small lx-muted" }, (x.from === x.to ? "From paydays on " + fmtDate(x.from) : "From paydays " + fmtDate(x.from) + " – " + fmtDate(x.to)) + (d => d.length ? ", and " + d.map(v => fmtDate(v)).join(", ") : "")([...new Set(x.envelopes.flatMap(e => e.pays).map(p => p.payDate).filter(d => d > x.to))].sort()) + " · ", h("span", { style: { color: x.expected < x.assigned + x.aside ? "var(--down)" : "inherit" } }, fmtMoney(x.expected - x.assigned - x.aside) + (x.aside ? " free after savings" : " left over")))),
            x.envelopes.map(e => envelope(e, x.half, x))))),
          h("section", { className: "lx-card" },
            h("div", { className: "lx-pad", style: { borderBottom: "1px solid var(--border)" } }, h("h2", { className: "lx-h" }, "Loan payoff"), h("div", { className: "lx-small lx-muted" }, "Slide to pay more each month and see when it ends.")),
            loans.length > 0 && h("div", { className: "lx-pad" }, h(DebtCurve, { debts: loans, pace, height: 170, from: M.logDate(state, today) })),
            loans.length ? loans.map(d => h(LoanRow, { key: d.id, debt: d, onPace: x => setPace(p => ({ ...p, [d.id]: x })) })) : h(Empty, { title: "No active loans", padding: 30 }))),
      (open === "new" || opened) && h(BillModal, { key: open.id || "new", bill: opened, file: open.file, month, onAdded: setMonth, onKeep: (bill, start) => setKeep({ bill, start }), onClose: () => setOpen(null) }),
      keep && h(PayModal, { bill: keep.bill, start: keep.start, onPay: o => { actions.payBill(keep.bill, o); if (keep.el) flyCoin(keep.el); }, onClose: () => setKeep(null) }));
  }
  Object.assign(window, { PaymentsScreen, BillModal });
})();
