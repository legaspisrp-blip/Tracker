// ============================================================================
// reminders.js — Bell, browser notifications, daily email, calendar file,
// plus the Settings panels for reminders, invoice details and plan import
// ============================================================================
(function () {
  const h = React.createElement, F = React.Fragment, M = Money;
  const NOTIFIED = "ledger:notified";
  const cfgOf = state => ({ ...M.REMINDER_DEFAULTS, ...state.settings.reminders });
  const COLOR = r => r.daysOut < 0 ? "var(--down)" : r.daysOut <= 1 ? "var(--warn)" : "var(--accent)";
  function useReminders() {
    const { state } = useStore(), [day, setDay] = useState(todayISO());
    useEffect(() => { const t = setInterval(() => setDay(todayISO()), 60000); return () => clearInterval(t); }, []);
    return useMemo(() => M.reminders(state, day), [state, day]);
  }
  async function emailDigest(state, list) {
    const to = cfgOf(state).email || window.OWNER_EMAIL;
    if (!window.emailjs || !window.EMAILJS_SERVICE_ID) throw new Error("EmailJS isn't set up in emailjs-config.js.");
    // Same template as the assistant report, so no new EmailJS template is needed.
    await emailjs.send(window.EMAILJS_SERVICE_ID, window.EMAILJS_TEMPLATE_ID, { owner_email: to, owner_name: state.session.name || "there", assistant_name: "Ledger reminders", report_content: M.digestText(list), date: new Date().toLocaleDateString("en-PH", { dateStyle: "full" }) }, window.EMAILJS_PUBLIC_KEY);
    return to;
  }
  function downloadICS(state) {
    const x = M.icsFor(state, todayISO(), 12), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([x.text], { type: "text/calendar" })); a.download = "ledger-reminders.ics"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return x.count;
  }

  // Runs while Ledger is open: notifications, daily email, pending uploads.
  function ReminderRunner({ session }) {
    const { state, actions } = useStore(), list = useReminders(), cfg = cfgOf(state), sync = useSyncStatus();
    const busy = useRef(false), today = todayISO();
    useEffect(() => {
      if (!cfg.browser || !("Notification" in window) || Notification.permission !== "granted") return;
      let seen = {}; try { seen = JSON.parse(localStorage.getItem(NOTIFIED)) || {}; } catch (e) {}
      const fresh = list.filter(r => seen[r.id] !== today);
      if (!fresh.length) return;
      localStorage.setItem(NOTIFIED, JSON.stringify(Object.fromEntries(list.map(r => [r.id, today]))));
      const body = fresh.slice(0, 4).map(r => r.title + ", " + r.when).join("\n");
      try { new Notification(fresh.length === 1 ? "Ledger reminder" : "Ledger: " + fresh.length + " reminders", { body, tag: "ledger" }).onclick = () => window.focus(); } catch (e) {}
    }, [list, cfg.browser]); // eslint-disable-line
    useEffect(() => {
      // Wait for sync: another laptop may already have sent today's email.
      if (!cfg.emailDaily || !list.length || busy.current || cfg.lastEmail === today || (session && sync.phase !== "synced")) return;
      busy.current = true;
      emailDigest(state, list).then(() => actions.setSetting("reminders", { ...cfg, lastEmail: today }), e => console.warn("Reminder email failed", e));
    }, [list, sync.phase, cfg.emailDaily]); // eslint-disable-line
    useEffect(() => { if (sync.phase === "synced") for (const k of ["invoices", "receipts"]) Files.flush(state[k] || [], (it, file) => actions.saveItem(k, { id: it.id, file })); }, [sync.phase === "synced"]); // eslint-disable-line
    return null;
  }

  function ReminderList({ list, go }) {
    const { state } = useStore(), [send, setSend] = useState(null);
    if (!list.length) return h("div", { className: "lx-pad lx-small lx-muted" }, "Nothing due soon. You're clear.");
    return h(React.Fragment, null, list.map(r => h("div", { key: r.id, className: "lx-line" },
      h("span", { className: "lx-dot", style: { background: COLOR(r) } }),
      h("button", { type: "button", className: "lx-linkbtn lx-grow", onClick: () => go(r) }, h("div", { style: { fontWeight: 600, fontSize: 13 } }, r.title), h("div", { className: "lx-small lx-muted" }, h("span", { style: { color: COLOR(r), fontWeight: 600 } }, r.when), " · " + r.detail)),
      r.kind === "send" && h(Button, { size: "sm", onClick: () => { const p = payByKey(state, r.key); if (p) setSend(p); } }, "Sent"))), send && ReactDOM.createPortal(h("div", { className: "lx over-all" }, h(SendModal, { pay: send, onClose: () => setSend(null) })), document.body));
  }
  function ReminderBell({ setActive }) {
    const list = useReminders(), [open, setOpen] = useState(false), box = useRef(null);
    useEffect(() => {
      if (!open) return;
      const out = e => { if (!box.current.contains(e.target) && !e.target.closest(".over-all")) setOpen(false); }, key = e => e.key === "Escape" && setOpen(false);
      document.addEventListener("pointerdown", out); document.addEventListener("keydown", key);
      return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
    }, [open]);
    return h("div", { ref: box, style: { position: "relative" } },
      h("button", { type: "button", className: "lx-tap", "aria-expanded": open, "aria-label": list.length + " reminders", onClick: () => setOpen(x => !x) }, h(Glyph, { d: ICONS.bell, size: 14 }), h("span", { className: "hide-sm" }, "Reminders"), list.length > 0 && h("span", { className: "lx-badge" }, list.length)),
      open && h("div", { className: "lx-pop", role: "dialog", "aria-label": "Reminders" }, h(ReminderList, { list, go: r => { setOpen(false); setActive(r.screen, r); } }), h("div", { className: "lx-pad", style: { borderTop: "1px solid var(--border)" } }, h(Button, { size: "sm", onClick: () => { setOpen(false); setActive("settings", { section: "reminders" }); } }, "Reminder settings"))));
  }
  function NeedsAttention({ setActive }) {
    const { state } = useStore(), list = useReminders();
    if (!state.incomeSources.length && !list.length) return null;
    return h("section", { className: "lx-card lx" , style: { padding: 0, gap: 0 } }, h("div", { className: "lx-row lx-pad", style: { justifyContent: "space-between", borderBottom: "1px solid var(--border)" } }, h("h2", { className: "lx-h" }, "Needs your attention"), h("span", { className: "lx-small lx-muted" }, list.length ? list.length + (list.length === 1 ? " item" : " items") : "")), h(ReminderList, { list: list.slice(0, 6), go: r => setActive(r.screen, r) }));
  }

  function RemindersSection() {
    const { state, actions } = useStore(), toast = useToast(), list = useReminders(), cfg = cfgOf(state), [busy, setBusy] = useState(false);
    const set = p => actions.setSetting("reminders", { ...cfg, ...p });
    const num = (label, k) => h(Field, { label }, h(Input, { type: "number", min: 0, max: 60, value: cfg[k], onChange: v => set({ [k]: Math.max(0, Math.min(60, +v || 0)) }) }));
    const allow = async on => {
      if (!on) return set({ browser: false });
      if (!("Notification" in window)) return toast("This browser doesn't support notifications.", "error");
      const p = await Notification.requestPermission();
      if (p !== "granted") return toast("Notifications are blocked. Allow them for this site in your browser settings.", "error");
      set({ browser: true });
    };
    const send = async () => { setBusy(true); try { toast("Email sent to " + await emailDigest(state, list) + ".", "success"); } catch (e) { toast("Email failed: " + (e.text || e.message), "error"); } setBusy(false); };
    return h(Panel, { title: "Reminders" }, h("div", { className: "lx", style: { padding: 16, gap: 18, maxWidth: 620 } },
      h("div", { className: "lx-three" }, num("Invoices: days ahead", "sendLead"), num("Bills: days ahead", "billLead"), num("Tax: days ahead", "taxLead")),
      h("div", null, h("h3", { className: "lx-h", style: { fontSize: 14, marginBottom: 6 } }, "On your calendar"), h("div", { className: "lx-small lx-muted", style: { marginBottom: 10 } }, "The only kind that reaches you with Ledger closed. Import the file into Google or Apple Calendar: a year of send dates, paydays, bills and BIR deadlines, each with an alert at 9 AM the day before and 8 AM on the day. Importing again after a change updates most calendars instead of doubling them."), h(Button, { variant: "primary", icon: ICONS.calendar, onClick: () => toast(downloadICS(state) + " reminders saved to ledger-reminders.ics.", "success") }, "Download calendar file")),
      h("div", null, h("h3", { className: "lx-h", style: { fontSize: 14, marginBottom: 6 } }, "While Ledger is open"),
        h("label", { className: "lx-row", style: { fontSize: 13, padding: "4px 0" } }, h("input", { type: "checkbox", checked: cfg.browser, onChange: e => allow(e.target.checked) }), "Show browser notifications"),
        h("label", { className: "lx-row", style: { fontSize: 13, padding: "4px 0" } }, h("input", { type: "checkbox", checked: cfg.emailDaily, onChange: e => set({ emailDaily: e.target.checked }) }), "Email me once a day, the first time I open Ledger")),
      h("div", { className: "lx-row lx-wrap", style: { alignItems: "flex-end" } }, h("div", { className: "lx-grow", style: { minWidth: 220 } }, h(Field, { label: "Email reminders to", hint: "Your EmailJS template must use {{owner_email}} as its To address" }, h(Input, { type: "email", value: cfg.email, onChange: v => set({ email: v }), placeholder: window.OWNER_EMAIL }))), h(Button, { disabled: busy, onClick: send }, busy ? "Sending…" : "Send one now"))));
  }
  function BusinessSection() {
    const { state, actions } = useStore();
    return h(Panel, { title: "Invoice details" }, h("div", { style: { padding: 16, maxWidth: 620 } }, h(BusinessFields, { value: state.business, set: (k, v) => actions.patchSection("business", { [k]: v }) })));
  }

  function ImportPlanButton() {
    const { state, actions } = useStore(), toast = useToast(), [plan, setPlan] = useState(null), [fix, setFix] = useState(null), input = useRef(null);
    const read = e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      f.text().then(t => { const p = JSON.parse(t); if (p.ledgerFix) return setFix(p); if (!p.ledgerPlan) throw 0; setPlan(p); }).catch(() => toast("That isn't a Ledger plan file.", "error"));
    };
    const { computed } = useStore(), sync = useSyncStatus(), has = !computed.isEmpty;
    // A fresh start replaces the cloud copy too, so the backup must hold everything in it.
    const ready = !window.LEDGER_UID || sync.phase === "synced";
    const run = mode => {
      if (mode === "fresh" && has) {
        downloadBackup(state); actions.backupNow();
        try { localStorage.setItem(PREMERGE_KEY, JSON.stringify({ at: Date.now(), state })); } catch (e) { console.warn("Ledger: no room for a local copy", e); }
      }
      actions.importPlan(plan, mode); toast(mode === "fresh" && has ? "Started fresh. Your old records are in the backup that just downloaded." : "Plan loaded.", "success"); setPlan(null);
    };
    const n = (x, one, many) => x + " " + (x === 1 ? one : many);
    return h(F, null, h("input", { ref: input, type: "file", accept: ".json,application/json", onChange: read, style: { display: "none" }, "data-plan": true }), h(Button, { icon: ICONS.upload, onClick: () => input.current.click() }, "Load plan file"),
      fix && h(FixModal, { fix, ready, onClose: () => setFix(null) }),
      plan && h(Modal, { open: true, width: 600, onClose: () => setPlan(null), title: "Load " + (plan.name || "plan"), footer: h(F, null, h(Button, { variant: "ghost", onClick: () => setPlan(null) }, "Cancel"), has ? h(F, null, h(Button, { onClick: () => run("replace") }, "Keep my records"), h(Button, { variant: "primary", disabled: !ready, onClick: () => run("fresh") }, "Clear and start fresh")) : h(Button, { variant: "primary", onClick: () => run("replace") }, "Load plan")) },
        h("div", { style: { fontSize: 14, lineHeight: 1.6, textAlign: "left" } }, "Brings in ", plan.incomeSources.length, " income sources, ", plan.recurring.length, " monthly bills, ", plan.debts.length, " loans and ", plan.goals.length, " savings goals.",
          has && h(F, null,
            h("p", null, h("strong", null, "Clear and start fresh"), " removes everything recorded now, on every device: ", [n(state.transactions.length, "transaction", "transactions"), n(state.debts.length, "loan", "loans"), n(state.creditAccounts.length, "credit account", "credit accounts"), n(state.cashAccounts.length, "cash account", "cash accounts"), n(state.invoices.length, "invoice", "invoices"), n((state.receipts || []).length, "receipt", "receipts")].join(", "), ", plus timesheets, pay rates, bills, budgets and goals. A backup downloads first. Your settings and invoice details stay."),
            h("p", null, h("strong", null, "Keep my records"), " only swaps your monthly bills and loans for the ones in the file."),
            !ready && h("div", { className: "lx-note bad" }, "Waiting for this laptop to sync, so the backup includes everything. If it stays stuck, tap the sync button at the top.")))));
  }
  function downloadBackup(state) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = "ledger-backup-" + todayISO() + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function BackupCard() {
    const { actions } = useStore(), toast = useToast(), [ask, setAsk] = useState(false);
    let b = null; try { b = JSON.parse(localStorage.getItem(PREMERGE_KEY)); } catch (e) {}
    return h("div", { className: "lx", style: { padding: "0 0 4px", gap: 12 } }, h("div", { className: "lx-row lx-wrap" }, h(ImportPlanButton, null), h("span", { className: "lx-small lx-muted" }, "Sources, bills and loans from a sheet")),
      b && h("div", { className: "lx-note" }, "An older copy of this device's data, from " + new Date(b.at).toLocaleString("en-PH") + ". ", h(Button, { size: "sm", onClick: () => setAsk(true) }, "Restore it")),
      h(ConfirmDialog, { open: ask, onClose: () => setAsk(false), danger: true, title: "Restore the older copy?", body: "It replaces what you see now, here and in the cloud. Download a backup first if you're unsure.", confirmLabel: "Restore older copy", onConfirm: () => { actions.importState(b.state); toast("Older copy restored.", "success"); } }));
  }
  Object.assign(window, { ReminderRunner, ReminderBell, NeedsAttention, RemindersSection, BusinessSection, ImportPlanButton, BackupCard, downloadBackup });
})();
