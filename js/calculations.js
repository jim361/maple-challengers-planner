export const CRYSTAL_LIMIT = 90;
const DAY = 86_400_000;
const KST = 9 * 3_600_000;
// The original data has month/day labels only. Anchor the season across New Year.
const START = Date.UTC(2026, 11, 17);

export function seasonClock(now = Date.now()) {
  const local = now + KST;
  const days = Math.floor((local - START) / DAY);
  const week = Math.floor(days / 7) + 1;
  const day = days - (week - 1) * 7 + 1;
  const mins = Math.ceil((START + week * 7 * DAY - local) / 60_000);
  const reset = [Math.floor(mins / 1440), Math.floor(mins / 60) % 24, mins % 60];
  return { week, day, reset };
}

export function crystalsFor(task) {
  return task.phase === '연습 보스' ? 0 : task.crystals;
}

export function stats(week, checked) {
  let total = 0, done = 0, daily = 0, weekly = 0, cost = 0, spent = 0;
  const byDay = {};
  for (const { day, tasks } of week.days) {
    byDay[day] = 0;
    for (const task of tasks) {
      total++;
      cost += task.mesoCost;
      if (!checked[task.id]) continue;
      byDay[day]++;
      done++;
      spent += task.mesoCost;
      if (task.phase === '주간 보스') weekly += crystalsFor(task);
      else daily += crystalsFor(task);
    }
  }
  return {
    total, done, byDay, daily, weekly, cost, spent,
    remaining: cost - spent,
    percent: total ? Math.round(done / total * 1000) / 10 : 0
  };
}
