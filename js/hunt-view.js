import { formatClock, runLabel, nextRun, DAILY_RUNS, RUN_MS, RUN_MINUTES, ROUNDS, ROUND_MS } from './timer.js';

export const counters = [
  { key: 'mecha', label: 'D.Va 메카', max: 10, image: 'dva-skill' },
  { key: 'blast', label: '자폭', max: 1, image: 'dva-skill' },
  { key: 'bank', label: '저금통', max: 1, image: 'gold-rich' }
];

export function supplies(day, s) {
  if (s.finished) return [];
  const plan = day.rounds[day.run * ROUNDS + s.round - 1];
  if (!plan) return [];
  return [
    ['vip-booster', 'VIP 부스터', plan.vipBoosters],
    ['frozen-crystal', '얼어붙은 결정', plan.frozenCrystals]
  ].filter(([, , n]) => n);
}

export function instruction(day, s) {
  if (s.finished) return RUN_MINUTES + '분 사냥 완료';
  const items = supplies(day, s);
  return items.map(([, name, n]) => name + ' ' + n + '개').join(' · ') || '부스터 없이 사냥';
}

function counterBox({ key, label, image, max }, icon) {
  const group = document.createElement('div');
  group.className = 'hunt-count';
  const name = document.createElement('span');
  name.append(icon(image), label);
  const minus = document.createElement('button');
  minus.textContent = '−';
  const plus = document.createElement('button');
  const value = document.createElement('b');
  const limit = document.createElement('small');
  limit.textContent = ' / ' + max;
  const mark = document.createElement('span');
  plus.append(value, limit, mark);
  for (const [button, delta, text] of [[minus, -1, '한 번 취소'], [plus, 1, '한 번 사용']]) {
    button.dataset.act = 'count';
    button.dataset.key = key;
    button.dataset.delta = delta;
    button.title = label + ' ' + text;
    button.setAttribute('aria-label', button.title);
  }
  group.append(name, minus, plus);
  return { group, update(counts, enabled) {
    const used = counts[key];
    group.hidden = !enabled;
    minus.disabled = !used;
    plus.disabled = used === max;
    group.classList.toggle('reached', plus.disabled);
    value.textContent = used;
    plus.setAttribute('aria-label', label + ' ' + used + '/' + max + (plus.disabled ? ' 완료' : ' 한 번 사용'));
    mark.textContent = plus.disabled ? '✓' : '+';
  } };
}

