/**
 * Sistema escalable de opciones de Crea tu Juego (Beta).
 *
 * Nunca materializa miles de funciones repetidas: cada familia es una plantilla
 * parametrizable que se expande en descriptors ligeros bajo demanda, con
 * caché perezosa. El menú (menu.js) pide resultados filtrados en lotes
 * pequeños, así que generar ~1.000 opciones no cuesta nada hasta que se buscan.
 */

export const CATEGORIAS = [
  { id: "acciones", nombre: "Acciones", color: "#ffb347" },
  { id: "colisiones", nombre: "Colisiones", color: "#ff6b6b" },
  { id: "jugador", nombre: "Jugador", color: "#6bc5ff" },
  { id: "entorno", nombre: "Entorno", color: "#8fd16f" },
  { id: "economia", nombre: "Economía", color: "#ffd93d" },
];

/** Niveles compartidos por las plantillas parametrizables. */
const NIVELES = Array.from({ length: 24 }, (_, i) => Math.round((i + 1) * 25) / 100);

const COLORES = [
  ["verde", 0x8fd16f], ["rojo", 0xff6b6b], ["naranja", 0xffb347], ["amarillo", 0xffd93d],
  ["azul", 0x6bc5ff], ["morado", 0xc77dff], ["rosa", 0xff9ff3], ["blanco", 0xf1f5f9],
  ["negro", 0x1e293b], ["gris", 0x94a3b8], ["marron", 0xa0784a], ["turquesa", 0x40e0d0],
  ["lima", 0xb8e62e], ["cian", 0x22d3ee], ["magenta", 0xe879f9], ["dorado", 0xf5b920],
];

const MATERIALES = ["piedra", "madera", "metal", "neón", "cristal", "hielo"];

/**
 * Plantillas por categoría. `tipo` es el efecto que el motor (game.js)
 * entiende; `params` son los valores que expanden la plantilla.
 */
const PLANTILLAS = {
  colisiones: [
    { base: "solido", tipo: "solido", formato: () => "" },
    { base: "rebote", tipo: "rebote", formato: (n) => `${n}×` },
    { base: "trampolín", tipo: "rebote", formato: (n) => `${n}×` },
    { base: "hielo", tipo: "hielo", formato: (n) => `nivel ${n}` },
    { base: "lava", tipo: "lava", formato: (n) => `${n} de daño` },
    { base: "pinchos", tipo: "lava", formato: (n) => `${n} de daño` },
    { base: "pegajoso", tipo: "pegajoso", formato: (n) => `nivel ${n}` },
    { base: "resbaladizo", tipo: "hielo", formato: (n) => `nivel ${n}` },
    { base: "meta", tipo: "meta", formato: () => "" },
  ],
  acciones: [
    { base: "impulso", tipo: "impulso", formato: (n) => `${n}×` },
    { base: "teletransporte", tipo: "checkpoint", formato: (n) => `carga ${n}` },
    { base: "curación", tipo: "curar", formato: (n) => `+${Math.round(n * 50)}` },
    { base: "doble salto", tipo: "salto", formato: (n) => `${n}×` },
    { base: "súper salto", tipo: "salto", formato: (n) => `${n}×` },
    { base: "sprint", tipo: "velocidad", formato: (n) => `${n}×` },
    { base: "explosión", tipo: "impulso", formato: (n) => `${n}×` },
    { base: "gravedad cero", tipo: "gravedad", formato: (n) => `nivel ${n}` },
    { base: "escudo", tipo: "curar", formato: (n) => `+${Math.round(n * 25)}` },
    { base: "regeneración", tipo: "curar", formato: (n) => `+${Math.round(n * 10)}/s` },
  ],
  jugador: [
    { base: "vida máxima", tipo: "vida-max", formato: (n) => `${Math.round(n * 100)}` },
    { base: "velocidad", tipo: "velocidad", formato: (n) => `${n}×` },
    { base: "salto", tipo: "salto", formato: (n) => `${n}×` },
    { base: "tamaño", tipo: "tamano", formato: (n) => `${n}×` },
    { base: "invisibilidad", tipo: "invisible", formato: (n) => `${n}s` },
    { base: "resistencia", tipo: "curar", formato: (n) => `nivel ${n}` },
    { base: "daño", tipo: "danio", formato: (n) => `${Math.round(n * 20)}` },
    { base: "crítico", tipo: "danio", formato: (n) => `${n}×` },
    { base: "agarre", tipo: "pegajoso", formato: (n) => `nivel ${n}` },
    { base: "salto de muro", tipo: "salto", formato: (n) => `${n}×` },
  ],
  entorno: [
    { base: "bloque", tipo: "solido", formato: (_, i) => COLORES[i % COLORES.length][0], colores: true },
    { base: "cielo", tipo: "cielo", formato: (n) => `tono ${Math.round(n * 40)}` },
    { base: "niebla", tipo: "niebla", formato: (n) => `densidad ${n}` },
    { base: "luz", tipo: "luz", formato: (n) => `nivel ${n}` },
    { base: "viento", tipo: "impulso", formato: (n) => `${n}×` },
    { base: "clima", tipo: "clima", formato: (n) => `variante ${Math.round(n * 4)}` },
  ],
  economia: [
    { base: "moneda", tipo: "moneda", formato: (n) => `+${Math.round(n * 5)}` },
    { base: "gema", tipo: "gema", formato: (n) => `+${Math.round(n * 2)}` },
    { base: "crédito IA", tipo: "credito", formato: (n) => `+${Math.round(n * 3)}` },
    { base: "cofre", tipo: "cofre", formato: (n) => `nivel ${Math.round(n * 4)}` },
    { base: "tienda", tipo: "tienda", formato: (n) => `puesto ${Math.round(n * 4)}` },
    { base: "bonus", tipo: "moneda", formato: (n) => `+${Math.round(n * 10)}` },
  ],
};

