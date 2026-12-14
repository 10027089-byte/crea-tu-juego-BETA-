/**
 * Mega-Cerebro Arquitecto 3D de Crea tu Juego (Beta).
 *
 * IA Ayudadora 100% local (sin servidores externos):
 * 1. Analizador semántico: cantidades exactas, dificultad, temáticas y
 *    colores, y acciones de edición en lenguaje natural.
 * 2. 12 generadores arquitectónicos procedurales (obby lineal/zig-zag/
 *    espiral, torre infinita, puente sobre lava, arena PvP, castillo,
 *    laberinto, ciudad, curso de trampolines, pista de hielo y pasillo de
 *    historia) que producen piezas { tipo, x, y, z, ancho, alto, largo,
 *    rotY, color, opcion } para cargarMapa/cargarPiezasIA del motor.
 * 3. Personalidad conversacional: saludos, ayuda, consejos por modo y
 *    decenas de respuestas variadas que nunca se repiten seguidas.
 */
import { buscarOpciones, opcionPorId } from "./opciones";

// ------------------------------------------------------------- utilidades

function idOpcion(tipo, fuerza) {
  const encontrada = buscarOpciones({ texto: tipo, limite: 1600 }).find(
    (opcion) => opcion.tipo === tipo && Math.abs((opcion.params?.fuerza ?? 1) - fuerza) < 0.13,
  );
  return encontrada?.id ?? null;
}

const ultimasEleccion = new Map();

function elegir(banco, clave) {
  if (!banco.length) return "";
  if (banco.length === 1) return banco[0];
  const anterior = ultimasEleccion.get(clave);
  let indice = Math.floor(Math.random() * banco.length);
  if (banco[indice] === anterior) indice = (indice + 1) % banco.length;
  ultimasEleccion.set(clave, banco[indice]);
  return banco[indice];
}

function candidata(aleatorio) {
  return aleatorio ? 1 : 0;
}

// ------------------------------------------------ 1 · analizador semántico

const TEMATICAS = [
  { id: "lava", nombre: "volcánica", regex: /lava|volc|fuego|infierno|magma|demon/, colores: [0xd94f2b, 0xff7a3c, 0xff5722], trampa: true },
  { id: "hielo", nombre: "helada", regex: /hielo|nieve|invierno|glaciar|polar|escarcha/, colores: [0x9bd9f2, 0xe8f7ff, 0x40e0d0], resbaladizo: true },
  { id: "espacio", nombre: "espacial", regex: /espacio|luna|galaxia|estrell|cosmi|planeta|ali[ée]n/, colores: [0xc77dff, 0x6bc5ff, 0x3b2a7a], reboteAlto: true },
  { id: "selva", nombre: "de selva", regex: /selva|bosque|jungla|[áa]rbol|naturaleza|templo/, colores: [0x8fd16f, 0xa0784a, 0x2e7d32], deco: "selva" },
  { id: "medieval", nombre: "medieval", regex: /castillo|medieval|fortaleza|muralla|reino|drag[óo]n/, colores: [0x94a3b8, 0x64748b, 0x475569] },
  { id: "ciudad", nombre: "urbana", regex: /ciudad|edifici|rascacielo|urban|apartamento|calle/, colores: [0x64748b, 0x94a3b8, 0xffd93d] },
  { id: "neon", nombre: "neón", regex: /ne[oó]n|futurist|cyber|robot|l[áa]ser|vaporwave/, colores: [0xff36c7, 0x36f0ff, 0x1b0033] },
];

const DIFICULTADES = [
  { id: "imposible", regex: /imposible|infierno/, sep: 4.6, ancho: 1, sube: 2.1, trampas: 0.55 },
  { id: "extremo", regex: /extremo|brutal|mortal|kamikaze/, sep: 4.2, ancho: 1.2, sube: 1.8, trampas: 0.4 },
  { id: "dificil", regex: /dif[ií]cil|hard|duro|reto/, sep: 3.6, ancho: 1.5, sube: 1.5, trampas: 0.25 },
  { id: "normal", regex: /normal|medio/, sep: 3, ancho: 2, sube: 1.2, trampas: 0.1 },
  { id: "facil", regex: /f[áa]cil|easy|sencillo|para ni[ñn]os/, sep: 2.4, ancho: 3, sube: 0.8, trampas: 0 },
];

const ACCIONES = [
  { id: "limpiar", regex: /borra todo|limpia(el mapa|r)?|vaci[ae]( el mapa)?|elimina todo|empezar de cero|desde cero/ },
  { id: "agregarAlFinal", regex: /agrega al final|a[ñn]ade al final|extiende|contin[uú]a (el mapa|el recorrido|la pista)/ },
  { id: "masDificil", regex: /hazlo m[áa]s dif[ií]cil|m[áa]s dif[ií]cil|sube la dificultad/ },
  { id: "masFacil", regex: /hazlo m[áa]s f[áa]cil|m[áa]s f[áa]cil|baja la dificultad/ },
  { id: "checkpoint", regex: /checkpoint|punto de control|bandera de guardado/ },
  { id: "trampolinGigante", regex: /trampol[ií]n gigante|mega trampol[ií]n|trampol[ií]n enorme/ },
  { id: "spawn", regex: /crea (un )?spawn|punto de (aparici[óo]n|spawn)|pon (un )?spawn/ },
];

/** Diccionario gigante: 16 familias con más de 130 palabras clave repartidas. */
const ESTRUCTURAS = [
  { id: "piscina", regex: /piscina|alberca|nadad|chapote|estanque|lago|balneario|clavados/, emoji: "🏊" },
  { id: "isla", regex: /isla|flotante|archipi[eé]lago|en el cielo|cielo|volador/, emoji: "🏝️" },
  { id: "parque", regex: /parque|jard[ií]n|plaza|bancas?|zona verde|zool[oó]gico|acuario|patio|p[ií]nic/, emoji: "🌳" },
  { id: "casa", regex: /casa|hogar|caba[ñn]a|choza|vivienda|rancho|granja|granero|bungal[oó]|d[uú]plex|techo|puerta/, emoji: "🏠" },
  { id: "torre", regex: /torre|tower|infinit|hell|vertical|hacia arriba|monta[ñn]a|escalada|escalera infinita|cima/, emoji: "🗼" },
  { id: "puente", regex: /puente|cruzar|cruce|atravesar|garganta|desfiladero|r[íi]o|abismo|precipicio/, emoji: "🌉" },
  { id: "arena", regex: /arena|pvp|pelea|combate|batalla|battle|duelo|estadio|cancha|gimnasio|gym|ring|gladiador|boxeo/, emoji: "⚔️" },
  { id: "laberinto", regex: /laberinto|maze|callejones|cripta|b[uú]nker|bunker/, emoji: "🌀" },
  { id: "ciudad", regex: /ciudad|edifici|rascacielos|metr[oó]poli|urban|apartamento|hospital|escuela|colegio|museo|biblioteca|hotel|restaurante|cafeter[ií]a|tienda|supermercado|mercado|aeropuerto|estaci[oó]n|f[áa]brica|gasolinera|puerto/, emoji: "🏙️" },
  { id: "castillo", regex: /castillo|fortaleza|muralla|palacio|templo|pir[áa]mide|catedral|iglesia|reino|drag[oó]n\b|mansi[oó]n/, emoji: "🏰" },
  { id: "pista", regex: /pista|carrera|kart|race|resbalad|tobog[áa]n|derrape|esqu[ií]|speedrun|velocidad/, emoji: "🏁" },
  { id: "espiral", regex: /espiral|spiral|caracol|tornante/, emoji: "🌀" },
  { id: "zigzag", regex: /zig\s*-?\s*zag|serpiente|en\s*z/, emoji: "🐍" },
  { id: "trampolines", regex: /trampol|rebote|bouncy|saltarines|brinco/, emoji: "🦘" },
  { id: "historia", regex: /historia|pasillo|narrativ|mazmorra|dungeon|misi[oó]n|rpg|calabozo|cueva|mina|subterr[áa]neo/, emoji: "📜" },
  { id: "obby", regex: /obby|parkour|saltos|recorrido|obst[áa]culo|etapa|curso|tutoria|tutorial/, emoji: "🟩" },
];

const MODOS_TEXTO = [
  { id: "actions", regex: /arena|pvp|pelea|combate|batalla|lucha|duelo/ },
  { id: "historia", regex: /historia|narrativ|mazmorra|dungeon|cuento/ },
  { id: "rpg", regex: /rpg|misi[óo]n|nivel de rol|mazmorra rpg/ },
  { id: "single", regex: /solo|single|un jugador/ },
  { id: "obby", regex: /obby|parkour|saltos|etapa/ },
];

