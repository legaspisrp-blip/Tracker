// ============================================================================
// receipt-reader.js — Finds the receipt number, amount and date in a PDF
//   Everything runs in the browser with PDF.js; the file goes nowhere else.
//   PDF.js (1.9 MB) loads only when someone adds a PDF receipt.
//   Photos and scanned PDFs hold no text, so those need the number typed in.
// ============================================================================
(function (root) {
  const base = typeof document !== "undefined" ? document.baseURI : "";
  let lib = null;
  const load = () => lib = lib || import(new URL("vendor/pdf.min.mjs", base).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.mjs", base).href; return m; }).catch(e => { lib = null; throw e; });

  // Text pieces → rows of cells, so "Label ....... value" and a value printed
  // underneath its label can both be followed.
  function toRows(items) {
    const rows = [];
    for (const it of items.filter(i => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
      const r = rows.find(r => Math.abs(r.y - it.y) <= Math.max(2, it.h * .4));
      r ? r.items.push(it) : rows.push({ y: it.y, items: [it] });
    }
    return rows.map(r => {
      const cells = [];
      for (const it of r.items.sort((a, b) => a.x - b.x)) {
        const c = cells[cells.length - 1], gap = c ? it.x - c.end : 0;
        if (c && gap < it.h * 1.2) { c.s += (gap > it.h * .12 && !/\s$/.test(c.s) ? " " : "") + it.s; c.end = it.x + it.w; }
        else cells.push({ s: it.s, x: it.x, end: it.x + it.w });
      }
      return cells.map(c => ({ ...c, s: c.s.replace(/\s+/g, " ").trim() }));
    });
  }

  const NO = "(?:\\s*(?:numbers?|nos?\\b\\.?|num\\b\\.?|#|id\\b|codes?))";
  const LABELS = [
    [4, "Receipt number", new RegExp("(?:\\b(?:official|acknowledge?ment|payment|e-?|digital|electronic|collection|provisional)\\s*)?\\breceipt" + NO + "|\\b[oa]\\.?\\s?r\\.?" + NO, "i")],
    [3, "Reference number", new RegExp("\\bref(?:erence)?\\b\\.?" + NO + "|\\breference\\s*:|\\bref\\.?\\s*:", "i")],
    [2, "Transaction number", new RegExp("\\b(?:transaction|trans|txn|trx|trace|confirmation|payment|approval|control)\\b\\.?(?:\\s*(?:ref(?:erence)?))?\\.?" + NO, "i")],
    [1, "Invoice number", new RegExp("\\b(?:(?:service|sales|billing)\\s+)?invoice" + NO, "i")]
  ];
  const NOT_ONE = /\b(tin|vat reg|permit|accreditation|account|acct|customer|mobile|phone|tel|card|meter|serial|policy)\b[^:]*$/i;
  const DATEISH = /^(?:\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{4}[\/-]\d{1,2}[\/-]\d{1,2})$/;
  function number(text, strong) {
    const t = text.replace(/^[\s:.#\-–]+/, "");
    const spaced = t.match(/^\d{3,5}(?: \d{3,6}){1,4}(?![\d\/.,-])/); // "3012 345 678901"
    if (spaced) return spaced[0];
    const m = t.match(/^[A-Za-z0-9][A-Za-z0-9\-\/]*/), v = m && m[0].replace(/[-\/]+$/, "");
    if (!v || DATEISH.test(v) || (v.match(/\d/g) || []).length < (strong ? 3 : 4)) return null;
    if (/^[.,]\d/.test(t.slice(m[0].length))) return null; // money, not a number
    return v;
  }
  const MONEY = /(₱|\bphp\b\.?|\bp(?=\s?\d))?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d%\/:-])/gi;
  function moneyIn(text) {
    const out = [];
    for (const m of text.matchAll(MONEY)) if (m[1] || /[.,]/.test(m[2])) { const n = parseFloat(m[2].replace(/,/g, "")); if (n > 0) out.push(n); }
    return out;
  }
  const PAID = /\b(amount paid|paid amount|total paid|you paid|amount received|payment amount|total payment|payment received|total amount paid|amount tendered)\b/i;
  const TOTAL = /\b(grand total|total amount|total|amount)\b/i, SKIP = /\b(sub-?\s?total|balance|change|vat|tax|previous|discount|minimum|fee|limit|amount due|total due)\b/i;

  const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  function dateIn(t) {
    const iso = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; return y > 2015 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") : null; };
    let m = t.match(/\b(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})\b/); if (m) return iso(m[1], +m[2], +m[3]);
    m = t.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/); if (m && MON.includes(m[1].slice(0, 3).toLowerCase())) return iso(m[3], MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
    m = t.match(/\b(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{4})\b/); if (m && MON.includes(m[2].slice(0, 3).toLowerCase())) return iso(m[3], MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
    m = t.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4}|\d{2})\b/); if (m) return +m[1] > 12 ? iso(m[3], +m[2], +m[1]) : iso(m[3], +m[1], +m[2]); // month first, as in PH
    return null;
  }

  // rows → { numbers: [{ value, label }], amount, date }. `expected` is what the bill was paid.
  function parse(rows, expected) {
    const found = [], amounts = [], dates = [];
    // What could be a label's value: the rest of its cell, the cell to its right, then below it.
    const after = (r, c, rest) => {
      const cell = rows[r][c], out = [rest];
      if (rows[r][c + 1]) out.push(rows[r][c + 1].s);
      for (const row of [rows[r + 1], rows[r + 2]]) { const b = row && row.find(x => x.x < cell.end && x.end > cell.x - 2); if (b) out.push(b.s); }
      return out;
    };
    rows.forEach((row, r) => row.forEach((cell, c) => {
      const s = cell.s;
      for (const [score, label, re] of LABELS) {
        const m = s.match(re);
        if (!m || NOT_ONE.test(s.slice(0, m.index))) continue;
        const rest = s.slice(m.index + m[0].length), tries = after(r, c, rest);
        for (let i = 0; i < tries.length; i++) {
          const v = number(tries[i], score === 4);
          if (v) { found.push({ value: v, label, score: score - i * .1 }); break; }
          if (i === 0 && /\w{2}/.test(rest)) break; // the cell holds words, so it isn't a bare label
        }
        break;
      }
      const money = moneyIn(s), here = money.length ? money : TOTAL.test(s) || PAID.test(s) ? after(r, c, "").flatMap(moneyIn).slice(0, 1) : [];
      const rank = PAID.test(s) ? 3 : SKIP.test(s) ? 0 : /total/i.test(s) ? 2 : TOTAL.test(s) ? 1 : 0;
      for (const n of here) amounts.push({ n, rank });
      const d = dateIn(s) || (/\bdate\b/i.test(s) ? after(r, c, "").map(dateIn).find(Boolean) : null);
      if (d) dates.push({ d, rank: /\b(due|period|until|statement|from|cut-?off|permit|issued?|valid)\b/i.test(s) ? 0 : /paid|payment|transaction/i.test(s) ? 3 : /date/i.test(s) ? 2 : 1 });
    }));
    const seen = new Set(), numbers = found.sort((a, b) => b.score - a.score).filter(x => !seen.has(key(x.value)) && seen.add(key(x.value))).map(({ value, label }) => ({ value, label })).slice(0, 5);
    amounts.sort((a, b) => b.rank - a.rank); dates.sort((a, b) => b.rank - a.rank);
    const best = amounts[0], same = expected && amounts.find(a => Math.abs(a.n - expected) < .01);
    const amount = best && best.rank === 3 ? best.n : same ? same.n : best && best.rank ? best.n : null;
    return { numbers, amount, date: dates[0] && dates[0].rank ? dates[0].d : null };
  }
  const key = v => String(v || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  // → { status: "read" | "locked" | "wrong" | "notext" | "failed", ...parse() }
  async function read(file, { expected, password } = {}) {
    let task;
    try {
      const pdf = await load();
      task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password, isEvalSupported: false });
      const doc = await task.promise, rows = [];
      for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
        const { items } = await (await doc.getPage(i)).getTextContent();
        rows.push(...toRows(items.filter(x => x.str).map(x => ({ s: x.str, x: x.transform[4], y: x.transform[5], w: x.width, h: x.height || Math.abs(x.transform[3]) || 10 }))), []);
      }
      if (rows.reduce((n, r) => n + r.reduce((k, c) => k + c.s.length, 0), 0) < 12) return { status: "notext", numbers: [] };
      return { status: "read", ...parse(rows, expected) };
    } catch (e) {
      if (e && e.name === "PasswordException") return { status: password ? "wrong" : "locked", numbers: [] };
      console.warn("Ledger: could not read PDF", e);
      return { status: "failed", numbers: [] };
    } finally { if (task) task.destroy().catch(() => {}); }
  }
  root.Receipts = { read, parse, toRows, key };
})(typeof window !== "undefined" ? window : globalThis);
