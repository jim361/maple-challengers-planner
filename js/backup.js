import { isRecord, memoKeys, validCounts, validLog, huntTotals } from './storage.js';

const format = 'maple-challengers-s5-1';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
function check(ok) {
  if (!ok) throw new Error('이 플래너의 유효한 저장 코드가 아닙니다.');
}
function exact(obj, keys) {
  return isRecord(obj) && Object.keys(obj).length === keys.length &&
    keys.every(k => Object.hasOwn(obj, k));
}

export function validateBackup(data, weeks) {
  check(exact(data, ['version', 'checked', 'ui', 'memo', 'huntLogs', 'counters']) && data.version === 1);
  const { checked, ui, memo, huntLogs, counters } = data;
  const days = new Set(), tasks = new Set();
  for (const week of weeks) {
    for (const d of week.days) {
      days.add('w' + week.week + '-d' + d.day);
      for (const t of d.tasks) tasks.add(t.id);
    }
  }
  check(isRecord(checked) && Object.entries(checked).every(([k, v]) => tasks.has(k) && typeof v === 'boolean'));
  // Retain older loot and counter data when importing or exporting a v1 code.
  check(isRecord(huntLogs) && Object.entries(huntLogs).every(([k, v]) => days.has(k) && validLog(v)));
  for (const w of weeks) check(validLog(huntTotals(huntLogs, 'w' + w.week + '-d1').weekly));
  check(isRecord(counters) && Object.entries(counters).every(([k, v]) => days.has(k) && validCounts(v)));
  check(exact(memo, memoKeys) && Object.values(memo).every(v => typeof v === 'string'));
  check(isRecord(ui) && Object.keys(ui).every(k => ['activeWeek','activeDay','lastDate','theme'].includes(k)));
  check(['dark','light'].includes(ui.theme) && weeks.some(w => w.week === ui.activeWeek));
  if ('activeDay' in ui) check(Number.isInteger(ui.activeDay) && ui.activeDay >= 0 && ui.activeDay <= 7);
  if ('lastDate' in ui) check(typeof ui.lastDate === 'string' && /^-?\d+-[1-7]$/.test(ui.lastDate));
  return data;
}

// CRC-32 catches accidental damage to a copied code. It does not encrypt the memo.
function checksum(bytes) {
  let crc = -1;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

export function encodeBackup(state, weeks) {
  const { generation, ...payload } = state;
  validateBackup(payload, weeks);
  const crc = checksum(encoder.encode(JSON.stringify(payload)));
  const bytes = encoder.encode(JSON.stringify({ format, payload, crc }));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function decodeBackup(code, weeks) {
  const base64 = code.replace(/\s/g, '');
  const binary = atob(base64);
  check(btoa(binary) === base64);
  const parsed = JSON.parse(decoder.decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
  check(exact(parsed, ['format','payload','crc']) && parsed.format === format);
  const data = validateBackup(parsed.payload, weeks);
  check(parsed.crc === checksum(encoder.encode(JSON.stringify(data))));
  return data;
}
