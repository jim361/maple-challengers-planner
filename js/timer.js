// Timer state stores the elapsed time at the last action, never a tick count.
export const ROUND_MS = 15 * 60 * 1000;
export const ROUNDS = 4;
const TOTAL = ROUNDS * ROUND_MS;

export function freshClock() {
  return { elapsed: 0, startedAt: null };
}

export function snapshot(clock, now = Date.now()) {
  const delta = clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt);
  const elapsed = Math.min(TOTAL, clock.elapsed + delta);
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

// The current guide schedules two items for each boosted rune, VIP first.
// The separate extreme crystal is a once-per-day reward with no assigned round.
export function roundPlan({ vipBoosters, frozenCrystals }) {
  const perRound = Math.max(2, Math.ceil((vipBoosters + frozenCrystals) / ROUNDS));
  return Array.from({ length: ROUNDS }, () => {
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
