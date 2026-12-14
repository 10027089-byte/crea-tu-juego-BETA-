import { config } from "./config.js";

/** One badge this game gives. */
export interface Badge {
  /** Permanent: lowercase letters, digits, `_` or `-`. Never rename or reuse one. */
  key: string;
  name: string;
  /** How it is earned. */
  description: string;
  /** A path on this game's own site such as `/badges/first-win.png` (square, 256x256), or an emoji. */
  icon: string;
  rarity: "common" | "uncommon" | "rare" | "epic" | "legendary";
}

/**
 * Every badge this game gives, chosen by the developer. The server declares the
 * full list when it starts, and Boxity shows it on the game's page; a badge left
 * out can no longer be earned. Boxity measures how many players have each.
 */
export const BADGES: Badge[] = [
  { key: "welcome", name: "Welcome", description: "Join the arena.", icon: "👋", rarity: "common" },
  { key: "first_goal", name: "First Goal", description: "Reach the goal platform.", icon: "🏁", rarity: "uncommon" },
  { key: "coin_collector", name: "Coin Collector", description: "Collect 100 coins.", icon: "🪙", rarity: "rare" },
];

const DECLARE_RETRY_MS = 30_000;

/** Off in local development, on a channel Boxity refuses, and when the game has no badges. */
let enabled = Boolean(config.REPORT_TOKEN && config.GAME_ID && BADGES.length > 0);

/** Badges each player on this pod has, or is being given. */
const held = new Map<string, Set<string>>();

/** One badge call to Boxity; null when it failed. */
async function call(action: "declare" | "award" | "owned", body: object): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(`${config.BLOXITY_API_URL}/v1/game-badges/hosted/${config.GAME_ID}/${action}`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.REPORT_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ gameSlug: process.env.BLOXITY_GAME_SLUG?.trim() || undefined, ...body }),
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) return (await response.json()) as Record<string, unknown>;
    console.warn(`[badges] ${action} ${response.status}: ${await response.text()}`);
    if (response.status === 403) enabled = false;
  } catch (error) {
    console.warn(`[badges] ${action} failed:`, (error as Error).message);
  }
  return null;
}

function isBoxityPlayer(userId: string): boolean {
  return /^[a-f0-9]{24}$/i.test(userId);
}

/** Declares the badges, trying again until Boxity has them. */
export async function installBadges(): Promise<void> {
  if (!enabled) return;
  const declared = await call("declare", { badges: BADGES });
  if (declared) console.log("[badges] declared", JSON.stringify(declared));
  else if (enabled) setTimeout(() => void installBadges(), DECLARE_RETRY_MS).unref();
}

/**
 * Learns which badges a player already has. Call it once for every player who
 * joins, badge or not: it is also how Boxity counts who played.
 */
export async function loadBadges(userId: string): Promise<void> {
  if (!enabled || !isBoxityPlayer(userId)) return;
  const known = held.get(userId) ?? new Set<string>();
  held.set(userId, known);
  const result = await call("owned", { userIds: [`legion_${userId}`] });
  const owned = (result?.owned as Record<string, string[]> | undefined)?.[userId.toLowerCase()] ?? [];
  for (const key of owned) known.add(key);
}

/** Forgets a player who left. */
export function forgetBadges(userId: string): void {
  held.delete(userId);
}

/**
 * Gives a player a badge, from server-owned state only (never a client message).
 * Safe to call again and again: it is sent once, and Boxity gives it once. Boxity
 * shows the popup, so the game draws nothing.
 */
export function awardBadge(userId: string, key: string): void {
  if (!enabled || !isBoxityPlayer(userId) || !BADGES.some((badge) => badge.key === key)) return;
  const known = held.get(userId) ?? new Set<string>();
  held.set(userId, known);
  if (known.has(key)) return;
  known.add(key);
  void call("award", { awards: [{ userId: `legion_${userId}`, key }] }).then((result) => {
    if (!result) known.delete(key);
  });
}
