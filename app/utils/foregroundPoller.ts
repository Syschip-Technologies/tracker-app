/** Bounded, non-overlapping polling; the caller owns visibility and result guards. */
export function createForegroundPoller(options: {
  isActive: () => boolean;
  isAvailable: () => boolean;
  poll: () => Promise<string | undefined>;
  initialDelayMs?: number;
  maxDelayMs?: number;
  schedule?: typeof setTimeout;
  cancel?: typeof clearTimeout;
}) {
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  const initial = options.initialDelayMs ?? 2500;
  const maximum = options.maxDelayMs ?? 10_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let inFlight = false;
  let revision = 0;
  let delay = initial;
  let signature: string | undefined;
  let wakePending = false;

  const clear = () => {
    if (timer !== undefined) cancel(timer);
    timer = undefined;
  };
  const enqueue = (wait: number) => {
    clear();
    if (running && !inFlight && options.isActive() && options.isAvailable()) timer = schedule(tick, wait);
  };
  const tick = async () => {
    timer = undefined;
    if (!running || inFlight || !options.isActive() || !options.isAvailable()) return;
    const current = revision;
    inFlight = true;
    try {
      const next = await options.poll();
      if (current === revision) {
        delay = next !== undefined && next !== signature ? initial : Math.min(maximum, Math.round(delay * 1.5));
        signature = next;
      }
    } catch {
      if (current === revision) delay = Math.min(maximum, delay * 2);
    } finally {
      inFlight = false;
      const wait = wakePending ? 0 : delay;
      wakePending = false;
      enqueue(wait);
    }
  };
  const wake = () => {
    delay = initial;
    wakePending = inFlight;
    enqueue(0);
  };
  return {
    start() { running = true; revision += 1; signature = undefined; wake(); },
    stop() { running = false; revision += 1; wakePending = false; clear(); },
    wake
  };
}