function cantidadDe(texto, claves) {
  const directa = texto.match(new RegExp(`(\\d+)\\s*${claves}`));
  if (directa) return Number(directa[1]);
  const invertida = texto.match(new RegExp(`${claves}s?\\s*(?:de\\s*)?(\\d+)`));
  if (invertida) return Number(invertida[1]);
  return null;
}

export function analizar(prompt) {
  const texto = prompt.toLowerCase();
  const etapas = cantidadDe(texto, "(etapa|paso|nivel|tramo|plataforma|bloque|salto)") ?? cantidadDe(texto, "(piso|pisos|torre|escalones)") ?? cantidadDe(texto, "(sala|habitaci|edificio|celda|muro|moneda|calle)") ?? Number(texto.match(/\b(\d{1,3})\b/)?.[1]);
  const dificultad = DIFICULTADES.find((d) => d.regex.test(texto)) ?? null;
  const tematica = TEMATICAS.find((t) => t.regex.test(texto)) ?? null;
  const acciones = ACCIONES.filter((a) => a.regex.test(texto)).map((a) => a.id);
  const estructura = ESTRUCTURAS.find((e) => e.regex.test(texto)) ?? null;
  const modo = MODOS_TEXTO.find((m) => m.regex.test(texto))?.id ?? null;
  return { texto, etapas, dificultad, tematica, acciones, estructura, modo };
}

// ---------------------------------------------- 2 · generadores (piezas 3D)

function baseComun() {
  return { bloques: [], poner(dato) { this.bloques.push(dato); return dato; } };
}

function spawnAl(bloques, x = 0, z = 0) {
  bloques.push({ tipo: "spawn", x, y: 0.15, z, rotY: 0 });
}

function plataforma(b, x, y, z, { sx = 2, sy = 0.5, sz = 2, rotY = 0, color = 0x8fd16f, opcion = null, forma = "cubo" } = {}) {
  return b.poner({ forma, x, y, z, sx, sy, sz, rotY, color, opcion });
}

function monedaEn(b, x, y, z) {
  b.poner({ forma: "esfera", x, y, z, sx: 0.8, sy: 0.8, sz: 0.8, color: 0xf5b920, opcion: idOpcion("moneda", 1) });
}

function cofreEn(b, x, y, z) {
  b.poner({ x, y, z, sx: 1.2, sy: 1, sz: 1, color: 0xf5b920, opcion: idOpcion("cofre", 1) });
}

function metaEn(b, x, y, z) {
  b.poner({ x, y: y + 0.3, z, sx: 3, sy: 0.3, sz: 3, color: 0xffffff, opcion: idOpcion("meta", 1) });
  b.poner({ x, y: y + 1.8, z, sx: 0.3, sy: 3, sz: 0.3, color: 0xd0d0d0 });
  b.poner({ x: x + 0.9, y: y + 3, z, sx: 1.5, sy: 1, sz: 0.1, color: 0xff5722 });
}

function decoracionSelva(b, x, y, z, aleatorio) {
  if (!aleatorio) return;
  const alto = 2 + Math.round(Math.random() * 2);
  b.poner({ x, y: y + alto / 2, z, sx: 0.6, sy: alto, sz: 0.6, color: 0xa0784a });
  b.poner({ x, y: y + alto + 0.8, z, sx: 2.6, sy: 1.4, sz: 2.6, color: 0x2e7d32 });
}

/** Plataformas de un obby: cada etapa puede llevar trampa, moneda o checkpoint. */
function etapaObby(b, x, y, z, dif, tema, indice, rotY = 0) {
  const ancho = dif.ancho;
  const color = tema?.colores?.[indice % tema.colores.length] ?? 0x8fd16f;
  plataforma(b, x, y, z, { sx: ancho, sy: 0.5, sz: ancho, rotY, color });

  if (dif.trampas > 0 && Math.random() < dif.trampas) {
    plataforma(b, x + (rotY ? 0 : 0), y - 1.2, z + 2.5, { sx: 2.5, sy: 0.4, sz: 2.5, color: 0xff5722, opcion: idOpcion("lava", 1) });
  }
  if (indice > 0 && indice % 5 === 0) {
    plataforma(b, x, y + 0.3, z, { sx: 1.2, sy: 1.1, sz: 1.2, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
  }
  if (Math.random() < 0.22) monedaEn(b, x, y + 1.1, z);
  if (tema?.deco === "selva" && Math.random() < 0.25) decoracionSelva(b, x + ancho, y, z, true);
  if (tema?.reboteAlto && indice % 6 === 3) {
    plataforma(b, x + 2, y, z, { sx: 2, sy: 0.5, sz: 2, color: 0xffd93d, opcion: idOpcion("rebote", 2.4) });
  }
  if (tema?.resbaladizo && indice % 4 === 2) {
    plataforma(b, x + 1.5, y, z, { sx: 2, sy: 0.5, sz: 2, color: 0x9bd9f2, opcion: idOpcion("velocidad", 1.5) });
  }
}

function obbyLineal(n, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques);
  let x = 0;
  let y = 0.5;
  for (let i = 0; i < n; i++) {
    x += dif.sep;
    y += dif.sube * (i % 3 === 2 ? 1 : 0.4);
    etapaObby(b, x, y, 0, dif, tema, i);
  }
  metaEn(b, x + dif.sep, y + dif.sube, 0);
  return b.bloques;
}

function obbyZigzag(n, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques);
  let x = 0;
  let y = 0.5;
  let z = 0;
  let lado = 1;
  for (let i = 0; i < n; i++) {
    if (i % 3 === 2) {
      z += lado * dif.sep;
      lado *= -1;
      etapaObby(b, x, y, z, dif, tema, i, Math.PI / 2);
    } else {
      x += dif.sep;
      y += dif.sube * 0.5;
      etapaObby(b, x, y, z, dif, tema, i);
    }
  }
  metaEn(b, x + dif.sep, y + dif.sube, z);
  return b.bloques;
}

function espiralAscendente(n, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques);
  const radio = 7;
  const vueltas = Math.max(1.5, n / 8);
  let y = 0.5;
  for (let i = 1; i <= n; i++) {
    const angulo = (i / n) * vueltas * Math.PI * 2;
    const x = Math.cos(angulo) * radio;
    const z = Math.sin(angulo) * radio;
    y += dif.sube * 0.55;
    etapaObby(b, x, y, z, dif, tema, i, -angulo + Math.PI / 2);
  }
  metaEn(b, 0, y + dif.sube * 0.6, 0);
  b.poner({ forma: "cilindro", x: 0, y: y / 2, z: 0, sx: 1.4, sy: y, sz: 1.4, color: 0x64748b });
  return b.bloques;
}

