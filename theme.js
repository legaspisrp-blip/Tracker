// ============================================================================
// theme.jsx — Variant A (Pitaka) + Variant B (Quiet Ledger), light/dark
// ============================================================================

const PALETTES = {
  "a-light": {
    bg: "#e9eef7",
    panel: "#ffffff",
    panelAlt: "#f3f6fb",
    text: "#14224a",
    muted: "#53628a",
    faint: "#6d7a9c",
    border: "#d3dcec",
    borderHi: "#a7b6d3",
    grid: "#e2e8f3",
    accent: "#2456c9",
    accentSoft: "rgba(36,86,201,.10)",
    up: "#0a7a50",
    down: "#c62b3c",
    warn: "#97600a",
    chip: "#e4eaf5",
    in: "#2f7de1",
    out: "#e8662a"
  },
  "a-dark": {
    bg: "#0d1730",
    panel: "#152244",
    panelAlt: "#111c39",
    text: "#ecf1ff",
    muted: "#a7b4d8",
    faint: "#8795bd",
    border: "#26365f",
    borderHi: "#43578f",
    grid: "#1e2c53",
    accent: "#86a9ff",
    accentSoft: "rgba(134,169,255,.16)",
    up: "#4ccc97",
    down: "#ff8088",
    warn: "#f0b352",
    chip: "#1f2f59",
    in: "#4a94f0",
    out: "#e76624"
  },
  "b-light": {
    bg: "#f1ece4",
    panel: "#fbf7ef",
    panelAlt: "#e9e3d7",
    text: "#1d1c19",
    muted: "#736e63",
    faint: "#a39d8e",
    border: "#dfd8c8",
    borderHi: "#c1b8a3",
    grid: "#ebe5d6",
    accent: "oklch(58% 0.14 40)",
    accentSoft: "oklch(58% 0.14 40 / 0.12)",
    up: "oklch(48% 0.10 155)",
    down: "oklch(54% 0.16 30)",
    warn: "oklch(64% 0.14 70)",
    chip: "#e6dfcd"
  },
  "b-dark": {
    bg: "#14140f",
    panel: "#1c1c16",
    panelAlt: "#181812",
    text: "#ece7da",
    muted: "#9a9484",
    faint: "#6a655a",
    border: "#26261e",
    borderHi: "#34342a",
    grid: "#1f1f18",
    accent: "oklch(72% 0.13 42)",
    accentSoft: "oklch(72% 0.13 42 / 0.16)",
    up: "oklch(72% 0.13 155)",
    down: "oklch(64% 0.18 30)",
    warn: "oklch(76% 0.14 75)",
    chip: "#22221b"
  }
};
const VARIANT_META = {
  a: {
    radius: "10px",
    fontDisplay: '"Baloo 2", "Familjen Grotesk", sans-serif',
    fontUI: '"Familjen Grotesk", system-ui, sans-serif',
    fontMono: '"Familjen Grotesk", system-ui, sans-serif',
    fontNum: '"Baloo 2", "Familjen Grotesk", sans-serif',
    tracking: "-0.01em",
    displayWeight: 700
  },
  b: {
    radius: "10px",
    fontDisplay: '"Fraunces", Georgia, serif',
    fontUI: '"Inter", system-ui, sans-serif',
    fontMono: '"IBM Plex Mono", ui-monospace, monospace',
    fontNum: '"IBM Plex Mono", ui-monospace, monospace',
    tracking: "-0.02em",
    displayWeight: 500
  }
};
function applyTheme(variant, mode, accent) {
  const p = PALETTES[`${variant}-${mode}`];
  const m = VARIANT_META[variant];
  return {
    "--bg": p.bg,
    "--panel": p.panel,
    "--panel-alt": p.panelAlt,
    "--text": p.text,
    "--muted": p.muted,
    "--faint": p.faint,
    "--border": p.border,
    "--border-hi": p.borderHi,
    "--grid": p.grid,
    // The old default green is stored in every saved profile; treat it as "not chosen".
    "--accent": accent && accent !== "oklch(58% 0.18 145)" ? accent : p.accent,
    "--accent-soft": p.accentSoft,
    "--up": p.up,
    "--down": p.down,
    "--warn": p.warn,
    "--chip": p.chip,
    "--in": p.in || "#2f7de1",
    "--out": p.out || (mode === "dark" ? "#e76624" : "#e8662a"),
    "--radius": m.radius,
    "--font-ui": m.fontUI,
    "--font-mono": m.fontMono,
    "--font-display": m.fontDisplay,
    "--font-num": m.fontNum,
    "--tracking": m.tracking,
    "--display-weight": m.displayWeight
  };
}
Object.assign(window, {
  applyTheme,
  PALETTES,
  VARIANT_META
});