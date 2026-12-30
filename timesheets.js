// ============================================================================
// timesheets.js — Hours per client, what each pay period comes to, and whether
// that matches the pay expected and received
//   state.timesheets: [{ id: "ts_<source>_<date>", sourceId, date, hours, note }]
//   source.rates:     [{ from, by: "hour"|"day"|"fixed", amount, currency, dayHours }]
//   A rate applies from its date until the next one, so a raise leaves past pay
//   alone. The math is Money.sheetFor.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = n => Number(n).toLocaleString("en-PH", { maximumFractionDigits: 2 }), hrs = n => num(n) + (n === 1 ? " hour" : " hours");
  const cash = (n, cur) => (cur === "USD" ? "$" : "₱") + Number(n).toLocaleString("en-PH", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const idFor = (s, date) => "ts_" + s + "_" + date, weekday = d => (M.parse(d).getDay() + 6) % 7;
  const rateText = r => r.by === "fixed" ? "Fixed pay each payday" : cash(r.amount, r.currency) + (r.by === "day" ? " a day (" + num(r.dayHours || 8) + " hours)" : " an hour");
  // "7.5", "7:30" or "" → hours; NaN when it isn't a time worked in one day.
  function readHours(t) {
    const s = String(t).trim().replace(",", "."); if (!s) return 0;
    const c = s.match(/^(\d{1,2}):([0-5]?\d)?$/), n = c ? +c[1] + (+(c[2] || 0)) / 60 : /^\d*\.?\d*$/.test(s) && s !== "." ? +s : NaN;
    return n >= 0 && n <= 24 ? M.r2(n) : NaN;
  }
  const isTracked = (state, s) => !!((s.rates || []).length || (s.doc && s.doc.kind && s.doc.kind !== "none") || (state.timesheets || []).some(e => e.sourceId === s.id));
  const periodsOf = (state, s, today) => M.periodsFor({ ...state, incomeSources: [s] }, M.addDays(today, -550), M.addDays(today, 400)).sort((a, b) => a.nominal.localeCompare(b.nominal));
  const currentOf = (list, today) => Math.max(0, (i => i < 0 ? list.length - 1 : i)(list.findIndex(p => p.covTo >= today)));

  const sentAny = (state, s) => Object.keys(state.payLog || {}).some(k => k.startsWith(s.id + "|") && state.payLog[k].locked);
  // Dates already sent to the client can't move because a neighbour's did.
  function movesSent(state, source, logs, cutoffs, today) {
    const payLog = { ...state.payLog }; for (const k in logs) payLog[k] = { ...payLog[k], ...logs[k] };
    const after = new Map(periodsOf({ ...state, payLog }, { ...source, cutoffs }, today).map(p => [p.key, p]));
    return periodsOf(state, source, today).find(p => isLocked(p) && after.has(p.key) && (after.get(p.key).covFrom !== p.covFrom || after.get(p.key).covTo !== p.covTo));
  }
  function RateModal({ source, period, onClose }) {
    const { state, actions } = useStore(), fx = useFx(), toast = useToast(), rates = source.rates || [], now = M.rateOn(source, period.covTo);
    // Clients who get an invoice are usually the ones paying in dollars.
    const [f, setF] = useState({ by: "hour", amount: "", currency: source.doc && source.doc.kind === "invoice" ? "USD" : "PHP", dayHours: 8, ...(now || {}), from: period.covFrom, behind: source.paysBehind ? "1" : "" });
    const covers = v => { const q = M.periodsFor({ incomeSources: [{ ...source, paysBehind: !!v }] }, M.addDays(period.nominal, -5), M.addDays(period.nominal, 5)).find(x => x.key === period.key) || period; return fmtDate(q.covFrom) + " to " + fmtDate(q.covTo); };
    const set = k => v => setF(x => ({ ...x, [k]: v })), first = !rates.length;
    const save = () => {
      if (f.by !== "fixed" && !(+f.amount > 0)) return toast("Enter your rate.", "error");
      if (f.by === "day" && !(+f.dayHours > 0 && +f.dayHours <= 24)) return toast("Enter how many hours make one day.", "error");
      if (!first && !f.from) return toast("Pick the date this rate starts.", "error");
      const r = { from: first ? "2000-01-01" : f.from, by: f.by, amount: f.by === "fixed" ? 0 : +f.amount, currency: f.by === "fixed" ? "PHP" : f.currency, dayHours: +f.dayHours || 8 };
      // Changing only the work dates must not add another rate.
      const same = now && f.from === period.covFrom && ["by", "amount", "currency", "dayHours"].every(k => now[k] === r[k]);
      actions.saveItem("incomeSources", { id: source.id, paysBehind: !!f.behind, rates: same ? rates : [...rates.filter(x => x.from !== r.from), r].sort((a, b) => a.from.localeCompare(b.from)) });
      toast("Rate saved.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, width: 480, title: source.name + " pay rate", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save rate")) },
      h("div", { className: "lx-form" },
        h("div", { className: "wide" }, h(Field, { label: "Paid by" }, h(Select, { value: f.by, onChange: set("by"), options: [{ value: "hour", label: "The hour" }, { value: "day", label: "The day" }, { value: "fixed", label: "A fixed amount each payday" }] }))),
        f.by !== "fixed" && h(Field, { label: (f.by === "day" ? "Rate per day" : "Rate per hour") + (f.currency === "USD" ? " ($)" : " (₱)") }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount"), autoFocus: true })),
        f.by !== "fixed" && h(Field, { label: "Currency" }, h(Select, { value: f.currency, onChange: set("currency"), options: [{ value: "PHP", label: "PHP ₱" }, { value: "USD", label: "USD $" }] })),
        f.by === "day" && h(Field, { label: "Hours in one day" }, h(Input, { type: "number", mono: true, min: "0", max: "24", step: "0.5", value: f.dayHours, onChange: set("dayHours") })),
        !first && h(Field, { label: "Starts on" }, h(Input, { type: "date", value: f.from, onChange: set("from") })),
        !sentAny(state, source) && !source.cutoffs && !period.log.covFrom && !period.log.covTo && h("div", { className: "wide" }, h(Field, { label: "The " + fmtDate(period.payDate) + " payday is for work from" }, h(Select, { value: f.behind, onChange: set("behind"), options: ["", "1"].map(v => ({ value: v, label: covers(v) })) }))),
        f.by === "fixed" && h("div", { className: "wide lx-note" }, "Uses this client's " + cash(source.amount) + " per payday. Your hours show what that works out to an hour."),
        f.by !== "fixed" && f.currency === "USD" && h("div", { className: "wide lx-note" }, +f.amount > 0 && fx.rate ? h("span", { className: "lx-num" }, cash(+f.amount, "USD") + " is " + cash(M.r2(f.amount * fx.rate)) + " today. ") : null, "Your pay is shown in pesos at the live rate."),
        rates.length > 0 && h("div", { className: "wide lx-small lx-muted" }, h("div", null, "Rates so far"), rates.map(r => h("div", { key: r.from, className: "lx-row" }, h("span", { className: "lx-num" }, rateText(r) + (r.from > "2000-01-01" ? ", from " + fmtDate(r.from, { year: true }) : "")), rates.length > 1 && h(IconBtn, { icon: ICONS.x, title: "Remove rate " + rateText(r), onClick: () => { const l = rates.filter(x => x !== r); l[0] = { ...l[0], from: "2000-01-01" }; actions.saveItem("incomeSources", { id: source.id, rates: l }); onClose(); } }))))));
  }

  function DatesModal({ source, period, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), [f, setF] = useState({ from: period.covFrom, to: period.covTo, repeat: false });
    const set = k => v => setF(x => ({ ...x, [k]: v })), plan = M.coveragePlan(state, source, period, f.from, f.to, f.repeat);
    const view = (log, cutoffs) => M.periodsFor({ payLog: log, trackFrom: state.trackFrom, incomeSources: [{ ...source, cutoffs }] }, M.addDays(period.payDate, -45), M.addDays(period.payDate, 100)).sort((a, b) => a.nominal.localeCompare(b.nominal));
    const merged = {}; if (!plan.error) { Object.assign(merged, state.payLog); for (const k in plan.logs) merged[k] = { ...merged[k], ...plan.logs[k] }; }
    const all = plan.error ? [] : view(merged, plan.cutoffs), i = all.findIndex(p => p.key === period.key), rows = all.slice(Math.max(0, i - 1), i + 4);
    const custom = source.cutoffs || Object.keys(state.payLog || {}).some(k => k.startsWith(source.id + "|") && (state.payLog[k].covFrom || state.payLog[k].covTo));
    const stuck = (logs, cutoffs) => { const x = movesSent(state, source, logs, cutoffs, todayISO()); if (x) toast("That changes " + fmtDate(x.covFrom) + " to " + fmtDate(x.covTo) + ", which was already sent. Reopen it first.", "error"); return !!x; };
    const reset = () => {
      const logs = {}; for (const k in state.payLog) if (k.startsWith(source.id + "|") && (state.payLog[k].covFrom || state.payLog[k].covTo)) logs[k] = { covFrom: null, covTo: null };
      if (stuck(logs, null)) return;
      actions.setCoverage(source.id, { logs, cutoffs: null }); toast(source.name + " is back to its usual dates.", "success"); onClose();
    };
    const save = () => { if (plan.error) return toast(plan.error, "error"); if (stuck(plan.logs, plan.cutoffs)) return; actions.setCoverage(source.id, plan); toast("Dates saved.", "success"); onClose(); };
    return h(Modal, { open: true, onClose, width: 480, title: "Work dates for the " + fmtDate(period.payDate) + " payday", footer: h(F, null, custom && h(Button, { onClick: reset, style: { marginRight: "auto" } }, "Use the usual dates"), h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save dates")) },
      h("div", { className: "lx-form" },
        h(Field, { label: "From" }, h(Input, { type: "date", value: f.from, onChange: set("from") })), h(Field, { label: "To" }, h(Input, { type: "date", value: f.to, onChange: set("to") })),
        h("label", { className: "wide lx-row lx-small" }, h("input", { type: "checkbox", checked: f.repeat, onChange: e => set("repeat")(e.target.checked) }), "Use this cut-off for later paydays too"),
        plan.error ? h("div", { className: "wide lx-small", role: "alert", style: { color: "var(--down)" } }, plan.error)
          : h("div", { className: "wide lx-note", "aria-live": "polite" }, rows.map(p => h("div", { key: p.key, className: "ts-prev", style: p.key === period.key ? { fontWeight: 700 } : null }, h("span", null, fmtDate(p.covFrom) + " to " + fmtDate(p.covTo)), h("span", null, "paid " + fmtDate(p.payDate))))),
        h("div", { className: "wide lx-small lx-muted" }, "The periods beside it move so no day is missed or counted twice. Your hours stay on their dates.")));
  }

  function DayRow({ source, date, entry, today, locked }) {
    const { actions } = useStore(), saved = entry && entry.hours ? num(entry.hours) : "", [text, setText] = useState(saved), [focus, setFocus] = useState(false);
    useEffect(() => { if (!focus) setText(saved); }, [saved, focus]);
    const bad = Number.isNaN(readHours(text)), wd = weekday(date), put = patch => actions.logHours([{ id: idFor(source.id, date), sourceId: source.id, date, hours: entry ? entry.hours : 0, note: entry ? entry.note : "", ...patch }]);
    return h("div", { className: "ts-day" + (wd > 4 ? " off" : "") + (date === today ? " now" : "") },
      h("span", { className: "ts-d" }, h("b", null, M.parse(date).toLocaleDateString("en-PH", { weekday: "short" })), " " + fmtDate(date)),
      h("input", { className: "ts-h lx-num", readOnly: locked, inputMode: "decimal", placeholder: "0", value: text, "aria-label": "Hours on " + fmtDate(date), "aria-invalid": bad, title: bad ? "Use hours like 7.5 or 7:30, up to 24" : null,
        onFocus: e => { setFocus(true); e.target.select(); }, onBlur: () => setFocus(false),
        onChange: e => { setText(e.target.value); const n = readHours(e.target.value); if (!Number.isNaN(n)) put({ hours: n }); },
        onKeyDown: e => { if (e.key !== "Enter" && e.key !== "ArrowDown" && e.key !== "ArrowUp") return; e.preventDefault(); const all = [...document.querySelectorAll(".ts-h")], n = all[all.indexOf(e.target) + (e.key === "ArrowUp" ? -1 : 1)]; if (n) n.focus(); } }),
      h("input", { className: "ts-n", readOnly: locked, placeholder: locked ? "" : "Work done", value: (entry && entry.note) || "", "aria-label": "Note for " + fmtDate(date), onChange: e => put({ note: e.target.value }) }));
  }

  function sheetHTML(p, sheet, entries, biz) {
    const rows = entries.filter(e => e.hours).map(e => `<tr><td>${esc(M.parse(e.date).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" }))}</td><td>${esc(e.note)}</td><td class="r">${num(e.hours)}</td></tr>`).join("");
    const long = d => M.parse(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
    const pay = sheet.lines.filter(l => l.by !== "fixed").map(l => `<div><span>${num(l.qty)} ${l.by === "day" ? "days" : "hours"} at ${cash(l.amount, l.currency)}</span><span>${cash(l.total, l.currency)}</span></div>`).join("");
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc("Timesheet " + p.source.name + " " + p.covFrom + " to " + p.covTo)}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:13px/1.5 "Helvetica Neue",Arial,sans-serif;color:#17181a;background:#fff}.p{padding:52px 58px}.t{display:flex;justify-content:space-between;gap:30px}h1{margin:0;font-size:32px;letter-spacing:-.03em;line-height:1.1}.b{text-align:right;color:#555}.b b{color:#17181a;font-size:15px}.m{display:flex;gap:50px;margin:30px 0 24px}small{display:block;color:#777}
table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:500;color:#777;border-bottom:1.5px solid #17181a;padding:0 0 6px}td{padding:6px 0;border-bottom:1px solid #e4e4e2;vertical-align:top}td:first-child{width:120px}.r{text-align:right;font-variant-numeric:tabular-nums}.s{margin:16px 0 0 auto;width:300px}.s div{display:flex;justify-content:space-between;padding:4px 0}.s .k{font-weight:700;font-size:16px}.g{display:flex;gap:40px;margin-top:56px}.g div{flex:1;border-top:1px solid #17181a;padding-top:5px;color:#555}</style></head><body><div class="p">
<div class="t"><h1>Timesheet</h1><div class="b"><b>${esc(biz.name)}</b>${biz.email ? "<br>" + esc(biz.email) : ""}</div></div><div class="m"><div><small>Client</small>${esc(p.source.name)}</div><div><small>Period</small>${long(p.covFrom)} to ${long(p.covTo)}</div></div>
<table><thead><tr><th>Date</th><th>Work done</th><th class="r">Hours</th></tr></thead><tbody>${rows}</tbody></table><div class="s"><div class="k"><span>Total hours</span><span>${num(sheet.hours)}</span></div>${pay}</div><div class="g"><div>Signature</div><div>Approved by</div></div></div></body></html>`;
  }

  // One line on whether the money matches the hours.
  function Check({ p, sheet, today }) {
    const { state, actions } = useStore(), toast = useToast(), tx = state.transactions.find(t => t.id === p.log.txId);
    if (!sheet.hours || sheet.php == null || sheet.fixed) return null;
    const about = sheet.usd > 0, near = n => Math.abs(n) < (about ? sheet.php * .03 : 1);
    const say = (tone, text, action) => h("div", { className: "ts-check " + tone }, h(Glyph, { d: tone === "ok" ? ICONS.check : tone === "bad" ? ICONS.warning : ICONS.bell, size: 15 }), h("div", { className: "lx-grow" }, text), action);
    if (p.received) {
      const gross = M.r2((p.actual || 0) + ((tx && tx.withheld) || 0)), d = M.r2(gross - sheet.php), rate = about ? " at today's dollar rate" : "";
      if (near(d)) return say("ok", "You were paid " + fmtMoney(gross, { dec: 2 }) + ". That matches your hours" + rate + ".");
      return say(d < 0 ? "bad" : "note", "You were paid " + fmtMoney(gross, { dec: 2 }) + ", which is " + fmtMoney(Math.abs(d), { dec: 2 }) + (d < 0 ? " less" : " more") + " than your hours come to" + rate + ".");
    }
    const d = M.r2(sheet.php - p.amount);
    if (near(d)) return say("ok", "Matches the " + fmtMoney(p.amount) + " Ledger expects on " + fmtDate(p.payDate) + ".");
    const running = p.covTo >= today && d < 0;
    return say("note", running ? fmtMoney(-d, { dec: 2 }) + " to go until the " + fmtMoney(p.amount) + " Ledger expects on " + fmtDate(p.payDate) + "." : "Ledger expects " + fmtMoney(p.amount) + " on " + fmtDate(p.payDate) + ". Your hours come to " + fmtMoney(Math.abs(d), { dec: 2 }) + (d < 0 ? " less." : " more."),
      h(Button, { size: "sm", onClick: () => { actions.logPay(p.key, { amount: sheet.php }); toast(fmtDate(p.payDate) + " payday now expects " + fmtMoney(sheet.php, { dec: 2 }) + ".", "success"); } }, "Expect " + fmtMoney(sheet.php, { dec: 2 })));
  }

  function TimesheetsScreen({ setActive, target }) {
    const { state, actions } = useStore(), fx = useFx(), toast = useToast(), today = todayISO(), entries = state.timesheets || [];
    const sources = state.incomeSources.filter(s => !s.archived), tracked = sources.filter(s => isTracked(state, s)), others = sources.filter(s => !tracked.includes(s));
    const [id, setId] = useState((target && target.sourceId) || null), [key, setKey] = useState((target && target.key) || null), [rate, setRate] = useState(false), [dates, setDates] = useState(false), [doc, setDoc] = useState(null), [ask, setAsk] = useState(false), [send, setSend] = useState(false), [move, setMove] = useState(false), [reopen, setReopen] = useState(false), [fill, setFill] = useState(8);
    const lists = useMemo(() => Object.fromEntries(sources.map(s => [s.id, periodsOf(state, s, today)])), [state.incomeSources, state.payLog, state.trackFrom, today]);
    if (!sources.length) return h("div", { className: "lx" }, h("section", { className: "lx-card" }, h(Empty, { icon: ICONS.clock, title: "Add a client first", body: "Timesheets follow each client's pay periods, so Ledger needs to know when they pay you.", padding: 80, action: h(Button, { variant: "primary", onClick: () => setActive("earnings") }, "Open Earnings") })));
    const source = sources.find(s => s.id === id) || tracked[0] || sources[0], list = lists[source.id];
    const at = (l, k) => { const i = l.findIndex(p => p.key === k); return i < 0 ? currentOf(l, today) : i; }, i = at(list, key), p = list[i];
    const sheet = x => sheetOf(state, x, fx.rate), pick = s => { setId(s.id); setKey(null); };
    const chips = h("div", { className: "ts-clients", role: "group", "aria-label": "Client" }, (tracked.includes(source) ? tracked : [...tracked, source]).map(s => { const l = lists[s.id], q = l[currentOf(l, today)], t = q && sheet(q);
      return h("button", { key: s.id, type: "button", className: "lx-card", "aria-pressed": s === source, onClick: () => pick(s) }, h("span", { className: "lx-row" }, h("span", { className: "lx-dot", style: { background: s.color } }), h("strong", { className: "lx-cut" }, s.name)),
        q && h("span", { className: "ts-pay" }, t.php == null ? h("span", { className: "lx-muted lx-small" }, t.usd ? "Waiting for the dollar rate" : "No rate yet") : fmtMoney(t.php, { dec: t.php % 1 ? 2 : 0 })),
        q && h("span", { className: "lx-small lx-muted" }, hrs(t.hours) + (isLocked(q) ? ", sent, paid " : ", paid ") + fmtDate(q.payDate))); }));
    const more = others.filter(s => s !== source).length > 0 && h("div", { className: "lx-row lx-wrap lx-small" }, h("span", { className: "lx-muted" }, "Not tracked by hours:"), others.filter(s => s !== source).map(s => h("button", { key: s.id, type: "button", className: "lx-chip", onClick: () => pick(s) }, s.name)));
    if (!p) return h("div", { className: "lx" }, chips, more, h("section", { className: "lx-card" }, h(Empty, { title: "No pay periods for " + source.name, body: "Check its pay schedule and “Track from” date on Earnings.", padding: 50 })));

    const t = sheet(p), r = M.rateOn(source, p.covTo), days = []; for (let d = p.covFrom; d <= p.covTo; d = M.addDays(d, 1)) days.push(d);
    const mine = new Map(entries.filter(e => e.sourceId === source.id).map(e => [e.date, e])), inPeriod = days.map(d => mine.get(d)).filter(Boolean);
    const weeks = []; for (const d of days) { if (!weeks.length || weekday(d) === 0) weeks.push([]); weeks[weeks.length - 1].push(d); }
    const empty = days.filter(d => weekday(d) < 5 && !(mine.get(d) || {}).hours);
    const inv = state.invoices.find(x => x.payKey === p.key), locked = isLocked(p), rate$ = locked && t.fx || fx.rate;
    const billing = () => setDoc({ create: true, pay: { ...p, ...hoursItems(p, t) } });
    const past = list.filter((x, k) => k === i || x.covFrom <= today).slice(-8).reverse();
    return h("div", { className: "lx" }, chips, more,
      h("section", { className: "lx-card lx-pad ts-sum" },
        h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between" } },
          h("div", { className: "lx-row lx-wrap" }, h(Stepper, { label: fmtDate(p.covFrom) + " to " + fmtDate(p.covTo), onPrev: () => i > 0 && setKey(list[i - 1].key), onNext: () => i < list.length - 1 && setKey(list[i + 1].key), onToday: () => setKey(null) }), !locked && h(Button, { size: "sm", icon: ICONS.calendar, onClick: () => setDates(true) }, "Change dates")),
          h("div", { className: "lx-row lx-wrap" }, h("span", { className: "lx-small lx-muted" }, p.received ? "Paid " + fmtDate(p.log.receivedDate || p.payDate, { year: true }) : "You'll be paid " + fmtDate(p.payDate, { year: true }) + (p.sendDate && !locked ? ", send your " + p.docKind + " by " + fmtDate(p.sendDate) : "")),
            !p.received && h(Button, { size: "sm", onClick: () => setMove(true) }, "Change pay date"),
            !locked && h(Button, { size: "sm", variant: "primary", icon: ICONS.check, onClick: () => setSend(true) }, "Sent to client"))),
        locked && h("div", { className: "ts-check ok", role: "status" }, h(Glyph, { d: ICONS.check, size: 15 }), h("div", { className: "lx-grow" }, "Sent to " + source.name + (p.log.sentDate ? " on " + fmtDate(p.log.sentDate, { year: true }) : "") + ". The hours are locked."), h(Button, { size: "sm", onClick: () => setReopen(true) }, "Reopen")),
        h("div", { className: "ts-facts" },
          h("div", null, h("div", { className: "lx-small lx-muted" }, p.covTo >= today && !t.fixed && !locked ? "Pay so far" : "Pay this period"), r ? h("div", { className: "lx-big" }, t.php == null ? "$" + num(t.usd) : h(Roll, { value: t.php })) : h(Button, { variant: "primary", onClick: () => setRate(true) }, "Set your pay rate"), t.usd > 0 && t.php != null && h("div", { className: "lx-small lx-muted lx-num" }, cash(t.usd, "USD") + " at ₱" + num(rate$) + " to $1")),
          h("div", null, h("div", { className: "lx-small lx-muted" }, "Hours"), h("div", { className: "ts-v" }, num(t.hours)), h("div", { className: "lx-small lx-muted" }, "over " + t.worked + (t.worked === 1 ? " day" : " days"))),
          r && h("div", null, h("div", { className: "lx-small lx-muted" }, "Rate"), h("div", { className: "ts-v" }, r.by === "fixed" ? (t.hours ? cash(M.r2(p.amount / t.hours)) : "Fixed") : cash(r.amount, r.currency)), h("div", { className: "lx-row lx-small" }, h("span", { className: "lx-muted" }, r.by === "fixed" ? (t.hours ? "an hour, from fixed pay" : "each payday") : r.by === "day" ? "per " + num(r.dayHours || 8) + " hour day" : "an hour"), !locked && h("button", { type: "button", className: "lx-linkbtn ts-link", onClick: () => setRate(true) }, "Change")))),
        h(Check, { p, sheet: t, today })),
      h("div", { className: "lx-split" },
        h("section", { className: "lx-card" },
          h("div", { className: "hd lx-wrap" }, h("div", null, h("h2", { className: "lx-h" }, "Your hours"), h("div", { className: "lx-small lx-muted" }, locked ? "Locked because it was sent." : "Type 7.5 or 7:30. Saved as you type.")),
            !locked && h("div", { className: "lx-row" }, h("div", { style: { width: 68 } }, h(Input, { type: "number", min: "0", max: "24", step: "0.5", value: fill, onChange: setFill })), h(Button, { size: "sm", disabled: !empty.length || !(fill > 0 && fill <= 24), onClick: () => { actions.logHours(empty.map(d => ({ id: idFor(source.id, d), sourceId: source.id, date: d, note: (mine.get(d) || {}).note || "", hours: M.r2(fill) }))); toast("Filled " + empty.length + (empty.length === 1 ? " weekday." : " weekdays."), "success"); } }, "Fill empty weekdays"))),
          weeks.map(w => h("div", { key: w[0], className: "ts-week" + (locked ? " locked" : "") }, w.map(d => h(DayRow, { key: source.id + d, locked, source, date: d, entry: mine.get(d), today })), h("div", { className: "ts-wk lx-small" }, h("span", { className: "lx-muted" }, "Week total"), h("strong", { className: "lx-num" }, hrs(M.r2(M.sum(w, d => (mine.get(d) || {}).hours || 0))))))),
          h("div", { className: "lx-row lx-wrap lx-pad", style: { borderTop: "1px solid var(--border)" } },
            h(Button, { size: "sm", icon: ICONS.download, disabled: !t.hours, onClick: () => printPage(sheetHTML(p, t, inPeriod, state.business)) }, "Save as PDF"),
            inv ? h(Button, { size: "sm", onClick: () => setDoc({ invoice: inv }) }, "Open " + (inv.number || inv.docType)) : h(Button, { size: "sm", disabled: !t.hours, onClick: billing }, "Create invoice"),
            h("span", { className: "lx-grow" }), !locked && h(Button, { size: "sm", variant: "ghost", disabled: !inPeriod.length, onClick: () => setAsk(true) }, "Clear hours"))),
        h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Pay periods"), h("div", { className: "lx-small lx-muted" }, "What your hours come to, and what came in"))),
          past.map(x => { const a = sheet(x), tx = state.transactions.find(q => q.id === x.log.txId), gross = M.r2((x.actual || 0) + ((tx && tx.withheld) || 0));
            const short = x.received && a.hours > 0 && !a.fixed && a.php != null && gross < a.php - (a.usd ? a.php * .03 : 1);
            return h("button", { key: x.key, type: "button", className: "ts-p", "aria-pressed": x === p, onClick: () => setKey(x.key) }, h("span", { className: "lx-grow" }, h("strong", null, fmtDate(x.covFrom) + " to " + fmtDate(x.covTo)), h("span", { className: "lx-small lx-muted" }, hrs(a.hours) + (a.hours && a.php != null && !a.fixed ? ", " + fmtMoney(a.php, { dec: a.php % 1 ? 2 : 0 }) : ""))),
              h("span", { className: "lx-num lx-small", style: { textAlign: "right", color: short ? "var(--down)" : x.received ? "var(--up)" : "var(--muted)" } }, x.received ? "Paid " + fmtMoney(gross) : (isLocked(x) ? "Sent, due " : "Due ") + fmtDate(x.payDate), short && h("span", { style: { display: "block" } }, fmtMoney(M.r2(a.php - gross)) + " short"))); }))),
      send && h(SendModal, { pay: p, onClose: () => { setKey(p.key); setSend(false); } }), move && h(PayDateModal, { pay: p, onClose: () => { setKey(p.key); setMove(false); } }),
      h(ConfirmDialog, { open: reopen, onClose: () => setReopen(false), title: "Reopen this timesheet?", body: "You can change the hours again." + (inv && inv.status === "sent" ? " Invoice " + (inv.number || "") + " goes back to a draft too." : "") + " Mark it sent again when you're done.", confirmLabel: "Reopen", onConfirm: () => { setKey(p.key); actions.logPay(p.key, REOPEN); toast("Reopened.", "success"); } }),
      dates && h(DatesModal, { source, period: p, onClose: () => { setKey(p.key); setDates(false); } }), rate && h(RateModal, { source, period: p, onClose: () => setRate(false) }), doc && h(DocumentModal, { ...doc, onClose: () => setDoc(null) }),
      h(ConfirmDialog, { open: ask, onClose: () => setAsk(false), danger: true, title: "Clear these hours?", body: "All hours and notes for " + source.name + " from " + fmtDate(p.covFrom) + " to " + fmtDate(p.covTo) + " are removed.", confirmLabel: "Clear hours", onConfirm: () => { actions.logHours(inPeriod.map(e => ({ ...e, hours: 0, note: "" }))); toast("Hours cleared.", "success"); } }));
  }
  Object.assign(window, { TimesheetsScreen });
})();
