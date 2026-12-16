// Timer state stores the elapsed time at the last action, never a tick count.
export const ROUND_MS = 15 * 60 * 1000;
export const ROUNDS = 2;
export const RUN_MS = ROUNDS * ROUND_MS;
export const RUN_MINUTES = RUN_MS / 60000;
export const DAILY_RUNS = 2;

// Index 0 and 1 use the daily plan. Additional hunts have no planned supplies.
export function nextRun(run) {
  return Math.min(DAILY_RUNS, run + 1);
}

export function runLabel(run) {
  return run === DAILY_RUNS ? '추가 사냥' : '소재비 ' + (run + 1) + '회차';
}

export function freshClock() {
  return { elapsed: 0, startedAt: null };
}

export function snapshot(clock, now = Date.now()) {
  const delta = clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt);
  const elapsed = Math.min(RUN_MS, clock.elapsed + delta);
  const completed = Math.floor(elapsed / ROUND_MS);
  const finished = completed === ROUNDS;
  const round = Math.min(ROUNDS, completed + 1);
  return {
    elapsed, round, completed, remaining: round * ROUND_MS - elapsed,
    running: !finished && clock.startedAt !== null, finished
  };
}

export function changeClock(clock, action, now = Date.now()) {
  const s = snapshot(clock, now);
  switch (action) {
    case 'start':
      if (s.running) return clock;
      return { elapsed: s.finished ? 0 : s.elapsed, startedAt: now };
    case 'pause':
      return { elapsed: s.elapsed, startedAt: null };
    case 'reset':
      return freshClock();
    case 'prev':
    case 'next': {
      const target = s.round + (action === 'next' ? 1 : -1);
      if (target < 1 || target > ROUNDS) return clock;
      return { elapsed: (target - 1) * ROUND_MS, startedAt: s.running ? now : null };
    }
    default:
      return clock;
  }
}

// A previous version stored one continuous hour without a run index.
// Preserve its current half and remaining time when this tab is reloaded.
export function restoreRun(saved, active, now = Date.now()) {
  const valid = n => Number.isSafeInteger(n) && n >= 0;
  if (!valid(saved?.elapsed) || (saved.startedAt !== null && !(active && valid(saved.startedAt)))) return null;
  const { elapsed, startedAt, run } = saved;
  if (run !== undefined) {
    if (!valid(run) || run > DAILY_RUNS || elapsed > RUN_MS) return null;
    return { run, clock: { elapsed, startedAt } };
  }
  if (elapsed > 2 * RUN_MS) return null;
  const time = elapsed + (startedAt === null ? 0 : Math.max(0, now - startedAt));
  if (time < RUN_MS) return { run: 0, clock: { elapsed, startedAt } };
  return { run: 1, clock: {
    elapsed: Math.min(RUN_MS, time - RUN_MS),
    startedAt: startedAt === null || time >= 2 * RUN_MS ? null : now
  } };
}

// The current guide schedules two items for each boosted rune, VIP first.
// The separate extreme crystal is a once-per-day reward with no assigned round.
export function roundPlan({ vipBoosters, frozenCrystals }) {
  const dailyRounds = DAILY_RUNS * ROUNDS;
  const perRound = Math.max(2, Math.ceil((vipBoosters + frozenCrystals) / dailyRounds));
  return Array.from({ length: dailyRounds }, () => {
    const vip = Math.min(perRound, vipBoosters);
    const frozen = Math.min(perRound - vip, frozenCrystals);
    vipBoosters -= vip;
    frozenCrystals -= frozen;
    return { vipBoosters: vip, frozenCrystals: frozen };
  });
}

export function advanceCount(value, delta, max) {
  return Math.max(0, Math.min(max, value + delta));
}

export function formatClock(ms) {
  const seconds = Math.ceil(ms / 1000);
  const digits = n => String(n).padStart(2, '0');
  return digits(Math.floor(seconds / 60)) + ':' + digits(seconds % 60);
}
