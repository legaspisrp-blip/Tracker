// ============================================================================
// supabase-sync.js — Supabase auth + data sync
// Uses the legacy eyJ... anon key for proper auth support.
// ============================================================================

(function () {
  let _client = null;

  function isSupabaseEnabled() {
    return !!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY && window.supabase);
  }

  function initSupabase() {
    if (_client) return _client;
    if (!isSupabaseEnabled()) return null;
    try {
      _client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "implicit",
          storage: window.localStorage
        }
      });
    } catch(e) {
      console.warn("Supabase init failed:", e);
      return null;
    }
    return _client;
  }

  async function sbSignUp(email, password) {
    const c = initSupabase();
    if (!c) return { error: { message: "Supabase not configured." } };
    return await c.auth.signUp({ email, password });
  }

  async function sbSignIn(email, password) {
    const c = initSupabase();
    if (!c) return { error: { message: "Supabase not configured." } };
    return await c.auth.signInWithPassword({ email, password });
  }

  async function sbSignInWithMagicLink(email) {
    const c = initSupabase();
    if (!c) return { error: { message: "Supabase not configured." } };
    return await c.auth.signInWithOtp({ email });
  }

  async function sbSignOut() {
    const c = initSupabase();
    if (!c) return { error: null };
    return await c.auth.signOut();
  }

  // getSession() renews an expired token on its own. Reading the token out of
  // localStorage by hand treated every hour-old session as signed out.
  async function sbGetSession() {
    const c = initSupabase();
    if (!c) return null;
    const { data, error } = await c.auth.getSession();
    if (error) console.warn("getSession:", error.message);
    return data?.session || null;
  }

  function sbOnAuthChange(cb) {
    const c = initSupabase();
    if (!c) return () => {};
    try {
      const { data: { subscription } } = c.auth.onAuthStateChange((_event, session) => {
        // supabase-js holds its auth lock while this callback runs. Any query made
        // here waits for that lock and freezes all later requests, so step out first.
        setTimeout(() => { try { cb(session); } catch(e) { console.warn("auth change cb error:", e); } }, 0);
      });
      return () => { try { subscription?.unsubscribe(); } catch(e) {} };
    } catch(e) {
      console.warn("onAuthChange error:", e);
      return () => {};
    }
  }

  // ---- user_data row. These throw on failure: "could not read" must never be
  // mistaken for "nothing saved yet", or a blank device would overwrite the cloud.
  const must = ({ data, error, status }) => {
    if (error) { const e = new Error(error.message || "Request failed"); e.code = error.code; e.status = status; throw e; }
    return data;
  };
  async function sbHead(uid) {
    const d = must(await initSupabase().from("user_data").select("updated_at").eq("user_id", uid).maybeSingle());
    return d ? d.updated_at : null;
  }
  async function sbFetchRow(uid) {
    return must(await initSupabase().from("user_data").select("data, updated_at").eq("user_id", uid).maybeSingle());
  }
  // Writes only if the row is still the version we last saw. Returns the new
  // updated_at, or null when another device saved first.
  async function sbWriteRow(uid, data, seen) {
    const t = initSupabase().from("user_data"), row = { data, updated_at: new Date().toISOString() };
    if (seen) {
      const d = must(await t.update(row).eq("user_id", uid).eq("updated_at", seen).select("updated_at"));
      return d.length ? d[0].updated_at : null;
    }
    const r = await t.insert({ user_id: uid, ...row }).select("updated_at");
    if (r.error && r.error.code === "23505") return null;
    return must(r)[0].updated_at;
  }

  // ---- Files (invoices, timesheets) in the private "documents" bucket
  const BUCKET = "documents";
  async function sbUploadFile(uid, id, file) {
    const safe = file.name.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80);
    const path = uid + "/" + id + "/" + safe;
    must(await initSupabase().storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type || "application/octet-stream" }));
    return path;
  }
  async function sbFileUrl(path) {
    return must(await initSupabase().storage.from(BUCKET).createSignedUrl(path, 300)).signedUrl;
  }
  async function sbRemoveFile(path) { must(await initSupabase().storage.from(BUCKET).remove([path])); }

  async function sbGetUserRole(email) {
    const c = initSupabase();
    if (!c) return "owner";
    try {
      const { data } = await c.from("user_roles").select("role").eq("email", email).maybeSingle();
      return data?.role || "owner";
    } catch(e) { return "owner"; }
  }

  async function sbAddUserRole(email, role, addedBy) {
    const c = initSupabase();
    if (!c) return { error: { message: "no client" } };
    return await c.from("user_roles").upsert({ email, role, added_by: addedBy }, { onConflict: "email" });
  }

  async function sbRemoveUserRole(email) {
    const c = initSupabase();
    if (!c) return { error: { message: "no client" } };
    return await c.from("user_roles").delete().eq("email", email);
  }

  async function sbListUserRoles() {
    const c = initSupabase();
    if (!c) return [];
    try {
      const { data } = await c.from("user_roles").select("*").order("created_at");
      return data || [];
    } catch(e) { return []; }
  }

  Object.assign(window, {
    isSupabaseEnabled, initSupabase,
    sbSignUp, sbSignIn, sbSignInWithMagicLink, sbSignOut,
    sbGetSession, sbOnAuthChange, sbHead, sbFetchRow, sbWriteRow,
    sbUploadFile, sbFileUrl, sbRemoveFile,
    sbGetUserRole, sbAddUserRole, sbRemoveUserRole, sbListUserRoles,
  });
})();
