// ============================================================================
// store.js — Single source of truth. Context + reducer + localStorage + Supabase.
// This means any browser/device will see the same data automatically.
// ============================================================================

const LS_KEY = "ledger:state:v2";
const APP_VERSION = "1.0.0";

const EMPTY_STATE = {
  version: APP_VERSION,
  session: { role: "owner", name: "" },
  settings: {
    currency: "PHP", locale: "en-PH", fxRate: 58.42, fxRateUpdated: null,
    accent: "oklch(58% 0.18 145)", mode: "light", variant: "a"
  },
  categories: [
    { id: "cat-housing", name: "Housing", color: "oklch(60% 0.14 240)", kind: "expense" },
    { id: "cat-utility", name: "Utilities", color: "oklch(70% 0.12 200)", kind: "expense" },
    { id: "cat-groceries", name: "Groceries", color: "oklch(64% 0.16 95)", kind: "expense" },
    { id: "cat-transport", name: "Transport", color: "oklch(66% 0.14 160)", kind: "expense" },
    { id: "cat-food", name: "Food", color: "oklch(68% 0.18 50)", kind: "expense" },
    { id: "cat-subscription", name: "Subscription", color: "oklch(68% 0.16 305)", kind: "expense" },
    { id: "cat-allowance", name: "Allowance", color: "oklch(72% 0.14 60)", kind: "expense" },
    { id: "cat-debt", name: "Debt Payment", color: "oklch(56% 0.22 27)", kind: "expense" },
    { id: "cat-personal", name: "Personal", color: "oklch(64% 0.10 320)", kind: "expense" },
    { id: "cat-other-exp", name: "Other", color: "oklch(60% 0.04 280)", kind: "expense" },
    { id: "cat-salary", name: "Salary", color: "oklch(58% 0.18 145)", kind: "income" },
    { id: "cat-freelance", name: "Freelance", color: "oklch(64% 0.16 175)", kind: "income" },
    { id: "cat-side", name: "Side hustle", color: "oklch(66% 0.14 120)", kind: "income" },
    { id: "cat-other-inc", name: "Other income", color: "oklch(60% 0.10 100)", kind: "income" }
  ],
  cashAccounts: [], transactions: [], debts: [], creditAccounts: [],
  budgets: [], goals: [], recurring: [], expectedIncome: [],
  plannedExpenses: [],
  incomeSources: [], payLog: {}, receipts: [], savingsLog: [], savingPlans: [], transfers: [], reconciliations: [], timesheets: [], invoices: [],
  business: { name: "", address: "", tin: "", email: "", phone: "", payTo: "", prefix: "INV-", nextNumber: 1 },
  tax: { regime: "flat8", mixed: false, years: {} },
  notifications: [], lastBackup: null, lastUpdated: 0
};

