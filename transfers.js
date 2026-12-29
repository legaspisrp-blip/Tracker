// ============================================================================
// transfers.js — Moving money between your own accounts
//   state.transfers: [{ id, date, from, to, fromName, toName, amount, fee, note, addedAt }]
//   A transfer is neither income nor spending: one balance goes down, the other
//   up. Only a bank fee is spending, kept as its own transaction (transferId).
//   A transfer meant for a goal is saved as a savings entry instead (goals.js).
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, money = n => fmtMoney(n, { dec: 2 });

  function TransferModal({ transfer: old, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), accounts = state.cashAccounts, byId = id => accounts.find(a => a.id === id);
    const rich = accounts.filter(a => a.balance > 0), first = (rich.find(a => a.id === state.settings.lastAccount) || rich.find(a => a.kind === "bank" && !/saving/i.test(a.name)) || rich[0] || accounts[0] || {}).id || "";
    const [f, setF] = useState(() => old ? { ...old, fee: old.fee || "", goalId: "" } : { from: first, to: ((accounts.find(a => a.id !== first && /saving/i.test(a.name)) || accounts.find(a => a.id !== first)) || {}).id || "", amount: "", fee: "", date: todayISO(), goalId: "", note: "" }), [add, setAdd] = useState(false);
    const set = k => v => setF(x => ({ ...x, [k]: v }));
    // Picking the account that is already on the other side swaps the two.
    const pick = (k, other) => v => setF(x => ({ ...x, [k]: v, ...(x[other] === v ? { [other]: x[k] } : {}) }));
    if (accounts.length < 2 && !old) return h(F, null, h(Modal, { open: !add, onClose, width: 460, title: "Move money", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: () => setAdd(true) }, "Add account")) },
      h("p", { style: { margin: 0 } }, "Moving money needs two accounts, for example your bank and Savings. You have " + (accounts.length ? "one: " + accounts[0].name : "none yet") + ".")), h(AccountForm, { open: add, account: null, onClose: () => setAdd(false) }));

    const amount = M.r2(+f.amount || 0), fee = M.r2(+f.fee || 0), a = byId(f.from), b = byId(f.to), out = M.r2(amount + fee);
    const base = x => M.r2((x.balance || 0) + (old && old.from === x.id ? old.amount + (old.fee || 0) : 0) - (old && old.to === x.id ? old.amount : 0));
    const kept = a ? M.savedByPlace(state).get(a.name.toLowerCase()) || 0 : 0, left = a ? M.r2(base(a) - out) : 0;
    const save = () => {
      if (!(amount > 0) || !f.date) return toast("Add an amount and a date.", "error");
      if (fee < 0) return toast("The fee can't be less than zero.", "error");
      if (!a || !b || a === b) return toast("Pick two different accounts.", "error");
      if (left < 0 && left < (a.balance || 0)) return toast(a.name + " only has " + money(base(a)) + ". Update its balance on Cash Checker, or pick another account.", "error");
      const id = old ? old.id : "tr_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), goal = state.goals.find(g => g.id === f.goalId), note = (f.note || "").trim();
      if (goal) {
        actions.saveSaving({ id: "sav_" + id, goalId: goal.id, kind: "in", date: f.date, amount, place: b.name, to: "", accountId: a.id, already: false, acct: { [a.id]: -amount, [b.id]: amount }, note, addedAt: Date.now() });
        if (fee) actions.addTransaction({ date: f.date, particular: "Transfer fee", amount: fee, kind: "expense", categoryId: "cat-other-exp", accountId: a.id, note: a.name + " to " + b.name });
        walletCheer();
      } else actions.saveTransfer({ id, date: f.date, from: a.id, to: b.id, fromName: a.name, toName: b.name, amount, fee, note, addedAt: old ? old.addedAt : Date.now() });
      toast(old ? "Transfer saved." : "Moved " + fmtMoney(amount) + " to " + b.name + (goal ? " for " + goal.name + ". It's in the log on Goals." : "."), "success"); onClose();
    };
    const options = accounts.map(x => ({ value: x.id, label: x.name + ", " + fmtMoney(x.balance) })), gone = (id, name) => byId(id) ? options : [{ value: id, label: (name || "Account") + ", deleted" }, ...options];
    return h(Modal, { open: true, onClose, width: 520, title: old ? "Edit transfer" : "Move money", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", onClick: save }, old ? "Save transfer" : "Move money")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
        h("div", { className: "lx-form" },
          h(Field, { label: "From" }, h(Select, { value: f.from, onChange: pick("from", "to"), options: old ? gone(old.from, old.fromName) : options })),
          h(Field, { label: "To" }, h(Select, { value: f.to, onChange: pick("to", "from"), options: old ? gone(old.to, old.toName) : options })),
          h(Field, { label: "Amount (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount"), autoFocus: true })),
          h(Field, { label: "Bank fee (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.fee, onChange: set("fee"), placeholder: "0.00" })),
          h(Field, { label: "Date" }, h(Input, { type: "date", value: f.date, onChange: set("date") })),
          !old && state.goals.length > 0 && h(Field, { label: "For a savings goal" }, h(Select, { value: f.goalId, onChange: set("goalId"), options: [{ value: "", label: "No, just moving it" }, ...state.goals.map(g => ({ value: g.id, label: g.name }))] })),
          h("div", { className: "wide" }, h(Field, { label: "Note" }, h(Input, { value: f.note, onChange: set("note"), placeholder: "Optional" })))),
        amount > 0 && a && b && a !== b && h("div", { className: "lx-small lx-num", "aria-live": "polite" },
          [[a, left], [b, M.r2(base(b) + amount)]].map(([x, y]) => h("div", { key: x.id }, x.name + ": " + money(base(x)) + " becomes ", h("strong", { style: y < 0 ? { color: "var(--down)" } : null }, money(y)))),
          fee > 0 && h("div", { className: "lx-muted" }, "The " + money(fee) + " fee is recorded as spending."),
          kept > 0 && left >= 0 && left < kept && h("div", { className: "lx-muted" }, "Goals says " + money(kept) + " of your savings is in " + a.name + ". If you're moving that, use Move on the Goals page instead."))));
  }

  function MoveMoneyButton(props) {
    const [open, setOpen] = useState(false);
    return h(F, null, h(Button, { ...props, onClick: () => setOpen(true) }, "Move money"), open && h(TransferModal, { onClose: () => setOpen(false) }));
  }

  function TransfersPanel() {
    const { state, actions } = useStore(), toast = useToast(), [edit, setEdit] = useState(null), [del, setDel] = useState(null), [all, setAll] = useState(false);
    const list = [...(state.transfers || [])].sort((x, y) => y.date.localeCompare(x.date) || (y.addedAt || 0) - (x.addedAt || 0));
    if (!list.length) return null;
    const name = (id, was) => (state.cashAccounts.find(a => a.id === id) || {}).name || was;
    return h("section", { className: "lx-card" },
      h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Transfers"), h("div", { className: "lx-small lx-muted" }, "Not counted as income or spending. Money moved for a goal is on Goals."))),
      (all ? list : list.slice(0, 6)).map(t => h("div", { key: t.id, className: "lx-line sv-e" }, h("span", { className: "lx-small lx-muted sv-d" }, fmtDate(t.date)),
        h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("div", null, h("strong", null, name(t.from, t.fromName)), " to ", h("strong", null, name(t.to, t.toName))), (t.fee > 0 || t.note) && h("div", { className: "lx-small lx-muted" }, [t.fee > 0 && money(t.fee) + " fee", t.note].filter(Boolean).join(". "))),
        h("strong", { className: "lx-num" }, money(t.amount)), h(IconBtn, { icon: ICONS.edit, title: "Edit transfer", onClick: () => setEdit(t) }), h(IconBtn, { icon: ICONS.trash, title: "Delete transfer", onClick: () => setDel(t) }))),
      list.length > 6 && h("div", { className: "lx-line" }, h(Button, { size: "sm", onClick: () => setAll(!all) }, all ? "Show fewer" : "Show all " + list.length)),
      edit && h(TransferModal, { transfer: edit, onClose: () => setEdit(null) }),
      h(ConfirmDialog, { open: !!del, onClose: () => setDel(null), danger: true, title: "Delete this transfer?", confirmLabel: "Delete transfer", body: del ? money(del.amount) + " goes back to " + name(del.from, del.fromName) + (del.fee > 0 ? ", and its fee is removed." : ".") : "", onConfirm: () => { actions.deleteTransfer(del.id); toast("Transfer deleted.", "success"); } }));
  }
  Object.assign(window, { TransferModal, MoveMoneyButton, TransfersPanel });
})();
