import { formatINR, getNextDayOfMonthIST, toISTDateKey, toISTMonthKey } from '@/lib/format';
import type {
  AccountBalance,
  CreditCardSummary,
  EmiRecord,
  LoanSummary,
  TransactionRecord,
} from '@/lib/types';

export type FindingSeverity = 'critical' | 'warning' | 'tip';
export type FindingCategory = 'loan' | 'card' | 'cashflow' | 'tracking' | 'emergency';

export interface AdvisorFinding {
  id: string;
  severity: FindingSeverity;
  category: FindingCategory;
  titleHindi: string;
  detailHindi: string;
  actionHindi: string;
}

export interface AdvisorLoanRank {
  id: string;
  loanName: string;
  lender: string;
  interestRate: number;
  principal: number;
  principalPaid: number;
  remainingBalance: number;
  emiAmount: number;
  pendingEmis: number;
  overdueCount: number;
  nextDueDate: string | null;
}

export interface AdvisorCardDetail {
  id: string;
  cardName: string;
  issuer: string;
  outstanding: number;
  creditLimit: number;
  utilPct: number;
  dueDateDay: number;
  daysLeft: number;
}

export interface FinanceAuditSnapshot {
  asOfDateIST: string;
  netWorth: number;
  totalAssets: number;
  cashInHand: number;
  bankAndUpi: number;
  totalLoanPrincipal: number;
  totalLoanOutstanding: number;
  totalPrincipalPaid: number;
  totalCardOutstanding: number;
  totalCardLimit: number;
  overallCardUtilPct: number;
  monthlyEmiTotal: number;
  thisMonthIncome: number;
  thisMonthExpense: number;
  avgMonthlyIncome: number;
  avgMonthlyExpense: number;
  savingsRatePct: number | null;
  emiToIncomePct: number | null;
  emergencyMonths: number | null;
  overdueEmiCount: number;
  overdueEmiAmount: number;
  upcoming15dEmiAmount: number;
  upcoming7dCardDueAmount: number;
  uncategorizedExpenseCount: number;
  uncategorizedExpenseAmount: number;
  unnotedLargeExpenseCount: number;
  pendingImportsCount: number;
  topExpenseCategories: { name: string; amount: number; pct: number }[];
  loansRankedByInterest: AdvisorLoanRank[];
  cardsDetail: AdvisorCardDetail[];
}

export interface FinanceAuditReport {
  healthScore: number;
  gradeLabelHindi: string;
  snapshot: FinanceAuditSnapshot;
  mistakes: AdvisorFinding[];
  strengthsHindi: string[];
  stepByStepPlanHindi: string[];
}

