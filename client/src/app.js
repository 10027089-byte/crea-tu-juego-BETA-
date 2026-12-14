/**
 * Archivo principal de Crea tu Juego (Beta).
 * Inicializa Legion.SDK (una sola vez, client/src/boxity.ts), monta el motor 3D
 * (game.js) y el menú (menu.js), y coordina los estados del creador manteniendo
 * todo el cableado del SDK del starter: carga por pasos, ajustes, anuncios,
 * emotes, burbujas de chat, eventos (knobs) y servidor Colyseus.
 */
import * as THREE from "three";
import { initBoxity } from "./boxity";
import { loadEmoteCatalog } from "./emotes";
import { EventKnobs } from "./knobs";
import { connectArena } from "./net";
import { bindDesktopControls, PlayerController } from "./player";
import { bindTouchControls } from "./touch";
import { World } from "./world";
import { MotorJuego } from "./game";
import { Menu } from "./menu";
import { Hud } from "./hud";

async function boot() {
  const sdk = initBoxity();
  sdk.game.loadingStep("Starting");

  const app = document.getElementById("app");
  // Antialiasing costs most on the weak machines that need the frames; a device
  // reporting few cores or a touch screen goes without it.
  const weak = (navigator.hardwareConcurrency ?? 4) <= 4 || matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !weak, powerPreference: "high-performance" });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.append(renderer.domElement);
  // A near plane of 0.3 (not 0.1) keeps depth precision on distant ground.
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 400);

  // Mundo del creador: suelo base limpio, sin la arena del starter.
  const world = new World(true);
  const player = new PlayerController(world, camera);
  world.scene.add(player.root);

  const hud = new Hud(document.getElementById("hud"), {
    async buySpeedBoost() {},
    async watchAdForJumpBoost() {
      if (!sdk.ads.isAvailable()) return;
      const result = await sdk.ads.showRewarded("jump-boost");
      if (result.status === "completed") {
        player.jumpMultiplier = 1.6;
        hud.toast("Jump boost for 60 seconds!");
        setTimeout(() => (player.jumpMultiplier = 1), 60_000);
      }
      hud.refreshAdButton();
    },
  });
  const knobs = new EventKnobs(world, player, hud);

  const audio = new AudioContext();
  const master = audio.createGain();
  master.connect(audio.destination);
  const music = audio.createGain();
  music.connect(master);
  let volumenMaestro = 0.8;
  const aplicarVolumen = () => (master.gain.value = engine?.pausado ? 0 : volumenMaestro);

  const engine = new MotorJuego({ sdk, renderer, camera, world, player, hud, knobs });
  const menu = new Menu({
    sdk,
    engine,
    hud,
    onCreditos: (delta) => menu.ganarCreditos(delta),
  });
  engine.onSeleccion = (bloque) => menu.alSeleccionar(bloque);
  engine.onProyeccion = (proyeccion) => menu.moverFlotantes(proyeccion);
  engine.onAviso = (texto) => menu.mostrarAviso(texto);

  sdk.auth.onUserChanged((user) => hud.setUser(user));
  hud.setUser(sdk.auth.getUser());

  sdk.settings.listen("master_volume", (value) => {
    volumenMaestro = Number(value) / 100 || 0;
    aplicarVolumen();
  });
  sdk.settings.listen("music_volume", (value) => (music.gain.value = Number(value) / 100 || 0));
  sdk.settings.listen("graphics_quality", (value) => world.setQuality(value, renderer));
  sdk.settings.listen("camera_sensitivity", (value) => (player.sensitivity = Number(value) || 1));
  sdk.settings.triggerAll();

  sdk.ads.declareScreens({ gameplay: {} });
  sdk.ads.onBreakStart(() => {
    engine.pausado = true;
    player.frozen = true;
    aplicarVolumen();
  });
  sdk.ads.onBreakEnd(() => {
    engine.pausado = false;
    player.frozen = engine.estado === "edicion";
    aplicarVolumen();
  });

  bindDesktopControls(player, renderer.domElement);
  bindTouchControls(player, hud.root, renderer.domElement);
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      document.exitPointerLock?.();
      sdk.portal.showMenu(true);
    }
  });

  sdk.player.onEvent((event, data) => {
    if (event === "respawn_request") engine.respawn();
    if (event === "pointer_lock_changed" && !data) document.exitPointerLock?.();
    if (event === "play_emote" && typeof data === "string") {
      void engine.avatar.emotes.play(data);
      engine.room?.send("emote", { id: data });
    }
  });

  sdk.chat.onMessage((message) => {
    const target = message.isLocalPlayer
      ? engine.avatar.root
      : [...(engine.remotos?.values() ?? [])].find((remote) => remote.userId === message.userId)?.avatar.root;
    if (target) sdk.chat.attachBubble(THREE, target, sdk.chat.bubbleText(message));
  });

  sdk.game.loadingStep("Loading your character");
  try {
    await engine.cargarAvatar();
  } catch (error) {
    hud.showError("El personaje de Boxity no pudo cargar. Revisa tu conexión.", () => location.reload());
    throw error;
  }
  await engine.vestir();
  sdk.avatar.onAvatarChanged(() => void engine.vestir());
  sdk.avatar.onProportionsChanged(() => void engine.vestir());
  void loadEmoteCatalog();

  // Unirse a un servidor es parte de la carga (regla Boxity): la pantalla de
  // carga sigue hasta estar en una sala o caer a modo solitario.
  sdk.game.loadingStep("Finding a server");
  let offline = false;
  try {
    const connection = await connectArena((text) => sdk.game.loadingStep(text));
    engine.conectar(connection);
    engine.room.onMessage("knobs", (message) => knobs.apply(message.knobs ?? {}, message.events ?? []));
    engine.room.onMessage("boost", (message) => {
      if (message.kind !== "jump") return;
      player.jumpMultiplier = 1.6;
      hud.toast(`Jump boost for ${message.seconds} seconds!`);
      setTimeout(() => (player.jumpMultiplier = 1), message.seconds * 1000);
    });
    engine.enviarLook();
    menu.conectarSala(connection.room);
    sdk.game.updateRoom(connection.room.id);
  } catch (error) {
    offline = true;
    console.warn("[net]", error?.message ?? error);
  }

  sdk.game.loadingEnd();
  sdk.game.gameplayStart();
  sdk.ads.screen("gameplay");
  if (offline) hud.toast("Sin servidor: estás editando en solitario.");
  window.addEventListener("pagehide", () => sdk.game.gameplayEnd());

  // La ventana del editor (#app) cambia de tamaño con el estudio y con el
  // modo prueba a pantalla completa; el renderer la sigue siempre.
  const contenedor = document.getElementById("app");
  const ajustarCanvas = () => {
    const caja = contenedor.getBoundingClientRect();
    if (caja.width > 10 && caja.height > 10) {
      renderer.setSize(caja.width, caja.height);
      camera.aspect = caja.width / caja.height;
      camera.updateProjectionMatrix();
    }
  };
  new ResizeObserver(ajustarCanvas).observe(contenedor);
  ajustarCanvas();

  engine.iniciar();
}

boot().catch((error) => console.error("[boot]", error));
