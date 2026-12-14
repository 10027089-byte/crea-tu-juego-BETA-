/**
 * Modos de juego de Crea tu Juego (Beta).
 * Cada modo define reglas (vida, gravedad, combate, checkpoints) y el rango de
 * jugadores de la sala (1-100). El motor (game.js) aplica las reglas al jugador.
 */

/** Límite de la sala global del servidor (Boxity dimensiona los pods con esto). */
export const JUGADORES_MAX = 100;

/** Límite de jugadores del minijuego que el creador configura (1-12). */
export const JUGADORES_MINIJUEGO_MAX = 12;

export const MODOS = {
  obby: {
    id: "obby",
    nombre: "Obby",
    color: "#ff6b6b",
    descripcion: "Carrera de obstáculos: salta, esquiva la lava y llega a la meta.",
    reglas: { vida: 100, gravedad: 1, combate: false, checkpoints: true, velocidad: 1 },
    jugadores: { min: 1, max: 100 },
  },
  actions: {
    id: "actions",
    nombre: "Actions",
    color: "#ffb347",
    descripcion: "Arena de acción y pelea contra otros jugadores.",
    reglas: { vida: 100, gravedad: 1, combate: true, checkpoints: false, velocidad: 1.1 },
    jugadores: { min: 2, max: 100 },
  },
  historia: {
    id: "historia",
    nombre: "Historia",
    color: "#6bc5ff",
    descripcion: "Aventura narrada por salas, con escenas y decisiones.",
    reglas: { vida: 100, gravedad: 1, combate: false, checkpoints: true, velocidad: 1 },
    jugadores: { min: 1, max: 8 },
  },
  rpg: {
    id: "rpg",
    nombre: "RPG",
    color: "#c77dff",
    descripcion: "Misiones, niveles y botines en un mundo persistente.",
    reglas: { vida: 200, gravedad: 0.9, combate: true, checkpoints: true, velocidad: 1 },
    jugadores: { min: 1, max: 100 },
  },
  single: {
    id: "single",
    nombre: "Single Player",
    color: "#8fd16f",
    descripcion: "Experiencia en solitario: tú y tu mapa.",
    reglas: { vida: 100, gravedad: 1, combate: false, checkpoints: true, velocidad: 1 },
    jugadores: { min: 1, max: 1 },
  },
};

export const MODO_DEFAULT = "obby";

/** Lista de modos en el orden del selector de la barra superior. */
export function listaModos() {
  return Object.values(MODOS);
}

/** El modo por id, o el modo por defecto si el id no existe. */
export function getModo(id) {
  return MODOS[id] ?? MODOS[MODO_DEFAULT];
}

/** Rango válido del límite de jugadores del minijuego para un modo: [min, max]. */
export function rangoJugadores(id) {
  const modo = getModo(id);
  return [Math.min(modo.jugadores.min, JUGADORES_MINIJUEGO_MAX), Math.min(modo.jugadores.max, JUGADORES_MINIJUEGO_MAX)];
}

/** Sujeta un número de jugadores al rango del modo. */
export function sujetarJugadores(id, valor) {
  const [min, max] = rangoJugadores(id);
  return Math.min(max, Math.max(min, Math.round(Number(valor) || min)));
}
