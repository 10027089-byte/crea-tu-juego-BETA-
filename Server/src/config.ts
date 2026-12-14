/**
 * Everything this server knows about where it runs. Boxity hosting injects the
 * BLOXITY_* variables on every deploy; the production values below are used
 * only when nothing was told (local development).
 */
const PROD_BASE_DOMAIN = "bloxity.io";

function told(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value.replace(/\/+$/, "") : fallback;
}

export const config = {
  PORT: Number(process.env.PORT) || 2567,
  BLOXITY_ENV: told("BLOXITY_ENV", "prod"),
  BLOXITY_API_URL: told("BLOXITY_API_URL", `https://api.${PROD_BASE_DOMAIN}`),
  BLOXITY_MATCHMAKER_URL: told("BLOXITY_MATCHMAKER_URL", `https://play.${PROD_BASE_DOMAIN}`),
  BLOXITY_PORTAL_URL: told("BLOXITY_PORTAL_URL", `https://${PROD_BASE_DOMAIN}`),
  BLOXITY_STATIC_URL: told("BLOXITY_STATIC_URL", `https://static.${PROD_BASE_DOMAIN}`),
  /** The hosting id: the game's slug on Boxity. */
  GAME_ID: process.env.BLOXITY_GAME_ID?.trim() || "",
  GAME_SLUG: process.env.BLOXITY_GAME_SLUG?.trim() || process.env.BLOXITY_GAME_ID?.trim() || "",
  CHANNEL: process.env.BLOXITY_CHANNEL?.trim() || "local",
  /** Authenticates room reports, stat reports and the Game Store; scoped to this game. Absent locally. */
  REPORT_TOKEN: process.env.BLOXITY_REPORT_TOKEN?.trim() || "",
  MONGODB_URI: process.env.MONGODB_URI?.trim() || "",
  /** Players per room: must equal roomSize in BLOXITY_CODE_METADATA.md (2-100). Boxity sizes the pods. */
  MAX_PLAYERS: 100,
} as const;
