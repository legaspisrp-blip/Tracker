// ============================================================================
// screens-reports.jsx — 4 tabbed reports + CSV export + print
// ============================================================================

function ReportScreen({ userRole, session }) {
  const {
    state,
    computed
  } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState("income-statement");
  const [sending, setSending] = useState(false);
  const today = todayISO(), fxRate = useFx().rate, [month, setMonth] = useState(() => reportMonth(state, today));
  const stats = useMemo(() => monthStats(state, month, today), [state, month, today]);

  const isAssistant = userRole === "assistant";

  const sendReportByEmail = async () => {
    if (!window.EMAILJS_SERVICE_ID || window.EMAILJS_SERVICE_ID === "your_service_id") {
      toast("EmailJS not configured. Fill in emailjs-config.js first.", "error");
      return;
    }
    setSending(true);
    try {
      const ownerEmail = window.OWNER_EMAIL || "";
      const assistantName = session?.user?.email || "Assistant";
      const now = new Date();
      const monthName = now.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
      const income = computed.monthIncome;
      const expenses = computed.monthExpense;
      const pending = monthPlan(state, today.slice(0, 7), today, fxRate).unpaid.length;
      const reportContent = [
        "LEDGER REPORT - " + monthName,
        "==================================",
        "Transactions logged: " + computed.transactionsThisMonth.length,
        "Total income: PHP " + income.toLocaleString("en-PH", { minimumFractionDigits: 2 }),
        "Total expenses: PHP " + expenses.toLocaleString("en-PH", { minimumFractionDigits: 2 }),
        "Net: PHP " + (income - expenses).toLocaleString("en-PH", { minimumFractionDigits: 2 }),
        "Pending planned expenses: " + pending,
        "",
        "Recent transactions:",
        ...[...computed.transactionsThisMonth].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(t =>
          (t.date || "") + " - " + t.particular + " - PHP " + (t.amount || 0).toLocaleString("en-PH", { minimumFractionDigits: 2 })
        )
      ].join("\n");

      await emailjs.send(
        window.EMAILJS_SERVICE_ID,
        window.EMAILJS_TEMPLATE_ID,
        {
          owner_email: ownerEmail,
          owner_name: "Owner",
          assistant_name: assistantName,
          report_content: reportContent,
          date: now.toLocaleDateString("en-PH", { dateStyle: "full" })
        },
        window.EMAILJS_PUBLIC_KEY
      );
      toast("Report sent to owner successfully.", "success");
    } catch (err) {
      console.error(err);
      toast("Failed to send email. Check EmailJS config.", "error");
    }
    setSending(false);
  };
  if (isAssistant) {
    return /*#__PURE__*/React.createElement("div", { style: { padding: 14, display: "flex", flexDirection: "column", gap: 12 } },
      /*#__PURE__*/React.createElement(Panel, { title: "Send report to owner" },
        /*#__PURE__*/React.createElement("div", { style: { padding: 24, display: "flex", flexDirection: "column", gap: 16, alignItems: "center", textAlign: "center" } },
          /*#__PURE__*/React.createElement("div", { style: { fontSize: 13, color: "var(--muted)", maxWidth: 400, lineHeight: 1.6 } },
            "Click the button below to send a summary report of all logged transactions to the owner."
          ),
          /*#__PURE__*/React.createElement("div", { style: { fontSize: 13, color: "var(--faint)" } },
            computed.transactionsThisMonth.length, " transactions this month · ",
            monthPlan(state, today.slice(0, 7), today, fxRate).unpaid.length, " bills still unpaid this month"
          ),
          /*#__PURE__*/React.createElement(Button, {
            variant: "primary",
            size: "lg",
            disabled: sending,
            onClick: sendReportByEmail,
            style: { padding: "12px 24px" }
          }, sending ? "Sending…" : "Send report to owner")
        )
      )
    );
  }

  if (computed.isEmpty) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        padding: 14
      }
    }, /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement(Empty, {
      icon: ICONS.report,
      title: "No data to report yet",
      body: "Reports populate from your transactions, debts, and accounts. Add some data first.",
      padding: 80
    })));
  }
  const onPrint = () => printPage(reportHTML(state, month, today, fxRate));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14,
      display: "flex",
      flexDirection: "column",
      gap: 12
    }
  }, /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: "20px 26px",
      display: "flex",
      alignItems: "flex-start",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 14,
      borderBottom: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 600
    }
  }, "Report for"), /*#__PURE__*/React.createElement("h1", {
    style: {
      margin: "8px 0 0",
      fontFamily: "var(--font-display)",
      fontSize: 36,
      fontWeight: "var(--display-weight)",
      letterSpacing: "var(--tracking)",
      lineHeight: 1
    }
  }, monthLabel(month)), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--muted)",
      marginTop: 6,
      fontFamily: "var(--font-mono)"
    }
  }, stats.transactionsThisMonth.length + (stats.transactionsThisMonth.length === 1 ? " transaction" : " transactions"))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 6
    }
  }, React.createElement(Stepper, { label: monthLabel(month), onPrev: () => setMonth(Money.shiftMonth(month, -1)), onNext: () => setMonth(Money.shiftMonth(month, 1)), onToday: month === today.slice(0, 7) ? null : () => setMonth(today.slice(0, 7)) }), /*#__PURE__*/React.createElement(Button, {
    icon: ICONS.download,
    onClick: () => downloadCSV(state.transactions, state)
  }, "All transactions as CSV"), /*#__PURE__*/React.createElement(Button, {
    icon: ICONS.download,
    variant: "primary",
    onClick: onPrint
  }, "Print or save as PDF"))), /*#__PURE__*/React.createElement("div", {
    className: "rp-tabs",
    style: {
      display: "flex",
      borderBottom: "1px solid var(--border)"
    }
  }, [{
    id: "income-statement",
    label: "Income statement",
    sub: "Money in, minus money out"
  }, {
    id: "ledger",
    label: "Personal ledger",
    sub: "Every transaction"
  }, {
    id: "cash-flow",
    label: "Cash flow",
    sub: "Cash at the start and end"
  }, {
    id: "expected-actual",
    label: "Planned and actual",
    sub: "What was paid, what wasn't"
  }, {
    id: "summary",
    label: "Health summary",
    sub: "Your score and advice"
  }].map(t => /*#__PURE__*/React.createElement("button", {
    key: t.id,
    onClick: () => setTab(t.id),
    style: {
      all: "unset",
      cursor: "pointer",
      flex: 1,
      padding: "12px 16px",
      borderRight: "1px solid var(--border)",
      borderBottom: tab === t.id ? "2px solid var(--accent)" : "2px solid transparent",
      background: tab === t.id ? "var(--panel)" : "var(--panel-alt)",
      display: "flex",
      flexDirection: "column",
      gap: 3
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 13,
      fontWeight: 700,
      color: tab === t.id ? "var(--text)" : "var(--muted)"
    }
  }, t.label), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, t.sub))))), tab === "income-statement" && /*#__PURE__*/React.createElement(IncomeStatement, { computed: stats }), tab === "ledger" && /*#__PURE__*/React.createElement(PersonalLedger, { computed: stats }), tab === "cash-flow" && /*#__PURE__*/React.createElement(CashFlow, { computed: stats }), tab === "summary" && /*#__PURE__*/React.createElement(HealthSummary, { computed: stats }), tab === "expected-actual" && /*#__PURE__*/React.createElement(ExpectedActualReport, { month }));
}

