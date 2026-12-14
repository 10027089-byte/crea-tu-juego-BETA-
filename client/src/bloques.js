/**
 * Piezas 3D de Crea tu Juego (Beta): creación, selección, edición con gizmos y
 * optimización. Cada combinación forma+color comparte geometría y material, y
 * sus piezas se dibujan con un InstancedMesh (un draw call por grupo, no por
 * pieza). El mapa viaja como JSON: es el formato que genera la IA Ayudadora.
 */
import * as THREE from "three";
import { opcionPorId } from "./opciones";

export const GRID = 1;

/** Geometrías unitarias compartidas: la escala de cada pieza las dimensiona. */
export const FORMAS = ["cubo", "cilindro", "esfera"];

/**
 * Un bloque colocado. x/y/z es el centro; el tamaño viene de sx/sy/sz sobre la
 * geometría unitaria y `rot` es la rotación en radianes (gizmo de rotación).
 */
export class MapaDeBloques {
  constructor(scene) {
    this.scene = scene;
    this.bloques = new Map();
    this.siguienteId = 1;
    this.geometrias = new Map();
    this.materiales = new Map();
    this.grupos = new Map();
    this.sucio = new Set();
    this.spawn = null;
    this.seleccionado = null;
    this.raycastables = [];

    this.resaltado = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0x000000 }),
    );
    this.resaltado.visible = false;
    this.resaltado.renderOrder = 5;
    scene.add(this.resaltado);
  }

  geometria(forma) {
    let geometria = this.geometrias.get(forma);
    if (!geometria) {
      geometria = forma === "cilindro"
        ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
        : forma === "esfera"
          ? new THREE.SphereGeometry(0.5, 24, 16)
          : new THREE.BoxGeometry(1, 1, 1);
      this.geometrias.set(forma, geometria);
    }
    return geometria;
  }

  material(hex) {
    let material = this.materiales.get(hex);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 });
      this.materiales.set(hex, material);
    }
    return material;
  }

  /** Coloca una pieza en la cuadrícula y devuelve su id. */
  agregar({ forma = "cubo", x, y, z, sx = 1, sy = 1, sz = 1, rotX = 0, rotY = 0, rotZ = 0, color = 0x8fd16f, opcion = null, kind = "pieza" }) {
    const lista = (Array.isArray(opcion) ? opcion : opcion ? [opcion] : [])
      .map((id) => opcionPorId(id)?.id)
      .filter(Boolean);
    const efecto = lista.length ? opcionPorId(lista[0]) : null;
    const bloque = {
      id: this.siguienteId++,
      kind,
      forma: FORMAS.includes(forma) ? forma : "cubo",
      x: Math.round(x / GRID) * GRID,
      y: y,
      z: Math.round(z / GRID) * GRID,
      sx, sy, sz,
      rotX, rotY, rotZ,
      color,
      opciones: lista,
      opcion: efecto ? efecto.id : null,
      tipo: kind === "spawn" ? "spawn" : efecto ? efecto.tipo : "solido",
      fuerza: efecto ? efecto.params?.fuerza ?? 1 : 1,
    };
    this.bloques.set(bloque.id, bloque);
    this.sucio.add(this._clave(bloque));
    this.reconstruir();
    return bloque.id;
  }

  /** El pad de SpawnLocation: define dónde aparece el avatar al probar o morir. */
  agregarSpawn({ x, y, z, ry = 0 }) {
    const id = this.agregar({
      x, y, z,
      sx: 2.4, sy: 0.3, sz: 2.4,
      rotY: ry,
      color: 0x40e0d0,
      kind: "spawn",
    });
    this.spawn = { x, y: y + 0.15, z, ry, bloqueId: id };
    return id;
  }

  eliminar(id) {
    const bloque = this.bloques.get(id);
    if (!bloque) return;
    this.bloques.delete(id);
    if (this.spawn?.bloqueId === id) this.spawn = null;
    this.sucio.add(this._clave(bloque));
    if (this.seleccionado === id) this.setSeleccion(null);
    this.reconstruir();
  }

  limpiar() {
    for (const grupo of this.grupos.values()) {
      this.scene.remove(grupo.mesh);
      grupo.mesh.dispose();
    }
    this.grupos.clear();
    this.bloques.clear();
    this.spawn = null;
    this.sucio.clear();
    this.setSeleccion(null);
    this.reconstruir();
  }

  setSeleccion(id) {
    this.seleccionado = id ?? null;
    if (!this.seleccionado) {
      this.resaltado.visible = false;
      return;
    }
    const bloque = this.bloques.get(this.seleccionado);
    if (!bloque) {
      this.resaltado.visible = false;
      this.seleccionado = null;
      return;
    }
    const caja = this.aabb(bloque);
    this.resaltado.position.set(bloque.x, bloque.y, bloque.z);
    this.resaltado.scale.set(caja.hx * 2.03, caja.hy * 2.03, caja.hz * 2.03);
    this.resaltado.visible = true;
  }

  _clave(bloque) {
    return `${bloque.forma}:${bloque.color}`;
  }

  _compone(bloque, matrix) {
    matrix.compose(
      new THREE.Vector3(bloque.x, bloque.y, bloque.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(bloque.rotX, bloque.rotY, bloque.rotZ)),
      new THREE.Vector3(bloque.sx, bloque.sy, bloque.sz),
    );
    return matrix;
  }

  /** Actualiza la matriz de una sola pieza: barato durante el arrastre del gizmo. */
  aplicarMatriz(bloque) {
    const grupo = this.grupos.get(this._clave(bloque));
    if (!grupo) return;
    const index = grupo.ids.indexOf(bloque.id);
    if (index < 0) return;
    const matrix = new THREE.Matrix4();
    this._compone(bloque, matrix);
    grupo.mesh.setMatrixAt(index, matrix);
    grupo.mesh.instanceMatrix.needsUpdate = true;
    if (this.seleccionado === bloque.id) this.setSeleccion(bloque.id);
  }

  reconstruir() {
    for (const clave of this.sucio) this.reconstruirGrupo(clave);
    this.sucio.clear();
    this.raycastables = [...this.grupos.values()].map((grupo) => grupo.mesh);
  }

  reconstruirGrupo(clave) {
    const previo = this.grupos.get(clave);
    if (previo) {
      this.scene.remove(previo.mesh);
      previo.mesh.dispose();
      this.grupos.delete(clave);
    }
    const [forma, colorHex] = clave.split(":");
    const color = Number(colorHex);
    const delGrupo = [...this.bloques.values()].filter((b) => this._clave(b) === clave);
    if (!delGrupo.length) return;
    const capacidad = Math.max(64, 2 ** Math.ceil(Math.log2(delGrupo.length * 2)));
    const mesh = new THREE.InstancedMesh(this.geometria(forma), this.material(color), capacidad);
    mesh.count = delGrupo.length;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const ids = [];
    delGrupo.forEach((bloque, index) => {
      this._compone(bloque, matrix);
      mesh.setMatrixAt(index, matrix);
      ids.push(bloque.id);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.grupos.set(clave, { mesh, ids });
  }

  /** Resuelve un resultado de raycast (mesh + instanceId) al bloque. */
  bloqueDeInstancia(mesh, instanceId) {
    for (const grupo of this.grupos.values()) {
      if (grupo.mesh !== mesh) continue;
      const id = grupo.ids[instanceId];
      return id != null ? this.bloques.get(id) ?? null : null;
    }
    return null;
  }

  /** Semi-extentes del AABB de la pieza (aproximadas con rotación). */
  aabb(bloque) {
    const cosY = Math.abs(Math.cos(bloque.rotY));
    const sinY = Math.abs(Math.sin(bloque.rotY));
    const hx = (bloque.sx * cosY + bloque.sz * sinY) / 2;
    const hz = (bloque.sx * sinY + bloque.sz * cosY) / 2;
    let hy = bloque.sy / 2;
    const inclinada = Math.abs(bloque.rotX) > 0.01 || Math.abs(bloque.rotZ) > 0.01;
    if (inclinada) {
      const largo = Math.max(bloque.sx, bloque.sz);
      const angulo = Math.max(Math.abs(bloque.rotX), Math.abs(bloque.rotZ));
      hy = (bloque.sy * Math.abs(Math.cos(angulo)) + largo * Math.abs(Math.sin(angulo))) / 2;
    }
    return { hx, hy, hz };
  }

  /** La altura de la pieza más alta bajo (x, z) cuya cima esté a y o menos. */
  superficieBajo(x, z, y) {
    let mejor = -Infinity;
    for (const bloque of this.bloques.values()) {
      const caja = this.aabb(bloque);
      if (x < bloque.x - caja.hx || x > bloque.x + caja.hx) continue;
      if (z < bloque.z - caja.hz || z > bloque.z + caja.hz) continue;
      const cima = bloque.y + caja.hy;
      if (cima <= y + 0.05 && cima > mejor) mejor = cima;
    }
    return mejor;
  }

  /** Piezas cuyo AABB toca la posición del jugador (un punto con radio). */
  interactivosEn(posicion, radio = 0.6) {
    const tocados = [];
    for (const bloque of this.bloques.values()) {
      if (bloque.tipo === "solido") continue;
      const caja = this.aabb(bloque);
      if (
        posicion.x > bloque.x - caja.hx - radio && posicion.x < bloque.x + caja.hx + radio &&
        posicion.z > bloque.z - caja.hz - radio && posicion.z < bloque.z + caja.hz + radio &&
        posicion.y > bloque.y - caja.hy - radio && posicion.y < bloque.y + caja.hy + radio * 2
      ) tocados.push(bloque);
    }
    return tocados;
  }

  centro(bloque) {
    return new THREE.Vector3(bloque.x, bloque.y, bloque.z);
  }

  aJSON() {
    return {
      version: 2,
      spawn: this.spawn ? { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z, ry: this.spawn.ry } : null,
      bloques: [...this.bloques.values()].map(({ forma, x, y, z, sx, sy, sz, rotX, rotY, rotZ, color, opcion, opciones }) => ({
        forma, x, y, z, sx, sy, sz, rotX, rotY, rotZ, color, opcion, opciones,
      })),
    };
  }

  /** Efectos activos de una pieza: admite varias opciones combinadas. */
  efectosDe(bloque) {
    if (!bloque) return [];
    const ids = Array.isArray(bloque.opciones) && bloque.opciones.length
      ? bloque.opciones
      : bloque.opcion
        ? [bloque.opcion]
        : [];
    return ids
      .map((id) => opcionPorId(id))
      .filter(Boolean)
      .map((efecto) => ({ id: efecto.id, tipo: efecto.tipo, nombre: efecto.nombre, fuerza: efecto.params?.fuerza ?? 1 }));
  }

  cargarJSON(json) {
    this.limpiar();
    if (!json || !Array.isArray(json.bloques)) return 0;
    let cargados = 0;
    for (const dato of json.bloques.slice(0, 2000)) {
      if (typeof dato.x !== "number" || typeof dato.y !== "number" || typeof dato.z !== "number") continue;
      if (dato.forma === "spawn" || dato.kind === "spawn") {
        this.agregarSpawn({ x: dato.x, y: dato.y, z: dato.z, ry: dato.rotY || dato.ry || 0 });
      } else {
        this.agregar({
          forma: dato.forma ?? "cubo",
          x: dato.x, y: dato.y, z: dato.z,
          sx: dato.sx ?? dato.tamaño ?? 1,
          sy: dato.sy ?? dato.tamaño ?? 1,
          sz: dato.sz ?? dato.tamaño ?? 1,
          rotX: dato.rotX ?? 0, rotY: dato.rotY ?? 0, rotZ: dato.rotZ ?? 0,
          color: Number(dato.color) || 0x8fd16f,
          opcion: Array.isArray(dato.opciones) && dato.opciones.length
            ? dato.opciones
            : typeof dato.opcion === "string"
              ? dato.opcion
              : null,
        });
      }
      cargados++;
    }
    if (json.spawn) this.agregarSpawn(json.spawn);
    return cargados;
  }
}
