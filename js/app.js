import { seasonClock, stats, crystalsFor, CRYSTAL_LIMIT } from './calculations.js';
import { createIcon } from './icons.js';
import { initialize, load, save, KEY } from './storage.js';
import { setupRecords } from './records.js';
import { renderMechanic } from './mechanic.js';

const $ = selector => document.querySelector(selector);
const fmt = n => n.toLocaleString('ko-KR');
const el = (tag, cls = '', text = '') => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  return node;
};
function symbol(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + id);
  svg.setAttribute('class', 'ui');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
function option(name, pressed, run) {
  const button = el('button', '', name);
  button.setAttribute('aria-pressed', String(pressed));
  button.onclick = run;
  return button;
}
function pair(list, name, value) {
  const row = el('div');
  row.append(el('dt', '', name), el('dd', '', value));
  list.append(row);
}

async function loadSchedule() {
  try {
    const revision = new URL(import.meta.url).search;
    const response = await fetch('./data/weeks.json' + revision, { cache: 'no-cache' });
    if (!response.ok) throw new Error('일정 파일 오류 ' + response.status);
    return await response.json();
  } catch (cause) {
    const error = new Error('일정 데이터 로딩 실패', { cause });
    error.name = 'ScheduleError';
    throw error;
  }
}
const { meta, weeks, iconMap, iconVariants, iconFrames, mechanic } = await loadSchedule();
function icon(key, variant, phase) {
  return createIcon(key, iconMap, '', phase, { iconVariants, iconFrames, variant });
}
const failure = () => { $('#storage-alert').hidden = false; };
const state = initialize(failure);
let today = seasonClock();
const findWeek = n => weeks.find(w => w.week === n);
const sameDay = state.ui.lastDate === today.week + '-' + today.day;
let week = (sameDay && findWeek(state.ui.activeWeek)) || findWeek(today.week) || findWeek(state.ui.activeWeek) || weeks[0];
let day = sameDay && Number.isInteger(state.ui.activeDay) && state.ui.activeDay >= 0 && state.ui.activeDay <= week.days.length
  ? state.ui.activeDay : week.week === today.week ? today.day : 1;
let phase = '';
let followToday = week.week === today.week ? day === today.day : !findWeek(today.week);

function theme() {
  const light = state.ui.theme === 'light';
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  $('#theme').replaceChildren(symbol(light ? 'moon' : 'sun'));
  $('#theme').title = (light ? '다크' : '라이트') + ' 모드로 전환';
  $('#theme').setAttribute('aria-label', $('#theme').title);
}

function guide() {
  const src = meta.primarySource;
  const pre = meta.prerequisites;
  const list = $('#guide-dialog dl');
  pair(list, '기본 동선', src.creator + ' · ' + meta.targetTier + ' 목표');
  pair(list, src.creator + ' 공략의 필수 패스', pre.requiredPasses.join(', '));
  pair(list, src.creator + ' 공략의 권장 패스', pre.recommendedPasses.join(', '));
  for (const ref of meta.referenceSources ?? []) pair(list, ref.creator + ' · ' + ref.label, ref.role);
  pair(list, '기본 루틴', pre.dailyBaseRoutine);
  pair(list, '메소 기준', pre.mesoAssumption);
  pair(list, '기록 저장', '이 브라우저에 자동 저장됩니다. 목요일 0시 이후에도 지난주 기록을 볼 수 있습니다.');
  const links = [
    [src.scouterUrl, '환산 주스탯', '환산 주스탯'],
    [src.week1VideoUrl, '1주차 공략', src.week1VideoTitle, src.creator],
    [src.settingVideoUrl, '세팅 공략', src.settingVideoTitle, src.creator],
    ...(meta.referenceSources ?? []).map(ref => [ref.url, ref.label, ref.title, ref.creator]),
    [meta.eventNotice?.url, '테스트월드 공지', meta.eventNotice?.title, '넥슨']
  ];
  for (const [address, label, title, author] of links) {
    if (!address) continue;
    const url = new URL(address);
    if (!['https:', 'http:'].includes(url.protocol)) continue;
    url.protocol = 'https:';
    const link = el('a', '', label + ' ↗');
    link.title = title;
    link.href = url.href;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    if (address !== meta.eventNotice?.url) $('#quick-links').append(link.cloneNode(true));
    if (author) link.textContent = author + ' · ' + link.textContent;
    $('#sources').append(link);
    $('.related').append(link.cloneNode(true));
  }
}