// ============================================================================
// REPORT 1 · Income Statement
// ============================================================================
function IncomeStatement({ computed }) {
  const { state } = useStore();
  const inc = computed.monthIncome;
  const exp = computed.monthExpense;
  const surplus = inc - exp;
  const byCat = computed.byCategory;
  const incomeBySource = {};
  for (const t of computed.transactionsThisMonth.filter(x => x.kind === "income")) {
    incomeBySource[t.particular] = (incomeBySource[t.particular] || 0) + t.amount;
  }
  const sources = Object.entries(incomeBySource).map(([n, a]) => ({
    name: n,
    amount: a
  })).sort((a, b) => b.amount - a.amount);
  const debtCatId = state.categories.find(c => c.id === "cat-debt")?.id;
  const debtPay = byCat.find(c => c.categoryId === debtCatId)?.amount || 0;
  return /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: "20px 26px"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Personal Income Statement"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "4px 0 4px",
      fontFamily: "var(--font-display)",
      fontSize: 22,
      fontWeight: "var(--display-weight)",
      letterSpacing: "var(--tracking)"
    }
  }, "For the month ended ", new Date(computed.year, computed.month + 1, 0).toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, "Cash basis \xB7 \u20B1"), /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      marginTop: 18,
      fontSize: 13
    }
  }, /*#__PURE__*/React.createElement("tbody", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "14px 0 6px",
      fontSize: 12.5,
      letterSpacing: "0",
      textTransform: "none",
      color: "var(--up)",
      fontWeight: 700,
      borderBottom: "1px solid var(--border)"
    }
  }, "Inflows \xB7 Earnings")), sources.length === 0 ? /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "10px 0",
      color: "var(--faint)"
    }
  }, "No income recorded this month.")) : sources.map(s => /*#__PURE__*/React.createElement("tr", {
    key: s.name,
    style: {
      borderBottom: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0"
    }
  }, s.name), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontVariantNumeric: "tabular-nums"
    }
  }, fmtMoney(s.amount, {
    dec: 2
  })))), /*#__PURE__*/React.createElement("tr", {
    style: {
      borderBottom: "2px solid var(--text)",
      background: "var(--panel-alt)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "10px 0",
      fontWeight: 700
    }
  }, "Total inflows"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "10px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontVariantNumeric: "tabular-nums"
    }
  }, fmtMoney(inc, {
    dec: 2
  }))), /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "18px 0 6px",
      fontSize: 12.5,
      letterSpacing: "0",
      textTransform: "none",
      color: "var(--down)",
      fontWeight: 700,
      borderBottom: "1px solid var(--border)"
    }
  }, "Outflows \xB7 By category")), byCat.length === 0 ? /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "10px 0",
      color: "var(--faint)"
    }
  }, "No expenses recorded.")) : byCat.map(c => /*#__PURE__*/React.createElement("tr", {
    key: c.categoryId,
    style: {
      borderBottom: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0"
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      background: c.category?.color || "var(--muted)",
      display: "inline-block",
      marginRight: 8
    }
  }), c.category?.name || "Uncategorized"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontVariantNumeric: "tabular-nums"
    }
  }, "(", fmtMoney(c.amount, {
    dec: 2
  }), ")"))), /*#__PURE__*/React.createElement("tr", {
    style: {
      borderBottom: "2px solid var(--text)",
      background: "var(--panel-alt)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "10px 0",
      fontWeight: 700
    }
  }, "Total outflows"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "10px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontVariantNumeric: "tabular-nums"
    }
  }, "(", fmtMoney(exp, {
    dec: 2
  }), ")")), debtPay > 0 && /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "18px 0 4px",
      fontSize: 12.5,
      letterSpacing: "0",
      textTransform: "none",
      color: "var(--muted)",
      fontWeight: 700
    }
  }, "Of which \xB7 debt servicing"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "18px 0 4px",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      color: "var(--muted)",
      fontVariantNumeric: "tabular-nums"
    }
  }, fmtMoney(debtPay, {
    dec: 2
  }))), /*#__PURE__*/React.createElement("tr", {
    style: {
      background: "var(--accent-soft)",
      borderTop: "2px solid var(--accent)",
      borderBottom: "2px solid var(--accent)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "16px 0",
      fontWeight: 700,
      fontSize: 14,
      color: "var(--accent)"
    }
  }, "NET FINANCIAL SURPLUS"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "16px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontSize: 18,
      color: surplus >= 0 ? "var(--accent)" : "var(--down)",
      fontVariantNumeric: "tabular-nums"
    }
  }, surplus >= 0 ? "+" : "−", fmtMoney(Math.abs(surplus), {
    dec: 2
  }))), /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0",
      color: "var(--muted)",
      fontSize: 12.5
    }
  }, "Savings rate"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      color: "var(--muted)",
      fontSize: 12.5
    }
  }, inc ? fmtPct(surplus / inc, 1) : "—"))))));
}

