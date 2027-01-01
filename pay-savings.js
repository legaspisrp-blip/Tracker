// ============================================================================
// pay-savings.js — Savings set aside from a client's paycheck
//   state.savingPlans: [{ id, sourceId, half, goalId, rates, only }], one per
//   client, column (1 = the 1st, 2 = the 15th) and goal. `rates` holds the amount
//   from a month on, `only` the amount for one month. Ticking one logs a normal
//   savings entry with planKey "planId|month" (goals.js), so goal totals and
//   account balances follow and deleting the entry unticks it. Reconcile links
//   entries that were already logged (`matched`) without moving any money.
//   The math is Money.savingsFor.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const money = n => fmtMoney(n, { dec: n % 1 ? 2 : 0 });

  // "Reached around October 2027, in 10 months", and what it takes to make the goal's date.
  function GoalReach({ goal, state, year, quiet }) {
    const r = M.goalReach(state, goal, year); if (!r) return null;
    const end = r.end && fmtDate(r.end, { year: true }), wait = r.in >= 24 ? "about " + Math.round(r.in / 12) + " years" : r.in === 1 ? "1 month" : r.in + " months";
    const when = r.month ? (r.in ? "Reached around " + monthLabel(r.month) + ", in " + wait : "Reached this month") : r.slow ? "More than 50 years away with this plan" : r.added ? money(r.left) + " still to go after this plan" : quiet ? "" : "No savings planned yet";
    const note = !r.late ? (r.month && end ? money(r.atEnd) + " by " + end + ", on time" : "") : !r.short ? "Its date, " + end + ", has passed" : "Needs about " + money(r.short) + (r.added ? " more" : "") + " a month to make " + end + (r.added ? ". This plan gets " + money(r.atEnd) + " by then" : "");
    return h("span", { className: "lx-small lx-num", style: { display: "block", whiteSpace: "normal" } }, when && h("span", { style: { display: "block", fontWeight: 600, color: r.month && !r.late ? "var(--up)" : "var(--text)" } }, when), note && h("span", { className: "lx-muted", style: { display: "block" } }, note));
  }

  // Savings logged around this paycheck that could have come from it. Money kept
  // by paying a bill is left out, since the bill already counts.
  function savingMatches(state, env, half, month, from, to) {
    const mine = new Set(env.savings.flatMap(x => x.entries.map(e => e.id))), goals = new Map(state.goals.map(g => [g.id, g])), clients = new Map(state.incomeSources.map(s => [s.id, s.name]));
    const takenBy = e => { if (!e.planKey || mine.has(e.id) || !e.planKey.split("|")[0].endsWith("_" + e.goalId)) return null; const s = [...clients.keys()].find(id => e.planKey.startsWith("sp_" + id + "_")); return s ? clients.get(s) : null; };
    return (state.savingsLog || []).filter(e => e.kind === "in" && !e.txId && goals.has(e.goalId) && (mine.has(e.id) ? e.matched : !takenBy(e) && e.date >= M.addDays(from, -4) && e.date <= M.addDays(to, 17)))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.addedAt || 0) - (b.addedAt || 0)).map(e => ({ e, goal: goals.get(e.goalId), on: mine.has(e.id) }));
  }

  // One box per goal, for one client's paycheck. `match` opens on the entries already logged.
  function PaySavingsModal({ env, half, month, from, to, match, once, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), s = env.source, due = half === 1 ? "1st" : "15th";
    const was = id => M.savingAmount((state.savingPlans || []).find(p => p.id === M.savingPlanId(s.id, half, id)), month), savedFor = id => (env.savings.find(x => x.goal.id === id) || { saved: 0 }).saved;
    const [f, setF] = useState(() => Object.fromEntries(state.goals.map(g => [g.id, was(g.id) || ""]))), [every, setEvery] = useState(!once);
    const logged = savingMatches(state, env, half, month, from, to), [view, setView] = useState(match ? "match" : "plan"), [pick, setPick] = useState({});
    const year = useMemo(() => M.savingYear(state, todayISO()), [state]);
    // The amounts as typed, before they are saved.
    const typed = { type: "PLAN_SAVINGS", sourceId: s.id, half, month, every, amounts: Object.fromEntries(state.goals.filter(g => M.r2(+f[g.id] || 0) !== was(g.id)).map(g => [g.id, Math.max(0, M.r2(+f[g.id] || 0))])) }, draft = reducer(state, typed);
    const room = M.r2(env.expected - env.assigned), total = M.r2(M.sum(state.goals, g => Math.max(savedFor(g.id), +f[g.id] || 0))), free = M.r2(room - total);
    const isOn = x => pick[x.e.id] === undefined ? x.on : pick[x.e.id], on = logged.filter(isOn), sumOn = M.r2(M.sum(on, x => x.e.amount));
    const freeLine = (label, n) => h("div", { role: "status", className: "lx-row", style: { justifyContent: "space-between" } }, h("span", null, label), h("strong", { className: "lx-num", style: { fontSize: 18, color: n < 0 ? "var(--down)" : "var(--text)" } }, n < 0 ? money(-n) + " short" : money(n)));
    if (!state.goals.length) return h(Modal, { open: true, onClose, width: 440, title: "Savings from " + s.name, footer: h(Button, { variant: "primary", onClick: onClose }, "Close") }, "Add a goal on the Goals page first. Then you can set money aside for it here.");
    if (view === "match") {
      // What each goal keeps once the ticks are saved: the logged money, or the plan if that's more.
      const fixed = id => M.sum((env.savings.find(x => x.goal.id === id) || { entries: [] }).entries.filter(e => !e.matched), e => e.amount);
      const after = M.r2(room - M.sum(state.goals, g => Math.max(was(g.id), fixed(g.id) + M.sum(on.filter(x => x.goal.id === g.id), x => x.e.amount))));
      const back = () => { if (match) return onClose(); setPick({}); setView("plan"); };
      const save = () => {
        const links = {}; for (const x of logged) if (isOn(x) !== x.on) links[x.e.id] = isOn(x) ? M.savingPlanId(s.id, half, x.goal.id) + "|" + month : null;
        if (Object.keys(links).length) actions.matchSavings(links);
        toast(on.length ? money(sumOn) + " matched to " + s.name + "." : "No savings matched to " + s.name + ".", "success"); onClose();
      };
      const all = logged.length > 0 && on.length === logged.length;
      return h(Modal, { open: true, onClose, width: 480, title: "Reconcile savings from " + s.name, footer: h(F, null, h(Button, { variant: "ghost", onClick: back }, match ? "Cancel" : "Back"), h(Button, { variant: "primary", disabled: !logged.length, onClick: save }, "Finish reconciling")) },
        !logged.length ? "No savings are logged around this paycheck that aren't already matched to one. Log savings on Goals, or plan an amount here and tick it when you move the money." : h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } },
          h("div", null, "Tick the savings you already put aside from this paycheck."),
          h("div", { style: { border: "1px solid var(--border)", borderRadius: "var(--radius)", maxHeight: "46vh", overflowY: "auto" } }, logged.map(x => h("label", { key: x.e.id, className: "lx-line", style: { cursor: "pointer" } },
            h("input", { type: "checkbox", checked: isOn(x), onChange: ev => { const v = ev.target.checked; setPick(o => ({ ...o, [x.e.id]: v })); } }),
            h("span", { className: "lx-grow", style: { minWidth: 0 } }, x.goal.name, h("span", { className: "lx-small lx-muted", style: { display: "block" } }, [fmtDate(x.e.date), x.e.place && "in " + x.e.place, x.e.note].filter(Boolean).join(", "))), h("span", { className: "lx-num" }, money(x.e.amount))))),
          logged.length > 1 && h("div", null, h(Button, { size: "sm", onClick: () => setPick(Object.fromEntries(logged.map(x => [x.e.id, !all]))) }, all ? "Clear all" : "Tick all")),
          h("div", { className: "lx-row", style: { justifyContent: "space-between" } }, h("span", null, "Saved from this paycheck"), h("strong", { className: "lx-num" }, money(sumOn))),
          freeLine("Really free", after),
          h("div", { className: "lx-small lx-muted" }, "This only links them. Your goals and account balances don't change.")));
    }
    const save = () => {
      if (state.goals.some(g => +f[g.id] < 0)) return toast("Use amounts of zero or more.", "error");
      actions.planSavings(s.id, half, month, Object.fromEntries(state.goals.filter(g => M.r2(+f[g.id] || 0) !== was(g.id)).map(g => [g.id, M.r2(+f[g.id] || 0)])), every);
      toast("Savings from " + s.name + " saved.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, width: 480, title: "Savings from " + s.name, footer: h(F, null, h(Button, { onClick: () => setView("match"), style: { marginRight: "auto" } }, "Reconcile"), h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, "Save savings")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 14 }, onKeyDown: e => { if (e.key === "Enter" && e.target.type === "number") { e.preventDefault(); save(); } } },
        h("div", null, "After the bills due the " + due + ", ", h("strong", { className: "lx-num" }, money(Math.abs(room))), room < 0 ? " is missing from this paycheck." : (env.pays.length > 1 ? " is left from these " + env.pays.length + " paychecks" : " is left from this paycheck") + ". How much goes to each goal?", M.extraPays(env.pays).length > 0 && h("span", { className: "lx-small lx-muted", style: { display: "block", marginTop: 4 } }, "Includes an extra paycheck, " + M.extraPays(env.pays).map(p => fmtDate(p.payDate) + " (" + money(p.amount) + ")").join(" and ") + ".")),
        h("div", { style: { border: "1px solid var(--border)", borderRadius: "var(--radius)" } }, state.goals.map((g, i) => { const d = savedFor(g.id);
          return h("label", { key: g.id, className: "lx-line" }, h("span", { className: "lx-grow", style: { minWidth: 0 } }, g.name, h("span", { className: "lx-small lx-muted", style: { display: "block" } }, money(g.saved || 0) + " of " + money(g.target || 0) + " saved"), d > 0 && h("span", { className: "lx-small", style: { display: "block", color: "var(--up)" } }, money(d) + " from this paycheck"), h(GoalReach, { goal: g, state: draft, year, quiet: true })),
            h("span", { style: { width: 130 } }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f[g.id], placeholder: d ? String(d) : "0", "aria-label": "Amount for " + g.name, autoFocus: !i, onChange: v => setF(x => ({ ...x, [g.id]: v })) }))); })),
        freeLine("Really free", free),
        h("div", { className: "seg", style: { alignSelf: "flex-start" } }, [[true, "Every month"], [false, "Only " + monthLabel(month)]].map(x => h("button", { key: x[1], type: "button", "aria-pressed": every === x[0], onClick: () => setEvery(x[0]) }, x[1]))),
        h("div", { className: "lx-small lx-muted" }, every ? "Repeats each month from " + monthLabel(month) + " on. Earlier months stay as they are." : "Other months keep their own amounts."),
        logged.some(x => !x.on) && h("div", { className: "lx-note" }, "Already saved some of it? Use Reconcile to tick what you logged on Goals.")));
  }

  // The rows under a paycheck's bills.
  function PaySavings({ env, half, month, from, to }) {
    const { state, actions } = useStore(), toast = useToast(), [plan, setPlan] = useState(null), [entry, setEntry] = useState(null);
    const tick = x => {
      if (!x.done) return setEntry({ goalId: x.goal.id, amount: x.left, date: M.logDate(state, todayISO()), note: "From " + env.source.name, planKey: x.key, part: x.entries.length });
      // Entries matched by hand only lose the link; ones saved here are taken back.
      const made = x.entries.filter(e => !e.matched), kept = x.entries.filter(e => e.matched);
      if (kept.length) actions.matchSavings(Object.fromEntries(kept.map(e => [e.id, null])));
      made.forEach(e => actions.deleteSaving(e.id));
      toast(made.length ? x.goal.name + " is back to not saved. The money is back where it came from." : x.goal.name + " is no longer matched to this paycheck. It stays in your goal.");
    };
    return h(F, null,
      env.savings.map(x => h("div", { key: x.key, className: "lx-bill ps-row" + (x.done ? " done" : "") }, h(Tick, { on: x.done, onClick: () => tick(x), label: x.done ? "Undo saving for " + x.goal.name : "Save for " + x.goal.name + " now" }),
        h("button", { type: "button", className: "lx-linkbtn lx-grow lx-cut lx-name", onClick: () => setPlan("plan") }, x.goal.name, !x.done && x.saved > 0 && h("span", { className: "lx-small lx-muted lx-num", style: { display: "block" } }, money(x.saved) + " of " + money(x.amount) + " saved")), h(Chip, { tone: "accent" }, x.done ? "saved" : "savings"), h("span", { className: "lx-num" }, money(x.done ? x.saved : x.left)))),
      h("div", { className: "ps-add lx-row" }, h("button", { type: "button", className: "lx-linkbtn", onClick: () => setPlan("plan") }, env.savings.length ? "Change savings" : "+ Add savings"), h("span", { className: "lx-grow" }),
        h("button", { type: "button", className: "lx-linkbtn", "aria-label": "Reconcile savings from " + env.source.name, onClick: () => setPlan("match") }, "Reconcile")),
      plan && h(PaySavingsModal, { env, half, month, from, to, match: plan === "match", onClose: () => setPlan(null) }), entry && h(SavingEntryModal, { start: entry, onClose: () => setEntry(null) }));
  }
  // Goals: what the plan adds each month and what every goal grows to.
  function SavingsPlan({ state, year, goal }) {
    const [open, setOpen] = useState(null), [extra, setExtra] = useState(null), goals = state.goals.filter(g => !goal || g.id === goal), list = useMemo(() => M.savingOutlook(state, year), [state, year]);
    const first = list[0].month, last = list[list.length - 1], planned = list.some(m => goals.some(g => m.goals[g.id].add > 0));
    const extras = [...year.slots].flatMap(([k, pays]) => { const slot = k.split("|").pop(), month = slot.slice(0, 7), half = +slot.slice(8); return month < first || month > last.month ? [] : M.extraPays(pays).map(p => ({ p, month, half, with: pays.filter(x => x !== p), done: (state.savingPlans || []).some(x => x.sourceId === p.source.id && x.half === half && x.only && x.only[month] != null) })); }).sort((a, b) => a.p.payDate.localeCompare(b.p.payDate));
    // "The 3rd paycheck of April."
    const nth = p => { const n = [...year.slots.values()].flat().filter(x => x.source.id === p.source.id && x.payDate.slice(0, 7) === p.payDate.slice(0, 7) && x.payDate <= p.payDate).length; return n < 3 ? "" : "The " + n + (n === 3 ? "rd" : "th") + " paycheck of " + monthLabel(p.payDate.slice(0, 7)).split(" ")[0] + ". "; };
    const span = extra && M.budgetFor(state, extra.month, todayISO()).find(x => x.half === extra.half), env = span && span.envelopes.find(e => e.id === extra.p.source.id);
    if (!planned && !extras.length) return null;
    const cell = (add, total, hit) => h("td", null, h("strong", { style: hit ? { color: "var(--up)" } : null }, money(total)), h("span", { className: "lx-small lx-muted" }, add > 0 ? "+" + money(add) : "no savings"));
    const all = (m, k) => M.r2(M.sum(goals, g => m.goals[g.id][k]));
    return h("section", { className: "lx-card" },
      h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Savings plan"), h("div", { className: "lx-small lx-muted" }, planned ? "What you'll have each month if you keep the savings planned on Payments. Pick a month to see where it comes from." : "No savings planned yet. Add them on a paycheck in Payments.")),
        planned && h("div", { className: "sp-end" }, h("div", { className: "lx-small lx-muted" }, "By the end of " + monthLabel(last.month)), h("strong", { className: "lx-num" }, money(all(last, "total"))))),
      planned && h("div", { className: "sp-wrap" }, h("table", { className: "sp-t lx-num" },
        h("thead", null, h("tr", null, h("th", { scope: "col" }, "Month"), goals.map(g => h("th", { key: g.id, scope: "col" }, g.name)), goals.length > 1 && h("th", { scope: "col" }, "All goals"))),
        h("tbody", null, list.map(m => { const on = open === m.month, rows = m.rows.filter(x => goals.includes(x.goal)), more = extras.filter(x => x.month === m.month);
          return h(F, { key: m.month }, h("tr", null, h("th", { scope: "row" }, h("button", { type: "button", className: "lx-linkbtn", "aria-expanded": on, onClick: () => setOpen(on ? null : m.month) }, monthLabel(m.month)), more.length > 0 && h("span", { className: "lx-small lx-muted" }, "extra paycheck")),
              goals.map(g => h(F, { key: g.id }, cell(m.goals[g.id].add, m.goals[g.id].total, g.target > 0 && m.goals[g.id].total >= g.target))), goals.length > 1 && cell(all(m, "add"), all(m, "total"))),
            on && h("tr", { className: "sp-d" }, h("td", { colSpan: goals.length + (goals.length > 1 ? 2 : 1) }, rows.length ? rows.map((x, i) => h("div", { key: i, className: "lx-row lx-small" }, h("span", { className: "lx-grow" }, x.name + ", the " + (x.half === 1 ? "1st" : "15th")), h("span", { className: "lx-muted" }, x.goal.name), h("strong", null, money(x.amount)))) : h("div", { className: "lx-small lx-muted" }, "Nothing left to save this month.")))); })))),
      extras.length > 0 && h("div", { className: "sp-x" }, h("h3", { className: "sv-m", style: { padding: "0 0 4px" } }, "Extra paychecks"), h("div", { className: "lx-small lx-muted", style: { marginBottom: 6 } }, "Paid every week or two, some months bring one more paycheck than usual. Your repeating savings don't include it."),
        extras.map(x => h("div", { key: x.p.key, className: "lx-row lx-wrap sp-r" }, h("div", { className: "lx-grow", style: { minWidth: 160 } }, h("strong", null, x.p.source.name + ", " + fmtDate(x.p.payDate, { year: true })), h("div", { className: "lx-small lx-muted" }, nth(x.p) + "Pays the bills due " + fmtDate(x.month + (x.half === 1 ? "-01" : "-15")) + ", with " + x.with.map(p => fmtDate(p.payDate)).join(" and "))), h("strong", { className: "lx-num" }, money(x.p.amount)), h(Button, { size: "sm", "aria-label": (x.done ? "Change savings from " : "Save from ") + x.p.source.name + ", " + fmtDate(x.p.payDate), onClick: () => setExtra(x) }, x.done ? "Change" : "Save from it")))),
      env && h(PaySavingsModal, { env, half: extra.half, month: extra.month, from: span.from, to: span.to, once: true, onClose: () => setExtra(null) }));
  }
  Object.assign(window, { PaySavings, GoalReach, SavingsPlan });
})();
