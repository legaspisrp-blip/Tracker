// ============================================================================
// cloud-bridge.js — Keeps this device and the user's Supabase row in step.
//
// Each device remembers the last copy it and the cloud agreed on (the "base").
//   - Nothing is uploaded until the cloud copy has been read successfully.
//   - Changes made on two devices are merged item by item (sync-merge.js).
//   - A write only succeeds if the row has not moved since it was read.
// ============================================================================
const BASE_KEY = "ledger:sync-base:v1";
const PREMERGE_KEY = "ledger:before-merge";

const syncStatus = {
  value: { phase: "idle", at: null, error: null }, subs: new Set(), retry: () => {},
  set(v) { this.value = { ...this.value, ...v }; this.subs.forEach(f => f(this.value)); }
};
function useSyncStatus() {
  const [v, setV] = React.useState(syncStatus.value);
  React.useEffect(() => { syncStatus.subs.add(setV); setV(syncStatus.value); return () => syncStatus.subs.delete(setV); }, []);
  return v;
}
function explainSyncError(e) {
  const m = String(e && e.message || e);
  if (!navigator.onLine) return "You're offline. Changes are kept on this device and will sync when you reconnect.";
  if (/failed to fetch|networkerror|load failed/i.test(m)) return "Can't reach Supabase. Free projects pause after about a week without use: open supabase.com/dashboard and press Restore.";
  if (e.code === "42P01" || e.code === "PGRST205") return "The user_data table is missing. Run supabase-schema.sql once in the Supabase SQL editor.";
  if (e.code === "42501") return "Supabase refused the save (row-level security). Run supabase-schema.sql in the SQL editor.";
  if (e.status === 401 || /jwt/i.test(m)) return "Your sign-in expired. Sign out and sign in again.";
  return m;
}
function readBase(uid) {
  try { const b = JSON.parse(localStorage.getItem(BASE_KEY)); return b && b.uid === uid ? b : null; } catch (e) { return null; }
}
function baseOwner() { try { return JSON.parse(localStorage.getItem(BASE_KEY)).uid; } catch (e) { return null; } }

