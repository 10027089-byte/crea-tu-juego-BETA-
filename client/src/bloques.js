/**
 * Bloques 3D de Crea tu Juego (Beta): creación, selección, edición y
 * optimización. Cada color comparte geometría y material, y sus bloques se
 * dibujan con un InstancedMesh (un draw call por color, no por bloque).
 * El mapa completo viaja como JSON: es el formato que genera la IA Ayudadora.
 */
import * as THREE from "three";
import { opcionPorId } from "./opciones";

export const GRID = 1;

/**
 * Un bloque colocado. `y` es el centro; la base del bloque es y - altura/2.
 * `opcion` es el id de opciones.js que define su efecto (rebote, lava, etc.).
 */
export class MapaDeBloques {
  constructor(scene) {
    this.scene = scene;
    this.bloques = new Map();
    this.siguienteId = 1;
    this.grupos = new Map();
    this.sucio = new Set();
    this.geometria = new THREE.BoxGeometry(1, 1, 1);
    this.materiales = new Map();
    this.raycastables = [];

    const edges = new THREE.EdgesGeometry(this.geometria);
    this.resaltado = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x000000 }),
    );
    this.resaltado.visible = false;
    this.resaltado.renderOrder = 5;
    scene.add(this.resaltado);
  }

  material(hex) {
    let material = this.materiales.get(hex);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 });
      this.materiales.set(hex, material);
    }
    return material;
  }

  /** Coloca un bloque en la cuadrícula y devuelve su id. */
  agregar({ x, y, z, tamaño = 1, color = 0x8fd16f, opcion = null }) {
    const efecto = opcion ? opcionPorId(opcion) : null;
    const bloque = {
      id: this.siguienteId++,
      x: Math.round(x / GRID) * GRID,
      y: Math.round(y / GRID) * GRID,
      z: Math.round(z / GRID) * GRID,
      tamaño,
      color,
      opcion: efecto ? efecto.id : null,
      tipo: efecto ? efecto.tipo : "solido",
      fuerza: efecto ? efecto.params?.fuerza ?? 1 : 1,
    };
    this.bloques.set(bloque.id, bloque);
    this.sucio.add(bloque.color);
    this.reconstruir();
    return bloque.id;
  }

  eliminar(id) {
    const bloque = this.bloques.get(id);
    if (!bloque) return;
    this.bloques.delete(id);
    this.sucio.add(bloque.color);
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
    this.resaltado.position.set(bloque.x, bloque.y, bloque.z);
    this.resaltado.scale.setScalar(bloque.tamaño * 1.02);
    this.resaltado.visible = true;
  }

  /** Rebuild de los grupos marcados como sucios: barato para cientos de bloques. */
  reconstruir() {
    for (const hex of this.sucio) this.reconstruirColor(hex);
    this.sucio.clear();
    this.raycastables = [...this.grupos.values()].map((grupo) => grupo.mesh);
  }

  reconstruirColor(hex) {
    const previo = this.grupos.get(hex);
    if (previo) {
      this.scene.remove(previo.mesh);
      previo.mesh.dispose();
      this.grupos.delete(hex);
    }
    const delColor = [...this.bloques.values()].filter((b) => b.color === hex);
    if (!delColor.length) return;
    const capacidad = Math.max(64, 2 ** Math.ceil(Math.log2(delColor.length * 2)));
    const mesh = new THREE.InstancedMesh(this.geometria, this.material(hex), capacidad);
    mesh.count = delColor.length;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const ids = [];
    delColor.forEach((bloque, index) => {
      matrix.makeScale(bloque.tamaño, bloque.tamaño, bloque.tamaño);
      matrix.setPosition(bloque.x, bloque.y, bloque.z);
      mesh.setMatrixAt(index, matrix);
      ids.push(bloque.id);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.grupos.set(hex, { mesh, ids });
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

  /** La altura del bloque más alto bajo (x, z) cuya cima esté a y o menos. */
  superficieBajo(x, z, y) {
    let mejor = -Infinity;
    for (const bloque of this.bloques.values()) {
      const mitad = bloque.tamaño / 2;
      if (x < bloque.x - mitad || x > bloque.x + mitad) continue;
      if (z < bloque.z - mitad || z > bloque.z + mitad) continue;
      const cima = bloque.y + mitad;
      if (cima <= y + 0.05 && cima > mejor) mejor = cima;
    }
    return mejor;
  }

  /**
   * Bloques cuyo AABB toca la posición del jugador (un punto con radio).
   * Solo los interactivos importan para las reglas del modo prueba.
   */
  interactivosEn(posicion, radio = 0.6) {
    const tocados = [];
    for (const bloque of this.bloques.values()) {
      if (bloque.tipo === "solido") continue;
      const mitad = bloque.tamaño / 2;
      if (
        posicion.x > bloque.x - mitad - radio && posicion.x < bloque.x + mitad + radio &&
        posicion.z > bloque.z - mitad - radio && posicion.z < bloque.z + mitad + radio &&
        posicion.y > bloque.y - mitad - radio && posicion.y < bloque.y + mitad + radio * 2
      ) tocados.push(bloque);
    }
    return tocados;
  }

  aJSON() {
    return {
      version: 1,
      bloques: [...this.bloques.values()].map(({ x, y, z, tamaño, color, opcion }) => ({
        x, y, z, tamaño, color, opcion,
      })),
    };
  }

  cargarJSON(json) {
    this.limpiar();
    if (!json || !Array.isArray(json.bloques)) return 0;
    let cargados = 0;
    for (const dato of json.bloques.slice(0, 2000)) {
      if (typeof dato.x !== "number" || typeof dato.y !== "number" || typeof dato.z !== "number") continue;
      this.agregar({
        x: dato.x, y: dato.y, z: dato.z,
        tamaño: Math.min(4, Math.max(0.5, Number(dato.tamaño) || 1)),
        color: Number(dato.color) || 0x8fd16f,
        opcion: typeof dato.opcion === "string" ? dato.opcion : null,
      });
      cargados++;
    }
    return cargados;
  }
}