function reducer(state, action) {
  switch (action.type) {
    case "LOGIN": return { ...state, session: { role: action.role, name: action.name || "" } };
    case "LOGOUT": return { ...state, session: { role: null, name: "" } };
    case "SET_SETTING": return { ...state, settings: { ...state.settings, [action.key]: action.value } };
    case "ADD_CATEGORY": return { ...state, categories: [...state.categories, { id: uid("cat"), ...action.payload }] };
    case "UPDATE_CATEGORY": return { ...state, categories: state.categories.map(c => c.id === action.id ? { ...c, ...action.patch } : c) };
    case "DELETE_CATEGORY": return { ...state, categories: state.categories.filter(c => c.id !== action.id) };
    case "ADD_CASH_ACCOUNT": return { ...state, cashAccounts: [...state.cashAccounts, { id: uid("acct"), balance: 0, ...action.payload }] };
    case "UPDATE_CASH_ACCOUNT": return { ...state, cashAccounts: state.cashAccounts.map(a => a.id === action.id ? { ...a, ...action.patch } : a), savingsLog: renamePlace(state, action) };
    case "DELETE_CASH_ACCOUNT": return { ...state, cashAccounts: state.cashAccounts.filter(a => a.id !== action.id) };
    case "ADD_TRANSACTION": {
      const tx = { id: uid("tx"), createdAt: Date.now(), logger: state.session.role || "system", ...action.payload };
      const updatedAccounts = applyTxToAccounts(state.cashAccounts, tx, "apply");
      let updatedDebts = state.debts;
      if (tx.debtId) updatedDebts = recordDebtTxOnDebts(state.debts, tx, "apply");
      let updatedCreds = state.creditAccounts;
      if (tx.creditId) updatedCreds = recordCreditTxOnCredits(state.creditAccounts, tx, "apply");
      if (tx.chargedCreditId) updatedCreds = chargeCreditAccount(updatedCreds, tx, "apply");
      return { ...state, transactions: [...state.transactions, tx], cashAccounts: updatedAccounts, debts: updatedDebts, creditAccounts: updatedCreds };
    }
    case "UPDATE_TRANSACTION": {
      const prev = state.transactions.find(t => t.id === action.id);
      if (!prev) return state;
      const next = { ...prev, ...action.patch };
      const kept = (state.savingsLog || []).find(e => e.txId === prev.id);
      if (kept && (kept.amount !== next.amount || kept.date !== next.date)) state = reducer(state, { type: "SAVE_SAVING", entry: { ...kept, amount: next.amount, date: next.date, acct: Object.fromEntries(Object.keys(kept.acct || {}).map(k => [k, next.amount])) } });
      let accs = applyTxToAccounts(state.cashAccounts, prev, "reverse");
      accs = applyTxToAccounts(accs, next, "apply");
      let debts = prev.debtId ? recordDebtTxOnDebts(state.debts, prev, "reverse") : state.debts;
      if (next.debtId) debts = recordDebtTxOnDebts(debts, next, "apply");
      let credits = prev.creditId ? recordCreditTxOnCredits(state.creditAccounts, prev, "reverse") : state.creditAccounts;
      if (prev.chargedCreditId) credits = chargeCreditAccount(credits, prev, "reverse");
      if (next.creditId) credits = recordCreditTxOnCredits(credits, next, "apply");
      if (next.chargedCreditId) credits = chargeCreditAccount(credits, next, "apply");
      return settleBill({ ...relinkTx(state, next), transactions: state.transactions.map(t => t.id === action.id ? next : t), cashAccounts: accs, debts, creditAccounts: credits }, next.plannedExpenseId);
    }
    case "DELETE_TRANSACTION": {
      const prev = state.transactions.find(t => t.id === action.id);
      if (!prev) return state;
      const kept = (state.savingsLog || []).find(e => e.txId === prev.id);
      if (kept) state = reducer(state, { type: "DELETE_SAVING", id: kept.id });
      const accs = applyTxToAccounts(state.cashAccounts, prev, "reverse");
      const debts = prev.debtId ? recordDebtTxOnDebts(state.debts, prev, "reverse") : state.debts;
      let credits = prev.creditId ? recordCreditTxOnCredits(state.creditAccounts, prev, "reverse") : state.creditAccounts;
      if (prev.chargedCreditId) credits = chargeCreditAccount(credits, prev, "reverse");
      return settleBill({ ...unlinkTx(state, prev), transactions: state.transactions.filter(t => t.id !== action.id), cashAccounts: accs, debts, creditAccounts: credits }, prev.plannedExpenseId, true);
    }
    case "ADD_DEBT": return { ...state, debts: [...state.debts, { id: uid("debt"), paidMonths: 0, status: "active", ...action.payload }] };
    case "UPDATE_DEBT": return { ...state, debts: state.debts.map(d => d.id === action.id ? { ...d, ...action.patch } : d) };
    case "DELETE_DEBT": return { ...state, debts: state.debts.filter(d => d.id !== action.id), transactions: state.transactions.map(t => t.debtId === action.id ? { ...t, debtId: null } : t) };
    case "ADD_CREDIT": return { ...state, creditAccounts: [...state.creditAccounts, { id: uid("cred"), balance: 0, ...action.payload }] };
    case "UPDATE_CREDIT": return { ...state, creditAccounts: state.creditAccounts.map(c => c.id === action.id ? { ...c, ...action.patch } : c) };
    case "DELETE_CREDIT": return { ...state, creditAccounts: state.creditAccounts.filter(c => c.id !== action.id), transactions: state.transactions.map(t => t.creditId === action.id ? { ...t, creditId: null } : t) };
    case "ADD_BUDGET": return { ...state, budgets: [...state.budgets, { id: uid("bud"), ...action.payload }] };
    case "UPDATE_BUDGET": return { ...state, budgets: state.budgets.map(b => b.id === action.id ? { ...b, ...action.patch } : b) };
    case "DELETE_BUDGET": return { ...state, budgets: state.budgets.filter(b => b.id !== action.id) };
    case "ADD_GOAL": return { ...state, goals: [...state.goals, { id: uid("goal"), saved: 0, ...action.payload }] };
    case "UPDATE_GOAL": return { ...state, goals: state.goals.map(g => g.id === action.id ? { ...g, ...action.patch } : g) };
    // Savings log (goals.js). Each entry carries its effect on the goal's total.
    case "SAVE_SAVING": case "DELETE_SAVING": {
      const log = state.savingsLog || [], old = log.find(e => e.id === (action.entry ? action.entry.id : action.id)), next = action.entry;
      const shift = (goals, e, sign) => !e || e.kind === "move" ? goals : goals.map(g => g.id === e.goalId ? { ...g, saved: round2((g.saved || 0) + sign * (e.kind === "in" ? e.amount : -e.amount)) } : g);
      return { ...state, goals: shift(shift(state.goals, old, -1), next, 1), cashAccounts: shiftAccounts(shiftAccounts(state.cashAccounts, old, -1), next, 1), savingsLog: !next ? log.filter(e => e !== old) : old ? log.map(e => e === old ? next : e) : [...log, next] };
    }
    // Transfers between accounts (transfers.js). An edit undoes the old one first.
    case "SAVE_TRANSFER": case "DELETE_TRANSFER": {
      const next = action.transfer, list = state.transfers || [], old = list.find(t => t.id === (next ? next.id : action.id)), feeId = t => "tx_fee_" + t.id;
      const effect = t => t && { acct: { [t.from]: -t.amount, [t.to]: t.amount } };
      let s = state;
      if (old) s = reducer(s, { type: "DELETE_TRANSACTION", id: feeId(old) });
      s = { ...s, cashAccounts: shiftAccounts(shiftAccounts(s.cashAccounts, effect(old), -1), effect(next), 1), transfers: !next ? list.filter(t => t !== old) : old ? list.map(t => t === old ? next : t) : [...list, next] };
      return next && next.fee > 0 ? reducer(s, { type: "ADD_TRANSACTION", payload: { id: feeId(next), transferId: next.id, date: next.date, particular: "Transfer fee", amount: next.fee, kind: "expense", categoryId: "cat-other-exp", accountId: next.from, note: next.fromName + " to " + next.toName } }) : s;
    }
    // Opening cash, bills kept in a goal and correction files (cash-records.js).
    case "SET_OPENING": return { ...state, opening: action.opening };
    case "SET_ASIDE": {
      const tx = state.transactions.find(t => t.id === action.txId), entry = tx && setAsideEntry(state, tx, action.goal);
      return entry ? reducer(state, { type: "SAVE_SAVING", entry }) : state;
    }
    case "RECONCILE": return applyReconcile(state, action.data);
    case "APPLY_FIX": return applyFix(state, action.fix);
    // Entries logged before accounts were linked: add them to balances, or not.
    case "LINK_SAVINGS": {
      let accounts = state.cashAccounts;
      const savingsLog = (state.savingsLog || []).map(e => { if (!Money.waitingSaving(state, e)) return e; const at = state.cashAccounts.find(a => a.name.toLowerCase() === (e.place || "").toLowerCase());
        const n = { ...e, ...(action.add ? { acct: Money.savingDeltas(state, e) } : { acct: {}, already: e.kind === "move", accountId: at ? at.id : null }) }; accounts = shiftAccounts(accounts, n, 1); return n; });
      return { ...state, savingsLog, cashAccounts: accounts };
    }
    case "DELETE_GOAL": return { ...state, goals: state.goals.filter(g => g.id !== action.id), savingsLog: (state.savingsLog || []).filter(e => e.goalId !== action.id), savingPlans: (state.savingPlans || []).filter(p => p.goalId !== action.id) };
    // Savings from a paycheck (pay-savings.js): amounts per goal, from this month on or for it alone.
    case "PLAN_SAVINGS": {
      let list = state.savingPlans || [];
      for (const goalId of Object.keys(action.amounts)) {
        const id = Money.savingPlanId(action.sourceId, action.half, goalId), old = list.find(p => p.id === id) || { id, sourceId: action.sourceId, half: action.half, goalId, rates: {}, only: {} }, n = action.amounts[goalId], m = action.month;
        const keep = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(f));
        const next = action.every ? { ...old, rates: { ...keep(old.rates, x => x[0] < m), [m]: n }, only: keep(old.only, x => x[0] !== m) } : { ...old, only: { ...old.only, [m]: n } };
        list = [...list.filter(p => p.id !== id), ...([...Object.values(next.rates), ...Object.values(next.only)].some(v => v > 0) ? [next] : [])];
      }
      return { ...state, savingPlans: list };
    }
    // Entries already in the savings log that came from a paycheck: { entryId: planKey or null }.
    case "MATCH_SAVINGS": return { ...state, savingsLog: (state.savingsLog || []).map(e => e.id in action.links ? { ...e, planKey: action.links[e.id] || null, matched: !!action.links[e.id] } : e) };
    // A bill added by mistake. A monthly one stops from that month on, and the months before it stay.
    case "REMOVE_BILL": {
      const b = action.bill, m = b.dueDate.slice(0, 7), rule = b.type === "rec" && state.recurring.find(r => r.id === b.refId);
      if (!rule) return { ...state, plannedExpenses: state.plannedExpenses.filter(e => e.id !== b.id) };
      const first = m <= (rule.startMonth || (state.trackFrom || "").slice(0, 7)), left = state.plannedExpenses.filter(e => !(e.recurringId === rule.id && e.status !== "completed" && !e.part && (e.dueDate || "").slice(0, 7) >= m));
      return { ...state, plannedExpenses: left, recurring: first ? state.recurring.filter(r => r !== rule) : state.recurring.map(r => r === rule ? { ...r, endMonth: Money.shiftMonth(m, -1) } : r) };
    }
    case "ADD_RECURRING": return { ...state, recurring: [...state.recurring, { id: uid("rec"), lastGenerated: null, ...action.payload }] };
    case "UPDATE_RECURRING": return { ...state, recurring: state.recurring.map(r => r.id === action.id ? { ...r, ...action.patch } : r) };
    case "DELETE_RECURRING": return { ...state, recurring: state.recurring.filter(r => r.id !== action.id) };
    case "TOUCH_RECURRING": return { ...state, recurring: state.recurring.map(r => r.id === action.id ? { ...r, lastGenerated: action.date } : r) };
    case "ADD_EXPECTED": return { ...state, expectedIncome: [...state.expectedIncome, { id: uid("exp"), confidence: "medium", ...action.payload }] };
    case "UPDATE_EXPECTED": return { ...state, expectedIncome: state.expectedIncome.map(e => e.id === action.id ? { ...e, ...action.patch } : e) };
    case "DELETE_EXPECTED": return { ...state, expectedIncome: state.expectedIncome.filter(e => e.id !== action.id) };
    // ---- PLANNED EXPENSES ----
    case "ADD_PLANNED_EXPENSE": return action.payload.id && state.plannedExpenses.some(e => e.id === action.payload.id) ? state : { ...state, plannedExpenses: [...state.plannedExpenses, { id: uid("pexp"), status: "pending", createdAt: Date.now(), ...action.payload }] };
    case "UPDATE_PLANNED_EXPENSE": return { ...state, plannedExpenses: state.plannedExpenses.map(e => e.id === action.id ? { ...e, ...action.patch, custom: e.custom || (action.patch.amount != null && action.patch.amount !== e.amount) } : e) };
    case "DELETE_PLANNED_EXPENSE": return { ...state, plannedExpenses: state.plannedExpenses.filter(e => e.id !== action.id) };
    // Complete a planned expense: mark as done + create actual transaction
    // ---- BILLS BOARD (a bill row comes from Money.billsFor) ----
    case "SET_BILL": {
      const next = { ...state, plannedExpenses: upsertBill(state, action.bill, action.patch) }, pe = next.plannedExpenses.find(e => e.id === action.bill.id);
      return pe.part != null && pe.status !== "skipped" ? settleBill(next, pe.id) : next;
    }
    case "PAY_BILL": {
      const b = action.bill;
      if (b.paid) return state;
      // action.rest: this is only part of it, and the rest is still owed. One id for
      // a full payment, so two devices can't pay it twice; each part has its own.
      const had = state.transactions.some(t => t.plannedExpenseId === b.id), was = state.plannedExpenses.find(e => e.id === b.id) || {}, split = action.rest || had;
      const tx = { id: split ? uid("tx_pay_" + b.id) : "tx_pay_" + b.id, createdAt: Date.now(), logger: "system", date: action.date, particular: b.name,
        amount: action.amount, kind: "expense", categoryId: b.categoryId || null, accountId: action.accountId || null,
        debtId: b.debtId || null, creditId: b.creditId || null, plannedExpenseId: b.id, note: "", ...(split ? { part: true } : {}) };
      const kept = setAsideEntry(state, tx, action.goal === undefined ? setAsideFor(state, b) : action.goal);
      if (kept) state = reducer(state, { type: "SAVE_SAVING", entry: kept });
      // "That was all of it" on a later payment closes the bill below its amount.
      const all = had && !action.rest && action.amount < (b.left != null ? b.left : b.amount) - 0.005;
      return settleBill({ ...state,
        plannedExpenses: upsertBill(state, b, split ? { part: !all, amount: b.amount, custom: true, partWas: was.part != null ? !!was.partWas : !!was.custom } : {}),
        transactions: [...state.transactions.filter(t => t.id !== tx.id), tx],
        cashAccounts: applyTxToAccounts(state.cashAccounts, tx, "apply"),
        debts: tx.debtId ? recordDebtTxOnDebts(state.debts, tx, "apply") : state.debts,
        creditAccounts: tx.creditId ? recordCreditTxOnCredits(state.creditAccounts, tx, "apply") : state.creditAccounts }, b.id);
    }
    case "UNPAY_BILL": {
      const l = state.transactions.filter(t => t.plannedExpenseId === action.id);
      if (l.length) return l.reduce((s, t) => reducer(s, { type: "DELETE_TRANSACTION", id: t.id }), state);
      return { ...state, plannedExpenses: state.plannedExpenses.map(e => e.id === action.id ? { ...e, status: "pending", completedAt: null, actualAmount: null } : e) };
    }
    // ---- PAYDAYS (a pay row comes from Money.periodsFor) ----
    // Linked invoices follow: sent or not, and due on the pay date.
    case "LOG_PAY": {
      const x = action.patch, next = { ...state, payLog: { ...state.payLog, [action.key]: { ...(state.payLog || {})[action.key], ...x } } };
      if (!next.invoices.some(i => i.payKey === action.key)) return next;
      const at = "payDate" in x ? (payByKey(next, action.key) || {}).payDate : null;
      return { ...next, invoices: next.invoices.map(i => i.payKey !== action.key || i.status === "paid" ? i : { ...i, ...(x.sent === true ? { status: "sent" } : x.sent === false ? { status: "draft" } : {}), ...(at && i.docType === "invoice" ? { dueDate: at } : {}) }) };
    }
    case "RECEIVE_PAY": {
      const p = action.pay;
      if (p.received) return state;
      const tx = { id: "tx_inc_" + p.key, createdAt: Date.now(), logger: "system", date: action.date, particular: p.source.name,
        amount: action.amount, withheld: action.withheld || 0, kind: "income", categoryId: p.source.categoryId || "cat-freelance",
        accountId: action.accountId || null, sourceId: p.source.id, payKey: p.key, note: "" };
      return { ...state,
        payLog: { ...state.payLog, [p.key]: { ...(state.payLog || {})[p.key], sent: true, received: true, actual: action.amount, receivedDate: action.date, txId: tx.id } },
        invoices: state.invoices.map(i => i.payKey === p.key && i.docType !== "timesheet" ? { ...i, status: "paid", paidDate: action.date } : i),
        transactions: [...state.transactions.filter(t => t.id !== tx.id), tx],
        cashAccounts: applyTxToAccounts(state.cashAccounts, tx, "apply") };
    }
    case "UNRECEIVE_PAY": return reducer(state, { type: "DELETE_TRANSACTION", id: "tx_inc_" + action.key });
    // ---- SOURCES / INVOICES / TAX ----
    case "SAVE_ITEM": {
      const list = state[action.list] || [], has = list.some(x => x.id === action.item.id);
      return { ...state, [action.list]: has ? list.map(x => x.id === action.item.id ? { ...x, ...action.item } : x) : [...list, action.item] };
    }
    // Work dates of pay periods (Money.coveragePlan).
    case "SET_COVERAGE": {
      const payLog = { ...state.payLog };
      for (const k in action.logs) payLog[k] = { ...payLog[k], ...action.logs[k] };
      return { ...state, payLog, incomeSources: state.incomeSources.map(s => s.id === action.sourceId ? { ...s, cutoffs: action.cutoffs } : s) };
    }
    // One entry per client and day; a day with no hours and no note is dropped.
    case "LOG_HOURS": {
      const m = new Map((state.timesheets || []).map(e => [e.id, e]));
      for (const e of action.entries) e.hours > 0 || e.note ? m.set(e.id, e) : m.delete(e.id);
      return { ...state, timesheets: [...m.values()] };
    }
    case "DELETE_ITEM": return { ...state, [action.list]: (state[action.list] || []).filter(x => x.id !== action.id) };
    case "PATCH_SECTION": return { ...state, [action.section]: { ...state[action.section], ...action.patch } };
    case "SET_TAX_YEAR": {
      const years = (state.tax || {}).years || {}, y = years[action.year] || {};
      const next = action.q ? { ...y, q: { ...y.q, [action.q]: { ...(y.q || {})[action.q], ...action.patch } } } : { ...y, ...action.patch };
      return { ...state, tax: { ...state.tax, years: { ...years, [action.year]: next } } };
    }
    // Load a private plan file. "replace" swaps recurring bills, debts and
    // still-pending planned items; logged transactions and accounts stay.
    case "IMPORT_PLAN": {
      const p = action.plan;
      if (action.mode === "fresh") {
        // Only what the file holds. Preferences, invoice details and categories stay.
        const { years, ...tax } = state.tax || {}, have = new Set(state.categories.map(c => c.id));
        const out = { ...EMPTY_STATE, session: state.session, settings: state.settings, lastBackup: state.lastBackup, startedAt: nextStart(state), tax: { ...EMPTY_STATE.tax, ...tax },
          categories: [...state.categories, ...EMPTY_STATE.categories.filter(c => !have.has(c.id))] };
        for (const k of ["business", "reminders"]) if (state[k]) out[k] = state[k];
        for (const k of ["incomeSources", "recurring", "debts", "plannedExpenses", "goals", "transactions", "payLog"]) if (p[k]) out[k] = p[k];
        return out;
      }
      const fresh = (list, add) => [...list, ...add.filter(x => !list.some(y => y.id === x.id))];
      const swap = action.mode === "replace";
      return { ...state,
        incomeSources: fresh(state.incomeSources, p.incomeSources || []),
        recurring: swap ? [...state.recurring.filter(r => r.kind === "income"), ...p.recurring] : fresh(state.recurring, p.recurring || []),
        debts: swap ? [...p.debts] : fresh(state.debts, p.debts || []),
        plannedExpenses: fresh(swap ? state.plannedExpenses.filter(e => e.status === "completed" || !(e.recurringId || e.debtId)) : state.plannedExpenses, p.plannedExpenses || []),
        goals: fresh(state.goals, p.goals || []),
        transactions: fresh(state.transactions, p.transactions || []),
        payLog: { ...(p.payLog || {}), ...state.payLog } };
    }
    // Realize expected income: mark as received + create actual transaction
    case "REALIZE_INCOME": {
      const ei = state.expectedIncome.find(e => e.id === action.id);
      if (!ei) return state;
      const tx = { id: uid("tx"), createdAt: Date.now(), logger: "system",
        date: action.date || dateISO(new Date()), particular: ei.source,
        amount: action.amount || ei.amount, kind: "income",
        categoryId: state.categories.find(c => c.id === "cat-salary")?.id || null,
        accountId: action.accountId || null,
        note: "Realized from expected income.", expectedIncomeId: ei.id };
      const accs = applyTxToAccounts(state.cashAccounts, tx, "apply");
      return { ...state,
        expectedIncome: state.expectedIncome.map(e => e.id === action.id ? { ...e, status: "received", receivedAt: Date.now(), actualAmount: tx.amount } : e),
        transactions: [...state.transactions, tx], cashAccounts: accs };
    }
    case "IMPORT_STATE": {
      const p = action.payload || {};
      // Restoring a backup belongs to the current start, so sync won't undo it.
      const startedAt = action.exact ? p.startedAt : Math.max(p.startedAt || 0, state.startedAt || 0) || undefined;
      return { ...EMPTY_STATE, ...p, startedAt, session: { role: "owner", name: (p.session && p.session.name) || "" } };
    }
    case "RESET_ALL": return { ...EMPTY_STATE, session: state.session, startedAt: nextStart(state), ...(action.from ? { trackFrom: action.from, opening: { date: action.from, amount: 0 } } : {}) };
    case "SET_START": return { ...state, trackFrom: action.date, opening: { date: action.date, amount: action.amount } };
    case "BACKUP_NOW": return { ...state, lastBackup: Date.now() };
    default: return state;
  }
}

