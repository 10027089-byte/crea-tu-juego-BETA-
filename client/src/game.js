/**
 * Motor 3D de Crea tu Juego (Beta).
 *
 * EDICIÓN: cámara voladora (WASD + Q/E + mouse), inserción de piezas frente a
 * la cámara, selección con clic y gizmo TransformControls (mover, estirar,
 * rotar) con eliminación. PRUEBA (▶ PRUEBA): el avatar oficial de Boxity aparece
 * en el pad de SpawnLocation con WASD + salto y colisiones contra las piezas.
 * El bucle nunca lanza: un try/catch lo protege (regla Boxity del frame loop).
 */
import * as THREE from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { Avatar, loadAvatarRig } from "./avatar";
import { MapaDeBloques } from "./bloques";
import { getModo, sujetarJugadores } from "./modos";
import { buscarOpciones, opcionPorId } from "./opciones";

const RADIO_JUGADOR = 0.45;
const LIMITE_PIEZAS = 2000;
const VELOCIDAD_VUELO = 12;
const VELOCIDAD_VUELO_RAPIDA = 24;
const PASO = 0.5;
const ROTACION_RAPIDA = Math.PI / 4;

/** Modos del ciclo con la tecla E (índice 0 = Mover). */
const MODOS_E = ["Mover", "Más largo (Z)", "Más ancho (X)", "Más alto (Y)"];
const GIZMO_POR_MODO = ["translate", "translate", "scale", "scale", "scale"];

const snap05 = (valor) => Math.round(valor / PASO) * PASO;

/** Catálogo del dock de piezas rápidas, por categoría. */
export const PIEZAS = [
  { id: "cubo", cat: "bloques", icono: "⬛", etiqueta: "Cubo" },
  { id: "plataforma", cat: "bloques", icono: "▬", etiqueta: "Plataforma larga" },
  { id: "pared", cat: "bloques", icono: "▮", etiqueta: "Pared" },
  { id: "cilindro", cat: "bloques", icono: "⬤", etiqueta: "Cilindro" },
  { id: "esfera", cat: "bloques", icono: "●", etiqueta: "Esfera" },
  { id: "escalera", cat: "escaleras", icono: "🪜", etiqueta: "Escalera recta" },
  { id: "rampa", cat: "escaleras", icono: "◺", etiqueta: "Rampa inclinada" },
  { id: "espiral", cat: "escaleras", icono: "🌀", etiqueta: "Escalera en espiral" },
  { id: "trampolin", cat: "objetos", icono: "⤒", etiqueta: "Trampolín" },
  { id: "moneda", cat: "objetos", icono: "🪙", etiqueta: "Moneda/Gema" },
  { id: "puerta", cat: "objetos", icono: "🚪", etiqueta: "Puerta" },
  { id: "cofre", cat: "objetos", icono: "🧰", etiqueta: "Cofre" },
  { id: "arbol", cat: "objetos", icono: "🌲", etiqueta: "Árbol/Roca" },
  { id: "spawn", cat: "spawn", icono: "🚩", etiqueta: "Punto de Spawn" },
  { id: "meta", cat: "spawn", icono: "🏁", etiqueta: "Meta" },
];

function idOpcion(tipo, fuerza) {
  const encontrada = buscarOpciones({ texto: tipo, limite: 1200 }).find(
    (opcion) => opcion.tipo === tipo && Math.abs((opcion.params?.fuerza ?? 1) - fuerza) < 0.13,
  );
  return encontrada?.id ?? null;
}