// ============================================================================
// REPORT 2 · Personal Ledger
// ============================================================================
function PersonalLedger({ computed }) {
  const { state } = useStore();
  const goalName = id => (state.goals.find(g => g.id === id) || {}).name || "a goal";
  // Goal money sits right after its day's transactions, so the balance follows the cash.
  const rows = [...computed.transactionsThisMonth, ...computed.kept.map(e => ({ id: "k" + e.id, date: e.date, goal: true, kind: e.amount > 0 ? "income" : "expense", amount: Math.abs(e.amount), particular: (e.amount > 0 ? "Kept in goal: " : "Spent from goal: ") + goalName(e.goalId) }))].sort((a, b) => a.date.localeCompare(b.date) || !!a.goal - !!b.goal || (a.kind !== "income") - (b.kind !== "income"));
  const opening = computed.opening;
  let bal = opening;
  return /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: "20px 26px"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Personal Ledger"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "4px 0 4px",
      fontFamily: "var(--font-display)",
      fontSize: 22,
      fontWeight: "var(--display-weight)",
      letterSpacing: "var(--tracking)"
    }
  }, "Full transaction journal"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, rows.length, " entries \xB7 running balance \xB7 \u20B1"), rows.length === 0 ? /*#__PURE__*/React.createElement(Empty, {
    title: "No transactions this month",
    body: "Log some to populate the ledger.",
    padding: 40
  }) : /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      marginTop: 18,
      fontSize: 13
    }
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    style: {
      background: "var(--panel-alt)",
      borderTop: "2px solid var(--text)",
      borderBottom: "2px solid var(--text)"
    }
  }, /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px"
    })
  }, "Date"), /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px"
    })
  }, "Particular"), /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px"
    })
  }, "Category"), /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right"
    })
  }, "Debit (in)"), /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right"
    })
  }, "Credit (out)"), /*#__PURE__*/React.createElement("th", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right"
    })
  }, "Running balance"))), /*#__PURE__*/React.createElement("tbody", null, /*#__PURE__*/React.createElement("tr", {
    style: {
      borderBottom: "1px solid var(--border)",
      background: "var(--panel-alt)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 12px",
      mono: true,
      color: "var(--muted)",
      weight: 700
    })
  }, fmtDate(rows[0].date)), /*#__PURE__*/React.createElement("td", {
    colSpan: 4,
    style: cellStyle({
      pad: "10px 12px",
      weight: 700,
      color: "var(--muted)"
    })
  }, "Opening balance \xB7 brought forward"), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right",
      mono: true,
      weight: 700
    })
  }, fmtMoney(opening, {
    dec: 2
  }))), rows.map(r => {
    bal += r.kind === "income" ? r.amount : r.chargedCreditId ? 0 : -r.amount;
    const cat = state.categories.find(c => c.id === r.categoryId);
    return /*#__PURE__*/React.createElement("tr", {
      key: r.id,
      style: {
        borderBottom: "1px solid var(--border)"
      }
    }, /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px",
        mono: true,
        color: "var(--muted)"
      })
    }, fmtDate(r.date)), /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px"
      })
    }, r.particular), /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px"
      })
    }, cat ? /*#__PURE__*/React.createElement(Chip, null, /*#__PURE__*/React.createElement("span", {
      style: {
        width: 6,
        height: 6,
        background: cat.color,
        display: "inline-block",
        marginRight: 4
      }
    }), cat.name) : "—"), /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px",
        align: "right",
        mono: true,
        weight: 600,
        color: "var(--up)"
      })
    }, r.kind === "income" ? fmtMoney(r.amount, {
      dec: 2
    }) : ""), /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px",
        align: "right",
        mono: true,
        weight: 600,
        color: "var(--down)"
      })
    }, r.kind === "expense" ? fmtMoney(r.amount, {
      dec: 2
    }) : ""), /*#__PURE__*/React.createElement("td", {
      style: cellStyle({
        pad: "8px 12px",
        align: "right",
        mono: true,
        weight: 600
      })
    }, fmtMoney(bal, {
      dec: 2
    })));
  }), /*#__PURE__*/React.createElement("tr", {
    style: {
      borderTop: "2px solid var(--text)",
      borderBottom: "2px solid var(--text)",
      background: "var(--panel-alt)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    colSpan: 3,
    style: cellStyle({
      pad: "10px 12px",
      weight: 700
    })
  }, "TOTALS"), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right",
      mono: true,
      weight: 700,
      color: "var(--up)"
    })
  }, fmtMoney(rows.filter(r => r.kind === "income").reduce((s, r) => s + r.amount, 0), {
    dec: 2
  })), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right",
      mono: true,
      weight: 700,
      color: "var(--down)"
    })
  }, fmtMoney(rows.filter(r => r.kind === "expense").reduce((s, r) => s + r.amount, 0), {
    dec: 2
  })), /*#__PURE__*/React.createElement("td", {
    style: cellStyle({
      pad: "10px 12px",
      align: "right",
      mono: true,
      weight: 700
    })
  }, fmtMoney(bal, {
    dec: 2
  })))))));
}

