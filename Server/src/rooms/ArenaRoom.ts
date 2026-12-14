import { Room, type Client } from "@colyseus/core";
import { verifyAdReward } from "../adRewards.js";
import { verifyPlayer, type VerifiedPlayer } from "../auth.js";
import { awardBadge, forgetBadges, loadBadges } from "../badges.js";
import { config } from "../config.js";
import { knob, knobValues, liveEvents, onKnobsChange, reward } from "../events.js";
import { queueScore } from "../leaderboard.js";
import { JUMP_BOOST, SPEED_BOOST } from "../products.js";
import { adRewardSku, collectPurchases } from "../store.js";
import { loadSave, storeSave, takeGrants, type PlayerSave } from "../wallet.js";
import { ArenaState, CoinState, PlayerState } from "./schema.js";

/** Where coins sit; the client builds the same arena in client/src/world.ts. */
export const COIN_SPOTS: ReadonlyArray<[number, number, number]> = [
  [4, 1, 0], [8, 2.5, -3], [12, 4, 0], [16, 5.5, 3], [20, 7, 0],
  [-4, 1, 4], [-8, 1, -4], [0, 1, 8], [0, 1, -8], [24, 8.5, 0],
];
export const GOAL: [number, number, number] = [28, 9, 0];
const PICKUP_RADIUS = 2.5;
const GOAL_RADIUS = 3;
const COIN_RESPAWN_MS = 10_000;
const MAX_STEP = 6;
const COLLECT_MS = 15_000;

interface JoinOptions {
  token?: string;
  partyKey?: string;
  private?: boolean;
}

interface Seat {
  player: VerifiedPlayer;
  save: PlayerSave;
  lastGoalAt: number;
}

interface MiniJuegoMapa {
  bloques?: unknown[];
  [key: string]: unknown;
}

interface MiniJuego {
  id: string;
  nombre: string;
  modo: string;
  max: number;
  autor: string;
  mapa: MiniJuegoMapa;
}

/** One shared arena: players run, collect coins and reach the goal. The server owns coins and goals. */
export class ArenaRoom extends Room<ArenaState> {
  maxClients = config.MAX_PLAYERS;
  private seats = new Map<string, Seat>();
  private partyKey = "";
  private stopKnobs: (() => void) | null = null;
  private minijuegos: Array<MiniJuego> = [];

  onCreate(options: JoinOptions): void {
    this.setState(new ArenaState());
    this.partyKey = typeof options.partyKey === "string" ? options.partyKey : "";
    if (options.private || this.partyKey) void this.setPrivate(true);
    COIN_SPOTS.forEach(([x, y, z], index) => {
      const coin = new CoinState();
      coin.x = x;
      coin.y = y;
      coin.z = z;
      this.state.coins.set(String(index), coin);
    });

    // Boxity events: every player gets the live knob values (look, rules, multipliers) whenever they change.
    this.stopKnobs = onKnobsChange((knobs, events) => this.broadcast("knobs", { knobs, events }));

    this.onMessage("move", (client, message: Partial<PlayerState>) => {
      const state = this.state.players.get(client.sessionId);
      if (!state) return;
      const x = Number(message.x), y = Number(message.y), z = Number(message.z);
      if (![x, y, z].every(Number.isFinite)) return;
      if (Math.hypot(x - state.x, y - state.y, z - state.z) > MAX_STEP * Math.max(1, Number(knob("moveSpeed")) || 1)) return;
      state.x = x;
      state.y = y;
      state.z = z;
      state.ry = Number.isFinite(Number(message.ry)) ? Number(message.ry) : state.ry;
      state.anim = message.anim === "walk" || message.anim === "air" ? message.anim : "idle";
      if (state.anim !== "idle") state.emote = "";
    });

    this.onMessage("collect", (client, message: { id?: string }) => {
      const state = this.state.players.get(client.sessionId);
      const seat = this.seats.get(client.sessionId);
      const coin = this.state.coins.get(String(message.id ?? ""));
      if (!state || !seat || !coin?.active) return;
      if (Math.hypot(coin.x - state.x, coin.y - state.y, coin.z - state.z) > PICKUP_RADIUS) return;
      coin.active = false;
      const gained = reward(seat.save, "coins", 1);
      this.checkBadges(seat);
      state.coins = seat.save.coins;
      queueScore(seat.player.userId, "coins", gained);
      this.clock.setTimeout(() => (coin.active = true), COIN_RESPAWN_MS / Math.max(1, Number(knob("bonusCoinRate")) || 1));
    });

    this.onMessage("goal", (client) => {
      const state = this.state.players.get(client.sessionId);
      const seat = this.seats.get(client.sessionId);
      if (!state || !seat) return;
      if (Math.hypot(GOAL[0] - state.x, GOAL[1] - state.y, GOAL[2] - state.z) > GOAL_RADIUS) return;
      if (Date.now() - seat.lastGoalAt < 5_000) return;
      seat.lastGoalAt = Date.now();
      seat.save.goals += 1;
      this.checkBadges(seat);
      this.broadcast("goal", { name: state.name });
    });

    this.onMessage("emote", (client, message: { id?: string }) => {
      const state = this.state.players.get(client.sessionId);
      if (!state || typeof message.id !== "string" || !/^[a-f0-9]{24}$/i.test(message.id)) return;
      state.emote = message.id;
      state.emoteSeq += 1;
    });

    this.onMessage("avatar", (client, message: { json?: string }) => {
      const state = this.state.players.get(client.sessionId);
      if (!state || typeof message.json !== "string" || message.json.length > 4096) return;
      try {
        JSON.parse(message.json);
        state.avatar = message.json;
      } catch {
        /* ignore malformed avatars */
      }
    });

    // Publicar minijuego: plain JSON viajando por broadcast del lobby de la sala.
    this.onMessage("publicar", (client, message: { nombre?: unknown; modo?: unknown; max?: unknown; mapa?: MiniJuegoMapa }) => {
      const seat = this.seats.get(client.sessionId);
      if (!seat || typeof message !== "object" || message === null) return;
      const nombre = typeof message.nombre === "string" ? message.nombre.trim().slice(0, 40) : "";
      const modo = typeof message.modo === "string" ? message.modo.slice(0, 24) : "";
      const max = Math.floor(Number(message.max));
      const mapa = message.mapa;
      if (!nombre || !modo || !Number.isFinite(max) || max < 1 || max > 12) return;
      if (!mapa || !Array.isArray(mapa.bloques) || mapa.bloques.length === 0 || mapa.bloques.length > 2000) return;
      if (JSON.stringify(mapa).length > 300_000) return;
      this.minijuegos.push({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        nombre,
        modo,
        max,
        autor: seat.player.displayName ?? seat.player.username,
        mapa,
      });
      if (this.minijuegos.length > 12) this.minijuegos = this.minijuegos.slice(-12);
      this.broadcast("minijuegos", this.minijuegos);
    });

    this.onMessage("minijuegos:listar", (client) => client.send("minijuegos", this.minijuegos));

    this.onMessage("purchase", (client) => void this.collect([client]));
    this.onMessage("adReward", async (client, message: { rewardToken?: string }) => {
      if (await verifyAdReward(message?.rewardToken)) client.send("boost", { kind: "jump", seconds: 60 });
    });
    this.clock.setInterval(() => {
      for (const client of this.clients) void this.applyGrants(client);
    }, 3_000);
    this.clock.setInterval(() => void this.collect([...this.clients]), COLLECT_MS);
  }

