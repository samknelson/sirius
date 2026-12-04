/**
 * Process-local admission, including bounded bookkeeping. Keys must come from
 * authenticated identities or the transport address, never forwarded headers.
 * A refused attempt allocates nothing. Edge limits are still needed across replicas.
 */
export class ParserBudget {
  private entries = new Map<string, { started: number; attempts: number; active: number }>();
  private active = 0;
  private weight = 0;
  private started = 0;
  private attempts = 0;

  constructor(private readonly limits: {
    active: number;
    perKey: number;
    attempts: number;
    totalAttempts: number;
    keys: number;
    weight?: number;
    windowMs?: number;
  }) {}

  acquire(key: string, weight = 0): (() => void) | undefined {
    const now = Date.now();
    const windowMs = this.limits.windowMs ?? 60_000;
    if (now - this.started >= windowMs) {
      this.started = now;
      this.attempts = 0;
      for (const [id, entry] of this.entries) {
        if (!entry.active && now - entry.started >= windowMs) this.entries.delete(id);
      }
    }
    let entry = this.entries.get(key);
    if (entry && now - entry.started >= windowMs) {
      entry.started = now;
      entry.attempts = 0;
    }
    if (this.active >= this.limits.active ||
        (entry?.active ?? 0) >= this.limits.perKey ||
        (entry?.attempts ?? 0) >= this.limits.attempts ||
        this.attempts >= this.limits.totalAttempts ||
        (!entry && this.entries.size >= this.limits.keys) ||
        this.weight + weight > (this.limits.weight ?? Infinity)) return;
    if (!entry) {
      entry = { started: now, attempts: 0, active: 0 };
      this.entries.set(key, entry);
    }
    entry.attempts++;
    entry.active++;
    this.attempts++;
    this.active++;
    this.weight += weight;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      entry.active--;
      this.active--;
      this.weight -= weight;
    };
  }
}
