// ============================================================================
// print-docs.js — The look shared by printed invoices, payment records and
// timesheets: one frame, one ink, and a band of engraved lines drawn from the
// document's own number.
//   No paper size is set, so the page fills whatever paper is chosen. A fixed
//   size on other paper makes the browser print its own date and web address.
// ============================================================================
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])), nl = s => esc(s).replace(/\n/g, "<br>");
  const day = d => d ? Money.parse(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : "";
  const cash = (n, cur) => (n < 0 ? "−" : "") + (cur === "USD" ? "$" : "₱") + Math.abs(+n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // "Ten thousand pesos and 50/100", as written on a cheque.
  function pesosInWords(n) {
    const c = Math.round(Math.abs(n) * 100), whole = Math.floor(c / 100), cents = c % 100;
    const ones = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"], tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    const small = x => [x >= 100 ? ones[Math.floor(x / 100)] + " hundred" : "", x % 100 < 20 ? ones[x % 100] : tens[Math.floor(x % 100 / 10)] + (x % 10 ? "-" + ones[x % 10] : "")].filter(Boolean).join(" ");
    const w = [[1e9, " billion"], [1e6, " million"], [1e3, " thousand"], [1, ""]].map(([v, name]) => { const k = Math.floor(whole / v) % 1000; return k ? small(k) + name : ""; }).filter(Boolean).join(" ") || "zero";
    return w[0].toUpperCase() + w.slice(1) + (whole === 1 ? " peso" : " pesos") + (cents ? " and " + String(cents).padStart(2, "0") + "/100" : " only");
  }

  // Two families of waves that cross, like the lines on a banknote.
  function engraved(seed) {
    let x = 7; for (const c of String(seed)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
    const pick = (a, b) => { x = (x * 1664525 + 1013904223) >>> 0; return a + x % (b - a + 1); };
    const W = 1000, H = 56, a = pick(4, 6), b = pick(9, 13), c = pick(2, 3), n = 15, lines = [];
    for (const dir of [1, -1]) for (let i = 0; i < n; i++) {
      const p = i / n * Math.PI * 2, pts = [];
      for (let k = 0; k <= 250; k++) { const t = k / 250 * Math.PI * 2, y = H / 2 + (H / 2 - 1) * (.6 * Math.sin(a * t + dir * p) + .4 * Math.sin(b * t - dir * p * 2)) * (.72 + .28 * Math.cos(c * t)); pts.push((k * W / 250).toFixed(0) + " " + y.toFixed(1)); }
      lines.push("M" + pts.join("L"));
    }
    return `<svg class="eng" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${lines.join("")}" fill="none" stroke="#2c4a8c" stroke-width=".55" vector-effect="non-scaling-stroke"/></svg>`;
  }

  const css = `@page{margin:0}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;position:relative;background:#fff;color:#131c38;font:12.5px/1.55 "Familjen Grotesk",Arial,sans-serif;font-variant-numeric:tabular-nums}
.eng{position:absolute;top:0;left:0;width:100%;height:13mm;display:block}.sheet{width:100%;border-collapse:collapse}.sheet>thead td{height:25mm;padding:0}.sheet>tfoot td{height:24mm;padding:0}.sheet>tbody>tr>td{padding:0 18mm;vertical-align:top}
.run{position:fixed;left:18mm;right:18mm;bottom:10mm;display:flex;justify-content:space-between;gap:12mm;border-top:.75px solid #c5cee3;padding-top:2.5mm;color:#56617f;font-size:10.5px;line-height:1.45}.run span:last-child{text-align:right}
.se,h1,.fig{font-family:"Source Serif 4",Georgia,serif;font-variant-numeric:lining-nums}.hd{display:flex;justify-content:space-between;gap:12mm;align-items:flex-start}.hd .who{color:#56617f}.hd .who b{display:block;color:#131c38;font:600 19px/1.3 "Source Serif 4",Georgia,serif;margin-bottom:1mm}.hd .doc{text-align:right;color:#56617f;white-space:nowrap}h1{margin:0;font-size:19px;line-height:1.3;font-weight:400;color:#131c38}
.hero{margin:17mm 0 13mm}.fig{font-size:58px;line-height:1.05;font-weight:400;letter-spacing:-.022em;margin-top:1mm}.hero p{margin:2mm 0 0;font-size:14.5px}.k{color:#56617f}
.facts{display:grid;grid-template-columns:repeat(2,1fr);gap:0 10mm}.facts div{border-top:.75px solid #c5cee3;padding:3mm 0 4.5mm;break-inside:avoid;overflow-wrap:anywhere}.facts .wide{grid-column:1/-1}.facts span{display:block;color:#56617f}.facts b{font-weight:600;font-size:14px}.facts.three{grid-template-columns:1.5fr 1fr 1fr}
.t{width:100%;border-collapse:collapse;margin-top:9mm}.t th{text-align:left;font-weight:400;color:#56617f;padding:0 0 2.2mm;border-bottom:1.25px solid #131c38}.t td{padding:3.2mm 0;border-bottom:.75px solid #c5cee3;vertical-align:top}.t tr{break-inside:avoid}.t .r{text-align:right;white-space:nowrap;padding-left:6mm}
.sum{margin:5mm 0 0 auto;width:78mm;break-inside:avoid}.sum div{display:flex;justify-content:space-between;gap:6mm;padding:1.2mm 0}.sum .tot{align-items:baseline;border-top:1.25px solid #131c38;margin-top:2mm;padding-top:3mm}.sum .tot b{font:400 25px/1.2 "Source Serif 4",Georgia,serif;letter-spacing:-.01em}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin-top:14mm;break-inside:avoid}.two span{display:block;color:#56617f;margin-bottom:1mm}.sign{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin-top:26mm;break-inside:avoid}.sign div{border-top:1.25px solid #131c38;padding-top:2mm;color:#56617f}.sign b{display:block;color:#131c38;font-weight:600}`;

  const contact = biz => [nl(biz.address), biz.tin && "TIN " + esc(biz.tin), esc(biz.email), esc(biz.phone)].filter(Boolean).join("<br>");
  // d: { title, kind, number, from: business, left, right, body, css }
  const printDoc = d => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.title)}</title><link rel="stylesheet" href="vendor/fonts/fonts.css"><style>${css}${d.css || ""}</style></head><body>${engraved(d.number || d.title)}<div class="run"><span>${d.left || ""}</span><span>${d.right || ""}</span></div>
<table class="sheet"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td><div class="hd"><div class="who"><b>${esc(d.from.name)}</b>${contact(d.from)}</div><div class="doc"><h1>${d.kind}</h1>${esc(d.number)}</div></div>${d.body}</td></tr></tbody></table></body></html>`;
  const fact = (k, v, cls) => v ? `<div${cls ? ` class="${cls}"` : ""}><span>${k}</span><b>${nl(v)}</b></div>` : "";
  Object.assign(window, { PrintDocs: { page: printDoc, fact, esc, nl, day, cash, pesosInWords } });
})();