const summaryNames = {
  finalLevel: '최종 레벨', finalLevelWithSupply: '서플라이 반영 후', bossProgress: '보스 진도',
  challengersTier: '챌린저스 등급', itemBurningStage: '아이템 버닝', artifactLevel: '아티팩트',
  solErdaTotal: '솔 에르다', solErdaFragmentsTotal: '솔 에르다 조각', genesisGauge: '제네시스 게이지',
  symbolMesoSpent: '심볼 강화비', epicDungeonMesoSpent: '에픽 던전 비용', expectedRemainingMeso: '예상 잔여 메소'
};
const tiers = ['브론즈', '실버', '골드', '플래티넘', '에메랄드', '다이아몬드', '그랜드마스터', '마스터'];
const tierOf = text => tiers.find(name => text.includes(name)) || '';

function summary() {
  const data = week.summary;
  const name = data.challengersTier.split(' ')[0];
  $('#tier').dataset.tier = name;
  $('#tier').replaceChildren(icon('tier-badge'), name);
  $('#final').textContent = data.finalLevel;
  const list = $('#summary-body dl');
  list.replaceChildren();
  for (const [key, raw] of Object.entries(data)) {
    const value = typeof raw === 'number' ? fmt(raw) + (key.endsWith('Spent') ? ' 메소' : '개') : raw;
    pair(list, summaryNames[key] || key, value);
  }
}

function metrics() {
  const s = stats(week, state.checked);
  $('#percent').textContent = s.percent + '%';
  $('#total').textContent = s.done + ' / ' + s.total + ' 완료';
  $('.meter').setAttribute('aria-valuenow', s.percent);
  $('.meter div').style.width = s.percent + '%';
  $('#crystals').textContent = s.daily + s.weekly;
  $('#limit').textContent = '/ ' + CRYSTAL_LIMIT + '개';
  $('#boss-split').textContent = '일일 ' + s.daily + '  ·  주간 ' + s.weekly;
  $('#over').hidden = s.daily + s.weekly <= CRYSTAL_LIMIT;
  $('#remaining').textContent = fmt(s.remaining);
  $('#budget').textContent = '계획 ' + fmt(s.cost) + ' 메소';
  $('#budget').title = '완료 항목 지출 ' + fmt(s.spent) + ' 메소';
  $('#focus').textContent = day ? day + '일차 체크리스트' : '전체 체크리스트';
  const selected = week.days.find(d => d.day === day);
  $('#count').textContent = selected ? s.byDay[day] + ' / ' + selected.tasks.length : s.done + ' / ' + s.total;
  for (const d of week.days) {
    const btn = $('#days').children[d.day];
    const progress = s.byDay[d.day] + ' / ' + d.tasks.length;
    btn.title = d.date + ' · ' + progress + ' 완료';
    btn.classList.toggle('complete', s.byDay[d.day] === d.tasks.length);
    const label = $('#group-' + d.day);
    if (label) label.textContent = progress;
  }
}

function huntBanner(hunt) {
  const banner = el('div', 'hunt');
  const heading = el('strong');
  heading.append(symbol('bolt'), '하루 사냥 ' + hunt.durationHours + '시간');
  banner.append(heading);
  const items = [
    ['vip-booster', 'VIP 부스터', hunt.vipBoosters],
    ['frozen-crystal', '얼어붙은 결정', hunt.frozenCrystals],
    ['frozen-crystal', '혹한의 폭실리언 결정', hunt.extremeCrystal, 'extremeCrystal'],
    ['gold-rich', '골드리치 저금통', hunt.goldRichPiggyBank],
    ['rune', '폴로프리토', hunt.polloFritto, 'polloFritto']
  ];
  for (const [key, label, value, variant] of items) {
    if (!value) continue;
    const item = el('span', 'supply');
    item.append(icon(key, variant), label);
    if (value !== true) item.append(el('b', '', typeof value === 'number' ? '×' + value : value));
    banner.append(item);
  }
  banner.append(el('strong', 'gain', 'EXP +' + hunt.expGainPct + '%'));
  return banner;
}

