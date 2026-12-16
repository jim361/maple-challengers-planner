export const KEY = 'rtg_s5_state_v1';
export const SESSION = 'rtg_s5_timer_v1';
const LEGACY = 'rtg_s5_counts_v1:';
export const isRecord = obj => !!obj && typeof obj === 'object' && !Array.isArray(obj);
export const validAmount = n => Number.isSafeInteger(n) && n >= 0;
export const dayId = /^w[1-9]\d*-d[1-7]$/;
export const countLimits = { mecha: 10, blast: 1, bank: 1 };
export const memoKeys = ['job', 'ability', 'seedRing', 'potionNote'];
export const validCounts = obj => isRecord(obj) && Object.keys(obj).length === 3 &&
  Object.entries(countLimits).every(([key, max]) => validAmount(obj[key]) && obj[key] <= max);
export const validLog = obj => isRecord(obj) && Object.keys(obj).length > 0 &&
  Object.entries(obj).every(([key, n]) => ['fragments', 'mesoMan'].includes(key) && validAmount(n));

export function blank() {
  return { version: 1, checked: {}, huntLogs: {}, counters: {},
    memo: { job: '', ability: '', seedRing: '', potionNote: '' },
    ui: { theme: 'dark', activeWeek: 1 } };
}

// A different generation means another tab explicitly restored or reset the planner.
let generation = '';
let migrationBlocked = false;
function parse(raw) {
  if (raw === null) return blank();
  const state = JSON.parse(raw);
  if (state?.version !== 1 || !isRecord(state.checked) || !isRecord(state.ui) ||
      Object.values(state.checked).some(v => typeof v !== 'boolean') ||
      ['memo','huntLogs','counters'].some(k => k in state && !isRecord(state[k]))) {
    throw new Error('저장 형식 오류');
  }
  return state;
}
export function read() {
  if (migrationBlocked) throw new Error('이전 저장 기록을 그대로 보존했습니다.');
  const state = parse(localStorage.getItem(KEY));
  if ((state.generation ?? '') !== generation) throw new Error('다른 탭에서 기록을 교체했습니다.');
  return state;
}

export function load(onFailure) {
  try { return read(); }
  catch { onFailure(); return blank(); }
}

export function initialize(onFailure) {
  migrationBlocked = false;
  try {
    const raw = localStorage.getItem(KEY);
    const state = parse(raw);
    generation = state.generation ?? '';
    if (raw !== null && state.counters) return state;
    const keys = [];
    const counts = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(LEGACY)) continue;
      const id = key.slice(LEGACY.length);
      if (!dayId.test(id)) continue;
      const values = JSON.parse(localStorage.getItem(key));
      if (!validCounts(values)) throw new Error('이전 카운터 오류');
      counts[id] = values;
      keys.push(key);
    }
    state.counters = counts;
    if (keys.length || raw !== null) {
      localStorage.setItem(KEY, JSON.stringify(state));
      // The new counters field prevents duplicate imports even if cleanup is blocked.
      try { for (const key of keys) localStorage.removeItem(key); }
      catch { /* The complete state was already saved. */ }
    }
    return state;
  } catch {
    onFailure();
    const state = load(onFailure);
    migrationBlocked = true;
    return state;
  }
}

export function replaceState(state, expectedRaw) {
  if (localStorage.getItem(KEY) !== expectedRaw) throw new Error('다른 창에서 기록이 바뀌었습니다. 다시 확인하세요.');
  const replacement = { ...state, generation: crypto.randomUUID() };
  localStorage.setItem(KEY, JSON.stringify(replacement));
  // The generation also invalidates any remaining session in a sleeping tab.
  try { sessionStorage.removeItem(SESSION); } catch { /* storage may be disabled */ }
}

export function saveMemo(key, value) {
  if (!memoKeys.includes(key) || typeof value !== 'string') throw new Error('메모 형식 오류');
  const state = read();
  state.memo = { ...blank().memo, ...state.memo, [key]: value };
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function saveCounts(id, values) {
  if (!dayId.test(id) || !validCounts(values)) throw new Error('카운터 형식 오류');
  const state = read();
  if (!state.counters) throw new Error('카운터 이전 실패');
  state.counters[id] = values;
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function huntTotals(logs, id) {
  const prefix = id.split('-')[0] + '-d';
  const daily = { fragments: 0, mesoMan: 0 };
  const weekly = { ...daily };
  for (let day = 1; day <= 7; day++) {
    const key = prefix + day;
    for (const field of Object.keys(weekly)) {
      const n = logs?.[key]?.[field];
      if (!validAmount(n)) continue;
      if (key === id) daily[field] = n;
      weekly[field] += n;
    }
  }
  return { daily, weekly };
}

// Commit both amounts together. Omitted fields retain their previous values.
export function recordHunt(id, amounts, replaceFrom = null) {
  const latest = read();
  const logs = latest.huntLogs ?? {};
  if (!dayId.test(id) || !validLog(amounts) || (id in logs && !validLog(logs[id]))) {
    throw new Error('사냥 기록 형식 오류');
  }
  const { daily } = huntTotals(logs, id);
  if (replaceFrom && Object.keys(daily).some(k => replaceFrom[k] !== daily[k])) return null;
  const next = { ...logs[id] };
  for (const [field, n] of Object.entries(amounts)) next[field] = replaceFrom ? n : daily[field] + n;
  logs[id] = next;
  if (!validLog(next) || !validLog(huntTotals(logs, id).weekly)) throw new Error('사냥 합계 범위 오류');
  latest.huntLogs = logs;
  localStorage.setItem(KEY, JSON.stringify(latest));
  return logs;
}

// Update the latest copy so a stale tab does not erase changes from another tab.
export function save(state, id, onFailure) {
  try {
    const latest = read();
    if (id) {
      if (state.checked[id]) latest.checked[id] = true;
      else delete latest.checked[id];
    }
    latest.ui = { ...latest.ui, ...state.ui };
    localStorage.setItem(KEY, JSON.stringify(latest));
    state.checked = latest.checked;
  } catch {
    onFailure();
  }
}