function torreInfinita(pisos, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques, 0, 6);
  const radio = 4.5;
  let y = 0.4;
  for (let p = 0; p < pisos; p++) {
    const anguloBase = p * (Math.PI / 2);
    for (let k = 0; k < 4; k++) {
      const angulo = anguloBase + k * (Math.PI / 2);
      const x = Math.cos(angulo) * radio;
      const z = Math.sin(angulo) * radio;
      y += dif.sube * 0.5;
      const color = tema?.colores?.[(p + k) % tema.colores.length] ?? 0x94a3b8;
      plataforma(b, x, y, z, { sx: 2.2, sy: 0.4, sz: 2.2, rotY: -angulo + Math.PI / 2, color });
      if (p > 0 && p % 5 === 0 && k === 0) plataforma(b, x, y + 0.3, z, { sx: 1, sy: 1, sz: 1, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
    }
    const anguloMuro = anguloBase + Math.PI / 4;
    b.poner({ x: Math.cos(anguloMuro) * (radio + 2.4), y: y - 1, z: Math.sin(anguloMuro) * (radio + 2.4), sx: 0.4, sy: 3, sz: 4, rotY: -anguloMuro, color: tema?.colores?.[2] ?? 0x475569 });
    if (p % 4 === 2) monedaEn(b, 0, y + 0.8, 0);
  }
  metaEn(b, 0, y + dif.sube * 0.5, 0);
  for (let base = 0; base < y; base += 20) {
    const tramo = Math.min(20, y - base);
    b.poner({ forma: "cilindro", x: 0, y: base + tramo / 2, z: 0, sx: 1.6, sy: tramo, sz: 1.6, color: 0x475569 });
  }
  return b.bloques;
}

function puenteSobreLava(n, dif, tema) {
  const b = baseComun();
  const largo = Math.min(40, Math.max(10, n));
  const colorPiso = 0xff5722;
  spawnAl(b.bloques, 0, 0);
  plataforma(b, 0, 0.25, 0, { sx: 5, sy: 0.5, sz: 6, color: 0x8fd16f });

  for (let i = -1; i <= 1; i += 2) {
    for (let x = 4; x <= largo + 4; x += 6) {
      plataforma(b, x, 0.25, i * 7, { sx: 3, sy: 0.4, sz: 3, color: colorPiso, opcion: idOpcion("lava", 1) });
    }
  }

  let x = 3;
  for (let i = 0; i < Math.ceil(largo / 2.5); i++) {
    x += 2.5;
    const roto = i > 1 && i % 4 === 3;
    if (!roto) {
      plataforma(b, x, 1.6, 0, { sx: 1.6, sy: 0.4, sz: 1.8, color: 0xa0784a });
      if (i % 3 === 2) plataforma(b, x, 1.6, 0, { sx: 1.2, sy: 0.3, sz: 1.2, color: 0xffd93d, opcion: idOpcion("rebote", 1.75) });
    }
    if (i % 5 === 4) plataforma(b, x, 1.9, 0, { sx: 1, sy: 1, sz: 1, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
    if (i % 4 === 1) monedaEn(b, x, 2.6, 0);
  }

  plataforma(b, x + 3, 0.25, 0, { sx: 5, sy: 0.5, sz: 6, color: 0x8fd16f });
  metaEn(b, x + 3, 0.5, 0);
  return b.bloques;
}

function arenaPvP(lado, dif, tema) {
  const b = baseComun();
  const mitad = Math.min(10, Math.max(5, lado));
  const muro = tema?.colores?.[2] ?? 0x475569;
  const piso = tema?.colores?.[0] ?? 0x94a3b8;

  plataforma(b, 0, 0.25, 0, { sx: mitad * 2, sy: 0.5, sz: mitad * 2, color: piso });
  for (const s of [-1, 1]) {
    plataforma(b, 0, 1.5, s * mitad, { sx: mitad * 2 + 1, sy: 3, sz: 0.6, color: muro });
    plataforma(b, s * mitad, 1.5, 0, { sx: 0.6, sy: 3, sz: mitad * 2 + 1, color: muro });
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * (mitad - 2.5);
      const cz = sz * (mitad - 2.5);
      for (let h = 1; h <= 4; h++) {
        plataforma(b, cx, h * 1.2, cz, { sx: 3 - h * 0.4, sy: 0.4, sz: 3 - h * 0.4, color: muro });
      }
      plataforma(b, cx, 5.2, cz, { sx: 3, sy: 0.4, sz: 3, color: tema?.colores?.[1] ?? 0xffd93d });
      plataforma(b, cx * 0.55, 0.9, cz * 0.55, { sx: 2, sy: 0.4, sz: 2, rotY: Math.PI / 4, color: 0xa0784a, opcion: idOpcion("salto", 1) });
      plataforma(b, sx * (mitad - 4), 0.55, 0, { sx: 2, sy: 0.3, sz: 2, color: 0x36f0ff, opcion: idOpcion("velocidad", 1.6) });
      b.poner({ x: sx * 2, y: 1, z: sz * 2, sx: 1, sy: 1, sz: 1, color: 0xff6b6b, opcion: idOpcion("curar", 1) });
    }
  }

  plataforma(b, 0, 0.9, 0, { sx: 2, sy: 0.4, sz: 2, color: 0xffd93d, opcion: idOpcion("rebote", 1.9) });
  monedaEn(b, 0, 2.2, 0);
  b.poner({ forma: "esfera", x: 1.5, y: 1.4, z: -1.5, sx: 0.8, sy: 0.8, sz: 0.8, color: 0xc77dff, opcion: idOpcion("gema", 1) });
  cofreEn(b, -2.5, 0.9, 2.5);
  spawnAl(b.bloques, 0, mitad - 3.5);
  return b.bloques;
}

function castillo(pisos, dif, tema) {
  const b = baseComun();
  const ancho = 9;
  const fondo = 7;
  const piedra = tema?.colores?.[0] ?? 0x94a3b8;
  const piedraOscura = tema?.colores?.[2] ?? 0x475569;
  spawnAl(b.bloques, 0, fondo + 3);

  plataforma(b, 0, 0.25, 0, { sx: ancho * 2 + 2, sy: 0.5, sz: fondo * 2 + 2, color: 0x5b6b52 });
  const altura = Math.max(3, Math.min(6, pisos + 2));
  for (let h = 1; h <= altura; h++) {
    const y = h * 1.4;
    for (const s of [-1, 1]) {
      plataforma(b, 0, y, s * fondo, { sx: ancho * 2, sy: 1.4, sz: 0.5, color: piedra });
      if (h < altura || true) plataforma(b, s * ancho, y, 0, { sx: 0.5, sy: 1.4, sz: fondo * 2, color: piedra });
    }
  }

  for (const s of [-1, 1]) {
    plataforma(b, s * 4, 2.8, fondo, { sx: 5, sy: 1.4, sz: 0.5, color: piedraOscura });
  }
  plataforma(b, 0, 4.5, fondo, { sx: 0.8, sy: 3, sz: 0.8, color: piedraOscura });

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.poner({ forma: "cilindro", x: sx * ancho, y: (altura * 1.4) / 2, z: sz * fondo, sx: 1.6, sy: altura * 1.4 + 2.5, sz: 1.6, color: piedraOscura });
    }
  }

  let y = 0.6;
  let z = fondo - 2;
  for (let p = 0; p < altura * 2; p++) {
    plataforma(b, 0, y, z, { sx: 1.6, sy: 0.3, sz: 1.2, color: 0xa0784a });
    y += 0.65;
    z -= 1.2;
  }
  plataforma(b, 0, altura * 1.4 + 0.3, 0, { sx: ancho * 2, sy: 0.4, sz: fondo * 2, color: piedra });
  metaEn(b, 0, altura * 1.4 + 0.6, 0);
  cofreEn(b, ancho - 2, 0.9, -fondo + 2);
  monedaEn(b, -ancho + 2, 1.2, -fondo + 2);
  return b.bloques;
}