  async onAuth(_client: Client, options: JoinOptions): Promise<VerifiedPlayer> {
    if (this.partyKey && options.partyKey !== this.partyKey) throw new Error("This room is reserved for a party");
    const player = await verifyPlayer(options.token);
    if (!player) throw new Error("Sign-in could not be verified");
    return player;
  }

  async onJoin(client: Client, _options: JoinOptions, player: VerifiedPlayer): Promise<void> {
    const save = await loadSave(player.userId);
    this.seats.set(client.sessionId, { player, save, lastGoalAt: 0 });
    const state = new PlayerState();
    state.userId = player.userId;
    state.name = player.displayName;
    state.x = 0;
    state.y = 1;
    state.z = 0;
    state.coins = save.coins;
    this.state.players.set(client.sessionId, state);
    client.send("knobs", { knobs: knobValues(), events: liveEvents() });
    void this.collect([client]);
    void loadBadges(player.userId).then(() => {
      const seat = this.seats.get(client.sessionId);
      if (seat) this.checkBadges(seat);
    });
  }

  async onLeave(client: Client): Promise<void> {
    const seat = this.seats.get(client.sessionId);
    this.seats.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    if (seat) forgetBadges(seat.player.userId);
    if (seat) await storeSave(seat.save).catch((error: Error) => console.warn("[room] save failed:", error.message));
  }

  async onDispose(): Promise<void> {
    this.stopKnobs?.();
    await Promise.all([...this.seats.values()].map((seat) => storeSave(seat.save).catch(() => undefined)));
  }

  /** Gives every badge this player's save has reached. Boxity gives each one once. */
  private checkBadges({ player, save }: Seat): void {
    awardBadge(player.userId, "welcome");
    if (save.goals >= 1) awardBadge(player.userId, "first_goal");
    if (save.coins >= 100) awardBadge(player.userId, "coin_collector");
  }

  /** Server-owned values for the stat reporter. */
  statRows(): Array<{ userId: string; values: Record<string, number> }> {
    return [...this.seats.values()]
      .filter((seat) => !seat.player.isGuest)
      .map((seat) => ({
        userId: seat.player.userId,
        values: { coins_collected: seat.save.coins, goals_reached: seat.save.goals },
      }));
  }

  /** Fetches what these players bought, on the game page or in the game, and applies it. */
  private async collect(clients: Client[]): Promise<void> {
    const ids = clients.flatMap((client) => {
      const player = this.seats.get(client.sessionId)?.player;
      return player && !player.isGuest ? [player.userId] : [];
    });
    await collectPurchases(ids);
    await Promise.all(clients.map((client) => this.applyGrants(client)));
  }

  private async applyGrants(client: Client): Promise<void> {
    const seat = this.seats.get(client.sessionId);
    if (!seat || seat.player.isGuest) return;
    const grants = await takeGrants(seat.player.userId).catch(() => []);
    for (const grant of grants) {
      if (grant.sku === SPEED_BOOST) client.send("boost", { kind: "speed", seconds: 300 });
      if (grant.sku === adRewardSku(JUMP_BOOST)) client.send("boost", { kind: "jump", seconds: 60 });
    }
  }
}