// Create or patch the planned-expense record behind a bill row.
function upsertBill(state, b, patch) {
  if (state.plannedExpenses.some(e => e.id === b.id)) return state.plannedExpenses.map(e => e.id === b.id ? { ...e, ...patch } : e);
  return [...state.plannedExpenses, {
    id: b.id, status: "pending", createdAt: Date.now(), particular: b.name, amount: b.amount, dueDate: b.dueDate,
    categoryId: b.categoryId || null, accountId: b.accountId || null, note: "",
    ...(b.type === "rec" ? { recurringId: b.refId } : b.type === "debt" ? { debtId: b.refId } : b.type === "cred" ? { creditId: b.refId } : {}),
    ...patch }];
}
// A bill's status, from the payments linked to it. Without `part`, any payment
// settles it, whatever the amount. With it, the bill stays open until they add
// up. The first part fixes the amount, since a loan or card changes once paid.
function settleBill(state, id, removed) {
  if (!id) return state;
  const l = state.transactions.filter(t => t.plannedExpenseId === id), got = round2(l.reduce((s, t) => s + t.amount, 0));
  return { ...state, plannedExpenses: state.plannedExpenses.map(e => {
    if (e.id !== id) return e;
    if (!l.length) return { ...e, status: "pending", completedAt: null, actualAmount: null, ...(e.part != null ? { part: null, partWas: null, custom: !!e.partWas } : {}) };
    if (removed && !e.part) e = { ...e, part: true, partWas: e.part != null ? e.partWas : !!e.custom, custom: true };
    return e.part && got < e.amount - 0.005 ? { ...e, status: "pending", completedAt: null, actualAmount: null } : { ...e, status: "completed", completedAt: e.completedAt || Date.now(), actualAmount: got };
  }) };
}
// Removing a payment's transaction puts its bill or payday back to pending.
function unlinkTx(state, tx) {
  let out = state;
  if (tx.transferId) out = { ...out, transfers: (out.transfers || []).map(t => t.id === tx.transferId ? { ...t, fee: 0 } : t) };
  if (tx.expectedIncomeId) out = { ...out, expectedIncome: out.expectedIncome.map(e => e.id === tx.expectedIncomeId ? { ...e, status: "pending", receivedAt: null, actualAmount: null } : e) };
  if (tx.payKey && (out.payLog || {})[tx.payKey]) {
    const { received, actual, receivedDate, txId, ...rest } = out.payLog[tx.payKey];
    out = { ...out, payLog: { ...out.payLog, [tx.payKey]: rest }, invoices: out.invoices.map(i => i.payKey === tx.payKey && i.status === "paid" ? { ...i, status: "sent", paidDate: null } : i) };
  }
  return out;
}
function relinkTx(state, tx) {
  let out = state;
  if (tx.transferId) out = { ...out, transfers: (out.transfers || []).map(t => t.id === tx.transferId ? { ...t, fee: tx.amount } : t) };
  if (tx.payKey && (out.payLog || {})[tx.payKey]) out = { ...out, payLog: { ...out.payLog, [tx.payKey]: { ...out.payLog[tx.payKey], actual: tx.amount, receivedDate: tx.date } } };
  return out;
}
// Marks a deliberate fresh start. In sync the newest start wins outright, so a
// laptop that was switched off can't merge the old records back in.
function nextStart(state) { return Math.max(Date.now(), (state.startedAt || 0) + 1); }
function uid(prefix) { return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7); }
function round2(n) { return Math.round(n * 100) / 100; }
// Increase credit balance when charging a purchase to a credit account
function chargeCreditAccount(credits, tx, direction) {
  if (!tx.chargedCreditId) return credits;
  const sign = direction === "apply" ? 1 : -1;
  return credits.map(c => {
    if (c.id !== tx.chargedCreditId) return c;
    return { ...c, balance: round2((c.balance || 0) + tx.amount * sign) };
  });
}
function shiftAccounts(accounts, entry, sign) {
  const d = entry && entry.acct;
  return d ? accounts.map(a => d[a.id] ? { ...a, balance: round2((a.balance || 0) + sign * d[a.id]) } : a) : accounts;
}
// Savings name the account they sit in, so a renamed account keeps its savings.
function renamePlace(state, { id, patch }) {
  const log = state.savingsLog || [], a = state.cashAccounts.find(x => x.id === id);
  if (!a || !patch.name || patch.name === a.name) return log;
  const fix = p => p && p.toLowerCase() === a.name.toLowerCase() ? patch.name : p;
  return log.map(e => ({ ...e, place: fix(e.place), to: fix(e.to) }));
}
function applyTxToAccounts(accounts, tx, direction) {
  if (!tx.accountId) return accounts;
  const sign = direction === "apply" ? 1 : -1;
  const delta = (tx.kind === "income" ? +tx.amount : -tx.amount) * sign;
  return accounts.map(a => a.id === tx.accountId ? { ...a, balance: round2((a.balance || 0) + delta) } : a);
}
function recordDebtTxOnDebts(debts, tx, direction) {
  const delta = direction === "apply" ? 1 : -1;
  return debts.map(d => {
    if (d.id !== tx.debtId) return d;
    // A debt paid at 3x its installment moves three months per payment.
    const months = Money.debtMonths(d, tx);
    const paidMonths = Math.max(0, Math.round(((d.paidMonths || 0) + delta * months) * 1e6) / 1e6);
    const status = paidMonths >= (d.totalMonths || Infinity) - 0.005 ? "done" : "active";
    return { ...d, paidMonths, status };
  });
}
function recordCreditTxOnCredits(credits, tx, direction) {
  const sign = direction === "apply" ? 1 : -1;
  return credits.map(c => {
    if (c.id !== tx.creditId) return c;
    return { ...c, balance: Math.max(0, round2((c.balance || 0) - tx.amount * sign)) };
  });
}

