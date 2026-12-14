import * as THREE from "three";
import { Client, getStateCallbacks, type Room } from "colyseus.js";
import { BLOXITY_GAME_SLUG } from "./bloxity-game";
import { boxity, platform, type PartyLaunch } from "./boxity";
import { Avatar, type AvatarDescriptor } from "./avatar";

const ROOM_NAME = "arena";
const GIVE_UP_MS = 60_000;

/** Another player in the room, drawn with their own Boxity character. */
export interface RemotePlayer {
  userId: string;
  name: string;
  avatar: Avatar;
  target: THREE.Vector3;
  targetYaw: number;
  anim: string;
  emoteSeq: number;
  look: string;
}

export interface ArenaConnection {
  room: Room;
  remotes: Map<string, RemotePlayer>;
  coinActive: Map<string, boolean>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A room picked from Boxity's Open Rooms list or a friend invite (?roomId=).
 * Hosted rooms must be joined through the relay of the pod that holds them,
 * which the matchmaker's room directory names.
 */
async function joinListedRoom(colyseusRoomId: string, options: Record<string, unknown>): Promise<Room | null> {
  try {
    const response = await fetch(`${platform().playUrl}/v1/dir/${BLOXITY_GAME_SLUG}/list`);
    if (!response.ok) return null;
    const body = (await response.json()) as { rooms?: Array<{ colyseusRoomId: string; joinUrl: string }> };
    const listed = body.rooms?.find((room) => room.colyseusRoomId === colyseusRoomId);
    if (!listed) return null;
    return await new Client(listed.joinUrl).joinById(colyseusRoomId, options);
  } catch {
    return null;
  }
}

/**
 * Joins the arena through the Boxity matchmaker (never a fixed server host),
 * keeping a Boxity party together, and tells the portal which room the
 * player is in so friends, voice and Open Rooms work.
 */
export async function connectArena(onStatus: (text: string) => void): Promise<ArenaConnection> {
  const sdk = boxity();
  const party: PartyLaunch | null = await sdk.party.getLaunch();
  const partyKey = party && !party.managed ? party.roomKey : "";
  const options = { token: sdk.auth.getToken() ?? "", partyKey };
  const deepLink = new URLSearchParams(location.search).get("roomId");

  const started = Date.now();
  let attempt = 0;
  let room: Room | null = null;
  while (!room) {
    attempt++;
    try {
      if (deepLink && !party && attempt === 1) room = await joinListedRoom(deepLink, options);
      if (!room) {
        onStatus(attempt === 1 ? "Finding a server…" : "Waking a server up…");
        const { endpoint } = await sdk.net.resolveEndpoint(BLOXITY_GAME_SLUG);
        room = await new Client(endpoint).joinOrCreate(ROOM_NAME, options);
      }
    } catch (error) {
      if (Date.now() - started > GIVE_UP_MS) {
        if (party && !party.managed) sdk.party.failed("room-full");
        throw new Error(`Could not join a server: ${(error as Error).message}`);
      }
      await sleep(Math.min(8_000, 1_000 * attempt));
    }
  }

  if (!(room.state as { players?: unknown }).players) await new Promise<void>((resolve) => room!.onStateChange.once(() => resolve()));

  sdk.game.updateRoom(room.roomId);
  if (party) sdk.party.joined(room.roomId);
  room.onLeave((code) => {
    if (code !== 1000) sdk.game.updateRoom("");
  });

  const remotes = new Map<string, RemotePlayer>();
  const coinActive = new Map<string, boolean>();
  const $ = getStateCallbacks(room);
  const state = room.state as {
    players: Map<string, Record<string, unknown>>;
    coins: Map<string, { active: boolean }>;
  };

  $(state).coins.onAdd((coin: { active: boolean }, key: string) => {
    coinActive.set(key, coin.active);
    $(coin).listen("active", (active: boolean) => coinActive.set(key, active));
  });

  $(state).players.onAdd((player: Record<string, unknown>, sessionId: string) => {
    if (sessionId === room!.sessionId) return;
    const remote: RemotePlayer = {
      userId: String(player.userId),
      name: String(player.name),
      avatar: new Avatar(),
      target: new THREE.Vector3(Number(player.x), Number(player.y), Number(player.z)),
      targetYaw: Number(player.ry),
      anim: String(player.anim),
      emoteSeq: Number(player.emoteSeq),
      look: "",
    };
    remote.avatar.build();
    remote.avatar.root.position.copy(remote.target);
    remotes.set(sessionId, remote);
    sdk.game.playerJoined(remote.name);
    $(player).onChange(() => {
      remote.target.set(Number(player.x), Number(player.y), Number(player.z));
      remote.targetYaw = Number(player.ry);
      remote.anim = String(player.anim);
      if (Number(player.emoteSeq) !== remote.emoteSeq) {
        remote.emoteSeq = Number(player.emoteSeq);
        if (player.emote) void remote.avatar.emotes.play(String(player.emote));
      }
      if (player.avatar !== remote.look) {
        remote.look = String(player.avatar);
        try {
          void remote.avatar.wear(JSON.parse(remote.look) as AvatarDescriptor);
        } catch {
          /* a malformed look keeps the character hidden */
        }
      }
    });
  });
  $(state).players.onRemove((_player: unknown, sessionId: string) => {
    const remote = remotes.get(sessionId);
    remote?.avatar.root.removeFromParent();
    remotes.delete(sessionId);
  });

  return { room, remotes, coinActive };
}