function taskCard(task) {
  const card = el('label', 'task');
  const input = el('input');
  input.type = 'checkbox';
  input.checked = !!state.checked[task.id];
  input.id = task.id;
  input.setAttribute('aria-label', task.title);
  const box = el('span', 'box');
  box.append(symbol('check'));
  const body = el('span', 'body');
  const head = el('span', 'task-head');
  const tag = el('span', 'tag phase', task.phase);
  tag.dataset.phase = task.phase;
  head.append(el('strong', '', task.title), tag);
  const tier = tierOf(task.title);
  if (tier && task.title.includes('등급')) {
    const rank = el('span', 'tag rank', tier);
    rank.dataset.tier = tier;
    head.append(rank);
  }
  if (task.flexible) head.append(el('span', 'tag flex', '유연 이동'));
  body.append(head, el('span', 'detail', task.detail));
  const badges = el('span', 'badges');
  if (task.trigger) badges.append(el('span', 'tag trigger', task.trigger));
  if (task.mesoCost) badges.append(el('span', 'tag cost', fmt(task.mesoCost) + ' 메소'));
  if (task.targetExp) badges.append(el('span', 'tag exp', task.targetExp));
  if (task.phase === '연습 보스') badges.append(el('span', 'tag practice', '연습'));
  if (crystalsFor(task)) badges.append(el('span', 'tag crystal', '결정석 +' + crystalsFor(task)));
  if (task.warning) {
    const alert = el('span', 'warning');
    alert.append(symbol('warn'), task.warning);
    body.append(alert);
  }
  card.append(input, box, icon(task.icon, task.id, task.phase), body, badges, el('span', 'stamp', 'CLEAR'));
  return card;
}

function renderList() {
  const container = $('#schedule');
  container.replaceChildren();
  for (const d of week.days) {
    if (day && d.day !== day) continue;
    const section = el('section', 'daily');
    section.dataset.day = d.day;
    const header = el('div', 'day-head row');
    const name = el('h3', '', d.day + '일차 · ' + d.date + ' (' + d.weekday + ')');
    const count = el('span', 'count');
    count.id = 'group-' + d.day;
    if (!day) header.append(name, count);
    const goal = el('span', 'target');
    goal.append(symbol('target'), '목표', el('b', '', d.targetEndExp));
    header.append(goal);
    if (day) $('.list-title').append(goal);
    else section.append(header);
    section.append(huntBanner(d.huntSummary));
    const list = el('div', 'cards');
    list.append(...d.tasks.map(taskCard));
    section.append(list);
    container.append(section);
  }
}

function update() {
  metrics();
  let shown = 0;
  const incomplete = $('#incomplete').checked;
  for (const section of $('#schedule').children) {
    const d = week.days.find(d => d.day === Number(section.dataset.day));
    let count = 0;
    for (const task of d.tasks) {
      const input = document.getElementById(task.id);
      input.checked = !!state.checked[task.id];
      const visible = (!phase || task.phase === phase) && !(incomplete && input.checked);
      input.closest('label').hidden = !visible;
      if (visible) count++;
    }
    section.hidden = !count && !day;
    shown += count;
  }
  $('#empty').hidden = shown > 0;
  $('#empty h3').textContent = incomplete && !phase ? '모두 완료했습니다!' : '선택한 조건에 맞는 일정이 없습니다.';
  $('#filter span').textContent = phase || '전체 분류';
  $('#filter').classList.toggle('active', Boolean(phase));
  for (const b of $('#phases').children) b.setAttribute('aria-pressed', String(b.value === phase));
}

function showDay(next) {
  day = next;
  state.ui.activeDay = day;
  state.ui.lastDate = today.week + '-' + today.day;
  $('.list-title .target')?.remove();
  for (const [index, b] of [...$('#days').children].entries()) {
    b.setAttribute('aria-pressed', String(index === day));
  }
  renderList();
  update();
}

function selectDay(next) {
  followToday = week.week === today.week && next === today.day;
  const top = $('.week').getBoundingClientRect().top;
  showDay(next);
  save(state, null, failure);
  // A sticky day selector may have been clicked from deep in the previous list.
  if (top < 0) $('.week').scrollIntoView({ block: 'start' });
}

function showWeek(next) {
  week = next;
  $('#title').textContent = week.week + '주차 육성 체크리스트';
  state.ui.activeWeek = week.week;
  $('#weeks').replaceChildren(...weeks.map(w => option(w.week + '주차', w === week, () => {
    if (w === week) return;
    followToday = w.week === today.week;
    day = w.week === today.week ? today.day : 1;
    phase = '';
    showWeek(w);
    save(state, null, failure);
  })));
  $('#range').textContent = week.dateRange;
  const tabs = [option('전체', !day, () => selectDay(0))];
  for (const d of week.days) {
    const button = option('', d.day === day, () => selectDay(d.day));
    button.append(el('span', '', d.day + '일차'), el('small', '', d.weekday));
    if (week.week === today.week && d.day === today.day) button.setAttribute('aria-current', 'date');
    tabs.push(button);
  }
  $('#days').replaceChildren(...tabs);
  const phases = new Set(week.days.flatMap(d => d.tasks.map(t => t.phase)));
  $('#phases').replaceChildren(...['', ...phases].map(p => {
    const btn = option(p || '전체 분류', p === phase, () => {
      phase = p;
      filters(false);
      $('#filter').focus();
      update();
    });
    btn.value = p;
    return btn;
  }));
  summary();
  showDay(day);
}

