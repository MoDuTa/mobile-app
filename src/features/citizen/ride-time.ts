export function rideTiming({ started, minutes }: { started: number; minutes: number }, now: number) {
  const elapsedMs = Math.max(0, now - started);
  const remainingMs = minutes * 60_000 - elapsedMs;
  const overdue = remainingMs < 0;
  const timeSeconds = overdue ? Math.floor(-remainingMs / 1000) : Math.ceil(remainingMs / 1000);
  return { elapsedMs, overdue, timeSeconds };
}

export function formatRideTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes.toString().padStart(2, '0') + ':' + (seconds % 60).toString().padStart(2, '0');
}
