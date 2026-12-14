import { config } from "./config.js";

/** A player the platform vouched for. */
export interface VerifiedPlayer {
  /** Boxity account id (24 hex), or a guest id. */
  userId: string;
  username: string;
  displayName: string;
  isGuest: boolean;
}

/**
 * Asks Boxity who holds this game token. The browser gets the token from
 * Legion.SDK.auth.getToken(); only the platform can say whose it is, so the
 * server never trusts a name or id the client sends.
 */
export async function verifyPlayer(token: unknown): Promise<VerifiedPlayer | null> {
  if (typeof token !== "string" || token.length === 0 || token.length > 16_384) return null;
  try {
    const response = await fetch(`${config.BLOXITY_API_URL}/v1/auth/game-token/verify`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ gameSlug: config.GAME_SLUG }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      console.warn(`[auth] game-token verify refused (${response.status})`);
      return null;
    }
    const body = (await response.json()) as { valid?: boolean; user?: Record<string, unknown> };
    const user = body.user ?? {};
    const userId = String(user._id ?? user.userId ?? user.id ?? "");
    if (body.valid === false || !userId) return null;
    const username = String(user.username ?? "player");
    return {
      userId,
      username,
      displayName: String(user.displayName ?? username),
      isGuest: user.accountKind === "guest" || user.isGuest === true,
    };
  } catch (error) {
    console.warn("[auth] game-token verify failed:", (error as Error).message);
    return null;
  }
}