function computeStats(state, options) {
  const now = (options && options.now) || new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const savingsOutside = Money.savingsOutside(state);
  const cashOnHand = round2(state.cashAccounts.reduce((s, a) => s + (a.balance || 0), 0) + savingsOutside);
  const txs = state.transactions || [];
  const thisMonthTxs = txs.filter(t => sameMonth(t.date, year, month));
  const lastMonthTxs = txs.filter(t => sameMonth(t.date, lastMonthYear(year, month), lastMonth(month)));
  const monthIncome = sumKind(thisMonthTxs, "income");
  const monthExpense = sumKind(thisMonthTxs, "expense");
  const lastMonthIncome = sumKind(lastMonthTxs, "income");
  const lastMonthExpense = sumKind(lastMonthTxs, "expense");
  const incomeTrend = lastMonthIncome ? (monthIncome - lastMonthIncome) / lastMonthIncome : null;
  const expenseTrend = lastMonthExpense ? (monthExpense - lastMonthExpense) / lastMonthExpense : null;
  const net = monthIncome - monthExpense;
  const savingsRate = monthIncome ? net / monthIncome : null;
  const activeDebts = state.debts.filter(d => d.status === "active");
  const monthlyDebtObligation = activeDebts.reduce((s, d) => s + Money.debtDue(d), 0);
  const remainingPrincipal = activeDebts.reduce((s, d) => s + (d.monthlyPayment || 0) * Math.max(0, (d.totalMonths || 0) - (d.paidMonths || 0)), 0);
  const totalPrincipal = state.debts.reduce((s, d) => s + (d.monthlyPayment || 0) * (d.totalMonths || 0), 0);
  const paidPrincipal = state.debts.reduce((s, d) => s + (d.monthlyPayment || 0) * (d.paidMonths || 0), 0);
  const debtPaidPct = totalPrincipal ? paidPrincipal / totalPrincipal : 0;
  const totalCreditLimit = state.creditAccounts.reduce((s, c) => s + (c.limit || 0), 0);
  const totalCreditUsed = state.creditAccounts.reduce((s, c) => s + (c.balance || 0), 0);
  const creditUtilization = totalCreditLimit ? totalCreditUsed / totalCreditLimit : 0;
  const byCategory = {};
  for (const t of thisMonthTxs) {
    if (t.kind !== "expense") continue;
    const id = t.categoryId || "uncategorized";
    byCategory[id] = (byCategory[id] || 0) + t.amount;
  }
  const byCategorySorted = Object.entries(byCategory).map(([id, amt]) => ({
    categoryId: id, amount: amt, category: state.categories.find(c => c.id === id)
  })).sort((a, b) => b.amount - a.amount);
  const budgetStats = state.budgets.map(b => {
    const spent = byCategory[b.categoryId] || 0;
    const cat = state.categories.find(c => c.id === b.categoryId);
    return { ...b, spent, cap: b.monthlyCap, pct: b.monthlyCap ? spent / b.monthlyCap : 0, remaining: b.monthlyCap - spent, category: cat };
  });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const dailyBurn = dayOfMonth ? monthExpense / dayOfMonth : 0;
  const runway = cashRunway(state, dateISO(now), cashOnHand), survivalDays = runway && runway.days;
  const upcoming = buildUpcoming(state, now);
  // Pay and bills still to come this month count too, so the score isn't thrown
  // off before the first payday is logged.
  // Before the start date, the first month tracked stands in for this one.
  const todayKey = dateISO(now), monthKey = Money.logDate(state, todayKey).slice(0, 7), ahead = monthKey > todayKey.slice(0, 7), monthEnd = Money.addDays(Money.shiftMonth(monthKey, 1) + "-01", -1);
  const plannedIncome = Money.periodsFor(state, monthKey + "-01", monthEnd).reduce((s, p) => s + (p.received ? (ahead ? p.actual || 0 : 0) : p.amount), 0);
  const plannedBills = Money.sum(Money.openBills(state, todayKey, monthEnd), b => b.amount);
  const health = computeHealth({ monthIncome, monthExpense, incomeBase: monthIncome + plannedIncome, monthlyNeed: Math.max(dailyBurn * 30, monthExpense + plannedBills), monthlyDebtObligation, cashOnHand, dailyBurn, creditUtilization, savingsRate });
  return {
    now, year, month, cashOnHand, savingsOutside, monthIncome, monthExpense, net, savingsRate,
    lastMonthIncome, lastMonthExpense, incomeTrend, expenseTrend,
    activeDebts, monthlyDebtObligation, remainingPrincipal, totalPrincipal, paidPrincipal, debtPaidPct,
    totalCreditLimit, totalCreditUsed, creditUtilization,
    byCategory: byCategorySorted, budgetStats, dailyBurn, survivalDays, runway, daysInMonth, dayOfMonth,
    upcoming, health, billsLeft: plannedBills,
    transactionsThisMonth: thisMonthTxs, transactionsLastMonth: lastMonthTxs,
    isEmpty: state.transactions.length === 0 && state.debts.length === 0 && state.creditAccounts.length === 0 && state.cashAccounts.length === 0 && state.incomeSources.length === 0
  };
}
function sumKind(txs, kind) { return txs.filter(t => t.kind === kind).reduce((s, t) => s + t.amount, 0); }
function sameMonth(dateStr, y, m) { if (!dateStr) return false; const p = dateStr.split("-"); return Number(p[0]) === y && Number(p[1]) - 1 === m; }
function lastMonth(m) { return m === 0 ? 11 : m - 1; }
function lastMonthYear(y, m) { return m === 0 ? y - 1 : y; }
function dateISO(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
// How long cash lasts if no more pay came in: every unpaid bill on its due date
// (this month's late ones today), plus the usual spending that isn't a bill.
const RUNWAY_MAX = 365;
function cashRunway(state, today, cash) {
  const cashSpend = (state.transactions || []).filter(t => t.kind === "expense" && !t.chargedCreditId && t.date <= today);
  const from = Money.addDays(today, -29), first = cashSpend.reduce((d, t) => t.date < d ? t.date : d, today);
  const span = Math.min(30, Math.max(14, Math.round((Date.parse(today) - Date.parse(first)) / 864e5) + 1));
  const daily = sumKind(cashSpend.filter(t => t.date >= from && !(t.plannedExpenseId || t.debtId || t.creditId || t.recurringId)), "expense") / span;
  const end = Money.addDays(today, RUNWAY_MAX), due = {};
  for (const b of Money.openBills(state, today, end)) (due[b.on] = due[b.on] || []).push(b);
  if (!daily && !Object.keys(due).length) return null;
  let left = cash;
  for (let i = 0, d = today; i < RUNWAY_MAX; i++, d = Money.addDays(d, 1)) {
    const bills = due[d] || [];
    left = left - (i ? daily : 0) - bills.reduce((s, b) => s + b.amount, 0);
    if (left < -0.005 || cash <= 0) return { days: i, date: d, bills, daily, more: false };
  }
  return { days: RUNWAY_MAX, date: null, bills: [], daily, more: true };
}
// Same bill list as the Payments screen, so paid, skipped and moved bills agree.
function buildUpcoming(state, now) {
  const today = dateISO(now);
  return Money.openBills(state, today, Money.addDays(today, 59)).map(b => ({ id: b.id, date: b.dueDate, on: b.on, late: b.late, label: b.name, amount: b.amount, kind: b.type === "debt" ? "debt" : b.type === "cred" ? "credit" : "expense", categoryId: b.categoryId, refId: b.refId, daysOut: Math.round((Date.parse(b.dueDate) - Date.parse(today)) / 864e5) }));
}
function computeHealth({ monthIncome, monthExpense, incomeBase, monthlyNeed, monthlyDebtObligation, cashOnHand, dailyBurn, creditUtilization, savingsRate }) {
  if (!monthIncome && !monthExpense && !cashOnHand) return null;
  const dti = incomeBase ? monthlyDebtObligation / incomeBase : monthlyDebtObligation ? null : 0;
  const reserveMonths = monthlyNeed ? Math.max(0, cashOnHand / monthlyNeed) : cashOnHand > 0 ? 3 : 0;
  const dtiScore = dti == null ? 0 : Math.max(0, 100 - dti / 0.36 * 100);
  const savingsScore = savingsRate != null ? Math.min(100, Math.max(0, savingsRate * 250)) : 50;
  const reserveScore = Math.min(100, reserveMonths / 3 * 100);
  const utilScore = Math.max(0, 100 - creditUtilization * 333);
  const composite = Math.round(dtiScore * 0.35 + savingsScore * 0.25 + reserveScore * 0.25 + utilScore * 0.15);
  let rating = "At risk";
  if (composite >= 75) rating = "Strong";
  else if (composite >= 55) rating = "Stable";
  else if (composite >= 40) rating = "Stretched";
  return { composite, rating, dti, reserveMonths, savingsRate, creditUtilization, dtiScore, savingsScore, reserveScore, utilScore };
}

const StoreContext = React.createContext(null);

function loadInitial() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw);
    return { ...EMPTY_STATE, ...parsed, session: { role: "owner", name: (parsed.session && parsed.session.name) || "" } };
  } catch (e) {
    console.warn("Ledger: failed to load saved state", e);
    return EMPTY_STATE;
  }
}