function laberinto(celdas, dif, tema) {
  const b = baseComun();
  const lado = Math.min(8, Math.max(3, celdas));
  const celda = 2.4;
  const mitad = (lado * celda) / 2;
  const muro = tema?.colores?.[0] ?? 0x94a3b8;
  spawnAl(b.bloques, -mitad - 1.5, 0);

  plataforma(b, 0, 0.25, 0, { sx: Math.min(20, lado * celda + 6), sy: 0.5, sz: lado * celda + 2, color: tema?.colores?.[2] ?? 0x3b4a5a });
  if (lado * celda + 6 > 20) {
    plataforma(b, 12, 0.25, 0, { sx: lado * celda + 6 - 20, sy: 0.5, sz: lado * celda + 2, color: tema?.colores?.[2] ?? 0x3b4a5a });
  }

  for (let fila = 0; fila <= lado; fila++) {
    for (let col = 0; col < lado; col++) {
      const x = -mitad + col * celda + celda / 2;
      const z = -mitad + fila * celda;
      const hueco = (fila + col) % 3 !== 0 && (fila * 7 + col * 3) % 5 !== 0;
      if (hueco || fila === 0 || fila === lado) {
        plataforma(b, x, 1.4, z, { sx: celda, sy: 2.8, sz: 0.4, color: muro });
      }
    }
  }
  for (let col = 0; col <= lado; col++) {
    for (let fila = 0; fila < lado; fila++) {
      const z = -mitad + fila * celda + celda / 2;
      const x = -mitad + col * celda;
      const hueco = (col + fila) % 3 !== 1 && (col * 5 + fila * 2) % 4 !== 1;
      if (hueco || col === 0) {
        plataforma(b, x, 1.4, z, { sx: 0.4, sy: 2.8, sz: celda, color: muro });
      }
    }
  }

  for (let i = 0; i < lado * 2; i++) {
    const x = -mitad + 1 + ((i * 5) % (lado * celda - 2));
    const z = -mitad + 1 + ((i * 7) % (lado * celda - 2));
    monedaEn(b, x, 1.2, z);
  }
  cofreEn(b, mitad - 2, 0.9, -mitad + 2);
  b.poner({ forma: "esfera", x: mitad - 4, y: 1.5, z: mitad - 4, sx: 0.8, sy: 0.8, sz: 0.8, color: 0xc77dff, opcion: idOpcion("gema", 1) });
  plataforma(b, -mitad + celda, 1.2, -mitad + celda, { sx: 1.2, sy: 1, sz: 1.2, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
  metaEn(b, mitad + 1.5, 0.5, 0);
  return b.bloques;
}

function ciudad(edificios, dif, tema) {
  const b = baseComun();
  const total = Math.min(8, Math.max(3, edificios));
  const muro = tema?.colores?.[0] ?? 0x64748b;
  spawnAl(b.bloques, 0, 8);

  plataforma(b, 0, 0.25, 0, { sx: 20, sy: 0.5, sz: 20, color: 0x2b3444 });

  for (let i = 0; i < total; i++) {
    const x = -8 + (i % 4) * 5.4;
    const z = i < 4 ? -5 : 2;
    const alto = 5 + ((i * 3) % 8);
    const ancho = 3.6;
    for (let h = 1; h <= alto; h++) {
      const y = h * 1.3;
      for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const esPuerta = h === 1 && dx === 0 && dz === 1 && i % 2 === 0;
        if (esPuerta) continue;
        plataforma(b, x + dx * (ancho / 2), y, z + dz * (ancho / 2), { sx: dx ? 0.3 : ancho, sy: 1.3, sz: dz ? 0.3 : ancho, color: muro });
      }
      if (h % 4 === 0) plataforma(b, x, y - 0.6, z, { sx: ancho - 0.4, sy: 0.3, sz: ancho - 0.4, color: tema?.colores?.[1] ?? 0x94a3b8 });
    }
    plataforma(b, x, alto * 1.3 + 0.2, z, { sx: ancho, sy: 0.3, sz: ancho, color: tema?.colores?.[2] ?? 0xffd93d });
    if (i % 2 === 0) cofreEn(b, x, alto * 1.3 + 1, z);
    else monedaEn(b, x, alto * 1.3 + 1.2, z);
    b.poner({ x: x + ancho / 2 + 0.8, y: 2.2, z, sx: 0.25, sy: 4, sz: 0.25, color: 0x94a3b8 });
  }

  metaEn(b, 8, 0.5, 8);
  return b.bloques;
}

function cursoTrampolines(n, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques);
  const fuerza = [1.75, 2, 2.2, 2.5];
  let x = 0;
  let y = 0.5;
  for (let i = 0; i < n; i++) {
    x += dif.sep + 1.5;
    y += 1.2 + (tema?.reboteAlto ? 0.6 : 0);
    plataforma(b, x, y, 0, { sx: 2, sy: 0.5, sz: 2, color: 0xffd93d, opcion: idOpcion("rebote", fuerza[i % fuerza.length]) });
    plataforma(b, x + 2.2, y + 1.4, 0, { sx: dif.ancho + 0.6, sy: 0.5, sz: dif.ancho + 0.6, color: tema?.colores?.[i % 3] ?? 0x8fd16f });
    if (i % 5 === 4) plataforma(b, x + 2.2, y + 1.8, 0, { sx: 1, sy: 1, sz: 1, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
    if (i % 3 === 1) monedaEn(b, x + 2.2, y + 2.3, 0);
  }
  metaEn(b, x + 5, y + 2.4, 0);
  return b.bloques;
}

function pistaResbaladiza(n, dif, tema) {
  const b = baseComun();
  const largo = Math.min(20, Math.max(8, n));
  spawnAl(b.bloques, -largo / 2 - 2, 0);
  const hielo = 0x9bd9f2;

  const segmentos = Math.ceil((largo * 2) / 20);
  const pasoPiso = (largo * 2) / segmentos;
  for (let s = 0; s < segmentos; s++) {
    plataforma(b, -largo + pasoPiso * (s + 0.5), 0.3, 0, { sx: pasoPiso, sy: 0.6, sz: 5, color: hielo, opcion: idOpcion("hielo", 1) });
  }
  for (let i = -1; i <= 1; i += 2) {
    for (let x = -largo; x <= largo; x += 4) {
      plataforma(b, x, 1.4, i * 3.2, { sx: 4, sy: 1.4, sz: 0.4, color: tema?.colores?.[2] ?? 0x40e0d0 });
    }
  }
  for (let x = -largo + 3; x < largo; x += 5) {
    plataforma(b, x, 0.9, 0, { sx: 2, sy: 0.3, sz: 2, color: 0x36f0ff, opcion: idOpcion("velocidad", 1.8) });
    monedaEn(b, x + 2, 1.4, 0);
  }
  plataforma(b, largo - 2, 1, 0, { sx: 1.2, sy: 1, sz: 1.2, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
  metaEn(b, largo + 1, 0.6, 0);
  return b.bloques;
}

function pasilloHistoria(salas, dif, tema) {
  const b = baseComun();
  const total = Math.min(6, Math.max(2, salas));
  const muro = tema?.colores?.[0] ?? 0x6b5a3e;
  spawnAl(b.bloques, 0, 4);

  let z = 0;
  for (let s = 0; s < total; s++) {
    plataforma(b, 0, 0.25, z, { sx: 10, sy: 0.5, sz: 8, color: 0x4a3b2a });
    for (const sx of [-1, 1]) {
      plataforma(b, sx * 5, 1.6, z, { sx: 0.5, sy: 3, sz: 8, color: muro });
      plataforma(b, sx * 3.6, 2.2, z - 2, { sx: 0.5, sy: 4.4, sz: 0.5, color: muro });
    }
    plataforma(b, 0, 3.4, z - 4, { sx: 10, sy: 0.4, sz: 0.5, color: muro });

    cofreEn(b, -3.4, 0.9, z - 1);
    plataforma(b, 3.4, 0.9, z - 1, { sx: 1.2, sy: 1, sz: 1.2, color: 0xff6b6b, opcion: idOpcion("curar", 1) });
    if (s % 2 === 1) {
      plataforma(b, 0, 0.8, z - 2, { sx: 1.2, sy: 1, sz: 1.2, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) });
    }
    b.poner({ forma: "cilindro", x: -4.2, y: 2.6, z: z + 3.4, sx: 0.5, sy: 4.4, sz: 0.5, color: muro });
    b.poner({ forma: "cilindro", x: 4.2, y: 2.6, z: z + 3.4, sx: 0.5, sy: 4.4, sz: 0.5, color: muro });

    plataforma(b, 0, 0.6, z - 4.6, { sx: 2.4, sy: 0.5, sz: 1.2, color: 0xa0784a, opcion: idOpcion("salto", 1) });
    z -= 9;
  }

  plataforma(b, 0, 0.25, z, { sx: 10, sy: 0.5, sz: 5, color: 0x4a3b2a });
  metaEn(b, 0, 0.5, z - 1);
  return b.bloques;
}

// -------------------------------------------- 3 · personalidad conversacional

const SALUDOS = [
  "¡Hola! 🤖 Soy tu Mega-Cerebro Arquitecto 3D. Pídeme por ejemplo: «obby de lava con 20 etapas imposible», «torre infinita de 12 pisos», «arena PvP con niebla», «castillo con torres», «puente sobre lava difícil» o «laberinto con monedas». ¡Construyo al instante y gratis en la Beta!",
  "¡Hey! 👋 Soy el arquitecto 3D del estudio. Pruébame con «espiral ascendente de 25 etapas extremo», «ciudad con 6 edificios entrables», «pista de hielo resbaladiza», «curso de trampolines gigantes» o «mazmorra RPG de 4 salas». También entiendo «borra todo», «agrega al final» o «pon un checkpoint».",
  "¡Qué gusto verte! 🏗️ Diseño mapas completos desde tu texto: dime «obby zig-zag de hielo con 15 etapas», «arena de combate extrema», «castillo medieval», «torre imposible de 20 pisos» o «pasillo de historia con cofres». Cada pieza la construyo aquí mismo, sin depender de ningún servidor.",
  "¡Aquí el Mega-Cerebro Arquitecto! 🧠 Dime temática (lava, hielo, espacio, selva, medieval, ciudad o neón), dificultad (fácil a imposible) y cantidad («20 etapas»), y te armo el mapa. Ejemplos: «obby de neón con 30 etapas», «laberinto medieval», «arena con torres de francotirador».",
  "¡Listo para construir! 🛠️ También sé de casas con techo y puerta, parques con árboles y bancas, piscinas con trampolín e islas flotantes. Prueba: «piscina con tobogán azul», «parque con 8 árboles», «casa de 2 pisos» o «isla flotante de 8 saltos».",
  "¡Hola, creador! 🎮 Si no sabes qué pedir, di «sorpréndeme»: combino plataformas, rampas y trampolines según tus palabras. Y si ya tienes un mapa, dime «quita la lava», «hazlo más grande» o «píntalo de azul» y lo edito.",
];

const DESPEDIDAS = [
  "¡Hasta luego! 🎮 Cuando vuelvas, tu mapa te espera en el editor.",
  "¡Nos vemos! 👋 Recuerda pulsar ▶ PRUEBA para probar lo construido.",
];

const GRACIAS = [
  "¡Con gusto! 🧱 Si quieres más, pídeme otra estructura o «agrega al final».",
  "¡De nada! ⭐ ¿Te animas a un «hazlo más difícil»? Solo dímelo con la dificultad que quieras.",
  "¡Para eso estoy! 😄 Guarda tu mapa con 🗺️ y publícalo con 🚀 para que otros lo jueguen en el lobby.",
  "¡Un placer construir contigo! 🏗️ ¿Otra ronda? «isla flotante», «piscina azul» o «torre imposible de 20 pisos».",
];

const CONSEJOS_MODO = {
  obby: [
    "Consejo: pon checkpoints cada 5 etapas para que nadie pierda el progreso.",
    "Consejo: alterna saltos largos con trampolines para dar ritmo al recorrido.",
    "Consejo: en dificultad imposible, usa plataformas de 1×1 y lava siempre visible debajo.",
    "Consejo: la meta brillante al final motiva a terminar el recorrido completo.",
    "Consejo: 3 segundos de pausa visual (árbol, roca o moneda) antes de cada salto difícil ayudan al ritmo.",
  ],
  actions: [
    "Consejo: la simetría hace que ningún equipo empiece con ventaja.",
    "Consejo: torres en las esquinas + zonas de velocidad en el centro = partidas dinámicas.",
    "Consejo: deja botiquines cerca de las coberturas para que las peleas duren más.",
  ],
  historia: [
    "Consejo: una sala por capítulo; usa cofres y checkpoints como hitos de la trama.",
    "Consejo: pasillos estrechos generan misterio; salas amplias, calma.",
    "Consejo: ilumina el final del pasillo para guiar la mirada del jugador.",
  ],
  rpg: [
    "Consejo: mezcla salas de combate con salas de tesoro para equilibrar riesgo y recompensa.",
    "Consejo: las puertas dentro de edificios crean sensación de progresión.",
  ],
  single: [
    "Consejo: en mapas en solitario, el ritmo lo manda el jugador; añade atajos opcionales.",
  ],
};

const APERTURAS = {
  obby: ["¡Obby listo! 🟩", "¡Recorrido construido! 🏗️", "¡Parkur montado! 🦘", "¡Circuito de saltos terminado! ⭐"],
  torre: ["¡Torre levantada! 🗼", "¡Torre infinita lista para conquistar! 🏰", "¡Verticalidad asegurada! 🧱"],
  arena: ["¡Arena de combate lista! ⚔️", "¡Campo de batalla simétrico montado! 🛡️", "¡PvP preparado! 🥊"],
  castillo: ["¡Fortaleza levantada! 🏰", "¡Castillo con muros y torres construido! 👑", "¡Edad Media instalada! 🗡️"],
  laberinto: ["¡Laberinto trazado! 🌀", "¡Callejones listos para perderse! 🧭"],
  ciudad: ["¡Ciudad levantada! 🏙️", "¡Bloques urbanos construidos! 🏢"],
  puente: ["¡Puente tendido sobre la lava! 🌉", "¡Cruce peligroso construido! 🔥"],
  pista: ["¡Pista resbaladiza encerada! 🏁", "¡Circuito de derrapes listo! 🧊"],
  trampolines: ["¡Curso de trampolines inflado! 🦘", "¡Rebotes instalados! 🤸"],
  historia: ["¡Capítulo construido! 📜", "¡Mazmorra narrativa lista! 🗝️"],
  espiral: ["¡Espiral ascendente enrollada! 🌀", "¡Torna-torna montado! 🐚"],
  zigzag: ["¡Zig-zag serpenteante listo! 🐍", "¡Recorrido en Z montado! ⚡"],
  casa: ["¡Hogar construido! 🏠", "¡Casa con techo y puerta lista! 🏡", "¡Bienvenido a tu nueva casa! 🔑"],
  parque: ["¡Parque verde listo! 🌳", "¡Zona de descanso construida! 🪑"],
  piscina: ["¡Piscina llenada! 🏊", "¡Agua lista para el chapuzón! 💦"],
  isla: ["¡Isla flotante en el cielo! 🏝️", "¡Archipiélago suspendido listo! ☁️"],
};

const CIERRES = [
  "Pulsa ▶ PRUEBA para probarlo con tu avatar de Legion. 🎮",
  "Dale a ▶ PRUEBA y recórrelo tú mismo. 🕹️",
  "Pruébalo con ▶ PRUEBA; si algo no convence, dímelo y lo ajusto. 🔧",
  "Usa la tecla E para editar rápido cualquier pieza sin clics. ✨",
];

// --------------------------------------------- 2b · edición del mapa actual

const OBJETIVOS = [
  { id: "trampas", regex: /trampas?|peligros?|lava|pinchos/, tipos: ["lava", "danio"] },
  { id: "trampolines", regex: /trampolines?|rebotes?/, tipos: ["rebote"] },
  { id: "monedas", regex: /monedas?|gemas?|cr[eé]ditos?|cofres?|bot[ií]n/, tipos: ["moneda", "gema", "credito", "cofre"] },
  { id: "checkpoints", regex: /checkpoints?|chequeos?/, tipos: ["checkpoint"] },
  { id: "meta", regex: /meta|bandera|final/, tipos: ["meta"] },
  { id: "hielo", regex: /hielo|resbaladizas?|pista/, tipos: ["hielo"] },
  { id: "velocidad", regex: /zonas? de velocidad|turbo|velocidad/, tipos: ["velocidad"] },
  { id: "curacion", regex: /botiquines?|curaci[óo]n|vidas?/, tipos: ["curar"] },
  { id: "todo", regex: /plataformas?|bloques?|piezas?|etapas?|todo|el mapa|el recorrido/, tipos: ["__todas"] },
];

const CONVERSIONES = [
  { regex: /lava|fuego|volc[áa]n/, tipo: "lava", fuerza: 1, color: 0xff5722, nombre: "lava" },
  { regex: /hielo|nieve|resbaladiz/, tipo: "hielo", fuerza: 1, color: 0x9bd9f2, nombre: "hielo" },
  { regex: /trampol[ií]n|rebote/, tipo: "rebote", fuerza: 1.75, color: 0xffd93d, nombre: "trampolín" },
  { regex: /monedas?/, tipo: "moneda", fuerza: 1, color: 0xf5b920, nombre: "moneda" },
  { regex: /gemas?/, tipo: "gema", fuerza: 1, color: 0xc77dff, nombre: "gema" },
  { regex: /checkpoint|chequeo/, tipo: "checkpoint", fuerza: 1, color: 0x40e0d0, nombre: "checkpoint" },
  { regex: /velocidad|turbo/, tipo: "velocidad", fuerza: 1.5, color: 0x36f0ff, nombre: "velocidad" },
  { regex: /botiqu[ií]n|curaci[óo]n/, tipo: "curar", fuerza: 1, color: 0xff6b6b, nombre: "curación" },
  { regex: /cofre/, tipo: "cofre", fuerza: 1, color: 0xf5b920, nombre: "cofre" },
];

const COLORES_EDICION = {
  rojo: 0xff6b6b, azul: 0x6bc5ff, verde: 0x8fd16f, amarillo: 0xffd93d, naranja: 0xffb347,
  morado: 0xc77dff, rosa: 0xff9ff3, blanco: 0xf1f5f9, negro: 0x1e293b, gris: 0x94a3b8,
  turquesa: 0x40e0d0, dorado: 0xf5b920,
};

function objetivosEn(bloques, analisis) {
  const objetivo = OBJETIVOS.find((o) => o.regex.test(analisis.texto));
  if (!objetivo) return { objetivo: null, elegidos: bloques };
  if (objetivo.tipos.includes("__todas")) return { objetivo, elegidos: bloques.filter((b) => b.kind !== "spawn") };
  return {
    objetivo,
    elegidos: bloques.filter((b) =>
      b.kind !== "spawn" && (b.opciones ?? []).some((id) => {
        const efecto = opcionPorId(id);
        return efecto && objetivo.tipos.includes(efecto.tipo);
      })),
  };
}

/**
 * Edita el mapa existente siguiendo instrucciones dirigidas: "quita la lava",
 * "convierte las plataformas en hielo", "haz la lava más ancha", "píntalo de azul".
 */
function editarMapa(analisis, mapaActual) {
  const { texto } = analisis;
  const bloques = (mapaActual?.bloques ?? [])
    .map((b) => ({ ...b, kind: b.kind ?? "pieza", opciones: Array.isArray(b.opciones) && b.opciones.length ? b.opciones : b.opcion ? [b.opcion] : [] }));
  if (!bloques.length) return null;

  const { objetivo, elegidos } = objetivosEn(bloques, analisis);
  if (!elegidos.length && objetivo && !objetivo.tipos.includes("__todas")) {
    return { mensaje: `No encontré ${objetivo.id.replace(/s$/, "")} en el mapa actual. 🔍 Puedo generar uno si quieres: dime qué estructura construir.` };
  }

  // Quitar elementos: "quita la lava", "elimina los trampolines".
  if (/\b(quita|elimina|borra|saca|sin )/.test(texto) && objetivo && !/borra todo|elimina todo/.test(texto)) {
    const ids = new Set(elegidos.map((b) => b.id));
    const restantes = bloques.filter((b) => !ids.has(b.id));
    return {
      mensaje: `Listo: quité ${elegidos.length} pieza(s) de ${objetivo.id}. 🧹 El resto del mapa quedó intacto.`,
      mapa: { version: 2, spawn: mapaActual?.spawn ?? null, bloques: restantes },
      limpiar: true,
    };
  }

  // Convertir: "convierte las plataformas en hielo", "cambia la lava por trampolines".
  if (/\b(convierte|transforma|cambia|reemplaza)/.test(texto) || /\bp[ií]nta|de color|color /.test(texto)) {
    const colorNombre = Object.keys(COLORES_EDICION).find((c) => texto.includes(c));
    if (colorNombre) {
      for (const b of elegidos) b.color = COLORES_EDICION[colorNombre];
      return {
        mensaje: `Pinté ${elegidos.length} pieza(s) de color ${colorNombre}. 🎨`,
        mapa: { version: 2, spawn: mapaActual?.spawn ?? null, bloques },
        limpiar: true,
      };
    }
    const conversion = CONVERSIONES.find((c) => c.regex.test(texto));
    if (conversion) {
      const objetivoApunta = objetivo && !objetivo.tipos.includes("__todas") && !objetivo.tipos.includes(conversion.tipo);
      const objetivoConversion = objetivoApunta
        ? elegidos
        : bloques.filter((b) => b.kind !== "spawn" && !(b.opciones ?? []).some((id) => opcionPorId(id)?.tipo === conversion.tipo));
      for (const b of objetivoConversion) {
        b.opciones = [idOpcion(conversion.tipo, conversion.fuerza)].filter(Boolean);
        if (conversion.tipo === "lava" || conversion.tipo === "hielo") b.color = conversion.color;
      }
      return {
        mensaje: `Convertí ${objetivoConversion.length} pieza(s) en ${conversion.nombre}. ✨ Pisarlas activa el efecto.`,
        mapa: { version: 2, spawn: mapaActual?.spawn ?? null, bloques },
        limpiar: true,
      };
    }
  }

  // Escalar: "haz la lava más ancha", "hazlo más alto", "mucho más grande".
  const escala = texto.match(/(mucho |un poco )?m[áa]s (ancho|anchas?|largas?|largo|altas?|alto|grandes?|peque[ñn]as?|peque[ñn]o)/);
  if (escala) {
    const multiplicador = escala[1]?.includes("mucho") ? 2 : escala[1]?.includes("poco") ? 1.15 : 1.5;
    const reduzco = /peque[ñn]/.test(escala[0]);
    const factor = reduzco ? 1 / multiplicador : multiplicador;
    const eje = /anch/.test(escala[2]) ? "sx" : /larg/.test(escala[2]) ? "sz" : /alt/.test(escala[2]) ? "sy" : "xyz";
    for (const b of elegidos) {
      if (b.kind === "spawn") continue;
      if (eje === "xyz") {
        b.sx = Math.min(20, Math.max(0.2, b.sx * factor));
        b.sy = Math.min(20, Math.max(0.2, b.sy * factor));
        b.sz = Math.min(20, Math.max(0.2, b.sz * factor));
      } else {
        b[eje] = Math.min(20, Math.max(0.2, b[eje] * factor));
      }
    }
    const descripcion = eje === "xyz" ? (reduzco ? "más pequeños" : "más grandes") : eje === "sx" ? "más anchos" : eje === "sz" ? "más largos" : "más altos";
    return {
      mensaje: `Ajusté ${elegidos.length} pieza(s) (${objetivo ? objetivo.id : "todo el mapa"}): ${descripcion} ×${factor.toFixed(2)}. 📐`,
      mapa: { version: 2, spawn: mapaActual?.spawn ?? null, bloques },
      limpiar: true,
    };
  }

  return null;
}

// --------------------------------------- 3 · estructuras cotidianas nuevas

/** Casa con piso, paredes con puerta al frente, ventanas, techo piramidal y tesoro dentro. */
function casaConTecho(pisos, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques, 0, 8);
  const pared = tema?.colores?.[0] ?? 0xd9b38c;
  const techoColor = tema?.colores?.[1] ?? 0xb04a3a;
  const alto = Math.min(6, 2 + Math.max(1, pisos));
  plataforma(b, 0, 0.25, 0, { sx: 10, sy: 0.5, sz: 10, color: 0x9a7b5a });
  plataforma(b, 0, alto / 2, -4.75, { sx: 10, sy: alto, sz: 0.5, color: pared });
  plataforma(b, -4.75, alto / 2, 0, { sx: 0.5, sy: alto, sz: 9, color: pared });
  plataforma(b, 4.75, alto / 2, 0, { sx: 0.5, sy: alto, sz: 9, color: pared });
  plataforma(b, -3.4, alto / 2, 4.75, { sx: 3.2, sy: alto, sz: 0.5, color: pared });
  plataforma(b, 3.4, alto / 2, 4.75, { sx: 3.2, sy: alto, sz: 0.5, color: pared });
  plataforma(b, 0, alto - 0.75, 4.75, { sx: 3.6, sy: 1.5, sz: 0.5, color: pared });
  plataforma(b, 0, alto - 1.4, -4.9, { sx: 2, sy: 1.2, sz: 0.4, color: 0xffe9a8 });
  plataforma(b, -4.9, alto - 1.4, 0, { sx: 0.4, sy: 1.2, sz: 2, color: 0xffe9a8 });
  for (let i = 0; i < 4; i++) {
    plataforma(b, 0, alto + 0.35 + i * 0.8, 0, { sx: 10.5 - i * 2.4, sy: 0.8, sz: 10.5 - i * 2.4, color: techoColor });
  }
  cofreEn(b, 2.8, 0.9, -2.8);
  monedaEn(b, -2.4, 1.5, -2.4);
  if (pisos >= 2) {
    plataforma(b, -1.5, 3, -1.5, { sx: 6, sy: 0.4, sz: 6, color: 0xa0784a });
    for (let p = 0; p < 4; p++) plataforma(b, 3.2 - p, 0.9 + p * 0.7, 1.8, { sx: 1, sy: 0.35, sz: 1.4, color: 0x8a6d4a });
    cofreEn(b, -2.5, 3.7, -2.5);
  }
  return b.bloques;
}

/** Parque con césped, camino de losas, árboles, bancas, fuente y tesoros. */
function parqueConArboles(arboles, dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques, 0, 8);
  const cesped = tema?.colores?.[0] ?? 0x7ec850;
  plataforma(b, 0, 0.25, 0, { sx: 20, sy: 0.5, sz: 16, color: cesped });
  const total = Math.max(4, Math.min(12, arboles));
  for (let i = 0; i < total; i++) {
    const x = -8.5 + (i % 4) * 5.5;
    const z = -6.5 + Math.floor(i / 4) * 5.5;
    decoracionSelva(b, x, 0.5, z, true);
  }
  for (const x of [-4.5, 4.5]) plataforma(b, x, 0.85, 5.5, { sx: 2.8, sy: 0.5, sz: 0.9, color: 0xa0784a });
  for (let i = 0; i < 5; i++) plataforma(b, 0, 0.58, 7.5 - i * 2.3, { sx: 1.7, sy: 0.12, sz: 1.7, color: 0xd6d3cd });
  plataforma(b, 0, 0.75, 0, { forma: "cilindro", sx: 3.2, sy: 1, sz: 3.2, color: 0x9bd9f2 });
  monedaEn(b, -6.5, 1.7, -4);
  monedaEn(b, 6.5, 1.7, -4);
  cofreEn(b, 7.5, 1, 2.5);
  metaEn(b, 0, 0.5, -8.2);
  return b.bloques;
}

/** Piscina con agua translúcida, borde, trampolín, tobogán y monedas flotando. */
function piscinaConAgua(dif, tema) {
  const b = baseComun();
  spawnAl(b.bloques, 0, 9);
  const borde = tema?.colores?.[0] ?? 0xeceff1;
  const W = 14;
  const D = 10;
  plataforma(b, 0, 0.25, 0, { sx: 20, sy: 0.5, sz: 16, color: borde });
  plataforma(b, 0, 0.12, 0, { sx: W - 2, sy: 0.2, sz: D - 2, color: 0x4fc3f7 });
  plataforma(b, 0, -0.5, 0, { sx: W - 2, sy: 0.6, sz: D - 2, color: 0x1e88e5 });
  plataforma(b, 0, 1.5, D / 2 + 2.2, { sx: 2, sy: 0.3, sz: 3, color: 0xffd93d, opcion: idOpcion("rebote", 1.8) });
  plataforma(b, 0, 0.75, D / 2 + 4.6, { sx: 2.6, sy: 1.5, sz: 2.6, color: 0xffb347 });
  plataforma(b, -W / 2 - 2, 2.4, 0, { sx: 4, sy: 0.3, sz: 2.2, rotZ: -0.5, color: 0x90caf9 });
  plataforma(b, -W / 2 - 4.5, 1, 0, { sx: 2.4, sy: 2, sz: 2.4, color: borde });
  monedaEn(b, -3, 1.2, 0);
  monedaEn(b, 0, 1.4, -1.5);
  monedaEn(b, 3, 1.2, 0);
  cofreEn(b, 8.5, 1, -6.5);
  decoracionSelva(b, -9.5, 0.5, 7, true);
  decoracionSelva(b, 9.5, 0.5, 7, true);
  metaEn(b, 0, 0.5, -D / 2 - 1.5);
  return b.bloques;
}

/** Isla flotante en el cielo con cascada de tierra, árboles y saltos hasta la cima. */
function islaFlotante(etapas, dif, tema) {
  const b = baseComun();
  const yBase = 8;
  b.poner({ tipo: "spawn", x: 0, y: yBase + 0.65, z: 2, rotY: 0 });
  plataforma(b, 0, yBase, 0, { sx: 12, sy: 1.2, sz: 12, color: 0x7ec850 });
  plataforma(b, 0, yBase - 1.6, 0, { sx: 8, sy: 1.6, sz: 8, color: 0x8a6d4a });
  plataforma(b, 0, yBase - 3, 0, { sx: 5, sy: 1.4, sz: 5, color: 0x6d5638 });
  decoracionSelva(b, -3.8, yBase + 0.6, -3.8, true);
  decoracionSelva(b, 4, yBase + 0.6, 3, true);
  cofreEn(b, 0, yBase + 1.2, -1);
  let x = 0;
  let y = yBase + 1;
  let z = 0;
  const saltos = Math.max(4, Math.min(12, etapas));
  for (let i = 0; i < saltos; i++) {
    x += 3 + (i % 2) * 1.4;
    y += dif.sube;
    z += i % 2 ? 2.4 : -2.4;
    plataforma(b, x, y, z, { sx: dif.ancho, sy: 0.5, sz: dif.ancho, color: tema?.colores?.[i % 3] ?? 0xc77dff });
    if (i % 3 === 1) monedaEn(b, x, y + 1.3, z);
    if (i === saltos - 1) metaEn(b, x + 2.6, y, z);
  }
  return b.bloques;
}

// ----------------------------------------------------------- orquestador

const LIMITES = { etapas: 60, pisos: 20, edificios: 8, salas: 6, celdas: 8 };

function limitar(valor, maximo, base) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 1) return base;
  return Math.min(maximo, Math.round(n));
}

