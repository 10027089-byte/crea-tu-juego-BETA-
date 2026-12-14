import * as THREE from "three";
import { Avatar, loadAvatarRig, type AvatarDescriptor } from "./avatar";
import { boxity, initBoxity, type BoxityUser } from "./boxity";
import { loadEmoteCatalog } from "./emotes";
import { Hud } from "./hud";
import { EventKnobs, type KnobValues, type LiveEvent } from "./knobs";
import { connectArena, type ArenaConnection } from "./net";
import { bindDesktopControls, dampAngle, PlayerController } from "./player";
import { purchaseSpeedBoost } from "./shop";
import { bindTouchControls } from "./touch";
import { GOAL, World } from "./world";

/** Remote players closer than this animate every frame; farther ones every 2nd, beyond FAR_PLAYER every 4th. */
const NEAR_PLAYER = 25;
const FAR_PLAYER = 60;

async function boot(): Promise<void> {
  const sdk = initBoxity();
  sdk.game.loadingStep("Starting");

  const app = document.getElementById("app")!;
  // Antialiasing costs most on the weak machines that need the frames; a device
  // reporting few cores or a touch screen goes without it.
  const weak = (navigator.hardwareConcurrency ?? 4) <= 4 || matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !weak, powerPreference: "high-performance" });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.append(renderer.domElement);
  // A near plane of 0.3 (not 0.1) keeps depth precision on distant ground, where it would flicker.
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 400);
  const world = new World();
  const player = new PlayerController(world, camera);
  world.scene.add(player.root);

  let connection: ArenaConnection | null = null;
  let paused = false;
  let masterVolume = 0.8;
  const audio = new AudioContext();
  const master = audio.createGain();
  master.connect(audio.destination);
  const music = audio.createGain();
  music.connect(master);
  const applyVolume = () => (master.gain.value = paused ? 0 : masterVolume);
  const applyJumpBoost = (seconds: number) => {
    player.jumpMultiplier = 1.6;
    hud.toast(`Jump boost for ${seconds} seconds!`);
    setTimeout(() => (player.jumpMultiplier = 1), seconds * 1000);
  };

  const hud = new Hud(document.getElementById("hud")!, {
    async buySpeedBoost() {
      const result = await purchaseSpeedBoost(sdk);
      if (!result.success) {
        if (result.error) hud.toast(result.error);
        return;
      }
      hud.toast("Purchase confirmed: speed boost on its way");
      connection?.room.send("purchase");
    },
    async watchAdForJumpBoost() {
      if (!sdk.ads.isAvailable()) return;
      const result = await sdk.ads.showRewarded("jump-boost");
      if (result.status === "completed") {
        if (connection && result.rewardToken) connection.room.send("adReward", { rewardToken: result.rewardToken });
        else if (!connection) applyJumpBoost(60);
      }
      hud.refreshAdButton();
    },
  });
  const knobs = new EventKnobs(world, player, hud);

  sdk.auth.onUserChanged((user: BoxityUser | null) => hud.setUser(user));

  sdk.settings.listen("master_volume", (value) => {
    masterVolume = Number(value) / 100 || 0;
    applyVolume();
  });
  sdk.settings.listen("music_volume", (value) => (music.gain.value = Number(value) / 100 || 0));
  sdk.settings.listen("graphics_quality", (value) => world.setQuality(value, renderer));
  sdk.settings.listen("camera_sensitivity", (value) => (player.sensitivity = Number(value) || 1));
  sdk.settings.triggerAll();

  sdk.ads.declareScreens({ gameplay: {} });
  sdk.ads.onBreakStart(() => {
    paused = true;
    player.frozen = true;
    applyVolume();
  });
  sdk.ads.onBreakEnd(() => {
    paused = false;
    player.frozen = false;
    applyVolume();
  });

  bindDesktopControls(player, renderer.domElement);
  bindTouchControls(player, hud.root, renderer.domElement);
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      document.exitPointerLock?.();
      sdk.portal.showMenu(true);
    }
  });

  const local = new Avatar();
  player.root.add(local.root);
  local.onError = (message) => hud.showError(message, () => void dressLocal());
  const localLook = (): AvatarDescriptor => ({
    equipped: sdk.avatar.getEquipped(),
    proportions: sdk.avatar.getProportions(),
    skinUrl: sdk.avatar.getSkinTextureUrl(),
    outfitKey: sdk.avatar.getOutfitKey?.(),
  });
  const shareLook = () => connection?.room.send("avatar", { json: JSON.stringify({ ...localLook(), skinUrl: undefined }) });
  const dressLocal = async () => {
    await local.wear(localLook());
    shareLook();
  };

  sdk.player.onEvent((event, data) => {
    if (event === "respawn_request") player.respawn();
    if (event === "pointer_lock_changed" && !data) document.exitPointerLock?.();
    if (event === "play_emote" && typeof data === "string") {
      void local.emotes.play(data);
      connection?.room.send("emote", { id: data });
    }
  });

  sdk.chat.onMessage((message) => {
    const target = message.isLocalPlayer
      ? local.root
      : [...(connection?.remotes.values() ?? [])].find((remote) => remote.userId === message.userId)?.avatar.root;
    if (target) sdk.chat.attachBubble(THREE, target, sdk.chat.bubbleText(message));
  });

  sdk.game.loadingStep("Loading your character");
  try {
    await loadAvatarRig();
  } catch (error) {
    hud.showError("The Boxity character could not load. Check your connection.", () => location.reload());
    throw error;
  }
  local.build();
  await dressLocal();
  sdk.avatar.onAvatarChanged(() => void dressLocal());
  sdk.avatar.onProportionsChanged(() => void dressLocal());
  void loadEmoteCatalog();

  // Joining a server is part of loading (Boxity rule): the loading screen stays up,
  // naming each step, until the player is in a room or has fallen back to solo.
  // Never end loading first and show "Finding a server" inside the game.
  sdk.game.loadingStep("Finding a server");
  let offline = false;
  try {
    const joined = await connectArena((text) => sdk.game.loadingStep(text));
    connection = joined;
    shareLook();
    joined.room.onMessage("boost", (message: { kind: string; seconds: number }) => {
      if (message.kind === "jump") return applyJumpBoost(message.seconds);
      if (message.kind !== "speed") return;
      player.speedMultiplier = 1.5;
      hud.toast("Speed boost active!");
      setTimeout(() => (player.speedMultiplier = 1), message.seconds * 1000);
    });
    joined.room.onMessage("goal", (message: { name: string }) => hud.toast(`${message.name} reached the goal!`));
    // Boxity events: the server sends the live knob values on join and whenever an event changes them.
    joined.room.onMessage("knobs", (message: { knobs: KnobValues; events?: LiveEvent[] }) => knobs.apply(message.knobs ?? {}, message.events ?? []));
  } catch (error) {
    offline = true;
    console.warn("[net]", (error as Error).message);
  }

  sdk.game.loadingEnd();
  sdk.game.gameplayStart();
  sdk.ads.screen("gameplay");
  if (offline) hud.toast("Couldn't reach a server, so you're playing solo.");
  window.addEventListener("pagehide", () => sdk.game.gameplayEnd());

  window.addEventListener("resize", () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  let sendTimer = 0;
  let lastGoalAt = 0;
  let frame = 0;
  const goal = new THREE.Vector3(...GOAL);
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!paused) {
      player.update(dt);
      world.update(dt);
    }
    local.animate(dt, player.anim);
    knobs.update(dt, player.root.position);

    for (const [id, coin] of world.coins) {
      coin.visible = connection ? connection.coinActive.get(id) !== false : coin.visible;
      if (coin.visible && coin.position.distanceTo(player.root.position) < 1.6) {
        if (connection) connection.room.send("collect", { id });
        else coin.visible = false;
      }
    }
    if (goal.distanceTo(player.root.position) < 2.5 && Date.now() - lastGoalAt > 5_000) {
      lastGoalAt = Date.now();
      connection?.room.send("goal");
      hud.toast("Goal reached!");
      player.respawn();
    }

    if (connection) {
      const me = (connection.room.state as { players?: Map<string, { coins: number }> }).players?.get(connection.room.sessionId);
      if (me) hud.setCoins(me.coins);
      frame++;
      for (const remote of connection.remotes.values()) {
        if (!remote.avatar.root.parent) world.scene.add(remote.avatar.root);
        remote.avatar.root.position.lerp(remote.target, 1 - Math.exp(-12 * dt));
        remote.avatar.root.rotation.y = dampAngle(remote.avatar.root.rotation.y, remote.targetYaw, 14, dt);
        // Posing a body costs far more than moving it, so distant players are posed less often.
        const away = remote.avatar.root.position.distanceTo(player.root.position);
        const every = away < NEAR_PLAYER ? 1 : away < FAR_PLAYER ? 2 : 4;
        if (frame % every === 0) remote.avatar.animate(dt * every, remote.anim);
      }
      sendTimer += dt;
      if (sendTimer > 0.1) {
        sendTimer = 0;
        const { x, y, z } = player.root.position;
        connection.room.send("move", { x, y, z, ry: player.root.rotation.y, anim: player.anim });
      }
    }
    renderer.render(world.scene, camera);
  });

}

boot().catch((error) => console.error("[boot]", error));