function StoreProvider({ children }) {
  const [state, dispatch] = React.useReducer(reducer, undefined, loadInitial);

  // Save to localStorage on every state change. Cloud sync works out what
  // changed by comparing with the last synced copy, so no timestamp is needed.
  React.useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    }
    catch (e) { console.warn("Ledger: localStorage save failed", e); }
  }, [state]);



  const actions = React.useMemo(() => ({
    login: (role, name) => dispatch({ type: "LOGIN", role, name }),
    logout: () => dispatch({ type: "LOGOUT" }),
    setSetting: (key, value) => dispatch({ type: "SET_SETTING", key, value }),
    addCategory: p => dispatch({ type: "ADD_CATEGORY", payload: p }),
    updateCategory: (id, patch) => dispatch({ type: "UPDATE_CATEGORY", id, patch }),
    deleteCategory: id => dispatch({ type: "DELETE_CATEGORY", id }),
    addCashAccount: p => dispatch({ type: "ADD_CASH_ACCOUNT", payload: p }),
    updateCashAccount: (id, patch) => dispatch({ type: "UPDATE_CASH_ACCOUNT", id, patch }),
    deleteCashAccount: id => dispatch({ type: "DELETE_CASH_ACCOUNT", id }),
    addTransaction: p => dispatch({ type: "ADD_TRANSACTION", payload: p }),
    updateTransaction: (id, patch) => dispatch({ type: "UPDATE_TRANSACTION", id, patch }),
    deleteTransaction: id => dispatch({ type: "DELETE_TRANSACTION", id }),
    addDebt: p => dispatch({ type: "ADD_DEBT", payload: p }),
    updateDebt: (id, patch) => dispatch({ type: "UPDATE_DEBT", id, patch }),
    deleteDebt: id => dispatch({ type: "DELETE_DEBT", id }),
    addCredit: p => dispatch({ type: "ADD_CREDIT", payload: p }),
    updateCredit: (id, patch) => dispatch({ type: "UPDATE_CREDIT", id, patch }),
    deleteCredit: id => dispatch({ type: "DELETE_CREDIT", id }),
    addBudget: p => dispatch({ type: "ADD_BUDGET", payload: p }),
    updateBudget: (id, patch) => dispatch({ type: "UPDATE_BUDGET", id, patch }),
    deleteBudget: id => dispatch({ type: "DELETE_BUDGET", id }),
    addGoal: p => dispatch({ type: "ADD_GOAL", payload: p }),
    updateGoal: (id, patch) => dispatch({ type: "UPDATE_GOAL", id, patch }),
    saveSaving: entry => dispatch({ type: "SAVE_SAVING", entry }),
    saveTransfer: transfer => dispatch({ type: "SAVE_TRANSFER", transfer }),
    deleteTransfer: id => dispatch({ type: "DELETE_TRANSFER", id }),
    setOpening: opening => dispatch({ type: "SET_OPENING", opening }),
    setAside: (txId, goal) => dispatch({ type: "SET_ASIDE", txId, goal }),
    reconcile: data => dispatch({ type: "RECONCILE", data }),
    applyFix: fix => dispatch({ type: "APPLY_FIX", fix }),
    linkSavings: add => dispatch({ type: "LINK_SAVINGS", add }),
    deleteSaving: id => dispatch({ type: "DELETE_SAVING", id }),
    deleteGoal: id => dispatch({ type: "DELETE_GOAL", id }),
    addRecurring: p => dispatch({ type: "ADD_RECURRING", payload: p }),
    updateRecurring: (id, patch) => dispatch({ type: "UPDATE_RECURRING", id, patch }),
    deleteRecurring: id => dispatch({ type: "DELETE_RECURRING", id }),
    touchRecurring: (id, date) => dispatch({ type: "TOUCH_RECURRING", id, date }),
    addExpected: p => dispatch({ type: "ADD_EXPECTED", payload: p }),
    updateExpected: (id, patch) => dispatch({ type: "UPDATE_EXPECTED", id, patch }),
    deleteExpected: id => dispatch({ type: "DELETE_EXPECTED", id }),
    // planned expenses
    addPlannedExpense: p => dispatch({ type: "ADD_PLANNED_EXPENSE", payload: p }),
    updatePlannedExpense: (id, patch) => dispatch({ type: "UPDATE_PLANNED_EXPENSE", id, patch }),
    removeBill: bill => dispatch({ type: "REMOVE_BILL", bill }),
    matchSavings: links => dispatch({ type: "MATCH_SAVINGS", links }),
    planSavings: (sourceId, half, month, amounts, every) => dispatch({ type: "PLAN_SAVINGS", sourceId, half, month, amounts, every }),
    deletePlannedExpense: id => dispatch({ type: "DELETE_PLANNED_EXPENSE", id }),
    realizeIncome: (id, date, amount, accountId) => dispatch({ type: "REALIZE_INCOME", id, date, amount, accountId }),
    setBill: (bill, patch) => dispatch({ type: "SET_BILL", bill, patch }),
    payBill: (bill, o) => dispatch({ type: "PAY_BILL", bill, ...o }),
    unpayBill: id => dispatch({ type: "UNPAY_BILL", id }),
    logPay: (key, patch) => dispatch({ type: "LOG_PAY", key, patch }),
    receivePay: (pay, o) => dispatch({ type: "RECEIVE_PAY", pay, ...o }),
    unreceivePay: key => dispatch({ type: "UNRECEIVE_PAY", key }),
    saveItem: (list, item) => dispatch({ type: "SAVE_ITEM", list, item }),
    setCoverage: (sourceId, plan) => dispatch({ type: "SET_COVERAGE", sourceId, logs: plan.logs, cutoffs: plan.cutoffs }),
    logHours: entries => dispatch({ type: "LOG_HOURS", entries }),
    deleteItem: (list, id) => dispatch({ type: "DELETE_ITEM", list, id }),
    patchSection: (section, patch) => dispatch({ type: "PATCH_SECTION", section, patch }),
    setTaxYear: (year, q, patch) => dispatch({ type: "SET_TAX_YEAR", year, q, patch }),
    importPlan: (plan, mode) => dispatch({ type: "IMPORT_PLAN", plan, mode }),
    importState: (payload, exact) => dispatch({ type: "IMPORT_STATE", payload, exact }),
    resetAll: from => dispatch({ type: "RESET_ALL", from }),
    setStart: (date, amount) => dispatch({ type: "SET_START", date, amount }),
    backupNow: () => dispatch({ type: "BACKUP_NOW" })
  }), []);

  const computed = React.useMemo(() => computeStats(state), [state]);

  // Auto-generate planned expenses from recurring rules (not actual transactions)
  React.useEffect(() => {
    const today = new Date();
    const thisMonthStr = dateISO(today).slice(0, 7);
    for (const r of state.recurring) {
      if (r.frequency !== "monthly") continue;
      if ((r.startMonth && thisMonthStr < r.startMonth) || (r.endMonth && thisMonthStr > r.endMonth)) continue;
      const lg = r.lastGenerated ? new Date(r.lastGenerated) : null;
      const alreadyThisMonth = lg && lg.getFullYear() === today.getFullYear() && lg.getMonth() === today.getMonth();
      if (alreadyThisMonth) continue;
      if (today.getDate() < (r.dueDay || 1)) continue;
      // Skip if ANY entry (pending OR completed) exists for this rule this month
      const alreadyExists = (state.plannedExpenses || []).some(pe =>
        pe.recurringId === r.id && pe.dueDate && pe.dueDate.slice(0, 7) === thisMonthStr
      );
      if (!alreadyExists) {
        const dueDate = dateISO(new Date(today.getFullYear(), today.getMonth(), r.dueDay));
        dispatch({ type: "ADD_PLANNED_EXPENSE", payload: {
          id: Money.billId("rec", r.id, thisMonthStr), // same id on every device, so sync never doubles it
          particular: r.particular, amount: r.amount, dueDate,
          categoryId: r.categoryId, accountId: r.accountId,
          note: 'Auto-generated from "' + r.particular + '" recurring rule.',
          recurringId: r.id, status: "pending"
        }});
      }
      dispatch({ type: "TOUCH_RECURRING", id: r.id, date: dateISO(today) });
    }
  }, [state.recurring.length]); // eslint-disable-line

  // Auto-generate monthly planned expenses for active debts
  React.useEffect(() => {
    const today = new Date();
    const thisMonthStr = dateISO(today).slice(0, 7);
    for (const debt of state.debts) {
      if (debt.status !== "active" || (debt.startMonth && thisMonthStr < debt.startMonth)) continue;
      // Check pending AND completed — if either exists, skip (user handled it)
      const alreadyExists = (state.plannedExpenses || []).some(pe =>
        pe.debtId === debt.id && pe.dueDate && pe.dueDate.slice(0, 7) === thisMonthStr
      );
      if (alreadyExists) continue;
      const dueDate = dateISO(new Date(today.getFullYear(), today.getMonth(), debt.dueDay || 1));
      dispatch({ type: "ADD_PLANNED_EXPENSE", payload: {
        id: Money.billId("debt", debt.id, thisMonthStr),
        particular: "Payment · " + debt.name,
        amount: Money.debtDue(debt),
        dueDate,
        categoryId: (state.categories.find(c => c.id === "cat-debt") || {}).id || null,
        debtId: debt.id,
        note: "Auto-generated debt payment for " + debt.name + ".",
        status: "pending"
      }});
    }
  }, [state.debts.length]); // eslint-disable-line

  // Auto-generate monthly planned expenses for credit minimum payments
  React.useEffect(() => {
    const today = new Date();
    const thisMonthStr = dateISO(today).slice(0, 7);
    for (const credit of state.creditAccounts) {
      if (!credit.balance || credit.balance <= 0) continue;
      // Check pending AND completed — if either exists, skip (user handled it)
      const alreadyExists = (state.plannedExpenses || []).some(pe =>
        pe.creditId === credit.id && pe.dueDate && pe.dueDate.slice(0, 7) === thisMonthStr
      );
      if (alreadyExists) continue;
      const dueDay = credit.dueDay || 1;
      const dueDate = dateISO(new Date(today.getFullYear(), today.getMonth(), dueDay));
      const minPay = credit.minPayment || Math.max(500, Math.round((credit.balance || 0) * 0.05));
      dispatch({ type: "ADD_PLANNED_EXPENSE", payload: {
        id: Money.billId("cred", credit.id, thisMonthStr),
        particular: "Min pay · " + credit.name,
        amount: minPay,
        dueDate,
        categoryId: (state.categories.find(c => c.id === "cat-debt") || {}).id || null,
        creditId: credit.id,
        note: "Auto-generated credit minimum payment for " + credit.name + ".",
        status: "pending"
      }});
    }
  }, [state.creditAccounts.length]); // eslint-disable-line

  return React.createElement(StoreContext.Provider, { value: { state, actions, computed } }, children);
}

