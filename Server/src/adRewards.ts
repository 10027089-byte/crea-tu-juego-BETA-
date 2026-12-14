import { config } from "./config.js";

/** What Boxity confirms about a rewarded ad (POST /v1/ads/reward/verify). */
export interface AdRewardCheck {
  /** The player's Boxity account id, or null for a guest. */
  userId: string | null;
  placement: string | null;
  /** A Create preview token: no real ad ran. */
  test: boolean;
}

/**
 * Checks a rewarded-ad token with Boxity before the reward is granted. A token
 * verifies once, for this game only, within 5 minutes; null means no reward.
 */
export async function verifyAdReward(rewardToken: unknown): Promise<AdRewardCheck | null> {
  if (typeof rewardToken !== "string" || !rewardToken || rewardToken.length > 128 || !config.GAME_SLUG) return null;
  try {
    const response = await fetch(`${config.BLOXITY_API_URL}/v1/ads/reward/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ gameSlug: config.GAME_SLUG, rewardToken }),
      signal: AbortSignal.timeout(8_000),
    });
    const body = (await response.json()) as { valid?: boolean; userId?: string | null; placement?: string | null; test?: boolean };
    if (body.valid !== true) return null;
    return { userId: body.userId ?? null, placement: body.placement ?? null, test: body.test === true };
  } catch (error) {
    console.warn("[ads] reward check failed:", (error as Error).message);
    return null;
  }
}
