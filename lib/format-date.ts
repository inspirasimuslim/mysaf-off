/**
 * Format tarikh PUSAT untuk seluruh app: dd-mm-yyyy (Malaysia). Jangan guna `toLocale*String` untuk paparan -
 * hasilnya bergantung pada peranti/enjin (Hermes Android tanpa 'ms-MY' jatuh ke m/d/yyyy), dan inilah punca keliru.
 *
 * Nilai 'YYYY-MM-DD' (lajur `date`) dibaca TANPA tukar zon masa; cap masa penuh (ISO) dibaca dalam waktu peranti.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];

function toDate(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + 'T00:00:00') : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** dd-mm-yyyy; '' jika tidak sah (atau `kosong`). */
export function fmtDate(value: string | Date | null | undefined, kosong = ''): string {
  const d = toDate(value);
  return d ? pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear() : kosong;
}

/** dd-mm (tanpa tahun). */
export function fmtDayMonth(value: string | Date | null | undefined, kosong = ''): string {
  const d = toDate(value);
  return d ? pad(d.getDate()) + '-' + pad(d.getMonth() + 1) : kosong;
}

/** Masa 12 jam, cth '8:05 PM'. */
export function fmtTime(value: string | Date | null | undefined, kosong = ''): string {
  const d = toDate(value);
  if (!d) return kosong;
  const h = d.getHours();
  return (h % 12 === 0 ? 12 : h % 12) + ':' + pad(d.getMinutes()) + ' ' + (h < 12 ? 'AM' : 'PM');
}

/** dd-mm-yyyy, 8:05 PM */
export function fmtDateTime(value: string | Date | null | undefined, kosong = ''): string {
  const d = toDate(value);
  return d ? fmtDate(d) + ', ' + fmtTime(d) : kosong;
}

/** Isnin, dd-mm-yyyy */
export function fmtDateWeekday(value: string | Date | null | undefined, kosong = ''): string {
  const d = toDate(value);
  return d ? (HARI[d.getDay()] ?? '') + ', ' + fmtDate(d) : kosong;
}

/** Taipan pengguna (dd-mm-yyyy, dd/mm/yyyy atau yyyy-mm-dd) -> 'YYYY-MM-DD', atau null jika bukan tarikh sah. */
export function parseDateInput(text: string): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (r) { d = Number(r[1]); m = Number(r[2]); y = Number(r[3]); }
  else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = Number(r[1]); m = Number(r[2]); d = Number(r[3]); }
  else return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return y + '-' + pad(m) + '-' + pad(d);
}
