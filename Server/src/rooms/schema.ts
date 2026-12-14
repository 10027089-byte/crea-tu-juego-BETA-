import { MapSchema, Schema, type } from "@colyseus/schema";

export class PlayerState extends Schema {
  @type("string") userId = "";
  @type("string") name = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") z = 0;
  @type("number") ry = 0;
  /** idle | walk | air */
  @type("string") anim = "idle";
  /** Catalogue id of the emote being played, empty for none. */
  @type("string") emote = "";
  /** Bumps on every emote so replaying the same emote is still an update. */
  @type("number") emoteSeq = 0;
  /** The player's Boxity avatar (equipped items + proportions) as JSON. */
  @type("string") avatar = "{}";
  @type("number") coins = 0;
}

export class CoinState extends Schema {
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") z = 0;
  @type("boolean") active = true;
}

export class ArenaState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: CoinState }) coins = new MapSchema<CoinState>();
}
