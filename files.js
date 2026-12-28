// ============================================================================
// files.js — Invoice and timesheet files. Stored in the user's private Supabase
// bucket; kept in this browser (IndexedDB) until an upload succeeds.
// ============================================================================
(function () {
  const MAX = 20 * 1024 * 1024, ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.doc,.docx,.xls,.xlsx,.csv";
  function db(mode, fn) {
    return new Promise((ok, bad) => {
      const r = indexedDB.open("ledger-files", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files");
      r.onerror = () => bad(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction("files", mode), q = fn(t.objectStore("files"));
        t.oncomplete = () => { r.result.close(); ok(q.result); };
        t.onerror = () => { r.result.close(); bad(t.error); };
      };
    });
  }
  const put = (id, f) => db("readwrite", s => s.put(f, id)), get = id => db("readonly", s => s.get(id)), drop = id => db("readwrite", s => s.delete(id));

  function check(file) {
    if (file.size > MAX) return "That file is over 20 MB. Export a smaller PDF and try again.";
    if (!ACCEPT.split(",").some(x => file.name.toLowerCase().endsWith(x))) return "Use a PDF, image, Word, Excel or CSV file.";
    return null;
  }
  async function save(id, file) {
    const meta = { name: file.name, size: file.size, type: file.type, path: null };
    if (window.LEDGER_UID) {
      try { return { ...meta, path: await sbUploadFile(window.LEDGER_UID, id, file) }; }
      catch (e) { meta.error = /bucket not found/i.test(e.message) ? "File storage isn't set up yet. Run supabase-storage.sql in Supabase." : e.message; }
    }
    await put(id, file);
    return meta;
  }
  async function open(item) {
    const w = window.open("", "_blank"); // opened first, or the browser blocks it as a pop-up
    try {
      let url;
      if (item.file.path) url = await sbFileUrl(item.file.path);
      else {
        const f = await get(item.id);
        if (!f) throw new Error("This file is still on the device it was added from. Open Ledger there so it can upload.");
        url = URL.createObjectURL(f); setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      if (w) w.location = url; else window.location = url;
    } catch (e) { if (w) w.close(); throw e; }
  }
  async function remove(item) {
    if (!item.file) return;
    if (item.file.path) await sbRemoveFile(item.file.path); else await drop(item.id);
  }
  // Files added offline, or before the bucket existed.
  async function flush(items, onDone) {
    if (!window.LEDGER_UID) return;
    for (const it of items) {
      if (!it.file || it.file.path) continue;
      const f = await get(it.id).catch(() => null);
      if (!f) continue;
      try { const path = await sbUploadFile(window.LEDGER_UID, it.id, f); onDone(it, { name: it.file.name, size: it.file.size, type: it.file.type, path }); await drop(it.id); }
      catch (e) { return; }
    }
  }
  window.Files = { ACCEPT, check, save, open, remove, flush };
})();