export class MotorJuego {
  constructor({ sdk, renderer, camera, world, player, hud, knobs, onCreditos }) {
    this.sdk = sdk;
    this.renderer = renderer;
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.hud = hud;
    this.knobs = knobs;
    this.onCreditos = onCreditos ?? (() => {});
    this.onSeleccion = null;
    this.onProyeccion = null;

    this.mapa = new MapaDeBloques(world.scene);
    // Las piezas del creador también son suelo: el controlador del jugador
    // consulta world.groundBelow, así que le sumamos la superficie del mapa.
    const sueloBase = world.groundBelow.bind(world);
    world.groundBelow = (x, z, y) => Math.max(sueloBase(x, z, y), this.mapa.superficieBajo(x, z, y));

    this.estado = "edicion";
    this.modo = getModo("obby");
    this.jugadores = 8;
    this.vida = this.modo.reglas.vida;
    this.checkpoint = new THREE.Vector3(0, 1, 0);
    this.remotos = null;
    this.pausado = false;
    this.room = null;
    this._timer = 0;

    this.grid = new THREE.GridHelper(80, 80, 0x2c4a2e, 0x3b5f3d);
    this.grid.position.y = 0.02;
    world.scene.add(this.grid);

    this.avatar = new Avatar();
    this.player.root.add(this.avatar.root);

    // Cámara voladora del editor.
    this.vuelo = { yaw: Math.PI, pitch: 0.3, teclas: new Set() };
    this.camera.position.set(6, 6, 12);
    this._bindTeclasVuelo();

    // Gizmo TransformControls sobre una pieza fantasma; cada cambio se escribe
    // en el bloque y su matriz instanciada.
    this.proxy = new THREE.Object3D();
    world.scene.add(this.proxy);
    this.gizmo = new TransformControls(this.camera, renderer.domElement);
    this.gizmo.setTranslationSnap(0.5);
    this.gizmo.setScaleSnap(0.1);
    this.gizmo.setRotationSnap(Math.PI / 12);
    this.gizmo.enabled = false;
    this.gizmo.attach(this.proxy);
    world.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener("dragging-changed", (event) => {
      this._arrastrandoGizmo = event.value;
      if (event.value) this._empujarUndoDiferido();
      if (!event.value) this.mapa.reconstruir();
    });
    this.gizmo.addEventListener("objectChange", () => this._sincronizarGizmo());

    this.raycaster = new THREE.Raycaster();
    this.puntero = new THREE.Vector2();
    this._arrastrando = false;
    this._movio = false;
    this._sobreGizmo = false;
    this._ultimo = { x: 0, y: 0 };

    // Edición rápida con la tecla E: ciclo de modos + flechas/touchpad.
    this.ajuste = { modo: -1 };
    this.onAviso = null;

    // Deshacer/Rehacer (Ctrl+Z / Ctrl+Y): pila de instantáneas del mapa.
    this.undoPila = [];
    this.redoPila = [];
    this._ultimoUndo = 0;

    this._bindEditor();
  }

  // ------------------------------------------------------------ avatar/SDK

  async cargarAvatar() {
    await loadAvatarRig();
    await this.avatar.build();
  }

  lookActual() {
    return {
      equipped: this.sdk.avatar.getEquipped(),
      proportions: this.sdk.avatar.getProportions(),
      skinUrl: this.sdk.avatar.getSkinTextureUrl(),
      outfitKey: this.sdk.avatar.getOutfitKey?.(),
    };
  }

  async vestir() {
    await this.avatar.wear(this.lookActual());
  }

  conectar(connection) {
    this.room = connection.room;
    this.remotos = connection.remotes;
  }

  enviarLook() {
    if (this.room) this.room.send("avatar", {
      json: JSON.stringify({ ...this.lookActual(), skinUrl: undefined }),
    });
  }

  // ----------------------------------------------------------------- modos

  setModo(id) {
    this.modo = getModo(id);
    this.jugadores = sujetarJugadores(id, this.jugadores);
    this.player.eventGravity = this.modo.reglas.gravedad;
    this.player.eventSpeed = this.modo.reglas.velocidad;
    this.vida = this.modo.reglas.vida;
    this.checkpoint.copy(this.puntoSpawn());
    return this.modo;
  }

  setJugadores(n) {
    this.jugadores = sujetarJugadores(this.modo.id, n);
    return this.jugadores;
  }

  puntoSpawn() {
    if (this.mapa.spawn) return new THREE.Vector3(this.mapa.spawn.x, this.mapa.spawn.y + 0.2, this.mapa.spawn.z);
    return new THREE.Vector3(0, 1, 0);
  }

  // ------------------------------------------------------- estados editor

  empezarPrueba() {
    this.estado = "prueba";
    this.grid.visible = false;
    this.gizmo.getHelper().visible = false;
    this.mapa.setSeleccion(null);
    this.onSeleccion?.(null);
    delete this.renderer.domElement.dataset.noLock;
    this.vida = this.modo.reglas.vida;
    this.checkpoint.copy(this.puntoSpawn());
    this.player.frozen = false;
    this.respawn();
  }

