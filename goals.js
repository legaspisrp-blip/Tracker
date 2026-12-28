// ============================================================================
// goals.js — Savings goals, where the money sits, and the log of every entry
//   state.savingsLog: [{ id, goalId, kind: "in"|"out"|"move", date, amount, place, to, note }]
//   Shown on this page only. Entries never become transactions or touch cash
//   accounts. A goal's `saved` stays the total; whatever the log doesn't explain
//   is money from before the log, whose place is "" until it is given one.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const UNKNOWN = "Place not recorded", nameOf = p => p || UNKNOWN;
  const effect = e => e.kind === "in" ? e.amount : e.kind === "out" ? -e.amount : 0;
  const clean = s => (s || "").trim().replace(/\s+/g, " ");

  // goalId → Map(place → amount)
  function placement(goals, log) {
    const out = {};
    for (const g of goals) {
      const m = new Map(), add = (p, n) => m.set(p, M.r2((m.get(p) || 0) + n)), mine = log.filter(e => e.goalId === g.id);
      add("", M.r2((g.saved || 0) - M.sum(mine, effect)));
      for (const e of mine) { if (e.kind === "in") add(e.place, e.amount); else add(e.place, -e.amount); if (e.kind === "move") add(e.to, e.amount); }
      out[g.id] = m;
    }
    return out;
  }

  function EntryModal({ start, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), log = state.savingsLog || [], old = start.id ? start : null;
    const [f, setF] = useState({ kind: "in", date: todayISO(), amount: "", place: "", to: "", note: "", ...start });
    const set = k => v => setF(x => ({ ...x, [k]: v }));
    const goal = state.goals.find(g => g.id === f.goalId) || state.goals[0];
    const rest = log.filter(e => e.id !== f.id), saved = M.r2((goal.saved || 0) - (old && old.goalId === goal.id ? effect(old) : 0));
    const here = placement([{ ...goal, saved }], rest)[goal.id], held = [...here].filter(x => x[1] > 0);
    const known = [...new Set([...log.flatMap(e => [e.place, e.to]), ...state.cashAccounts.map(a => a.name)].filter(Boolean))];
    // Same place typed in another case is still the same place.
    const same = s => { const c = clean(s); return known.find(k => k.toLowerCase() === c.toLowerCase()) || c; };
    const from = f.kind === "in" ? null : held.some(x => x[0] === f.place) ? f.place : held.length ? held[0][0] : null;
    const save = () => {
      const amount = M.r2(+f.amount), place = f.kind === "in" ? same(f.place) : from, to = f.kind === "move" ? same(f.to) : "";
      if (!(amount > 0) || !f.date) return toast("Add an amount and a date.", "error");
      if (f.kind === "in" && !place) return toast("Say where the money is, for example GCash or a bank.", "error");
      if (f.kind !== "in" && place === null) return toast("There's nothing saved in this goal yet.", "error");
      if (f.kind !== "in" && amount > here.get(place)) return toast("Only " + fmtMoney(here.get(place), { dec: 2 }) + " of this goal is in " + (place || "money with no place recorded") + ".", "error");
      if (f.kind === "move" && (!to || to === place)) return toast("Say which place it moved to.", "error");
      actions.saveSaving({ id: f.id || "sav_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), goalId: goal.id, kind: f.kind, date: f.date, amount, place, to, note: clean(f.note), addedAt: f.addedAt || Date.now() });
      if (f.kind === "in" && !old) walletCheer();
      toast(old ? "Entry saved." : f.kind === "in" ? "Added " + fmtMoney(amount) + " to " + goal.name + "." : f.kind === "out" ? "Took " + fmtMoney(amount) + " out of " + goal.name + "." : "Moved " + fmtMoney(amount) + " to " + to + ".", "success"); onClose();
    };
    const place = (label, k, hint) => h(Field, { label, hint }, h("input", { className: "sv-in", list: "sv-places", value: f[k], placeholder: "GCash, BPI, cash at home", onChange: e => set(k)(e.target.value) }));
    return h(Modal, { open: true, onClose, width: 520, title: old ? "Edit entry" : "Log savings", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, old ? "Save entry" : f.kind === "in" ? "Add money" : f.kind === "out" ? "Take out" : "Move money")) },
      h("datalist", { id: "sv-places" }, known.map(k => h("option", { key: k, value: k }))),
      h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
        h("div", { className: "seg", style: { alignSelf: "flex-start" } }, [["in", "Add"], ["out", "Take out"], ["move", "Move"]].map(x => h("button", { key: x[0], type: "button", "aria-pressed": f.kind === x[0], onClick: () => set("kind")(x[0]) }, x[1]))),
        h("div", { className: "lx-form" },
          h(Field, { label: "Goal" }, h(Select, { value: goal.id, onChange: set("goalId"), options: state.goals.map(g => ({ value: g.id, label: g.name })) })),
          h(Field, { label: "Date" }, h(Input, { type: "date", value: f.date, onChange: set("date") })),
          h(Field, { label: "Amount (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount"), autoFocus: true })),
          f.kind === "in" ? place("Where is it?", "place") : h(Field, { label: f.kind === "out" ? "Taken from" : "Moved from" }, h(Select, { value: from === null ? "" : from, onChange: set("place"), options: held.length ? held.map(x => ({ value: x[0], label: nameOf(x[0]) + ", " + fmtMoney(x[1]) })) : [{ value: "", label: "Nothing saved yet" }] })),
          f.kind === "move" && place("Moved to", "to"),
          h("div", { className: "wide" }, h(Field, { label: "Note" }, h(Input, { value: f.note, onChange: set("note"), placeholder: "Optional" })))),
        h("div", { className: "lx-small lx-muted" }, "Only shown on this page. It doesn't change your transactions or cash accounts.")));
  }

  function GoalsScreen() {
    const { state, actions } = useStore(), toast = useToast(), log = state.savingsLog || [];
    const [form, setForm] = useState(null), [entry, setEntry] = useState(null), [del, setDel] = useState(null), [goal, setGoal] = useState(""), [place, setPlace] = useState(null);
    const goalForm = h(GoalForm, { open: !!form, goal: form === "new" ? null : form, onClose: () => setForm(null) });
    if (!state.goals.length) return h("div", { className: "lx" }, h("section", { className: "lx-card" }, h(Empty, { icon: ICONS.goals, title: "No savings goals yet", body: "Add what you're saving for, then log each amount and where you keep it.", padding: 80, action: h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setForm("new") }, "Add your first goal") })), goalForm);
    const placed = placement(state.goals, log), G = id => state.goals.find(g => g.id === id);
    const totals = new Map();
    for (const g of state.goals) for (const [p, n] of placed[g.id]) if (n && (!goal || goal === g.id)) { const t = totals.get(p) || { n: 0, by: [] }; t.n = M.r2(t.n + n); t.by.push([g.name, n]); totals.set(p, t); }
    const places = [...totals].sort((a, b) => (a[0] === "") - (b[0] === "") || b[1].n - a[1].n), most = Math.max(1, ...places.map(x => x[1].n)), sum = M.sum(places, x => x[1].n);
    const shown = log.filter(e => G(e.goalId) && (!goal || e.goalId === goal) && (place === null || e.place === place || (e.kind === "move" && e.to === place))).sort((a, b) => b.date.localeCompare(a.date) || (b.addedAt || 0) - (a.addedAt || 0));
    const months = [...new Set(shown.map(e => e.date.slice(0, 7)))];
    const what = e => e.kind === "in" ? ["Added to ", e.place] : e.kind === "out" ? ["Taken from ", nameOf(e.place)] : [e.place ? "Moved from " + e.place + " to " : "Placed in ", e.to];
    const firstUnplaced = state.goals.find(g => (!goal || g.id === goal) && placed[g.id].get("") > 0);
    return h("div", { className: "lx" },
      h("div", { className: "lx-row lx-wrap" }, h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setEntry({ goalId: goal || state.goals[0].id }) }, "Log savings"), h(Button, { onClick: () => setForm("new") }, "Add goal")),
      h("div", { className: "sv-goals" }, state.goals.map(g => { const p = g.target ? (g.saved || 0) / g.target : 0;
        return h("section", { key: g.id, className: "lx-card lx-pad sv-goal" },
          h("div", { className: "lx-row", style: { alignItems: "flex-start" } }, h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("h2", { className: "lx-h" }, g.name), (g.deadline || g.note) && h("div", { className: "lx-small lx-muted" }, [g.deadline && "By " + fmtDate(g.deadline, { year: true }), g.note].filter(Boolean).join(". "))), h("strong", { className: "lx-num" }, fmtPct(p, 0))),
          h("div", null, h("span", { className: "sv-n" }, h(Roll, { value: g.saved || 0 })), h("span", { className: "lx-muted lx-small" }, " of " + fmtMoney(g.target) + (p >= 1 ? ", reached" : ", " + fmtMoney(g.target - (g.saved || 0)) + " to go"))),
          h("div", { className: "lx-meter", style: { height: 8 } }, h("i", { style: { width: Math.min(1, Math.max(0, p)) * 100 + "%", background: "var(--up)" } })),
          h("div", { className: "lx-row", style: { marginTop: "auto" } }, h(Button, { size: "sm", onClick: () => setEntry({ goalId: g.id }) }, "Add"), h(Button, { size: "sm", disabled: !(g.saved > 0), onClick: () => setEntry({ goalId: g.id, kind: "out" }) }, "Take out"), h("span", { className: "lx-grow" }), h(IconBtn, { icon: ICONS.edit, title: "Edit " + g.name, onClick: () => setForm(g) }), h(IconBtn, { icon: ICONS.trash, title: "Delete " + g.name, onClick: () => setDel({ goal: g }) }))); })),
      h("div", { className: "lx-row lx-wrap", role: "group", "aria-label": "Show goal" }, [{ id: "", name: "All goals" }, ...state.goals].map(g => h("button", { key: g.id, type: "button", className: "lx-chip", "aria-pressed": goal === g.id, onClick: () => { setGoal(g.id); setPlace(null); } }, g.name))),
      h("div", { className: "sv-two" },
        h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Where it is"), h("div", { className: "lx-small lx-muted" }, places.length ? "Pick a place to see its entries." : "Nothing saved yet."))),
          h("div", { className: "sv-places" }, places.map(([p, t]) => h("button", { key: p, type: "button", "aria-pressed": place === p, onClick: () => setPlace(place === p ? null : p) },
            h("span", { className: "lx-row" }, h("strong", { className: "lx-grow lx-cut" }, nameOf(p)), h("b", { className: "lx-num" }, fmtMoney(t.n)), h("span", { className: "lx-small lx-muted" }, sum > 0 ? fmtPct(t.n / sum, 0) : "")),
            h("span", { className: "lx-meter", style: { height: 8 } }, h("i", { style: { width: Math.max(0, t.n) / most * 100 + "%", background: p ? "var(--in)" : "var(--border-hi)" } })),
            !goal && h("span", { className: "lx-small lx-muted" }, t.by.map(x => x[0] + " " + fmtMoney(x[1])).join(", ")))),
            firstUnplaced && h("div", { className: "lx-row lx-wrap lx-small", style: { padding: "4px 8px 6px" } }, h("span", { className: "lx-muted" }, "Saved before this log began."), h(Button, { size: "sm", onClick: () => setEntry({ goalId: firstUnplaced.id, kind: "move", place: "", amount: placed[firstUnplaced.id].get(""), note: "Saved before the log" }) }, "Say where it is")))),
        h("section", { className: "lx-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Savings log"), h("div", { className: "lx-small lx-muted" }, place !== null ? "Entries for " + nameOf(place) : "Every amount added, taken out or moved")), place !== null && h(Button, { size: "sm", onClick: () => setPlace(null) }, "Show all places")),
          !shown.length ? h(Empty, { title: "No entries yet", body: "Log an amount and it shows here with its date and place.", padding: 34 })
            : months.map(m => h("div", { key: m }, h("h3", { className: "sv-m" }, monthLabel(m)), shown.filter(e => e.date.slice(0, 7) === m).map(e => { const w = what(e);
              return h("div", { key: e.id, className: "lx-line sv-e" }, h("span", { className: "lx-small lx-muted sv-d" }, fmtDate(e.date)),
                h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("div", null, w[0], h("strong", null, w[1])), h("div", { className: "lx-small lx-muted" }, [G(e.goalId).name, e.note].filter(Boolean).join(". "))),
                h("strong", { className: "lx-num", style: { color: e.kind === "in" ? "var(--up)" : e.kind === "out" ? "var(--down)" : "var(--muted)" } }, (e.kind === "in" ? "+" : e.kind === "out" ? "−" : "") + fmtMoney(e.amount, { dec: e.amount % 1 ? 2 : 0 })),
                h(IconBtn, { icon: ICONS.edit, title: "Edit entry", onClick: () => setEntry(e) }), h(IconBtn, { icon: ICONS.trash, title: "Delete entry", onClick: () => setDel({ entry: e }) })); }))))),
      entry && h(EntryModal, { start: entry, onClose: () => setEntry(null) }), goalForm,
      h(ConfirmDialog, { open: !!del, onClose: () => setDel(null), danger: true, title: del && del.goal ? "Delete this goal?" : "Delete this entry?", confirmLabel: del && del.goal ? "Delete goal" : "Delete entry",
        body: !del ? "" : del.goal ? del.goal.name + " and its savings log are removed." : effect(del.entry) ? "The goal's total goes " + (effect(del.entry) > 0 ? "down" : "up") + " by " + fmtMoney(del.entry.amount) + "." : "The money goes back to " + (del.entry.place || "having no place recorded") + ".",
        onConfirm: () => { if (del.goal) { actions.deleteGoal(del.goal.id); if (goal === del.goal.id) setGoal(""); toast("Goal deleted.", "success"); } else { actions.deleteSaving(del.entry.id); toast("Entry deleted.", "success"); } } }));
  }
  Object.assign(window, { GoalsScreen });
})();
