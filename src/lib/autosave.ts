import { ApiError } from "./api-client";

export type SaveStatus =
  | { state: "saved" }
  | { state: "saving" }
  /** Temporary failure. It retries by itself. */
  | { state: "retrying"; message: string }
  /** Someone else changed the same text first. The user has to choose whose version to keep. */
  | { state: "conflict"; message: string; currentVersion: number }
  /** Access was removed or the session ended. Retrying can't help. */
  | { state: "stopped"; message: string };

type Options<T> = {
  version: number;
  send: (content: T, baseVersion: number) => Promise<{ version: number }>;
  /** Combines local edits with a newer saved version, or returns null if they clash. */
  merge?: () => Promise<{ content: T; version: number } | null>;
  onStatus: (status: SaveStatus) => void;
  delay?: number;
  retryDelay?: number;
};

/**
 * Saves edits at most once per `delay`, with one request in flight at a time.
 *
 * It saves during typing rather than after it, so other people can follow along.
 * Requests never overlap, because each save must be based on the version the
 * previous one returned.
 */
export class Autosave<T> {
  private version: number;
  private pending: { content: T } | null = null;
  private running: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private blocked = false;

  constructor(private readonly options: Options<T>) {
    this.version = options.version;
  }

  get currentVersion() {
    return this.version;
  }

  get hasUnsavedChanges() {
    return this.pending !== null;
  }

  change(content: T) {
    this.pending = { content };
    if (this.blocked) return; // keep the edit, but wait for the user's decision
    if (this.timer === undefined && !this.running) this.options.onStatus({ state: "saving" });
    this.schedule();
  }

  /** Saves everything now. Resolves to whether that worked. */
  async flush(): Promise<boolean> {
    this.cancelTimer();
    let succeeded = true;
    while (succeeded && this.pending && !this.blocked) succeeded = await this.save();
    this.cancelTimerIfSaved();
    return !this.hasUnsavedChanges;
  }

  /** Resolves a conflict by saving the local content on top of the newer version. */
  overwrite(currentVersion: number): Promise<boolean> {
    this.version = currentVersion;
    this.blocked = false;
    return this.flush();
  }

  /** Discards local changes after the editor has loaded `version` from the server. */
  reset(version: number) {
    this.cancelTimer();
    this.version = version;
    this.pending = null;
    this.blocked = false;
    this.options.onStatus({ state: "saved" });
  }

  private schedule(delay = this.options.delay ?? 800) {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      void this.save();
    }, delay);
  }

  private cancelTimer() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private cancelTimerIfSaved() {
    if (!this.pending) this.cancelTimer();
  }

  private save(): Promise<boolean> {
    this.running ??= this.sendPending().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async sendPending(): Promise<boolean> {
    const sending = this.pending;
    if (!sending || this.blocked) return true;
    this.options.onStatus({ state: "saving" });
    try {
      this.version = (await this.options.send(sending.content, this.version)).version;
    } catch (error) {
      return this.handleFailure(error);
    }
    if (this.pending === sending) {
      this.pending = null;
      this.options.onStatus({ state: "saved" });
    } else {
      this.schedule(); // more was typed during the save
    }
    return true;
  }

  private async handleFailure(error: unknown): Promise<boolean> {
    const { status, message, currentVersion } =
      error instanceof ApiError ? error : new ApiError(0, "unknown", "Couldn't save.");

    if (status === 409 && currentVersion !== undefined) {
      // A failed merge request falls back to asking the user, which is always safe.
      const merged = await this.options.merge?.().catch(() => null);
      if (merged) {
        this.version = merged.version;
        this.pending = { content: merged.content };
        this.schedule(0);
        return true;
      }
      this.blocked = true;
      this.options.onStatus({ state: "conflict", message, currentVersion });
    } else if (status >= 400 && status < 500) {
      this.blocked = true;
      this.options.onStatus({ state: "stopped", message });
    } else {
      this.options.onStatus({ state: "retrying", message });
      this.schedule(this.options.retryDelay ?? 5000);
    }
    return false;
  }
}