  terminarPrueba() {
    this.estado = "edicion";
    this.grid.visible = true;
    this.gizmo.getHelper().visible = Boolean(this.mapa.seleccionado);
    this.renderer.domElement.dataset.noLock = "1";
    this.player.frozen = true;
    this.player.velocity.set(0, 0, 0);
    document.exitPointerLock?.();
    // La cámara vuela desde donde quedó la del jugador.
    const direccion = new THREE.Vector3();
    this.camera.getWorldDirection(direccion);
    this.vuelo.yaw = Math.atan2(-direccion.x, -direccion.z);
    this.vuelo.pitch = Math.asin(THREE.MathUtils.clamp(direccion.y, -1, 1));
  }

  respawn() {
    this.player.root.position.copy(this.checkpoint);
    this.player.velocity.set(0, 0, 0);
    this.player.grounded = false;
  }

  cargarMapa(json, { limpiar = true, undo = true } = {}) {
    if (undo) this._empujarUndo();
    if (limpiar) {
      this.mapa.setSeleccion(null);
      this.seleccionar(null);
      this.mapa.limpiar();
    }
    return this.mapa.cargarJSON(json);
  }

  // ------------------------------------------------------ deshacer/rehacer

  _instantanea() {
    return JSON.stringify(this.aJSON());
  }

  _empujarUndo() {
    this.undoPila.push(this._instantanea());
    if (this.undoPila.length > 50) this.undoPila.shift();
    this.redoPila.length = 0;
  }

  /** Agrupa ráfagas (flechas/touchpad) en un solo paso de deshacer. */
  _empujarUndoDiferido() {
    const ahora = performance.now();
    if (ahora - this._ultimoUndo > 1200) this._empujarUndo();
    this._ultimoUndo = ahora;
  }

  _restaurar(instantanea) {
    this.seleccionar(null);
    this.mapa.limpiar();
    this.mapa.cargarJSON(JSON.parse(instantanea));
  }

  deshacer() {
    if (!this.undoPila.length) return false;
    this.redoPila.push(this._instantanea());
    if (this.redoPila.length > 50) this.redoPila.shift();
    this._restaurar(this.undoPila.pop());
    this.hud.toast("Deshecho ↩");
    return true;
  }

  rehacer() {
    if (!this.redoPila.length) return false;
    this.undoPila.push(this._instantanea());
    this._restaurar(this.redoPila.pop());
    this.hud.toast("Rehecho ↪");
    return true;
  }

  /**
   * Construye en Three.js las piezas que devuelve la IA Ayudadora:
   * { tipo, x, y, z, ancho, alto, largo, rotY, color, opcion }.
   * tipo admite cubo (o cualquier caja: plataforma, pared…), cilindro, esfera y spawn.
   */
  cargarPiezasIA(piezas) {
    if (!Array.isArray(piezas)) return 0;
    this._empujarUndo();
    this.mapa.limpiar();
    let cargados = 0;
    const escala = (valor) => Math.min(20, Math.max(0.2, Number(valor) || 1));
    for (const dato of piezas.slice(0, LIMITE_PIEZAS)) {
      if (typeof dato?.x !== "number" || typeof dato?.y !== "number" || typeof dato?.z !== "number") continue;
      const tipo = String(dato.tipo ?? "cubo").toLowerCase();
      if (tipo === "spawn") {
        this.mapa.agregarSpawn({ x: dato.x, y: dato.y, z: dato.z, ry: Number(dato.rotY) || 0 });
      } else {
        this.mapa.agregar({
          forma: tipo === "cilindro" || tipo === "esfera" ? tipo : "cubo",
          x: dato.x, y: dato.y, z: dato.z,
          sx: escala(dato.ancho), sy: escala(dato.alto), sz: escala(dato.largo),
          rotY: Number(dato.rotY) || 0,
          color: Number(dato.color) || 0x8fd16f,
          opcion: typeof dato.opcion === "string" ? dato.opcion : null,
        });
      }
      cargados++;
    }
    return cargados;
  }

  aJSON() {
    return this.mapa.aJSON();
  }

  // ------------------------------------------------------- piezas rápidas

  _frenteCamara(distancia = 6) {
    const direccion = new THREE.Vector3();
    this.camera.getWorldDirection(direccion);
    const punto = this.camera.position.clone().addScaledVector(direccion, distancia);
    return {
      x: Math.round(punto.x),
      y: Math.max(0.5, Math.round(punto.y)),
      z: Math.round(punto.z),
    };
  }

