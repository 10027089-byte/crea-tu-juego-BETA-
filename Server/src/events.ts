// Boxity game events: this server tells Boxity what events may change in the game
// (its knobs, each with a range the game handles safely), then follows the values
// Boxity sets while an event runs (Double Coins weekends, a winter look, low
// gravity...). Boxity plans the events and draws everything players see about
// them; the game only applies the values.
//
// Self-contained (reads only the env Boxity hosting gives the pod), so it can be
// dropped into any game server. No-op locally (no BLOXITY_REPORT_TOKEN or BLOXITY_API_URL).
// docs.bloxity.io > Events and knobs.
//
// Rules:
// - Give every reward that has a multiplier knob through reward(), never with
//   `coins += n` directly, or events cannot double it.
// - Every value inside a knob's range must work: Boxity may pick any of them.
// - Knob keys are permanent. Describe what each knob does in plain words.

export type KnobValue = number | string | boolean;

export interface KnobDefinition {
  key: string;
  kind: "multiplier" | "number" | "color" | "choice" | "toggle";
  group: "reward" | "look" | "rules" | "spawn" | "content";
  label: string;
  /** What the knob does, in plain words (Boxity plans events from it). */
  describe: string;
  /** For the standard knobs Boxity knows by role. */
  role?: string;
  /** What it does (generous, harder, easier, chaotic, cozy, spooky, festive, competitive) and when it suits (any, winter, halloween...). */
  tags?: string[];
  /** Players are told about it ("2× Coins"). */
  visible?: boolean;
  default?: KnobValue;
  min?: number;
  max?: number;
  step?: number;
  choices?: Array<string | { value: string; describe: string }>;
}

/**
 * What events may change in this game. The starter set: keep these, and add knobs that fit your game (its own
 * rewards, spawns, maps, modes, rule numbers), each with a range you have tested at both ends.
 */
export const KNOBS: KnobDefinition[] = [
  { key: "coinsMultiplier", kind: "multiplier", group: "reward", role: "coins", label: "Coins", visible: true, min: 1, max: 3, step: 0.5,
    describe: "Multiplies every coin a player collects.", tags: ["generous", "any"] },
  { key: "bonusCoinRate", kind: "number", group: "spawn", role: "bonusSpawn", label: "Coin respawn speed", visible: true, min: 1, max: 4, step: 0.5, default: 1,
    describe: "How much faster collected coins come back; 2 means twice as fast.", tags: ["generous", "chaotic", "any"] },
  { key: "skyColor", kind: "color", group: "look", role: "skyColor", label: "Sky", default: "#9fd3ff",
    describe: "The colour of the sky behind the arena.", tags: ["any"] },
  { key: "fogColor", kind: "color", group: "look", role: "fogColor", label: "Fog", default: "#9fd3ff",
    describe: "The colour of the distance fog.", tags: ["any"] },
  { key: "fogDensity", kind: "number", group: "look", role: "fogDensity", label: "Fog density", min: 0, max: 1, step: 0.1, default: 0,
    describe: "How thick the fog is: 0 is the normal clear view, 1 is thick fog that hides far platforms.", tags: ["spooky", "cozy", "winter", "halloween"] },
  { key: "lightTint", kind: "color", group: "look", role: "lightTint", label: "Light tint", default: "#ffffff",
    describe: "The colour of the sunlight on everything.", tags: ["festive", "any"] },
  { key: "lightIntensity", kind: "number", group: "look", role: "lightIntensity", label: "Light", min: 0.4, max: 1.4, step: 0.1, default: 1,
    describe: "How bright the scene is; below 1 is dimmer, above 1 brighter.", tags: ["spooky", "any"] },
  { key: "weather", kind: "choice", group: "look", role: "weather", label: "Weather",
    choices: ["none", "snow", "rain", "leaves", "confetti", "petals", "embers"], default: "none",
    describe: "Particles falling (or for embers, rising) over the arena.", tags: ["winter", "christmas", "autumn", "halloween", "spring", "festive"] },
  { key: "timeOfDay", kind: "choice", group: "look", role: "timeOfDay", label: "Time of day",
    choices: [
      { value: "day", describe: "Normal bright daylight" },
      { value: "sunset", describe: "Warm orange evening light" },
      { value: "night", describe: "Dark blue night with dim light" },
    ], default: "day",
    describe: "The time of day the arena is lit for.", tags: ["cozy", "spooky", "any"] },
  { key: "moveSpeed", kind: "number", group: "rules", role: "moveSpeed", label: "Run speed", visible: true, min: 0.8, max: 1.5, step: 0.1, default: 1,
    describe: "How fast players run; 1.5 is half again as fast.", tags: ["chaotic", "easier", "any"] },
  { key: "jumpPower", kind: "number", group: "rules", role: "jumpPower", label: "Jump power", visible: true, min: 0.8, max: 1.5, step: 0.1, default: 1,
    describe: "How high players jump.", tags: ["chaotic", "easier", "any"] },
  { key: "gravity", kind: "number", group: "rules", role: "gravity", label: "Gravity", visible: true, min: 0.5, max: 1, step: 0.1, default: 1,
    describe: "How strongly players fall; lower feels floaty, like the moon.", tags: ["chaotic", "any"] },
];

