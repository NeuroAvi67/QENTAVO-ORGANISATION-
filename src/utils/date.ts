import type { DateFormatOption } from '../types/qentavo';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getTodayIsoInTimezone(timezone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fallback to UTC
  }
  return new Date().toISOString().slice(0, 10);
}

export function formatDisplayDate(
  input: string | undefined,
  format: DateFormatOption = 'DD/MM/YYYY'
): string {
  if (!input) return '—';
  const iso = input.slice(0, 10);
  if (!ISO_DATE_RE.test(iso)) return input;
  const [year, month, day] = iso.split('-');
  if (format === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
  return `${day}/${month}/${year}`;
}

export function formatDisplayDateTime(
  isoTimestamp: string | undefined,
  timezone = 'Asia/Kolkata',
  format: DateFormatOption = 'DD/MM/YYYY'
): string {
  if (!isoTimestamp) return '—';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;

  try {
    const datePart = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
    const timePart = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(parsed);
    return `${formatDisplayDate(datePart, format)} · ${timePart}`;
  } catch {
    return `${formatDisplayDate(isoTimestamp.slice(0, 10), format)} · ${isoTimestamp.slice(11, 16)}`;
  }
}

export function getRollingWindowDates(anchorIso: string, days = 7): { start: string; end: string; dates: string[] } {
  const base = isValidIsoDate(anchorIso) ? new Date(`${anchorIso}T00:00:00Z`) : new Date();
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return {
    start: dates[0],
    end: dates[dates.length - 1],
    dates,
  };
}
