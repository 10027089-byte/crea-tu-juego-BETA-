import { config } from "./config.js";

/** One player's current values, read from server-owned state only. */
export interface StatRow {
  userId: string;
  values: Record<string, number>;
}

const DEFINITIONS = [
  { key: "coins_collected", label: "Coins Collected", type: "number", sortOrder: 1 },
  { key: "goals_reached", label: "Goals Reached", type: "number", sortOrder: 2 },
];

const MAX_VALUE = 1_000_000_000;
const BATCH = 200;

/**
 * Reports player stats to Boxity (missions, leaderboards, profiles) every
 * minute and once more on shutdown. Does nothing unless Boxity hosting gave
 * this pod BLOXITY_REPORT_TOKEN and BLOXITY_GAME_ID.
 */
export function installStatReporter(collect: () => StatRow[]): { flush: () => Promise<void> } {
  const enabled = Boolean(config.REPORT_TOKEN && config.GAME_ID);

  const flush = async (): Promise<void> => {
    if (!enabled) return;
    const players = collect()
      .filter((row) => /^[a-f0-9]{24}$/i.test(row.userId))
      .map((row) => ({
        userId: `legion_${row.userId}`,
        values: Object.fromEntries(
          Object.entries(row.values).filter(([, value]) => Number.isFinite(value) && value >= 0 && value <= MAX_VALUE),
        ),
      }))
      .filter((row) => Object.keys(row.values).length > 0);
    for (let start = 0; start < players.length; start += BATCH) {
      try {
        const response = await fetch(`${config.BLOXITY_API_URL}/v1/games/${config.GAME_ID}/stats`, {
          method: "POST",
          headers: { authorization: `Bearer ${config.REPORT_TOKEN}`, "content-type": "application/json" },
          body: JSON.stringify({ definitions: DEFINITIONS, players: players.slice(start, start + BATCH) }),
          signal: AbortSignal.timeout(8_000),
        });
        console.log(`[stats] ${response.status} ${await response.text()}`);
      } catch (error) {
        console.warn("[stats] report failed:", (error as Error).message);
      }
    }
  };

  if (enabled) setInterval(() => void flush(), 60_000).unref();
  return { flush };
}