function CloudSync({ session }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const uid = session.user.id;
  const live = React.useRef(state);
  live.current = state;
  const eng = React.useRef({ base: undefined, busy: false, again: false, timer: null, dead: false }).current;

  const sync = React.useCallback(async () => {
    if (eng.dead) return;
    if (eng.busy) { eng.again = true; return; }
    eng.busy = true;
    clearTimeout(eng.timer);
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        if (eng.base === undefined) eng.base = readBase(uid);
        const base = eng.base;
        const local = () => SyncMerge.shared(live.current);
        const head = await sbHead(uid);
        if (eng.dead) return;
        if (base && head === base.at && SyncMerge.same(local(), base.data)) break; // nothing new either side
        syncStatus.set({ phase: "saving" });

        let next, seen = head;
        if (base && head === base.at) next = local();
        else {
          const row = head ? await sbFetchRow(uid) : null;
          if (eng.dead) return;
          const mine = local(), remote = row && SyncMerge.shared(row.data);
          seen = row ? row.updated_at : null;
          const owner = baseOwner(), foreign = owner && owner !== uid; // someone else used this browser
          if ((foreign || (!base && !SyncMerge.isBlank(mine) && remote)) && !SyncMerge.isBlank(mine))
            localStorage.setItem(PREMERGE_KEY, JSON.stringify({ at: Date.now(), state: live.current }));
          if (foreign) next = remote || SyncMerge.shared(EMPTY_STATE);
          else if (!remote || (SyncMerge.isBlank(remote) && !base)) next = mine;
          else if (SyncMerge.isBlank(mine) && !base) next = remote;
          else {
            next = SyncMerge.merge(base && base.data, mine, remote);
            if (!base && !SyncMerge.same(next, remote)) toast("Combined this device's data with the cloud copy. The old copy is in Settings → Data.", "success");
          }
          if (!SyncMerge.same(next, mine)) actions.importState(next);
          if (remote && SyncMerge.same(next, remote)) { remember(next, seen); break; }
        }
        const at = await sbWriteRow(uid, next, seen);
        if (at) { remember(next, at); break; }
        // Another device saved between our read and write: go round and merge.
      }
      syncStatus.set({ phase: "synced", at: Date.now(), error: null });
    } catch (e) {
      console.warn("Ledger sync:", e);
      syncStatus.set({ phase: "error", error: explainSyncError(e) });
    } finally {
      eng.busy = false;
      if (eng.again && !eng.dead) { eng.again = false; eng.timer = setTimeout(sync, 300); }
    }
    function remember(data, at) {
      eng.base = { uid, at, data };
      try { localStorage.setItem(BASE_KEY, JSON.stringify(eng.base)); } catch (e) { console.warn("Ledger: could not store sync base", e); }
    }
  }, [uid]); // eslint-disable-line

  React.useEffect(() => {
    eng.dead = false;
    syncStatus.retry = sync;
    sync();
    const onShow = () => sync(); // coming back pulls; leaving pushes
    const onStorage = ev => {    // another tab of this browser
      if (ev.key === BASE_KEY) eng.base = readBase(uid);
      if (ev.key === LS_KEY && ev.newValue) {
        try { const s = JSON.parse(ev.newValue); if (!SyncMerge.same(s, live.current)) actions.importState(s); } catch (e) {}
      }
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    window.addEventListener("online", onShow);
    window.addEventListener("storage", onStorage);
    const poll = setInterval(() => { if (!document.hidden) sync(); }, 30000);
    return () => {
      eng.dead = true; clearTimeout(eng.timer); clearInterval(poll);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
      window.removeEventListener("online", onShow);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]); // eslint-disable-line

  React.useEffect(() => {
    if (!eng.base) return; // first read has not finished yet
    if (SyncMerge.same(SyncMerge.shared(state), eng.base.data)) return;
    syncStatus.set({ phase: "saving" });
    clearTimeout(eng.timer);
    eng.timer = setTimeout(sync, 900);
  }, [state]); // eslint-disable-line

  return null;
}

// ----------------------------------------------------------------------------
// AuthScreen
// ----------------------------------------------------------------------------
function AuthScreen({ onSignedIn }) {
  const [mode, setMode] = React.useState("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState(null);
  const toast = useToast();

  const handleSubmit = async e => {
    e?.preventDefault();
    if (!email) { setMsg({ kind: "error", text: "Enter your email." }); return; }
    if (mode !== "magic" && !password) { setMsg({ kind: "error", text: "Enter a password." }); return; }
    setBusy(true); setMsg(null);
    let result;
    if (mode === "signup") result = await sbSignUp(email, password);
    else if (mode === "magic") result = await sbSignInWithMagicLink(email);
    else result = await sbSignIn(email, password);
    setBusy(false);
    if (result.error) { setMsg({ kind: "error", text: result.error.message }); return; }
    if (mode === "signup") {
      setMsg({ kind: "ok", text: "Account created. Check your email if confirmation is enabled, then sign in." });
      setMode("signin"); return;
    }
    if (mode === "magic") {
      setMsg({ kind: "ok", text: "Magic-link sent. Click the link from this browser." }); return;
    }
    toast("Signed in.", "success");
    onSignedIn?.();
  };

  return /*#__PURE__*/React.createElement("div", {
    style: { minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-ui)", display: "flex", alignItems: "stretch" }
  },
    /*#__PURE__*/React.createElement("div", {
      style: { flex: "0 0 44%", padding: "56px", background: "var(--panel-alt)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", justifyContent: "space-between", position: "relative", overflow: "hidden" }
    },
      /*#__PURE__*/React.createElement("svg", { style: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity: 0.6 }, "aria-hidden": true },
        /*#__PURE__*/React.createElement("defs", null,
          /*#__PURE__*/React.createElement("pattern", { id: "auth-grid", x: "0", y: "0", width: "40", height: "40", patternUnits: "userSpaceOnUse" },
            /*#__PURE__*/React.createElement("path", { d: "M 40 0 L 0 0 0 40", fill: "none", stroke: "var(--grid)", strokeWidth: "1" })
          )
        ),
        /*#__PURE__*/React.createElement("rect", { width: "100%", height: "100%", fill: "url(#auth-grid)" })
      ),
      /*#__PURE__*/React.createElement("div", { style: { position: "relative", display: "flex", alignItems: "center", gap: 12 } },
        /*#__PURE__*/React.createElement("div", { style: { width: 36, height: 36, background: "var(--text)", color: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-num)", fontWeight: 700, fontSize: 20, borderRadius: "var(--radius)" } }, "\u20B1"),
        /*#__PURE__*/React.createElement("div", { style: { display: "flex", flexDirection: "column", lineHeight: 1.1 } },
          /*#__PURE__*/React.createElement("span", { style: { fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 22, letterSpacing: "var(--tracking)" } }, "Ledger"),
          /*#__PURE__*/React.createElement("span", { style: { fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--muted)", letterSpacing: "0.12em", textTransform: "uppercase" } }, "Cloud-synced \xB7 Supabase")
        )
      ),
      /*#__PURE__*/React.createElement("div", { style: { position: "relative" } },
        /*#__PURE__*/React.createElement("h1", { style: { margin: 0, fontFamily: "var(--font-display)", fontSize: 40, fontWeight: "var(--display-weight)", letterSpacing: "var(--tracking)", lineHeight: 1.05, maxWidth: 460 } }, "Your money, in one place. Now on every device."),
        /*#__PURE__*/React.createElement("p", { style: { margin: "20px 0 0", maxWidth: 460, fontSize: 13.5, lineHeight: 1.6, color: "var(--muted)" } }, "Sign up once. Your transactions, debts, budgets, and forecasts sync to your private Supabase database. Same data on laptop, phone, and tablet.")
      ),
      /*#__PURE__*/React.createElement("div", { style: { position: "relative", fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--faint)", letterSpacing: "0.06em" } }, "ROW-LEVEL SECURITY \xB7 YOUR DATA IS YOURS ONLY")
    ),
    /*#__PURE__*/React.createElement("form", {
      onSubmit: handleSubmit,
      style: { flex: 1, padding: "56px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 22, maxWidth: 520, margin: "0 auto", width: "100%" }
    },
      /*#__PURE__*/React.createElement("div", null,
        /*#__PURE__*/React.createElement("div", { style: { fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 } },
          mode === "signup" ? "Create account" : mode === "magic" ? "Magic link" : "Sign in"
        ),
        /*#__PURE__*/React.createElement("h2", { style: { margin: "6px 0 0", fontFamily: "var(--font-display)", fontSize: 28, fontWeight: "var(--display-weight)", letterSpacing: "var(--tracking)", lineHeight: 1.1 } },
          mode === "signup" ? "Welcome to Ledger." : "Welcome back."
        )
      ),
      /*#__PURE__*/React.createElement("div", { style: { display: "flex", gap: 1, background: "var(--border)", padding: 1, borderRadius: "var(--radius)" } },
        [{ id: "signin", label: "Sign in" }, { id: "signup", label: "Create account" }, { id: "magic", label: "Magic link" }].map(opt =>
          /*#__PURE__*/React.createElement("button", {
            key: opt.id, type: "button",
            onClick: () => { setMode(opt.id); setMsg(null); },
            style: { all: "unset", cursor: "pointer", flex: 1, padding: "8px", textAlign: "center", background: mode === opt.id ? "var(--panel)" : "transparent", color: mode === opt.id ? "var(--text)" : "var(--muted)", fontSize: 12, fontWeight: 600, borderRadius: "var(--radius)" }
          }, opt.label)
        )
      ),
      /*#__PURE__*/React.createElement(Field, { label: "Email", required: true },
        /*#__PURE__*/React.createElement(Input, { type: "email", value: email, onChange: setEmail, placeholder: "you@email.com", autoFocus: true })
      ),
      mode !== "magic" && /*#__PURE__*/React.createElement(Field, { label: "Password", required: true, hint: mode === "signup" ? "Minimum 6 characters" : "" },
        /*#__PURE__*/React.createElement(Input, { type: "password", value: password, onChange: setPassword, placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" })
      ),
      msg && /*#__PURE__*/React.createElement("div", {
        style: { padding: "9px 12px", background: msg.kind === "error" ? "color-mix(in oklch, var(--down), transparent 88%)" : "var(--accent-soft)", border: "1px solid " + (msg.kind === "error" ? "var(--down)" : "var(--accent)"), color: msg.kind === "error" ? "var(--down)" : "var(--accent)", fontSize: 12, lineHeight: 1.5, borderRadius: "var(--radius)" }
      }, msg.text),
      /*#__PURE__*/React.createElement(Button, { type: "submit", variant: "primary", size: "lg", disabled: busy, style: { justifyContent: "center", padding: "12px 18px" } },
        busy ? "Working\u2026" : mode === "signup" ? "Create my account" : mode === "magic" ? "Email me a magic link" : "Sign in"
      ),
      /*#__PURE__*/React.createElement("div", { style: { fontSize: 11, color: "var(--muted)", lineHeight: 1.5, padding: "10px 12px", border: "1px dashed var(--border)", borderRadius: "var(--radius)" } },
        /*#__PURE__*/React.createElement("strong", { style: { color: "var(--text)" } }, "Cloud sync via Supabase."),
        " Your data persists across devices. If you forget your password, use the magic-link option."
      )
    )
  );
}

Object.assign(window, { CloudSync, AuthScreen, useSyncStatus, syncStatus, PREMERGE_KEY });
