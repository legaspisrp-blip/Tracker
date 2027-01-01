// ============================================================================
// sync-merge.js — Three-way merge between this device, the cloud, and the last
// version both agreed on ("base"). Pure functions, no storage, no network.
//
// Items are matched by id, so adding a bill on one laptop and a payment on
// another keeps both. Running totals (balances, savings, months paid) are
// combined by their change since base rather than overwritten.
// ============================================================================
(function (root) {
  const DEVICE_ONLY = ["session", "lastUpdated", "lastBackup", "version"];
  const RUNNING_TOTALS = ["balance", "saved", "paidMonths"];
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const idList = v => Array.isArray(v) && v.every(x => isObj(x) && x.id != null);

  // Postgres jsonb does not keep key order, so compare with sorted keys.
  function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(x => canon(x === undefined ? null : x)).join(",") + "]";
    if (isObj(v)) return "{" + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
    return JSON.stringify(v === undefined ? null : v);
  }
  const same = (a, b) => canon(a) === canon(b);

  function shared(state) {
    const out = {};
    for (const k of Object.keys(state || {})) if (!DEVICE_ONLY.includes(k)) out[k] = state[k];
    if (out.settings) { out.settings = Object.assign({}, out.settings); delete out.settings.userRole; }
    return out;
  }
  const LISTS = ["transactions", "cashAccounts", "debts", "creditAccounts", "recurring", "goals", "budgets", "expectedIncome", "plannedExpenses", "incomeSources", "invoices", "receipts", "savingsLog", "savingPlans", "transfers", "reconciliations", "timesheets"];
  const isBlank = s => !s || LISTS.every(k => !(s[k] && s[k].length));

  function merge(base, local, remote, hasBase, key) {
    if (same(local, remote)) return local;
    if (hasBase && base !== undefined) {
      if (same(local, base)) return remote;
      if (same(remote, base)) return local;
    }
    if (idList(local) && idList(remote)) return mergeList(idList(base) ? base : [], local, remote, hasBase);
    if (isObj(local) && isObj(remote)) return mergeObj(isObj(base) ? base : {}, local, remote, hasBase);
    if (hasBase && RUNNING_TOTALS.includes(key) && [base, local, remote].every(n => typeof n === "number"))
      return Math.round((local + remote - base) * 1e6) / 1e6;
    if (local === undefined) return remote;
    if (remote === undefined) return local;
    return hasBase ? local : remote;
  }
  // One entry: decide between kept, edited and deleted on either side.
  function mergeEntry(b, l, r, hasBase, key) {
    if (l !== undefined && r !== undefined) return merge(b, l, r, hasBase, key);
    const only = l !== undefined ? l : r;
    if (b === undefined || !hasBase) return only;
    return same(only, b) ? undefined : only; // deleted elsewhere, unless edited here
  }
  function mergeObj(base, local, remote, hasBase) {
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = mergeEntry(base[k], local[k], remote[k], hasBase, k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  function mergeList(base, local, remote, hasBase) {
    const map = l => new Map(l.map(x => [x.id, x]));
    const B = map(base), L = map(local), R = map(remote), out = [];
    for (const id of new Set([...L.keys(), ...R.keys()])) {
      const v = mergeEntry(B.get(id), L.get(id), R.get(id), hasBase);
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  root.SyncMerge = { canon, same, shared, isBlank, merge: (base, local, remote) => mergeObj(base || {}, local, remote, !!base) };
})(typeof window !== "undefined" ? window : globalThis);