function useStore() {
  const ctx = React.useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

function fmtMoney(n, opts) {
  opts = opts || {};
  if (n == null || isNaN(n)) return "\u2014";
  const dec = opts.dec != null ? opts.dec : 0;
  const sign = n < 0 ? "\u2212" : "";
  const v = Math.abs(n).toLocaleString("en-PH", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return sign + "\u20B1" + v;
}
function fmtMoneyShort(n) {
  if (n == null || isNaN(n)) return "\u2014";
  const sign = n < 0 ? "\u2212" : "";
  const v = Math.abs(n);
  if (v >= 1000000) return sign + "\u20B1" + (v / 1000000).toFixed(2) + "M";
  if (v >= 1000) return sign + "\u20B1" + (v / 1000).toFixed(1) + "K";
  return sign + "\u20B1" + v.toFixed(0);
}
function fmtPct(n, dec) {
  dec = dec != null ? dec : 1;
  if (n == null || isNaN(n)) return "\u2014";
  return (n * 100).toFixed(dec) + "%";
}
function fmtDate(iso, opts) {
  opts = opts || {};
  if (!iso) return "\u2014";
  const p = iso.split("-");
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return d.toLocaleDateString("en-PH", { month: opts.month || "short", day: "numeric", year: opts.year ? "numeric" : undefined });
}
function todayISO() { return dateISO(new Date()); }

Object.assign(window, {
  StoreProvider, useStore,
  fmtMoney, fmtMoneyShort, fmtPct, fmtDate, todayISO,
  LS_KEY, APP_VERSION, EMPTY_STATE
});