function tick() {
  const next = seasonClock();
  const [d, h, m] = next.reset;
  $('#clock').textContent = d + '일 ' + h + '시간 ' + m + '분';
  if (today.week === next.week && today.day === next.day) return;
  today = next;
  if (followToday && findWeek(next.week)) {
    day = next.day;
    phase = '';
    showWeek(findWeek(next.week));
    return;
  }
  $('#days [aria-current]')?.removeAttribute('aria-current');
  if (week.week === next.week) $('#days').children[next.day].setAttribute('aria-current', 'date');
}

function filters(open) {
  $('#phases').hidden = !open;
  $('#filter').setAttribute('aria-expanded', String(open));
}

const mechanicLink = $('#views a[href="#mechanic"]');
mechanicLink.prepend(icon('메카닉'));
function showView() {
  const active = location.hash === '#mechanic';
  if (active && !$('#mech-sections').childElementCount) {
    renderMechanic(mechanic, icon);
  }
  $('#mechanic-view').hidden = !active;
  $('#week-view').hidden = active;
  for (const link of document.querySelectorAll('#views a')) {
    if (active === (link === mechanicLink)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = active ? mechanic.title + ' · ' + meta.title : meta.title;
}
window.addEventListener('hashchange', () => {
  showView();
  window.scrollTo(0, 0);
});
const records = setupRecords(weeks, state);
$('#brand').textContent = meta.title;
$('#season').textContent = meta.season;
$('#level').textContent = 'Lv.' + meta.targetLevel;
$('#tier-goal').hidden = !meta.targetTier;
$('#target-tier').textContent = meta.targetTier || '';
$('#duration').textContent = meta.targetDurationWeeks;
guide();
theme();
showWeek(week);
tick();
setInterval(tick, 1000 * 15);
document.addEventListener('visibilitychange', tick);

$('#guide').onclick = () => $('#guide-dialog').showModal();
let shareTimeout;
$('#share').onclick = async () => {
  // Share only the public page and the known guide fragment.
  const url = $('link[rel="canonical"]').href + (location.hash === '#mechanic' ? '#mechanic' : '');
  try {
    await navigator.clipboard.writeText(url);
    clearTimeout(shareTimeout);
    $('#share-notice').hidden = false;
    shareTimeout = setTimeout(() => { $('#share-notice').hidden = true; }, 3200);
  } catch {
    $('#share-url').value = url;
    $('#share-dialog').showModal();
    $('#share-url').select();
  }
};
$('#theme').onclick = () => {
  state.ui.theme = state.ui.theme === 'light' ? 'dark' : 'light';
  theme();
  save(state, null, failure);
};
$('#summary').onclick = () => {
  const panel = $('#summary-body');
  panel.hidden = !panel.hidden;
  $('#summary').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden && $('.report').getBoundingClientRect().top < 0) {
    $('.report').scrollIntoView({ block: 'start' });
  }
};
$('#filter').onclick = () => filters($('#phases').hidden);
document.addEventListener('click', e => {
  if (!e.target.closest('#filter, #phases')) filters(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#phases').hidden) {
    filters(false);
    $('#filter').focus();
  }
});
$('#incomplete').onchange = update;
$('#empty button').onclick = () => {
  phase = '';
  $('#incomplete').checked = false;
  update();
};
$('#schedule').onchange = e => {
  const input = e.target;
  if (input.checked) state.checked[input.id] = true;
  else delete state.checked[input.id];
  save(state, input.id, failure);
  update();
};
window.addEventListener('storage', event => {
  if (event.key !== KEY) return;
  try {
    if (JSON.parse(event.newValue)?.generation !== state.generation) {
      location.reload();
      return;
    }
  } catch { failure(); return; }
  const latest = load(failure);
  state.checked = latest.checked;
  state.memo = latest.memo;
  state.ui.theme = latest.ui.theme;
  records.refresh();
  theme();
  update();
});
showView();
$('#start').hidden = true;
$('#app').hidden = false;
