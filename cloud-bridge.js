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
          const mineAt = mine.startedAt || 0, cloudAt = (remote && remote.startedAt) || 0; // see nextStart in store.js
          const outdated = !!remote && cloudAt > mineAt;
          if ((foreign || outdated || (!base && !SyncMerge.isBlank(mine) && remote)) && !SyncMerge.isBlank(mine))
            localStorage.setItem(PREMERGE_KEY, JSON.stringify({ at: Date.now(), state: live.current }));
          if (foreign) next = remote || SyncMerge.shared(EMPTY_STATE);
          else if (outdated) { next = remote; toast("Ledger was started fresh on another device. This one now matches it; its old copy is in Settings → Data.", "success"); }
          else if (remote && mineAt > cloudAt) next = mine;
          else if (!remote || (SyncMerge.isBlank(remote) && !base)) next = mine;
          else if (SyncMerge.isBlank(mine) && !base) next = remote;
          else {
            next = SyncMerge.merge(base && base.data, mine, remote);
            if (!base && !SyncMerge.same(next, remote)) toast("Combined this device's data with the cloud copy. The old copy is in Settings → Data.", "success");
          }
          if (!SyncMerge.same(next, mine)) actions.importState(next, true);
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
        try { const s = JSON.parse(ev.newValue); if (!SyncMerge.same(s, live.current)) actions.importState(s, true); } catch (e) {}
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
  const [hide, setHide] = React.useState(false);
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

  return React.createElement("div", { className: "auth" },
    React.createElement("div", { className: "auth-w" },
      React.createElement(Wallet, { mood: busy ? "sleepy" : hide ? "shy" : msg && msg.kind === "error" ? "worried" : "happy", size: 300 }),
      React.createElement("h1", null, "Your money, the same on every laptop")),
    React.createElement("form", { onSubmit: handleSubmit, onFocus: e => setHide(e.target.type === "password"), onBlur: () => setHide(false) },
      React.createElement("h2", { style: { margin: 0, font: "700 30px/1.1 var(--font-display)" } }, mode === "signup" ? "Create your Ledger account" : mode === "magic" ? "Get a sign-in link" : "Sign in to Ledger"),
      /*#__PURE__*/React.createElement("div", { style: { display: "flex", gap: 1, background: "var(--border)", padding: 1, borderRadius: "var(--radius)" } },
        [{ id: "signin", label: "Sign in" }, { id: "signup", label: "Create account" }, { id: "magic", label: "Email link" }].map(opt =>
          /*#__PURE__*/React.createElement("button", {
            key: opt.id, type: "button",
            onClick: () => { setMode(opt.id); setMsg(null); },
            style: { all: "unset", cursor: "pointer", flex: 1, padding: "8px", textAlign: "center", background: mode === opt.id ? "var(--panel)" : "transparent", color: mode === opt.id ? "var(--text)" : "var(--muted)", fontSize: 13, fontWeight: 600, borderRadius: "var(--radius)" }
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
        style: { padding: "9px 12px", background: msg.kind === "error" ? "color-mix(in oklch, var(--down), transparent 88%)" : "var(--accent-soft)", border: "1px solid " + (msg.kind === "error" ? "var(--down)" : "var(--accent)"), color: msg.kind === "error" ? "var(--down)" : "var(--accent)", fontSize: 13, lineHeight: 1.5, borderRadius: "var(--radius)" }
      }, msg.text),
      /*#__PURE__*/React.createElement(Button, { type: "submit", variant: "primary", size: "lg", disabled: busy, style: { justifyContent: "center", padding: "12px 18px" } },
        busy ? "Working\u2026" : mode === "signup" ? "Create my account" : mode === "magic" ? "Email me a magic link" : "Sign in"
      ),
      React.createElement("p", { style: { margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 } }, "Use the same email on every device. Forgot your password? Use a sign-in link instead.")
    )
  );
}

Object.assign(window, { CloudSync, AuthScreen, useSyncStatus, syncStatus, PREMERGE_KEY });
