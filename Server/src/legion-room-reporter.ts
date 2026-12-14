// Boxity cross-pod room directory: pushes this pod's live rooms to the matchmaker
// every ~2s so "Open Rooms", friend joins and join-by-id work across pods.
// No-op unless deployed by Boxity hosting (BLOXITY_REPORT_TOKEN, MATCHMAKER_REPORT_URL,
// BLOXITY_GAME_ID), so it is safe locally. Call installRoomReporter() after listen().

import { matchMaker } from "@colyseus/core";

/**
 * Players in a room. Colyseus never takes a player off `listing.clients` when they quit while the room's onAuth
 * runs, so a busy room's listing climbs past its limit (48/15); the room's own client list does not.
 */
function roomPlayers(roomId: string, listed: number): number {
  const room = matchMaker.getLocalRoomById(roomId);
  return room ? Math.min(listed, room.clients.length) : listed;
}

export function installRoomReporter(): void {
  const base = process.env.MATCHMAKER_REPORT_URL;
  const token = process.env.BLOXITY_REPORT_TOKEN;
  const gameId = process.env.BLOXITY_GAME_ID;
  const podName = process.env.POD_NAME || process.env.HOSTNAME || "";
  if (!base || !token || !gameId) return;

  const url = `${base.replace(/\/$/, "")}/${gameId}/rooms`;

  const tick = async (): Promise<void> => {
    try {
      const listings = await matchMaker.query({});
      const rooms = listings.map((listing) => {
        const metadata = (listing.metadata || {}) as Record<string, unknown>;
        return {
          colyseusRoomId: listing.roomId,
          name: listing.name || undefined,
          clients: roomPlayers(listing.roomId, listing.clients ?? 0),
          maxClients: listing.maxClients ?? 0,
          locked: !!listing.locked,
          private: !!listing.private,
          started: !!metadata.started,
          metadata: listing.metadata || undefined,
        };
      });
      const players = rooms.reduce((total, room) => total + (room.clients || 0), 0);
      await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ podName, players, rooms }),
        signal: AbortSignal.timeout(4_000),
      });
    } catch {
      /* best-effort; the directory tolerates gaps */
    }
  };

  setInterval(() => void tick(), 2000).unref();
  void tick();
}
