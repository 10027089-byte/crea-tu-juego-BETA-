import { config } from "./config.js";
import { AD_REWARDS, PRODUCTS } from "./products.js";
import { recordGrant } from "./wallet.js";

const DECLARE_RETRY_MS = 30_000;
const MAX_PLAYERS_PER_CALL = 100;

interface Purchase {
  transactionId: string;
  userId: string;
  sku: string;
}

interface EarnedReward {
  transactionId: string;
  userId: string;
  rewardId: string;
}

/** How an ad reward is recorded beside purchases. */
export function adRewardSku(rewardId: string): string {
  return `ad:${rewardId}`;
}

/** Off in local development, on a channel Boxity refuses, and when nothing is sold. */
let enabled = Boolean(config.REPORT_TOKEN && config.GAME_ID && PRODUCTS.length > 0);

/** One Game Store call to Boxity; null when it failed. */
async function call(action: "declare" | "collect" | "confirm", body: object): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(`${config.BLOXITY_API_URL}/v1/store/hosted/${config.GAME_ID}/${action}`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.REPORT_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ gameSlug: process.env.BLOXITY_GAME_SLUG?.trim() || undefined, ...body }),
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) return (await response.json()) as Record<string, unknown>;
    console.warn(`[store] ${action} ${response.status}: ${await response.text()}`);
    if (response.status === 403) enabled = false;
  } catch (error) {
    console.warn(`[store] ${action} failed:`, (error as Error).message);
  }
  return null;
}

/** Declares the products, trying again until Boxity has them. */
export async function installStore(): Promise<void> {
  if (!enabled) return;
  const declared = await call("declare", { products: PRODUCTS, adRewards: AD_REWARDS });
  if (declared) console.log("[store] declared", JSON.stringify(declared));
  else if (enabled) setTimeout(() => void installStore(), DECLARE_RETRY_MS).unref();
}

/**
 * Brings these players' paid purchases and earned ad rewards into this game's own records. Each is
 * recorded once by its transaction, and only then confirmed to Boxity, so a
 * crash in between repeats the purchase instead of losing it.
 */
export async function collectPurchases(userIds: string[]): Promise<void> {
  if (!enabled || userIds.length === 0) return;
  for (let start = 0; start < userIds.length; start += MAX_PLAYERS_PER_CALL) {
    const result = await call("collect", { userIds: userIds.slice(start, start + MAX_PLAYERS_PER_CALL) });
    const recorded: string[] = [];
    const purchases = (result?.purchases as Purchase[] | undefined) ?? [];
    const rewards = (result?.rewards as EarnedReward[] | undefined) ?? [];
    const grants = [...purchases, ...rewards.map(({ rewardId, ...reward }) => ({ ...reward, sku: adRewardSku(rewardId) }))];
    for (const { transactionId, userId, sku } of grants) {
      try {
        await recordGrant({ transactionId, userId, sku });
        recorded.push(transactionId);
      } catch (error) {
        console.error("[store] could not record a purchase:", (error as Error).message);
      }
    }
    if (recorded.length > 0) await call("confirm", { transactionIds: recorded });
  }
}
