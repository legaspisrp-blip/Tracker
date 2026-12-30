// ============================================================================
// report-print.js — One month's numbers, and the printed monthly report
//   Every report uses monthStats and monthPlan, so they always agree. An item
//   counts in the month it was paid; until it is paid, in the month it is due.
// ============================================================================
(function () {
  const M = Money;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lastDay = m => M.addDays(M.shiftMonth(m, 1) + "-01", -1);

  // The month to open on: this one, unless only another month has entries.
  function reportMonth(state, today) {
    const now = today.slice(0, 7), months = [...new Set(state.transactions.map(t => (t.date || "").slice(0, 7)).filter(Boolean))].sort();
    if (!months.length || months.includes(now)) return now;
    return months.find(m => m > now) || months[months.length - 1];
  }
  function monthStats(state, month, today) {
    const now = month === today.slice(0, 7) ? today : lastDay(month), live = computeStats(state);
    const s = computeStats(state, { now: M.parse(now) });
    const cash = cashFor(state, month, live.cashOnHand), inMonth = x => (x.date || "").slice(0, 7) === month;
    const kept = goalCash(state).filter(inMonth), onCard = M.r2(M.sum(state.transactions.filter(t => inMonth(t) && t.kind === "expense" && t.chargedCreditId), t => t.amount));
    return { ...s, upcoming: live.upcoming, ...cash, kept, onCard, setAside: M.r2(M.sum(kept.filter(e => e.amount > 0), e => e.amount)), fromGoals: M.r2(M.sum(kept.filter(e => e.amount < 0), e => e.amount)), current: month === today.slice(0, 7), future: month > today.slice(0, 7) };
  }
  function monthPlan(state, month, today, fxRate) {
    const from = month + "-01", to = lastDay(month), tx = state.transactions, inMonth = d => d >= from && d <= to;
    const php = (n, c) => (c || "").toUpperCase() === "USD" ? M.r2((n || 0) * (fxRate || 0)) : n || 0;
    const income = M.periodsFor(state, M.addDays(from, -75), M.addDays(to, 75)).map(p => {
      const t = p.received && tx.find(x => x.payKey === p.key);
      return { id: p.key, name: p.source.name, date: p.received ? (t && t.date) || p.log.receivedDate || p.payDate : p.payDate, planned: p.amount, actual: p.received ? (t ? t.amount : p.actual || 0) : null };
    });
    for (const e of state.expectedIncome || []) {
      const t = tx.find(x => x.expectedIncomeId === e.id), got = e.status === "received";
      income.push({ id: e.id, name: e.source, date: (got && t && t.date) || e.expectedDate || "", planned: php(e.amount, e.currency), actual: got ? (t ? t.amount : e.actualAmount || php(e.amount, e.currency)) : null });
    }
    const bills = new Map();
    for (let k = -3; k <= 3; k++) for (const b of M.billsFor(state, M.shiftMonth(month, k), today)) {
      if (b.skipped) continue;
      const l = b.paid || b.got ? tx.filter(x => x.plannedExpenseId === b.id) : [], months = new Set(l.map(t => t.date.slice(0, 7))), due = b.dueDate.slice(0, 7);
      // All paid in one month: one line, there. Otherwise the plan stays in the month
      // it was due, and payments made in other months are listed where they happened.
      if (b.left > 0 ? months.size && !(months.size === 1 && months.has(due)) : months.size > 1) {
        const here = l.filter(t => t.date.slice(0, 7) === due);
        bills.set(b.id, { id: b.id, name: b.name, date: b.dueDate, planned: b.amount, actual: here.length ? M.r2(M.sum(here, t => t.amount)) : null, left: b.left });
        for (const t of l) if (!here.includes(t)) bills.set(t.id, { id: t.id, name: b.name + ", for " + new Date(b.dueDate + "T00:00").toLocaleDateString("en-PH", { month: "long" }), date: t.date, planned: 0, actual: t.amount, unplanned: true });
      } else bills.set(b.id, { id: b.id, name: b.name, date: l.length ? l.map(t => t.date).sort().pop() : b.dueDate, planned: b.amount, actual: l.length ? M.r2(M.sum(l, t => t.amount)) : b.paid ? b.actual : null, left: b.left });
    }
    const sort = l => l.filter(x => inMonth(x.date)).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    const extra = (kind, linked) => tx.filter(t => t.kind === kind && inMonth(t.date || "") && !linked(t)).map(t => ({ id: t.id, name: t.particular, date: t.date, planned: 0, actual: t.amount, unplanned: true }));
    const planIds = new Set(income.map(x => x.id)), billIds = new Set(bills.keys());
    const i = sort([...income, ...extra("income", t => planIds.has(t.payKey) || planIds.has(t.expectedIncomeId))]), e = sort([...bills.values(), ...extra("expense", t => billIds.has(t.plannedExpenseId))]);
    const tot = l => ({ planned: M.r2(M.sum(l, x => x.planned)), actual: M.r2(M.sum(l, x => x.actual || 0)) });
    return { income: i, bills: e, in: tot(i), out: tot(e), unpaid: e.filter(x => x.left > 0) };
  }

  const css = `@page{size:A4;margin:0}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;background:#fff;color:#14224a;font:11.5px/1.5 "Familjen Grotesk",Arial,sans-serif;font-variant-numeric:tabular-nums}
.sheet{width:100%;border-collapse:collapse}.sheet>thead td{padding:11mm 16mm 6mm}.sheet>tfoot td{height:13mm}.sheet>tbody>tr>td{padding:0 16mm;vertical-align:top}.run{display:flex;justify-content:space-between;color:#53628a;font-size:10px;border-bottom:1px solid #d3dcec;padding-bottom:5px}
h1,h2,.num{font-family:"Baloo 2",Arial,sans-serif}h1{margin:0;font-size:38px;line-height:1.05;letter-spacing:-.02em}h2{font-size:16px;margin:22px 0 6px;line-height:1.2;break-after:avoid}.top{display:flex;justify-content:space-between;align-items:center}.top img{width:62px;height:62px}.lead{font-size:14px;max-width:135mm;margin:8px 0 0;color:#33436f}.muted{color:#53628a}
.figs{display:grid;grid-template-columns:repeat(4,1fr);margin:18px 0 4px;border-top:2px solid #14224a;border-bottom:1px solid #d3dcec;break-inside:avoid}.figs div{padding:9px 12px 8px 0}.figs div+div{padding-left:12px;border-left:1px solid #d3dcec}.figs span{color:#53628a}.figs .num{font-size:21px;font-weight:700;line-height:1.25;white-space:nowrap}.pos{color:#0a7a50}.neg{color:#c62b3c}
.two{display:grid;grid-template-columns:1fr 1fr;gap:26px}.bar{break-inside:avoid;margin:7px 0}.bar p{margin:0 0 3px;display:flex;justify-content:space-between;gap:10px}.bar i{display:block;height:6px;border-radius:3px}
.t{width:100%;border-collapse:collapse}.t th{text-align:left;font-weight:500;color:#53628a;padding:4px 8px 4px 0;border-bottom:1.5px solid #14224a}.t td{padding:5px 8px 5px 0;border-bottom:1px solid #e2e8f3;vertical-align:top}.t tr{break-inside:avoid}.t .r{text-align:right;padding-right:0;padding-left:8px;white-space:nowrap}.t .sum td{font-weight:700;border-bottom:0;border-top:1.5px solid #14224a}.d{white-space:nowrap;width:52px}ul{margin:4px 0 0;padding:0;list-style:none}li{margin:0 0 7px;break-inside:avoid}li b{display:block}.end{margin-top:18px;font-size:10px;color:#53628a}`;

  function reportHTML(state, month, today, fxRate) {
    const c = monthStats(state, month, today), plan = monthPlan(state, month, today, fxRate), title = monthLabel(month), name = state.business.name || state.session.name || "";
    const m = (n, dec) => (n < 0 ? "−" : "") + "₱" + Math.abs(n).toLocaleString("en-PH", dec === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const day = d => fmtDate(d), long = d => M.parse(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });
    const cat = id => (state.categories.find(x => x.id === id) || {}).name || "Uncategorized", acct = id => (state.cashAccounts.find(a => a.id === id) || {}).name || "";
    const txs = [...c.transactionsThisMonth].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    const by = {}; for (const t of txs) if (t.kind === "income") by[t.particular] = (by[t.particular] || 0) + t.amount;
    const bars = (rows, color, none) => { const top = Math.max(1, ...rows.map(r => r[1])); return rows.length ? rows.sort((a, b) => b[1] - a[1]).map(r => `<div class="bar"><p><span>${esc(r[0])}</span><b>${m(r[1])}</b></p><i style="width:${Math.max(1, r[1] / top * 100)}%;background:${color}"></i></div>`).join("") : `<p class="muted">${none}</p>`; };
    const lead = !txs.length ? (c.future ? `Nothing is recorded for ${title} yet. This is what's planned.` : `No money in or out was recorded in ${title}.`)
      : `${m(c.monthIncome)} came in and ${m(c.monthExpense)} went out, ${c.net >= 0 ? "so you kept " + m(c.net) : "which is " + m(-c.net) + " more than came in"}${c.current ? " so far" : ""}.` + (c.setAside ? ` ${m(c.setAside)} of the spending went into your savings goals.` : "") + (plan.unpaid.length ? ` ${plan.unpaid.length} planned ${plan.unpaid.length === 1 ? "bill is" : "bills are"} still unpaid.` : "");
    const planRows = l => l.map(x => `<tr><td class="d">${day(x.date)}</td><td>${esc(x.name)}</td><td class="r">${x.unplanned ? '<span class="muted">Not planned</span>' : m(x.planned)}</td><td class="r">${x.actual == null ? '<span class="muted">Not yet</span>' : m(x.actual)}</td></tr>`).join("");
    const table = (h2, l, sum, last) => l.length ? `<h2>${h2}</h2><table class="t"><thead><tr><th>Date</th><th>Name</th><th class="r">Planned</th><th class="r">${last}</th></tr></thead><tbody>${planRows(l)}<tr class="sum"><td colspan="2">Total</td><td class="r">${m(sum.planned)}</td><td class="r">${m(sum.actual)}</td></tr></tbody></table>` : "";
    const cashRow = (label, n) => `<tr><td>${label}</td><td class="r">${m(n)}</td></tr>`;
    const cash = txs.length ? `<h2>Cash</h2><table class="t"><thead><tr><th></th><th class="r">Amount</th></tr></thead><tbody>${cashRow("Opening cash", c.opening)}${cashRow("Money in", c.monthIncome)}${cashRow("Money out", -c.monthExpense)}${c.onCard ? cashRow("Charged to credit cards, not paid in cash", c.onCard) : ""}${c.setAside ? cashRow("Spending that went into your goals", c.setAside) : ""}${c.fromGoals ? cashRow("Spent from your goals", c.fromGoals) : ""}<tr class="sum"><td>Closing cash</td><td class="r">${m(c.closing)}</td></tr>${c.gap ? cashRow(c.gap > 0 ? "Cash you have that no record explains" : "Cash missing from your balances", c.gap) + cashRow("Cash on hand", c.closing + c.gap) : ""}</tbody></table>` : "";
    const debts = c.activeDebts.filter(d => M.debtRemaining(d) > 0), left = M.sum(debts, M.debtRemaining);
    const loans = debts.length ? `<h2>Loans, as of today</h2><table class="t"><thead><tr><th>Loan</th><th class="r">Next payment</th><th class="r">Still owed</th><th class="r">Finished</th></tr></thead><tbody>${debts.map(d => { const p = M.debtPayoff(d, d.multiplier || 1, M.logDate(state, today)); return `<tr><td>${esc(d.name)}</td><td class="r">${m(M.debtDue(d))}</td><td class="r">${m(M.debtRemaining(d))}</td><td class="r">${p ? monthLabel(p.month) : ""}</td></tr>`; }).join("")}<tr class="sum"><td>Total</td><td class="r">${m(c.monthlyDebtObligation)}</td><td class="r">${m(left)}</td><td></td></tr></tbody></table>` : "";
    const added = g => M.r2(M.sum((state.savingsLog || []).filter(e => e.goalId === g.id && e.date.slice(0, 7) === month), M.savingEffect));
    const goals = state.goals.length ? `<h2>Savings goals, as of today</h2><table class="t"><thead><tr><th>Goal</th><th class="r">Change in ${esc(title)}</th><th class="r">Saved</th><th class="r">Target</th><th class="r">Done</th></tr></thead><tbody>${state.goals.map(g => `<tr><td>${esc(g.name)}</td><td class="r">${m(added(g))}</td><td class="r">${m(g.saved || 0)}</td><td class="r">${m(g.target)}</td><td class="r">${g.target ? Math.floor((g.saved || 0) / g.target * 100) : 0}%</td></tr>`).join("")}</tbody></table>` : "";
    const advice = c.future ? [] : generateInsights(state, c).filter(i => i.kind !== "praise").slice(0, 4);
    const journal = txs.length ? `<h2>Every transaction</h2><table class="t"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th class="r">In</th><th class="r">Out</th></tr></thead><tbody>${txs.map(t => `<tr><td class="d">${day(t.date)}</td><td>${esc(t.particular)}</td><td>${esc(cat(t.categoryId))}</td><td>${esc(acct(t.accountId))}</td><td class="r">${t.kind === "income" ? m(t.amount) : ""}</td><td class="r">${t.kind === "income" ? "" : m(t.amount)}</td></tr>`).join("")}<tr class="sum"><td colspan="4">Total</td><td class="r">${m(c.monthIncome)}</td><td class="r">${m(c.monthExpense)}</td></tr></tbody></table>` : "";
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc("Monthly report " + title)}</title><link rel="stylesheet" href="vendor/fonts/fonts.css"><style>${css}</style></head><body><table class="sheet"><thead><tr><td><div class="run"><span>Ledger monthly report</span><span>${esc([name, title].filter(Boolean).join(", "))}</span></div></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
<div class="top"><div><h1>${esc(title)}</h1><p class="lead">${lead}</p></div><img src="icons/icon-192.png" alt=""></div>
<div class="figs"><div><span>Money in</span><div class="num">${m(c.monthIncome, 0)}</div></div><div><span>Money out</span><div class="num">${m(c.monthExpense, 0)}</div></div><div><span>Kept</span><div class="num ${c.net < 0 ? "neg" : "pos"}">${m(c.net, 0)}</div></div><div><span>${c.current || c.future ? "Cash on hand today" : "Cash at month end"}</span><div class="num">${m(c.current || c.future ? c.cashOnHand : c.closing, 0)}</div></div></div>
${txs.length ? `<div class="two"><div><h2>Where it came from</h2>${bars(Object.entries(by), "#2f7de1", "No income recorded.")}</div><div><h2>Where it went</h2>${bars(c.byCategory.map(x => [cat(x.categoryId), x.amount]), "#e8662a", "No spending recorded.")}</div></div>` : ""}
${cash}${table("Income, planned and received", plan.income, plan.in, "Received")}${table("Bills and spending, planned and paid", plan.bills, plan.out, "Paid")}${loans}${goals}
${advice.length ? `<h2>What to watch</h2><ul>${advice.map(a => `<li><b>${esc(a.title)}</b><span class="muted">${esc(a.body)}</span></li>`).join("")}</ul>` : ""}${journal}
<p class="end">Prepared on ${long(today)} from entries in Ledger.</p></td></tr></tbody></table></body></html>`;
  }
  Object.assign(window, { reportMonth, monthStats, monthPlan, reportHTML, REPORT_CSS: css });
})();
