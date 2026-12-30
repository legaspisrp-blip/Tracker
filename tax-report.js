// ============================================================================
// tax-report.js — A tax filing report, filled in from what's logged
//   One report per return: 1701Q, 1701A/1701 or 2551Q, or a plan of the whole
//   year. Lines follow the order of the BIR form. It is a worksheet to copy
//   from, not the form itself, and nothing is sent to the BIR.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, TAX = M.PH_TAX;
  const RATES = { flat8: "8% flat rate", osd: "Graduated, 40% deduction", itemized: "Graduated, itemized" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const peso = n => (n < 0 ? "−" : "") + "₱" + Math.abs(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const long = d => M.parse(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
  const MONTHS = ["January to March", "April to June", "July to September", "October to December"];

  // kind: "plan", "it1".."it4" (4 is the yearly return) or "pt1".."pt4".
  function taxReport(state, { kind, year, regime, received }, today) {
    const cfg = { ...state.tax, regime }, t = M.taxYear({ ...state, tax: cfg }, year, today, { received }), yc = (cfg.years || {})[year] || {};
    const n = +kind.slice(2), q = t.quarters[n - 1], notes = [], sections = [], mixed = !!cfg.mixed;
    const yearly = kind === "it4", scope = kind === "plan" || yearly ? t.quarters : [q], end = kind === "plan" || yearly ? year + "-12-31" : M.addDays(M.shiftMonth(year + "-" + String(n * 3).padStart(2, "0"), 1) + "-01", -1);
    const entries = t.entries.filter(e => scope.some(s => s.q === e.q)), expected = M.r2(M.sum(entries.filter(e => e.expected), e => e.gross)), waiting = M.r2(M.sum(scope, s => s.projected));
    const out = { kind, year, regime, entries, notes, sections, deadline: null, due: 0, form: "", late: false };
    if (kind === "plan") {
      out.title = "Tax plan for " + year; out.period = "Whole year"; out.due = t.total.total;
      sections.push({ title: "The year", rows: [["Gross income", t.projected], ["Income tax", t.total.incomeTax], ...(regime === "flat8" ? [] : [["Percentage tax, 3%", t.total.percentageTax]]), ["Total tax for the year", t.total.total, 1], ["Already withheld or paid", t.withheld + t.paid], ["Still to pay", Math.max(0, M.r2(t.total.total - t.withheld - t.paid)), 1]] });
      out.schedule = t.quarters.flatMap(s => [...(regime === "flat8" ? [] : [{ form: "2551Q", q: s.q, date: s.ptDeadline, due: s.pt, paid: s.ptPaid }]), { form: s.q === 4 ? yearForm(regime, mixed) : "1701Q", q: s.q, date: s.deadline, due: s.due, paid: s.paid }]).sort((a, b) => a.date.localeCompare(b.date));
      out.compare = t.compare; out.rate = t.rate;
      notes.push("Set aside " + (t.rate * 100).toFixed(1) + "% of every payday to cover this.");
    } else if (kind[0] === "p") {
      out.form = "2551Q"; out.title = "Percentage tax, quarter " + n; out.period = MONTHS[n - 1] + " " + year; out.deadline = q.ptDeadline;
      const flat = regime === "flat8"; out.none = flat; out.due = flat ? 0 : Math.max(0, M.r2(q.pt - q.ptPaid));
      sections.push({ title: "Percentage tax", rows: [["Taxable receipts this quarter", q.gross], ["Tax rate", flat ? "None" : "3%"], ["Total tax due", q.pt, 1], ["Already paid", q.ptPaid], ["Tax still payable", out.due, 1]] });
      if (flat) notes.push("With the 8% rate there's no percentage tax, so you don't normally file this. The 8% has to be chosen on your first return of the year or at registration.");
    } else {
      out.form = yearly ? yearForm(regime, mixed) : "1701Q"; out.title = yearly ? "Yearly income tax" : "Income tax, quarter " + n; out.period = yearly ? "January to December " + year : MONTHS[n - 1] + " " + year; out.deadline = q.deadline;
      const prev = t.quarters.slice(0, n - 1), before = n > 1 ? prev[n - 2].cumulative : 0, rows = [], total = q.cumulative;
      if (regime === "flat8") {
        rows.push([yearly ? "Sales, revenues, receipts and fees for the year" : "Sales, revenues, receipts and fees this quarter", yearly ? total : q.gross]);
        if (!yearly) rows.push(["Add: taxable income from previous quarters", before], ["Taxable income to date", total]);
        rows.push(["Less: allowed reduction" + (mixed ? " (used by your salary)" : ""), mixed ? 0 : TAX.exempt], ["Taxable income", Math.max(0, M.r2(total - (mixed ? 0 : TAX.exempt)))], ["Tax due, 8%", q.taxToDate, 1]);
      } else {
        const osd = regime === "osd", gross = yearly ? total : q.gross, cost = osd ? M.r2(gross * TAX.osd) : M.r2(q.expensesToDate - (yearly || n === 1 ? 0 : prev[n - 2].expensesToDate)), net = M.r2(gross - cost);
        const was = yearly || n === 1 ? 0 : M.r2(before - (osd ? before * TAX.osd : prev[n - 2].expensesToDate)), pay = yearly && mixed ? +yc.compensation || 0 : 0;
        rows.push([yearly ? "Sales, revenues, receipts and fees for the year" : "Sales, revenues, receipts and fees this quarter", gross], [osd ? "Less: standard deduction, 40%" : "Less: itemized deductions", cost], [yearly ? "Net income" : "Net income this quarter", net]);
        if (!yearly) rows.push(["Add: taxable income from previous quarters", was]);
        if (pay) rows.push(["Add: taxable salary", pay]);
        rows.push(["Total taxable income" + (yearly ? "" : " to date"), Math.max(0, M.r2(net + was)) + pay]);
        if (pay) rows.push(["Tax on the total", M.r2(q.taxToDate + M.graduatedTax(pay))], ["Less: tax on your salary, withheld by your employer", M.graduatedTax(pay)]);
        rows.push([pay ? "Tax due on your own income" : "Tax due, graduated rates", q.taxToDate, 1]);
        if (!osd) notes.push("Your yearly expenses are spread over the quarters by income. Use the real expenses of the quarter if you have them.");
      }
      sections.push({ title: "Income and tax", rows });
      const paidBefore = M.r2(M.sum(prev, p => p.paid || p.due)), heldBefore = M.r2(M.sum(prev, p => p.withheld + p.autoWithheld)), held = M.r2(q.withheld + q.autoWithheld), net = M.r2(q.taxToDate - paidBefore - heldBefore - held);
      sections.push({ title: "Less: credits and payments", rows: [...(n > 1 ? [["Tax paid for previous quarters", paidBefore], ["Tax withheld in previous quarters", heldBefore]] : []), ["Tax withheld this quarter (Form 2307)", held], ["Total credits", M.r2(paidBefore + heldBefore + held)]] });
      out.due = Math.max(0, M.r2(net - q.paid));
      sections.push({ title: "To pay", rows: [...(q.paid ? [["Already paid with this return", q.paid]] : []), [net < 0 ? "Paid too much so far" : "Tax still payable", net < 0 ? -net : out.due, 1]] });
      const guess = prev.filter(p => !p.paid && p.due > 0).map(p => "Q" + p.q);
      if (guess.length) notes.push("No tax payment is logged for " + guess.join(", ") + ", so this assumes you paid what was due.");
      if (held + heldBefore) notes.push("Attach the Form 2307 from each client that withheld tax.");
      if (yearly && mixed) notes.push("You also have a job, so this goes on Form 1701 with your Form 2316. The salary part comes from your employer's figures.");
    }
    out.late = !!out.deadline && out.deadline < today && out.due > 0;
    if (out.late) notes.unshift("The deadline has passed. Penalties and interest are not included.");
    if (expected) notes.push(peso(expected) + " of this income is still expected, not received.");
    else if (received && waiting) notes.push(peso(waiting) + " you still expect is left out.");
    if (kind !== "plan" && today <= end) notes.push("This period isn't over yet, so the amounts can still change.");
    if (t.overVat) notes.push("Your income is heading over ₱3,000,000 this year. The 8% rate and percentage tax stop applying there. Talk to an accountant.");
    return out;
  }
  const yearForm = (regime, mixed) => mixed || regime === "itemized" ? "1701" : "1701A";
  const val = v => typeof v === "number" ? peso(v) : v;
  const end = r => "Prepared by Ledger. An estimate from BIR rates as of " + TAX.checked + ", not tax advice and not a filed return." ;

  function reportText(r, name) {
    const l = [r.title + (r.form ? " (BIR Form " + r.form + ")" : ""), r.period, ...(name ? [name] : []), "Rate: " + RATES[r.regime]];
    if (r.deadline) l.push("File and pay by: " + long(r.deadline));
    for (const s of r.sections) l.push("", s.title.toUpperCase(), ...s.rows.map(x => x[0] + ": " + val(x[1])));
    if (r.schedule) l.push("", "WHAT TO FILE", ...r.schedule.map(s => long(s.date) + ": Form " + s.form + ", Q" + s.q + ", " + peso(s.due) + (s.paid ? ", paid " + peso(s.paid) : "")));
    if (r.notes.length) l.push("", "NOTES", ...r.notes.map(x => "- " + x));
    return l.concat("", end(r)).join("\n");
  }
  function reportPage(r, biz, today) {
    const table = (head, rows) => `<table class="t"><thead><tr>${head.map((x, i) => `<th${i && x[1] ? ' class="r"' : ""}>${x[0]}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
    const lines = s => `<h2>${esc(s.title)}</h2><table class="t"><tbody>${s.rows.map(x => `<tr${x[2] ? ' class="sum"' : ""}><td>${esc(x[0])}</td><td class="r">${esc(val(x[1]))}</td></tr>`).join("")}</tbody></table>`;
    const total = M.r2(M.sum(r.entries, e => e.gross)), held = M.r2(M.sum(r.entries, e => e.withheld));
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc("Tax report " + (r.form ? r.form + " " : "") + r.period)}</title><link rel="stylesheet" href="vendor/fonts/fonts.css"><style>${REPORT_CSS}</style></head><body><table class="sheet"><thead><tr><td><div class="run"><span>Ledger tax report</span><span>${esc([biz.name, r.period].filter(Boolean).join(", "))}</span></div></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
<div class="top"><div><h1>${esc(r.title)}</h1><p class="lead">${r.form ? "For BIR Form " + r.form + ". " : ""}${esc(r.period)}, ${esc(RATES[r.regime].toLowerCase())}.${r.deadline ? " File and pay by " + long(r.deadline) + "." : ""}</p></div><img src="icons/icon-192.png" alt=""></div>
<h2>Taxpayer</h2><table class="t"><tbody>${[["Name", biz.name], ["TIN", biz.tin], ["Address", biz.address], ["Email", biz.email], ["Phone", biz.phone]].map(x => `<tr><td>${x[0]}</td><td class="r">${x[1] ? esc(x[1]).replace(/\n/g, ", ") : '<span class="muted">Not filled in</span>'}</td></tr>`).join("")}</tbody></table>
${r.sections.map(lines).join("")}
${r.schedule ? "<h2>What to file and when</h2>" + table([["Deadline"], ["Form"], ["Quarter"], ["Due", 1], ["Paid", 1]], r.schedule.map(s => `<tr><td>${long(s.date)}</td><td>${s.form}</td><td>Q${s.q}</td><td class="r">${peso(s.due)}</td><td class="r">${peso(s.paid)}</td></tr>`).join("")) : ""}
${r.compare ? "<h2>The three ways to be taxed</h2>" + table([["Method"], ["Tax for the year", 1]], r.compare.map(c => `<tr><td>${RATES[c.regime]}${c.eligible ? "" : ", not available"}</td><td class="r">${peso(c.total)}</td></tr>`).join("")) : ""}
${r.notes.length ? `<h2>Before you file</h2><ul>${r.notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
${r.entries.length ? "<h2>Income counted</h2>" + table([["Date"], ["From"], ["Gross", 1], ["Withheld", 1]], r.entries.map(e => `<tr><td class="d">${e.date ? fmtDate(e.date) : "Q" + e.q}</td><td>${esc(e.name)}${e.expected ? ' <span class="muted">expected</span>' : ""}</td><td class="r">${peso(e.gross)}</td><td class="r">${peso(e.withheld)}</td></tr>`).join("") + `<tr class="sum"><td colspan="2">Total</td><td class="r">${peso(total)}</td><td class="r">${peso(held)}</td></tr>`) : ""}
<p class="end">${end(r)} Printed on ${long(today)}.</p></td></tr></tbody></table></body></html>`;
  }

  // --------------------------------------------------------------------------
  function TaxReportPanel({ year }) {
    const { state, actions } = useStore(), toast = useToast(), today = todayISO(), biz = state.business, regimeNow = state.tax.regime || "flat8";
    const next = useMemo(() => { const q = M.taxYear(state, year, today).quarters.find(x => x.deadline >= today && !x.paid); return q ? "it" + q.q : "plan"; }, [year]);
    const [pick, setPick] = useState(null), [rate, setRate] = useState(null), [count, setCount] = useState("all"), [details, setDetails] = useState(false), [busy, setBusy] = useState(false);
    const [to, setTo] = useState(state.tax.reportTo || ((state.settings || {}).reminders || {}).email || window.OWNER_EMAIL || biz.email || "");
    useEffect(() => { setPick(null); }, [year]);
    const kind = pick || next, regime = rate || regimeNow, r = useMemo(() => taxReport(state, { kind, year, regime, received: count === "got" }, today), [state, kind, year, regime, count, today]);
    const missing = [["name", "name"], ["tin", "TIN"], ["address", "address"]].filter(x => !(biz[x[0]] || "").trim()).map(x => x[1]);
    const send = async () => {
      const list = [...new Set(to.split(/[,;\s]+/).filter(Boolean))];
      if (!list.length || list.some(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) return toast("Enter an email address. Put a comma between two.", "error");
      if (!window.emailjs || !window.EMAILJS_SERVICE_ID) return toast("Email isn't set up yet. Print the report or save it as a PDF instead.", "error");
      setBusy(true); const done = [];
      try {
        for (const x of list) { await emailjs.send(window.EMAILJS_SERVICE_ID, window.EMAILJS_TEMPLATE_ID, { owner_email: x, owner_name: biz.name || state.session.name || "there", assistant_name: "Ledger tax report", report_content: reportText(r, biz.name), date: new Date().toLocaleDateString("en-PH", { dateStyle: "full" }) }, window.EMAILJS_PUBLIC_KEY); done.push(x); }
        actions.patchSection("tax", { reportTo: list.join(", ") }); toast("Report sent to " + list.join(", ") + ".", "success");
      } catch (e) { toast((done.length ? "Sent to " + done.join(", ") + " only. " : "") + "Couldn't send the report: " + (e.text || e.message || "no connection") + ".", "error"); }
      setBusy(false);
    };
    const q = n => "Q" + n + ", " + MONTHS[n - 1];
    return h("section", { className: "lx-card lx-pad", id: "tax-report", style: { display: "flex", flexDirection: "column", gap: 14 } },
      h("div", null, h("h2", { className: "lx-h" }, "Tax filing report"), h("div", { className: "lx-small lx-muted" }, "Choose a report. Ledger fills it in from your income, so you can copy it to the BIR form.")),
      h("div", { className: "lx-three" },
        h(Field, { label: "Report" }, h("select", { value: kind, onChange: e => setPick(e.target.value), "aria-label": "Report", style: { ...inputStyle, cursor: "pointer" } }, h("option", { value: "plan" }, "Tax plan for " + year),
          h("optgroup", { label: "Income tax" }, [1, 2, 3].map(n => h("option", { key: n, value: "it" + n }, "1701Q, " + q(n))), h("option", { value: "it4" }, yearForm(regime, state.tax.mixed) + ", whole year")),
          h("optgroup", { label: "Percentage tax" }, [1, 2, 3, 4].map(n => h("option", { key: n, value: "pt" + n }, "2551Q, " + q(n)))))),
        h(Field, { label: "Tax rate" }, h(Select, { value: regime, onChange: setRate, "aria-label": "Tax rate", options: Object.entries(RATES).map(x => ({ value: x[0], label: x[1] })) })),
        h(Field, { label: "Income to count" }, h(Select, { value: count, onChange: setCount, "aria-label": "Income to count", options: [{ value: "all", label: "Received and still expected" }, { value: "got", label: "Received only" }] }))),
      regime !== regimeNow && h("div", { className: "lx-small lx-muted" }, "Only this report uses this rate. Your saved choice is still " + RATES[regimeNow] + "."),
      h("div", { className: "tr-sheet" },
        h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between", alignItems: "flex-end", gap: 12 } },
          h("div", null, h("strong", { style: { fontSize: 16 } }, r.title), h("div", { className: "lx-small lx-muted" }, (r.form ? "BIR Form " + r.form + ", " : "") + r.period)),
          h("div", { style: { textAlign: "right" } }, h("div", { className: "lx-num", style: { fontSize: 22, fontWeight: 700 } }, r.none ? "Not needed" : peso(r.due)), r.deadline && !r.none && h("div", { className: "lx-small", style: { color: r.late ? "var(--down)" : "var(--muted)" } }, "by " + fmtDate(r.deadline, { year: true })))),
        r.sections.map(s => h("div", { key: s.title }, h("div", { className: "tr-h" }, s.title), s.rows.map(x => h("div", { key: x[0], className: "tr-l" + (x[2] ? " sum" : "") }, h("span", null, x[0]), h("span", { className: "lx-num" }, val(x[1])))))),
        r.schedule && h("div", null, h("div", { className: "tr-h" }, "What to file and when"), r.schedule.map(s => h("div", { key: s.form + s.q, className: "tr-l" }, h("span", null, fmtDate(s.date, { year: true }) + ", Form " + s.form + ", Q" + s.q), h("span", { className: "lx-num" }, s.paid ? "paid " + peso(s.paid) : peso(s.due))))),
        r.notes.length > 0 && h("div", null, h("div", { className: "tr-h" }, "Before you file"), h("ul", { className: "tr-n" }, r.notes.map(x => h("li", { key: x }, x))))),
      h("div", { className: "lx-row lx-wrap", style: { fontSize: 13 } }, h("span", { className: "lx-grow" }, missing.length ? "The printed report still needs your " + missing.join(", ").replace(/, ([^,]*)$/, " and $1") + "." : "Printed for " + biz.name + ", TIN " + biz.tin + "."), h(Button, { size: "sm", onClick: () => setDetails(x => !x) }, details ? "Hide your details" : missing.length ? "Add your details" : "Edit your details")),
      details && h(BusinessFields, { value: biz, set: (k, v) => actions.patchSection("business", { [k]: v }) }),
      h("div", { className: "lx-row lx-wrap", style: { alignItems: "flex-end" } }, h("div", { className: "lx-grow", style: { minWidth: 220 } }, h(Field, { label: "Send to", hint: "Your TIN and address are left out of the email." }, h(Input, { value: to, onChange: setTo, placeholder: "you@email.com, accountant@email.com", "aria-label": "Send to" }))),
        h("div", { className: "lx-row tr-b" }, h(Button, { onClick: () => printPage(reportPage(r, biz, today)) }, "Print or save PDF"), h(Button, { variant: "primary", disabled: busy, onClick: send }, busy ? "Sending…" : "Email report"))));
  }
  Object.assign(window, { taxReport, taxReportText: reportText, taxReportPage: reportPage, TaxReportPanel });
})();