  /** Inserta una pieza del dock frente a la cámara y la deja seleccionada. */
  insertarPieza(id) {
    if (this.mapa.bloques.size >= LIMITE_PIEZAS) {
      this.hud.toast(`Límite de ${LIMITE_PIEZAS} piezas alcanzado`);
      return null;
    }
    this._empujarUndo();
    const base = this._frenteCamara();
    let nuevoId = null;
    const poner = (datos) => {
      nuevoId = this.mapa.agregar(datos);
      return nuevoId;
    };
    switch (id) {
      case "cubo": poner({ ...base, color: 0x8fd16f }); break;
      case "plataforma": poner({ ...base, sx: 6, sy: 0.5, sz: 2, color: 0x6bc5ff }); break;
      case "pared": poner({ ...base, sx: 4, sy: 3, sz: 0.5, color: 0xffb347 }); break;
      case "cilindro": poner({ ...base, forma: "cilindro", color: 0xc77dff }); break;
      case "esfera": poner({ ...base, forma: "esfera", color: 0xff9ff3 }); break;
      case "escalera":
        for (let i = 0; i < 6; i++) poner({ x: base.x + i, y: base.y + 0.5 + i, z: base.z, sx: 1, sy: 1, sz: 2, color: 0xffd93d });
        break;
      case "rampa":
        poner({ x: base.x, y: base.y + 1, z: base.z, sx: 4, sy: 0.4, sz: 6, rotX: -0.35, color: 0xffb347 });
        break;
      case "espiral":
        for (let i = 0; i < 8; i++) {
          const angulo = (i / 8) * Math.PI * 2;
          poner({
            x: base.x + Math.cos(angulo) * 3,
            y: base.y + 0.5 + i,
            z: base.z + Math.sin(angulo) * 3,
            rotY: -angulo,
            color: 0x6bc5ff,
          });
        }
        break;
      case "trampolin": poner({ ...base, sx: 2, sy: 0.5, sz: 2, color: 0xffd93d, opcion: idOpcion("rebote", 1.75) }); break;
      case "moneda": poner({ ...base, forma: "esfera", color: 0xf5b920, opcion: idOpcion("moneda", 1) }); break;
      case "puerta": poner({ ...base, sx: 2, sy: 3.5, sz: 0.4, color: 0xa0784a }); break;
      case "cofre": poner({ ...base, sx: 1.2, sy: 1, sz: 1, color: 0xf5b920, opcion: idOpcion("cofre", 1) }); break;
      case "arbol":
        poner({ ...base, forma: "cilindro", sx: 0.6, sy: 2, sz: 0.6, color: 0xa0784a });
        poner({ x: base.x, y: base.y + 1.5, z: base.z, forma: "esfera", sx: 2.5, sy: 2.5, sz: 2.5, color: 0x8fd16f });
        break;
      case "spawn":
        this.mapa.agregarSpawn(base);
        nuevoId = this.mapa.spawn.bloqueId;
        this.hud.toast("Punto de Spawn colocado: aquí aparece tu avatar");
        break;
      case "meta":
        poner({ ...base, sx: 2, sy: 0.3, sz: 2, color: 0xffffff, opcion: idOpcion("meta", 1) });
        break;
      default: break;
    }
    if (nuevoId) this.seleccionar(nuevoId);
    return nuevoId;
  }

  /** Opciones de la pieza seleccionada, resueltas para los chips de la UI. */
  opcionesSeleccionadas() {
    const bloque = this.mapa.bloques.get(this.mapa.seleccionado);
    return this.mapa.efectosDe(bloque);
  }

  _fijarOpciones(bloque, lista) {
    bloque.opciones = lista;
    const efecto = lista.length ? opcionPorId(lista[0]) : null;
    bloque.opcion = efecto ? efecto.id : null;
    bloque.tipo = bloque.kind === "spawn" ? "spawn" : efecto ? efecto.tipo : "solido";
    bloque.fuerza = efecto ? efecto.params?.fuerza ?? 1 : 1;
  }

  /** Combina una opción con las que ya tenga la pieza (una por tipo). */
  aplicarOpcionSeleccionada(opcionId) {
    const bloque = this.mapa.bloques.get(this.mapa.seleccionado);
    if (!bloque || bloque.kind === "spawn") return;
    const efecto = opcionPorId(opcionId);
    if (!efecto) return;
    this._empujarUndo();
    const previas = this.mapa.efectosDe(bloque).filter((e) => e.tipo !== efecto.tipo);
    const lista = [...previas.map((e) => e.id), efecto.id];
    this._fijarOpciones(bloque, lista);
    this.hud.toast(`Opción aplicada: ${efecto.nombre}${lista.length > 1 ? ` (+${lista.length - 1} comb.)` : ""}`);
    this.onSeleccion?.(bloque);
  }

