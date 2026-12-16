import { freshClock, changeClock, snapshot, roundPlan, advanceCount, formatClock, ROUND_MS, ROUNDS } from './timer.js';
import { makeView, counters, instruction } from './hunt-view.js';
import { huntAlerts } from './hunt-alerts.js';
import { SESSION, huntTotals, load, recordHunt, saveCounts } from './storage.js';

const keyOf = (week, day) => 'w' + week + '-d' + day;
const validTime = n => Number.isSafeInteger(n) && n >= 0;

export function setupHunt(weeks, icon, state, onRecord) {
  const days = new Map();
  for (const week of weeks) {
    for (const { day, date, huntSummary: hunt } of week.days) {
      const id = keyOf(week.week, day);
      days.set(id, {
        id, date, hunt, rounds: roundPlan(hunt), clock: freshClock(),
        label: (weeks.length > 1 ? week.week + '주 ' : '') + day + '일차'
      });
    }
  }
  const title = document.title;
  const alerts = huntAlerts(report);
  const canPip = window.isSecureContext && window.top === window &&
    typeof window.documentPictureInPicture?.requestWindow === 'function';
  const main = makeView(document.querySelector('#hunt-tools'), icon, interact);
  let day, target, mini, pip, intervalWindow, interval, timeout;
  let completed = 0;
  let entry = null;
  let confirm = '', message = '', storageWarning = '';
  let folded = false, sound = alerts.canPlay, notify = false;
  let opening = false;

  function report(text) {
    message = text;
    clearTimeout(timeout);
    if (day) draw();
    timeout = setTimeout(() => { message = ''; draw(); }, 5200);
  }

  // Only the active clock and unsaved draft belong to this tab.
  function storageFailure() {
    storageWarning = '사냥 기록을 저장할 수 없어 현재 창에서만 유지됩니다.';
  }
  function readCounts(d) {
    const saved = state.counters?.[d.id];
    d.counts = {};
    for (const { key, max } of counters) {
      const n = saved?.[key];
      d.counts[key] = Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
    }
  }
  function persistCounts() {
    try {
      saveCounts(day.id, day.counts);
      state.counters[day.id] = { ...day.counts };
    }
    catch { storageFailure(); }
  }
  function saveSession() {
    const clocks = {};
    for (const [id, d] of days) {
      if (d.clock.elapsed || d.clock.startedAt !== null) clocks[id] = d.clock;
    }
    try {
      sessionStorage.setItem(SESSION, JSON.stringify({ generation: state.generation, active: day.id, clocks, folded, sound, notify, entry }));
    } catch { storageFailure(); }
  }
  function restore() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(SESSION)); }
    catch { storageFailure(); }
    if (!saved || saved.generation !== state.generation) return;
    day = days.get(saved.active);
    for (const [id, d] of days) {
      const c = saved.clocks?.[id];
      if (validTime(c?.elapsed) && c.elapsed <= ROUND_MS * ROUNDS &&
          (c.startedAt === null || (d === day && validTime(c.startedAt)))) d.clock = c;
    }
    folded = saved.folded === true;
    if (day && !snapshot(day.clock).running && ['auto', 'early', 'edit'].includes(saved.entry?.mode)
        && typeof saved.entry.draft === 'string') {
      entry = { meso: '', ...saved.entry };
      if (entry.mode === 'edit' && typeof entry.previous === 'number') {
        const { mesoMan } = huntTotals(state.huntLogs, day.id).daily;
        entry.previous = { fragments: entry.previous, mesoMan };
        entry.meso = String(mesoMan);
      }
    }
    notify = saved.notify === true && alerts.canNotify && Notification.permission === 'granted';
    sound = sound && saved.sound !== false;
    if (day && snapshot(day.clock).running && sound) {
      sound = false;
      message = '타이머를 복원했습니다. 알림음은 소리 버튼으로 다시 켜세요.';
    }
  }
  restore();

  function tabTitle(s) {
    const next = s.running ? formatClock(ROUND_MS * ROUNDS - s.elapsed) + ' · 사냥 중 | ' + title : title;
    if (document.title !== next) document.title = next;
  }
  function draw(s = snapshot(day.clock)) {
    const data = { day, target, counts: day.counts, clock: s, sound, notify, alerts,
      pip, canPip, folded, message: message || storageWarning, confirm, entry, totals: huntTotals(state.huntLogs, day.id) };
    main.draw(data);
    mini?.draw(data);
    tabTitle(s);
  }

  // A visible PiP document supplies the wake-ups while the game has focus.
  // No time is derived from the number of callbacks or visibility changes.
  function schedule(running) {
    const host = pip || window;
    if (running && intervalWindow === host) return;
    if (intervalWindow && !intervalWindow.closed) intervalWindow.clearInterval(interval);
    intervalWindow = running ? host : null;
    if (running) interval = host.setInterval(tick, 250);
  }

  function tick() {
    const s = snapshot(day.clock);
    if (s.completed !== completed) {
      const advance = s.completed > completed;
      completed = s.completed;
      if (s.finished) {
        day.clock = { elapsed: s.elapsed, startedAt: null };
        entry = { mode: 'auto', draft: '', meso: '' };
        folded = false;
        schedule(false);
        saveSession();
        confirm = '';
      }
      if (advance) {
        if (sound) alerts.chime();
        const heading = s.finished ? '룬 4회 완료' : s.round + '번째 룬 시간입니다';
        if (notify && !alerts.notify(heading, day.label + ' · ' + instruction(day, s))) notify = false;
      }
      draw(s);
    } else {
      main.tick(s);
      mini?.tick(s);
      if (s.running) tabTitle(s);
    }
  }

  function sync() {
    const s = snapshot(day.clock);
    completed = s.completed;
    schedule(s.running);
    saveSession();
    draw(s);
  }

  function select(week, number, fallback) {
    // On the first render a saved timer may already have finished while reloading.
    // Afterwards, process a boundary before an automatic day change can steal it.
    if (day?.counts) tick();
    else if (day?.clock.startedAt != null && snapshot(day.clock).finished && !entry) {
      day.clock = changeClock(day.clock, 'pause');
      entry = { mode: 'auto', draft: '', meso: '' };
      folded = false;
    }
    target = days.get(keyOf(week, number));
    const selected = target || (day?.id.startsWith('w' + week + '-') ? day : days.get(keyOf(week, fallback)));
    if (!day || (!entry && !snapshot(day.clock).running)) day = selected;
    if (!day.counts) readCounts(day);
    confirm = '';
    sync();
  }

  function theme() {
    if (pip) pip.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
  }

  async function togglePip() {
    if (!canPip || opening) return;
    if (pip) { pip.close(); return; }
    opening = true;
    try {
      const win = await window.documentPictureInPicture.requestWindow({ width: 388, height: 240 });
      pip = win;
      win.addEventListener('pagehide', () => {
        if (pip !== win) return;
        mini = pip = null;
        tick();
        schedule(snapshot(day.clock).running);
        draw();
      }, { once: true });
      const doc = win.document;
      doc.documentElement.lang = 'ko';
      doc.title = '메이플 사냥 타이머';
      theme();
      // Reuse loaded local styles even if the connection or server is now unavailable.
      for (const sheet of document.styleSheets) {
        if (!sheet.href || new URL(sheet.href).origin !== location.origin) continue;
        const style = doc.createElement('style');
        const assets = new URL('../assets/', sheet.href).href;
        style.textContent = Array.from(sheet.cssRules, rule =>
          rule.cssText.replaceAll('../assets/', assets)).join('\n');
        doc.head.append(style);
      }
      doc.body.className = 'pip-body';
      doc.body.append(document.querySelector('.symbols').cloneNode(true));
      mini = makeView(doc.body, icon, interact, true);
      schedule(snapshot(day.clock).running);
      draw();
    } catch {
      pip?.close();
      report('미니창을 열지 못했습니다. 이 창에서도 사냥 타이머를 사용할 수 있습니다.');
    } finally { opening = false; }
  }

  function saveDrops() {
    const amounts = {};
    for (const [field, raw] of [['fragments', entry.draft], ['mesoMan', entry.meso]]) {
      const value = raw.trim();
      if (!value) continue;
      const n = Number(value.replaceAll(',', ''));
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(n)) {
        report('조각과 메소는 0 이상의 정수로 입력하세요.');
        return false;
      }
      amounts[field] = n;
    }
    if (!Object.keys(amounts).length) {
      report('조각이나 메소 중 하나 이상을 정수로 입력하세요.');
      return false;
    }
    try {
      const updated = recordHunt(day.id, amounts, entry.mode === 'edit' ? entry.previous : null);
      if (!updated) {
        state.huntLogs = load(storageFailure).huntLogs;
        entry.previous = huntTotals(state.huntLogs, day.id).daily;
        report('다른 탭에서 기록이 바뀌었습니다. 합계를 확인하고 다시 저장하세요.');
        return false;
      }
      state.huntLogs = updated;
      onRecord();
      return true;
    } catch {
      report('저장하지 못했습니다. 브라우저 저장 공간과 입력값을 확인하세요.');
      return false;
    }
  }

  async function interact(action, key, delta) {
    if (action === 'pip') return togglePip();
    tick();
    const pending = confirm;
    confirm = '';
    message = '';
    if (entry && !['draft', 'save-drops', 'cancel-drops', 'skip-drops', 'sound', 'notify'].includes(action)) {
      draw();
      return;
    }
    if (action === 'reset' || action === 'clear') {
      confirm = action;
      draw();
      return;
    }
    if (action === 'confirm') action = pending;
    if (action === 'finish') {
      entry = { mode: 'early', draft: '', meso: '', resume: snapshot(day.clock).running };
      day.clock = changeClock(day.clock, 'pause');
    } else if (action === 'fragments') {
      const previous = huntTotals(state.huntLogs, day.id).daily;
      entry = { mode: 'edit', previous, draft: String(previous.fragments), meso: String(previous.mesoMan) };
    } else if (action === 'draft' && entry) {
      entry.draft = key.fragments;
      entry.meso = key.mesoMan;
    } else if (entry && ['save-drops', 'cancel-drops', 'skip-drops'].includes(action)) {
      if (action === 'save-drops' && !saveDrops()) return;
      if (entry.mode === 'early') {
        if (action !== 'cancel-drops') day.clock = freshClock();
        else if (entry.resume) day.clock = changeClock(day.clock, 'start');
      }
      entry = null;
      if (action === 'save-drops') {
        const { weekly } = huntTotals(state.huntLogs, day.id);
        report('저장 완료 · 주간 누적 ' + weekly.fragments.toLocaleString('ko-KR') +
          '개 · ' + weekly.mesoMan.toLocaleString('ko-KR') + '만 메소');
      }
    } else if (action === 'switch' && target) {
      day.clock = changeClock(day.clock, 'pause');
      day = target;
      if (!day.counts) readCounts(day);
    } else if (action === 'count') {
      const { max } = counters.find(c => c.key === key);
      day.counts[key] = advanceCount(day.counts[key], delta, max);
      persistCounts();
    } else if (action === 'clear') {
      for (const c of counters) day.counts[c.key] = 0;
      persistCounts();
    } else if (action === 'fold') {
      folded = !folded;
    } else if (action === 'notify') {
      notify = !notify && await alerts.ask();
      if (!notify) alerts.dismiss();
    } else if (action === 'sound') {
      sound = !sound && await alerts.enableAudio();
      if (sound) alerts.chime();
    } else if (['toggle', 'reset', 'prev', 'next'].includes(action)) {
      if (action === 'toggle') action = snapshot(day.clock).running ? 'pause' : 'start';
      day.clock = changeClock(day.clock, action);
      if (action === 'start' && sound) alerts.enableAudio().then(ok => {
        if (!ok) { sound = false; draw(); }
      });
      alerts.dismiss();
    }
    sync();
  }

  function refresh() {
    for (const d of days.values()) if (d.counts) readCounts(d);
    draw();
  }
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  return { select, theme, refresh };
}
