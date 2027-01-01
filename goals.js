// ============================================================================
// goals.js — Savings goals, where the money sits, and the log of every entry
//   state.savingsLog: [{ id, goalId, kind: "in"|"out"|"move", date, amount, place, to, accountId, acct, note }]
//   Shown on this page only; entries never become transactions. `acct` holds what
//   an entry did to account balances: { accountId: change }. A goal's `saved` stays the total; whatever the log doesn't explain
//   is money from before the log, whose place is "" until it is given one.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const UNKNOWN = "Place not recorded", nameOf = p => p || UNKNOWN;
  const effect = M.savingEffect, placement = M.savingsPlacement, clean = s => (s || "").trim().replace(/\s+/g, " "), OTHER = "\u0000other", NEW = "";

  function EntryModal({ start, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), log = state.savingsLog || [], old = start.id ? start : null;
    const [f, setF] = useState({ kind: "in", date: todayISO(), amount: "", place: null, to: null, accountId: null, already: false, note: "", ...start });
    const set = k => v => setF(x => ({ ...x, [k]: v }));
    const goal = state.goals.find(g => g.id === f.goalId) || state.goals[0];
    const rest = log.filter(e => e.id !== f.id), saved = M.r2((goal.saved || 0) - (old && old.goalId === goal.id ? effect(old) : 0));
    const here = placement([{ ...goal, saved }], rest)[goal.id], held = [...here].filter(x => x[1] > 0);
    const accounts = state.cashAccounts, accOf = p => accounts.find(a => a.name.toLowerCase() === clean(p).toLowerCase()), byId = id => accounts.find(a => a.id === id);
    const others = [...new Set(log.flatMap(e => [e.place, e.to]).filter(p => p && !accOf(p)))];
    // Same place typed in another case is still the same place.
    const same = s => { const c = clean(s), a = accOf(c); return a ? a.name : others.find(k => k.toLowerCase() === c.toLowerCase()) || c; };
    // Until one is picked: where this goal's money last went, or the first account.
    const lastIn = log.filter(e => e.goalId === goal.id && e.kind !== "out").map(e => e.to || e.place).filter(Boolean).pop();
    const target = k => f[k] === null ? k === "place" && lastIn ? same(lastIn) : accounts.length ? accounts[0].name : OTHER : f[k];
    const [typed, setTyped] = useState("");
    const chosen = k => target(k) === OTHER ? same(typed) : same(target(k));
    const from = f.kind === "in" ? null : held.some(x => x[0] === f.place) ? f.place : held.length ? held[0][0] : null;
    const amount = M.r2(+f.amount), place = f.kind === "in" ? chosen("place") : from, to = f.kind === "move" ? chosen("to") : "";
    // Money added comes from a bank with money in it unless told otherwise.
    const rich = accounts.filter(a => a.balance > 0), source = f.kind === "move" ? NEW : f.accountId !== null ? (byId(f.accountId) ? f.accountId : NEW) : f.kind === "in" && !old ? (rich.find(a => a.kind === "bank") || rich[0] || { id: NEW }).id : NEW;
    const acct = {}, put = (a, n) => { if (a) acct[a.id] = M.r2((acct[a.id] || 0) + n); }, here1 = accOf(place), there = f.kind === "move" ? accOf(to) : byId(source);
    if (f.kind === "in") { put(here1, amount); put(there, -amount); }
    else if (f.kind === "out") { put(here1, -amount); put(there, amount); }
    else if (!f.already) { put(here1, -amount); put(there, amount); }
    for (const k in acct) if (!acct[k]) delete acct[k];
    // Entries from before accounts were linked keep waiting for that answer.
    const waiting = old && old.acct === undefined && M.waitingSaving(state, old);
    // Editing only the date, note or goal leaves balances exactly as they were.
    if (old && old.acct && old.kind === f.kind && old.amount === amount && old.place === place && (old.to || "") === to && (old.accountId || "") === source && !!old.already === !!f.already) { for (const k in acct) delete acct[k]; Object.assign(acct, old.acct); }
    const base = a => M.r2((a.balance || 0) - ((old && old.acct && old.acct[a.id]) || 0)), after = Object.keys(acct).map(byId).filter(Boolean).map(a => [a, base(a), M.r2(base(a) + acct[a.id])]);
    const save = () => {
      if (!(amount > 0) || !f.date) return toast("Add an amount and a date.", "error");
      if (f.kind === "in" && !place && !(old && !old.place)) return toast("Say where the money is, for example GCash or a bank.", "error");
      if (f.kind !== "in" && place === null) return toast("There's nothing saved in this goal yet.", "error");
      if (f.kind !== "in" && amount > here.get(place)) return toast("Only " + fmtMoney(here.get(place), { dec: 2 }) + " of this goal is in " + (place || "money with no place recorded") + ".", "error");
      if (f.kind === "move" && (!to || to === place)) return toast("Say which place it moved to.", "error");
      const short = !waiting && after.find(x => x[2] < 0 && x[2] < x[1]);
      if (short) return toast(short[0].name + " only has " + fmtMoney(short[1], { dec: 2 }) + ". Update its balance on Cash Checker, or pick another account.", "error");
      actions.saveSaving({ id: f.id || (f.planKey ? "sav_" + f.planKey.replace("|", "_") + (f.part ? "_" + f.part : "") : "") || "sav_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), goalId: goal.id, kind: f.kind, date: f.date, amount, place, to, accountId: source || null, already: f.kind === "move" && !!f.already, ...(waiting ? {} : { acct }), note: clean(f.note), addedAt: f.addedAt || Date.now(), ...(old && old.txId && f.kind === "in" ? { txId: old.txId } : {}), ...(f.planKey && f.kind === "in" ? { planKey: f.planKey, ...(f.matched ? { matched: true } : {}) } : {}) });
      if (f.kind === "in" && !old) walletCheer();
      toast(old ? "Entry saved." : f.kind === "in" ? "Added " + fmtMoney(amount) + " to " + goal.name + "." : f.kind === "out" ? "Took " + fmtMoney(amount) + " out of " + goal.name + "." : "Moved " + fmtMoney(amount) + " to " + to + ".", "success"); onClose();
    };
    const options = [...accounts.map(a => ({ value: a.name, label: a.name + ", " + fmtMoney(a.balance) })), ...others.map(o => ({ value: o, label: o })), { value: OTHER, label: "Somewhere else" }];
    const picker = (label, k) => h(F, null, h(Field, { label }, h(Select, { value: target(k) === OTHER ? OTHER : same(target(k)), onChange: set(k), options })), target(k) === OTHER && h(Field, { label: "Name of the place" }, h(Input, { value: typed, onChange: setTyped, placeholder: "Cash at home" })));
    const funds = (label, none) => h(Field, { label }, h(Select, { value: source, onChange: set("accountId"), options: [{ value: NEW, label: none }, ...accounts.map(a => ({ value: a.id, label: a.name + ", " + fmtMoney(a.balance) }))] }));
    return h(Modal, { open: true, onClose, width: 520, title: old ? "Edit entry" : f.planKey ? "Save for " + goal.name : "Log savings", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, old ? "Save entry" : f.kind === "in" ? "Add money" : f.kind === "out" ? "Take out" : "Move money")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
        !(f.planKey && !old) && h("div", { className: "seg", style: { alignSelf: "flex-start" } }, [["in", "Add"], ["out", "Take out"], ["move", "Move"]].map(x => h("button", { key: x[0], type: "button", "aria-pressed": f.kind === x[0], onClick: () => set("kind")(x[0]) }, x[1]))),
        h("div", { className: "lx-form" },
          !(f.planKey && !old) && h(Field, { label: "Goal" }, h(Select, { value: goal.id, onChange: set("goalId"), options: state.goals.map(g => ({ value: g.id, label: g.name })) })),
          h(Field, { label: "Date" }, h(Input, { type: "date", value: f.date, onChange: set("date") })),
          h(Field, { label: "Amount (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount"), autoFocus: true })),
          f.kind === "in" && funds("Money comes from", "New money, not from an account"),
          f.kind === "in" ? picker("Save it in", "place") : h(Field, { label: f.kind === "out" ? "Taken from" : "Moved from" }, h(Select, { value: from === null ? "" : from, onChange: set("place"), options: held.length ? held.map(x => ({ value: x[0], label: nameOf(x[0]) + ", " + fmtMoney(x[1]) })) : [{ value: "", label: "Nothing saved yet" }] })),
          f.kind === "out" && funds("Goes to", "Spent, not to an account"),
          f.kind === "move" && picker("Moved to", "to"),
          f.kind === "move" && there && (!place || f.already) && h("label", { className: "wide lx-row lx-small" }, h("input", { type: "checkbox", checked: f.already, onChange: e => set("already")(e.target.checked) }), "This money is already in the " + there.name + " balance"),
          h("div", { className: "wide" }, h(Field, { label: "Note" }, h(Input, { value: f.note, onChange: set("note"), placeholder: "Optional" })))),
        amount > 0 && !waiting && accounts.length > 0 && h("div", { className: "lx-small lx-num", "aria-live": "polite" }, after.length ? after.map(([a, x, y]) => h("div", { key: a.id }, a.name + ": " + fmtMoney(x, { dec: 2 }) + " becomes ", h("strong", { style: y < 0 ? { color: "var(--down)" } : null }, fmtMoney(y, { dec: 2 })))) : "Account balances stay the same.")));
  }

  function GoalsScreen() {
    const { state, actions } = useStore(), toast = useToast(), log = state.savingsLog || [];
    const [form, setForm] = useState(null), [entry, setEntry] = useState(null), [del, setDel] = useState(null), [goal, setGoal] = useState(""), [place, setPlace] = useState(null);
    const year = useMemo(() => M.savingYear(state, todayISO()), [state]);
    const goalForm = h(GoalForm, { open: !!form, goal: form === "new" ? null : form, onClose: () => setForm(null) });
    if (!state.goals.length) return h("div", { className: "lx" }, h("section", { className: "lx-card" }, h(Empty, { icon: ICONS.goals, title: "No savings goals yet", body: "Add what you're saving for, then log each amount and where you keep it.", padding: 80, action: h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setForm("new") }, "Add your first goal") })), goalForm);
    const placed = placement(state.goals, log), G = id => state.goals.find(g => g.id === id);
    const totals = new Map();
    for (const g of state.goals) for (const [p, n] of placed[g.id]) if (n && (!goal || goal === g.id)) { const t = totals.get(p) || { n: 0, by: [] }; t.n = M.r2(t.n + n); t.by.push([g.name, n]); totals.set(p, t); }
    const places = [...totals].sort((a, b) => (a[0] === "") - (b[0] === "") || b[1].n - a[1].n), most = Math.max(1, ...places.map(x => x[1].n)), sum = M.sum(places, x => x[1].n);
    const shown = log.filter(e => G(e.goalId) && (!goal || e.goalId === goal) && (place === null || e.place === place || (e.kind === "move" && e.to === place))).sort((a, b) => b.date.localeCompare(a.date) || (b.addedAt || 0) - (a.addedAt || 0));
    const months = [...new Set(shown.map(e => e.date.slice(0, 7)))];
    const what = e => e.kind === "in" ? [e.place ? "Added to " : "Added, ", e.place || "place not recorded"] : e.kind === "out" ? ["Taken from ", nameOf(e.place)] : [e.place ? "Moved from " + e.place + " to " : "Placed in ", e.to];
    const accountNames = new Set(state.cashAccounts.map(a => a.name.toLowerCase()));
    const firstUnplaced = state.goals.find(g => (!goal || g.id === goal) && placed[g.id].get("") > 0);
    return h("div", { className: "lx" },
      h("div", { className: "lx-row lx-wrap" }, h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setEntry({ goalId: goal || state.goals[0].id }) }, "Log savings"), h(Button, { onClick: () => setForm("new") }, "Add goal")),
      h(SavingsCheck),
      h("div", { className: "sv-goals" }, state.goals.map(g => { const p = g.target ? (g.saved || 0) / g.target : 0;
        return h("section", { key: g.id, className: "lx-card lx-pad sv-goal" },
          h("div", { className: "lx-row", style: { alignItems: "flex-start" } }, h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("h2", { className: "lx-h" }, g.name), (g.deadline || g.note) && h("div", { className: "lx-small lx-muted" }, [g.deadline && "By " + fmtDate(g.deadline, { year: true }), g.note].filter(Boolean).join(". "))), h("strong", { className: "lx-num" }, fmtPct(p, 0))),
          h("div", null, h("span", { className: "sv-n" }, h(Roll, { value: g.saved || 0 })), h("span", { className: "lx-muted lx-small" }, " of " + fmtMoney(g.target) + (p >= 1 ? ", reached" : ", " + fmtMoney(g.target - (g.saved || 0)) + " to go"))),
          h("div", { className: "lx-meter", style: { height: 8 } }, h("i", { style: { width: Math.min(1, Math.max(0, p)) * 100 + "%", background: "var(--up)" } })),
          h(GoalReach, { goal: g, state, year }),
          h("div", { className: "lx-row", style: { marginTop: "auto" } }, h(Button, { size: "sm", onClick: () => setEntry({ goalId: g.id }) }, "Add"), h(Button, { size: "sm", disabled: !(g.saved > 0), onClick: () => setEntry({ goalId: g.id, kind: "out" }) }, "Take out"), h("span", { className: "lx-grow" }), h(IconBtn, { icon: ICONS.edit, title: "Edit " + g.name, onClick: () => setForm(g) }), h(IconBtn, { icon: ICONS.trash, title: "Delete " + g.name, onClick: () => setDel({ goal: g }) }))); })),
      h("div", { className: "lx-row lx-wrap", role: "group", "aria-label": "Show goal" }, [{ id: "", name: "All goals" }, ...state.goals].map(g => h("button", { key: g.id, type: "button", className: "lx-chip", "aria-pressed": goal === g.id, onClick: () => { setGoal(g.id); setPlace(null); } }, g.name))),
      h(SavingsPlan, { state, year, goal }),
      h("div", { className: "sv-two" },
        h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Where it is"), h("div", { className: "lx-small lx-muted" }, places.length ? "Pick a place to see its entries." : "Nothing saved yet."))),
          h("div", { className: "sv-places" }, places.map(([p, t]) => h("button", { key: p, type: "button", "aria-pressed": place === p, onClick: () => setPlace(place === p ? null : p) },
            h("span", { className: "lx-row" }, h("strong", { className: "lx-grow lx-cut" }, nameOf(p), p && !accountNames.has(p.toLowerCase()) && h("span", { className: "lx-small lx-muted", style: { fontWeight: 400 } }, " (not an account)")), h("b", { className: "lx-num" }, fmtMoney(t.n)), h("span", { className: "lx-small lx-muted" }, sum > 0 ? fmtPct(t.n / sum, 0) : "")),
            h("span", { className: "lx-meter", style: { height: 8 } }, h("i", { style: { width: Math.max(0, t.n) / most * 100 + "%", background: p ? "var(--in)" : "var(--border-hi)" } })),
            !goal && h("span", { className: "lx-small lx-muted" }, t.by.map(x => x[0] + " " + fmtMoney(x[1])).join(", ")))),
            firstUnplaced && h("div", { className: "lx-row lx-wrap lx-small", style: { padding: "4px 8px 6px" } }, h("span", { className: "lx-muted" }, "Some savings have no place yet."), h(Button, { size: "sm", onClick: () => setEntry({ goalId: firstUnplaced.id, kind: "move", place: "", amount: placed[firstUnplaced.id].get(""), note: "Saved before the log" }) }, "Say where it is")))),
        h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Savings log"), h("div", { className: "lx-small lx-muted" }, place !== null ? "Entries for " + nameOf(place) : "Every amount added, taken out or moved")), place !== null && h(Button, { size: "sm", onClick: () => setPlace(null) }, "Show all places")),
          !shown.length ? h(Empty, { title: "No entries yet", body: "Log an amount and it shows here with its date and place.", padding: 34 })
            : months.map(m => h("div", { key: m }, h("h3", { className: "sv-m" }, monthLabel(m)), shown.filter(e => e.date.slice(0, 7) === m).map(e => { const w = what(e);
              return h("div", { key: e.id, className: "lx-line sv-e" }, h("span", { className: "lx-small lx-muted sv-d" }, fmtDate(e.date)),
                h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("div", null, w[0], h("strong", null, w[1])), h("div", { className: "lx-small lx-muted" }, [G(e.goalId).name, e.txId ? "From the " + (e.note || "bill") + " payment" : e.note].filter(Boolean).join(". "))),
                h("strong", { className: "lx-num", style: { color: e.kind === "in" ? "var(--up)" : e.kind === "out" ? "var(--down)" : "var(--muted)" } }, (e.kind === "in" ? "+" : e.kind === "out" ? "−" : "") + fmtMoney(e.amount, { dec: e.amount % 1 ? 2 : 0 })),
                h(IconBtn, { icon: ICONS.edit, title: "Edit entry", onClick: () => setEntry(e) }), h(IconBtn, { icon: ICONS.trash, title: "Delete entry", onClick: () => setDel({ entry: e }) })); }))))),
      entry && h(EntryModal, { start: entry, onClose: () => setEntry(null) }), goalForm,
      h(ConfirmDialog, { open: !!del, onClose: () => setDel(null), danger: true, title: del && del.goal ? "Delete this goal?" : "Delete this entry?", confirmLabel: del && del.goal ? "Delete goal" : "Delete entry",
        body: !del ? "" : del.goal ? del.goal.name + " and its savings log are removed. Account balances stay as they are." : effect(del.entry) ? "This also undoes its change to your account balances. The goal's total goes " + (effect(del.entry) > 0 ? "down" : "up") + " by " + fmtMoney(del.entry.amount) + "." : "The money goes back to " + (del.entry.place || "having no place recorded") + ".",
        onConfirm: () => { if (del.goal) { actions.deleteGoal(del.goal.id); if (goal === del.goal.id) setGoal(""); toast("Goal deleted.", "success"); } else { actions.deleteSaving(del.entry.id); toast("Entry deleted.", "success"); } } }));
  }
  Object.assign(window, { GoalsScreen, SavingEntryModal: EntryModal });
})();