  /** Quita una opción combinada de la pieza seleccionada por su id. */
  quitarOpcionSeleccionada(opcionId) {
    const bloque = this.mapa.bloques.get(this.mapa.seleccionado);
    if (!bloque || bloque.kind === "spawn") return;
    if (!this.mapa.efectosDe(bloque).some((e) => e.id === opcionId)) return;
    this._empujarUndo();
    const lista = this.mapa.efectosDe(bloque).filter((e) => e.id !== opcionId).map((e) => e.id);
    this._fijarOpciones(bloque, lista);
    this.onSeleccion?.(bloque);
  }

  setGizmoModo(modo) {
    this.gizmo.setMode(modo);
  }

  borrarSeleccion() {
    if (this.mapa.seleccionado) {
      this._empujarUndo();
      this.mapa.eliminar(this.mapa.seleccionado);
    }
    this.onSeleccion?.(null);
  }

  seleccionar(id) {
    this.mapa.setSeleccion(id);
    const bloque = id ? this.mapa.bloques.get(id) : null;
    if (bloque) {
      this.proxy.position.set(bloque.x, bloque.y, bloque.z);
      this.proxy.scale.set(bloque.sx, bloque.sy, bloque.sz);
      this.proxy.rotation.set(bloque.rotX, bloque.rotY, bloque.rotZ);
      this.gizmo.enabled = true;
      this.gizmo.getHelper().visible = this.estado === "edicion";
    } else {
      this.gizmo.enabled = false;
      this.gizmo.getHelper().visible = false;
    }
    this.onSeleccion?.(bloque ?? null);
  }

  _sincronizarGizmo() {
    const bloque = this.mapa.bloques.get(this.mapa.seleccionado);
    if (!bloque) return;
    bloque.x = this.proxy.position.x;
    bloque.y = this.proxy.position.y;
    bloque.z = this.proxy.position.z;
    bloque.sx = Math.max(0.2, this.proxy.scale.x);
    bloque.sy = Math.max(0.2, this.proxy.scale.y);
    bloque.sz = Math.max(0.2, this.proxy.scale.z);
    bloque.rotX = this.proxy.rotation.x;
    bloque.rotY = this.proxy.rotation.y;
    bloque.rotZ = this.proxy.rotation.z;
    this.mapa.aplicarMatriz(bloque);
  }

  // --------------------------------------------------- cámara y editor input

  _bindTeclasVuelo() {
    window.addEventListener("keydown", (event) => {
      if (event.target?.closest?.("input, textarea, select")) return;
      if (this.estado !== "edicion") return;
      // Deshacer/Rehacer del editor.
      if (event.ctrlKey || event.metaKey) {
        if (event.code === "KeyZ") {
          event.preventDefault();
          if (event.shiftKey) this.rehacer();
          else this.deshacer();
          return;
        }
        if (event.code === "KeyY") {
          event.preventDefault();
          this.rehacer();
          return;
        }
      }
      // Con pieza seleccionada, E y las flechas editan; sin selección, vuelan.
      if (this._atajoEdicion(event)) {
        event.preventDefault();
        return;
      }
      this.vuelo.teclas.add(event.code);
    });
    window.addEventListener("keyup", (event) => this.vuelo.teclas.delete(event.code));
    window.addEventListener("blur", () => this.vuelo.teclas.clear());
  }

