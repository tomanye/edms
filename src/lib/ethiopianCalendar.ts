import type { EthiopianHoliday } from '../types/dms';

export interface EthiopianDate {
  year: number;
  month: number; // 1..13 (Meskerem..Pagume)
  day: number; // 1..30 (or 1..5/6 for Pagume)
}

export interface GregorianDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜን',
] as const;

export const ETHIOPIAN_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miyazya',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
] as const;

export const ETHIOPIAN_WEEKDAYS_AM = ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'] as const;
export const ETHIOPIAN_WEEKDAYS_SHORT_AM = ['እሑ', 'ሰኞ', 'ማክ', 'ረቡ', 'ሐሙ', 'ዓር', 'ቅዳ'] as const;
export const ETHIOPIAN_WEEKDAYS_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const ETHIOPIC_EPOCH_JDN = 1723856;

export function isEthiopianLeapYear(ecYear: number): boolean {
  return ((ecYear % 4) + 4) % 4 === 3;
}

export function getEthiopianMonthDays(ecYear: number, ecMonth: number): number {
  if (ecMonth >= 1 && ecMonth <= 12) return 30;
  if (ecMonth === 13) return isEthiopianLeapYear(ecYear) ? 6 : 5;
  return 30;
}

export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

export function jdnToGregorian(jdn: number): GregorianDate {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

export function ethiopianToJdn(year: number, month: number, day: number): number {
  return (
    ETHIOPIC_EPOCH_JDN +
    365 +
    365 * (year - 1) +
    Math.floor(year / 4) +
    30 * (month - 1) +
    (day - 1)
  );
}

export function jdnToEthiopian(jdn: number): EthiopianDate {
  const diff = jdn - ETHIOPIC_EPOCH_JDN;
  const r = ((diff % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor(diff / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return { year, month, day };
}

export function gregorianToEthiopian(year: number, month: number, day: number): EthiopianDate {
  return jdnToEthiopian(gregorianToJdn(year, month, day));
}

export function ethiopianToGregorian(year: number, month: number, day: number): GregorianDate {
  return jdnToGregorian(ethiopianToJdn(year, month, day));
}

/** Convert ISO date string into East Africa Time (UTC+3) Date parts */
export function getEatPartsFromIso(iso: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
} {
  const ts = Date.parse(iso);
  const safeTs = Number.isNaN(ts) ? Date.now() : ts;
  // Shift by +3 hours for EAT (UTC+3) and read via UTC methods for deterministic timezone output
  const eatDate = new Date(safeTs + 3 * 60 * 60 * 1000);
  return {
    year: eatDate.getUTCFullYear(),
    month: eatDate.getUTCMonth() + 1,
    day: eatDate.getUTCDate(),
    hour: eatDate.getUTCHours(),
    minute: eatDate.getUTCMinutes(),
    second: eatDate.getUTCSeconds(),
    weekday: eatDate.getUTCDay(),
  };
}

export function isoToEthiopian(iso: string): EthiopianDate & { weekday: number; hour: number; minute: number } {
  const eat = getEatPartsFromIso(iso);
  const ec = gregorianToEthiopian(eat.year, eat.month, eat.day);
  return { ...ec, weekday: eat.weekday, hour: eat.hour, minute: eat.minute };
}

export function ethiopianToIso(year: number, month: number, day: number, hour = 9, minute = 0): string {
  const gc = ethiopianToGregorian(year, month, day);
  // Construct UTC timestamp representing EAT (subtract 3 hours)
  const utcMs = Date.UTC(gc.year, gc.month - 1, gc.day, hour - 3, minute, 0);
  return new Date(utcMs).toISOString();
}

/** Convert Arabic integer (1..9999) into traditional Ge'ez numerals (፩, ፪, ፫ ... ፳፻፲፱) */
export function toEthiopicNumeral(num: number): string {
  if (!Number.isFinite(num) || num <= 0 || num > 99999) return String(num);
  const int = Math.floor(num);
  const ones = ['', '፩', '፪', '፫', '፬', '፭', '፮', '፯', '፰', '፱'];
  const tens = ['', '፲', '፳', '፴', '፵', '፶', '፷', '፸', '፹', '፺'];

  const formatTwoDigits = (n: number): string => {
    const t = Math.floor(n / 10);
    const o = n % 10;
    return `${tens[t]}${ones[o]}`;
  };

  if (int < 100) return formatTwoDigits(int);

  const hundreds = Math.floor(int / 100);
  const rem = int % 100;
  const prefix = hundreds === 1 ? '' : formatTwoDigits(hundreds);
  return `${prefix}፻${rem > 0 ? formatTwoDigits(rem) : ''}`;
}

export function formatNum(num: number, useEthiopic: boolean): string {
  return useEthiopic ? toEthiopicNumeral(num) : String(num);
}

const GC_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDualDate(
  iso: string,
  options?: {
    useEthiopicNumerals?: boolean;
    includeTime?: boolean;
    mode?: 'dual' | 'ec-only' | 'gc-only';
  }
): string {
  const useEth = options?.useEthiopicNumerals ?? false;
  const includeTime = options?.includeTime ?? false;
  const mode = options?.mode ?? 'dual';

  const eat = getEatPartsFromIso(iso);
  const ec = gregorianToEthiopian(eat.year, eat.month, eat.day);
  const ecMonthName = ETHIOPIAN_MONTHS_AM[ec.month - 1];
  const ecDayStr = formatNum(ec.day, useEth);
  const ecYearStr = formatNum(ec.year, useEth);
  const gcMonthName = GC_MONTHS_SHORT[eat.month - 1];

  const timeStr = includeTime
    ? ` ${String(eat.hour).padStart(2, '0')}:${String(eat.minute).padStart(2, '0')} EAT`
    : '';

  const ecPart = `${ecMonthName} ${ecDayStr}, ${ecYearStr} ዓ.ም${timeStr}`;
  const gcPart = `${gcMonthName} ${eat.day}, ${eat.year}`;

  if (mode === 'ec-only') return ecPart;
  if (mode === 'gc-only') return `${gcPart}${timeStr}`;
  return `${ecPart} (${gcPart})`;
}

export function formatShortEthiopianDate(iso: string, useEthiopic = false): string {
  const ec = isoToEthiopian(iso);
  return `${ETHIOPIAN_MONTHS_AM[ec.month - 1]} ${formatNum(ec.day, useEthiopic)}, ${formatNum(ec.year, useEthiopic)}`;
}

/** Ethiopian Fiscal Year starts on Hamle 1 (month 11) */
export function getEthiopianFiscalYear(iso: string): { efy: number; quarter: number } {
  const ec = isoToEthiopian(iso);
  // If month >= 11 (Hamle/Nehase/Pagume), fiscal year is ec.year + 1 (or current budget year)
  const efy = ec.month >= 11 ? ec.year + 1 : ec.year;
  // Q1: Hamle(11), Nehase(12), Pagume(13), Meskerem(1) -> approx Q1 = Hamle-Meskerem
  const fiscalMonthIndex = ec.month >= 11 ? ec.month - 11 : ec.month + 2; // 0..12
  const quarter = Math.min(4, Math.floor(fiscalMonthIndex / 3) + 1);
  return { efy, quarter };
}

export function getWeekdayForEthiopianDate(year: number, month: number, day: number): number {
  const jdn = ethiopianToJdn(year, month, day);
  // JDN 0 was Monday; (jdn + 1) % 7 yields 0=Sun..6=Sat
  return (jdn + 1) % 7;
}

/** Calculate SLA deadline considering weekends (Sat/Sun) and configured Ethiopian Holidays */
export function calculateSlaSummary(
  dueDateIso: string,
  holidays: EthiopianHoliday[],
  referenceIso = new Date().toISOString()
): {
  remainingBusinessDays: number;
  overdue: boolean;
  approaching: boolean;
} {
  const nowEat = getEatPartsFromIso(referenceIso);
  const dueEat = getEatPartsFromIso(dueDateIso);
  const startJdn = gregorianToJdn(nowEat.year, nowEat.month, nowEat.day);
  const endJdn = gregorianToJdn(dueEat.year, dueEat.month, dueEat.day);

  const isHoliday = (jdn: number) => {
    const ec = jdnToEthiopian(jdn);
    return holidays.some((h) => h.ecMonth === ec.month && h.ecDay === ec.day);
  };

  if (endJdn < startJdn) {
    let missed = 0;
    for (let j = endJdn; j < startJdn; j++) {
      const wd = (j + 1) % 7;
      if (wd !== 0 && wd !== 6 && !isHoliday(j)) missed++;
    }
    return { remainingBusinessDays: -missed, overdue: true, approaching: false };
  }

  let count = 0;
  for (let j = startJdn; j < endJdn; j++) {
    const wd = (j + 1) % 7;
    if (wd !== 0 && wd !== 6 && !isHoliday(j)) count++;
  }
  return {
    remainingBusinessDays: count,
    overdue: false,
    approaching: count <= 2,
  };
}
