import { config } from "./config.js";

/**
 * The boards this game declares. Keep in sync with client/src/boxity.ts LEADERBOARDS.
 * The first declaration creates a board; after that the developer edits it in the Boxity dashboard.
 */
export const LEADERBOARDS = [{ id: "coins", label: "Coins", mode: "sum", format: "number", reset: "weekly" }] as const;

const FLUSH_MS = 15_000;
const BATCH = 200;

type LeaderboardId = (typeof LEADERBOARDS)[number]["id"];

interface PendingScore {
  userId: string;
  board: LeaderboardId;
  score: number;
}

/** Score gains not yet sent, per player per board. */
const pending = new Map<string, PendingScore>();

/**
 * Queues a score for a Boxity player, from server-owned state only (never a client value).
 * On a `sum` board pass the amount just gained; on a `best` or `latest` board pass the score itself.
 */
export function queueScore(userId: string, board: LeaderboardId, score: number): void {
  if (!/^[a-f0-9]{24}$/i.test(userId) || !Number.isFinite(score)) return;
  const definition: { mode?: string; order?: string } = LEADERBOARDS.find((entry) => entry.id === board) ?? {};
  const key = `${userId}|${board}`;
  const queued = pending.get(key)?.score;
  const mode = definition.mode ?? "best";
  const next =
    queued === undefined
      ? score
      : mode === "sum"
        ? queued + score
        : mode === "latest"
          ? score
          : definition.order === "asc"
            ? Math.min(queued, score)
            : Math.max(queued, score);
  pending.set(key, { userId, board, score: next });
}

/**
 * Declares the boards at boot, then sends queued scores to Boxity every 15 seconds and once more
 * on shutdown; a batch the API could not take is queued again.
 * Does nothing unless Boxity hosting gave this pod BLOXITY_REPORT_TOKEN and BLOXITY_GAME_ID.
 */
export function installLeaderboardReporter(): { flush: () => Promise<void> } {
  const enabled = Boolean(config.REPORT_TOKEN && config.GAME_ID);

  const send = async (scores: PendingScore[]): Promise<boolean> => {
    try {
      const response = await fetch(`${config.BLOXITY_API_URL}/v1/leaderboards/hosted/${config.GAME_ID}/report`, {
        method: "POST",
        headers: { authorization: `Bearer ${config.REPORT_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({
          boards: LEADERBOARDS,
          scores: scores.map((row) => ({ board: row.board, userId: `legion_${row.userId}`, score: row.score })),
        }),
        signal: AbortSignal.timeout(8_000),
      });
      console.log(`[leaderboard] ${response.status} ${await response.text()}`);
      return response.status < 500;
    } catch (error) {
      console.warn("[leaderboard] report failed:", (error as Error).message);
      return false;
    }
  };

  const flush = async (): Promise<void> => {
    if (!enabled) {
      pending.clear();
      return;
    }
    const scores = [...pending.values()];
    pending.clear();
    for (let start = 0; start < scores.length; start += BATCH) {
      const batch = scores.slice(start, start + BATCH);
      if (!(await send(batch))) {
        for (const row of batch) queueScore(row.userId, row.board, row.score);
      }
    }
  };

  if (enabled) {
    void send([]);
    setInterval(() => void flush(), FLUSH_MS).unref();
  }
  return { flush };
}