  _actualizarVuelo(dt) {
    const teclas = this.vuelo.teclas;
    const adelante = (teclas.has("KeyW") || teclas.has("ArrowUp") ? 1 : 0) - (teclas.has("KeyS") || teclas.has("ArrowDown") ? 1 : 0);
    const lado = (teclas.has("KeyD") || teclas.has("ArrowRight") ? 1 : 0) - (teclas.has("KeyA") || teclas.has("ArrowLeft") ? 1 : 0);
    const vertical = (teclas.has("KeyE") ? 1 : 0) - (teclas.has("KeyQ") ? 1 : 0);
    if (!adelante && !lado && !vertical) return;
    const velocidad = teclas.has("ShiftLeft") || teclas.has("ShiftRight") ? VELOCIDAD_VUELO_RAPIDA : VELOCIDAD_VUELO;
    const sinY = Math.sin(this.vuelo.yaw);
    const cosY = Math.cos(this.vuelo.yaw);
    const pitch = this.vuelo.pitch;
    this.camera.position.x += (-sinY * Math.cos(pitch) * adelante + cosY * lado) * velocidad * dt;
    this.camera.position.z += (-cosY * Math.cos(pitch) * adelante - sinY * lado) * velocidad * dt;
    this.camera.position.y += (Math.sin(pitch) * adelante + vertical) * velocidad * dt;
    this.camera.position.y = Math.max(0.5, this.camera.position.y);
  }

  _aplicarCamaraVuelo() {
    this.camera.rotation.set(this.vuelo.pitch, this.vuelo.yaw, 0, "YXZ");
  }

  _bindEditor() {
    const canvas = this.renderer.domElement;
    canvas.dataset.noLock = "1";
    canvas.addEventListener("pointerdown", (event) => {
      if (this.estado !== "edicion" || event.button !== 0) return;
      this._sobreGizmo = this.gizmo.axis != null;
      if (this._sobreGizmo) return;
      this._arrastrando = true;
      this._movio = false;
      this._ultimo = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointermove", (event) => {
      if (this.estado !== "edicion" || !this._arrastrando) return;
      const dx = event.clientX - this._ultimo.x;
      const dy = event.clientY - this._ultimo.y;
      if (!this._movio && Math.hypot(dx, dy) > 3) this._movio = true;
      if (this._movio) {
        this.vuelo.yaw -= dx * 0.005;
        this.vuelo.pitch = THREE.MathUtils.clamp(this.vuelo.pitch - dy * 0.005, -1.45, 1.45);
      }
      this._ultimo = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointerup", (event) => {
      if (this.estado !== "edicion" || event.button !== 0) return;
      const clicSinGiro = this._arrastrando && !this._movio;
      this._arrastrando = false;
      if (clicSinGiro && !this._sobreGizmo) this._clicSeleccion(event);
      this._sobreGizmo = false;
    });
    // Deslizar dos dedos en el touchpad llega como wheel: ajuste paso a paso.
    canvas.addEventListener("wheel", (event) => {
      if (this.estado !== "edicion" || !this.mapa.seleccionado || this.ajuste.modo < 0) return;
      event.preventDefault();
      if (Math.abs(event.deltaY) >= Math.abs(event.deltaX)) this._pasoAjuste(event.deltaY < 0 ? "arriba" : "abajo");
      else this._pasoAjuste(event.deltaX < 0 ? "izquierda" : "derecha");
    }, { passive: false });
  }

  // ------------------------------------------------- edición rápida (tecla E)

  /** Devuelve true si consumió la tecla como atajo del editor. */
  _atajoEdicion(event) {
    const bloque = this.mapa.seleccionado ? this.mapa.bloques.get(this.mapa.seleccionado) : null;
    if (!bloque) {
      if (event.code === "KeyE" && this.ajuste.modo >= 0) {
        this.ajuste.modo = -1;
        this.onAviso?.("Modo edición rápida: apagado (selecciona una pieza)");
      }
      return false;
    }
    switch (event.code) {
      case "KeyE":
        this._ciclarModo();
        return true;
      case "KeyR":
        this._empujarUndoDiferido();
        bloque.rotY += ROTACION_RAPIDA;
        this._sincronizarBloqueAjustado(bloque);
        this.onAviso?.(`Rotación 45° · ${((Math.round(THREE.MathUtils.radToDeg(bloque.rotY)) % 360) + 360) % 360}°`);
        return true;
      case "KeyC":
        this._duplicarSeleccion(bloque);
        return true;
      case "KeyX":
      case "Delete":
      case "Backspace":
        this.borrarSeleccion();
        this.onAviso?.("Pieza eliminada");
        return true;
      default:
        break;
    }
    if (this.ajuste.modo >= 0) {
      const direccion = { ArrowUp: "arriba", ArrowDown: "abajo", ArrowLeft: "izquierda", ArrowRight: "derecha" }[event.code];
      if (direccion) {
        this._pasoAjuste(direccion);
        return true;
      }
    }
    return false;
  }

