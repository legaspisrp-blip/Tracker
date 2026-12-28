// ============================================================================
// screens-overview.js — Cash Checker, DonutMini (the Overview is in home.js)
// ============================================================================

// ============================================================================
// CASH CHECKER
// ============================================================================
function CashCheckerScreen() {
  const {
    state,
    computed
  } = useStore();
  const C = computed;
  if (state.cashAccounts.length === 0 && state.transactions.length === 0) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        padding: 14
      }
    }, /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement(Empty, {
      icon: ICONS.cash,
      title: "Add a cash account to start",
      body: "Cash Checker shows how many days your cash lasts at your burn rate. It needs at least one account.",
      padding: 80
    })));
  }
  const totalLiabilities30 = C.upcoming.filter(u => u.daysOut <= 30).reduce((s, u) => s + u.amount, 0);
  const totalLiabilities14 = C.upcoming.filter(u => u.daysOut <= 14).reduce((s, u) => s + u.amount, 0);
  const surplus30 = C.cashOnHand - totalLiabilities30;
  const safetyScore = Math.min(100, Math.round(C.cashOnHand / Math.max(1, C.dailyBurn * 90) * 100));
  const tone = safetyScore >= 75 ? "var(--up)" : safetyScore >= 50 ? "var(--accent)" : safetyScore >= 30 ? "var(--warn)" : "var(--down)";
  const label = safetyScore >= 75 ? "Healthy" : safetyScore >= 50 ? "Adequate" : safetyScore >= 30 ? "Thin" : "At risk";
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      flexDirection: "column",
      gap: 12,
      padding: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: "grid",
      gridTemplateColumns: "1.1fr 1.1fr 1fr",
      gap: 12
    }
  }, /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 22,
      display: "flex",
      flexDirection: "column",
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Survival runway"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "baseline",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: "var(--font-display)",
      fontSize: 76,
      fontWeight: 600,
      lineHeight: 1,
      letterSpacing: "var(--tracking)",
      color: tone
    }
  }, C.survivalDays != null ? C.survivalDays : "—"), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 13,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, C.survivalDays != null ? "days at current burn" : "log expenses to compute")), C.dailyBurn > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--muted)",
      lineHeight: 1.5
    }
  }, "Daily burn: ", /*#__PURE__*/React.createElement(Num, {
    weight: 700
  }, fmtMoney(Math.round(C.dailyBurn))), " \xB7 Cash on hand: ", /*#__PURE__*/React.createElement(Num, {
    weight: 700
  }, fmtMoney(C.cashOnHand))))), /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 22,
      display: "flex",
      flexDirection: "column",
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Cash safety score"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "center",
      gap: 16
    }
  }, /*#__PURE__*/React.createElement(DonutMini, {
    value: safetyScore,
    max: 100,
    size: 110,
    stroke: 10,
    color: tone,
    trackColor: "var(--border)"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      flexDirection: "column"
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: "var(--font-num)",
      fontSize: 28,
      fontWeight: 600,
      color: tone
    }
  }, safetyScore), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, "/ 100"))), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement(Chip, {
    tone: safetyScore >= 75 ? "up" : safetyScore >= 50 ? "accent" : "warn",
    style: {
      fontSize: 12.5
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      marginTop: 8,
      lineHeight: 1.5
    }
  }, "Target: 3 months of cash burn covered."))))), /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 18,
      display: "flex",
      flexDirection: "column",
      gap: 14
    }
  }, C.cashOnHand < totalLiabilities30 ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "flex-start",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 24,
      height: 24,
      background: "var(--down)",
      color: "var(--bg)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontSize: 13,
      borderRadius: "50%",
      flexShrink: 0
    }
  }, "!"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      color: "var(--down)",
      fontSize: 13,
      textTransform: "none",
      letterSpacing: "0"
    }
  }, "Cash deficit \xB7 next 30 days"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--text)",
      marginTop: 4,
      lineHeight: 1.5
    }
  }, "Obligations of ", /*#__PURE__*/React.createElement(Num, {
    weight: 700,
    color: "var(--down)"
  }, fmtMoney(totalLiabilities30)), " exceed your cash of ", /*#__PURE__*/React.createElement(Num, {
    weight: 700
  }, fmtMoney(C.cashOnHand)), ". Defer subscriptions or pull from emergency."))) : C.cashOnHand < totalLiabilities30 * 1.5 ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "flex-start",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 24,
      height: 24,
      background: "var(--warn)",
      color: "var(--bg)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontSize: 13,
      borderRadius: "50%",
      flexShrink: 0
    }
  }, "!"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      color: "var(--warn)",
      fontSize: 13,
      textTransform: "none",
      letterSpacing: "0"
    }
  }, "Tight \xB7 next 30 days"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--text)",
      marginTop: 4,
      lineHeight: 1.5
    }
  }, "Less than 50% headroom after 30-day obligations. Avoid large purchases."))) : /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "flex-start",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 24,
      height: 24,
      background: "var(--up)",
      color: "var(--bg)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontSize: 13,
      borderRadius: "50%",
      flexShrink: 0
    }
  }, "\u2713"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      color: "var(--up)",
      fontSize: 13,
      textTransform: "none",
      letterSpacing: "0"
    }
  }, "On track \xB7 next 30 days"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--text)",
      marginTop: 4,
      lineHeight: 1.5
    }
  }, "Cash covers obligations with room to save.")))))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "grid",
      gridTemplateColumns: "1.4fr 1fr",
      gap: 12
    }
  }, /*#__PURE__*/React.createElement(Panel, {
    title: "Cash vs obligations \xB7 30-day window"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 18,
      display: "flex",
      flexDirection: "column",
      gap: 16
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: "grid",
      gridTemplateColumns: "repeat(4, 1fr)",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement(KPIInline, {
    label: "Cash on hand",
    value: fmtMoney(C.cashOnHand)
  }), /*#__PURE__*/React.createElement(KPIInline, {
    label: "Due in 14 days",
    value: fmtMoney(totalLiabilities14),
    color: "var(--warn)"
  }), /*#__PURE__*/React.createElement(KPIInline, {
    label: "Due in 30 days",
    value: fmtMoney(totalLiabilities30),
    color: "var(--down)"
  }), /*#__PURE__*/React.createElement(KPIInline, {
    label: "Surplus",
    value: (surplus30 >= 0 ? "+" : "−") + fmtMoney(Math.abs(surplus30)),
    color: surplus30 >= 0 ? "var(--up)" : "var(--down)"
  })))), /*#__PURE__*/React.createElement(Panel, {
    title: `Accounts · ${state.cashAccounts.length}`
  }, state.cashAccounts.length === 0 ? /*#__PURE__*/React.createElement(Empty, {
    title: "No cash accounts",
    body: "Add accounts in Settings to track balances.",
    padding: 30
  }) : /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      fontSize: 13
    }
  }, /*#__PURE__*/React.createElement("tbody", null, state.cashAccounts.map(a => /*#__PURE__*/React.createElement("tr", {
    key: a.id,
    style: {
      borderTop: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 14px",
      weight: 600
    })
  }, a.name), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 14px",
      color: "var(--muted)"
    })
  }, /*#__PURE__*/React.createElement(Chip, null, a.kind)), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 14px",
      align: "right",
      mono: true,
      weight: 600
    })
  }, fmtMoney(a.balance, {
    dec: 2
  })))), /*#__PURE__*/React.createElement("tr", {
    style: {
      borderTop: "1px solid var(--border-hi)",
      background: "var(--panel-alt)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: cellStyle({
      pad: "12px 14px",
      weight: 700
    })
  }, "TOTAL"), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "12px 14px",
      align: "right",
      mono: true,
      weight: 700
    })
  }, fmtMoney(C.cashOnHand, {
    dec: 2
  }))))))));
}
function KPIInline({
  label,
  value,
  color
}) {
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 600
    }
  }, label), /*#__PURE__*/React.createElement(Num, {
    weight: 600,
    size: 18,
    color: color
  }, value));
}