// ============================================================================
// REPORT 3 · Cash Flow
// ============================================================================
function CashFlow({ computed }) {
  const { state } = useStore();
  const inc = computed.monthIncome;
  const exp = computed.monthExpense;
  const opening = computed.opening;
  const close = computed.closing, change = Money.r2(close - opening), kept = computed.setAside, spent = computed.fromGoals, card = computed.onCard, gap = computed.gap;
  const byCat = computed.byCategory;
  const Line = ({
    label,
    value,
    indent,
    sub,
    bold
  }) => /*#__PURE__*/React.createElement("tr", {
    style: {
      borderBottom: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: indent ? "8px 0 8px 24px" : "8px 0",
      fontSize: 13,
      fontWeight: bold ? 700 : 500,
      color: sub ? "var(--muted)" : "var(--text)"
    }
  }, label), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "8px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontWeight: bold ? 700 : 500,
      fontVariantNumeric: "tabular-nums",
      color: sub ? "var(--muted)" : value < 0 ? "var(--down)" : "var(--text)"
    }
  }, value < 0 ? `(${fmtMoney(Math.abs(value), {
    dec: 2
  })})` : fmtMoney(value, {
    dec: 2
  })));
  return /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: "20px 26px"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Full Cash Flow Report"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "4px 0 4px",
      fontFamily: "var(--font-display)",
      fontSize: 22,
      fontWeight: "var(--display-weight)",
      letterSpacing: "var(--tracking)"
    }
  }, "Cash movements this month"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      fontFamily: "var(--font-mono)"
    }
  }, "From opening cash to closing cash"), React.createElement("div", { className: "lx-row lx-wrap", style: { marginTop: 10 } }, React.createElement(OpeningCash, null), React.createElement(ReconcileButton, { size: "sm" })), gap !== 0 && React.createElement("div", { className: "lx-note", style: { marginTop: 12 } }, gap > 0 ? "You hold " + fmtMoney(gap, { dec: 2 }) + " more than your records explain. Reconcile to record what it was." : "You hold " + fmtMoney(-gap, { dec: 2 }) + " less than your records say. Reconcile to record what it was."), /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      marginTop: 18
    }
  }, /*#__PURE__*/React.createElement("tbody", null, /*#__PURE__*/React.createElement(Line, {
    label: "Opening cash",
    value: opening,
    bold: true
  }), /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "16px 0 4px",
      fontSize: 12.5,
      letterSpacing: "0",
      textTransform: "none",
      color: "var(--up)",
      fontWeight: 700,
      borderBottom: "1px solid var(--border)"
    }
  }, "Cash inflows")), /*#__PURE__*/React.createElement(Line, {
    label: "Income (all sources)",
    value: inc,
    indent: true
  }), /*#__PURE__*/React.createElement(Line, {
    label: "Total cash inflows",
    value: inc,
    bold: true
  }), /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", {
    colSpan: 2,
    style: {
      padding: "16px 0 4px",
      fontSize: 12.5,
      letterSpacing: "0",
      textTransform: "none",
      color: "var(--down)",
      fontWeight: 700,
      borderBottom: "1px solid var(--border)"
    }
  }, "Cash outflows \xB7 by category")), byCat.map(c => /*#__PURE__*/React.createElement(Line, {
    key: c.categoryId,
    label: c.category?.name || "Uncategorized",
    value: -c.amount,
    indent: true
  })), /*#__PURE__*/React.createElement(Line, {
    label: "Total cash outflows",
    value: -exp,
    bold: true
  }), kept > 0 && React.createElement(Line, { label: "Spending that went into your goals, still yours", value: kept }), spent < 0 && React.createElement(Line, { label: "Spent from your goals", value: spent }), card > 0 && React.createElement(Line, { label: "Charged to credit cards, not paid in cash", value: card }), /*#__PURE__*/React.createElement("tr", {
    style: {
      background: "var(--accent-soft)",
      borderTop: "2px solid var(--accent)",
      borderBottom: "2px solid var(--accent)"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "16px 0",
      fontWeight: 700,
      fontSize: 14,
      color: "var(--accent)"
    }
  }, "NET CHANGE IN CASH"), /*#__PURE__*/React.createElement("td", {
    style: {
      padding: "16px 0",
      textAlign: "right",
      fontFamily: "var(--font-num)",
      fontWeight: 700,
      fontSize: 16,
      color: change >= 0 ? "var(--accent)" : "var(--down)",
      fontVariantNumeric: "tabular-nums"
    }
  }, change >= 0 ? "+" : "", fmtMoney(change, {
    dec: 2
  }))), /*#__PURE__*/React.createElement(Line, {
    label: "Closing cash",
    value: close,
    bold: true
  }), gap !== 0 && React.createElement(Line, { label: gap > 0 ? "Cash you have that no record explains" : "Cash missing from your balances", value: gap }), gap !== 0 && React.createElement(Line, { label: "Cash on hand", value: Money.r2(close + gap), bold: true })))));
}

