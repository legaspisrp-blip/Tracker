// ============================================================================
// screens-tax.js — PH income tax estimate for the self-employed
// ============================================================================
(function () {
  const h = React.createElement, M = Money;
  const INFO = {
    flat8: ["8% flat rate", "8% of gross above ₱250,000. Replaces both income tax rates and the 3% percentage tax."],
    osd: ["Graduated, 40% deduction", "0–35% on 60% of gross, plus 3% percentage tax. No receipts needed."],
    itemized: ["Graduated, itemized", "0–35% on gross less actual expenses, plus 3% percentage tax. Keep every receipt."]
  };
  // Commits on blur so half-typed numbers don't move the whole page.
  function Cell({ value, onSave, label }) {
    const [v, setV] = useState(value || "");
    useEffect(() => setV(value || ""), [value]);
    return h("input", { type: "number", min: 0, step: "0.01", value: v, "aria-label": label, placeholder: "0", onChange: e => setV(e.target.value), onBlur: () => { if ((+v || 0) !== (+value || 0)) onSave(+v || 0); }, onKeyDown: e => e.key === "Enter" && e.target.blur(), style: { ...inputStyle, width: 108, padding: "6px 8px", textAlign: "right", fontFamily: "var(--font-num)" } });
  }
  function TaxScreen() {
    const { state, actions } = useStore(), today = todayISO();
    const [year, setYear] = useState(() => { const y = +today.slice(0, 4); return today.slice(5) > "12-15" ? y + 1 : y; });
    const t = useMemo(() => M.taxYear(state, year, today), [state, year, today]);
    const cfg = state.tax, yc = (cfg.years || {})[year] || {}, best = t.compare.filter(c => c.eligible).sort((a, b) => a.total - b.total)[0];
    const setY = (q, p) => actions.setTaxYear(year, q, p), grad = t.regime !== "flat8";
    const aside = t.onReceived.total, covered = t.withheld + t.paid, sources = state.incomeSources.filter(s => !s.archived);
    return h("div", { className: "lx" },
      h("section", { className: "lx-card lx-pad" }, h("div", { className: "lx-row lx-wrap", style: { justifyContent: "space-between", alignItems: "flex-end", gap: 24 } },
        h("div", null, h("div", { className: "lx-small lx-muted" }, "Estimated tax for " + year), h("div", { className: "lx-big" }, fmtMoney(t.total.total)), h("div", { className: "lx-small lx-muted" }, "on ", h("span", { className: "lx-num" }, fmtMoney(t.projected)), " gross, received plus still expected")),
        h("div", { style: { maxWidth: 300 } }, h("div", { className: "lx-small lx-muted" }, "Set aside from every payday"), h("div", { className: "lx-big", style: { color: "var(--accent)" } }, (t.rate * 100).toFixed(1) + "%"), h("div", { className: "lx-small lx-muted" }, "about ", h("span", { className: "lx-num" }, fmtMoney(t.rate * 10000)), " per ₱10,000")),
        h("div", { style: { maxWidth: 300 } }, h("div", { className: "lx-small lx-muted" }, "Owed on what you've received"), h("div", { className: "lx-big" }, fmtMoney(aside)), h("div", { className: "lx-small lx-muted" }, h("span", { className: "lx-num" }, fmtMoney(covered)), " already paid or withheld")),
        h(Stepper, { label: String(year), onPrev: () => setYear(y => y - 1), onNext: () => setYear(y => y + 1) }))),
      t.overVat && h("div", { className: "lx-note bad" }, h("strong", null, "Your gross is heading over ₱3,000,000. "), "Above that line you must register for VAT and the 8% rate is no longer available. Talk to an accountant before you cross it."),
      h("div", { className: "lx-three" }, t.compare.map(c => h("button", { key: c.regime, type: "button", className: "lx-choice", "aria-pressed": t.regime === c.regime, disabled: !c.eligible, onClick: () => actions.patchSection("tax", { regime: c.regime }) },
        h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("strong", { style: { fontSize: 13.5 } }, INFO[c.regime][0]), best && best.regime === c.regime && t.projected > 0 && h(Chip, { tone: "up" }, "Lowest")),
        h("div", { className: "lx-num", style: { fontSize: 20, fontWeight: 600 } }, fmtMoney(c.total)), h("div", { className: "lx-small lx-muted" }, INFO[c.regime][1])))),
      h("section", { className: "lx-card" }, h("div", { className: "lx-pad", style: { borderBottom: "1px solid var(--border)" } }, h("h2", { className: "lx-h" }, "What to file and when"), h("div", { className: "lx-small lx-muted" }, "Fill in what you withheld and paid; each quarter subtracts the ones before it.")),
        h("div", { className: "lx-scroll" }, h("table", { className: "lx-table" }, h("thead", null, h("tr", null, h("th", null, "Quarter"), h("th", null, "Income tax form"), h("th", { className: "r" }, "Gross"), h("th", { className: "r" }, "Withheld (2307)"), h("th", { className: "r" }, "Estimated due"), h("th", { className: "r" }, "Paid"), grad && h("th", { className: "r" }, "2551Q, 3%"), grad && h("th", { className: "r" }, "2551Q paid"))),
          h("tbody", null, t.quarters.map(q => h("tr", { key: q.q }, h("td", null, h("strong", null, "Q" + q.q)), h("td", null, q.form, h("div", { className: "lx-small lx-muted" }, "by " + fmtDate(q.deadline, { year: true }))), h("td", { className: "r lx-num" }, fmtMoney(q.gross), q.projected > 0 && h("div", { className: "lx-small lx-muted" }, fmtMoney(q.received) + " so far")),
            h("td", { className: "r" }, h(Cell, { value: q.withheld, label: "Tax withheld in quarter " + q.q, onSave: v => setY(q.q, { withheld: v }) }), q.autoWithheld > 0 && h("div", { className: "lx-small lx-muted" }, "+ " + fmtMoney(q.autoWithheld) + " logged")), h("td", { className: "r lx-num", style: { fontWeight: 600 } }, fmtMoney(q.due)), h("td", { className: "r" }, h(Cell, { value: q.paid, label: "Income tax paid for quarter " + q.q, onSave: v => setY(q.q, { paid: v }) })),
            grad && h("td", { className: "r lx-num" }, fmtMoney(q.pt), h("div", { className: "lx-small lx-muted" }, "by " + fmtDate(q.ptDeadline))), grad && h("td", { className: "r" }, h(Cell, { value: q.ptPaid, label: "Percentage tax paid for quarter " + q.q, onSave: v => setY(q.q, { ptPaid: v }) })))))))),
      h(TaxReportPanel, { year }),
      h("div", { className: "lx-two" },
        h("section", { className: "lx-card lx-pad", style: { display: "flex", flexDirection: "column", gap: 12 } }, h("h2", { className: "lx-h" }, "Your situation"),
          h("label", { className: "lx-row", style: { fontSize: 13 } }, h("input", { type: "checkbox", checked: !!cfg.mixed, onChange: e => actions.patchSection("tax", { mixed: e.target.checked }) }), "I also have a job where my employer withholds tax"),
          cfg.mixed && h("div", { className: "lx-small lx-muted" }, "The ₱250,000 exemption is used up by your salary, so the 8% applies to all of your business income."),
          cfg.mixed && grad && h("div", { className: "lx-row", style: { fontSize: 13, justifyContent: "space-between" } }, "Taxable salary for the year", h(Cell, { value: yc.compensation, label: "Taxable salary", onSave: v => setY(null, { compensation: v }) })),
          t.regime === "itemized" && h("div", { className: "lx-row", style: { fontSize: 13, justifyContent: "space-between" } }, "Deductible business expenses for the year", h(Cell, { value: yc.expenses, label: "Business expenses", onSave: v => setY(null, { expenses: v }) })),
          h("div", { style: { fontSize: 13 } }, "Income not logged in Ledger", h("div", { className: "lx-row lx-wrap", style: { marginTop: 6 } }, [1, 2, 3, 4].map(q => h("label", { key: q, className: "lx-small lx-muted" }, "Q" + q, h("br"), h(Cell, { value: ((yc.q || {})[q] || {}).extra, label: "Other income in quarter " + q, onSave: v => setY(q, { extra: v }) })))))),
        h("section", { className: "lx-card lx-pad" }, h("h2", { className: "lx-h", style: { marginBottom: 10 } }, "Income that counts"), sources.length ? sources.map(s => h("label", { key: s.id, className: "lx-row", style: { fontSize: 13, padding: "6px 0" } }, h("input", { type: "checkbox", checked: s.taxable !== false, onChange: e => actions.saveItem("incomeSources", { id: s.id, taxable: e.target.checked }) }), h("span", { className: "lx-dot", style: { background: s.color } }), s.name)) : h("div", { className: "lx-small lx-muted" }, "Add income sources in Earnings."),
          h("div", { className: "lx-small lx-muted", style: { marginTop: 8 } }, "Turn off anything already taxed by an employer, or money you only pass on to someone else."))),
      h("div", { className: "lx-note" }, "An estimate, not tax advice. It uses BIR rates in force as of " + M.PH_TAX.checked + " for non-VAT self-employed people. Deadlines on a weekend move to Monday; holidays are not accounted for. You choose the 8% rate on your first 1701Q or 2551Q of the year and can't change it until the next. SSS, PhilHealth and Pag-IBIG are not included."));
  }
  Object.assign(window, { TaxScreen });
})();