function bloquesExtent(bloques) {
  let maxX = 0;
  for (const b of bloques) if (typeof b?.x === "number") maxX = Math.max(maxX, b.x);
  return maxX;
}

function construir(estructura, cantidades, dif, tema) {
  const n = cantidades;
  switch (estructura) {
    case "torre": return torreInfinita(n.pisos, dif, tema);
    case "puente": return puenteSobreLava(n.etapas, dif, tema);
    case "arena": return arenaPvP(n.lado, dif, tema);
    case "laberinto": return laberinto(n.celdas, dif, tema);
    case "ciudad": return ciudad(n.edificios, dif, tema);
    case "castillo": return castillo(n.pisos, dif, tema);
    case "espiral": return espiralAscendente(n.etapas, dif, tema);
    case "zigzag": return obbyZigzag(n.etapas, dif, tema);
    case "trampolines": return cursoTrampolines(n.etapas, dif, tema);
    case "pista": return pistaResbaladiza(n.etapas, dif, tema);
    case "historia": return pasilloHistoria(n.salas, dif, tema);
    case "casa": return casaConTecho(n.pisos, dif, tema);
    case "parque": return parqueConArboles(n.arboles, dif, tema);
    case "piscina": return piscinaConAgua(dif, tema);
    case "isla": return islaFlotante(n.etapas, dif, tema);
    default: return obbyLineal(n.etapas, dif, tema);
  }
}