// ============================================================================
// REPORT 4 · Health Summary
// ============================================================================

function HealthSummary({ computed }) {
  const { state } = useStore();
  const H = computed.health;
  const insights = generateInsights(state, computed);
  const warnings = insights.filter(i => i.kind === "warn");
  const suggestions = insights.filter(i => i.kind === "suggest");
  const wins = insights.filter(i => i.kind === "praise");
  return /*#__PURE__*/React.createElement(Panel, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: "20px 26px"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: "var(--muted)",
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700
    }
  }, "Financial Health Summary"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "4px 0 4px",
      fontFamily: "var(--font-display)",
      fontSize: 22,
      fontWeight: "var(--display-weight)",
      letterSpacing: "var(--tracking)"
    }
  }, "Your score, and what to do next"), H && /*#__PURE__*/React.createElement("div", {
    style: {
      display: "grid",
      gridTemplateColumns: "repeat(4, 1fr)",
      gap: 14,
      marginTop: 16
    }
  }, /*#__PURE__*/React.createElement(MiniBox, {
    label: "Health score",
    value: `${H.composite} / 100`,
    accent: true
  }), /*#__PURE__*/React.createElement(MiniBox, {
    label: "Status",
    value: H.rating
  }), /*#__PURE__*/React.createElement(MiniBox, {
    label: "Loan payments, share of income",
    value: H.dti == null ? "—" : fmtPct(H.dti, 1),
    color: H.dti == null ? "var(--text)" : H.dti > 0.36 ? "var(--down)" : "var(--up)"
  }), /*#__PURE__*/React.createElement(MiniBox, {
    label: "Savings rate",
    value: H.savingsRate != null ? fmtPct(H.savingsRate, 1) : "—",
    color: H.savingsRate >= 0.2 ? "var(--up)" : H.savingsRate < 0 ? "var(--down)" : "var(--text)"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 24,
      display: "grid",
      gridTemplateColumns: "1fr 1fr 1fr",
      gap: 16
    }
  }, [{
    title: "Watch list",
    tone: "var(--down)",
    items: warnings
  }, {
    title: "Recommendations",
    tone: "var(--accent)",
    items: suggestions
  }, {
    title: "Wins",
    tone: "var(--up)",
    items: wins
  }].map(sec => /*#__PURE__*/React.createElement("div", {
    key: sec.title
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: sec.tone,
      letterSpacing: "0",
      textTransform: "none",
      fontWeight: 700,
      marginBottom: 10
    }
  }, sec.title), sec.items.length === 0 ? /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--muted)"
    }
  }, "Nothing here.") : /*#__PURE__*/React.createElement("ul", {
    style: {
      margin: 0,
      paddingLeft: 18,
      fontSize: 13.5,
      lineHeight: 1.6,
      display: "flex",
      flexDirection: "column",
      gap: 8
    }
  }, sec.items.map((i, idx) => /*#__PURE__*/React.createElement("li", {
    key: idx
  }, /*#__PURE__*/React.createElement("strong", null, i.title), /*#__PURE__*/React.createElement("div", {
    style: {
      color: "var(--muted)",
      marginTop: 2
    }
  }, i.body)))))))));
}

