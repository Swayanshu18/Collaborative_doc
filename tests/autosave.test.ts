import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { Autosave, type SaveStatus } from "@/lib/autosave";

type Send = (content: string, baseVersion: number) => Promise<{ version: number }>;
type Merge = () => Promise<{ content: string; version: number } | null>;

function setup(send: Send, merge?: Merge) {
  const statuses: SaveStatus["state"][] = [];
  const mock = vi.fn(send);
  const autosave = new Autosave<string>({
    version: 1,
    send: mock,
    merge,
    onStatus: (status) => statuses.push(status.state),
  });
  return { autosave, send: mock, statuses };
}

const succeed: Send = async (_content, baseVersion) => ({ version: baseVersion + 1 });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("Autosave", () => {
  it("combines quick edits into one save", async () => {
    const { autosave, send, statuses } = setup(succeed);
    autosave.change("a");
    autosave.change("ab");
    await vi.advanceTimersByTimeAsync(1000);
    expect(send.mock.calls).toEqual([["ab", 1]]);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("saves edits made during a save next, using the new version", async () => {
    const { autosave, send } = setup(async (_content, baseVersion) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return { version: baseVersion + 1 };
    });
    autosave.change("first");
    await vi.advanceTimersByTimeAsync(1000);
    autosave.change("second");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send.mock.calls).toEqual([
      ["first", 1],
      ["second", 2],
    ]);
    expect(autosave.hasUnsavedChanges).toBe(false);
  });

  it("keeps saving during long typing instead of waiting for a pause", async () => {
    const { autosave, send } = setup(succeed);
    for (let i = 0; i < 30; i++) {
      autosave.change("x".repeat(i + 1));
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(send.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(await autosave.flush()).toBe(true);
    expect(send.mock.lastCall?.[0]).toBe("x".repeat(30));
  });

  it("flushes edits made while a save is already running", async () => {
    const { autosave, send } = setup(async (_content, baseVersion) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return { version: baseVersion + 1 };
    });
    autosave.change("first");
    await vi.advanceTimersByTimeAsync(900);
    autosave.change("second");
    const flushed = autosave.flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await flushed).toBe(true);
    expect(send.mock.lastCall).toEqual(["second", 2]);
  });

  it("saves the merged text after someone else saved first", async () => {
    const { autosave, send, statuses } = setup(
      async (content, baseVersion) => {
        if (baseVersion < 5) throw new ApiError(409, "version_conflict", "Conflict", 5);
        return succeed(content, baseVersion);
      },
      async () => ({ content: "mine + theirs", version: 5 }),
    );
    autosave.change("mine");
    await vi.advanceTimersByTimeAsync(2000);
    expect(send.mock.lastCall).toEqual(["mine + theirs", 5]);
    expect(statuses).not.toContain("conflict");
    expect(statuses.at(-1)).toBe("saved");
  });

  it("asks the user if merging fails", async () => {
    const { autosave, statuses } = setup(
      async () => {
        throw new ApiError(409, "version_conflict", "Conflict", 5);
      },
      async () => {
        throw new Error("offline");
      },
    );
    autosave.change("mine");
    await vi.advanceTimersByTimeAsync(2000);
    expect(statuses.at(-1)).toBe("conflict");
    expect(autosave.hasUnsavedChanges).toBe(true);
  });

  it("retries by itself after the connection drops", async () => {
    let online = false;
    const { autosave, statuses } = setup(async (content, baseVersion) => {
      if (!online) throw new ApiError(0, "unreachable", "Offline");
      return succeed(content, baseVersion);
    });
    autosave.change("text");
    await vi.advanceTimersByTimeAsync(1000);
    expect(statuses.at(-1)).toBe("retrying");
    online = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("stops at a conflict until the user chooses, then keeps the latest local text", async () => {
    const { autosave, send, statuses } = setup(async (content, baseVersion) => {
      if (baseVersion < 5) throw new ApiError(409, "version_conflict", "Conflict", 5);
      return succeed(content, baseVersion);
    });
    autosave.change("mine");
    await vi.advanceTimersByTimeAsync(1000);
    autosave.change("mine, continued");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("conflict");

    expect(await autosave.overwrite(5)).toBe(true);
    expect(send).toHaveBeenLastCalledWith("mine, continued", 5);
    expect(autosave.currentVersion).toBe(6);
  });

  it("doesn't retry after access is removed", async () => {
    const { autosave, send, statuses } = setup(async () => {
      throw new ApiError(404, "not_found", "Gone");
    });
    autosave.change("text");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("stopped");
    expect(autosave.hasUnsavedChanges).toBe(true);
  });
});
