import { freshClock, changeClock, snapshot, roundPlan, advanceCount, formatClock, restoreRun, nextRun, runLabel, DAILY_RUNS, RUN_MS, RUN_MINUTES } from './timer.js';
import { makeView, counters, instruction } from './hunt-view.js';
import { huntAlerts } from './hunt-alerts.js';
import { SESSION, saveCounts } from './storage.js';

const keyOf = (week, day) => 'w' + week + '-d' + day;
export function setupHunt(weeks, icon, state) {
  const days = new Map();
  for (const week of weeks) {
    for (const { day, date, huntSummary: hunt } of week.days) {
      const id = keyOf(week.week, day);
      days.set(id, {
        id, date, hunt, rounds: roundPlan(hunt), run: 0, clock: freshClock(),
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
  let confirm = '', message = '', storageWarning = '';
  let folded = false, sound = alerts.canPlay, notify = false;
  let opening = false;

  function report(text) {
    message = text;
    clearTimeout(timeout);
    if (day) draw();
    timeout = setTimeout(() => { message = ''; draw(); }, 5200);
  }

  // Timer position and run selection belong to this tab, separate from daily counters.
  function storageFailure() {
    storageWarning = '타이머 또는 카운터를 저장할 수 없습니다.';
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
      if (d.run || d.clock.elapsed || d.clock.startedAt !== null) clocks[id] = { ...d.clock, run: d.run };
    }
    try {
      sessionStorage.setItem(SESSION, JSON.stringify({ generation: state.generation, active: day.id, clocks, folded, sound, notify }));
    } catch { storageFailure(); }
  }
  function restore() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(SESSION)); }
    catch { storageFailure(); }
    if (!saved || saved.generation !== state.generation) return;
    day = days.get(saved.active);
    for (const [id, d] of days) {
      const restored = restoreRun(saved.clocks?.[id], d === day);
      if (restored) Object.assign(d, restored);
    }
    folded = saved.folded === true;
    notify = saved.notify === true && alerts.canNotify && Notification.permission === 'granted';
    sound = sound && saved.sound !== false;
    if (day && snapshot(day.clock).running && sound) {
      sound = false;
      message = '타이머를 복원했습니다. 알림음은 소리 버튼으로 다시 켜세요.';
    }
  }
  restore();

  function tabTitle(s) {
    const next = s.running ? formatClock(RUN_MS - s.elapsed) + ' · 사냥 중 | ' + title : title;
    if (document.title !== next) document.title = next;
  }
  function draw(s = snapshot(day.clock)) {
    const data = { day, target, counts: day.counts, clock: s, sound, notify, alerts,
      pip, canPip, folded, message: message || storageWarning, confirm };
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
        folded = false;
        schedule(false);
        saveSession();
        confirm = '';
      }
      if (advance) {
        if (sound) alerts.chime();
        const heading = s.finished ? RUN_MINUTES + '분 사냥 완료' : s.round + '번째 룬 시간입니다';
        const body = day.label + ' · ' + runLabel(day.run) + (s.finished ? '' : ' · ' + instruction(day, s));
        if (notify && !alerts.notify(heading, body)) notify = false;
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
    else if (day?.clock.startedAt != null && snapshot(day.clock).finished) {
      day.clock = changeClock(day.clock, 'pause');
      folded = false;
    }
    target = days.get(keyOf(week, number));
    const selected = target || (day?.id.startsWith('w' + week + '-') ? day : days.get(keyOf(week, fallback)));
    if (!day || !snapshot(day.clock).running) day = selected;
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

  async function interact(action, key, delta) {
    if (action === 'pip') return togglePip();
    tick();
    const pending = confirm;
    confirm = '';
    message = '';
    if (action === 'reset' || action === 'clear') {
      confirm = action;
      draw();
      return;
    }
    if (action === 'confirm') action = pending;
    if (action === 'finish') {
      // A late click at the 30-minute boundary must not clear a completed run.
      if (!snapshot(day.clock).finished) day.clock = freshClock();
      alerts.dismiss();
    } else if (action === 'run') {
      const s = snapshot(day.clock);
      const run = Number(key);
      if (!s.running && (!s.elapsed || s.finished) && Number.isInteger(run) && run >= 0 && run <= DAILY_RUNS) {
        day.run = run;
        day.clock = freshClock();
        alerts.dismiss();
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
      if (action === 'start' && snapshot(day.clock).finished) day.run = nextRun(day.run);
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