function descripcionEstructura(estructura, cantidades, dif, tema) {
  switch (estructura) {
    case "torre": return `${cantidades.pisos} pisos girando alrededor del eje central`;
    case "puente": return `puente roto de ${Math.min(40, Math.max(10, cantidades.etapas))} metros sobre lava mortal`;
    case "arena": return `campo simétrico de ${cantidades.lado * 2}×${cantidades.lado * 2} con torres en las esquinas`;
    case "laberinto": return `rejilla de ${cantidades.celdas}×${cantidades.celdas} celdas con monedas escondidas`;
    case "ciudad": return `${cantidades.edificios} edificios entrables con azoteas`;
    case "castillo": return `murallas, puerta, torres y escaleras a la azotea (${cantidades.pisos} niveles)`;
    case "espiral": return `${cantidades.etapas} plataformas en espiral alrededor de la columna central`;
    case "zigzag": return `${cantidades.etapas} etapas serpenteando en zeta`;
    case "trampolines": return `${cantidades.etapas} trampolines con fuerza creciente`;
    case "pista": return `circuito de ${Math.min(20, Math.max(8, cantidades.etapas))} metros a toda velocidad`;
    case "historia": return `${cantidades.salas} salas con cofres, curación y checkpoints`;
    case "casa": return `casa de ${cantidades.pisos} piso(s) con techo, puerta, ventanas y tesoro`;
    case "parque": return `parque con ${cantidades.arboles} árboles, bancas, fuente y camino de losas`;
    case "piscina": return "piscina con agua translúcida, trampolín y tobogán";
    case "isla": return `isla flotante con ${cantidades.etapas} saltos hasta la cima`;
    default: return `${cantidades.etapas} etapas`;
  }
}

