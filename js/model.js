// Pure data logic for the KKN live report story. No DOM access.

/** @typedef {'frame'|'photo'|'announcement'|'stats'|'docs'} Layout */
/** @typedef {{label: string, value: string}} Stat */
/** @typedef {{layout: Layout, program: string, title: string, caption: string, location: string, time: string, dayNo: number|null, dateText: string, date: string, instagram: string, photoUrl: string|null, photoUrls?: string[], video?: HTMLVideoElement|null, stats: Stat[]}} Report */
/** @typedef {{icon: 'pin'|'clock'|'day', text: string}} Chip */

export const SAFE = Object.freeze({ width: 1080, height: 1920, top: 250, bottom: 340, side: 60 });

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/** @param {Date} d @returns {string} e.g. "13 Desember 2026" */
export function formatDateID(d) {
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

const WEEKDAYS_ID = ['MIN', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB'];
const WEEKDAYS_LONG_ID = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
const MONTHS_SHORT_ID = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];

/** @param {Date} d @returns {string} local date as YYYY-MM-DD (what <input type=date> uses) */
export function toISODate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Parts for the frame layout's calendar tile.
 * @param {string} iso YYYY-MM-DD
 * @returns {{weekday: string, weekdayLong: string, month: string, year: string, dd: string, mm: string, yy: string}|null} null when iso is not a real date
 */
export function dateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof iso === 'string' ? iso.trim() : '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return { weekday: WEEKDAYS_ID[date.getDay()], weekdayLong: WEEKDAYS_LONG_ID[date.getDay()], month: MONTHS_SHORT_ID[mo - 1], year: m[1], dd: m[3], mm: m[2], yy: m[1].slice(2) };
}

/** @param {Date} now @returns {Report} */
export function defaultReport(now) {
  return {
    layout: 'frame',
    program: 'Program Kerja',
    title: 'Gotong Royong Bersama Warga',
    caption: 'Hari ini kami membersihkan saluran air dan mengecat balai warga bersama masyarakat.',
    location: '',
    time: '',
    dayNo: null,
    dateText: formatDateID(now),
    date: toISODate(now),
    instagram: '@kkn.unilatelukbetung_2027',
    photoUrl: null,
    stats: [
      { label: 'Peserta', value: '25' },
      { label: 'Warga hadir', value: '80' },
      { label: 'Titik kegiatan', value: '3' },
    ],
  };
}

/**
 * Instagram handle for display: letters, digits, dots and underscores only, one leading "@".
 * Anything pasted around it (spaces, a profile URL's slashes) is dropped.
 * @param {string} raw @returns {string} "@name", or "" when nothing usable is left
 */
export function igHandle(raw) {
  const name = String(raw ?? '').trim().replace(/^.*instagram\.com\//i, '').replace(/[^A-Za-z0-9._]/g, '');
  return name ? `@${name}` : '';
}

/** @param {Report} r @returns {Chip[]} only non-empty fields, order: pin, clock, day */
export function infoChips(r) {
  const chips = [];
  const location = typeof r.location === 'string' ? r.location.trim() : '';
  const time = typeof r.time === 'string' ? r.time.trim() : '';
  if (location) chips.push({ icon: 'pin', text: location });
  if (time) chips.push({ icon: 'clock', text: time });
  if (Number.isFinite(r.dayNo) && r.dayNo > 0) {
    chips.push({ icon: 'day', text: `Hari ke-${Math.trunc(r.dayNo)}` });
  }
  return chips;
}

/** @param {Stat[]} rows @returns {Stat[]} drops blank-value rows (trimmed), keeps first 4 */
export function cleanStats(rows) {
  return (rows || [])
    .map((s) => ({ label: String(s?.label ?? '').trim(), value: String(s?.value ?? '').trim() }))
    .filter((s) => s.value !== '')
    .slice(0, 4);
}