// ---------------------------------------------------------------------------
// DonutMini — used by Cash Checker & Health
// ---------------------------------------------------------------------------
function DonutMini({
  value,
  max = 100,
  size = 80,
  stroke = 8,
  color = "var(--accent)",
  trackColor = "var(--border)",
  children
}) {
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const offset = C - Math.min(value, max) / max * C;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: "relative",
      width: size,
      height: size
    }
  }, /*#__PURE__*/React.createElement("svg", {
    width: size,
    height: size
  }, /*#__PURE__*/React.createElement("circle", {
    cx: size / 2,
    cy: size / 2,
    r: r,
    fill: "none",
    stroke: trackColor,
    strokeWidth: stroke
  }), /*#__PURE__*/React.createElement("circle", {
    cx: size / 2,
    cy: size / 2,
    r: r,
    fill: "none",
    stroke: color,
    strokeWidth: stroke,
    strokeDasharray: C,
    strokeDashoffset: offset,
    transform: `rotate(-90 ${size / 2} ${size / 2})`,
    strokeLinecap: "butt"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      position: "absolute",
      inset: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "var(--font-num)",
      fontWeight: 600
    }
  }, children));
}

// ---------------------------------------------------------------------------
// UpcomingWidget — used on Overview to show pending expected income + expenses
// ---------------------------------------------------------------------------
function UpcomingWidget({ setActive }) {
  const { state } = useStore();
  const incomes = (state.expectedIncome || []).filter(e => e.status !== "received").slice(0, 5);
  const expenses = (state.plannedExpenses || []).filter(e => e.status !== "completed").slice(0, 5);
  if (incomes.length === 0 && expenses.length === 0) return null;

  return /*#__PURE__*/React.createElement(Panel, {
    title: "Upcoming",
    action: /*#__PURE__*/React.createElement(Button, { size: "sm", onClick: () => setActive("expected") }, "View all")
  },
    /*#__PURE__*/React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: 0 } },
      incomes.map(e => /*#__PURE__*/React.createElement("div", {
        key: e.id,
        style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: "1px solid var(--border)" }
      },
        /*#__PURE__*/React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: 2 } },
          /*#__PURE__*/React.createElement("span", { style: { fontSize: 13, fontWeight: 500 } }, e.source),
          /*#__PURE__*/React.createElement("span", { style: { fontSize: 12.5, color: "var(--muted)" } }, "Expected income · ", fmtDate(e.expectedDate))
        ),
        /*#__PURE__*/React.createElement("span", { style: { fontFamily: "var(--font-num)", fontSize: 13, fontWeight: 600, color: "var(--up)" } }, fmtMoney(e.amount, { dec: 2 }))
      )),
      expenses.map(e => /*#__PURE__*/React.createElement("div", {
        key: e.id,
        style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: "1px solid var(--border)" }
      },
        /*#__PURE__*/React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: 2 } },
          /*#__PURE__*/React.createElement("span", { style: { fontSize: 13, fontWeight: 500 } }, e.particular),
          /*#__PURE__*/React.createElement("span", { style: { fontSize: 12.5, color: "var(--muted)" } }, "Planned expense · due ", fmtDate(e.dueDate))
        ),
        /*#__PURE__*/React.createElement("span", { style: { fontFamily: "var(--font-num)", fontSize: 13, fontWeight: 600, color: "var(--down)" } }, fmtMoney(e.amount, { dec: 2 }))
      ))
    )
  );
}

Object.assign(window, {
  UpcomingWidget,
  CashCheckerScreen,
  DonutMini,
  KPIInline
});