const PALABRAS_VACIAS = new Set([
  "que", "qué", "como", "cómo", "para", "por", "con", "los", "las", "una", "unos", "unas", "del",
  "muy", "más", "mas", "esto", "esta", "este", "quiero", "haz", "hacer", "crea", "crear", "hazme",
  "construye", "construir", "juego", "juegos", "mapa", "mapas", "mega", "super", "súper", "gran",
  "dame", "pon", "ponme", "algo", "tipo", "estilo", "the", "and", "with", "make", "please", "build",
]);

function palabrasClave(texto) {
  return texto.split(/[^a-záéíóúñü0-9]+/).filter((p) => p.length > 2 && !PALABRAS_VACIAS.has(p));
}

/**
 * Comodín creativo: si ninguna palabra coincide con el diccionario, NUNCA
 * respondemos "no entendí": combinamos plataformas, rampas, objetos y
 * decoración inspirados en las palabras del jugador.
 */
function responderComodin(analisis, dif, tema) {
  const clave = palabrasClave(analisis.texto).slice(0, 3).join(" ") || "tu idea";
  const etapas = limitar(analisis.etapas, LIMITES.etapas, 12 + Math.floor(Math.random() * 5));
  const b = baseComun();
  spawnAl(b.bloques);
  let x = 0;
  let y = 0.5;
  for (let i = 0; i < etapas; i++) {
    x += dif.sep;
    if (i % 5 === 4) {
      plataforma(b, x, y, 0, { sx: 3.4, sy: 0.4, sz: 1.8, rotZ: 0.38, color: tema?.colores?.[i % 3] ?? 0x8fd16f });
    } else {
      y += dif.sube * 0.6;
      etapaObby(b, x, y, i % 2 ? 2 : -2, dif, tema, i);
    }
    if (i % 6 === 5) decoracionSelva(b, x + 2.2, y - 1, 3.2, true);
  }
  plataforma(b, x + dif.sep, y, 0, { sx: 2, sy: 0.5, sz: 2, color: 0xffd93d, opcion: idOpcion("rebote", 2) });
  monedaEn(b, x + dif.sep, y + 1.5, 0);
  cofreEn(b, x - 1, y, 3.6);
  metaEn(b, x + dif.sep * 2, y + 0.5, 0);
  const bloques = b.bloques;
  const paleta = tema ? ` con paleta ${tema.nombre}` : analisis.colorPedido ? ` en tonos ${analisis.colorPedido}` : "";
  return {
    mensaje: elegir([
      `¡Me encanta tu idea de «${clave}»! 🚀 Inventé un diseño inspirado en ella: ${bloques.length} piezas con plataformas, rampas inclinadas, trampolín, cofre y decoración${paleta}. Pulsa ▶ PRUEBA para recorrerlo y dime qué cambio.`,
      `¡Reto aceptado! 🧠 Tomé «${clave}» y levanté ${bloques.length} piezas: recorrido con saltos, rampa, rebote final y tesoros${paleta}. Pruébalo con ▶ PRUEBA y lo afinamos juntos.`,
      `¡A construir! ✨ Sobre «${clave}» armé ${etapas} tramos con rampas, trampolín, monedas y meta brillante${paleta}: ${bloques.length} piezas listas. Dime si lo hago más largo, más alto o con otra vibra.`,
    ], "comodin"),
    mapa: { version: 2, bloques },
    limpiar: true,
  };
}

