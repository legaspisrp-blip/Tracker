// ============================================================================
// money.js — Pure money logic: pay schedules, monthly bills, paycheck budgets,
// reminders, PH tax, calendar (.ics) export. No React, no storage, no network.
// ============================================================================
(function (root) {
  const pad = n => String(n).padStart(2, "0");
  const parse = s => { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const eomDay = (y, m) => new Date(y, m + 1, 0).getDate();
  const ymd = (y, m, d) => iso(new Date(y, m, Math.min(d, eomDay(y, m))));
  const ym = (y, m) => { const d = new Date(y, m, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
  const shiftMonth = (key, n) => { const p = key.split("-").map(Number); return ym(p[0], p[1] - 1 + n); };
  const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000);
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const prevWorkday = s => { const w = parse(s).getDay(); return w === 6 ? addDays(s, -1) : w === 0 ? addDays(s, -2) : s; };
  const nextWorkday = s => { const w = parse(s).getDay(); return w === 6 ? addDays(s, 2) : w === 0 ? addDays(s, 1) : s; };

  // --------------------------------------------------------------------------
  // Pay schedules. Every payday is derived from the source's rule, so nothing
  // has to be generated or stored per year. state.payLog keeps only what the
  // user did: { [key]: { sent, sentDate, received, actual, ... } }.
  // --------------------------------------------------------------------------
  function nominalPaydays(s, from, to) {
    const out = [], sc = s.schedule || {};
    if (sc.type === "weekly" || sc.type === "biweekly") {
      if (!sc.anchor) return out;
      const step = sc.type === "weekly" ? 7 : 14;
      let d = addDays(sc.anchor, Math.ceil(diffDays(from, sc.anchor) / step) * step);
      for (; d <= to; d = addDays(d, step)) out.push(d);
      return out;
    }
    const days = sc.type === "semimonthly" ? [sc.day1 || 15, sc.day2 || 31] : [sc.day1 || 31];
    for (let k = from.slice(0, 7); k <= to.slice(0, 7); k = shiftMonth(k, 1)) {
      const p = k.split("-").map(Number);
      for (const day of days) { const d = ymd(p[0], p[1] - 1, day); if (d >= from && d <= to) out.push(d); }
    }
    return out.sort();
  }
  function previousPayday(s, d) {
    const l = nominalPaydays(s, addDays(d, -40), addDays(d, -1));
    return l[l.length - 1] || null;
  }
  // When the invoice / timesheet for a given payday has to go out.
  function nominalSend(s, d) {
    const doc = s.doc || {};
    if (!doc.kind || doc.kind === "none") return null;
    if (doc.rule === "previousPayday") return previousPayday(s, d);
    if (doc.rule === "mondayWeekBefore") { const x = addDays(d, -7); return addDays(x, -((parse(x).getDay() + 6) % 7)); }
    return addDays(d, -(doc.days || 0));
  }
  // A cut-off the user picked (source.cutoffs): the last day each payday pays for.
  // Weekly schedules keep a distance in days, monthly ones a day of the month.
  const cutSlot = (s, d) => { const sc = s.schedule || {}, p = d.split("-").map(Number); return sc.type === "semimonthly" && d !== ymd(p[0], p[1] - 1, sc.day1 || 15) ? "b" : "a"; };
  const byDays = s => ["weekly", "biweekly"].includes((s.schedule || {}).type);
  function cutRule(s, d, end) {
    if (byDays(s)) return { lag: diffDays(d, end) };
    const a = d.split("-").map(Number), b = end.split("-").map(Number);
    return { back: (a[0] - b[0]) * 12 + a[1] - b[1], day: addDays(end, 1).slice(8) === "01" ? 31 : b[2] };
  }
  function cutEnd(s, d) {
    const r = s.cutoffs[cutSlot(s, d)]; if (!r) return null;
    if (r.lag != null) return addDays(d, -r.lag);
    const p = d.split("-").map(Number); return ymd(p[0], p[1] - 1 - r.back, r.day);
  }
  function coverage(s, d) {
    if (s.cutoffs && d >= s.cutoffs.from) { const end = cutEnd(s, d), before = cutEnd(s, previousPayday(s, d)); if (end && before && before < end) return [addDays(before, 1), end]; }
    // Clients who pay one period behind: this payday is for the one before.
    if (s.paysBehind) { const p = previousPayday(s, d); return coverage({ ...s, paysBehind: false }, p); }
    const sc = s.schedule || {};
    if (sc.coverage === "sinceLastSend") { const p = previousPayday(s, d); return [addDays(nominalSend(s, p), 1), nominalSend(s, d)]; }
    if (sc.type === "biweekly") { const lag = sc.lag == null ? 6 : sc.lag; return [addDays(d, -lag - 13), addDays(d, -lag)]; }
    if (sc.type === "weekly") return [addDays(d, -6), d];
    if (sc.type === "monthly") return [d.slice(0, 8) + "01", d];
    const p = previousPayday(s, d);
    return [addDays(p, 1), d];
  }
  // Records can't fall before the start date, so nothing is dated earlier.
  const logDate = (state, today) => state.trackFrom && state.trackFrom > today ? state.trackFrom : today;
  function periodsFor(state, from, to, opts) {
    // Nothing before state.trackFrom counts. A payday on the day before it moves
    // to it, and so does anything that had to be sent earlier.
    const log = state.payLog || {}, out = [], T = state.trackFrom || "", eve = T && addDays(T, -1), all = opts && opts.includeRemoved;
    for (const s of state.incomeSources || []) {
      if (s.archived) continue;
      // Look a little wider than asked, because weekends can move a date.
      const days = nominalPaydays(s, addDays(from, -4), addDays(to, 4));
      // A payday moved by hand counts where it moved to, however far that is.
      for (const k in log) { const d = k.slice(s.id.length + 1), at = log[k] && log[k].payDate; if (at && at >= from && at <= to && k === s.id + "|" + d && !days.includes(d)) days.push(d); }
      for (const d of days) {
        const key = s.id + "|" + d, l = log[key] || {}, base = s.weekendPay === "prev" ? prevWorkday(d) : d, carried = !!T && base === eve;
        if (!(opts && opts.includeBeforeStart) && s.startDate && d < s.startDate && !(l.payDate >= s.startDate) && !(carried && s.startDate <= T)) continue;
        const payDate = l.payDate || (carried ? T : base);
        if (T && payDate < T && !l.received || l.removed && !all) continue;
        if (payDate < from || payDate > to) continue;
        const due = l.noSend && !all ? null : nominalSend(s, d), send = due && T && due < T ? T : due, cov = coverage(s, d);
        out.push({
          key, source: s, nominal: d, payDate,
          sendDate: send && (l.sendDate || (s.weekendSend === "next" ? nextWorkday(send) : send)),
          docKind: send ? s.doc.kind : null, covFrom: l.covFrom || cov[0], covTo: l.covTo || cov[1],
          amount: l.amount != null ? l.amount : s.amount || 0,
          sent: !!l.sent || !!l.received, received: !!l.received, removed: !!l.removed, noSend: !!l.noSend, actual: l.actual, log: l
        });
      }
    }
    return out.sort((a, b) => a.payDate.localeCompare(b.payDate));
  }

  // --------------------------------------------------------------------------
  // Debts & bills
  // --------------------------------------------------------------------------
  const debtRemaining = d => Math.max(0, r2((d.monthlyPayment || 0) * ((d.totalMonths || 0) - (d.paidMonths || 0))));
  // Months one payment covers: by amount when the loan has a pace or the payment is only part of a bill, else one.
  const debtMonths = (d, tx) => (d.multiplier || tx.part) && d.monthlyPayment ? tx.amount / d.monthlyPayment : 1;
  const debtStep = d => r2((d.monthlyPayment || 0) * (d.multiplier || 1));
  const debtDue = d => Math.min(debtStep(d), debtRemaining(d));
  function debtPayoff(d, multiplier, today) {
    const step = (d.monthlyPayment || 0) * multiplier, rem = debtRemaining(d);
    if (!step || rem <= 0) return null;
    const n = Math.ceil(r2(rem / step)), now = today.slice(0, 7);
    const start = d.startMonth && d.startMonth > now ? d.startMonth : now;
    return { payments: n, month: shiftMonth(start, n - 1) };
  }
  function billId(type, refId, month) { return "pexp_" + type + "_" + refId + "_" + month; }
  function activeInMonth(x, month) { return !(x.startMonth && month < x.startMonth) && !(x.endMonth && month > x.endMonth); }

  function billsFor(state, month, today) {
    const planned = (state.plannedExpenses || []).filter(p => p.dueDate && p.dueDate.slice(0, 7) === month);
    const p = month.split("-").map(Number), rows = [], used = new Set();
    // A bill paid in parts (pe.part) owes its amount less what its payments add up to.
    const partOf = pe => { const got = pe && pe.part && pe.status !== "completed" ? r2(sum((state.transactions || []).filter(t => t.plannedExpenseId === pe.id), t => t.amount)) : 0; return { got, full: got > 0 && got >= pe.amount - 0.005 }; };
    const owing = b => Object.assign(b, { left: b.paid ? 0 : r2(Math.max(0, b.amount - b.got)) });
    // Without a standing choice, a bill stays with the paycheck picked for it last.
    const lastFund = (field, id) => (state.plannedExpenses || []).reduce((a, x) => x[field] === id && x.fundedBy != null && x.dueDate && x.dueDate.slice(0, 7) < month && (!a || x.dueDate > a.dueDate) ? x : a, null);
    const add = (type, ref, field, name, amount, day, extra) => {
      const pe = planned.find(x => x[field] === ref.id);
      if (pe) used.add(pe.id);
      const { got, full } = partOf(pe), paid = !!pe && (pe.status === "completed" || full);
      if (!paid && !(pe && pe.custom) && !(amount > 0)) return;
      rows.push(owing(Object.assign({
        got: paid ? 0 : got,
        id: pe ? pe.id : billId(type, ref.id, month), type, refId: ref.id, name,
        amount: paid ? (pe.amount || amount) : pe && pe.custom ? pe.amount : amount,
        actual: full ? got : paid ? (pe.actualAmount != null ? pe.actualAmount : pe.amount) : null,
        dueDate: pe ? pe.dueDate : ymd(p[0], p[1] - 1, day || 1),
        fundedBy: (pe && pe.fundedBy != null ? pe.fundedBy : ref.fundedBy || (lastFund(field, ref.id) || {}).fundedBy) || null,
        paid, skipped: !!pe && pe.status === "skipped", accountLabel: ref.accountLabel || ""
      }, extra)));
    };
    for (const r of state.recurring || []) {
      if (r.frequency !== "monthly" || r.kind === "income" || !activeInMonth(r, month)) continue;
      add("rec", r, "recurringId", r.particular, r.amount, r.dueDay, { categoryId: r.categoryId, accountId: r.accountId });
    }
    const now = today.slice(0, 7);
    for (const d of state.debts || []) {
      if (!activeInMonth(d, month)) continue;
      const base = [d.startMonth || now, (state.trackFrom || now).slice(0, 7), now].sort()[2];
      let rem = debtRemaining(d), due = Math.min(debtStep(d), rem);
      for (let k = base; k < month; k = shiftMonth(k, 1)) {
        const pe = (state.plannedExpenses || []).find(x => x.debtId === d.id && x.dueDate && x.dueDate.slice(0, 7) === k);
        if (pe && (pe.status === "completed" || pe.status === "skipped")) continue;
        rem = Math.max(0, r2(rem - Math.min(rem, pe && pe.custom ? r2(pe.amount - partOf(pe).got) : debtStep(d))));
      }
      if (month > base) due = Math.min(debtStep(d), rem);
      add("debt", d, "debtId", d.name, r2(due), d.dueDay, { categoryId: "cat-debt", debtId: d.id });
    }
    for (const c of state.creditAccounts || []) {
      const min = c.balance > 0 ? c.minPayment || Math.min(c.balance, Math.max(500, Math.round(c.balance * 0.05))) : 0;
      add("cred", c, "creditId", c.name + " · min pay", min, c.dueDay, { categoryId: "cat-debt", creditId: c.id });
    }
    for (const pe of planned) {
      // A paid bill stays on its month after its monthly rule, loan or card is gone.
      if (used.has(pe.id) || (pe.recurringId || pe.debtId || pe.creditId) && pe.status !== "completed") continue;
      const { got, full } = partOf(pe), paid = pe.status === "completed" || full;
      rows.push(owing({
        got: paid ? 0 : got, id: pe.id, type: "once", refId: null, name: pe.particular, amount: pe.amount || 0, dueDate: pe.dueDate,
        actual: full ? got : paid ? (pe.actualAmount != null ? pe.actualAmount : pe.amount) : null,
        fundedBy: pe.fundedBy || null, paid, skipped: pe.status === "skipped",
        categoryId: pe.categoryId, accountId: pe.accountId, accountLabel: ""
      }));
    }
    return rows.filter(b => b.paid || !state.trackFrom || b.dueDate >= state.trackFrom).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  // Which bills a payday pays for: salary from the 30th to the 14th pays the 1st,
  // salary from the 15th to the 28th pays the 15th. It goes by the scheduled day,
  // so a 16th paid on Friday the 14th still pays the 15th, unless the pay date was
  // set by hand. A month-end salary counts as the 30th, also on Feb 28.
  // Paid every two weeks, a payday from the 29th on is the third of its month. It
  // stays in that month, with the 15th.
  function payHalf(p) {
    const moved = p.log.payDate, d = moved || p.nominal, sc = p.source.schedule || {}, day = Number(d.slice(8));
    if (sc.type === "biweekly" && Number(p.nominal.slice(8)) >= 29 && d.slice(0, 7) === p.nominal.slice(0, 7)) return d.slice(0, 7) + ":2";
    const monthEnd = !moved && addDays(d, 1).slice(8) === "01" && sc.type !== "weekly" && sc.type !== "biweekly";
    return day >= 29 || monthEnd ? shiftMonth(d.slice(0, 7), 1) + ":1" : d.slice(0, 7) + (day < 15 ? ":1" : ":2");
  }
  function budgetFor(state, month, today) {
    const bills = billsFor(state, month, today), T = state.trackFrom, opts = { includeBeforeStart: true };
    const sources = (state.incomeSources || []).filter(s => !s.archived);
    const start = shiftMonth(month, -1) + "-20", pays = periodsFor(state, start, addDays(month + "-28", 75), opts);
    const every = periodsFor({ ...state, trackFrom: null }, start, addDays(month + "-28", 7), { ...opts, includeRemoved: true });
    return [1, 2].map(half => {
      const slot = month + ":" + half, here = pays.filter(p => payHalf(p) === slot), before = addDays(month + "-01", -1);
      const from = half === 2 ? month + "-15" : before.slice(8) === "31" ? addDays(before, -1) : before, to = month + (half === 2 ? "-28" : "-14"), starts = !!T && T >= from && T <= to;
      const mine = bills.filter(b => (Number(b.dueDate.slice(8)) < 15 ? 1 : 2) === half);
      const envelopes = sources.map(s => {
        const ps = here.filter(p => p.source.id === s.id), bs = mine.filter(b => b.fundedBy === s.id);
        const e = makeEnvelope(s.id, s, ps, bs, savingsFor(state, s.id, half, month, ps.length > 0)); if (ps.length) return e;
        // Say why this client has no paycheck here, and what was left out.
        const out = every.filter(p => p.source.id === s.id && payHalf(p) === slot && (p.removed || starts && p.payDate < T)).pop();
        const next = pays.find(p => p.source.id === s.id && payHalf(p) > slot);
        return { ...e, quiet: true, left: out ? { key: out.key, date: out.payDate, removed: out.removed } : null, next: next ? next.payDate : null };
      }).sort((a, b) => !!(a.quiet && !a.bills.length) - !!(b.quiet && !b.bills.length));
      const loose = mine.filter(b => !b.fundedBy || !sources.some(s => s.id === b.fundedBy));
      if (loose.length) envelopes.push(makeEnvelope("none", null, [], loose));
      return {
        half, from: starts ? T : from, to, envelopes, bills: mine,
        expected: sum(envelopes, e => e.expected), assigned: sum(envelopes, e => e.assigned), aside: sum(envelopes, e => e.aside),
        paid: sum(mine, b => b.paid ? b.actual : b.got)
      };
    });
  }
  // Savings set aside from one client's paycheck (pay-savings.js).
  const savingPlanId = (sourceId, half, goalId) => "sp_" + sourceId + "_" + half + "_" + goalId;
  function savingAmount(p, month) {
    if (!p) return 0;
    if (p.only && p.only[month] != null) return p.only[month];
    const k = Object.keys(p.rates || {}).filter(m => m <= month).sort().pop();
    return k ? p.rates[k] : 0;
  }
  function savingsFor(state, sourceId, half, month, paid) {
    return (state.goals || []).map(goal => {
      const id = savingPlanId(sourceId, half, goal.id), key = id + "|" + month, p = (state.savingPlans || []).find(x => x.id === id);
      const amount = savingAmount(p, month), entries = (state.savingsLog || []).filter(e => e.planKey === key && e.goalId === goal.id && e.kind === "in"), saved = r2(sum(entries, e => e.amount));
      return { key, goal, amount, entries, saved, left: r2(Math.max(0, amount - saved)), done: entries.length > 0 && saved >= amount - 0.005 };
    }).filter(x => x.entries.length || paid && x.amount > 0);
  }
  // When paychecks come, and which kept bills go into a goal, for the next year.
  // Later years repeat the same pattern.
  function savingYear(state, today) {
    const from = [today.slice(0, 7), (state.trackFrom || "").slice(0, 7)].sort()[1], slots = new Map(), kept = [];
    for (const p of periodsFor(state, shiftMonth(from, -1) + "-20", shiftMonth(from, 13) + "-01", { includeBeforeStart: true })) { const k = p.source.id + "|" + payHalf(p); slots.set(k, [...(slots.get(k) || []), p]); }
    const rule = b => b.type === "rec" ? state.recurring.find(r => r.id === b.refId) : b.type === "once" ? state.plannedExpenses.find(e => e.id === b.id) : null;
    const keeps = [...(state.recurring || []), ...(state.plannedExpenses || [])].some(r => r.keep && r.goalId);
    if (keeps) for (let i = 0; i <= 12; i++) for (const b of billsFor(state, shiftMonth(from, i), today)) {
      const r = rule(b); if (r && r.keep && r.goalId && !b.paid && !b.skipped) kept.push({ name: b.name, goalId: r.goalId, rule: b.type === "rec" ? r : null, i, half: Number(b.dueDate.slice(8)) < 15 ? 1 : 2, amount: b.left });
    }
    return { from, slots, kept };
  }
  // What the plan still adds to a goal in one half of month `i` of a saving year.
  function planAdds(state, goal, year, i, half) {
    const month = shiftMonth(year.from, i), like = i <= 12 ? i : (i - 1) % 12 + 1, slot = shiftMonth(year.from, like) + ":" + half, out = [];
    for (const s of state.incomeSources || []) {
      const p = !s.archived && (state.savingPlans || []).find(x => x.id === savingPlanId(s.id, half, goal.id)); if (!p || !year.slots.has(s.id + "|" + slot)) continue;
      const n = r2(savingAmount(p, month) - (i ? 0 : sum((state.savingsLog || []).filter(e => e.planKey === p.id + "|" + month && e.goalId === goal.id && e.kind === "in"), e => e.amount)));
      if (n > 0) out.push({ name: s.name, sourceId: s.id, half, goal, amount: n });
    }
    for (const k of year.kept) if (k.goalId === goal.id && k.i === like && k.half === half && (i <= 12 || k.rule && activeInMonth(k.rule, month))) out.push({ name: k.name, half, goal, amount: k.amount });
    return out;
  }
  // The month a goal is reached if the plan is kept. `atEnd` is its total on the
  // goal's own date, `short` how much more a month it takes to make that date.
  function goalReach(state, goal, year) {
    const need = r2((goal.target || 0) - (goal.saved || 0)); if (!(goal.target > 0) || need <= 0) return null;
    const any = (state.savingPlans || []).some(p => p.goalId === goal.id) || year.kept.some(k => k.goalId === goal.id), end = goal.deadline || "";
    let added = 0, byEnd = 0, recent = 0, hit = null;
    for (let i = 0; i < 600 && any; i++) {
      const month = shiftMonth(year.from, i); if (hit && !(end && month <= end.slice(0, 7))) break;
      for (const half of [1, 2]) {
        const n = sum(planAdds(state, goal, year, i, half), x => x.amount), day = month + (half === 1 ? "-01" : "-15");
        added = r2(added + n); if (i >= 588) recent += n;
        if (end && day <= end) byEnd = added;
        if (!hit && added >= need - 0.005) hit = { month, in: i, day };
      }
    }
    const late = !!end && (!hit || hit.day > end), left = late && end.slice(0, 7) >= year.from ? (+end.slice(0, 4) - +year.from.slice(0, 4)) * 12 + +end.slice(5, 7) - +year.from.slice(5, 7) + 1 : 0;
    return { month: hit && hit.month, in: hit && hit.in, added, atEnd: r2((goal.saved || 0) + byEnd), left: r2(Math.max(0, need - added)), slow: !hit && recent > 0, late, end, short: left ? Math.ceil((need - byEnd) / left) : 0 };
  }
  // The next 12 months of the plan: what each goal gets and what it grows to.
  function savingOutlook(state, year) {
    const total = new Map((state.goals || []).map(g => [g.id, g.saved || 0]));
    return Array.from({ length: 12 }, (_, i) => {
      const rows = [1, 2].flatMap(half => (state.goals || []).flatMap(g => planAdds(state, g, year, i, half))), goals = {};
      for (const g of state.goals || []) { const add = r2(sum(rows.filter(x => x.goal === g), x => x.amount)); total.set(g.id, r2(total.get(g.id) + add)); goals[g.id] = { add, total: total.get(g.id) }; }
      return { month: shiftMonth(year.from, i), rows, goals };
    });
  }
  // Paid every week or two, some months bring one paycheck more than usual. It
  // joins the others that pay the same bills: a third one with the 15th, a fifth
  // weekly one with the next 1st.
  const usualPays = s => ({ biweekly: 1, weekly: 2 })[(s.schedule || {}).type] || 0;
  function extraPays(pays) {
    const n = pays.length && usualPays(pays[0].source), l = [...pays].sort((a, b) => a.payDate.localeCompare(b.payDate));
    return !n || l.length <= n ? [] : pays[0].source.schedule.type === "biweekly" ? l.slice(n) : l.slice(0, l.length - n);
  }
  function makeEnvelope(id, source, pays, bills, savings) {
    const expected = r2(sum(pays, p => p.received ? p.actual : p.amount));
    const assigned = r2(sum(bills, b => b.skipped ? 0 : b.paid ? b.actual : b.amount));
    const aside = r2(sum(savings || [], x => Math.max(x.amount, x.saved)));
    return {
      id, source, pays, bills, savings: savings || [], expected, assigned, aside, free: r2(expected - assigned - aside),
      received: r2(sum(pays, p => p.received ? p.actual : 0)), paid: r2(sum(bills, b => b.paid ? b.actual : b.got))
    };
  }

  // --------------------------------------------------------------------------
  // PH income tax — self-employed / professional (TRAIN rates, 2023 onward).
  // If Congress changes these, this table is the only thing to edit.
  // --------------------------------------------------------------------------
  const PH_TAX = {
    checked: "December 2026",
    exempt: 250000, flatRate: 0.08, percentageTax: 0.03, osd: 0.40, vatThreshold: 3000000,
    brackets: [[0, 0, 0], [250000, 0, 0.15], [400000, 22500, 0.20], [800000, 102500, 0.25], [2000000, 402500, 0.30], [8000000, 2202500, 0.35]]
  };
  function graduatedTax(taxable) {
    if (taxable <= 0) return 0;
    let b = PH_TAX.brackets[0];
    for (const x of PH_TAX.brackets) if (taxable > x[0]) b = x;
    return r2(b[1] + (taxable - b[0]) * b[2]);
  }
  function incomeTax(regime, gross, o) {
    o = o || {};
    if (regime === "flat8") return r2(Math.max(0, gross - (o.mixed ? 0 : PH_TAX.exempt)) * PH_TAX.flatRate);
    const net = regime === "osd" ? gross * (1 - PH_TAX.osd) : Math.max(0, gross - (o.expenses || 0));
    const comp = o.mixed ? o.compensation || 0 : 0;
    return r2(graduatedTax(net + comp) - graduatedTax(comp));
  }
  function taxTotal(regime, gross, o) {
    const it = incomeTax(regime, gross, o), pt = regime === "flat8" ? 0 : r2(gross * PH_TAX.percentageTax);
    return { incomeTax: it, percentageTax: pt, total: r2(it + pt) };
  }
  // opts.received: leave out pay that is still expected.
  function taxYear(state, year, today, opts) {
    const cfg = state.tax || {}, regime = cfg.regime || "flat8", yc = (cfg.years || {})[year] || {}, sources = state.incomeSources || [];
    const taxable = id => { const s = sources.find(x => x.id === id); return !s || s.taxable !== false; };
    const qOf = d => Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1;
    const only = !!(opts && opts.received), entries = [];
    const Q = [1, 2, 3, 4].map(q => {
      const c = (yc.q || {})[q] || {};
      return { q, received: Number(c.extra) || 0, projected: 0, withheld: Number(c.withheld) || 0, autoWithheld: 0, paid: Number(c.paid) || 0, ptPaid: Number(c.ptPaid) || 0 };
    });
    for (const t of state.transactions || []) {
      if (t.kind !== "income" || !t.date || t.date.slice(0, 4) !== String(year) || t.taxable === false || !taxable(t.sourceId)) continue;
      const row = Q[qOf(t.date) - 1];
      entries.push({ q: row.q, date: t.date, name: t.particular, gross: r2(t.amount + (t.withheld || 0)), withheld: t.withheld || 0 });
      row.received += t.amount + (t.withheld || 0); row.autoWithheld += t.withheld || 0;
    }
    for (const p of periodsFor(state, year + "-01-01", year + "-12-31")) {
      if (p.received || p.source.taxable === false || p.payDate < addDays(today, -31)) continue;
      Q[qOf(p.payDate) - 1].projected += p.amount;
      if (!only) entries.push({ q: qOf(p.payDate), date: p.payDate, name: p.source.name, gross: p.amount, withheld: 0, expected: true });
    }
    for (const q of Q) { const c = (yc.q || {})[q.q] || {}; if (+c.extra || q.withheld) entries.push({ q: q.q, date: "", name: +c.extra ? "Other income you added" : "Tax withheld you added", gross: +c.extra || 0, withheld: q.withheld }); }
    entries.sort((a, b) => a.q - b.q || a.date.localeCompare(b.date));
    const received = r2(sum(Q, q => q.received)), projected = r2(received + sum(Q, q => q.projected));
    const o = { mixed: !!cfg.mixed, expenses: Number(yc.expenses) || 0, compensation: Number(yc.compensation) || 0 };
    let cum = 0, credits = 0;
    const qo = Object.assign({}, o, { compensation: 0 });
    for (const q of Q) {
      q.gross = r2(q.received + (only ? 0 : q.projected)); cum = r2(cum + q.gross);
      const wh = q.withheld + q.autoWithheld;
      const share = projected ? cum / projected : 0;
      const it = q.q === 4 ? incomeTax(regime, cum, o) : incomeTax(regime, cum, Object.assign({}, qo, { expenses: o.expenses * share }));
      q.cumulative = cum; q.taxToDate = it; q.expensesToDate = r2(o.expenses * (q.q === 4 ? 1 : share));
      q.due = Math.max(0, r2(it - credits - wh));
      credits = r2(credits + wh + (q.paid || q.due));
      q.form = q.q === 4 ? "1701A / 1701" : "1701Q";
      q.deadline = nextWorkday(q.q === 4 ? (year + 1) + "-04-15" : year + "-" + ["05", "08", "11"][q.q - 1] + "-15");
      q.pt = regime === "flat8" ? 0 : r2(q.gross * PH_TAX.percentageTax);
      q.ptDeadline = nextWorkday(q.q === 4 ? (year + 1) + "-01-25" : year + "-" + ["04", "07", "10"][q.q - 1] + "-25");
    }
    const compare = ["flat8", "osd", "itemized"].map(r => Object.assign({ regime: r, eligible: r !== "flat8" || projected <= PH_TAX.vatThreshold }, taxTotal(r, projected, o)));
    const total = compare.find(c => c.regime === regime);
    return {
      year, regime, received, projected, entries, quarters: Q, compare, total,
      onReceived: taxTotal(regime, received, o), rate: projected ? total.total / projected : 0,
      withheld: r2(sum(Q, q => q.withheld + q.autoWithheld)), paid: r2(sum(Q, q => q.paid + q.ptPaid)),
      overVat: projected > PH_TAX.vatThreshold
    };
  }

  // --------------------------------------------------------------------------
  // Reminders
  // --------------------------------------------------------------------------
  const REMINDER_DEFAULTS = { sendLead: 2, billLead: 5, taxLead: 21, browser: false, emailDaily: false, email: "" };
  const peso = n => "₱" + Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 });
  const when = n => n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "1 day late" : n < 0 ? -n + " days late" : "in " + n + " days";
  const shortDate = s => parse(s).toLocaleDateString("en-PH", { month: "short", day: "numeric" });

  // How far back unfinished things still count: two months, never before the
  // start date. Without a start date, old months may simply never have been ticked.
  const openFrom = (state, today, far) => { const T = state.trackFrom, back = shiftMonth(today.slice(0, 7), -2) + "-01"; return T ? (T > back ? T : back) : far || today.slice(0, 8) + "01"; };
  // Unpaid bills up to `end`, oldest first. Late ones stay until paid or skipped;
  // `on` is the day the money is needed. Every total of what's still owed uses this.
  function openBills(state, today, end) {
    const out = [], left = {}, from = openFrom(state, today); for (const d of state.debts || []) left[d.id] = debtRemaining(d);
    for (let m = from.slice(0, 7); m <= end.slice(0, 7); m = shiftMonth(m, 1))
      for (const b of billsFor(state, m, today)) {
        let amount = b.left; if (b.paid || b.skipped || b.dueDate > end) continue;
        if (b.type === "debt" && b.debtId in left) { amount = r2(Math.min(amount, left[b.debtId])); left[b.debtId] = r2(left[b.debtId] - amount); }
        if (amount > 0) out.push({ ...b, amount, late: b.dueDate < today, on: b.dueDate < today ? today : b.dueDate });
      }
    return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }
  // Pay not logged yet, the same way.
  const openPays = (state, today, end) => periodsFor(state, openFrom(state, today, addDays(today, -31)), end).filter(p => !p.received).map(p => ({ ...p, late: p.payDate < today, on: p.payDate < today ? today : p.payDate }));

  function reminders(state, today) {
    const cfg = Object.assign({}, REMINDER_DEFAULTS, (state.settings || {}).reminders), out = [];
    const push = x => { x.daysOut = diffDays(x.date, today); x.when = when(x.daysOut); out.push(x); };
    const since = state.trackFrom ? openFrom(state, today) : addDays(today, -31);
    for (const p of periodsFor(state, since, addDays(today, 60))) {
      const cov = shortDate(p.covFrom) + " – " + shortDate(p.covTo);
      if (p.sendDate && !p.sent && p.sendDate <= addDays(today, cfg.sendLead) && !(p.source.startDate && p.sendDate < p.source.startDate))
        push({ id: "send:" + p.key, kind: "send", date: p.sendDate, title: "Send " + p.source.name + " " + p.docKind, detail: "Covers " + cov, amount: p.amount, key: p.key, screen: "earnings" });
      if (!p.received && p.payDate < today)
        push({ id: "pay:" + p.key, kind: "pay", date: p.payDate, title: p.source.name + " pay not logged yet", detail: "Expected " + peso(p.amount), amount: p.amount, key: p.key, screen: "earnings" });
    }
    const byDate = {}, cur = today.slice(0, 7);
    for (const m of [shiftMonth(cur, -2), shiftMonth(cur, -1), cur, shiftMonth(cur, 1)])
      for (const b of billsFor(state, m, today)) {
        if (b.paid || b.skipped || b.dueDate > addDays(today, cfg.billLead) || b.dueDate < since) continue;
        (byDate[b.dueDate] = byDate[b.dueDate] || []).push(b);
      }
    for (const d of Object.keys(byDate)) {
      const l = byDate[d], total = sum(l, b => b.left);
      push({
        id: "bill:" + d, kind: "bill", date: d, amount: total, screen: "payments", month: d.slice(0, 7),
        title: l.length === 1 ? l[0].name + " due" : l.length + " bills due " + shortDate(d),
        detail: peso(total) + (l.length > 1 ? " · " + l.slice(0, 3).map(b => b.name).join(", ") + (l.length > 3 ? " +" + (l.length - 3) + " more" : "") : "")
      });
    }
    for (const inv of state.invoices || [])
      if (inv.status === "sent" && inv.dueDate && inv.dueDate < today)
        push({ id: "inv:" + inv.id, kind: "invoice", date: inv.dueDate, title: "Invoice " + (inv.number || "") + " unpaid", detail: (inv.clientName || "") + " · " + (inv.currency === "USD" ? "$" + Number(inv.total).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : peso(inv.total)), amount: inv.total, currency: inv.currency || "PHP", screen: "invoices" });
    if ((state.incomeSources || []).length) {
      const y = Number(today.slice(0, 4));
      for (const yr of [y - 1, y]) {
        const t = taxYear(state, yr, today);
        if (!t.projected) continue;
        for (const q of t.quarters) {
          const near = d => d >= today && d <= addDays(today, cfg.taxLead);
          if (near(q.deadline) && !q.paid) push({ id: "tax:" + yr + q.q, kind: "tax", date: q.deadline, title: "BIR " + q.form + " due", detail: "Estimate " + peso(q.due), amount: q.due, screen: "tax" });
          if (q.pt && near(q.ptDeadline) && !q.ptPaid) push({ id: "pt:" + yr + q.q, kind: "tax", date: q.ptDeadline, title: "BIR 2551Q due", detail: "Estimate " + peso(q.pt), amount: q.pt, screen: "tax" });
        }
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  function digestText(list) {
    if (!list.length) return "Nothing due. You're clear.";
    return list.map(r => "- " + r.title + " — " + shortDate(r.date) + " (" + r.when + ")" + (r.detail ? "\n  " + r.detail : "")).join("\n");
  }

  // Calendar file. Google / Apple / Outlook then remind the user with Ledger closed.
  function icsFor(state, today, months) {
    const to = addDays(today, Math.round((months || 12) * 30.5)), ev = [];
    for (const p of periodsFor(state, today, addDays(to, 31))) {
      if (p.sendDate && !p.sent && p.sendDate >= today && p.sendDate <= to) ev.push([p.sendDate, "send-" + p.key, "Send " + p.source.name + " " + p.docKind, "Covers " + shortDate(p.covFrom) + " – " + shortDate(p.covTo)]);
      if (!p.received && p.payDate <= to) ev.push([p.payDate, "pay-" + p.key, "Payday: " + p.source.name, "Expected " + peso(p.amount)]);
    }
    for (let m = today.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) {
      const by = {};
      for (const b of billsFor(state, m, today)) if (!b.paid && !b.skipped && b.dueDate >= today && b.dueDate <= to) (by[b.dueDate] = by[b.dueDate] || []).push(b);
      for (const d of Object.keys(by)) ev.push([d, "bills-" + d, "Bills due: " + peso(sum(by[d], b => b.left)), by[d].map(b => b.name + " " + peso(b.left)).join("\n")]);
    }
    if ((state.incomeSources || []).length) for (const yr of [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) for (const q of taxYear(state, yr, today).quarters) {
      if (!q.gross) continue;
      if (q.deadline >= today && q.deadline <= to) ev.push([q.deadline, "tax-" + yr + q.q, "BIR " + q.form + " deadline", "Estimate " + peso(q.due)]);
      if (q.pt && q.ptDeadline >= today && q.ptDeadline <= to) ev.push([q.ptDeadline, "pt-" + yr + q.q, "BIR 2551Q deadline", "Estimate " + peso(q.pt)]);
    }
    const esc = s => String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
    // RFC 5545: lines are at most 75 bytes, continuation lines start with a space.
    const fold = s => { let out = "", n = 0; for (const ch of s) { const b = unescape(encodeURIComponent(ch)).length; if (n + b > 73) { out += "\r\n "; n = 1; } out += ch; n += b; } return out; };
    const c = s => s.replace(/-/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ledger//EN", "X-WR-CALNAME:Ledger"];
    for (const e of ev) lines.push("BEGIN:VEVENT", "UID:" + e[1].replace(/[^\w-]/g, "_") + "@ledger", "DTSTAMP:" + c(today) + "T000000Z", "DTSTART;VALUE=DATE:" + c(e[0]), "DTEND;VALUE=DATE:" + c(addDays(e[0], 1)), "SUMMARY:" + esc(e[2]), "DESCRIPTION:" + esc(e[3]), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(e[2]), "TRIGGER:-PT15H", "END:VALARM", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(e[2]), "TRIGGER:PT8H", "END:VALARM", "END:VEVENT");
    lines.push("END:VCALENDAR");
    return { text: lines.map(fold).join("\r\n") + "\r\n", count: ev.length };
  }

  // --- Savings and the accounts that hold them (goals.js) ---
  const savingEffect = e => e.kind === "in" ? e.amount : e.kind === "out" ? -e.amount : 0;
  // goalId → Map(place → amount). Place "" is money saved before the log began.
  function savingsPlacement(goals, log) {
    const out = {};
    for (const g of goals) {
      const m = new Map(), add = (p, n) => m.set(p, r2((m.get(p) || 0) + n)), mine = log.filter(e => e.goalId === g.id);
      add("", r2((g.saved || 0) - sum(mine, savingEffect)));
      for (const e of mine) { if (e.kind === "in") add(e.place, e.amount); else add(e.place, -e.amount); if (e.kind === "move") add(e.to, e.amount); }
      out[g.id] = m;
    }
    return out;
  }
  function savedByPlace(state) {
    const all = new Map(), by = savingsPlacement(state.goals || [], state.savingsLog || []);
    for (const id in by) for (const [p, n] of by[id]) all.set(p.toLowerCase(), r2((all.get(p.toLowerCase()) || 0) + n));
    return all;
  }
  // Savings an account balance doesn't already hold, so nothing counts twice.
  const savingsOutside = state => { const own = new Set(state.cashAccounts.map(a => a.name.toLowerCase())); return r2([...savedByPlace(state)].reduce((s, [p, n]) => s + (own.has(p) ? 0 : n), 0)); };
  // What an entry from before accounts were linked would do to them.
  function savingDeltas(state, e) {
    const d = {}, put = (p, n) => { const a = p && state.cashAccounts.find(x => x.name.toLowerCase() === p.toLowerCase()); if (a) d[a.id] = r2((d[a.id] || 0) + n); };
    put(e.place, e.kind === "in" ? e.amount : -e.amount); if (e.kind === "move") put(e.to, e.amount);
    return d;
  }
  const waitingSaving = (state, e) => e.acct === undefined && Object.keys(savingDeltas(state, e)).length > 0;
  function unlinkedSavings(state) {
    const t = {};
    for (const e of state.savingsLog || []) if (waitingSaving(state, e)) { const d = savingDeltas(state, e); for (const k in d) t[k] = r2((t[k] || 0) + d[k]); }
    return t;
  }
  // The account paydays and bills use unless another is picked. Never one that
  // holds nothing but goal savings.
  const defaultAccount = state => { const held = savedByPlace(state), l = state.cashAccounts.filter(x => !(x.balance > 0 && (held.get(x.name.toLowerCase()) || 0) >= x.balance)), a = l.find(x => x.id === state.settings.lastAccount) || l.find(x => x.kind === "bank") || l[0]; return a ? a.id : ""; };

  // --- Timesheets (timesheets.js) ---
  const rateOn = (s, date) => (s.rates || []).filter(r => r.from <= date).pop() || null;
  // What one pay period's hours come to. php is null without a rate, or while a
  // dollar amount has no exchange rate yet.
  function sheetFor(state, p, fxRate) {
    const mine = (state.timesheets || []).filter(e => e.sourceId === p.source.id && e.hours > 0 && e.date >= p.covFrom && e.date <= p.covTo), groups = new Map();
    let missing = false;
    for (const e of mine) {
      const r = rateOn(p.source, e.date);
      if (!r) { missing = true; continue; }
      const g = groups.get(r) || { by: r.by, amount: r.amount, currency: r.currency, hours: 0, dayHours: r.dayHours || 8 };
      g.hours = r2(g.hours + e.hours); groups.set(r, g);
    }
    const lines = [...groups.values()].map(g => { const qty = g.by === "day" ? r2(g.hours / g.dayHours) : g.hours; return { ...g, qty, total: r2(qty * g.amount) }; });
    const last = rateOn(p.source, p.covTo), fixed = !!last && last.by === "fixed", of = c => r2(sum(lines.filter(l => l.by !== "fixed" && l.currency === c), l => l.total));
    const usd = fixed ? 0 : of("USD"), peso = of("PHP");
    return { hours: r2(sum(mine, e => e.hours)), worked: mine.length, lines: fixed ? [] : lines, fixed, usd, php: !last || missing ? null : fixed ? p.amount : usd && !fxRate ? null : r2(peso + usd * (fxRate || 0)) };
  }

  // What picking dates for one period changes: { logs: {key: patch}, cutoffs }.
  // Its neighbours move so that no day is missed or paid twice.
  function coveragePlan(state, s, p, from, to, repeat) {
    const near = periodsFor({ ...state, incomeSources: [s] }, addDays(p.payDate, -400), addDays(p.payDate, 800), { includeRemoved: true }).sort((a, b) => a.nominal.localeCompare(b.nominal)), i = near.findIndex(x => x.key === p.key), before = near[i - 1], after = near[i + 1], logs = {};
    if (!from || !to || to < from) return { error: "The To date has to be on or after the From date." };
    if (diffDays(to, from) > 92) return { error: "Pick three months or less." };
    if (before && before.covFrom >= from) return { error: "That takes every day of the period before, " + shortDate(before.covFrom) + " to " + shortDate(before.covTo) + "." };
    if (before && before.covTo !== addDays(from, -1)) logs[before.key] = { covTo: addDays(from, -1) };
    logs[p.key] = { covFrom: from, covTo: to };
    let cutoffs = s.cutoffs || null;
    if (repeat) {
      const prior = previousPayday(s, p.nominal);
      cutoffs = { from: p.nominal, [cutSlot(s, prior)]: cutRule(s, prior, addDays(from, -1)) };
      cutoffs[cutSlot(s, p.nominal)] = cutRule(s, p.nominal, to);
      for (const x of near.slice(i + 1)) if (x.log.covFrom || x.log.covTo) logs[x.key] = { covFrom: null, covTo: null };
      const next = after && coverage({ ...s, cutoffs }, after.nominal);
      if (next && next[0] !== addDays(to, 1)) logs[after.key] = { covFrom: addDays(to, 1), covTo: null };
      if (next && next[1] <= to) return { error: "Those dates run past the next payday's cut-off." };
    } else if (after) {
      if (after.covTo <= to) return { error: "That takes every day of the next period, " + shortDate(after.covFrom) + " to " + shortDate(after.covTo) + "." };
      if (after.covFrom !== addDays(to, 1)) logs[after.key] = { covFrom: addDays(to, 1) };
    }
    return { logs, cutoffs };
  }

  root.Money = {
    coveragePlan,
    rateOn, sheetFor,
    savingEffect, savingsPlacement, savedByPlace, savingsOutside, savingDeltas, waitingSaving, unlinkedSavings, defaultAccount,
    iso, parse, addDays, diffDays, shiftMonth, ymd, r2, sum, peso, shortDate, when,
    periodsFor, logDate, billsFor, openBills, openPays, budgetFor, savingsFor, savingYear, goalReach, savingOutlook, extraPays, savingAmount, savingPlanId, billId, debtRemaining, debtMonths, debtStep, debtDue, debtPayoff,
    PH_TAX, graduatedTax, incomeTax, taxTotal, taxYear, REMINDER_DEFAULTS, reminders, digestText, icsFor
  };
})(typeof window !== "undefined" ? window : globalThis);
