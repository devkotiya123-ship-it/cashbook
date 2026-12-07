export const IST_TIMEZONE = 'Asia/Kolkata';

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const indianNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

/**
 * Formats numbers in Indian numbering system with INR symbol (e.g., ₹1,65,728 or ₹1,65,728.50).
 * Shows decimals automatically if non-integer unless forceDecimals is specified.
 */
export function formatINR(
  amount: number | string | null | undefined,
  options?: { forceDecimals?: boolean; showSign?: boolean }
): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0';

  const abs = Math.abs(num);
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
  const formatted =
    options?.forceDecimals || hasFraction
      ? inrDecimalFormatter.format(abs)
      : inrWholeFormatter.format(abs);

  if (num < 0) return `-${formatted}`;
  if (options?.showSign && num > 0) return `+${formatted}`;
  return formatted;
}

/**
 * Formats numbers for PDF exports where standard PDF fonts lack the ₹ glyph.
 */
export function formatINRPlain(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return 'Rs. 0.00';
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${num < 0 ? '-' : ''}Rs. ${formatted}`;
}

export function formatIndianNumber(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '0';
  return indianNumberFormatter.format(num);
}

/**
 * Returns YYYY-MM-DD string in IST for a given Date or ISO timestamp.
 */
export function toISTDateKey(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns YYYY-MM string in IST.
 */
export function toISTMonthKey(input: Date | string | number = new Date()): string {
  return toISTDateKey(input).slice(0, 7);
}

/**
 * Returns YYYY-MM-DDTHH:mm value suitable for <input type="datetime-local"> in IST.
 */
export function toISTDateTimeLocalValue(input: Date | string | number = new Date()): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Converts a naive datetime-local string (interpreted as IST +05:30) into UTC ISO string.
 */
export function istDateTimeLocalToISO(localStr: string): string {
  if (!localStr) return new Date().toISOString();
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(localStr)) {
    return new Date(localStr).toISOString();
  }
  const normalized = localStr.length === 16 ? `${localStr}:00` : localStr;
  return new Date(`${normalized}+05:30`).toISOString();
}

/**
 * Converts YYYY-MM-DD (IST) start/end into UTC ISO bounds.
 */
export function istDateRangeToUTC(dateStr: string, boundary: 'start' | 'end'): string {
  const suffix = boundary === 'start' ? 'T00:00:00.000+05:30' : 'T23:59:59.999+05:30';
  return new Date(`${dateStr}${suffix}`).toISOString();
}

export function formatISTDate(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatISTTime(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatISTDateTime(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatISTGroupHeader(dateKey: string): string {
  const todayKey = toISTDateKey(new Date());
  const yesterdayDate = new Date(Date.now() - 86_400_000);
  const yesterdayKey = toISTDateKey(yesterdayDate);
  const formatted = formatISTDate(`${dateKey}T00:00:00+05:30`);
  if (dateKey === todayKey) return `Today · ${formatted}`;
  if (dateKey === yesterdayKey) return `Yesterday · ${formatted}`;
  return formatted;
}

/**
 * Computes next billing/due occurrence date (YYYY-MM-DD in IST) for a day-of-month (1-31).
 */
export function getNextDayOfMonthIST(dayOfMonth: number, referenceDate: Date = new Date()): {
  dateKey: string;
  daysLeft: number;
} {
  const todayKey = toISTDateKey(referenceDate);
  const [yearStr, monthStr, dayStr] = todayKey.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr); // 1..12
  const todayDay = Number(dayStr);

  const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  let targetDay = Math.min(Math.max(1, dayOfMonth), daysInMonth(year, month));

  if (targetDay < todayDay) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    targetDay = Math.min(Math.max(1, dayOfMonth), daysInMonth(year, month));
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');
  const dateKey = `${year}-${mm}-${dd}`;

  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  const targetMs = Date.parse(`${dateKey}T00:00:00Z`);
  const daysLeft = Math.round((targetMs - todayMs) / 86_400_000);

  return { dateKey, daysLeft };
}
