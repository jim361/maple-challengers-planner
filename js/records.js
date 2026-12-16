import { KEY, blank, huntTotals, read, replaceState, saveMemo } from './storage.js';
import { decodeBackup, encodeBackup } from './backup.js';

const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('ko-KR');

export function setupRecords(weeks, state, currentWeek) {
  const dialog = $('records-dialog');
  const tabs = [...dialog.querySelectorAll('[data-tab]')];
  const fields = [...$('character').querySelectorAll('[name]')];
  const status = $('backup-status');
  const output = $('export-code');
  const input = $('import-code');
  let pending = null;

  function earnings() {
    const week = currentWeek();
    const id = 'w' + week.week + '-d';
    const { weekly } = huntTotals(state.huntLogs, id + '1');
    $('earnings-title').textContent = week.week + '주차 누적 · ' + week.dateRange;
    $('week-fragments').textContent = num(weekly.fragments) + '개';
    $('week-meso').textContent = num(weekly.mesoMan) + '만 메소';
    $('earnings-days').replaceChildren(...week.days.map(d => {
      const row = document.createElement('tr');
      const log = state.huntLogs?.[id + d.day];
      const date = document.createElement('th');
      date.scope = 'row';
      date.textContent = d.day + '일차';
      const label = document.createElement('span');
      label.textContent = d.date + ' (' + d.weekday + ')';
      date.append(label);
      row.append(date);
      for (const [field, unit] of [['fragments', '개'], ['mesoMan', '만']]) {
        const cell = document.createElement('td');
        const amount = log?.[field];
        cell.textContent = Number.isSafeInteger(amount) ? num(amount) + unit : '—';
        if (amount == null) cell.className = 'unrecorded';
        row.append(cell);
      }
      return row;
    }));
  }

  function refresh() {
    if (!dialog.open) return;
    earnings();
    for (const field of fields) {
      if (document.activeElement !== field) field.value = state.memo?.[field.name] ?? '';
    }
  }

  function cancel() {
    pending = null;
    $('record-confirm').hidden = true;
    status.textContent = '';
  }
  function switchTab(name) {
    cancel();
    for (const tab of tabs) {
      const active = tab.dataset.tab === name;
      tab.setAttribute('aria-pressed', String(active));
      $(tab.dataset.tab).hidden = !active;
    }
    refresh();
  }
  for (const tab of tabs) tab.onclick = () => switchTab(tab.dataset.tab);
  $('records').onclick = () => {
    dialog.showModal();
    switchTab('earnings');
  };
  dialog.onclose = () => {
    cancel();
    input.value = output.value = '';
    output.hidden = true;
  };
  for (const field of fields) {
    field.oninput = () => {
      try {
        saveMemo(field.name, field.value);
        state.memo ??= {};
        state.memo[field.name] = field.value;
        $('memo-state').textContent = '자동 저장됨';
      } catch {
        $('memo-state').textContent = '저장 실패 · 입력값을 복사해 두세요';
      }
    };
  }

  $('copy-code').onclick = async () => {
    output.hidden = true;
    output.value = '';
    try {
      output.value = encodeBackup(read(), weeks);
    } catch {
      status.textContent = '저장된 기록을 읽을 수 없어 코드를 만들지 못했습니다.';
      return;
    }
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = '저장 코드를 클립보드에 복사했습니다.';
    } catch {
      output.hidden = false;
      output.focus();
      output.select();
      status.textContent = '자동 복사를 사용할 수 없습니다. 선택된 코드를 Ctrl+C로 복사하세요.';
    }
  };

  function preview(data) {
    const reset = data === null;
    pending = { data: data ?? blank(), before: localStorage.getItem(KEY) };
    $('confirm-title').textContent = reset ? '모든 기록을 초기화할까요?' : '이 코드로 복원할까요?';
    $('confirm-contents').textContent = reset
      ? '모든 주차의 체크 기록, 조각·메소, 카운터, 캐릭터 메모와 화면 설정이 삭제됩니다.'
      : '완료 ' + Object.values(data.checked).filter(Boolean).length + '건 · 사냥 기록 ' +
        Object.keys(data.huntLogs).length + '일 · ' + (data.memo.job || '직업 미입력');
    const apply = $('apply-replace');
    $('replacement-warning').textContent = reset
      ? '타이머와 입력 중인 정산도 지워집니다. 필요하면 먼저 저장 코드를 복사하세요.'
      : '현재 기록을 교체하고 타이머와 입력 중인 정산을 지웁니다. 필요하면 먼저 저장 코드를 복사하세요.';
    apply.textContent = reset ? '모든 기록 삭제' : '현재 기록 교체';
    apply.className = reset ? 'record-danger' : 'record-primary';
    $('record-confirm').hidden = false;
    $('cancel-replace').focus();
    $('record-confirm').scrollIntoView({ block: 'nearest' });
  }

  input.oninput = cancel;
  $('cancel-replace').onclick = cancel;
  $('inspect-code').onclick = () => {
    cancel();
    try { preview(decodeBackup(input.value, weeks)); }
    catch { status.textContent = '코드를 확인할 수 없습니다. 같은 시즌의 저장 코드를 다시 붙여 넣으세요. 기존 기록은 그대로입니다.'; }
  };
  $('reset-data').onclick = () => {
    cancel();
    try { preview(null); }
    catch { status.textContent = '저장소에 접근할 수 없어 초기화하지 못했습니다.'; }
  };
  $('apply-replace').onclick = () => {
    if (!pending) return;
    try {
      replaceState(pending.data, pending.before);
      location.reload();
    } catch {
      cancel();
      status.textContent = '변경을 적용하지 못했습니다. 다른 창의 변경 사항과 저장 공간을 확인하고 다시 시도하세요.';
    }
  };
  return { refresh };
}
