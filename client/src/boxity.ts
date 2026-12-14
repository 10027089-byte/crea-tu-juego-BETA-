/**
 * The one place this game talks to the Boxity SDK (window.Legion.SDK, loaded
 * by the script tag in index.html). Every other module imports from here.
 */
import { BLOXITY_GAME_SLUG } from "./bloxity-game";

export interface BoxityEnvironment {
  env: "prod" | "stage" | "local";
  apiUrl: string;
  playUrl: string;
  portalUrl: string;
  staticUrl: string;
}

export interface BoxityUser {
  _id: string;
  username: string;
  displayName?: string;
  pfp?: string;
}

export interface BoxityGuest {
  username: string;
  displayName: string;
  pfp: string;
  isGuest: true;
}

export type EquippedAvatar = Record<string, string | null | undefined>;

/** A walking animation a player chose on Boxity: a looping clip on the standard rig at one stride per second. */
export interface WalkAnimation {
  id: string;
  name: string;
  clip: { len: number; loop: boolean; tracks: Record<string, Array<[number, number, number, number]>> };
}

/**
 * A player's uploaded character on player.glb's skeleton (same 22 bone names and
 * rest rotations, its own joint positions and mesh). Resolved from the
 * `characterId` in the equipped ids; null means draw the regular avatar.
 */
export interface CustomCharacter {
  id: string;
  name: string;
  /** Skinned GLB with its texture embedded: load it instead of player.glb. */
  glbUrl: string;
  textureUrl: string;
  rig: {
    joints: Record<string, [number, number, number]>;
    /** Accessory scale per bone. */
    anchors: Record<string, number>;
    /** Top of the mesh (player.glb is 6.4). */
    height: number;
  };
}

/** A bone-attached accessory slot from Legion.SDK.avatar.getAccessorySlots(). */
export interface AvatarAccessorySlot {
  type: string;
  /** The equipped field holding the worn item id. */
  field: string;
  /** player.glb bone the item follows. */
  bone: string;
  /** Bone that wears a mirrored copy (hands and shoes come as a pair). */
  mirrorBone?: string;
  /** Rest-pose position in player.glb model space: local matrix restInverse(bone) × translate(origin). */
  origin: [number, number, number];
  /** False: follow the bone's position and rotation only, not its scale. */
  inheritScale: boolean;
  dir: string;
  label: string;
}

export interface AvatarProportions {
  height?: number;
  headScale?: number;
  shoulderWidth?: number;
  armLength?: number;
  legOffsetX?: number;
  torsoScaleX?: number;
  neckHeight?: number;
}

export interface ChatMessage {
  userId: string;
  username: string;
  text: string;
  isGif: boolean;
  at: number;
  isLocalPlayer: boolean;
}

export interface PartyLaunch {
  launchId: string;
  roomKey: string;
  size: number;
  managed: boolean;
  isStarter: boolean;
}

export interface AdResult {
  status: "completed" | "skipped" | "no-fill" | "blocked" | "error" | "denied" | "disabled";
  reason?: "grace" | "cooldown" | "cap" | "busy";
  /** Single-use proof of a completed rewarded ad: the server checks it before granting. */
  rewardToken?: string;
  /** A Create preview: no real ad ran. */
  test?: boolean;
}

/** In-game screens Boxity shows banners around; Boxity's admins set each layout. */
export type AdScreenType = "menu" | "lobby" | "results" | "panel" | "gameplay";

export type AdPosition =
  | "top-left" | "top-center" | "top-right"
  | "middle-left" | "middle-right"
  | "bottom-left" | "bottom-center" | "bottom-right";

export interface AdScreen {
  readonly type: AdScreenType;
  readonly state: "pending" | "showing" | "closed";
  onStateChange(cb: (state: "pending" | "showing" | "closed", reason?: "hidden" | "replaced" | "disabled") => void): () => void;
  hide(): void;
}

export interface Friend {
  _id: string;
  username: string;
  displayName?: string;
  presence?: { status?: string };
}

