/**
 * Motor 3D de Crea tu Juego (Beta).
 *
 * Escena Three.js (World del starter), cámara, jugador con el Avatar oficial de
 * Boxity, reglas por modo (modos.js), el mapa de bloques (bloques.js) y los dos
 * estados del creador: EDICIÓN (colocar/editar bloques) y PRUEBA (▶ PRUEBA:
 * WASD + salto, colisiones y bloques interactivos). El bucle nunca lanza:
 * un try/catch lo protege (regla Boxity del frame loop).
 */
import * as THREE from "three";
import { Avatar, loadAvatarRig } from "./avatar";
import { MapaDeBloques, GRID } from "./bloques";
import { getModo, sujetarJugadores } from "./modos";

const RADIO_JUGADOR = 0.45;
const LIMITE_BLOQUES = 2000;

export class MotorJuego {
  /**
   * `deps` viene de app.js: renderer, cámara, World (vacío), PlayerController,
   * HUD, knobs del SDK y callbacks (créditos, toasts ya los da hud).
   */
  constructor({ sdk, renderer, camera, world, player, hud, knobs, onCreditos }) {
    this.sdk = sdk;
    this.renderer = renderer;
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.hud = hud;
    this.knobs = knobs;
    this.onCreditos = onCreditos ?? (() => {});

    this.mapa = new MapaDeBloques(world.scene);
    this.estado = "edicion";
    this.modo = getModo("obby");
    this.jugadores = 8;
    this.vida = this.modo.reglas.vida;
    this.checkpoint = new THREE.Vector3(0, 1, 0);
    this.pincel = { color: 0x8fd16f, tamaño: 1, opcion: null };
    this.remotos = null;
    this.pausado = false;
    this.room = null;
    this.coinActive = null;
    this.enviandoLook = null;

    this.grid = new THREE.GridHelper(80, 80, 0x2c4a2e, 0x3b5f3d);
    this.grid.position.y = 0.02;
    this.grid.visible = true;
    world.scene.add(this.grid);

    this.avatar = new Avatar();
    this.player.root.add(this.avatar.root);

    this.raycaster = new THREE.Raycaster();
    this.planeoSuelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.puntero = new THREE.Vector2();
    this.preview = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x8fd16f, transparent: true, opacity: 0.5 }),
    );
    this.preview.visible = false;
    world.scene.add(this.preview);

    this._arrastrando = false;
    this._movio = false;
    this._ultimo = { x: 0, y: 0 };
    this._bindEditor();
  }

  /** Carga el rig oficial de Boxity una vez antes del primer vestido. */
  async cargarAvatar() {
    await loadAvatarRig();
    await this.avatar.build();
  }

  lookActual() {
    const sdk = this.sdk;
    return {
      equipped: sdk.avatar.getEquipped(),
      proportions: sdk.avatar.getProportions(),
      skinUrl: sdk.avatar.getSkinTextureUrl(),
      outfitKey: sdk.avatar.getOutfitKey?.(),
    };
  }

  async vestir() {
    await this.avatar.wear(this.lookActual());
  }

  onErrorAvatar(mensaje, reintentar) {
    this.avatar.onError = () => this.hud.showError(mensaje, reintentar);
  }

  /** Reglas del modo activo: gravedad, velocidad y vida sobre el controlador. */
  setModo(id) {
    this.modo = getModo(id);
    this.jugadores = sujetarJugadores(id, this.jugadores);
    this.player.eventGravity = this.modo.reglas.gravedad;
    this.player.eventSpeed = this.modo.reglas.velocidad;
    this.vida = this.modo.reglas.vida;
    this.checkpoint.set(0, 1, 0);
    return this.modo;
  }

  setJugadores(n) {
    this.jugadores = sujetarJugadores(this.modo.id, n);
    return this.jugadores;
  }

  setPincel(parcial) {
    Object.assign(this.pincel, parcial);
    this.preview.material.color.set(this.pincel.color);
    this.preview.scale.setScalar(this.pincel.tamaño);
  }

  /** ▶ PRUEBA: suelta al jugador en el mapa con las reglas del modo. */
  empezarPrueba() {
    this.estado = "prueba";
    this.grid.visible = false;
    this.preview.visible = false;
    delete this.renderer.domElement.dataset.noLock;
    this.vida = this.modo.reglas.vida;
    this.player.frozen = false;
    this.respawn();
  }

  /** Vuelve al editor: jugador congelado, rejilla y pincel visibles. */
  terminarPrueba() {
    this.estado = "edicion";
    this.grid.visible = true;
    this.renderer.domElement.dataset.noLock = "1";
    this.player.frozen = true;
    this.player.velocity.set(0, 0, 0);
    document.exitPointerLock?.();
  }

  respawn() {
    this.player.root.position.copy(this.checkpoint);
    this.player.velocity.set(0, 0, 0);
    this.player.grounded = false;
  }

  cargarMapa(json, { limpiar = true } = {}) {
    if (limpiar) this.mapa.limpiar();
    return this.mapa.cargarJSON(json);
  }

  aJSON() {
    return this.mapa.aJSON();
  }

  /** Conexión Colyseus del starter (net.ts): el motor solo la consume. */
  conectar(connection) {
    this.room = connection.room;
    this.remotos = connection.remotes;
    this.coinActive = connection.coinActive;
  }

  enviarLook() {
    if (this.room && this.enviandoLook) this.enviandoLook();
  }

  // ---------------------------------------------------------------- editor

  _bindEditor() {
    const canvas = this.renderer.domElement;
    canvas.dataset.noLock = "1";
    canvas.addEventListener("pointerdown", (event) => {
      if (this.estado !== "edicion" || event.button !== 0) return;
      this._arrastrando = true;
      this._movio = false;
      this._ultimo = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointermove", (event) => {
      if (this.estado !== "edicion") {
        this._moverPreview(event);
        return;
      }
      if (!this._arrastrando) return;
      const dx = event.clientX - this._ultimo.x;
      const dy = event.clientY - this._ultimo.y;
      if (!this._movio && Math.hypot(dx, dy) > 4) this._movio = true;
      if (this._movio) this.player.look(dx * 2, dy * 2);
      this._ultimo = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointerup", (event) => {
      if (this.estado !== "edicion" || event.button !== 0) return;
      const clickSinGiro = this._arrastrando && !this._movio;
      this._arrastrando = false;
      if (clickSinGiro) this._clickEditor(event);
    });
    canvas.addEventListener("pointerleave", () => {
      this.preview.visible = false;
      this._arrastrando = false;
    });
    window.addEventListener("keydown", (event) => {
      if (this.estado !== "edicion") return;
      const enInput = event.target?.closest?.("input, textarea, select");
      if (enInput) return;
      if (event.code === "Delete" || event.code === "Backspace") {
        if (this.mapa.seleccionado) this.mapa.eliminar(this.mapa.seleccionado);
      }
    });
  }

  _moverPreview(event) {
    if (this.estado !== "edicion") return;
    const punto = this._apuntar(event);
    if (!punto) {
      this.preview.visible = false;
      return;
    }
    this.preview.position.set(
      Math.round(punto.x / GRID) * GRID,
      Math.round(punto.y / GRID) * GRID,
      Math.round(punto.z / GRID) * GRID,
    );
    this.preview.visible = true;
  }

  /** Raycast del puntero contra bloques y contra el plano del suelo. */
  _apuntar(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.puntero.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.puntero, this.camera);
    const golpe = this.raycaster.intersectObjects(this.mapa.raycastables, false)[0];
    if (golpe && golpe.instanceId != null) {
      const bloque = this.mapa.bloqueDeInstancia(golpe.object, golpe.instanceId);
      if (bloque) {
        const mitad = bloque.tamaño / 2;
        return new THREE.Vector3(bloque.x, bloque.y + mitad + (this.pincel.tamaño / 2), bloque.z);
      }
    }
    const punto = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.planeoSuelo, punto) ? punto : null;
  }

  _clickEditor(event) {
    const punto = this._apuntar(event);
    if (!punto) return;
    if (this.mapa.bloques.size >= LIMITE_BLOQUES) {
      this.hud.toast(`Límite de ${LIMITE_BLOQUES} bloques alcanzado`);
      return;
    }
    this.mapa.agregar({ ...punto, ...this.pincel });
  }

  seleccionarBloque(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.puntero.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.puntero, this.camera);
    const golpe = this.raycaster.intersectObjects(this.mapa.raycastables, false)[0];
    if (golpe && golpe.instanceId != null) {
      const bloque = this.mapa.bloqueDeInstancia(golpe.object, golpe.instanceId);
      this.mapa.setSeleccion(bloque?.id ?? null);
      return bloque ?? null;
    }
    this.mapa.setSeleccion(null);
    return null;
  }

  borrarSeleccion() {
    if (this.mapa.seleccionado) this.mapa.eliminar(this.mapa.seleccionado);
  }

  // ----------------------------------------------------------------- bucle

  iniciar() {
    const clock = new THREE.Clock();
    let frame = 0;
    let envio = 0;
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      try {
        if (!this.pausado) {
          this.player.update(dt);
          this.world.update(dt);
          if (this.estado === "prueba") this._efectos();
        }
        this.avatar.animate(dt, this.player.anim);
        this.knobs.update(dt, this.player.root.position);
        this._remotos(dt, frame++);
        this._enviarEstado(dt, envio++);
        this.renderer.render(this.world.scene, this.camera);
      } catch (error) {
        console.error("[loop]", error);
      }
    });
  }

  /** Bloques interactivos contra el jugador, con las reglas del modo. */
  _efectos() {
    const posicion = this.player.root.position;
    for (const bloque of this.mapa.interactivosEn(posicion, RADIO_JUGADOR)) {
      switch (bloque.tipo) {
        case "rebote":
          if (this.player.grounded) {
            this.player.velocity.y = 9.5 * Math.max(0.5, bloque.fuerza);
            this.player.grounded = false;
          }
          break;
        case "lava":
          this.vida -= Math.max(1, Math.round(bloque.fuerza * 10));
          this.hud.toast(`¡Ay! ${Math.max(0, this.vida)} de vida`);
          if (this.vida <= 0) {
            this.vida = this.modo.reglas.vida;
            this.respawn();
            this.hud.toast("Reapareces en el último checkpoint");
          } else {
            this.respawn();
          }
          break;
        case "checkpoint":
          if (this.modo.reglas.checkpoints) {
            const mitad = bloque.tamaño / 2;
            this.checkpoint.set(bloque.x, bloque.y + mitad + 0.05, bloque.z);
            this.hud.toast("Checkpoint guardado");
          }
          break;
        case "moneda":
          this.mapa.eliminar(bloque.id);
          this.onCreditos(1);
          this.hud.toast("+1 Crédito IA");
          break;
        case "impulso":
          this.player.velocity.x += Math.sin(this.player.yaw) * bloque.fuerza * 8;
          this.player.velocity.z += Math.cos(this.player.yaw) * bloque.fuerza * 8;
          break;
        case "salto":
          if (this.player.grounded) {
            this.player.velocity.y = 9.5 * bloque.fuerza;
            this.player.grounded = false;
          }
          break;
        case "velocidad":
          this.player.speedMultiplier = Math.max(1, bloque.fuerza);
          setTimeout(() => (this.player.speedMultiplier = 1), 4000);
          break;
        case "curar":
          this.vida = Math.min(this.modo.reglas.vida, this.vida + Math.round(bloque.fuerza * 10));
          break;
        case "meta":
          this.hud.toast("¡Meta alcanzada!");
          this.respawn();
          break;
        default:
          break;
      }
    }
    if (posicion.y < -20) {
      this.vida = Math.max(1, this.vida - 10);
      this.respawn();
    }
  }

  _remotos(dt, frame) {
    if (!this.remotos) return;
    for (const remoto of this.remotos.values()) {
      if (!remoto.avatar.root.parent) this.world.scene.add(remoto.avatar.root);
      remoto.avatar.root.position.lerp(remoto.target, 1 - Math.exp(-12 * dt));
      remoto.avatar.root.rotation.y += (remoto.targetYaw - remoto.avatar.root.rotation.y) * (1 - Math.exp(-14 * dt));
      const lejos = remoto.avatar.root.position.distanceTo(this.player.root.position);
      const cada = lejos < 25 ? 1 : lejos < 60 ? 2 : 4;
      if (frame % cada === 0) remoto.avatar.animate(dt * cada, remoto.anim);
    }
  }

  _enviarEstado(dt) {
    if (!this.room) return;
    this._timer = (this._timer ?? 0) + dt;
    if (this._timer <= 0.1) return;
    this._timer = 0;
    const { x, y, z } = this.player.root.position;
    this.room.send("move", { x, y, z, ry: this.player.root.rotation.y, anim: this.player.anim });
  }
}
