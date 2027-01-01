// ============================================================================
// pay-sync.js — One pay period, seen from Earnings, Timesheets and Invoices
//   state.payLog[key] is the shared record. Sending from any page writes the
//   same patch: { sent, sentDate, locked, sheet, amount }. `sheet` keeps the
//   hours, rate and dollar rate as they were sent. LOG_PAY in store.js carries
//   the sent mark and the pay date over to the linked invoice.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const payByKey = (state, key) => {
    const [id, d] = String(key || "").split("|"), s = state.incomeSources.find(x => x.id === id);
    return s && d ? M.periodsFor({ ...state, incomeSources: [{ ...s, archived: false }] }, M.addDays(d, -400), M.addDays(d, 400), { includeRemoved: true, includeBeforeStart: true }).find(p => p.key === key) || null : null;
  };
  // Marked paid without being sent doesn't lock: the hours may still be missing.
  const isLocked = p => !!(p.log.locked || p.log.sent && !p.received);
  const sheetOf = (state, p, rate) => isLocked(p) && p.log.sheet || M.sheetFor(state, p, rate);
  // What sending records. The hours decide the pay expected, else the invoice.
  function sentPatch(state, p, rate, invoice) {
    const t = M.sheetFor(state, p, rate), out = { sent: true, sentDate: todayISO(), locked: true };
    if (t.hours) out.sheet = { ...t, fx: t.usd ? rate : null };
    if (p.received) return out;
    if (t.hours && !t.fixed && t.php > 0) out.amount = t.php;
    else if (invoice && invoice.total > 0 && (invoice.currency !== "USD" || rate)) { const gross = invoiceTotals(invoice).subtotal || invoice.total; out.amount = M.r2(invoice.currency === "USD" ? gross * rate : gross); }
    return out;
  }
  const REOPEN = { sent: false, sentDate: null, locked: false, sheet: null };
  // The bill's lines, from hours.
  function hoursItems(p, t) {
    const l = t.lines.filter(x => x.by !== "fixed"); if (!l.length || new Set(l.map(x => x.currency)).size > 1) return null;
    return { currency: l[0].currency, items: l.map(x => ({ desc: "Work from " + fmtDate(p.covFrom, { year: true }) + " to " + fmtDate(p.covTo, { year: true }), qty: x.qty, rate: x.amount })) };
  }
  // What the hours of a payday bill, when that isn't what its uploaded invoice says.
  const hoursBill = (state, p, rate) => { const t = sheetOf(state, p, rate), l = t.hours && hoursItems(p, t); return l ? { currency: l.currency, total: M.r2(M.sum(l.items, x => M.r2(x.qty * x.rate))), php: t.php } : null; };
  function hoursGap(state, inv, rate) {
    const p = inv.kind === "uploaded" && inv.docType === "invoice" && inv.status !== "paid" && inv.payKey && payByKey(state, inv.payKey), b = p && !p.received && hoursBill(state, p, rate);
    if (!b) return null;
    const same = (inv.currency || "PHP") === b.currency, usd = inv.currency === "USD";
    // Across currencies the dollar rate alone moves it a little, so allow 1.5%.
    if (same ? Math.abs(inv.total - b.total) < 0.01 : b.php == null || Math.abs((usd ? inv.total * rate : inv.total) - b.php) <= b.php * 0.015) return null;
    return b;
  }
  const badDate = (state, d) => !d || d < "2000" ? "Pick the date you'll be paid." : state.trackFrom && d < state.trackFrom ? "Your records start on " + fmtDate(state.trackFrom, { year: true }) + ". Pick that date or later." : null;

  function PayDateModal({ pay, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), [d, setD] = useState(pay.payDate);
    const usual = (payByKey({ ...state, payLog: { ...state.payLog, [pay.key]: { ...pay.log, payDate: null } } }, pay.key) || {}).payDate, inv = state.invoices.find(i => i.payKey === pay.key && i.docType === "invoice" && i.status !== "paid");
    const save = () => { const bad = badDate(state, d); if (bad) return toast(bad, "error"); actions.logPay(pay.key, { payDate: d === usual ? null : d }); toast(pay.source.name + " payday is now " + fmtDate(d, { year: true }) + ".", "success"); onClose(); };
    return h(Modal, { open: true, onClose, width: 440, title: "When will " + pay.source.name + " pay you?", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save pay date")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } }, h("div", { style: { maxWidth: 220 } }, h(Field, { label: "Pay date" }, h(Input, { type: "date", value: d, onChange: setD, "aria-label": "Pay date" }))),
        usual && d !== usual && h("div", null, h(Button, { size: "sm", onClick: () => setD(usual) }, "Use the usual date, " + fmtDate(usual))),
        h("div", { className: "lx-small lx-muted" }, "Only this payday moves. Earnings, Payments and reminders follow" + (inv ? ", and invoice " + (inv.number || "") + " is due on the same date." : "."))));
  }

  function SendModal({ pay, onClose }) {
    const { state, actions } = useStore(), fx = useFx(), toast = useToast(), [d, setD] = useState(pay.payDate), t = M.sheetFor(state, pay, fx.rate), line = hoursItems(pay, t);
    const inv = state.invoices.find(i => i.payKey === pay.key && i.docType === "invoice"), fresh = inv && inv.kind === "created" && inv.status === "draft" && line ? { ...inv, ...line } : null, total = fresh && invoiceTotals(fresh).total;
    const differs = fresh && (M.r2(total) !== M.r2(inv.total) || fresh.currency !== inv.currency), [match, setMatch] = useState(true), cash = (n, c) => c === "USD" ? "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }) : fmtMoney(n, { dec: 2 });
    const send = () => {
      const bad = !pay.received && badDate(state, d); if (bad) return toast(bad, "error");
      if (differs && match) actions.saveItem("invoices", { id: inv.id, ...line, total, updatedAt: Date.now() });
      const patch = sentPatch(state, pay, fx.rate, inv); if (d !== pay.payDate) patch.payDate = d;
      actions.logPay(pay.key, patch); toast("Marked as sent to " + pay.source.name + ". The hours are locked.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, width: 480, title: "Sent to " + pay.source.name + "?", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: send }, "Sent to client")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } },
        h("div", null, h("strong", { className: "lx-num" }, t.hours + (t.hours === 1 ? " hour" : " hours")), " from " + fmtDate(pay.covFrom) + " to " + fmtDate(pay.covTo), t.hours && t.php != null && !t.fixed ? [", ", h("strong", { key: 1, className: "lx-num" }, fmtMoney(t.php, { dec: 2 }))] : null, "."),
        t.usd > 0 && t.php == null && h("div", { className: "lx-note bad" }, "The dollar rate hasn't loaded, so the pay expected stays at " + fmtMoney(pay.amount) + "."),
        !pay.received && h("div", { style: { maxWidth: 220 } }, h(Field, { label: "When will you be paid?" }, h(Input, { type: "date", value: d, onChange: setD, "aria-label": "Pay date" }))),
        differs && h("label", { className: "lx-row lx-small" }, h("input", { type: "checkbox", checked: match, onChange: e => setMatch(e.target.checked) }), "Change invoice " + inv.number + " from " + cash(inv.total, inv.currency) + " to " + cash(total, fresh.currency) + " to match your hours"),
        h("div", { className: "lx-note" }, "This locks the hours, notes and dates" + (inv && inv.status === "draft" ? ", and marks invoice " + inv.number + " as sent" : "") + ". You can reopen it if something needs fixing. Ledger doesn't email the client for you.")));
  }
  Object.assign(window, { payByKey, isLocked, sheetOf, sentPatch, REOPEN, hoursItems, hoursBill, hoursGap, PayDateModal, SendModal });
})();