  _ciclarModo() {
    this.ajuste.modo = (this.ajuste.modo + 1) % MODOS_E.length;
    this.gizmo.setMode(GIZMO_POR_MODO[this.ajuste.modo + 1] ?? "translate");
    this._avisoModo();
  }

  _avisoModo() {
    const bloque = this.mapa.seleccionado ? this.mapa.bloques.get(this.mapa.seleccionado) : null;
    const modo = this.ajuste.modo;
    const valores = bloque
      ? modo === 0
        ? `x ${snap05(bloque.x)} · z ${snap05(bloque.z)}`
        : modo === 1
          ? `largo ${snap05(bloque.sz)}`
          : modo === 2
            ? `ancho ${snap05(bloque.sx)}`
            : `alto ${snap05(bloque.sy)}`
      : "";
    this.onAviso?.(`E · ${modo + 1}/4 ${MODOS_E[modo]} — flechas o touchpad (${valores})`);
  }

  /** Un paso de 0.5 con imán de cuadrícula: mueve o estira sin mantener clic. */
  _pasoAjuste(direccion) {
    this._empujarUndoDiferido();
    const bloque = this.mapa.seleccionado ? this.mapa.bloques.get(this.mapa.seleccionado) : null;
    if (!bloque || this.ajuste.modo < 0) return;
    const signo = direccion === "arriba" || direccion === "derecha" ? 1 : -1;
    switch (this.ajuste.modo) {
      case 0:
        if (direccion === "izquierda" || direccion === "derecha") bloque.x = snap05(bloque.x + signo * PASO);
        else bloque.z = snap05(bloque.z + signo * PASO);
        break;
      case 1:
        bloque.sz = Math.max(PASO, snap05(bloque.sz + signo * PASO));
        break;
      case 2:
        bloque.sx = Math.max(PASO, snap05(bloque.sx + signo * PASO));
        break;
      case 3:
        bloque.sy = Math.max(PASO, snap05(bloque.sy + signo * PASO));
        bloque.y = snap05(bloque.y + signo * PASO / 2);
        break;
      default:
        return;
    }
    this._sincronizarBloqueAjustado(bloque);
    this._avisoModo();
  }

  /** Escribe la pieza ajustada en su matriz instanciada y realinea el gizmo. */
  _sincronizarBloqueAjustado(bloque) {
    this.mapa.aplicarMatriz(bloque);
    this.proxy.position.set(bloque.x, bloque.y, bloque.z);
    this.proxy.scale.set(bloque.sx, bloque.sy, bloque.sz);
    this.proxy.rotation.set(bloque.rotX, bloque.rotY, bloque.rotZ);
  }

  _duplicarSeleccion(bloque) {
    if (bloque.kind === "spawn") {
      this.hud.toast("Solo puede haber un pad de Spawn: muévelo con E");
      return;
    }
    const { id, kind, ...datos } = bloque;
    const clonId = this.mapa.agregar({ ...datos, x: bloque.x + bloque.sx + PASO });
    this.seleccionar(clonId);
    this.hud.toast("Pieza duplicada");
  }

