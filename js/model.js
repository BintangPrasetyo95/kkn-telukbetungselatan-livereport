// Pure data logic for the KKN live report story. No DOM access.

/** @typedef {'frame'|'photo'|'announcement'|'stats'} Layout */
/** @typedef {{label: string, value: string}} Stat */
/** @typedef {{layout: Layout, program: string, title: string, caption: string, location: string, time: string, dayNo: number|null, dateText: string, photoUrl: string|null, stats: Stat[]}} Report */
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
    photoUrl: null,
    stats: [
      { label: 'Peserta', value: '25' },
      { label: 'Warga hadir', value: '80' },
      { label: 'Titik kegiatan', value: '3' },
    ],
  };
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