// ---------------------------------------------------------------------------
// Expected vs actual, for one month (numbers from monthPlan)
// ---------------------------------------------------------------------------
function ExpectedActualReport({ month }) {
  const { state } = useStore(), h = React.createElement, plan = monthPlan(state, month, todayISO(), useFx().rate);
  const money = n => fmtMoney(n, { dec: 2 }), diff = n => (n > 0 ? "+" : "") + money(n), out = { planned: plan.out.planned, actual: plan.out.actual };
  const row = (label, x, good) => h("tr", null, h("td", null, h("strong", null, label)), h("td", { className: "r lx-num" }, money(x.planned)), h("td", { className: "r lx-num" }, money(x.actual)), h("td", { className: "r lx-num", style: { color: Math.abs(x.actual - x.planned) < .005 ? null : good(x.actual - x.planned) ? "var(--up)" : "var(--down)" } }, diff(Money.r2(x.actual - x.planned))));
  const list = (title, rows, done, none) => h("section", { className: "lx-card rp-card" }, h("div", { className: "hd" }, h("h2", { className: "lx-h" }, title)),
    !rows.length ? h(Empty, { title: none, padding: 30 }) : h("table", { className: "lx-table" }, h("thead", null, h("tr", null, h("th", null, "Date"), h("th", null, "Name"), h("th", { className: "r" }, "Planned"), h("th", { className: "r" }, done))),
      h("tbody", null, rows.map(x => h("tr", { key: x.id }, h("td", { style: { whiteSpace: "nowrap" } }, fmtDate(x.date)), h("td", null, h("strong", null, x.name)), h("td", { className: "r lx-num" }, x.unplanned ? h("span", { className: "lx-muted" }, "Not planned") : money(x.planned)), h("td", { className: "r lx-num" }, x.actual == null ? h("span", { className: "lx-muted" }, "Not yet") : money(x.actual)))))));
  return h(React.Fragment, null,
    h("section", { className: "lx-card rp-card" }, h("div", { className: "hd" }, h("div", null, h("h2", { className: "lx-h" }, "Planned and actual, " + monthLabel(month)), h("div", { className: "lx-small lx-muted" }, "Paid items count in the month they were paid. Unpaid ones count in the month they're due."))),
      h("table", { className: "lx-table" }, h("thead", null, h("tr", null, h("th", null, ""), h("th", { className: "r" }, "Planned"), h("th", { className: "r" }, "Actual"), h("th", { className: "r" }, "Difference"))),
        h("tbody", null, row("Income", plan.in, d => d > 0), row("Spending", out, d => d < 0), row("Kept", { planned: Money.r2(plan.in.planned - out.planned), actual: Money.r2(plan.in.actual - out.actual) }, d => d > 0)))),
    list("Income", plan.income, "Received", "No paydays in this month"), list("Bills and spending", plan.bills, "Paid", "No bills in this month"));
}

Object.assign(window, {
  ReportScreen,
  IncomeStatement,
  PersonalLedger,
  CashFlow,
  HealthSummary
});