/**
 * Tipos de efecto que cada modo permite en sus piezas: el panel de opciones
 * filtra por esto para que los nombres tengan sentido en el modo elegido.
 */
export const TIPOS_POR_MODO = {
  obby: ["solido", "rebote", "salto", "lava", "velocidad", "moneda", "meta", "checkpoint", "gema", "credito", "cofre"],
  actions: ["solido", "danio", "curar", "impulso", "velocidad", "vida-max", "gema", "credito", "cofre", "tienda"],
  historia: ["solido", "cielo", "niebla", "luz", "clima", "checkpoint", "moneda", "credito", "tienda", "cofre"],
  rpg: ["solido", "curar", "danio", "vida-max", "cofre", "gema", "moneda", "credito", "tienda", "luz"],
  single: null,
};

let cache = null;

/** Expande todas las plantillas una sola vez, bajo demanda. */
function todas() {
  if (cache) return cache;
  const lista = [];
  for (const [categoria, plantillas] of Object.entries(PLANTILLAS)) {
    for (const plantilla of plantillas) {
      if (plantilla.colores) {
        for (const [nombreColor, hex] of COLORES) {
          for (const tamaño of [0.5, 1, 2, 4]) {
            lista.push({
              id: `${categoria}-${plantilla.base}-${nombreColor}-${tamaño}`,
              categoria,
              tipo: plantilla.tipo,
              nombre: `Bloque ${nombreColor} ${tamaño}×`,
              descripcion: `Bloque sólido ${nombreColor} de ${tamaño}×${tamaño}×${tamaño}.`,
              params: { color: hex, tamaño, fuerza: 1 },
            });
          }
        }
      } else {
        for (const nivel of NIVELES) {
          const sufijo = plantilla.formato(nivel);
          lista.push({
            id: `${categoria}-${plantilla.base}-${nivel}`,
            categoria,
            tipo: plantilla.tipo,
            nombre: `${plantilla.base.charAt(0).toUpperCase()}${plantilla.base.slice(1)}${sufijo ? ` ${sufijo}` : ""}`,
            descripcion: `${plantilla.base} · ${categoria} · ${sufijo || "base"}.`,
            params: { fuerza: nivel },
          });
        }
      }
    }
  }
  cache = lista;
  return lista;
}

/** Número total de opciones disponibles (para la etiqueta del menú). */
export function contarOpciones() {
  return todas().length;
}

const normalizar = (texto) => (texto ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Búsqueda instantánea y perezosa: filtra por categoría y texto y devuelve a lo
 * sumo `limite` resultados, para que el menú nunca renderice miles de nodos.
 */
export function buscarOpciones({ texto = "", categoria = null, modo = null, limite = 60 } = {}) {
  const consulta = normalizar(texto).trim();
  const tipos = modo ? TIPOS_POR_MODO[modo] ?? null : null;
  const filtrar = (conModo) => {
    const resultados = [];
    for (const opcion of todas()) {
      if (categoria && opcion.categoria !== categoria) continue;
      if (conModo && tipos && !tipos.includes(opcion.tipo)) continue;
      if (consulta) {
        const pajar = `${normalizar(opcion.nombre)} ${normalizar(opcion.descripcion)} ${opcion.categoria} ${opcion.tipo}`;
        if (!pajar.includes(consulta)) continue;
      }
      resultados.push(opcion);
      if (resultados.length >= limite) break;
    }
    return resultados;
  };
  const resultados = filtrar(true);
  if (resultados.length || consulta) return resultados;
  return filtrar(false);
}

/** Una opción por id (los bloques guardan el id en su JSON). */
export function opcionPorId(id) {
  return todas().find((opcion) => opcion.id === id) ?? null;
}

/** El bloque clásico con el que empieza todo mapa. */
export const OPCION_INICIAL = "colisiones-solido-1";