/**
 * Punto de entrada del Mega-Cerebro: convierte un prompt en respuesta + mapa.
 * Devuelve { mensaje, mapa?, modo?, limpiar? }.
 */
export function responderIA(prompt, { modo, jugadores, bloquesActuales = [], mapaActual = null } = {}) {
  const analisis = analizar(prompt);
  const { texto } = analisis;

  if (/^(hola|hey|buenas|holi|saludos|qu[ée] tal|que tal)/.test(texto) || /ay[úu]da|qu[ée] puedes|que puedes|c[óo]mo funciona|como funciona|qu[ée] eres/.test(texto)) {
    return { mensaje: elegir(SALUDOS, "saludos") };
  }
  if (/gracias|genial|incr[ée]ble|buen trabajo|excelente/.test(texto)) {
    return { mensaje: elegir(GRACIAS, "gracias") };
  }
  if (/adi[óo]s|chao|bye|hasta luego|me voy/.test(texto)) {
    return { mensaje: elegir(DESPEDIDAS, "despedidas") };
  }

  let dificultad = analisis.dificultad;
  if (analisis.acciones.includes("masDificil") && !dificultad) dificultad = DIFICULTADES.find((d) => d.id === "extremo");
  if (analisis.acciones.includes("masFacil") && !dificultad) dificultad = DIFICULTADES.find((d) => d.id === "facil");
  const dif = dificultad ?? DIFICULTADES.find((d) => d.id === "normal");
  const tema = analisis.tematica;

  // Acciones de edición sobre el mapa existente.
  if (analisis.acciones.includes("limpiar") && !analisis.estructura) {
    return { mensaje: elegir(["Listo: mapa vacío. 🧽 Lienzo limpio para empezar de cero.", "He borrado todas las piezas. 🗑️ ¿Qué construimos ahora?", "Mapa limpio ✨ Cuéntame tu próxima idea: «obby de hielo con 20 etapas»…"], "limpiar"), mapa: { version: 2, bloques: [] } };
  }

  if (analisis.acciones.includes("trampolinGigante")) {
    const x = bloquesExtent(bloquesActuales) + 3;
    const bloques = [
      { x, y: 0.5, z: 0, sx: 4, sy: 0.5, sz: 4, color: 0xffd93d, opcion: idOpcion("rebote", 2.8) },
      { x, y: -1, z: 0, sx: 4.5, sy: 1, sz: 4.5, color: 0xffb347 },
    ];
    return { mensaje: "¡Trampolín gigante instalado! 🦘 Impulso 2.8×: vuela alto y coloca una plataforma para aterrizar.", mapa: { version: 2, bloques }, limpiar: false };
  }

  if (analisis.acciones.includes("agregarAlFinal")) {
    const offset = bloquesExtent(bloquesActuales) + dif.sep;
    const etapas = limitar(analisis.etapas, LIMITES.etapas, 8);
    const extra = obbyLineal(etapas, { ...dif }, tema).map((p) => ({ ...p, x: (p.x ?? 0) + offset }));
    const bloques = extra.filter((p) => p.tipo !== "spawn");
    return { mensaje: `Extensión agregada al final: ${bloques.length} piezas nuevas continuando el recorrido. ➡️`, mapa: { version: 2, bloques }, limpiar: false };
  }

  if (analisis.acciones.includes("checkpoint") && !analisis.estructura) {
    const x = bloquesExtent(bloquesActuales) + 3;
    const bloques = [{ x, y: 0.8, z: 0, sx: 1.2, sy: 1, sz: 1.2, color: 0x40e0d0, opcion: idOpcion("checkpoint", 1) }];
    return { mensaje: "Checkpoint colocado al final del mapa 🚩 Pisarlo guardará el progreso.", mapa: { version: 2, bloques }, limpiar: false };
  }

  if (analisis.acciones.includes("spawn") && !analisis.estructura) {
    const bloques = [{ tipo: "spawn", x: 0, y: 0.15, z: 0, rotY: 0 }];
    return { mensaje: "Punto de Spawn creado 🚩 El avatar de Legion aparecerá exactamente ahí al pulsar ▶ PRUEBA.", mapa: { version: 2, bloques }, limpiar: false };
  }

  // Edición dirigida sobre los bloques que ya existen en el mapa.
  if (bloquesActuales?.length && !/borra todo|elimina todo/.test(texto)) {
    const editado = editarMapa(analisis, mapaActual ?? { bloques: bloquesActuales, spawn: null });
    if (editado) return editado;
  }

  if (analisis.acciones.includes("masDificil") && !analisis.estructura) {
    return { mensaje: "¡Reto aceptado! 💪 Dime qué reconstruyo con la dificultad nueva: por ejemplo «obby extremo de 20 etapas» o «torre imposible de 15 pisos». También puedes estirar los huecos a mano con la tecla E." };
  }
  if (analisis.acciones.includes("masFacil") && !analisis.estructura) {
    return { mensaje: "Entendido, lo suavizo. 🪶 Pídeme por ejemplo «obby fácil de 15 etapas» o «obby de hielo fácil con 20 etapas» y lo reconstruyo con plataformas anchas y sin trampas." };
  }

  // Construcción de estructuras completas.
  const estructura = analisis.estructura?.id ?? ((tema || analisis.etapas || analisis.dificultad) ? "obby" : null);
  if (!estructura) {
    return responderComodin(analisis, dif, tema);
  }

  const cantidades = {
    etapas: limitar(analisis.etapas ?? (estructura === "puente" || estructura === "pista" ? 14 : 15 + Math.floor(Math.random() * 11)), LIMITES.etapas, 20),
    pisos: limitar(analisis.etapas, LIMITES.pisos, 10),
    edificios: limitar(analisis.etapas, LIMITES.edificios, 5),
    salas: limitar(analisis.etapas, LIMITES.salas, 3),
    celdas: limitar(analisis.etapas, LIMITES.celdas, 5),
    arboles: limitar(analisis.etapas, 12, 6),
    lado: limitar(analisis.etapas, 10, 8),
  };

  const bloques = construir(estructura, cantidades, dif, tema);
  if (analisis.colorPedido) {
    const color = COLORES_EDICION[analisis.colorPedido];
    for (const pieza of bloques) if (!pieza.opcion && pieza.tipo !== "spawn") pieza.color = color;
  }
  const modoSugerido = analisis.modo ?? (estructura === "arena" ? "actions" : estructura === "historia" ? "historia" : null);

  const apertura = elegir(APERTURAS[estructura] ?? APERTURAS.obby, `apertura-${estructura}`);
  const trampas = dif.trampas > 0 ? ` Dificultad ${dif.id}: ${dif.id === "facil" ? "sin trampas" : `${Math.round(dif.trampas * 100)}% de trampas`}.` : "";
  const consejo = elegir(CONSEJOS_MODO[modoSugerido ?? "obby"] ?? CONSEJOS_MODO.obby, `consejo-${modoSugerido ?? "obby"}`);
  const mensaje = `${apertura} Construí ${descripcionEstructura(estructura, cantidades, dif, tema)}${tema ? ` con paleta ${tema.nombre}` : ""}${analisis.colorPedido ? `, todo pintado de ${analisis.colorPedido}` : ""}: ${bloques.length} piezas en total, con punto de Spawn y Meta.${trampas} ${consejo} ${elegir(CIERRES, "cierre")}`;

  return { mensaje, mapa: { version: 2, bloques }, modo: modoSugerido, limpiar: true };
}
