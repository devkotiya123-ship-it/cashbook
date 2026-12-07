export interface ParsedAlertResult {
  matched: boolean;
  type: 'cash_in' | 'cash_out';
  amount: number | null;
  merchant: string | null;
  accountHint: string | null;
  accountLast4: string | null;
  paymentMode: string;
  occurredAt: string; // ISO string
  confidence: 'high' | 'medium' | 'low';
  rule: string;
}

const AMOUNT_REGEXES = [
  /(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  /(?:amount\s*(?:of|:)?\s*(?:INR|Rs\.?|₹)?\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
];

const DEBIT_KEYWORDS = /\b(debited|spent|paid|sent|withdrawn|purchase|txn\s*of|charged|deducted|payment\s+of|autopay)\b/i;
const CREDIT_KEYWORDS = /\b(credited|received|deposited|refund(?:ed)?|cashback|reversed)\b/i;

const ACCOUNT_LAST4_REGEXES = [
  /(?:a\/c|acct|account|card)\s*(?:no\.?|number|ending\s*(?:with|in)?|xx+|\*+)?\s*[x*]*([0-9]{4})\b/i,
  /\b(?:xx|x\*|\*{2,})([0-9]{4})\b/i,
];

const MERCHANT_REGEXES = [
  /\b(?:at|to|towards|info[:\s]+(?:upi\/p2[ma]\/[^/]+\/)?)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{1,45}?)(?=\s+(?:on|via|using|from|ref|upi|avl|available|not|if|dated|for)\b|[.,;\n]|$)/i,
  /\bVPA\s+([a-z0-9._-]+@[a-z0-9]+)/i,
  /\bUPI\/(?:P2M|P2A|DR|CR)\/[^/]+\/([^/\n;]{2,40})/i,
];

const IST_DATE_REGEX = /\b(\d{1,2})[-/](\d{1,2}|[A-Za-z]{3})[-/](\d{2,4})(?:\s*(?:at|,)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i;

const MONTH_MAP: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function stripHtml(text: string): string {
  return text
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseIndianDateToISO(text: string, fallbackDate?: string): string {
  const match = text.match(IST_DATE_REGEX);
  if (match) {
    const day = Number(match[1]);
    const rawMonth = match[2];
    const month = /^\d+$/.test(rawMonth)
      ? Number(rawMonth)
      : MONTH_MAP[rawMonth.toLowerCase().slice(0, 3)] ?? 0;
    let year = Number(match[3]);
    if (year < 100) year += 2000;

    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2020 && year <= 2099) {
      let hour = match[4] ? Number(match[4]) : 12;
      const minute = match[5] ? Number(match[5]) : 0;
      const second = match[6] ? Number(match[6]) : 0;
      const ampm = match[7]?.toUpperCase();
      if (ampm === 'PM' && hour < 12) hour += 12;
      if (ampm === 'AM' && hour === 12) hour = 0;

      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}+05:30`;
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
    }
  }
  if (fallbackDate) {
    const d = new Date(fallbackDate);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function detectPaymentMode(text: string): string {
  if (/\bcredit\s*card\b/i.test(text)) return 'Credit Card';
  if (/\bdebit\s*card\b|\batm\b/i.test(text)) return 'Debit Card';
  if (/\bupi\b|\bvpa\b|gpay|phonepe|paytm|bhim|@ok|@ybl|@ibl|@axl/i.test(text)) return 'UPI';
  if (/\bimps\b/i.test(text)) return 'IMPS';
  if (/\bneft\b/i.test(text)) return 'NEFT';
  if (/\brtgs\b/i.test(text)) return 'Bank Transfer';
  if (/\bnach\b|\bauto[- ]?debit\b|\be-mandate\b/i.test(text)) return 'Auto Debit / NACH';
  return 'Bank Transfer';
}

function detectBankOrIssuerHint(text: string, fromEmail?: string): string | null {
  const source = `${fromEmail ?? ''} ${text}`;
  const banks = [
    ['HDFC', /\bhdfc\b/i],
    ['ICICI', /\bicici\b/i],
    ['SBI', /\bsbi\b|state bank/i],
    ['Axis', /\baxis\b/i],
    ['Kotak', /\bkotak\b/i],
    ['IDFC First', /\bidfc\b/i],
    ['IndusInd', /\bindusind\b/i],
    ['Federal', /\bfederal\b/i],
    ['Yes Bank', /\byes\s*bank\b/i],
    ['Amex', /\bamex\b|american express/i],
    ['GPay', /\bgpay\b|google pay/i],
    ['PhonePe', /\bphonepe\b/i],
    ['Paytm', /\bpaytm\b/i],
  ] as const;

  for (const [label, pattern] of banks) {
    if (pattern.test(source)) return label;
  }
  return null;
}

/**
 * Parses Indian bank / UPI / credit card transaction alert emails into structured pending entries.
 */
export function parseBankAlertEmail(params: {
  subject?: string;
  body?: string;
  from?: string;
  receivedAt?: string;
}): ParsedAlertResult {
  const cleanSubject = stripHtml(params.subject ?? '');
  const cleanBody = stripHtml(params.body ?? '');
  const combined = `${cleanSubject} ${cleanBody}`.trim();

  // Ignore OTPs, statements without txn verbs, or promotional spam
  if (/\b(?:otp|one time password|verification code)\b/i.test(combined) && !DEBIT_KEYWORDS.test(combined)) {
    return {
      matched: false,
      type: 'cash_out',
      amount: null,
      merchant: null,
      accountHint: null,
      accountLast4: null,
      paymentMode: 'UPI',
      occurredAt: params.receivedAt ?? new Date().toISOString(),
      confidence: 'low',
      rule: 'ignored_otp',
    };
  }

  let amount: number | null = null;
  for (const rx of AMOUNT_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val < 100_000_000) {
        amount = Math.round(val * 100) / 100;
        break;
      }
    }
  }

  const isDebit = DEBIT_KEYWORDS.test(combined);
  const isCredit = CREDIT_KEYWORDS.test(combined);

  if (!amount || (!isDebit && !isCredit)) {
    return {
      matched: false,
      type: 'cash_out',
      amount,
      merchant: null,
      accountHint: null,
      accountLast4: null,
      paymentMode: 'UPI',
      occurredAt: params.receivedAt ?? new Date().toISOString(),
      confidence: 'low',
      rule: 'no_amount_or_direction',
    };
  }

  // If both appear (e.g., "debited ... if not done, credit card"), prefer debit unless explicit credit phrase
  let type: 'cash_in' | 'cash_out' = 'cash_out';
  if (isCredit && !isDebit) {
    type = 'cash_in';
  } else if (isCredit && isDebit) {
    const debitPos = combined.search(DEBIT_KEYWORDS);
    const creditPos = combined.search(CREDIT_KEYWORDS);
    type = creditPos >= 0 && creditPos < debitPos ? 'cash_in' : 'cash_out';
  }

  let accountLast4: string | null = null;
  for (const rx of ACCOUNT_LAST4_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      accountLast4 = m[1];
      break;
    }
  }

  let merchant: string | null = null;
  for (const rx of MERCHANT_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      const candidate = m[1].trim().replace(/\s+/g, ' ');
      if (candidate.length >= 2 && !/^(?:your|the|account|a\/c|card|bank)$/i.test(candidate)) {
        merchant = candidate;
        break;
      }
    }
  }

  const bankHint = detectBankOrIssuerHint(combined, params.from);
  const accountHint = bankHint && accountLast4
    ? `${bankHint} XX${accountLast4}`
    : bankHint ?? (accountLast4 ? `XX${accountLast4}` : null);

  const paymentMode = detectPaymentMode(combined);
  const occurredAt = parseIndianDateToISO(combined, params.receivedAt);

  const confidence: 'high' | 'medium' | 'low' =
    amount && accountHint && merchant ? 'high' : amount && (accountHint || merchant) ? 'medium' : 'low';

  return {
    matched: true,
    type,
    amount,
    merchant,
    accountHint,
    accountLast4,
    paymentMode,
    occurredAt,
    confidence,
    rule: bankHint ? `indian_bank_${bankHint.toLowerCase().replace(/\s+/g, '_')}` : 'generic_inr_alert',
  };
}
