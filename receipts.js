// ============================================================================
// receipts.js — Receipts attached to paid bills
//   state.receipts: [{ id, billId, bill, month, number, amount, date, file }]
//   When the biller gave none, a payment record can be made here instead. It has
//   made: true and no file, and says on the page that the payer prepared it.
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money, near = (a, b) => Math.abs(a - b) < .01;
  const uid = () => "rcpt_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isPdf = f => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
  const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.heic";
  const receiptsFor = (state, billId) => (state.receipts || []).filter(r => r.billId === billId);

  // The receipt being added in an open bill. The dialog's own button saves it.
  function useReceipt(bill, expected, first) {
    const { state, actions } = useStore(), toast = useToast(), [d, setD] = useState(null), run = useRef(0);
    const set = patch => setD(x => x && ({ ...x, ...patch }));
    const check = async (file, password) => {
      const mine = ++run.current; set({ status: "reading" });
      const r = await Receipts.read(file, { expected, password });
      if (run.current !== mine) return; // another file was chosen meanwhile
      setD(x => ({ ...x, status: r.status, numbers: r.numbers, number: x.number || (r.numbers[0] || {}).value || "", amount: x.amount || r.amount || "", date: x.date || r.date || "" }));
    };
    const take = file => {
      if (!file) return;
      const bad = ACCEPT.split(",").some(x => file.name.toLowerCase().endsWith(x)) ? Files.check(file) : "Use a PDF or a photo of the receipt.";
      if (bad) return toast(bad, "error");
      run.current++; setD({ file, status: "photo", numbers: [], number: "", amount: "", date: "" });
      if (isPdf(file)) check(file);
    };
    useEffect(() => { if (first) take(first); return () => { run.current++; }; }, []); // eslint-disable-line
    const save = async () => {
      const id = uid(), meta = await Files.save(id, d.file);
      actions.saveItem("receipts", { id, billId: bill.id, bill: bill.name, month: bill.dueDate.slice(0, 7), number: d.number.trim(), amount: +d.amount || null, date: d.date || null, addedAt: Date.now(), file: { name: meta.name, size: meta.size, type: meta.type, path: meta.path } });
      if (!meta.path) toast((meta.error || "You're not signed in.") + " The receipt is kept on this device for now.", "warn");
    };
    const k = d && Receipts.key(d.number), twin = k && (state.receipts || []).find(r => Receipts.key(r.number) === k);
    return { d, set, take, check, save, clear: () => { run.current++; setD(null); }, twin, busy: !!d && d.status === "reading" };
  }

  function ReceiptDraft({ rc, paid, onUse, useLabel }) {
    const { d, set, twin } = rc, [pw, setPw] = useState("");
    const says = { reading: "Reading the PDF…", photo: "Photos can't be read yet. Type the receipt number.", notext: "This PDF is a scan with no text in it. Type the receipt number.", failed: "This PDF couldn't be read. You can still save it and type the number." }[d.status];
    const off = +d.amount > 0 && !near(+d.amount, paid);
    return h("div", { className: "rcpt" },
      h("div", { className: "lx-row" }, h("strong", { className: "lx-grow lx-cut" }, d.file.name), h(IconBtn, { icon: ICONS.x, title: "Remove this file", onClick: rc.clear })),
      says && h("div", { className: "lx-small lx-muted", role: "status" }, says),
      (d.status === "locked" || d.status === "wrong") && h("form", { className: "lx-row", style: { alignItems: "flex-end" }, onSubmit: e => { e.preventDefault(); if (pw) rc.check(d.file, pw); } },
        h("div", { className: "lx-grow" }, h(Field, { label: d.status === "wrong" ? "That password didn't open it. Try again" : "This PDF is locked. Enter its password", hint: "Used once to read it, never saved" }, h(Input, { type: "password", value: pw, onChange: setPw }))), h(Button, { type: "submit" }, "Read it")),
      d.status !== "reading" && h(F, null,
        h("div", { className: "lx-form rcpt-f" },
          h("div", { className: "wide" }, h(Field, { label: "Receipt number" }, h(Input, { value: d.number, onChange: v => set({ number: v }), mono: true }))),
          h(Field, { label: "Amount on receipt (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: d.amount, onChange: v => set({ amount: v }) })),
          h(Field, { label: "Date on receipt" }, h(Input, { type: "date", value: d.date, onChange: v => set({ date: v }) }))),
        d.numbers.length > 1 && h("div", { className: "lx-row lx-wrap" }, h("span", { className: "lx-small lx-muted" }, "Also in the PDF:"), d.numbers.filter(n => n.value !== d.number).map(n => h("button", { key: n.value, type: "button", className: "lx-chip", title: "Use this number", onClick: () => set({ number: n.value }) }, n.label + " " + n.value))),
        h("ul", { className: "rcpt-c", "aria-live": "polite" },
          d.status === "read" && !d.number && h("li", { className: "warn" }, "No receipt number found in this PDF. Type it in if you can see one."),
          d.number && (twin ? h("li", { className: "bad" }, "This number is already saved for " + twin.bill + ", " + monthLabel(twin.month) + ".") : d.numbers.some(n => n.value === d.number) && h("li", null, d.numbers.find(n => n.value === d.number).label + " found. Check it against the PDF.")),
          +d.amount > 0 && (off ? h("li", { className: "warn" }, "The receipt says " + fmtMoney(+d.amount, { dec: 2 }) + ", but this bill has " + fmtMoney(paid, { dec: 2 }) + ". ", onUse && h("button", { type: "button", className: "lx-linkbtn", onClick: () => onUse(+d.amount, d.date) }, useLabel)) : h("li", null, "Amount matches the bill.")))));
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])).replace(/\n/g, "<br>");
  function recordHTML(r, biz) {
    const row = (k, v) => v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "", day = d => d ? M.parse(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : "";
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(r.number + " " + r.payee)}</title><style>
@page{size:A5 landscape;margin:0}*{box-sizing:border-box}body{margin:0;font:13px/1.5 "Helvetica Neue",Arial,sans-serif;color:#17181a;background:#fff}.p{padding:34px 40px}.t{display:flex;justify-content:space-between;align-items:flex-start}h1{margin:0;font-size:25px;letter-spacing:-.02em}.n{text-align:right;color:#555}
.a{font-size:32px;font-weight:700;margin:16px 0 8px}table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:400;color:#666;width:130px;vertical-align:top}th,td{padding:5px 0;border-bottom:1px solid #e4e4e2}.s{display:flex;gap:40px;margin-top:44px}.s div{flex:1;border-top:1px solid #17181a;padding-top:5px;color:#555;font-size:11.5px}.f{margin:16px 0 0;color:#666;font-size:11px}</style></head><body><div class="p">
<div class="t"><h1>Payment record</h1><div class="n">${esc(r.number)}<br>${day(r.date)}</div></div><div class="a">₱${Number(r.amount).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
<table>${row("Paid to", r.payee)}${row("For", r.purpose)}${row("Paid by", biz.name)}${row("Paid with", r.method)}${row("Reference number", r.ref)}${row("Notes", r.notes)}</table>
<div class="s"><div>Paid by (signature)</div><div>Received by (name, signature, date)</div></div><p class="f">Prepared by the payer as their own record. This is not an official receipt or invoice issued by the payee.</p></div></body></html>`;
  }
  function RecordForm({ bill, paid, tx, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), date = (tx && tx.date) || todayISO(), year = date.slice(0, 4);
    const last = Math.max(0, ...(state.receipts || []).filter(r => r.made && r.number.startsWith("PR-" + year + "-")).map(r => +r.number.slice(8) || 0));
    const account = tx && state.cashAccounts.find(a => a.id === tx.accountId);
    const [f, setF] = useState({ payee: bill.name, purpose: bill.name + ", " + monthLabel(bill.dueDate.slice(0, 7)), amount: paid, date, method: account ? account.name : "", ref: "", notes: "" });
    const set = k => v => setF(x => ({ ...x, [k]: v }));
    const save = print => {
      if (!f.payee.trim() || !(+f.amount > 0) || !f.date) return toast("Add who was paid, the amount and the date.", "error");
      const r = { id: uid(), made: true, billId: bill.id, bill: bill.name, month: bill.dueDate.slice(0, 7), number: "PR-" + year + "-" + String(last + 1).padStart(3, "0"), ...f, amount: +f.amount, addedAt: Date.now() };
      actions.saveItem("receipts", r); toast("Payment record " + r.number + " saved.", "success"); if (print) printPage(recordHTML(r, state.business)); onClose();
    };
    return h("div", { className: "rcpt" }, h("div", { className: "lx-row" }, h("strong", { className: "lx-grow" }, "Payment record"), h(IconBtn, { icon: ICONS.x, title: "Cancel", onClick: onClose })),
      h("div", { className: "lx-small lx-muted" }, "Your own proof of payment. For BIR deductions you still need the biller's official receipt or invoice."),
      h("div", { className: "lx-form rcpt-f" },
        h(Field, { label: "Paid to" }, h(Input, { value: f.payee, onChange: set("payee") })), h(Field, { label: "For" }, h(Input, { value: f.purpose, onChange: set("purpose") })),
        h(Field, { label: "Amount (₱)" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: set("amount") })), h(Field, { label: "Date paid" }, h(Input, { type: "date", value: f.date, onChange: set("date") })),
        h(Field, { label: "Paid with" }, h(Input, { value: f.method, onChange: set("method"), placeholder: "Cash, GCash, bank transfer" })), h(Field, { label: "Reference number" }, h(Input, { value: f.ref, onChange: set("ref"), placeholder: "If there is one" })),
        h("div", { className: "wide" }, h(Field, { label: "Notes" }, h(Input, { value: f.notes, onChange: set("notes") })))),
      h("div", { className: "lx-row lx-wrap", style: { justifyContent: "flex-end" } }, h(Button, { onClick: () => save(true) }, "Save and print PDF"), h(Button, { variant: "primary", onClick: () => save(false) }, "Save record")));
  }

  function ReceiptBox({ tx, bill, rc, paid, onUse, useLabel }) {
    const { state, actions } = useStore(), toast = useToast(), [over, setOver] = useState(false), [ask, setAsk] = useState(null), [make, setMake] = useState(false);
    const list = receiptsFor(state, bill.id);
    return h("section", { style: { display: "flex", flexDirection: "column", gap: 10 } },
      h("h3", { className: "lx-h", style: { fontSize: 15 } }, list.length > 1 ? "Receipts" : "Receipt"),
      list.map(r => h("div", { key: r.id, className: "lx-row rcpt" },
        h("div", { className: "lx-grow", style: { minWidth: 0 } }, h("strong", { className: "lx-num", style: { overflowWrap: "anywhere" } }, r.number || "No number"), h("div", { className: "lx-small lx-muted lx-cut" }, [r.amount && fmtMoney(r.amount, { dec: 2 }), r.date && fmtDate(r.date), r.made ? "your payment record" : r.file.name].filter(Boolean).join(", ")), r.file && !r.file.path && h("div", { className: "lx-small lx-muted" }, "Only on the device it was added from, until it can upload.")),
        h(Button, { size: "sm", onClick: () => r.made ? printPage(recordHTML(r, state.business)) : Files.open(r).catch(e => toast(e.message, "error")) }, "Open"), h(IconBtn, { icon: ICONS.trash, title: "Delete receipt", onClick: () => setAsk(r) }))),
      make ? h(RecordForm, { bill, paid, tx, onClose: () => setMake(false) }) : rc.d ? h(ReceiptDraft, { rc, paid, onUse, useLabel }) : h("label", { className: "lx-drop" + (over ? " over" : ""), style: { padding: 14 }, onDragOver: e => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: e => { e.preventDefault(); setOver(false); rc.take(e.dataTransfer.files[0]); } },
        h("input", { type: "file", accept: ACCEPT, "data-receipt": true, onChange: e => { rc.take(e.target.files[0]); e.target.value = ""; } }), list.length ? "Add another receipt" : "Drop the receipt here, or click to choose. The number is read from PDFs."),
      bill.paid && !make && !rc.d && !list.length && h("div", { className: "lx-row lx-wrap lx-small" }, h("span", { className: "lx-muted" }, "Didn't get one?"), h(Button, { size: "sm", onClick: () => setMake(true) }, "Make a payment record")),
      h(ConfirmDialog, { open: !!ask, onClose: () => setAsk(null), danger: true, title: "Delete this receipt?", body: ask ? (ask.made ? ask.number : ask.file.name) + " is removed for good." : "", confirmLabel: "Delete receipt", onConfirm: () => { const r = ask; Files.remove(r).then(() => { actions.deleteItem("receipts", r.id); toast("Receipt deleted.", "success"); }, e => toast("Couldn't delete the receipt: " + e.message, "error")); } }));
  }
  Object.assign(window, { useReceipt, ReceiptBox, receiptsFor });
})();
