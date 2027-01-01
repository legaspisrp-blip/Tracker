// ============================================================================
// screens-invoices.js — Upload an invoice or timesheet, or make an invoice
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const longDate = s => s ? M.parse(s).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : "";

  function totals(inv) {
    const subtotal = M.r2(M.sum(inv.items || [], i => (+i.qty || 0) * (+i.rate || 0)));
    const withheld = M.r2(subtotal * (+inv.withholdPct || 0) / 100);
    return { subtotal, withheld, total: M.r2(subtotal - withheld) };
  }
  function invoiceHTML(inv, biz) {
    const t = totals(inv), cur = inv.currency === "USD" ? "$" : "₱";
    const m = n => cur + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const nl = s => esc(s).replace(/\n/g, "<br>");
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc((inv.number || "Invoice") + " " + (inv.clientName || ""))}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:13px/1.55 "Helvetica Neue",Arial,sans-serif;color:#17181a;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.p{padding:56px 60px;min-height:100vh}.top{display:flex;justify-content:space-between;gap:30px}.top h1{margin:0;font-size:34px;letter-spacing:-.03em;line-height:1}.biz{text-align:right;color:#555}.biz b{color:#17181a;font-size:15px}
.meta{display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:24px;margin:44px 0 34px}.meta small{display:block;color:#777;font-size:11.5px;margin-bottom:3px}.meta b{font-size:14px}
table{width:100%;border-collapse:collapse}th{font-size:11.5px;color:#777;text-align:left;font-weight:500;padding:0 0 8px;border-bottom:1.5px solid #17181a}td{padding:12px 0;border-bottom:1px solid #e4e4e2;vertical-align:top}.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;padding-left:18px}
.sum{margin:18px 0 0 auto;width:290px}.sum div{display:flex;justify-content:space-between;padding:5px 0;color:#555}.sum .t{border-top:1.5px solid #17181a;margin-top:6px;padding-top:10px;color:#17181a;font-weight:700;font-size:18px}
.pay{margin-top:46px;display:grid;grid-template-columns:1fr 1fr;gap:30px;color:#444}.pay small{display:block;color:#777;font-size:11.5px;margin-bottom:3px}</style></head><body><div class="p">
<div class="top"><div><h1>Invoice</h1><div style="margin-top:8px;color:#555">${esc(inv.number)}</div></div><div class="biz"><b>${esc(biz.name)}</b><br>${nl(biz.address)}${biz.tin ? "<br>TIN " + esc(biz.tin) : ""}${biz.email ? "<br>" + esc(biz.email) : ""}${biz.phone ? "<br>" + esc(biz.phone) : ""}</div></div>
<div class="meta"><div><small>Billed to</small><b>${esc(inv.clientName)}</b>${inv.clientAddress ? "<br>" + nl(inv.clientAddress) : ""}${inv.clientTin ? "<br>TIN " + esc(inv.clientTin) : ""}</div><div><small>Issued</small>${longDate(inv.issueDate)}</div><div><small>Due</small>${longDate(inv.dueDate)}</div></div>
<table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${(inv.items || []).map(i => `<tr><td>${nl(i.desc)}</td><td class="r">${esc(i.qty)}</td><td class="r">${m(+i.rate || 0)}</td><td class="r">${m((+i.qty || 0) * (+i.rate || 0))}</td></tr>`).join("")}</tbody></table>
<div class="sum">${t.withheld ? `<div><span>Subtotal</span><span>${m(t.subtotal)}</span></div><div><span>Less withholding tax (${esc(inv.withholdPct)}%)</span><span>−${m(t.withheld)}</span></div>` : ""}<div class="t"><span>Total due</span><span>${m(t.total)}</span></div></div>
<div class="pay">${biz.payTo ? `<div><small>Pay to</small>${nl(biz.payTo)}</div>` : "<div></div>"}${inv.notes ? `<div><small>Notes</small>${nl(inv.notes)}</div>` : ""}</div>
</div></body></html>`;
  }
  const printInvoice = (inv, biz) => printPage(invoiceHTML(inv, biz));
  function printPage(html) {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    f.srcdoc = html;
    f.onload = async () => {
      try { await f.contentDocument.fonts.ready; } catch (e) {}
      // Browsers name the PDF after the page that opened the print dialog.
      const was = document.title, title = f.contentDocument.title;
      document.title = title; f.contentWindow.focus(); f.contentWindow.print(); document.title = was; window.focus();
      setTimeout(() => f.remove(), 60000);
    };
    document.body.appendChild(f);
  }
  function Preview({ inv, biz }) {
    const box = useRef(null), [w, setW] = useState(400);
    useEffect(() => { const o = new ResizeObserver(e => setW(e[0].contentRect.width)); o.observe(box.current); return () => o.disconnect(); }, []);
    const k = w / 794;
    return h("div", { ref: box, style: { width: "100%", height: 1123 * k, overflow: "hidden", border: "1px solid var(--border)", background: "#fff" } },
      h("iframe", { title: "Invoice preview", sandbox: "", srcDoc: invoiceHTML(inv, biz), tabIndex: -1, style: { width: 794, height: 1123, border: 0, transform: `scale(${k})`, transformOrigin: "0 0", pointerEvents: "none" } }));
  }

  // --------------------------------------------------------------------------
  function BusinessFields({ value, set }) {
    const f = (label, k, props, wide) => h("div", { key: k, className: wide ? "wide" : "" }, h(Field, { label, hint: props && props.hint }, props && props.area ? h(Textarea, { value: value[k], onChange: v => set(k, v), rows: 2 }) : h(Input, { value: value[k], onChange: v => set(k, v), type: (props && props.type) || "text" })));
    return h("div", { className: "lx-form" }, f("Your name or business", "name"), f("TIN", "tin"), f("Email", "email", { type: "email" }), f("Phone", "phone"), f("Address", "address", { area: true }, true), f("Payment details", "payTo", { area: true, hint: "Bank, account name and number, GCash or Wise" }, true), f("Invoice number prefix", "prefix"), f("Next number", "nextNumber", { type: "number" }));
  }
  function InvoiceEditor({ invoice, pay, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), fx = useFx(), biz = state.business, s0 = pay && pay.source;
    const number = (biz.prefix || "") + String(biz.nextNumber || 1).padStart(4, "0");
    const [f, setF] = useState(() => invoice || {
      id: uid("inv"), docType: "invoice", kind: "created", status: "draft", number, currency: (pay && pay.currency) || "PHP", payKey: pay ? pay.key : null, sourceId: s0 ? s0.id : "",
      clientName: s0 ? s0.name : "", clientAddress: (s0 && s0.clientAddress) || "", clientTin: (s0 && s0.clientTin) || "", clientEmail: (s0 && s0.clientEmail) || "",
      issueDate: todayISO(), dueDate: pay ? pay.payDate : M.addDays(todayISO(), 15), withholdPct: "", notes: "",
      items: pay && pay.items || [{ desc: pay ? "Services rendered, " + longDate(pay.covFrom) + " to " + longDate(pay.covTo) : "", qty: 1, rate: pay ? pay.amount : "" }]
    });
    const [showBiz, setShowBiz] = useState(!biz.name);
    const set = (k, v) => setF(x => ({ ...x, [k]: v })), t = totals(f);
    const item = (i, k, v) => set("items", f.items.map((x, j) => j === i ? { ...x, [k]: v } : x));
    const pick = id => { const s = state.incomeSources.find(x => x.id === id); setF(x => ({ ...x, sourceId: id, ...(s ? { clientName: s.name, clientAddress: s.clientAddress || "", clientTin: s.clientTin || "", clientEmail: s.clientEmail || "" } : {}) })); };
    const save = patch => {
      if (f.payKey && f.status !== "paid" && f.dueDate && state.trackFrom && f.dueDate < state.trackFrom) { toast("Your records start on " + fmtDate(state.trackFrom, { year: true }) + ". Pick a due date from then on.", "error"); return null; }
      if (!f.clientName.trim() || !(t.total > 0)) { toast("Add a client and at least one line with an amount.", "error"); return null; }
      const inv = { ...f, ...patch, total: t.total, updatedAt: Date.now() };
      if (!state.invoices.some(x => x.id === inv.id) && inv.number === number) actions.patchSection("business", { nextNumber: (+biz.nextNumber || 1) + 1 });
      actions.saveItem("invoices", inv);
      const linked = inv.payKey && inv.status !== "paid" && payByKey(state, inv.payKey);
      if (linked) {
        const patch = inv.status === "sent" && !isLocked(linked) ? sentPatch(state, linked, fx.rate, inv) : {};
        if (inv.dueDate && inv.dueDate !== linked.payDate && !linked.received) patch.payDate = inv.dueDate;
        if (Object.keys(patch).length) actions.logPay(inv.payKey, patch);
      }
      setF(inv); return inv;
    };
    const locked = f.status !== "draft" && state.invoices.some(x => x.id === f.id);
    const mail = () => {
      if (!locked && !save({ status: "sent" })) return;
      const body = "Hi,\n\nPlease find attached invoice " + f.number + " for " + f.items.map(i => i.desc).join("; ") + ".\n\nTotal due: " + (f.currency === "USD" ? "$" : "PHP ") + t.total.toLocaleString("en-PH", { minimumFractionDigits: 2 }) + "\nDue: " + longDate(f.dueDate) + "\n\nThank you,\n" + (biz.name || "");
      window.location.href = "mailto:" + encodeURIComponent(f.clientEmail || "") + "?subject=" + encodeURIComponent("Invoice " + f.number + (biz.name ? " from " + biz.name : "")) + "&body=" + encodeURIComponent(body);
      toast((locked ? "" : "Marked as sent. ") + "Attach the PDF to the email that just opened.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, width: 1080, title: "Invoice " + f.number,
      footer: h("div", { className: "lx-row lx-wrap", style: { width: "100%", justifyContent: "flex-end" } }, locked ? h(F, null, f.status === "sent" && h(Button, { onClick: () => { f.payKey ? actions.logPay(f.payKey, REOPEN) : actions.saveItem("invoices", { id: f.id, status: "draft" }); setF({ ...f, status: "draft" }); toast("Reopened.", "success"); }, style: { marginRight: "auto" } }, "Reopen to edit")) : h(Button, { onClick: () => { if (save()) { toast("Draft saved.", "success"); onClose(); } }, style: { marginRight: "auto" } }, "Save"),
        h(Button, { icon: ICONS.download, onClick: () => { const i = locked ? f : save(); if (i) printInvoice(i, biz); } }, "Save as PDF"), f.status === "draft" && h(Button, { onClick: () => { if (save({ status: "sent" })) { toast("Marked as sent.", "success"); onClose(); } } }, "Mark sent"), h(Button, { variant: "primary", onClick: mail }, "Email client")) },
      h("div", { className: "lx-split", style: { gridTemplateColumns: undefined } },
        h("fieldset", { disabled: locked, className: "inv-f" + (locked ? " locked" : "") },
          locked && h("div", { className: "lx-note" }, f.status === "paid" ? "This invoice is paid, so it can't be changed." : "This was sent, so it's locked. Reopen it to make a change."),
          h("div", { className: "lx-form" },
            h(Field, { label: "Client" }, h(Select, { value: f.sourceId || "", onChange: pick, options: [{ value: "", label: "Someone else" }, ...state.incomeSources.filter(s => !s.archived).map(s => ({ value: s.id, label: s.name }))] })),
            h(Field, { label: "Billed to" }, h(Input, { value: f.clientName, onChange: v => set("clientName", v) })),
            h(Field, { label: "Invoice number" }, h(Input, { value: f.number, onChange: v => set("number", v) })),
            h(Field, { label: "Client email" }, h(Input, { type: "email", value: f.clientEmail, onChange: v => set("clientEmail", v) })),
            h(Field, { label: "Issued" }, h(Input, { type: "date", value: f.issueDate, onChange: v => set("issueDate", v) })),
            h(Field, { label: "Due" }, h(Input, { type: "date", value: f.dueDate, onChange: v => set("dueDate", v) })),
            h(Field, { label: "Client address" }, h(Input, { value: f.clientAddress, onChange: v => set("clientAddress", v) })),
            h(Field, { label: "Client TIN" }, h(Input, { value: f.clientTin, onChange: v => set("clientTin", v) }))),
          h("div", { style: { display: "flex", flexDirection: "column", gap: 8 } }, h("div", { className: "lx-h", style: { fontSize: 14 } }, "Work billed"),
            f.items.map((it, i) => h("div", { key: i, className: "lx-row", style: { gap: 6 } },
              h("div", { className: "lx-grow" }, h(Input, { value: it.desc, onChange: v => item(i, "desc", v), placeholder: "What you did" })),
              h("div", { style: { width: 64 } }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: it.qty, onChange: v => item(i, "qty", v) })),
              h("div", { style: { width: 112 } }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: it.rate, onChange: v => item(i, "rate", v), placeholder: "Rate" })),
              h(IconBtn, { icon: ICONS.x, title: "Remove line", disabled: f.items.length < 2, onClick: () => set("items", f.items.filter((_, j) => j !== i)) }))),
            h("div", null, h(Button, { size: "sm", icon: ICONS.plus, onClick: () => set("items", [...f.items, { desc: "", qty: 1, rate: "" }]) }, "Add line"))),
          h("div", { className: "lx-form" },
            h(Field, { label: "Currency" }, h(Select, { value: f.currency, onChange: v => set("currency", v), options: [{ value: "PHP", label: "PHP ₱" }, { value: "USD", label: "USD $" }] })),
            h(Field, { label: "Withholding tax %", hint: "Leave blank unless the client withholds" }, h(Input, { type: "number", min: "0", max: "100", step: "0.5", value: f.withholdPct, onChange: v => set("withholdPct", v) })),
            h("div", { className: "wide" }, h(Field, { label: "Notes" }, h(Textarea, { value: f.notes, onChange: v => set("notes", v), rows: 2 })))),
          h("div", null, h(Button, { size: "sm", onClick: () => setShowBiz(x => !x) }, showBiz ? "Hide your details" : "Edit your details"), showBiz && h("div", { style: { marginTop: 12 } }, h(BusinessFields, { value: biz, set: (k, v) => actions.patchSection("business", { [k]: v }) }))),
          h("div", { className: "lx-note" }, "This bills your client. It does not replace a BIR-registered invoice: if you're registered, issue that one too and upload a copy here.")),
        h(Preview, { inv: f, biz })));
  }

  const cash = (n, c) => c === "USD" ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : fmtMoney(n, { dec: 2 });
  const CURRENCIES = [{ value: "PHP", label: "Pesos (₱)" }, { value: "USD", label: "Dollars ($)" }];
  function UploadModal({ pay, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), fx = useFx();
    const [file, setFile] = useState(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
    const bill = pay && hoursBill(state, pay, fx.rate);
    const [f, setF] = useState({ docType: pay ? pay.docKind : "invoice", number: "", amount: bill ? bill.total : pay ? pay.amount : "", currency: bill ? bill.currency : "PHP", sourceId: pay ? pay.source.id : "", dueDate: pay ? pay.payDate : todayISO(), sent: true });
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const take = x => { if (!x) return; const bad = Files.check(x); if (bad) toast(bad, "error"); else { setFile(x); if (!f.number) set("number", x.name.replace(/\.[^.]+$/, "").slice(0, 40)); } };
    const save = async () => {
      if (!file) return toast("Choose a file first.", "error");
      setBusy(true);
      try {
        const id = uid("doc"), meta = await Files.save(id, file), src = state.incomeSources.find(s => s.id === f.sourceId);
        actions.saveItem("invoices", { id, kind: "uploaded", docType: f.docType, status: f.sent ? "sent" : "draft", number: f.number, payKey: pay ? pay.key : null, sourceId: f.sourceId, clientName: src ? src.name : "", currency: f.currency, total: f.docType === "invoice" ? +f.amount || 0 : 0, issueDate: todayISO(), dueDate: f.dueDate, file: { name: meta.name, size: meta.size, type: meta.type, path: meta.path }, updatedAt: Date.now() });
        if (pay) { const patch = f.sent && !isLocked(pay) ? sentPatch(state, pay, fx.rate, f.docType === "invoice" ? { total: +f.amount || 0, currency: f.currency } : null) : {}; if (f.docType === "invoice" && f.dueDate && f.dueDate !== pay.payDate && !pay.received && !(state.trackFrom && f.dueDate < state.trackFrom)) patch.payDate = f.dueDate; if (Object.keys(patch).length) actions.logPay(pay.key, patch); }
        meta.path ? toast("File uploaded.", "success") : toast((meta.error || "You're not signed in.") + " The file is kept on this device for now.", "warn");
        onClose();
      } catch (e) { toast("Couldn't save the file: " + e.message, "error"); setBusy(false); }
    };
    return h(Modal, { open: true, onClose, title: pay ? "Upload " + pay.source.name + " " + pay.docKind : "Upload a file", footer: h(F, null, h(Button, { variant: "ghost", onClick: onClose }, "Cancel"), h(Button, { variant: "primary", disabled: busy || !file, onClick: save }, busy ? "Uploading…" : "Upload")) },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } },
        h("label", { className: "lx-drop" + (over ? " over" : ""), onDragOver: e => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); } },
          h("input", { type: "file", accept: Files.ACCEPT, onChange: e => take(e.target.files[0]) }), file ? h("strong", { style: { color: "var(--text)" } }, file.name + " · " + Math.max(1, Math.round(file.size / 1024)) + " KB") : "Drop a file here, or click to choose. PDF, image, Word or Excel, up to 20 MB."),
        h("div", { className: "lx-form" },
          !pay && h(Field, { label: "Type" }, h(Select, { value: f.docType, onChange: v => set("docType", v), options: [{ value: "invoice", label: "Invoice" }, { value: "timesheet", label: "Timesheet" }] })),
          !pay && h(Field, { label: "Client" }, h(Select, { value: f.sourceId, onChange: v => set("sourceId", v), options: [{ value: "", label: "Not linked" }, ...state.incomeSources.filter(s => !s.archived).map(s => ({ value: s.id, label: s.name }))] })),
          h(Field, { label: "Number or name" }, h(Input, { value: f.number, onChange: v => set("number", v) })),
          f.docType === "invoice" && h(Field, { label: "Amount on the invoice", hint: bill ? "Filled in from your hours" : null }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.amount, onChange: v => set("amount", v) })),
          f.docType === "invoice" && h(Field, { label: "Currency" }, h(Select, { value: f.currency, onChange: v => set("currency", v), options: CURRENCIES })),
          f.docType === "invoice" && h(Field, { label: "Payment due" }, h(Input, { type: "date", value: f.dueDate, onChange: v => set("dueDate", v) }))),
        h("label", { className: "lx-row lx-small" }, h("input", { type: "checkbox", checked: f.sent, onChange: e => set("sent", e.target.checked) }), "I've already sent this to the client")));
  }
  // An uploaded file's details can be corrected until it is paid.
  function UploadedModal({ i, onClose }) {
    const { state, actions } = useStore(), toast = useToast(), fx = useFx(), [ask, setAsk] = useState(false), edit = i.docType === "invoice" && i.status !== "paid";
    const [f, setF] = useState({ number: i.number || "", total: i.total || "", currency: i.currency || "PHP", dueDate: i.dueDate || "" }), set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const gap = edit && hoursGap(state, { ...i, total: +f.total || 0, currency: f.currency }, fx.rate);
    const save = () => {
      if (!(+f.total > 0)) return toast("Enter the amount on the invoice.", "error");
      if (!f.dueDate || i.payKey && state.trackFrom && f.dueDate < state.trackFrom) return toast(f.dueDate ? "Your records start on " + fmtDate(state.trackFrom, { year: true }) + ". Pick a due date from then on." : "Pick when it's due.", "error");
      if (f.currency === "USD" && !fx.rate) return toast("The dollar rate hasn't loaded yet. Try again in a moment.", "error");
      const p = i.payKey && payByKey(state, i.payKey), patch = {}, total = +f.total;
      actions.saveItem("invoices", { id: i.id, number: f.number.trim(), total, currency: f.currency, dueDate: f.dueDate, updatedAt: Date.now() });
      // Hours that were locked in keep deciding the pay expected; without them the invoice does.
      if (p && !p.received) {
        if (i.status === "sent" && !p.log.sheet && (total !== i.total || f.currency !== (i.currency || "PHP"))) patch.amount = M.r2(f.currency === "USD" ? total * fx.rate : total);
        if (f.dueDate !== p.payDate) patch.payDate = f.dueDate;
        if (Object.keys(patch).length) actions.logPay(p.key, patch);
      }
      toast("Invoice details saved.", "success"); onClose();
    };
    return h(Modal, { open: true, onClose, width: 500, title: i.number || i.file.name, footer: h(F, null, h(Button, { danger: true, onClick: () => setAsk(true), style: { marginRight: "auto" } }, "Delete"), h(Button, { variant: edit ? undefined : "primary", onClick: () => Files.open(i).catch(e => toast(e.message, "error")) }, "Open file"), edit && h(Button, { variant: "primary", onClick: save }, "Save")) },
      h("div", { style: { fontSize: 13, lineHeight: 1.8, display: "flex", flexDirection: "column", gap: 12 } },
        h("div", null, h("div", null, i.file.name), h("div", { className: "lx-muted" }, [i.clientName, !edit && i.total ? cash(i.total, i.currency) : null, "added " + fmtDate(i.issueDate)].filter(Boolean).join(" · "))),
        edit && h("div", { className: "lx-form" },
          h(Field, { label: "Number or name" }, h(Input, { value: f.number, onChange: v => set("number", v) })),
          h(Field, { label: "Payment due" }, h(Input, { type: "date", value: f.dueDate, onChange: v => set("dueDate", v) })),
          h(Field, { label: "Amount on the invoice" }, h(Input, { type: "number", mono: true, min: "0", step: "0.01", value: f.total, onChange: v => set("total", v) })),
          h(Field, { label: "Currency" }, h(Select, { value: f.currency, onChange: v => set("currency", v), options: CURRENCIES }))),
        gap && h("div", { className: "lx-note lx-row lx-wrap", style: { justifyContent: "space-between" } }, h("span", null, "Your hours come to " + cash(gap.total, gap.currency) + (gap.currency === "USD" && gap.php != null ? ", about " + fmtMoney(gap.php) : "") + "."), h(Button, { size: "sm", onClick: () => setF(x => ({ ...x, total: gap.total, currency: gap.currency })) }, "Use " + cash(gap.total, gap.currency))),
        !i.file.path && h("div", { className: "lx-note" }, "Only on the device it was added from. It uploads by itself once storage is reachable.")),
      h(ConfirmDialog, { open: ask, onClose: () => setAsk(false), danger: true, title: "Delete this file?", body: i.file.name + " is removed for good.", confirmLabel: "Delete file", onConfirm: () => Files.remove(i).then(() => { actions.deleteItem("invoices", i.id); toast("File deleted.", "success"); onClose(); }, e => toast("Couldn't delete the file: " + e.message, "error")) }));
  }
  function DocumentModal({ invoice, pay, create, onClose }) {
    const { state } = useStore();
    if (invoice && invoice.kind === "uploaded") return h(UploadedModal, { i: state.invoices.find(x => x.id === invoice.id) || invoice, onClose });
    return invoice || create ? h(InvoiceEditor, { invoice, pay, onClose }) : h(UploadModal, { pay, onClose });
  }

  const STATUS = { draft: ["muted", "Draft"], sent: ["accent", "Sent"], paid: ["up", "Paid"] };
  function InvoicesScreen() {
    const { state, actions } = useStore(), toast = useToast(), today = todayISO();
    const [doc, setDoc] = useState(null), [tab, setTab] = useState("all"), [del, setDel] = useState(null), [got, setGot] = useState(null);
    const waiting = useMemo(() => M.periodsFor(state, state.trackFrom || M.addDays(today, -31), M.addDays(today, 45)).filter(p => p.sendDate && !p.received && !p.sent && p.sendDate <= M.addDays(today, 14) && !(p.source.startDate && p.sendDate < p.source.startDate) && !state.invoices.some(i => i.payKey === p.key)).sort((a, b) => a.sendDate.localeCompare(b.sendDate)), [state, today]);
    const late = i => i.status === "sent" && i.docType === "invoice" && i.dueDate < today;
    const list = state.invoices.filter(i => tab === "all" || (tab === "late" ? late(i) : i.status === tab)).sort((a, b) => (b.issueDate || "").localeCompare(a.issueDate || ""));
    const fx = useFx(), unpaid = M.sum(state.invoices.filter(i => i.status === "sent" && i.docType === "invoice"), i => i.currency === "USD" ? i.total * fx.rate : i.total), usd = state.invoices.some(i => i.status === "sent" && i.docType === "invoice" && i.currency === "USD");
    const next = i => {
      const s = i.status === "draft" ? "sent" : i.status === "sent" ? "paid" : "sent", p = i.payKey && payByKey(state, i.payKey);
      // A payday's invoice is paid when the money is recorded, and the other way round.
      if (p && s === "paid" && !p.received) return setGot(p);
      if (p && i.status === "paid" && p.received) { actions.unreceivePay(p.key); return toast("Pay marked as not received."); }
      actions.saveItem("invoices", { id: i.id, status: s });
      if (p && s === "sent" && !isLocked(p)) actions.logPay(p.key, sentPatch(state, p, fx.rate, i));
    };
    return h("div", { className: "lx" },
      h("section", { className: "lx-card lx-pad lx-row lx-wrap", style: { justifyContent: "space-between", alignItems: "flex-end" } }, h("div", null, h("div", { className: "lx-small lx-muted" }, "Waiting for payment"), h("div", { className: "lx-big" }, h(Roll, { value: unpaid })), usd && h("div", { className: "lx-small lx-muted" }, "Dollar invoices counted at \u20B1" + (fx.rate + 1e-6).toFixed(2))), h("div", { className: "lx-row lx-wrap" }, h(Button, { icon: ICONS.upload, onClick: () => setDoc({}) }, "Upload file"), h(Button, { variant: "primary", icon: ICONS.plus, onClick: () => setDoc({ create: true }) }, "Create invoice"))),
      waiting.length > 0 && h("section", { className: "lx-card" }, h("div", { className: "lx-pad", style: { borderBottom: "1px solid var(--border)" } }, h("h2", { className: "lx-h" }, "To send")),
        waiting.map(p => h("div", { key: p.key, className: "lx-line" }, h(DateBox, { date: p.sendDate }), h("span", { className: "lx-dot", style: { background: p.source.color } }), h("div", { className: "lx-grow" }, h("strong", null, p.source.name + " " + p.docKind), h("div", { className: "lx-small lx-muted" }, fmtDate(p.covFrom) + " – " + fmtDate(p.covTo) + " · " + fmtMoney(p.amount), p.sendDate < today && h("span", { style: { color: "var(--down)", fontWeight: 600 } }, " · late"))), p.docKind === "invoice" && h(Button, { size: "sm", onClick: () => setDoc({ pay: p, create: true }) }, "Create"), h(Button, { size: "sm", icon: ICONS.upload, onClick: () => setDoc({ pay: p }) }, "Upload")))),
      h("section", { className: "lx-card" }, h("div", { className: "lx-row lx-wrap lx-pad", style: { borderBottom: "1px solid var(--border)" } }, [["all", "All"], ["draft", "Drafts"], ["sent", "Sent"], ["late", "Overdue"], ["paid", "Paid"]].map(x => h("button", { key: x[0], type: "button", className: "lx-chip", "aria-pressed": tab === x[0], onClick: () => setTab(x[0]) }, x[1]))),
        list.length ? h("div", { className: "lx-scroll" }, h("table", { className: "lx-table" }, h("thead", null, h("tr", null, ["Number", "Client", "Issued", "Due"].map(x => h("th", { key: x }, x)), h("th", { className: "r" }, "Amount"), h("th", null, "Status"), h("th", null))),
          h("tbody", null, list.map(i => h("tr", { key: i.id }, h("td", null, h("button", { type: "button", className: "lx-linkbtn", style: { fontWeight: 600 }, onClick: () => setDoc({ invoice: i }) }, i.number || i.file && i.file.name || "Untitled"), h("div", { className: "lx-small lx-muted" }, i.docType === "timesheet" ? "Timesheet file" : i.kind === "uploaded" ? "Uploaded file" : "Made here")), h("td", null, i.clientName || "—"), h("td", { className: "lx-num" }, fmtDate(i.issueDate)), h("td", { className: "lx-num" }, i.docType === "timesheet" ? "—" : fmtDate(i.dueDate)), h("td", { className: "r lx-num" }, i.total ? cash(i.total, i.currency) : "—", (g => g && h("div", { className: "lx-small", style: { color: "var(--warn, var(--down))" } }, "Your hours: " + cash(g.total, g.currency)))(hoursGap(state, i, fx.rate))),
            h("td", null, late(i) ? h(Chip, { tone: "down" }, "Overdue") : h(Chip, { tone: STATUS[i.status][0] }, STATUS[i.status][1])),
            h("td", { className: "r" }, h("div", { className: "lx-row", style: { gap: 6, justifyContent: "flex-end" } }, !(i.docType === "timesheet" && i.status !== "draft") && h(Button, { size: "sm", onClick: () => next(i) }, i.status === "draft" ? "Mark sent" : i.status === "sent" ? "Mark paid" : "Mark unpaid"), i.kind === "created" && h(IconBtn, { icon: ICONS.trash, title: "Delete invoice", onClick: () => setDel(i) }))))))))
          : h(Empty, { icon: ICONS.report, title: tab === "all" ? "No invoices yet" : "Nothing here", body: tab === "all" ? "Upload one you already have, or create one from a payday." : null, padding: 40 })),
      got && h(ReceiveModal, { pay: got, onClose: () => setGot(null) }), doc && h(DocumentModal, { ...doc, onClose: () => setDoc(null) }),
      h(ConfirmDialog, { open: !!del, onClose: () => setDel(null), danger: true, title: "Delete invoice " + (del && del.number) + "?", body: "This can't be undone.", confirmLabel: "Delete invoice", onConfirm: () => { actions.deleteItem("invoices", del.id); toast("Invoice deleted.", "success"); } }));
  }
  Object.assign(window, { printPage, InvoicesScreen, DocumentModal, BusinessFields, invoiceHTML, invoiceTotals: totals });
})();