  _clicSeleccion(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.puntero.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.puntero, this.camera);
    const golpe = this.raycaster.intersectObjects(this.mapa.raycastables, false)[0];
    if (golpe && golpe.instanceId != null) {
      const bloque = this.mapa.bloqueDeInstancia(golpe.object, golpe.instanceId);
      this.seleccionar(bloque?.id ?? null);
    } else {
      this.seleccionar(null);
    }
  }

  // ----------------------------------------------------------------- bucle

  iniciar() {
    const clock = new THREE.Clock();
    let frame = 0;
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      try {
        if (!this.pausado) {
          if (this.estado === "edicion") {
            this._actualizarVuelo(dt);
            this._aplicarCamaraVuelo();
            this.world.update(dt);
          } else {
            this.player.update(dt);
            this.world.update(dt);
            this._efectos();
          }
        }
        this.avatar.animate(dt, this.player.anim);
        this.knobs.update(dt, this.player.root.position);
        this._remotos(dt, frame++);
        this._enviarEstado(dt);
        this._proyectarSeleccion();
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
      for (const efecto of this.mapa.efectosDe(bloque)) {
      switch (efecto.tipo) {
        case "rebote":
          if (this.player.grounded) {
            this.player.velocity.y = 9.5 * Math.max(0.5, efecto.fuerza);
            this.player.grounded = false;
          }
          break;
        case "lava":
          this.vida -= Math.max(1, Math.round(efecto.fuerza * 10));
          this.hud.toast(`¡Ay! ${Math.max(0, this.vida)} de vida`);
          if (this.vida <= 0) {
            this.vida = this.modo.reglas.vida;
            this.respawn();
            this.hud.toast("Reapareces en el punto de Spawn");
          } else {
            this.respawn();
          }
          break;
        case "danio":
          this.vida = Math.max(1, this.vida - Math.round(efecto.fuerza * 20));
          break;
        case "checkpoint":
          if (this.modo.reglas.checkpoints) {
            this.checkpoint.copy(this.mapa.centro(bloque)).add(new THREE.Vector3(0, 1, 0));
            this.hud.toast("Checkpoint guardado");
          }
          break;
        case "moneda":
          this.mapa.eliminar(bloque.id);
          this.onCreditos(1);
          this.hud.toast("+1 Crédito IA");
          break;
        case "gema":
          this.mapa.eliminar(bloque.id);
          this.onCreditos(3);
          this.hud.toast("+3 Créditos IA");
          break;
        case "credito":
          this.mapa.eliminar(bloque.id);
          this.onCreditos(Math.max(1, Math.round(efecto.fuerza * 3)));
          break;
        case "cofre":
          this.mapa.eliminar(bloque.id);
          this.onCreditos(10);
          this.hud.toast("¡Cofre abierto! +10 Créditos IA");
          break;
        case "impulso":
          this.player.velocity.x += Math.sin(this.player.yaw) * efecto.fuerza * 8;
          this.player.velocity.z += Math.cos(this.player.yaw) * efecto.fuerza * 8;
          break;
        case "salto":
          if (this.player.grounded) {
            this.player.velocity.y = 9.5 * efecto.fuerza;
            this.player.grounded = false;
          }
          break;
        case "velocidad":
          this.player.speedMultiplier = Math.max(1, efecto.fuerza);
          setTimeout(() => (this.player.speedMultiplier = 1), 4000);
          break;
        case "curar":
          this.vida = Math.min(this.modo.reglas.vida, this.vida + Math.round(efecto.fuerza * 10));
          break;
        case "meta":
          this.hud.toast("¡Meta alcanzada!");
          this.respawn();
          break;
        default:
          break;
      }
      if (!this.mapa.bloques.has(bloque.id)) break;
      }
    }
    if (posicion.y < -20) {
      this.vida = Math.max(1, this.vida - 10);
      this.respawn();
      this.hud.toast("Reapareces en el punto de Spawn");
    }
  }

  _remotos(dt, frame) {
    if (!this.remotos) return;
    for (const remoto of this.remotos.values()) {
      if (!remoto.avatar.root.parent) this.world.scene.add(remoto.avatar.root);
      remoto.avatar.root.position.lerp(remoto.target, 1 - Math.exp(-12 * dt));
      remoto.avatar.root.rotation.y += (remoto.targetYaw - remoto.avatar.root.rotation.y) * (1 - Math.exp(-14 * dt));
      const lejos = remoto.avatar.root.position.distanceTo(this.camera.position);
      const cada = lejos < 25 ? 1 : lejos < 60 ? 2 : 4;
      if (frame % cada === 0) remoto.avatar.animate(dt * cada, remoto.anim);
    }
  }

  _enviarEstado(dt) {
    if (!this.room || this.estado !== "prueba") return;
    this._timer += dt;
    if (this._timer <= 0.1) return;
    this._timer = 0;
    const { x, y, z } = this.player.root.position;
    this.room.send("move", { x, y, z, ry: this.player.root.rotation.y, anim: this.player.anim });
  }

  /** Proyecta la pieza seleccionada a pantalla para los paneles flotantes. */
  _proyectarSeleccion() {
    if (this.estado !== "edicion" || !this.mapa.seleccionado) {
      this.onProyeccion?.({ visible: false });
      return;
    }
    const bloque = this.mapa.bloques.get(this.mapa.seleccionado);
    if (!bloque) {
      this.onProyeccion?.({ visible: false });
      return;
    }
    const punto = this.mapa.centro(bloque).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (punto.z > 1) {
      this.onProyeccion?.({ visible: false });
      return;
    }
    this.onProyeccion?.({
      visible: true,
      x: rect.left + (punto.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-punto.y * 0.5 + 0.5) * rect.height,
      rect,
    });
  }
}
