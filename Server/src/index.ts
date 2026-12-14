import http from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import cors from "cors";
import express from "express";
import { installBadges } from "./badges.js";
import { installEvents } from "./events.js";
import { config } from "./config.js";
import { installRoomReporter } from "./legion-room-reporter.js";
import { ArenaRoom } from "./rooms/ArenaRoom.js";
import { installLeaderboardReporter } from "./leaderboard.js";
import { installStatReporter } from "./stats.js";
import { installStore } from "./store.js";
import { connectWallet } from "./wallet.js";

/** Every arena room on this pod, for the stat reporter. */
const liveRooms = new Set<ArenaRoom>();

class TrackedArenaRoom extends ArenaRoom {
  onCreate(options: Parameters<ArenaRoom["onCreate"]>[0]): void {
    super.onCreate(options);
    liveRooms.add(this);
  }

  async onDispose(): Promise<void> {
    liveRooms.delete(this);
    await super.onDispose();
  }
}

async function bootstrap(): Promise<void> {
  await connectWallet();

  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "64kb" }));
  app.get("/health", (_request, response) => {
    response.json({ ok: true, game: config.GAME_ID || "local", channel: config.CHANNEL, env: config.BLOXITY_ENV });
  });

  const httpServer = http.createServer(app);
  const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
  // filterBy keeps every Boxity party in its own room; players without a party share an empty key.
  gameServer.define("arena", TrackedArenaRoom).filterBy(["partyKey"]);

  await gameServer.listen(config.PORT);
  installRoomReporter();
  void installStore();
  void installBadges();
  void installEvents();

  const stats = installStatReporter(() => [...liveRooms].flatMap((room) => room.statRows()));
  const leaderboard = installLeaderboardReporter();

  const shutdown = async (): Promise<void> => {
    await Promise.all([stats.flush(), leaderboard.flush()]);
    await gameServer.gracefullyShutdown(true);
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());

  console.log(`[server] listening on :${config.PORT} (env=${config.BLOXITY_ENV}, api=${config.BLOXITY_API_URL})`);
}

process.on("unhandledRejection", (reason) => console.error("[server] unhandled rejection:", reason));

bootstrap().catch((error) => {
  console.error("[server] fatal startup error:", error);
  process.exit(1);
});