/** A live event, for display (Boxity draws the banner; the game may name it in its HUD). */
export interface LiveEvent {
  id: string;
  name: string;
  emoji: string;
  endsAt: string;
}

/** Told by Boxity hosting on every deploy; events stay off without it (local development). */
const API_URL = (process.env.BLOXITY_API_URL?.trim() || "").replace(/\/+$/, "");
const GAME_ID = process.env.BLOXITY_GAME_ID?.trim() || "";
const GAME_SLUG = process.env.BLOXITY_GAME_SLUG?.trim() || "";
const REPORT_TOKEN = process.env.BLOXITY_REPORT_TOKEN?.trim() || "";
const DECLARE_RETRY_MS = 30_000;
const DEFAULT_POLL_S = 60;

const defaults: Record<string, KnobValue> = Object.fromEntries(
  KNOBS.map((k) => [k.key, k.default ?? (k.kind === "multiplier" ? 1 : k.kind === "toggle" ? false : k.kind === "number" ? k.min ?? 0 : "")]),
);
let values: Record<string, KnobValue> = { ...defaults };
let events: LiveEvent[] = [];
let version = "";
const listeners = new Set<(values: Record<string, KnobValue>, events: LiveEvent[]) => void>();

/** A knob's current value (its default when no event sets it). */
export function knob<T extends KnobValue>(key: string): T {
  return (key in values ? values[key] : defaults[key]) as T;
}

/** Every knob's current value, for sending to clients. */
export function knobValues(): Record<string, KnobValue> {
  return { ...values };
}

export function liveEvents(): LiveEvent[] {
  return events.map((event) => ({ ...event }));
}

/** Runs on every change of the values or the live events. Returns an unsubscribe function. */
export function onKnobsChange(callback: (values: Record<string, KnobValue>, events: LiveEvent[]) => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

/**
 * Give a reward with its event multiplier applied: adds `base × <field>Multiplier` (rounded, never less than
 * `base`) to `target[field]` and returns what was added. The only way the game should give a multiplied reward.
 */
export function reward<K extends string>(target: { [P in K]: number }, field: K, base: number, multiplierKey = `${field}Multiplier`): number {
  const multiplier = Number(knob<number>(multiplierKey)) || 1;
  const gained = Math.max(base, Math.round(base * multiplier));
  target[field] = ((Number(target[field]) || 0) + gained) as (typeof target)[K];
  return gained;
}

async function call(path: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(`${API_URL}/v1/game-events/hosted/${GAME_ID}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${REPORT_TOKEN}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    console.warn(`[events] ${path} failed:`, (error as Error).message);
    return null;
  }
}

async function declare(): Promise<boolean> {
  const response = await call("/declare", { method: "POST", body: JSON.stringify({ gameSlug: GAME_SLUG || undefined, knobs: KNOBS }) });
  if (!response) return false;
  const body = await response.text();
  if (!response.ok) {
    console.warn(`[events] declare ${response.status}: ${body}`);
    return response.status === 401 || response.status === 403;
  }
  console.log("[events] knobs declared", body);
  return true;
}

async function poll(): Promise<number> {
  const query = GAME_SLUG ? `?gameSlug=${encodeURIComponent(GAME_SLUG)}` : "";
  const response = await call(`/active${query}`, { method: "GET" });
  if (!response?.ok) return DEFAULT_POLL_S;
  const body = (await response.json()) as { version?: string; knobs?: Record<string, KnobValue>; events?: LiveEvent[]; pollSeconds?: number };
  if (body.version && body.version !== version) {
    version = body.version;
    values = { ...defaults, ...(body.knobs ?? {}) };
    events = Array.isArray(body.events) ? body.events : [];
    for (const listener of listeners) {
      try {
        listener(knobValues(), liveEvents());
      } catch (error) {
        console.warn("[events] listener threw:", (error as Error).message);
      }
    }
  }
  return Math.max(15, Number(body.pollSeconds) || DEFAULT_POLL_S);
}

/** Declares the knobs (again until Boxity has them), then follows live events. Call once after listen(). */
export async function installEvents(): Promise<void> {
  if (!REPORT_TOKEN || !GAME_ID || !API_URL) return;
  const tryDeclare = async (): Promise<void> => {
    if (!(await declare())) setTimeout(() => void tryDeclare(), DECLARE_RETRY_MS);
  };
  await tryDeclare();
  const loop = async (): Promise<void> => {
    const next = await poll().catch(() => DEFAULT_POLL_S);
    setTimeout(() => void loop(), next * 1000);
  };
  void loop();
}