export interface FinanceAuditInput {
  accounts: AccountBalance[];
  transactions: TransactionRecord[];
  loans: LoanSummary[];
  emis: EmiRecord[];
  cards: CreditCardSummary[];
  pendingImportsCount: number;
  todayKey?: string;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function buildFinanceAudit(input: FinanceAuditInput): FinanceAuditReport {
  const todayKey = input.todayKey ?? toISTDateKey(new Date());
  const thisMonthKey = todayKey.slice(0, 7);
  const refDate = new Date(`${todayKey}T12:00:00+05:30`);
  const in15DaysKey = toISTDateKey(new Date(refDate.getTime() + 15 * 86_400_000));

  const cashInHand = round2(
    input.accounts
      .filter((a) => a.account_type === 'cash')
      .reduce((s, a) => s + Number(a.current_balance), 0)
  );
  const bankAndUpi = round2(
    input.accounts
      .filter((a) => a.account_type === 'bank' || a.account_type === 'upi')
      .reduce((s, a) => s + Number(a.current_balance), 0)
  );
  const totalAssets = round2(cashInHand + bankAndUpi);

  const totalLoanPrincipal = round2(
    input.loans.reduce((s, l) => s + Number(l.principal), 0)
  );
  const totalLoanOutstanding = round2(
    input.loans.reduce((s, l) => s + Number(l.outstanding_balance), 0)
  );
  const totalPrincipalPaid = round2(
    Math.max(0, totalLoanPrincipal - totalLoanOutstanding)
  );
  const monthlyEmiTotal = round2(
    input.loans
      .filter((l) => l.pending_emis > 0)
      .reduce((s, l) => s + Number(l.emi_amount), 0)
  );

  const totalCardOutstanding = round2(
    input.cards.reduce((s, c) => s + Number(c.outstanding), 0)
  );
  const totalCardLimit = round2(
    input.cards.reduce((s, c) => s + Number(c.credit_limit), 0)
  );
  const overallCardUtilPct =
    totalCardLimit > 0 ? Math.round((totalCardOutstanding / totalCardLimit) * 1000) / 10 : 0;

  const netWorth = round2(totalAssets - (totalLoanOutstanding + totalCardOutstanding));

  // Monthly cashflows (up to last 3 active non-transfer months)
  const monthBuckets = new Map<string, { income: number; expense: number }>();
  const categoryTotals = new Map<string, number>();
  let thisMonthIncome = 0;
  let thisMonthExpense = 0;
  let uncategorizedExpenseCount = 0;
  let uncategorizedExpenseAmount = 0;
  let unnotedLargeExpenseCount = 0;
  let totalAllTimeExpense = 0;

  for (const tx of input.transactions) {
    if (tx.type === 'transfer') continue;
    const amt = Number(tx.amount);
    const monthKey = toISTMonthKey(tx.occurred_at);
    const bucket = monthBuckets.get(monthKey) ?? { income: 0, expense: 0 };

    if (tx.type === 'cash_in') {
      bucket.income += amt;
      if (monthKey === thisMonthKey) thisMonthIncome += amt;
    } else if (tx.type === 'cash_out') {
      bucket.expense += amt;
      totalAllTimeExpense += amt;
      if (monthKey === thisMonthKey) thisMonthExpense += amt;

      const catName = tx.category?.name ?? 'Uncategorized';
      categoryTotals.set(catName, (categoryTotals.get(catName) ?? 0) + amt);
      if (!tx.category_id) {
        uncategorizedExpenseCount += 1;
        uncategorizedExpenseAmount += amt;
      }
      if (amt >= 1000 && !tx.note?.trim() && !tx.party_id) {
        unnotedLargeExpenseCount += 1;
      }
    }
    monthBuckets.set(monthKey, bucket);
  }

  const recentMonths = Array.from(monthBuckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 3);

  const avgMonthlyIncome =
    recentMonths.length > 0
      ? round2(recentMonths.reduce((s, [, v]) => s + v.income, 0) / recentMonths.length)
      : 0;
  const avgMonthlyExpense =
    recentMonths.length > 0
      ? round2(recentMonths.reduce((s, [, v]) => s + v.expense, 0) / recentMonths.length)
      : 0;

  const savingsRatePct =
    avgMonthlyIncome > 0
      ? Math.round(((avgMonthlyIncome - avgMonthlyExpense) / avgMonthlyIncome) * 1000) / 10
      : null;

  const emiToIncomePct =
    avgMonthlyIncome > 0
      ? Math.round((monthlyEmiTotal / avgMonthlyIncome) * 1000) / 10
      : null;

  const emergencyMonths =
    avgMonthlyExpense > 0 ? Math.round((totalAssets / avgMonthlyExpense) * 10) / 10 : null;

  const overdueEmis = input.emis.filter(
    (e) => e.status === 'pending' && e.due_date < todayKey
  );
  const overdueEmiCount = overdueEmis.length;
  const overdueEmiAmount = round2(
    overdueEmis.reduce((s, e) => s + Number(e.amount), 0)
  );
  const upcoming15dEmis = input.emis.filter(
    (e) => e.status === 'pending' && e.due_date >= todayKey && e.due_date <= in15DaysKey
  );
  const upcoming15dEmiAmount = round2(
    upcoming15dEmis.reduce((s, e) => s + Number(e.amount), 0)
  );

  const overdueByLoan = new Map<string, number>();
  for (const e of overdueEmis) {
    overdueByLoan.set(e.loan_id, (overdueByLoan.get(e.loan_id) ?? 0) + 1);
  }

  const loansRankedByInterest: AdvisorLoanRank[] = input.loans
    .filter((l) => Number(l.outstanding_balance) > 0 || l.pending_emis > 0)
    .map((l) => ({
      id: l.id,
      loanName: l.loan_name,
      lender: l.lender,
      interestRate: Number(l.interest_rate),
      principal: Number(l.principal),
      principalPaid: round2(Math.max(0, Number(l.principal) - Number(l.outstanding_balance))),
      remainingBalance: Number(l.outstanding_balance),
      emiAmount: Number(l.emi_amount),
      pendingEmis: l.pending_emis,
      overdueCount: overdueByLoan.get(l.id) ?? 0,
      nextDueDate: l.next_emi_due_date,
    }))
    .sort((a, b) => b.interestRate - a.interestRate);

  const cardsDetail: AdvisorCardDetail[] = input.cards.map((c) => {
    const nextDue = getNextDayOfMonthIST(c.due_date, refDate);
    return {
      id: c.id,
      cardName: c.card_name,
      issuer: c.issuer,
      outstanding: Number(c.outstanding),
      creditLimit: Number(c.credit_limit),
      utilPct: Number(c.utilization_pct),
      dueDateDay: c.due_date,
      daysLeft: nextDue.daysLeft,
    };
  });

  const upcoming7dCardDueAmount = round2(
    cardsDetail
      .filter((c) => c.outstanding > 0 && c.daysLeft <= 7)
      .reduce((s, c) => s + c.outstanding, 0)
  );

  const topExpenseCategories = Array.from(categoryTotals.entries())
    .map(([name, amount]) => ({
      name,
      amount: round2(amount),
      pct: totalAllTimeExpense > 0 ? Math.round((amount / totalAllTimeExpense) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  // Detect Mistakes & Financial Risks in Hindi
  const mistakes: AdvisorFinding[] = [];
  const strengthsHindi: string[] = [];
  let score = 100;

  if (overdueEmiCount > 0) {
    score -= Math.min(25, overdueEmiCount * 10);
    mistakes.push({
      id: 'overdue_emis',
      severity: 'critical',
      category: 'loan',
      titleHindi: `${overdueEmiCount} लोन EMI ओवरड्यू (बकाया) हैं — ${formatINR(overdueEmiAmount)}`,
      detailHindi: `आपके ${overdueEmiCount} EMI की तारीख निकल चुकी है। EMI लेट होने पर बैंक लेट पेनल्टी (2%–3% + GST) लगाता है और CIBIL स्कोर को भी भारी नुकसान होता है।`,
      actionHindi: 'सबसे पहले /loans पेज पर जाकर इन बकाया EMIs का भुगतान करें और "Mark Paid" अपडेट करें।',
    });
  } else if (input.loans.length > 0) {
    strengthsHindi.push('कोई भी लोन EMI ओवरड्यू नहीं है — पेमेंट अनुशासन अच्छा है।');
  }

  const highUtilCards = cardsDetail.filter((c) => c.utilPct > 30);
  if (highUtilCards.length > 0) {
    const worst = [...highUtilCards].sort((a, b) => b.utilPct - a.utilPct)[0];
    const isSevere = worst.utilPct > 50 || overallCardUtilPct > 40;
    score -= isSevere ? 18 : 10;
    mistakes.push({
      id: 'card_utilization',
      severity: isSevere ? 'critical' : 'warning',
      category: 'card',
      titleHindi: `क्रेडिट कार्ड उपयोग ${worst.utilPct}% (${worst.cardName}) — 30% की सुरक्षित सीमा से ज्यादा`,
      detailHindi: `क्रेडिट कार्ड लिमिट का 30% से ज्यादा इस्तेमाल करने पर CIBIL स्कोर कम होता है। अगर पूरा बिल न चुकाया जाए तो 36%–42% सालाना ब्याज लगता है जो किसी भी लोन से महंगा है।`,
      actionHindi: `बिल जनरेट होने से पहले ${worst.cardName} में आंशिक पेमेंट (Transfer) करके उपयोग को 30% के नीचे लाएँ।`,
    });
  } else if (input.cards.length > 0) {
    strengthsHindi.push(
      `क्रेडिट कार्ड उपयोग ${overallCardUtilPct}% है (30% सुरक्षित सीमा के अंदर)।`
    );
  }

  const shortTermDue = round2(overdueEmiAmount + upcoming15dEmiAmount + upcoming7dCardDueAmount);
  if (shortTermDue > 0 && bankAndUpi < shortTermDue) {
    score -= 18;
    mistakes.push({
      id: 'liquidity_crunch',
      severity: 'critical',
      category: 'cashflow',
      titleHindi: `अगले 15 दिनों की देनदारी (${formatINR(shortTermDue)}) के मुकाबले Bank + UPI बैलेंस (${formatINR(bankAndUpi)}) कम है`,
      detailHindi: `आने वाली EMI और कार्ड बिल के लिए बैंक/UPI में पर्याप्त लिक्विड पैसा नहीं है। बाउंस होने पर NACH बाउंस चार्ज लग सकता है।`,
      actionHindi: `तुरंत ${formatINR(shortTermDue - bankAndUpi)} का इंतजाम करें या कैश को बैंक में जमा (Transfer) करें।`,
    });
  }

  if (emiToIncomePct !== null) {
    if (emiToIncomePct > 40) {
      score -= emiToIncomePct > 55 ? 20 : 12;
      mistakes.push({
        id: 'high_dti',
        severity: emiToIncomePct > 50 ? 'critical' : 'warning',
        category: 'loan',
        titleHindi: `EMI का बोझ आपकी औसत मासिक आय का ${emiToIncomePct}% है (40% से ज्यादा जोखिम)`,
        detailHindi: `फाइनेंशियल नियम के अनुसार कुल EMI आपकी आय के 35%–40% से कम होनी चाहिए। अभी ${formatINR(monthlyEmiTotal)} हर महीने EMI में जा रहा है।`,
        actionHindi: 'नया लोन या No-Cost EMI बिल्कुल न लें और बोनस/एक्स्ट्रा बचत से सबसे महंगे लोन का प्रिंसिपल कम करें।',
      });
    } else if (monthlyEmiTotal > 0) {
      strengthsHindi.push(`मासिक EMI लोड आय के ${emiToIncomePct}% पर नियंत्रण में है।`);
    }
  }

  const highInterestLoans = loansRankedByInterest.filter((l) => l.interestRate >= 11);
  if (highInterestLoans.length > 0 || loansRankedByInterest.length >= 2) {
    const topLoan = loansRankedByInterest[0];
    if (topLoan) {
      if (topLoan.interestRate >= 12) score -= 8;
      mistakes.push({
        id: 'loan_avalanche_priority',
        severity: topLoan.interestRate >= 12 ? 'warning' : 'tip',
        category: 'loan',
        titleHindi: `लोन प्रीपेमेंट प्राथमिकता: पहले "${topLoan.loanName}" (${topLoan.interestRate}% ब्याज) पर फोकस करें`,
        detailHindi:
          totalCardOutstanding > 0
            ? `क्रेडिट कार्ड बकाया (${formatINR(totalCardOutstanding)}) सबसे महंगा होता है — पहले उसे पूरा चुकाएँ, उसके बाद सभी लोन में सबसे अधिक ब्याज वाला "${topLoan.loanName}" (बकाया ${formatINR(topLoan.remainingBalance)}) बंद करने से सबसे ज्यादा ब्याज बचेगा।`
            : `"${topLoan.loanName}" पर ${topLoan.interestRate}% सालाना ब्याज लग रहा है और ${formatINR(topLoan.remainingBalance)} मूलधन बाकी है।`,
        actionHindi: `हर महीने EMI के अलावा थोड़ा एक्स्ट्रा प्रिंसिपल प्रीपेमेंट सीधे "${topLoan.loanName}" में डालें (Debt Avalanche तरीका)।`,
      });
    }
  }

  if (savingsRatePct !== null) {
    if (savingsRatePct < 0) {
      score -= 20;
      mistakes.push({
        id: 'negative_savings',
        severity: 'critical',
        category: 'cashflow',
        titleHindi: `खर्च आय से ज्यादा है (बचत दर ${savingsRatePct}%)`,
        detailHindi: `पिछले महीनों के औसत में आय ${formatINR(avgMonthlyIncome)} और खर्च ${formatINR(avgMonthlyExpense)} है — हर महीने जेब या सेविंग्स से पैसा कम हो रहा है।`,
        actionHindi: 'गैर-जरूरी खर्च (Shopping, Dining, Subscriptions) को 20% घटाकर पहले महीने का कैशफ्लो पॉजिटिव करें।',
      });
    } else if (savingsRatePct < 20) {
      score -= 10;
      mistakes.push({
        id: 'low_savings',
        severity: 'warning',
        category: 'cashflow',
        titleHindi: `मासिक बचत दर सिर्फ ${savingsRatePct}% है (कम से कम 20%–30% होनी चाहिए)`,
        detailHindi: `50-30-20 फाइनेंस नियम के हिसाब से आय का कम से कम 20% बचाना जरूरी है ताकि लोन प्रीपेमेंट और इमरजेंसी फंड बन सके।`,
        actionHindi: `हर इनकम आते ही सबसे पहले 20% (${formatINR(avgMonthlyIncome * 0.2)}) अलग बचत खाते में ट्रांसफर करें।`,
      });
    } else {
      strengthsHindi.push(`बचत दर ${savingsRatePct}% है — 20% मानक से बेहतर है!`);
    }
  }

  if (emergencyMonths !== null && emergencyMonths < 3) {
    score -= emergencyMonths < 1 ? 14 : 8;
    mistakes.push({
      id: 'low_emergency_fund',
      severity: emergencyMonths < 1 ? 'critical' : 'warning',
      category: 'emergency',
      titleHindi: `इमरजेंसी फंड सिर्फ ${emergencyMonths} महीने के खर्च जितना (${formatINR(totalAssets)}) है`,
      detailHindi: `सुरक्षित फाइनेंस के लिए कम से कम 3 से 6 महीने के औसत खर्च (${formatINR(avgMonthlyExpense * 3)} से ${formatINR(avgMonthlyExpense * 6)}) जितना पैसा आसानी से उपलब्ध होना चाहिए।`,
      actionHindi: 'नए निवेश या बड़े खर्च से पहले 3 महीने का इमरजेंसी फंड (Sweep FD / अलग बैंक खाता) तैयार करें।',
    });
  } else if (emergencyMonths !== null && emergencyMonths >= 6) {
    strengthsHindi.push(`मजबूत इमरजेंसी सुरक्षा: ${emergencyMonths} महीने के खर्च का बैकअप मौजूद है।`);
  }

  if (uncategorizedExpenseCount > 0 || unnotedLargeExpenseCount > 0) {
    score -= 6;
    mistakes.push({
      id: 'tracking_gaps',
      severity: 'warning',
      category: 'tracking',
      titleHindi: `${uncategorizedExpenseCount} खर्च बिना कैटेगरी (${formatINR(uncategorizedExpenseAmount)}) और ${unnotedLargeExpenseCount} बड़े खर्च बिना नोट के हैं`,
      detailHindi: `बिना कैटेगरी और नोट के ₹1,000+ की एंट्री करने से पता नहीं चलता कि पैसा असल में कहाँ लीक हो रहा है।`,
      actionHindi: 'Cashbook में बिना कैटेगरी वाली एंट्री एडिट करके सही कैटेगरी लगाएँ और Settings में Category/Note को जरूरी बनाएँ।',
    });
  }

  if (totalAssets > 0 && cashInHand / totalAssets > 0.35 && cashInHand >= 10000) {
    score -= 4;
    mistakes.push({
      id: 'idle_cash_ratio',
      severity: 'tip',
      category: 'cashflow',
      titleHindi: `कुल पैसे का ${Math.round((cashInHand / totalAssets) * 100)}% (${formatINR(cashInHand)}) हाथ में कैश पड़ा है`,
      detailHindi: 'हाथ में ज्यादा कैश रखने पर छोटा-छोटा खर्च ट्रैक से छूटता है और कोई ब्याज भी नहीं मिलता।',
      actionHindi: 'जरूरत भर का कैश रखकर बाकी पैसा बैंक अकाउंट में Transfer करें ताकि ब्याज मिले या लोन EMI सुरक्षित रहे।',
    });
  }

  if (input.pendingImportsCount > 0) {
    mistakes.push({
      id: 'pending_imports',
      severity: 'tip',
      category: 'tracking',
      titleHindi: `${input.pendingImportsCount} बैंक/UPI ईमेल अलर्ट अप्रूवल के लिए पेंडिंग हैं`,
      detailHindi: 'जब तक /imports से इन अलर्ट को Approve नहीं किया जाएगा, आपका नेट वर्थ और मासिक खर्च पूरी तरह अपडेट नहीं दिखेगा।',
      actionHindi: '/imports पेज पर जाकर पेंडिंग बैंक अलर्ट रिव्यू करके Cashbook में जोड़ें।',
    });
  }

  const clampedScore = Math.max(15, Math.min(100, Math.round(score)));
  const gradeLabelHindi =
    clampedScore >= 80
      ? 'बेहतरीन वित्तीय स्थिति (Strong)'
      : clampedScore >= 60
      ? 'संतुलित, पर सुधार संभव (Moderate)'
      : clampedScore >= 40
      ? 'सुधार की जरूरत है (Needs Attention)'
      : 'तुरंत ध्यान दें (High Financial Stress)';

  const stepByStepPlanHindi: string[] = [];
  if (overdueEmiCount > 0 || upcoming7dCardDueAmount > 0) {
    stepByStepPlanHindi.push(
      `कदम 1 (तुरंत): बकाया EMIs (${formatINR(overdueEmiAmount)}) और 7 दिनों के अंदर ड्यू क्रेडिट कार्ड बिल (${formatINR(upcoming7dCardDueAmount)}) क्लियर करें ताकि पेनल्टी और CIBIL नुकसान रुके।`
    );
  }
  if (totalCardOutstanding > 0) {
    stepByStepPlanHindi.push(
      `कदम ${stepByStepPlanHindi.length + 1}: क्रेडिट कार्ड के सभी बकाया (${formatINR(totalCardOutstanding)}) को अगले बिल साइकल में शून्य करें — कार्ड का उपयोग हमेशा 30% से कम रखें।`
    );
  }
  if (loansRankedByInterest.length > 0) {
    const first = loansRankedByInterest[0];
    stepByStepPlanHindi.push(
      `कदम ${stepByStepPlanHindi.length + 1}: लोन फ्री प्लान (Avalanche): पहले "${first.loanName}" (${first.interestRate}% ब्याज, बाकी ${formatINR(first.remainingBalance)}) में हर एक्स्ट्रा रुपया प्रीपे करें।`
    );
  }
  if (emergencyMonths === null || emergencyMonths < 3) {
    stepByStepPlanHindi.push(
      `कदम ${stepByStepPlanHindi.length + 1}: इमरजेंसी सुरक्षा: कम से कम 3 महीने के खर्च (${formatINR(Math.max(15000, avgMonthlyExpense * 3))}) जितना फंड अलग बैंक/लिक्विड खाते में सुरक्षित रखें।`
    );
  }
  stepByStepPlanHindi.push(
    `कदम ${stepByStepPlanHindi.length + 1}: हर खर्च को कैटेगरी के साथ दर्ज करें और हर महीने की आय का कम से कम 20% पहले बचाकर ही बाकी खर्च करें।`
  );

  return {
    healthScore: clampedScore,
    gradeLabelHindi,
    snapshot: {
      asOfDateIST: todayKey,
      netWorth,
      totalAssets,
      cashInHand,
      bankAndUpi,
      totalLoanPrincipal,
      totalLoanOutstanding,
      totalPrincipalPaid,
      totalCardOutstanding,
      totalCardLimit,
      overallCardUtilPct,
      monthlyEmiTotal,
      thisMonthIncome: round2(thisMonthIncome),
      thisMonthExpense: round2(thisMonthExpense),
      avgMonthlyIncome,
      avgMonthlyExpense,
      savingsRatePct,
      emiToIncomePct,
      emergencyMonths,
      overdueEmiCount,
      overdueEmiAmount,
      upcoming15dEmiAmount,
      upcoming7dCardDueAmount,
      uncategorizedExpenseCount,
      uncategorizedExpenseAmount: round2(uncategorizedExpenseAmount),
      unnotedLargeExpenseCount,
      pendingImportsCount: input.pendingImportsCount,
      topExpenseCategories,
      loansRankedByInterest,
      cardsDetail,
    },
    mistakes,
    strengthsHindi,
    stepByStepPlanHindi,
  };
}

export function formatAuditPromptContext(report: FinanceAuditReport): string {
  const s = report.snapshot;
  const lines: string[] = [
    `LIVE SHARED FINANCE SNAPSHOT (Pawan & Dev CashBook, INR, IST Date: ${s.asOfDateIST}):`,
    `- Financial Health Score: ${report.healthScore}/100 (${report.gradeLabelHindi})`,
    `- Net Worth: ${formatINR(s.netWorth)} | Total Liquid Assets: ${formatINR(s.totalAssets)} (Cash: ${formatINR(s.cashInHand)}, Bank+UPI: ${formatINR(s.bankAndUpi)})`,
    `- Total Liabilities: Loans ${formatINR(s.totalLoanOutstanding)} (Original Principal ${formatINR(s.totalLoanPrincipal)}, Principal Paid so far ${formatINR(s.totalPrincipalPaid)}) + Credit Cards ${formatINR(s.totalCardOutstanding)} / ${formatINR(s.totalCardLimit)} (${s.overallCardUtilPct}% utilization)`,
    `- Monthly EMI Total: ${formatINR(s.monthlyEmiTotal)} | Overdue EMIs: ${s.overdueEmiCount} (${formatINR(s.overdueEmiAmount)}) | Upcoming 15d EMIs: ${formatINR(s.upcoming15dEmiAmount)} | Card Due <=7d: ${formatINR(s.upcoming7dCardDueAmount)}`,
    `- This Month Cashflow: Income ${formatINR(s.thisMonthIncome)} vs Expense ${formatINR(s.thisMonthExpense)}`,
    `- 3-Month Avg Cashflow: Avg Income ${formatINR(s.avgMonthlyIncome)} vs Avg Expense ${formatINR(s.avgMonthlyExpense)} | Savings Rate: ${s.savingsRatePct ?? 'N/A'}% | EMI-to-Income: ${s.emiToIncomePct ?? 'N/A'}% | Emergency Runway: ${s.emergencyMonths ?? 'N/A'} months`,
    `- Tracking Hygiene: Uncategorized Expenses=${s.uncategorizedExpenseCount} (${formatINR(s.uncategorizedExpenseAmount)}), Large Unnoted Expenses (>=1000)=${s.unnotedLargeExpenseCount}, Pending Gmail Alerts=${s.pendingImportsCount}`,
  ];

  if (s.loansRankedByInterest.length > 0) {
    lines.push('- Active Loans (sorted highest interest first):');
    for (const l of s.loansRankedByInterest) {
      lines.push(
        `  * ${l.loanName} (${l.lender}): Rate=${l.interestRate}% p.a., Original=${formatINR(l.principal)}, PrincipalPaid=${formatINR(l.principalPaid)}, Remaining=${formatINR(l.remainingBalance)}, EMI=${formatINR(l.emiAmount)}/mo, PendingEMIs=${l.pendingEmis}, Overdue=${l.overdueCount}, NextDue=${l.nextDueDate ?? 'N/A'}`
      );
    }
  } else {
    lines.push('- Active Loans: None');
  }

  if (s.cardsDetail.length > 0) {
    lines.push('- Credit Cards:');
    for (const c of s.cardsDetail) {
      lines.push(
        `  * ${c.cardName} (${c.issuer}): Outstanding=${formatINR(c.outstanding)}, Limit=${formatINR(c.creditLimit)} (${c.utilPct}%), DueDay=${c.dueDateDay} (${c.daysLeft}d left)`
      );
    }
  }

  if (s.topExpenseCategories.length > 0) {
    lines.push(
      `- Top Expense Categories: ${s.topExpenseCategories
        .map((c) => `${c.name}: ${formatINR(c.amount)} (${c.pct}%)`)
        .join(', ')}`
    );
  }

  if (report.mistakes.length > 0) {
    lines.push('- Automatically Flagged Risks & Mistakes:');
    for (const m of report.mistakes) {
      lines.push(`  * [${m.severity.toUpperCase()}] ${m.titleHindi} -> ${m.actionHindi}`);
    }
  }

  return lines.join('\n');
}

export function buildOfflineAdvisorAnswer(
  report: FinanceAuditReport,
  question: string,
  language: 'hindi' | 'hinglish' = 'hindi'
): string {
  const s = report.snapshot;
  const q = question.toLowerCase();
  const lines: string[] = [];

  if (language === 'hinglish') {
    lines.push(
      `*(Abhi Gemini AI cloud par temporary 503 high traffic hai, isliye aapke live CashBook numbers par aadharit instant CA analysis de raha hoon:)*\n`
    );
  } else {
    lines.push(
      `*(अभी Gemini AI सर्वर पर अस्थायी हाई-ट्रैफ़िक (503) है, इसलिए आपके लाइव CashBook डेटा के आधार पर तुरंत CA विश्लेषण प्रस्तुत है:)*\n`
    );
  }

  lines.push(
    `**वित्तीय स्थिति (Health Score: ${report.healthScore}/100 — ${report.gradeLabelHindi})**`
  );
  lines.push(
    `• Net Worth: ${formatINR(s.netWorth)} | Liquid Cash + Bank/UPI: ${formatINR(s.totalAssets)} (Cash ${formatINR(s.cashInHand)}, Bank/UPI ${formatINR(s.bankAndUpi)})`
  );

  if (
    q.includes('loan') ||
    q.includes('लोन') ||
    q.includes('emi') ||
    q.includes('cibil') ||
    q.includes('card') ||
    q.includes('कार्ड') ||
    q.includes('ब्याज')
  ) {
    if (s.totalCardOutstanding > 0) {
      lines.push(
        `\n**1. क्रेडिट कार्ड प्राथमिकता:** आपके कार्ड पर ${formatINR(s.totalCardOutstanding)} बकाया है (उपयोग ${s.overallCardUtilPct}%)। कार्ड का ब्याज 36%–42% सालाना होता है, इसलिए सबसे पहले इसे चुकाकर उपयोग 30% के नीचे लाएँ।`
      );
    }
    if (s.loansRankedByInterest.length > 0) {
      lines.push(`\n**2. लोन बंद करने का सही क्रम (Debt Avalanche — सबसे ज़्यादा ब्याज पहले):**`);
      s.loansRankedByInterest.forEach((l, idx) => {
        lines.push(
          `${idx + 1}. **${l.loanName}** (${l.lender}) — ${l.interestRate}% ब्याज | बाकी: ${formatINR(l.remainingBalance)} | अब तक चुकता मूलधन: ${formatINR(l.principalPaid)} | EMI: ${formatINR(l.emiAmount)}/माह`
        );
      });
    } else {
      lines.push(`\n• अभी कोई एक्टिव लोन दर्ज नहीं है — यह बहुत अच्छी स्थिति है।`);
    }
  }

  if (report.mistakes.length > 0) {
    lines.push(`\n**मुख्य गलतियाँ व सुधार (जो अभी ठीक करनी चाहिए):**`);
    report.mistakes.slice(0, 4).forEach((m, idx) => {
      lines.push(`${idx + 1}. **${m.titleHindi}** → ${m.actionHindi}`);
    });
  } else {
    lines.push(`\n• आपके डेटा में कोई बड़ी वित्तीय गलती (Overdue EMI या High Card Usage) नहीं मिली।`);
  }

  lines.push(`\n**अगला एक्शन प्लान:**`);
  report.stepByStepPlanHindi.slice(0, 4).forEach((step) => {
    lines.push(`• ${step}`);
  });

  return lines.join('\n');
}
