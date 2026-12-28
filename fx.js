// ============================================================================
// fx.js — Live USD → PHP rate, from Wise
//   Wise's comparison endpoint answers browsers without a key and carries both
//   the mid-market rate and what Wise would charge. If it stops answering, a
//   daily rate from ExchangeRate-API stands in, then the last rate seen. The
//   screen always says which one it is showing.
//   The rate stays out of the synced state, so checking it never causes a sync.
// ============================================================================
(function () {
  const KEY = "ledger:fx", EVERY = 60000, STALE = 10 * 60000, listeners = new Set();
  let fx = { rate: null, at: null, source: null, prev: null }, timer = null, users = 0, busy = null, lastTry = 0, down = false;
  try { fx = { ...fx, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  const sane = r => typeof r === "number" && r > 20 && r < 200;
  const emit = () => listeners.forEach(f => f());

  async function json(url) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { const r = await fetch(url, { signal: c.signal, credentials: "omit", referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }
  // What Wise pays out for a US dollar amount: { rate, fee, received }
  async function wiseQuote(usd) {
    const d = await json("https://api.wise.com/v4/comparisons/?sourceCurrency=USD&targetCurrency=PHP&sendAmount=" + usd);
    const w = (d.providers || []).find(p => p.alias === "wise"), q = w && w.quotes && w.quotes[0];
    if (!q || !sane(q.rate)) throw new Error("no Wise quote");
    return { rate: q.rate, fee: q.fee, received: q.receivedAmount };
  }
  async function refresh() {
    if (busy) return busy;
    lastTry = Date.now();
    busy = (async () => {
      let next = null;
      try { next = { rate: (await wiseQuote(1000)).rate, source: "wise", at: Date.now() }; down = false; }
      catch (e) {
        down = true;
        try { const d = await json("https://open.er-api.com/v6/latest/USD"); if (sane(d.rates.PHP)) next = { rate: d.rates.PHP, source: "daily", at: d.time_last_update_unix * 1000 }; } catch (e2) {}
        // A daily rate must not replace a newer one from Wise.
        if (next && fx.source === "wise" && fx.at > next.at) next = null;
      }
      if (next) {
        const day = t => new Date(t).toDateString();
        next.prev = fx.at && fx.rate && day(fx.at) !== day(next.at) ? { rate: fx.rate, at: fx.at } : fx.prev;
        fx = next;
        try { localStorage.setItem(KEY, JSON.stringify(fx)); } catch (e) {}
      }
      emit();
    })().finally(() => { busy = null; });
    return busy;
  }
  const tick = () => { if (!document.hidden && Date.now() - lastTry > EVERY - 2000) refresh(); };
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("online", refresh);

  // { rate, live, source, at, prev }. Falls back to the rate saved in Settings.
  function useFx() {
    const { state } = useStore(), [, bump] = useReducer(x => x + 1, 0);
    useEffect(() => {
      listeners.add(bump); if (!users++) { tick(); timer = setInterval(tick, EVERY); }
      return () => { listeners.delete(bump); if (!--users) clearInterval(timer); };
    }, []);
    const rate = fx.rate || state.settings.fxRate || 58.42;
    return { ...fx, rate, source: fx.rate ? fx.source : "saved", live: !down && fx.source === "wise" && Date.now() - fx.at < STALE };
  }
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : new Date(t).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  const fxNote = f => f.live ? "Live from Wise, " + ago(f.at) : f.source === "wise" ? "Wise isn't answering. Last rate, " + ago(f.at) : f.source === "daily" ? "Wise isn't answering. Daily rate, " + ago(f.at) : "Not live. Check your connection";
  Object.assign(window, { useFx, fxNote, fxRefresh: refresh, wiseQuote });
})();
