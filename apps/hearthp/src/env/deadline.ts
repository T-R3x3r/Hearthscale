/**
 * A request's time limit that stands still while the request waits on the
 * person: a tool body parked on a card the person has not answered yet
 * keeps the time it had left.
 */
export class Deadline {
  private left: number;
  private since = 0;
  private timer: NodeJS.Timeout | null = null;
  private expire: (() => void) | null = null;
  private held = 0;

  constructor(readonly ms: number) {
    this.left = ms;
  }

  /** Starts counting; `expire` runs once the time is spent. */
  start(expire: () => void): void {
    this.expire = expire;
    this.run();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.expire = null;
  }

  /** Stands still until `waiting` settles. */
  async hold<T>(waiting: Promise<T>): Promise<T> {
    this.held += 1;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.left -= Date.now() - this.since;
    }
    try {
      return await waiting;
    } finally {
      this.held -= 1;
      this.run();
    }
  }

  private run(): void {
    if (!this.expire || this.held > 0 || this.timer) return;
    this.since = Date.now();
    this.timer = setTimeout(this.expire, Math.max(0, this.left));
  }
}
