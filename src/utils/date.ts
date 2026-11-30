const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Mengembalikan kunci tanggal lokal saat ini dalam format YYYY-MM-DD.
 */
export function getTodayDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Memvalidasi format tanggal YYYY-MM-DD dan memastikan tanggal kalender valid.
 */
export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

/**
 * Mengubah string YYYY-MM-DD menjadi objek Date lokal pada pukul 00:00:00.
 */
export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function startOfDayTimestamp(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
}

/**
 * Menghitung jumlah hari kebersamaan secara inklusif sejak tanggal jadian.
 */
export function calculateDaysTogether(
  anniversaryDate: string,
  now: Date = new Date()
): number {
  if (!isValidDateKey(anniversaryDate)) {
    return 0;
  }
  const start = startOfDayTimestamp(parseDateKey(anniversaryDate));
  const today = startOfDayTimestamp(now);
  if (today < start) {
    return 0;
  }
  return Math.floor((today - start) / MS_PER_DAY) + 1;
}

/**
 * Menghitung sisa hari menuju tanggal penting berikutnya.
 * Jika recurringYearly = true, otomatis menggeser ke tahun berikutnya bila tahun ini sudah lewat.
 * Jika non-recurring dan sudah lewat, bernilai negatif.
 */
export function calculateDaysUntilNextOccurrence(
  dateKey: string,
  recurringYearly: boolean,
  now: Date = new Date()
): number {
  if (!isValidDateKey(dateKey)) {
    return 0;
  }
  const todayTs = startOfDayTimestamp(now);
  const parsed = parseDateKey(dateKey);

  if (!recurringYearly) {
    return Math.round((startOfDayTimestamp(parsed) - todayTs) / MS_PER_DAY);
  }

  const currentYear = now.getFullYear();
  let nextDate = new Date(currentYear, parsed.getMonth(), parsed.getDate());
  if (startOfDayTimestamp(nextDate) < todayTs) {
    nextDate = new Date(currentYear + 1, parsed.getMonth(), parsed.getDate());
  }
  return Math.round((startOfDayTimestamp(nextDate) - todayTs) / MS_PER_DAY);
}

/**
 * Memformat tanggal YYYY-MM-DD ke format Indonesia, misal "14 Februari 2026".
 */
export function formatIndonesianDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) {
    return dateKey;
  }
  const [year, month, day] = dateKey.split('-').map(Number);
  return `${day} ${INDONESIAN_MONTHS[month - 1]} ${year}`;
}

/**
 * Memformat timestamp epoch (ms) ke jam HH:MM untuk chat.
 */
export function formatClockTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