// Build each document once. A tick never replaces a button or reloads an icon.
export function makeView(container, icon, interact, mini = false) {
  const panel = document.querySelector('#hunt-template').content.firstElementChild.cloneNode(true);
  const field = name => panel.querySelector('[data-field="' + name + '"]');
  const action = name => panel.querySelector('[data-act="' + name + '"]');
  for (const slot of panel.querySelectorAll('[data-game]')) slot.replaceChildren(icon(slot.dataset.game));
  const boxes = counters.map(def => counterBox(def, icon));
  action('clear').before(...boxes.map(box => box.group));
  if (mini) {
    panel.classList.add('mini');
    for (const key of ['fold', 'pip', 'notify']) action(key).hidden = true;
  }
  container.append(panel);
  const run = field('run');
  for (let index = 0; index <= DAILY_RUNS; index++) run.add(new Option(runLabel(index), String(index)));
  run.onchange = () => interact('run', run.value);
  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { act, key, delta } = button.dataset;
    interact(act, key, Number(delta));
  });

  const time = field('time');
  const compact = field('compact');
  const total = field('total-time');
  const segments = [...panel.querySelectorAll('.rune-track i')];
  function tick(s) {
    const text = formatClock(s.remaining);
    if (time.textContent !== text) time.textContent = text;
    const overall = formatClock(RUN_MS - s.elapsed);
    if (total.textContent !== overall) total.textContent = compact.textContent = overall;
    panel.classList.toggle('soon', s.running && s.remaining <= 30000);
    for (const [i, segment] of segments.entries()) {
      const progress = Math.max(0, Math.min(1, s.elapsed / ROUND_MS - i));
      segment.style.setProperty('--progress', progress * 100 + '%');
      segment.classList.toggle('current', !s.finished && i + 1 === s.round);
    }
  }

  function toggle(name, pressed, title) {
    const control = action(name);
    control.setAttribute('aria-pressed', String(pressed));
    control.title = title;
    control.setAttribute('aria-label', title);
  }
  function note(name, text) {
    const row = field(name);
    row.hidden = !text;
    (row.querySelector('span') || row).textContent = text;
  }

  let lastItems;
  function draw({ day, target, clock, counts, sound, notify, alerts, pip, canPip, folded, message, confirm }) {
    const s = clock;
    const collapsed = folded && !mini;
    panel.classList.toggle('running', s.running);
    panel.classList.toggle('finished', s.finished);
    panel.querySelector('.hunt-body').hidden = collapsed;
    compact.hidden = !collapsed;
    field('day').textContent = day.label;
    field('day').title = day.date;
    field('done').textContent = '룬 ' + s.completed + '/' + ROUNDS + ' 완료';
    run.value = String(day.run);
    run.disabled = s.running || (s.elapsed > 0 && !s.finished);
    run.title = run.disabled ? '사냥을 종료하거나 타이머를 초기화한 뒤 회차를 변경하세요.' : '소재비 회차 선택';
    field('round').textContent = s.finished ? '사냥 완료' : s.round + '번째 룬';
    const fold = action('fold');
    fold.hidden = mini;
    fold.setAttribute('aria-expanded', String(!collapsed));
    fold.title = collapsed ? '타이머 펼치기' : '타이머 접기';
    fold.setAttribute('aria-label', fold.title);
    action('prev').disabled = s.finished || s.round === 1;
    action('next').disabled = s.round === ROUNDS;
    const start = action('toggle');
    start.querySelector('use').setAttribute('href', s.running ? '#pause' : '#play');
    start.querySelector('span').textContent = s.running ? '일시정지' : s.finished ? (nextRun(day.run) === DAILY_RUNS ? '추가 사냥' : '2회차 시작')
      : s.elapsed ? '계속하기' : '사냥 시작';
    const active = s.running || (s.elapsed > 0 && !s.finished);
    action('finish').hidden = !active;
    action('reset').hidden = s.running;
    action('reset').disabled = !s.elapsed;
    action('clear').disabled = !Object.values(counts).some(Boolean);
    boxes.forEach((box, i) => box.update(counts, counters[i].key !== 'bank' || day.hunt.goldRichPiggyBank));
    action('sound').disabled = !alerts.canPlay;
    toggle('sound', sound, !alerts.canPlay ? '소리를 지원하지 않는 브라우저입니다' : sound ? '알림음 끄기' : '알림음 켜기');
    action('sound').querySelector('use').setAttribute('href', sound ? '#audio' : '#silent');
    action('notify').disabled = !alerts.canNotify;
    toggle('notify', notify, !alerts.canNotify ? 'PC 알림을 지원하지 않는 환경입니다' : notify ? 'PC 알림 끄기' : 'PC 알림 켜기');
    action('pip').disabled = !canPip;
    action('pip').title = !canPip ? '미니창은 최신 PC용 Chrome 또는 Edge의 보안 환경에서 지원됩니다'
      : pip ? '미니창을 닫고 본창에서 계속 사용' : '게임 위에 미니창 표시';
    action('pip').querySelector('span').textContent = !canPip ? '미니창 미지원' : pip ? '미니창 닫기' : '미니창 열기';

    const itemKey = day.id + '/' + day.run + '/' + s.round + '/' + s.finished;
    if (lastItems !== itemKey) {
      lastItems = itemKey;
      const items = field('items');
      items.replaceChildren();
      for (const [key, name, n] of supplies(day, s)) {
        const line = document.createElement('span');
        line.append(icon(key), name + ' ×' + n);
        items.append(line);
      }
      if (!items.childElementCount) items.textContent = instruction(day, s);
      field('extra').replaceChildren();
      if (day.hunt.extremeCrystal) {
        field('extra').append(icon('frozen-crystal', 'extremeCrystal'),
          '하루 별도 · 혹한의 폭실리언 결정 ×' + day.hunt.extremeCrystal);
      }
    }
    field('extra').hidden = collapsed || day.run === DAILY_RUNS || !day.hunt.extremeCrystal || s.finished ||
      (mini && (confirm || message || (target && target !== day)));
    note('pinned', target && target !== day ? day.label + ' 사냥 기준' : '');
    action('switch').textContent = target ? target.label + '로 전환' : '';
    if (mini && (confirm || message)) field('pinned').hidden = true;
    action('switch').title = '현재 타이머를 일시정지하고 선택한 일차로 전환';
    note('confirm', confirm === 'clear' ? day.label + ' 사용 횟수를 지울까요?'
      : confirm === 'reset' ? '타이머를 처음으로 돌릴까요?' : '');
    note('message', message);
    tick(s);
  }
  return { draw, tick };
}
