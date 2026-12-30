// ============================================================================
// screens-earnings.js — Paydays, invoices/timesheets to send, income sources
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabel = k => M.parse(k + "-01").toLocaleDateString("en-PH", { month: "long", year: "numeric" });

  function Tick({ on, onClick, label }) {
    return h("button", { type: "button", className: "lx-tick", "aria-pressed": !!on, "aria-label": label, title: label, onClick }, h(Glyph, { d: ICONS.check, size: 13 }));
  }
  function DateBox({ date }) {
    const d = M.parse(date);
    return h("div", { className: "lx-date" + (date === todayISO() ? " today" : "") }, h("b", null, d.getDate()), h("small", null, d.toLocaleDateString("en-PH", { weekday: "short" })));
  }
  function Stepper({ label, onPrev, onNext, onToday }) {
    return h("div", { className: "lx-row", style: { gap: 6 } },
      h(IconBtn, { icon: ICONS.arrowLeft, onClick: onPrev, title: "Previous" }),
      h("div", { className: "lx-h", style: { minWidth: 118, textAlign: "center" }, "aria-live": "polite" }, label),
      h(IconBtn, { icon: ICONS.arrow, onClick: onNext, title: "Next" }),
      onToday && h(Button, { size: "sm", onClick: onToday }, "Today"));
  }
  const accountOptions = state => [{ value: "", label: "Don't change an account" }, ...state.cashAccounts.map(a => ({ value: a.id, label: a.name + " · " + fmtMoney(a.balance) }))];

  // --------------------------------------------------------------------------
  function ReceiveModal({ pay, onClose }) {
    const { state, actions } = useStore(), toast = useToast();
    const [f, setF] = useState({ date: pay.payDate <= todayISO() || state.trackFrom > todayISO() ? pay.payDate : M.logDate(state, todayISO()), amount: pay.amount, withheld: "", accountId: M.defaultAccount(state) });
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const diff = (+f.amount || 0) + (+f.withheld || 0) - pay.amount;
    const save = () => {
      if (!(+f.amount > 0)) return toast("Enter the amount you received.", "error");
      walletCheer(); actions.receivePay(pay, { date: f.date, amount: +f.amount, withheld: +f.withheld || 0, accountId: f.accountId || null });
      if (f.accountId) actions.setSetting("lastAccount", f.accountId);
      toast(pay.source.name + " pay recorded.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, title: "Record " + pay.source.name + " pay", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Record pay")) },
      h("div", { className: "lx-form" },
        h(Field, { label: "Amount received (₱)" }, h(Input, { type: "number", mono: true, step: "0.01", min: "0", value: f.amount, onChange: v => set("amount", v), autoFocus: true })),
        h(Field, { label: "Date received" }, h(Input, { type: "date", value: f.date, onChange: v => set("date", v) })),
        h(Field, { label: "Tax withheld (₱)", hint: "Only if the client gives you a BIR 2307" }, h(Input, { type: "number", mono: true, step: "0.01", min: "0", value: f.withheld, onChange: v => set("withheld", v) })),
        h(Field, { label: "Deposited to" }, h(Select, { value: f.accountId, onChange: v => set("accountId", v), options: accountOptions(state) })),
        h("div", { className: "wide lx-note" }, "Expected ", fmtMoney(pay.amount, { dec: 2 }), Math.abs(diff) >= 0.01 && [" · ", h("strong", { key: 1 }, fmtMoney(Math.abs(diff), { dec: 2 }) + (diff > 0 ? " more" : " less"))])));
  }

  const SCHEDULES = [
    { value: "semimonthly", label: "Twice a month" }, { value: "biweekly", label: "Every two weeks" },
    { value: "weekly", label: "Every week" }, { value: "monthly", label: "Once a month" }];
  const COLORS = ["#2f6fde", "#8a4fd6", "#d9822b", "#1f9d8a", "#c2477f", "#6b8e23"];

  function SourceModal({ source, onClose }) {
    const { state, actions } = useStore(), toast = useToast();
    const [s, setS] = useState(source || { name: "", amount: "", currency: "PHP", color: COLORS[state.incomeSources.length % COLORS.length], schedule: { type: "semimonthly", day1: 15, day2: 31 }, doc: { kind: "invoice", rule: "daysBefore", days: 2 }, taxable: true, weekendPay: "none", weekendSend: "none", startDate: state.trackFrom || todayISO(), categoryId: "cat-freelance" });
    const [ask, setAsk] = useState(false);
    const set = (k, v) => setS(x => ({ ...x, [k]: v })), setIn = (g, k, v) => setS(x => ({ ...x, [g]: { ...x[g], [k]: v } }));
    const sc = s.schedule, dc = s.doc || { kind: "none" }, anchored = sc.type === "weekly" || sc.type === "biweekly";
    const preview = useMemo(() => { try { return M.periodsFor({ trackFrom: state.trackFrom, incomeSources: [{ ...s, id: "x", startDate: null }] }, todayISO(), M.addDays(todayISO(), 70)).slice(0, 3); } catch (e) { return []; } }, [s]);
    const save = () => {
      if (!s.name.trim() || !(+s.amount > 0)) return toast("Add a name and the pay per payday.", "error");
      if (anchored && !sc.anchor) return toast("Pick any one payday so the rest can be worked out.", "error");
      actions.saveItem("incomeSources", { ...s, id: s.id || "src_" + Date.now().toString(36), name: s.name.trim(), amount: +s.amount });
      toast("Saved " + s.name.trim() + ".", "success"); onClose();
    };
    const day = k => h(Input, { type: "number", min: 1, max: 31, value: sc[k], onChange: v => setIn("schedule", k, Math.min(31, Math.max(1, v || 1))) });
    return h(Modal, { open: true, onClose, width: 640, title: source ? "Edit " + source.name : "Add income source",
      footer: h(F, null, source && h(Button, { danger: true, onClick: () => setAsk(true), style: { marginRight: "auto" } }, "Remove"), h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save source")) },
      h("div", { className: "lx-form" },
        h(Field, { label: "Client or source" }, h(Input, { value: s.name, onChange: v => set("name", v), autoFocus: !source })),
        h(Field, { label: "Pay per payday (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: s.amount, onChange: v => set("amount", v) })),
        h(Field, { label: "Paid" }, h(Select, { value: sc.type, onChange: v => set("schedule", { ...sc, type: v, day1: v === "monthly" ? 31 : 15, day2: 31 }), options: SCHEDULES })),
        anchored ? h(Field, { label: "Any one payday" }, h(Input, { type: "date", value: sc.anchor, onChange: v => setIn("schedule", "anchor", v) }))
          : h(Field, { label: sc.type === "monthly" ? "Day of month" : "Days of month", hint: "31 means the last day" }, h("div", { className: "lx-row" }, day("day1"), sc.type === "semimonthly" && day("day2"))),
        h(Field, { label: "You send" }, h(Select, { value: dc.kind, onChange: v => setIn("doc", "kind", v), options: [{ value: "invoice", label: "An invoice" }, { value: "timesheet", label: "A timesheet" }, { value: "none", label: "Nothing" }] })),
        dc.kind !== "none" && h(Field, { label: "When to send it" }, h("div", { className: "lx-row" },
          h(Select, { value: dc.rule || "daysBefore", onChange: v => setIn("doc", "rule", v), options: [{ value: "daysBefore", label: "Days before payday" }, { value: "previousPayday", label: "On the payday before" }, { value: "mondayWeekBefore", label: "Monday, a week before" }] }),
          (dc.rule || "daysBefore") === "daysBefore" && h(Input, { type: "number", min: 0, max: 60, value: dc.days ?? 0, onChange: v => setIn("doc", "days", v || 0), style: { width: 74 } }))),
        h(Field, { label: "Payday on a weekend" }, h(Select, { value: s.weekendPay || "none", onChange: v => set("weekendPay", v), options: [{ value: "none", label: "Keep the date" }, { value: "prev", label: "Friday before" }] })),
        dc.kind !== "none" && h(Field, { label: "Send date on a weekend" }, h(Select, { value: s.weekendSend || "none", onChange: v => set("weekendSend", v), options: [{ value: "none", label: "Keep the date" }, { value: "next", label: "Monday after" }] })),
        h(Field, { label: "Track from", hint: "Earlier paydays are ignored" }, h(Input, { type: "date", value: s.startDate, onChange: v => set("startDate", v) })),
        h(Field, { label: "Color" }, h("div", { className: "lx-row", style: { paddingTop: 6 } }, COLORS.map(c => h("button", { key: c, type: "button", "aria-label": "Color " + c, onClick: () => set("color", c), style: { all: "unset", cursor: "pointer", width: 22, height: 22, borderRadius: "50%", background: c, boxShadow: s.color === c ? "0 0 0 2px var(--panel), 0 0 0 4px var(--text)" : "none" } })))),
        h(Field, { label: "Client email" }, h(Input, { type: "email", value: s.clientEmail, onChange: v => set("clientEmail", v) })),
        h(Field, { label: "Client TIN" }, h(Input, { value: s.clientTin, onChange: v => set("clientTin", v) })),
        h("div", { className: "wide" }, h(Field, { label: "Client address", hint: "Shown on invoices" }, h(Input, { value: s.clientAddress, onChange: v => set("clientAddress", v) }))),
        h("label", { className: "wide lx-row lx-small" }, h("input", { type: "checkbox", checked: s.taxable !== false, onChange: e => set("taxable", e.target.checked) }), "Count this in my tax estimate"),
        preview.length > 0 && h("div", { className: "wide lx-note" }, "Next: ", preview.map(p => (p.sendDate ? "send " + fmtDate(p.sendDate) + ", " : "") + "paid " + fmtDate(p.payDate)).join(" · "))),
      h(ConfirmDialog, { open: ask, onClose: () => setAsk(false), danger: true, title: "Remove " + (source || {}).name + "?", body: "Its upcoming paydays and reminders disappear. Pay you already logged stays in Transactions.", confirmLabel: "Remove source",
        onConfirm: () => { actions.saveItem("incomeSources", { id: source.id, archived: true }); toast("Source removed.", "success"); onClose(); } }));
  }

  // --------------------------------------------------------------------------
  function EarningsScreen({ setActive }) {
    const { state, actions } = useStore(), toast = useToast(), today = todayISO(), [send, setSend] = useState(null), [move, setMove] = useState(null);
    const sources = state.incomeSources.filter(s => !s.archived), home = M.logDate(state, today).slice(0, 7);
    useEffect(() => { setMonth(home); }, [home]);
    const [tip, setTip] = useState(null);
    const [month, setMonth] = useState(() => M.logDate(state, today).slice(0, 7)), [del, setDel] = useState(null), [hidden, setHidden] = useState([]);
    const [receive, setReceive] = useState(null), [edit, setEdit] = useState(null), [doc, setDoc] = useState(null);
    const year = month.slice(0, 4);
    const all = useMemo(() => M.periodsFor(state, year + "-01-01", year + "-12-31").filter(p => !hidden.includes(p.source.id)), [state.incomeSources, state.payLog, state.trackFrom, year, hidden]);
    // Sends can fall in a different month from the payday they belong to.
    const near = useMemo(() => M.periodsFor(state, M.addDays(month + "-01", -5), M.addDays(month + "-28", 45)).filter(p => !hidden.includes(p.source.id)), [state.incomeSources, state.payLog, state.trackFrom, month, hidden]);

    if (!sources.length) return h("div", { className: "lx" }, h("div", { className: "lx-card" }, h(Empty, {
      icon: ICONS.income, padding: 60, title: "Tell Ledger who pays you",
      body: "Add each client once with their pay schedule. Ledger works out every payday and when each invoice or timesheet has to go out.",
      action: h("div", { className: "lx-row lx-wrap", style: { justifyContent: "center" } }, h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setEdit({}) }, "Add income source"), h(ImportPlanButton, null)) })),
      edit && h(SourceModal, { onClose: () => setEdit(null) }));

    const bars = MONTHS.map((m, i) => {
      const k = year + "-" + String(i + 1).padStart(2, "0"), l = all.filter(p => p.payDate.slice(0, 7) === k);
      const got = M.sum(l, p => p.received ? p.actual : 0), left = M.sum(l, p => p.received ? 0 : p.amount);
      const by = sources.map(s => { const x = l.filter(p => p.source.id === s.id); return { s, got: M.sum(x, p => p.received ? p.actual : 0), due: M.sum(x, p => p.received ? 0 : p.amount) }; }).filter(x => x.got || x.due);
      return { m, k, got, total: got + left, by };
    });
    const max = Math.max(1, ...bars.map(b => b.total)), got = M.sum(bars, b => b.got), total = M.sum(bars, b => b.total), cur = bars.find(b => b.k === month);
    const events = [
      ...near.filter(p => p.sendDate && p.sendDate.slice(0, 7) === month && !(p.source.startDate && p.sendDate < p.source.startDate)).map(p => ({ t: "send", date: p.sendDate, p })),
      ...near.filter(p => p.payDate.slice(0, 7) === month).map(p => ({ t: "pay", date: p.payDate, p }))
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.t === "send" ? -1 : 1));
    const gone = M.periodsFor(state, M.addDays(month + "-01", -5), M.addDays(month + "-28", 45), { includeRemoved: true }).filter(p => !hidden.includes(p.source.id) && (p.removed && p.payDate.slice(0, 7) === month || p.noSend && !p.removed && p.sendDate && p.sendDate.slice(0, 7) === month));
    const what = del && (del.source ? "source" : del.t), who = del && (del.source || del.p.source).name;
    const remove = () => {
      if (del.source) actions.saveItem("incomeSources", { id: del.source.id, archived: true }); else actions.logPay(del.p.key, del.t === "send" ? { noSend: true } : { removed: true });
      toast("Deleted.", "success");
    };
    const go = n => setMonth(m => M.shiftMonth(m, n));

    const line = ({ t, date, p }) => {
      const bin = !p.received && h(IconBtn, { icon: ICONS.trash, title: "Delete this " + (t === "send" ? p.docKind + " reminder" : "payday"), onClick: () => setDel({ t, p }) });
      const inv = state.invoices.find(i => i.payKey === p.key), late = date < today && !(t === "send" ? p.sent : p.received);
      const done = t === "send" ? p.sent : p.received;
      const click = () => {
        if (t === "send") { if (p.sent) actions.logPay(p.key, REOPEN); else setSend(p); }
        else if (p.received) { actions.unreceivePay(p.key); toast("Pay marked as not received."); }
        else setReceive(p);
      };
      return h("div", { key: t + p.key, className: "lx-line" + (done ? " done" : "") },
        h(Tick, { on: done, onClick: click, label: t === "send" ? (done ? "Mark not sent" : "Mark sent") : done ? "Undo received" : "Record pay" }),
        h(DateBox, { date }),
        h("span", { className: "lx-dot", style: { background: p.source.color } }),
        h("div", { className: "lx-grow" },
          h("div", { className: "lx-name lx-cut", style: { fontWeight: 600 } }, t === "send" ? "Send " + p.source.name + " " + p.docKind : p.source.name + " payday"),
          h("div", { className: "lx-small lx-muted lx-cut" }, fmtDate(p.covFrom) + " – " + fmtDate(p.covTo), t === "send" ? " · paid " + fmtDate(p.payDate) : p.log.sentDate && " · sent " + fmtDate(p.log.sentDate), late && h("span", { style: { color: "var(--down)", fontWeight: 600 } }, " · " + M.when(M.diffDays(date, today))))),
        t === "send"
          ? h("div", { className: "lx-row ev-acts", style: { gap: 6 } }, h(Button, { size: "sm", onClick: () => setActive("timesheets", { sourceId: p.source.id, key: p.key }) }, "Hours"),
              inv ? h(Button, { size: "sm", onClick: () => setDoc({ invoice: inv }) }, inv.number || "Open file")
                : h(F, null, p.docKind === "invoice" && h(Button, { size: "sm", onClick: () => setDoc({ pay: p, create: true }) }, "Create"), h(Button, { size: "sm", icon: ICONS.upload, onClick: () => setDoc({ pay: p }) }, "Upload")), bin)
          : h("div", { className: "lx-num", style: { fontWeight: 600, color: p.received ? "var(--up)" : "var(--text)" } }, fmtMoney(p.received ? p.actual : p.amount, { dec: p.received && p.actual % 1 ? 2 : 0 })),
        t === "pay" && !p.received && h(IconBtn, { icon: ICONS.calendar, title: "Change the pay date", onClick: () => setMove(p) }), t === "pay" && bin);
    };

    return h("div", { className: "lx" }, h(StartDate, { banner: true }),
      h("section", { className: "lx-card lx-pad" },
        h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between", alignItems: "flex-end" } },
          h("div", null, h("div", { className: "lx-small lx-muted" }, "Received in " + year), h("div", { className: "lx-big", style: { color: "var(--up)" } }, fmtMoney(got)), h("div", { className: "lx-small lx-muted" }, "of ", h("span", { className: "lx-num" }, fmtMoney(total)), " expected")),
          h("div", { className: "lx-row lx-wrap" }, h(StartDate), h(MoveMoneyButton), h(Stepper, { label: year, onPrev: () => go(-12), onNext: () => go(12) }))),
        h("div", { className: "lx-year" }, bars.map(b => h("button", { key: b.k, type: "button", className: "lx-month", "aria-pressed": b.k === month, onClick: () => setMonth(b.k), onPointerEnter: () => setTip(b.k), onPointerLeave: () => setTip(null), onFocus: () => setTip(b.k), onBlur: () => setTip(null), "aria-label": monthLabel(b.k) + ", " + fmtMoney(b.got) + " received of " + fmtMoney(b.total) },
          h("div", { className: "lx-bar" }, h("i", { style: { height: b.total ? Math.max(3, b.total / max * 100) + "%" : "2px" } }, b.by.flatMap(x => [x.got > 0 && h("b", { key: x.s.id, style: { background: x.s.color, height: x.got / b.total * 100 + "%" } }), x.due > 0 && h("b", { key: x.s.id + "d", className: "due", style: { background: x.s.color, height: x.due / b.total * 100 + "%" } })]))),
          h("span", null, b.m), tip === b.k && b.total > 0 && h("div", { className: "ch-tip", style: { top: "auto", bottom: "calc(100% + 4px)", textAlign: "left", ...(+b.k.slice(5) > 6 ? { right: 0 } : { left: 0 }) } }, h("div", { className: "ch-tip-t" }, monthLabel(b.k)), b.by.map(x => h("div", { key: x.s.id, className: "ch-tip-r" }, h("i", { style: { background: x.s.color } }), h("b", null, fmtMoney(x.got + x.due)), h("div", null, x.s.name))), h("div", { className: "ch-tip-f" }, fmtMoney(b.got) + " received of " + fmtMoney(b.total)))))),
        h("div", { className: "lx-small lx-muted", style: { marginTop: 8 } }, "Solid is received, pale is still expected.")),
      h("div", { className: "lx-row lx-wrap" }, sources.map(s => h("button", { key: s.id, type: "button", className: "lx-chip", "aria-pressed": !hidden.includes(s.id), onClick: () => setHidden(x => x.includes(s.id) ? x.filter(i => i !== s.id) : [...x, s.id]) }, h("span", { className: "lx-dot", style: { background: s.color, opacity: hidden.includes(s.id) ? .3 : 1 } }), s.name))),
      h("div", { className: "lx-split" },
        h("section", { className: "lx-card" },
          h("div", { className: "lx-row lx-wrap lx-pad", style: { justifyContent: "space-between", borderBottom: "1px solid var(--border)" } },
            h(Stepper, { label: monthLabel(month), onPrev: () => go(-1), onNext: () => go(1), onToday: () => setMonth(home) }),
            h("div", { className: "lx-num lx-small lx-muted" }, fmtMoney(cur.got) + " of " + fmtMoney(cur.total))),
          events.length ? h("div", null, events.map(line)) : h(Empty, { title: "No paydays this month", body: "Sources start on their “track from” date. Edit a source to change it.", padding: 40 }),
          gone.length > 0 && h("div", { className: "lx-line" }, h("span", { className: "lx-small lx-muted lx-grow" }, gone.length + " deleted this month"), h(Button, { size: "sm", onClick: () => { for (const p of gone) actions.logPay(p.key, p.removed ? { removed: false } : { noSend: false }); toast("Brought back.", "success"); } }, "Bring back"))),
        h("section", { className: "lx-card" },
          h("div", { className: "lx-row lx-pad", style: { justifyContent: "space-between", borderBottom: "1px solid var(--border)" } }, h("h2", { className: "lx-h" }, "Income sources"), h(Button, { size: "sm", icon: ICONS.plus, onClick: () => setEdit({}) }, "Add source")),
          sources.map(s => {
            const l = all.filter(p => p.source.id === s.id), g = M.sum(l, p => p.received ? p.actual : 0), t = g + M.sum(l, p => p.received ? 0 : p.amount);
            const next = M.periodsFor({ ...state, incomeSources: [s] }, today, M.addDays(today, 45)).find(p => !p.received);
            return h("div", { key: s.id, className: "lx-line" }, h("span", { className: "lx-dot", style: { background: s.color } }),
              h("div", { className: "lx-grow" },
                h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("button", { type: "button", className: "lx-linkbtn lx-cut", style: { fontWeight: 600 }, onClick: () => setEdit(s) }, s.name), h("span", { className: "lx-num" }, fmtMoney(s.amount))),
                h("div", { className: "lx-meter", style: { height: 4 } }, h("i", { style: { width: (t ? g / t * 100 : 0) + "%", background: s.color } })),
                h("div", { className: "lx-small lx-muted" }, next ? "Next payday " + fmtDate(next.payDate) : "No payday in the next 45 days")),
              h(IconBtn, { icon: ICONS.edit, title: "Edit " + s.name, onClick: () => setEdit(s) }), h(IconBtn, { icon: ICONS.trash, title: "Delete " + s.name, onClick: () => setDel({ source: s }) }));
          }))),
      h(ConfirmDialog, { open: !!del, onClose: () => setDel(null), danger: true, confirmLabel: "Delete", onConfirm: remove,
        title: !del ? "" : what === "source" ? "Delete " + who + "?" : what === "send" ? "Delete this " + del.p.docKind + " reminder?" : "Delete this payday?",
        body: !del ? "" : what === "source" ? "All its upcoming paydays and reminders disappear. Pay you already recorded stays in Transactions." : what === "send" ? "Only this one goes. " + who + "'s payday on " + fmtDate(del.p.payDate) + " stays." : "Only the " + who + " payday on " + fmtDate(del.p.payDate) + " goes, with its " + (del.p.docKind || "reminders") + ". Its other paydays stay." }),
      send && h(SendModal, { pay: send, onClose: () => setSend(null) }), move && h(PayDateModal, { pay: move, onClose: () => setMove(null) }),
      receive && h(ReceiveModal, { pay: receive, onClose: () => setReceive(null) }),
      edit && h(SourceModal, { source: edit.id ? edit : null, onClose: () => setEdit(null) }),
      doc && h(DocumentModal, { ...doc, onClose: () => setDoc(null) }));
  }
  Object.assign(window, { EarningsScreen, ReceiveModal, Tick, DateBox, Stepper, monthLabel, accountOptions });
})();