/** The subset of the Boxity SDK this game uses (see docs.bloxity.io). */
/** A screen rectangle Boxity draws its own controls over (toolbar, chat feed), in CSS px. */
export interface ReservedArea {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A rig the platform character kit dressed (Legion.SDK.character.dress). */
export interface CharacterHandle {
  readonly outfitKey: string;
  /** Neck1, for anything that should ride the head. */
  readonly head: unknown;
  /** Switches look without flicker; false when the kit cannot draw it (the stock rig is back, draw it yourself). */
  update(outfitKey: string): Promise<boolean>;
  say(text: string): void;
  onChange(cb: (outfitKey: string) => void): () => void;
  dispose(): void;
}

export interface BoxitySDK {
  init(config: { gameSlug: string }): void;
  environment(): BoxityEnvironment;
  onEnvironmentChanged(cb: (env: BoxityEnvironment) => void): () => void;
  auth: {
    getUser(): BoxityUser | null;
    getToken(): string | null;
    getGuest(): BoxityGuest | null;
    onUserChanged(cb: (user: BoxityUser | null) => void): () => void;
  };
  net: {
    resolveEndpoint(gameSlug: string, opts?: { version?: string }): Promise<{ endpoint: string; roomId: string; cold: boolean }>;
  };
  portal: {
    showMenu(lockCursorOnResume?: boolean): void;
    isEmbeddedInLegion(): boolean;
  };
  game: {
    registerFeature(feature: string, version?: number): void;
    loadingStep(step: string): void;
    loadingEnd(): void;
    gameplayStart(): void;
    gameplayEnd(): void;
    updateRoom(roomId?: string, partyId?: string): void;
    playerJoined(username: string): void;
    playerInRoom(username: string): void;
  };
  player: {
    onEvent(cb: (event: string, data?: unknown) => void): () => void;
  };
  settings: {
    listen(key: string, cb: (value: string) => void): () => void;
    triggerAll(): void;
  };
  avatar: {
    getEquipped(): EquippedAvatar;
    getProportions(): AvatarProportions;
    getSkinTextureUrl(): string;
    /** getSkinTextureUrl() for any player, from their replicated ids. */
    getSkinTextureUrlFor(equipped: EquippedAvatar): string;
    /** Every bone-attached slot besides hat and back (hair, mask, neck, chest, waist, hand, shoes, and any added later). */
    getAccessorySlots(): AvatarAccessorySlot[];
    /** CDN URLs of a worn accessory (hatId, backId or a getAccessorySlots() field); null when nothing is worn. */
    getAccessoryUrls(field: string, id: string | null | undefined): { mesh: string; texture: string } | null;
    onAvatarChanged(cb: (equipped: EquippedAvatar) => void): () => void;
    onProportionsChanged(cb: (proportions: AvatarProportions) => void): () => void;
    getCharacterFor(equipped: EquippedAvatar): Promise<CustomCharacter | null>;
    characterAccessoryMatrix(character: CustomCharacter, bone: "Neck1" | "Spine1" | "Spine2"): number[] | null;
    /** Any player's chosen walk from their equipped `walkId`; null for '-1' (the game's walk). Older SDKs lack it. */
    getWalkById?(walkId: string): Promise<WalkAnimation | null>;
    /** The local player's whole look as one string (every item type); replicate it to other players. Older SDKs lack it. */
    getOutfitKey?(): string;
    /** getOutfitKey() for any player's equipped ids plus proportions. */
    getOutfitKeyFor?(avatar: Record<string, unknown>): string;
  };
  /**
   * Platform character kit: Boxity dresses your player.glb rig in a whole look (every item type, current and future).
   * Absent on older SDKs; dress() resolves null when Boxity has not switched it on for this game.
   */
  character?: {
    isEnabled(): boolean;
    canDress(outfitKey: string): boolean;
    dress(options: {
      THREE: unknown;
      GLTFLoader: unknown;
      root: unknown;
      outfitKey: string;
      playerId?: string;
      chatBubbles?: boolean;
      keepOutfitMaterials?: boolean;
      proportions?: "kit" | "game";
    }): Promise<CharacterHandle | null>;
  };
  social: {
    getFriends(): Promise<Friend[]>;
    inviteFriend(userId: string): Promise<boolean>;
    getInviteFriendsLink(options?: { roomId?: string }): string;
  };
  gems: {
    requestPurchase(sku: string, metadata?: Record<string, unknown>): Promise<{ success: boolean; transactionId?: string; error?: string }>;
  };
  ads: {
    isAvailable(): boolean;
    showRewarded(placement?: string): Promise<AdResult>;
    onBreakStart(cb: () => void): () => void;
    onBreakEnd(cb: () => void): () => void;
    declareScreens(screens: Partial<Record<AdScreenType, { show?: boolean; slots?: Array<{ position: AdPosition; sizes: string[] }> }>>): void;
    screen(type: AdScreenType, options?: { skip?: AdPosition[]; sizes?: Partial<Record<AdPosition, string>> }): AdScreen;
    hideScreen(): void;
  };
  chat: {
    onMessage(cb: (message: ChatMessage) => void): () => void;
    bubbleText(message: Pick<ChatMessage, "text" | "isGif">): string;
    attachBubble(three: unknown, target: unknown, text: string, options?: { height?: number }): unknown;
  };
  ui: {
    reservedAreas(): ReservedArea[];
    onReservedAreasChange(cb: (areas: ReservedArea[]) => void): () => void;
  };
  leaderboard: {
    define(boards: ReadonlyArray<LeaderboardDefinition>): void;
    open(board?: string): boolean;
  };
  party: {
    enable(options: { maxPartySize: number }): void;
    getLaunch(): Promise<PartyLaunch | null>;
    joined(roomId: string): void;
    failed(reason?: string): void;
  };
}

declare global {
  interface Window {
    Legion?: { SDK?: BoxitySDK };
  }
}

export interface LeaderboardDefinition {
  id: string;
  label?: string;
  order?: "desc" | "asc";
  mode?: "best" | "sum" | "latest";
  format?: "number" | "compact" | "time";
  reset?: "none" | "daily" | "weekly" | "monthly";
}

/**
 * This game's leaderboards. The server submits the scores (Server/src/leaderboard.ts, which declares the
 * same list); declaring them here is what shows Boxity's trophy button in the in-game toolbar.
 */
export const LEADERBOARDS: ReadonlyArray<LeaderboardDefinition> = [
  { id: "coins", label: "Coins", mode: "sum", format: "number", reset: "weekly" },
];

/** Players per room; must match Server/src/config.ts MAX_PLAYERS. */
export const MAX_PLAYERS = 100;

let sdk: BoxitySDK | null = null;

/** The initialised SDK. Throws only if init() was never called: a programming error. */
export function boxity(): BoxitySDK {
  if (!sdk) throw new Error("Boxity SDK used before initBoxity()");
  return sdk;
}

/**
 * Starts the SDK exactly once. Registers everything Boxity must know at boot
 * (emotes, leaderboards, party size) before any asset loads.
 */
export function initBoxity(): BoxitySDK {
  if (sdk) return sdk;
  const SDK = window.Legion?.SDK;
  if (!SDK) throw new Error("The Boxity SDK script did not load");
  SDK.init({ gameSlug: BLOXITY_GAME_SLUG });
  SDK.game.registerFeature("emotes");
  SDK.game.registerFeature("walks");
  SDK.leaderboard.define(LEADERBOARDS);
  SDK.party.enable({ maxPartySize: MAX_PLAYERS });
  sdk = SDK;
  return SDK;
}

/** Where every Boxity URL comes from: the environment the platform told this page. */
export function platform(): BoxityEnvironment {
  return boxity().environment();
}

/** The name to show for the current player: the account, or the guest name. */
export function displayName(user: BoxityUser | null): string {
  if (user) return user.displayName || user.username;
  return boxity().auth.getGuest()?.displayName ?? "Guest";
}
