/**
 * Controlador de la UI de Crea tu Juego (Beta): estudio de creación.
 *
 * Distribución sin superposiciones:
 * - Ventana del editor 3D (#app) a la izquierda (~70%), con márgenes de 14px
 *   (izquierda, arriba bajo la barra de Boxity, abajo) y bordes redondeados.
 * - Controles DENTRO de la ventana: barra superior delgada (modo, 1-12
 *   jugadores, ▶ PRUEBA) y barra inferior con 4 categorías desplegables.
 * - Panel de IA Ayudadora fijo a la derecha (~26%), plegable, gratis en Beta.
 * - Al seleccionar una pieza: toolbar del gizmo y panel de Opciones flotantes
 *   proyectados dentro de la ventana del editor, a los lados de la pieza.
 * - ▶ PRUEBA: pantalla completa (oculta márgenes, dock y chat) con botón
 *   discreto para volver al editor.
 * Todo respeta las áreas reservadas de Boxity mediante la variable --ctj-top.
 */
import { contarOpciones, buscarOpciones, CATEGORIAS } from "./opciones";
import { listaModos, rangoJugadores, sujetarJugadores } from "./modos";
import { PIEZAS } from "./game";
import { responderIA } from "./ia";

const CLAVE_CREDITOS = "ctj-creditos-ia";
const CLAVE_PROYECTO = "ctj-proyecto-actual";
const MAX_PROYECTOS = 10;
const GAP = 8;

/** Juegos de ejemplo pre-cargados: generados por el Mega-Cerebro al vuelo. */
function mapasEjemplo() {
  const crear = (nombre, prompt, modo, emoji) => {
    const respuesta = responderIA(prompt, { modo, jugadores: 8 });
    return { id: `ej-${nombre}`, nombre, ejemplo: true, emoji, autor: "Boxity", mapa: respuesta.mapa, modo: respuesta.modo ?? modo, max: 8 };
  };
  return [
    crear("Obby de Lava", "obby de lava con 12 etapas normal", "obby", "🌋"),
    crear("Torre Infinita", "torre infinita de 8 pisos", "obby", "🗼"),
    crear("Arena PvP", "arena pvp normal", "actions", "⚔️"),
    crear("Laberinto Dorado", "laberinto con 4 celdas", "obby", "🌀"),
  ];
}

/** Sugerencias rápidas para probar el Mega-Cerebro Arquitecto con un clic. */
const SUGERENCIAS = [
  "🌋 Obby de Lava 20 etapas",
  "🗼 Torre Infinita",
  "⚔️ Arena PvP",
  "🏰 Castillo",
];

const CLAVE_MAPAS = "ctj-mapas-guardados";
const CLAVE_PUBLICADOS = "ctj-minijuegos-locales";
const MAX_PUBLICADOS = 12;

const EMOJIS_MODO = { obby: "🟩", actions: "⚔️", historia: "📜", rpg: "🗺️", single: "🎮" };

/** Código corto CTJ1-… : mapa JSON → base64 con guiones cada 48 chars. */
function mapaACodigo(json) {
  const texto = JSON.stringify(json);
  const base64 = btoa(unescape(encodeURIComponent(texto)));
  const trozos = base64.replace(/(.{48})/g, "$1.").replace(/\.$/, "");
  return `CTJ1-${trozos}`;
}

function codigoAMapa(codigo) {
  const limpio = String(codigo ?? "").replace(/\s+/g, "").replace(/\./g, "");
  if (!limpio.startsWith("CTJ1-")) throw new Error("Código inválido: debe empezar por CTJ1-");
  const texto = decodeURIComponent(escape(atob(limpio.slice(5))));
  const json = JSON.parse(texto);
  if (!json || !Array.isArray(json.bloques)) throw new Error("El código no contiene un mapa válido");
  return json;
}

function leerMapasGuardados() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_MAPAS) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function leerPublicadosLocales() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_PUBLICADOS) ?? "[]") ?? [];
  } catch {
    return [];
  }
}

const CATEGORIAS_DOCK = [
  { id: "bloques", icono: "🧱", etiqueta: "Bloques" },
  { id: "escaleras", icono: "🪜", etiqueta: "Escaleras" },
  { id: "objetos", icono: "📦", etiqueta: "Objetos" },
  { id: "spawn", icono: "🚩", etiqueta: "Spawn y Meta" },
];

const BOTONES_GIZMO = [
  { modo: "translate", icono: "✥", etiqueta: "Mover" },
  { modo: "scale", icono: "⤢", etiqueta: "Estirar" },
  { modo: "rotate", icono: "↻", etiqueta: "Rotar" },
];

function el(tag, clase, texto) {
  const nodo = document.createElement(tag);
  if (clase) nodo.className = clase;
  if (texto != null) nodo.textContent = texto;
  return nodo;
}

export class Menu {
  constructor({ sdk, engine, hud }) {
    this.sdk = sdk;
    this.engine = engine;
    this.hud = hud;
    this.categoria = null;
    this.seleccion = null;
    this._menuAbierto = null;
    this._ultimaProyeccion = null;

    this.root = el("div", "ctj-root");
    document.getElementById("ui").append(this.root);
    this._creditos = Number(localStorage.getItem(CLAVE_CREDITOS) ?? 250) || 0;

    this._construirBarra();
    this._construirDock();
    this._construirFlotantes();
    this._construirIA();
    this._construirModales();
    this._construirInicio();
    this._evitarAreasBoxity();
    this._proyectoActual = null;
    this._autoGuardado = setInterval(() => this._autoGuardar(), 15_000);
    this.minijuegos = [];
    this.room = null;
    this.ganarCreditos(0);

    // Aviso pequeño del modo de edición rápida (tecla E).
    this.aviso = el("div", "ctj-aviso");
    this.aviso.hidden = true;
    this.root.append(this.aviso);
    this._avisoTimer = null;

    // Botón discreto para volver del modo prueba a pantalla completa.
    this.botonVolver = el("button", "ctj-volver", "⧉ Volver al editor");
    this.botonVolver.type = "button";
    this.botonVolver.hidden = true;
    this.botonVolver.addEventListener("click", () => {
      if (this.engine.estado !== "edicion") this.alternarPrueba();
    });
    this.root.append(this.botonVolver);

    this.abrirInicio();
  }

  /** Aviso pequeño en pantalla: modo E, rotación, duplicado, borrado… */
  mostrarAviso(texto) {
    this.aviso.textContent = texto;
    this.aviso.hidden = false;
    clearTimeout(this._avisoTimer);
    this._avisoTimer = setTimeout(() => (this.aviso.hidden = true), 3_000);
  }

  // ------------------------------------------------------------- créditos

  get creditos() {
    return this._creditos;
  }

  ganarCreditos(n) {
    this._creditos += n;
    localStorage.setItem(CLAVE_CREDITOS, String(this._creditos));
    if (n > 0) this.hud.toast(`+${n} Créditos IA`);
  }

  // ------------------------------------------------- barra superior delgada

  _construirBarra() {
    const barra = el("div", "ctj-topbar");
    this.barra = barra;

    this.selectorModo = el("select", "ctj-modo-select");
    this.selectorModo.setAttribute("aria-label", "Modo del minijuego");
    for (const modo of listaModos()) {
      const opcion = el("option", null, modo.nombre);
      opcion.value = modo.id;
      this.selectorModo.append(opcion);
    }
    this.selectorModo.addEventListener("change", () => this.setModo(this.selectorModo.value));

    const grupoJugadores = el("div", "ctj-jugadores");
    grupoJugadores.append(el("span", "ctj-jugadores-icono", "👥"));
    this.jugadoresNumero = el("span", "ctj-jugadores-n", "8/12");
    this.jugadoresRango = el("input");
    this.jugadoresRango.type = "range";
    this.jugadoresRango.min = "1";
    this.jugadoresRango.max = "12";
    this.jugadoresRango.value = "8";
    this.jugadoresRango.title = "Máx. jugadores del minijuego (1-12)";
    this.jugadoresRango.setAttribute("aria-label", "Máximo de jugadores del minijuego");
    this.jugadoresRango.addEventListener("input", () => this.setJugadores(Number(this.jugadoresRango.value)));
    grupoJugadores.append(this.jugadoresNumero, this.jugadoresRango);

    this.botonDeshacer = el("button", "hud-button ctj-mini", "↩");
    this.botonDeshacer.type = "button";
    this.botonDeshacer.title = "Deshacer (Ctrl+Z)";
    this.botonDeshacer.addEventListener("click", () => this.engine.deshacer());

    this.botonRehacer = el("button", "hud-button ctj-mini", "↪");
    this.botonRehacer.type = "button";
    this.botonRehacer.title = "Rehacer (Ctrl+Y)";
    this.botonRehacer.addEventListener("click", () => this.engine.rehacer());

    this.botonMapas = el("button", "hud-button ctj-mapas", "🗺️ Mapas");
    this.botonMapas.type = "button";
    this.botonMapas.addEventListener("click", () => this.abrirMapas());

    this.botonPublicar = el("button", "hud-button hud-shop ctj-publicar", "🚀 Publicar");
    this.botonPublicar.type = "button";
    this.botonPublicar.title = "Publica tu minijuego en el lobby de la sala (1-12 jugadores)";
    this.botonPublicar.addEventListener("click", () => this.abrirPublicar());

    this.botonLobby = el("button", "hud-button ctj-lobby", "🏟️ Lobby");
    this.botonLobby.type = "button";
    this.botonLobby.addEventListener("click", () => this.abrirLobby());

    this.botonPrueba = el("button", "hud-button hud-primary ctj-prueba");
    this.botonPrueba.type = "button";
    this.botonPrueba.textContent = "▶ PRUEBA";
    this.botonPrueba.addEventListener("click", () => this.alternarPrueba());

    this.botonInicio = el("button", "hud-button ctj-mini", "🏠");
    this.botonInicio.type = "button";
    this.botonInicio.title = "Volver al menú principal";
    this.botonInicio.addEventListener("click", () => this.abrirInicio());

    this.botonGuardar = el("button", "hud-button ctj-mini", "💾");
    this.botonGuardar.type = "button";
    this.botonGuardar.title = "Guardar proyecto (además se autoguarda cada 15 s)";
    this.botonGuardar.addEventListener("click", () => this.guardarProyecto());

    barra.append(this.botonInicio, this.selectorModo, grupoJugadores, this.botonDeshacer, this.botonRehacer, this.botonGuardar, this.botonMapas, this.botonPublicar, this.botonLobby, this.botonPrueba);
    this.root.append(barra);
  }

  setModo(id) {
    const modo = this.engine.setModo(id);
    this.selectorModo.value = modo.id;
    this.setJugadores(this.engine.jugadores);
    this.refrescarOpciones();
    this.hud.toast(`Modo ${modo.nombre}: ${modo.descripcion}`);
  }

  setJugadores(valor) {
    const [min, max] = rangoJugadores(this.engine.modo.id);
    const sujetado = sujetarJugadores(this.engine.modo.id, valor);
    this.engine.setJugadores(sujetado);
    this.jugadoresRango.min = String(min);
    this.jugadoresRango.max = String(max);
    this.jugadoresRango.value = String(sujetado);
    this.jugadoresNumero.textContent = `${sujetado}/12`;
  }

  alternarPrueba() {
    if (this.engine.estado === "edicion") {
      this.engine.empezarPrueba();
      this.botonPrueba.textContent = "⏸ EN PRUEBA";
      this.botonPrueba.classList.remove("hud-primary");
      this.botonPrueba.classList.add("hud-ad");
      this.ocultarFlotantes();
      this._cerrarMenus();
      document.body.classList.add("ctj-jugando");
      this.botonVolver.hidden = false;
    } else {
      this.engine.terminarPrueba();
      this.botonPrueba.textContent = "▶ PRUEBA";
      this.botonPrueba.classList.add("hud-primary");
      this.botonPrueba.classList.remove("hud-ad");
      document.body.classList.remove("ctj-jugando");
      this.botonVolver.hidden = true;
    }
  }

  // ------------------------------------------ barra inferior con desplegables

  _construirDock() {
    const dock = el("div", "ctj-dock");
    this.dock = dock;
    for (const categoria of CATEGORIAS_DOCK) {
      const grupo = el("div", "ctj-drop");
      const boton = el("button", "ctj-drop-btn", `${categoria.icono} ${categoria.etiqueta}`);
      boton.type = "button";
      const menu = el("div", "ctj-drop-menu");
      menu.hidden = true;
      for (const pieza of PIEZAS.filter((p) => p.cat === categoria.id)) {
        const item = el("button", "ctj-drop-item");
        item.type = "button";
        item.append(el("span", "ctj-pieza-icono", pieza.icono), el("span", null, pieza.etiqueta));
        item.addEventListener("click", (event) => {
          event.stopPropagation();
          if (this.engine.estado !== "edicion") return;
          this.engine.insertarPieza(pieza.id);
          this._cerrarMenus();
        });
        menu.append(item);
      }
      boton.addEventListener("click", (event) => {
        event.stopPropagation();
        const estabaAbierto = !menu.hidden;
        this._cerrarMenus();
        if (!estabaAbierto) {
          menu.hidden = false;
          boton.classList.add("abierta");
          this._menuAbierto = { boton, menu };
        }
      });
      grupo.append(boton, menu);
      dock.append(grupo);
    }
    document.addEventListener("click", () => this._cerrarMenus());
    this.root.append(dock);
  }

  _cerrarMenus() {
    if (!this._menuAbierto) return;
    this._menuAbierto.menu.hidden = true;
    this._menuAbierto.boton.classList.remove("abierta");
    this._menuAbierto = null;
  }

  // --------------------------------- flotantes sobre la pieza seleccionada

  _construirFlotantes() {
    // Toolbar del gizmo: Mover / Estirar / Rotar / Eliminar.
    this.toolbar = el("div", "ctj-toolbar");
    this.toolbar.hidden = true;
    for (const boton of BOTONES_GIZMO) {
      const nodo = el("button", "ctj-gizmo-btn");
      nodo.type = "button";
      nodo.textContent = `${boton.icono} ${boton.etiqueta}`;
      nodo.addEventListener("click", () => {
        this.engine.setGizmoModo(boton.modo);
        for (const otro of this.toolbar.querySelectorAll(".ctj-gizmo-btn")) otro.classList.remove("activa");
        nodo.classList.add("activa");
      });
      this.toolbar.append(nodo);
    }
    const eliminar = el("button", "ctj-gizmo-btn ctj-peligro");
    eliminar.type = "button";
    eliminar.textContent = "🗑 Eliminar";
    eliminar.addEventListener("click", () => this.engine.borrarSeleccion());
    this.toolbar.append(eliminar);
    this.root.append(this.toolbar);

    // Panel de opciones de la pieza, flotando a la izquierda de la pieza.
    this.panelIzq = el("div", "ctj-flotante ctj-flotante-izq");
    const cabecera = el("div", "ctj-panel-cabecera");
    cabecera.append(el("strong", null, "Opciones de la pieza"), el("span", "ctj-contador", `${contarOpciones()}`));
    this.panelIzq.append(cabecera);

    this.buscador = el("input", "ctj-buscador");
    this.buscador.type = "search";
    this.buscador.placeholder = "Buscar opción…";
    this.buscador.addEventListener("input", () => this.refrescarOpciones());
    this.panelIzq.append(this.buscador);

    const pestañas = el("div", "ctj-categorias");
    for (const categoria of CATEGORIAS) {
      const boton = el("button", "ctj-categoria");
      boton.type = "button";
      boton.textContent = categoria.nombre;
      boton.addEventListener("click", () => {
        this.categoria = this.categoria === categoria.id ? null : categoria.id;
        for (const otra of pestañas.children) otra.classList.remove("activa");
        if (this.categoria) boton.classList.add("activa");
        this.refrescarOpciones();
      });
      pestañas.append(boton);
    }
    this.panelIzq.append(pestañas);

    this.chips = el("div", "ctj-chips");
    this.chips.hidden = true;
    this.panelIzq.append(this.chips);

    this.listaOpciones = el("div", "ctj-lista");
    this.panelIzq.append(this.listaOpciones);
    this.root.append(this.panelIzq);

    this.ocultarFlotantes();
  }

  /** El motor seleccionó (o soltó) una pieza: aparecen los flotantes. */
  alSeleccionar(bloque) {
    this.seleccion = bloque;
    if (!bloque) {
      this.ocultarFlotantes();
      return;
    }
    this.toolbar.hidden = false;
    this.panelIzq.hidden = false;
    this.toolbar.querySelectorAll(".ctj-gizmo-btn").forEach((nodo, index) => nodo.classList.toggle("activa", index === 0));
    this.refrescarChips();
    this.refrescarOpciones();
  }

  /** Chips de las opciones combinadas de la pieza; ✕ quita cada una. */
  refrescarChips() {
    if (!this.chips) return;
    const activas = this.engine.opcionesSeleccionadas?.() ?? [];
    this.chips.replaceChildren();
    this.chips.hidden = !activas.length;
    for (const efecto of activas) {
      const chip = el("span", "ctj-chip", efecto.nombre);
      const quitar = el("button", "ctj-chip-x", "✕");
      quitar.type = "button";
      quitar.title = "Quitar esta opción";
      quitar.addEventListener("click", () => this.engine.quitarOpcionSeleccionada(efecto.id));
      chip.append(quitar);
      this.chips.append(chip);
    }
  }

  ocultarFlotantes() {
    this.seleccion = null;
    if (this.toolbar) {
      this.toolbar.hidden = true;
      this.panelIzq.hidden = true;
    }
  }

  refrescarOpciones() {
    const resultados = buscarOpciones({
      texto: this.buscador.value,
      categoria: this.categoria,
      modo: this.engine.modo.id,
      limite: 50,
    });
    this.listaOpciones.replaceChildren();
    for (const opcion of resultados) {
      const item = el("button", "ctj-opcion");
      item.type = "button";
      item.append(el("strong", null, opcion.nombre), el("span", null, opcion.descripcion));
      item.addEventListener("click", () => {
        this.engine.aplicarOpcionSeleccionada(opcion.id);
        this.refrescarChips();
      });
      this.listaOpciones.append(item);
    }
    if (!resultados.length) this.listaOpciones.append(el("div", "ctj-vacio", "Sin resultados para este modo"));
  }

  /**
   * El motor proyecta la pieza seleccionada cada frame; toolbar y panel de
   * opciones se mueven solo cuando la posición cambia (nada de layout por
   * frame) y quedan SIEMPRE dentro de la ventana del editor (proyeccion.rect).
   */
  moverFlotantes(proyeccion) {
    if (!this.toolbar) return;
    if (!proyeccion.visible || !this.seleccion) {
      if (this._ultimaProyeccion?.visible) {
        this.toolbar.style.visibility = "hidden";
        this.panelIzq.style.visibility = "hidden";
        this._ultimaProyeccion = proyeccion;
      }
      return;
    }
    const { x, y } = proyeccion;
    if (this._ultimaProyeccion && Math.abs(this._ultimaProyeccion.x - x) < 0.5 && Math.abs(this._ultimaProyeccion.y - y) < 0.5) return;
    this._ultimaProyeccion = proyeccion;

    const r = proyeccion.rect ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const anchoPanel = 250;
    const xIzq = Math.max(r.left + 8, x - anchoPanel - 70);
    const xDer = Math.min(r.right - anchoPanel - 8, x + 70);
    const yPanel = Math.min(Math.max(r.top + 60, y - 140), r.bottom - 330);
    this.panelIzq.style.left = `${xIzq}px`;
    this.panelIzq.style.top = `${yPanel}px`;

    this.toolbar.style.left = `${Math.min(Math.max(r.left + 8, x - 120), r.right - 260)}px`;
    this.toolbar.style.top = `${Math.max(r.top + 60, y - 150)}px`;

    this.toolbar.style.visibility = "visible";
    this.panelIzq.style.visibility = "visible";
  }

  // --------------------------------------------- IA Ayudadora (panel fijo)

  _construirIA() {
    const panel = el("div", "ctj-panel-ia");
    this.panelIA = panel;

    const cabecera = el("div", "ctj-ia-cabecera");
    cabecera.append(el("strong", null, "🧠 IA Arquitecta 3D"));
    const plegar = el("button", "ctj-ia-plegar", "＞＜");
    plegar.type = "button";
    plegar.title = "Plegar / desplegar el chat";
    plegar.addEventListener("click", () => {
      const plegado = panel.classList.toggle("ctj-plegada");
      plegar.textContent = plegado ? "＜＞" : "＞＜";
    });
    cabecera.append(el("span", "ctj-ia-gratis", "Gratis en la Beta"), plegar);
    panel.append(cabecera);

    this.mensajes = el("div", "ctj-mensajes");
    this.mensajes.append(this._burbujaIA("¡Hola! Soy tu Mega-Cerebro Arquitecto 3D, gratis en la Beta. Pídeme «obby de lava con 20 etapas imposible», «torre infinita de 12 pisos», «arena PvP», «castillo» o «laberinto». También entiendo «borra todo», «agrega al final» y «pon un checkpoint»."));
    panel.append(this.mensajes);

    const sugerencias = el("div", "ctj-sugerencias");
    for (const texto of SUGERENCIAS) {
      const boton = el("button", "ctj-sugerencia", texto);
      boton.type = "button";
      boton.addEventListener("click", () => {
        this.entradaIA.value = texto;
        this.enviarPrompt();
      });
      sugerencias.append(boton);
    }
    panel.append(sugerencias);

    const fila = el("div", "ctj-fila-ia");
    this.entradaIA = el("textarea", "ctj-entrada");
    this.entradaIA.rows = 2;
    this.entradaIA.placeholder = "Describe tu construcción…";
    const enviar = el("button", "hud-button hud-primary", "Generar");
    enviar.type = "button";
    enviar.addEventListener("click", () => this.enviarPrompt());
    this.entradaIA.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        this.enviarPrompt();
      }
    });
    fila.append(this.entradaIA, enviar);
    panel.append(fila);

    this.root.append(panel);
  }

  _burbujaIA(texto) {
    const burbuja = el("div", "ctj-mensaje ctj-ia");
    burbuja.textContent = texto;
    return burbuja;
  }

  /** El Mega-Cerebro Arquitecto (ia.js) es local y GRATIS en la Beta. */
  enviarPrompt() {
    const prompt = this.entradaIA.value.trim();
    if (!prompt) return;
    this.entradaIA.value = "";

    const usuario = el("div", "ctj-mensaje ctj-usuario");
    usuario.textContent = prompt;
    this.mensajes.append(usuario);

    try {
      const respuesta = responderIA(prompt, {
        modo: this.engine.modo.id,
        jugadores: this.engine.jugadores,
        bloquesActuales: this.engine.aJSON().bloques,
        mapaActual: this.engine.aJSON(),
      });
      if (respuesta.mapa && Array.isArray(respuesta.mapa.bloques)) {
        const cargados = this.engine.cargarMapa(respuesta.mapa, { limpiar: respuesta.limpiar !== false });
        if (respuesta.modo && respuesta.modo !== this.engine.modo.id) this.setModo(respuesta.modo);
        this.mensajes.append(this._burbujaIA(respuesta.mensaje || `Listo: ${cargados} piezas en el mapa.`));
      } else {
        this.mensajes.append(this._burbujaIA(respuesta.mensaje || "…"));
      }
    } catch (error) {
      console.warn("[ia]", error?.message ?? error);
      this.mensajes.append(this._burbujaIA("Ups, esa idea me trastornó 😅 Prueba con otra frase: «obby de lava con 20 etapas»."));
    }
    this.mensajes.scrollTop = this.mensajes.scrollHeight;
  }

  // ---------------------------------------------- mapas: guardar y cargar

  abrirMapas() {
    this.modalMapas.hidden = false;
    this._refrescarMapasGuardados();
  }

  _refrescarMapasGuardados() {
    const contenedor = this.modalMapas.querySelector(".ctj-mapas-lista");
    contenedor.replaceChildren();
    const guardados = leerMapasGuardados();
    const nombres = Object.keys(guardados).sort();
    if (!nombres.length) contenedor.append(el("div", "ctj-vacio", "Todavía no guardas ningún mapa. Ponle nombre y pulsa Guardar."));
    for (const nombre of nombres) {
      const datos = guardados[nombre];
      const fila = el("div", "ctj-fila-lista");
      fila.append(
        el("strong", null, nombre),
        el("span", "ctj-fila-meta", `${datos.mapa?.bloques?.length ?? 0} piezas · ${EMOJIS_MODO[datos.modo] ?? "🎮"} ${datos.modo ?? "obby"}`),
      );
      const cargar = el("button", "hud-button hud-primary", "Cargar");
      cargar.type = "button";
      cargar.addEventListener("click", () => {
        this.engine.cargarMapa(datos.mapa);
        if (datos.modo) this.setModo(datos.modo);
        if (datos.jugadores) this.setJugadores(datos.jugadores);
        this.modalMapas.hidden = true;
        this.hud.toast(`Mapa «${nombre}» cargado`);
      });
      const exportar = el("button", "hud-button", "Código");
      exportar.type = "button";
      exportar.title = "Exportar como código corto CTJ1-…";
      exportar.addEventListener("click", () => {
        this.codigoSalida.value = mapaACodigo(datos.mapa);
        this.codigoSalida.select();
        navigator.clipboard?.writeText(this.codigoSalida.value).then(() => this.hud.toast("Código copiado al portapapeles")).catch(() => {});
      });
      const borrar = el("button", "hud-button ctj-peligro", "✕");
      borrar.type = "button";
      borrar.title = "Borrar este mapa guardado";
      borrar.addEventListener("click", () => {
        delete guardados[nombre];
        localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
        this._refrescarMapasGuardados();
      });
      fila.append(cargar, exportar, borrar);
      contenedor.append(fila);
    }
  }

  guardarMapaActual() {
    const nombre = this.nombreMapa.value.trim();
    if (!nombre) {
      this.hud.toast("Ponle un nombre al mapa");
      this.nombreMapa.focus();
      return;
    }
    const guardados = leerMapasGuardados();
    guardados[nombre] = {
      mapa: this.engine.aJSON(),
      modo: this.engine.modo.id,
      jugadores: this.engine.jugadores,
      fecha: Date.now(),
    };
    localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
    this.nombreMapa.value = "";
    this._refrescarMapasGuardados();
    this.hud.toast(`Mapa «${nombre}» guardado 💾`);
  }

  exportarMapaActual() {
    this.codigoSalida.value = mapaACodigo(this.engine.aJSON());
    this.codigoSalida.select();
    navigator.clipboard?.writeText(this.codigoSalida.value).then(() => this.hud.toast("Código copiado: compártelo con otros creadores")).catch(() => {});
  }

  importarCodigo() {
    try {
      const mapa = codigoAMapa(this.codigoEntrada.value);
      const cargados = this.engine.cargarMapa(mapa);
      this.modalMapas.hidden = true;
      this.codigoEntrada.value = "";
      this.hud.toast(`Mapa importado: ${cargados} piezas`);
    } catch (error) {
      this.hud.toast(error?.message ?? "Código inválido");
    }
  }

  // ------------------------------------------- publicar minijuego y lobby

  /** app.js conecta la sala para publicar minijuegos y listar el lobby. */
  conectarSala(room) {
    this.room = room;
    try {
      room.onMessage("minijuegos", (lista) => this.setMinijuegos(Array.isArray(lista) ? lista : []));
      room.send("minijuegos:listar");
    } catch (error) {
      console.warn("[lobby]", error?.message ?? error);
    }
  }

  setMinijuegos(lista) {
    this.minijuegos = lista;
    if (this.modalLobby && !this.modalLobby.hidden) this._refrescarLobby();
  }

  _misMinijuegos() {
    if (this.room) return this.minijuegos;
    return leerPublicadosLocales();
  }

  abrirPublicar() {
    this.modalPublicar.hidden = false;
    const estado = this.modalPublicar.querySelector(".ctj-publicar-estado");
    estado.textContent = `Se publica en el lobby de la sala para hasta ${this.engine.jugadores} jugadores · Modo ${this.engine.modo.nombre} · ${this.engine.aJSON().bloques.length} piezas`;
  }

  publicarMinijuego() {
    const nombre = this.nombrePublicar.value.trim() || `Minijuego de ${this.engine.modo.nombre}`;
    const datos = {
      nombre: nombre.slice(0, 40),
      modo: this.engine.modo.id,
      max: this.engine.jugadores,
      mapa: this.engine.aJSON(),
    };
    if (this.room) {
      try {
        this.room.send("publicar", datos);
        this.hud.toast("Minijuego publicado en el lobby 🚀");
      } catch (error) {
        console.warn("[publicar]", error?.message ?? error);
        this._publicarLocal(datos);
      }
    } else {
      this._publicarLocal(datos);
    }
    if (this._proyectoActual) {
      const guardados = leerMapasGuardados();
      if (guardados[this._proyectoActual]) {
        guardados[this._proyectoActual].publicado = true;
        localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
      }
    }
    this.modalPublicar.hidden = true;
    this.nombrePublicar.value = "";
  }

  _publicarLocal(datos) {
    const lista = leerPublicadosLocales();
    lista.unshift({ ...datos, id: `local-${Date.now()}`, autor: "tú", local: true });
    while (lista.length > MAX_PUBLICADOS) lista.pop();
    localStorage.setItem(CLAVE_PUBLICADOS, JSON.stringify(lista));
    this.minijuegos = lista;
    this.hud.toast("Minijuego publicado en este dispositivo (sin sala) 🚀");
  }

  abrirLobby() {
    this.modalLobby.hidden = false;
    if (this.room) {
      try {
        this.room.send("minijuegos:listar");
      } catch {}
    }
    this._refrescarLobby();
  }

  _refrescarLobby() {
    const contenedor = this.modalLobby.querySelector(".ctj-lobby-lista");
    contenedor.replaceChildren();
    const lista = this._misMinijuegos();
    if (!lista.length) {
      contenedor.append(el("div", "ctj-vacio", "Nadie ha publicado minijuegos todavía. Crea el tuyo y pulsa 🚀 Publicar."));
      return;
    }
    for (const minijuego of lista) {
      const fila = el("div", "ctj-fila-lista");
      fila.append(
        el("strong", null, minijuego.nombre ?? "Sin nombre"),
        el("span", "ctj-fila-meta", `${EMOJIS_MODO[minijuego.modo] ?? "🎮"} ${minijuego.modo ?? "obby"} · máx. ${minijuego.max ?? 12} jugadores · por ${minijuego.autor ?? "?"}${minijuego.local ? " (local)" : ""}`),
      );
      const jugar = el("button", "hud-button hud-primary", "▶ Jugar");
      jugar.type = "button";
      jugar.addEventListener("click", () => this.jugarMinijuego(minijuego));
      fila.append(jugar);
      contenedor.append(fila);
    }
  }

  jugarMinijuego(minijuego) {
    if (!minijuego?.mapa || !Array.isArray(minijuego.mapa.bloques)) {
      this.hud.toast("Ese minijuego no tiene mapa válido");
      return;
    }
    this.modalLobby.hidden = true;
    if (minijuego.modo && minijuego.modo !== this.engine.modo.id) this.setModo(minijuego.modo);
    if (minijuego.max) this.setJugadores(minijuego.max);
    this.engine.cargarMapa(minijuego.mapa, { undo: false });
    if (this.engine.estado === "edicion") this.alternarPrueba();
    this.hud.toast(`Jugando «${minijuego.nombre}» — ⧉ Volver al editor cuando quieras`);
  }

  // ------------------------------------------------ modales del estudio

  _construirModales() {
    const fondoMapas = el("div", "ctj-modal-fondo");
    fondoMapas.hidden = true;
    const modalMapas = el("div", "hud-panel ctj-modal");
    modalMapas.append(el("h2", null, "🗺️ Mis Mapas"));

    const filaGuardar = el("div", "ctj-fila-form");
    this.nombreMapa = el("input", "ctj-entrada");
    this.nombreMapa.placeholder = "Nombre del mapa…";
    this.nombreMapa.maxLength = 40;
    const guardar = el("button", "hud-button hud-primary", "💾 Guardar actual");
    guardar.type = "button";
    guardar.addEventListener("click", () => this.guardarMapaActual());
    const exportarActual = el("button", "hud-button", "📤 Exportar");
    exportarActual.type = "button";
    exportarActual.title = "Genera un código corto CTJ1-… con el mapa actual";
    exportarActual.addEventListener("click", () => this.exportarMapaActual());
    filaGuardar.append(this.nombreMapa, guardar, exportarActual);
    modalMapas.append(filaGuardar);

    modalMapas.append(el("div", "ctj-mapas-lista ctj-lista-modal"));
    this.codigoEntrada = el("textarea", "ctj-entrada");
    this.codigoEntrada.rows = 2;
    this.codigoEntrada.placeholder = "Pega aquí un código CTJ1-… para importar un mapa";
    const filaImportar = el("div", "ctj-fila-form");
    const importar = el("button", "hud-button hud-primary", "📥 Importar");
    importar.type = "button";
    importar.addEventListener("click", () => this.importarCodigo());
    filaImportar.append(this.codigoEntrada, importar);
    modalMapas.append(filaImportar);

    this.codigoSalida = el("textarea", "ctj-entrada");
    this.codigoSalida.rows = 2;
    this.codigoSalida.readOnly = true;
    this.codigoSalida.placeholder = "El código CTJ1-… del mapa exportado aparece aquí";
    modalMapas.append(this.codigoSalida);

    const cerrarMapas = el("button", "hud-button hud-primary", "Cerrar");
    cerrarMapas.type = "button";
    cerrarMapas.addEventListener("click", () => (fondoMapas.hidden = true));
    modalMapas.append(cerrarMapas);
    fondoMapas.append(modalMapas);
    fondoMapas.addEventListener("click", (event) => {
      if (event.target === fondoMapas) fondoMapas.hidden = true;
    });
    this.modalMapas = fondoMapas;

    const fondoPublicar = el("div", "ctj-modal-fondo");
    fondoPublicar.hidden = true;
    const modalPublicar = el("div", "hud-panel ctj-modal");
    modalPublicar.append(el("h2", null, "🚀 Publicar minijuego"));
    modalPublicar.append(el("p", "ctj-modal-nota", "Tu mapa aparece en el 🏟️ Lobby de la sala; otros jugadores lo juegan a pantalla completa con su avatar de Legion (límite 1-12)."));
    const estadoPublicar = el("p", "ctj-publicar-estado");
    modalPublicar.append(estadoPublicar);
    this.nombrePublicar = el("input", "ctj-entrada");
    this.nombrePublicar.placeholder = "Nombre del minijuego…";
    this.nombrePublicar.maxLength = 40;
    modalPublicar.append(this.nombrePublicar);
    const filaPublicar = el("div", "ctj-fila-form");
    const confirmar = el("button", "hud-button hud-primary", "Publicar");
    confirmar.type = "button";
    confirmar.addEventListener("click", () => this.publicarMinijuego());
    const cancelar = el("button", "hud-button", "Cancelar");
    cancelar.type = "button";
    cancelar.addEventListener("click", () => (fondoPublicar.hidden = true));
    filaPublicar.append(confirmar, cancelar);
    modalPublicar.append(filaPublicar);
    fondoPublicar.append(modalPublicar);
    fondoPublicar.addEventListener("click", (event) => {
      if (event.target === fondoPublicar) fondoPublicar.hidden = true;
    });
    this.modalPublicar = fondoPublicar;

    const fondoLobby = el("div", "ctj-modal-fondo");
    fondoLobby.hidden = true;
    const modalLobby = el("div", "hud-panel ctj-modal");
    modalLobby.append(el("h2", null, "🏟️ Lobby de minijuegos"));
    modalLobby.append(el("p", "ctj-modal-nota", "Mapas publicados por los creadores de esta sala. Entra, juega y vuelve al editor con ⧉."));
    modalLobby.append(el("div", "ctj-lobby-lista ctj-lista-modal"));
    const cerrarLobby = el("button", "hud-button hud-primary", "Cerrar");
    cerrarLobby.type = "button";
    cerrarLobby.addEventListener("click", () => (fondoLobby.hidden = true));
    modalLobby.append(cerrarLobby);
    fondoLobby.append(modalLobby);
    fondoLobby.addEventListener("click", (event) => {
      if (event.target === fondoLobby) fondoLobby.hidden = true;
    });
    this.modalLobby = fondoLobby;

    this.root.append(fondoMapas, fondoPublicar, fondoLobby);
  }

  // ------------------------------------------------------- menú principal

  _construirInicio() {
    const inicio = el("div", "ctj-inicio");
    this.inicio = inicio;

    const logo = el("div", "ctj-logo", "🎮 CREA TU JUEGO");
    const sub = el("div", "ctj-sub", "Beta · construye, publica y juega minijuegos 3D con tu avatar de Legion");
    const botones = el("div", "ctj-inicio-botones");

    const btnCrear = el("button", "ctj-btn-gigante ctj-btn-crear");
    btnCrear.type = "button";
    btnCrear.append(el("span", "ctj-btn-icono", "🛠️"), el("span", "ctj-btn-texto", "CREA TU JUEGO"), el("small", null, "Editor Pro con IA Ayudadora"));
    btnCrear.addEventListener("click", () => this._pestanaInicio("crear"));

    const btnJugar = el("button", "ctj-btn-gigante ctj-btn-jugar");
    btnJugar.type = "button";
    btnJugar.append(el("span", "ctj-btn-icono", "🎮"), el("span", "ctj-btn-texto", "PRUEBA JUEGOS"), el("small", null, "Catálogo de minijuegos publicados"));
    btnJugar.addEventListener("click", () => this._pestanaInicio("jugar"));

    botones.append(btnCrear, btnJugar);

    const panel = el("div", "hud-panel ctj-panel-inicio");
    this.tabCrear = el("div", "ctj-tab-contenido");
    this.tabJugar = el("div", "ctj-tab-contenido");
    panel.append(this.tabCrear, this.tabJugar);

    const filaTitulo = el("div", "ctj-inicio-fila");
    this.tituloProyectos = el("strong", "ctj-inicio-titulo", `Mis proyectos (0/${MAX_PROYECTOS})`);
    const nuevo = el("button", "hud-button hud-primary", "➕ Nuevo");
    nuevo.type = "button";
    nuevo.addEventListener("click", () => this._nuevoProyecto());
    filaTitulo.append(this.tituloProyectos, nuevo);
    this.listaProyectos = el("div", "ctj-lista-modal");
    this.tabCrear.append(filaTitulo, this.listaProyectos);

    const filaBuscar = el("div", "ctj-inicio-fila");
    this.buscarJuegos = el("input", "ctj-entrada");
    this.buscarJuegos.placeholder = "Buscar juegos…";
    this.buscarJuegos.addEventListener("input", () => this._refrescarCatalogo());
    filaBuscar.append(this.buscarJuegos);

    const filaCodigo = el("div", "ctj-inicio-fila");
    this.codigoJugar = el("input", "ctj-entrada");
    this.codigoJugar.placeholder = "Pega un código CTJ1-… para importar y jugar";
    const importar = el("button", "hud-button", "🔗 Importar");
    importar.type = "button";
    importar.addEventListener("click", () => this._importarCodigoJugar());
    filaCodigo.append(this.codigoJugar, importar);

    this.tarjetasCatalogo = el("div", "ctj-tarjetas");
    this.tabJugar.append(filaBuscar, filaCodigo, this.tarjetasCatalogo);

    inicio.append(logo, sub, botones, panel);
    this.root.append(inicio);
  }

  _pestanaInicio(cual) {
    this.inicio.hidden = false;
    document.body.classList.add("ctj-en-inicio");
    const crear = cual === "crear";
    this.tabCrear.hidden = !crear;
    this.tabJugar.hidden = crear;
    if (crear) this._refrescarProyectos();
    else this._refrescarCatalogo();
  }

  abrirInicio() {
    this._pestanaInicio("crear");
  }

  irEditor() {
    this.inicio.hidden = true;
    document.body.classList.remove("ctj-en-inicio");
  }

  _refrescarProyectos() {
    const guardados = leerMapasGuardados();
    const nombres = Object.keys(guardados).sort((a, b) => (guardados[b].fecha ?? 0) - (guardados[a].fecha ?? 0));
    this.tituloProyectos.textContent = `Mis proyectos (${nombres.length}/${MAX_PROYECTOS})`;
    const contenedor = this.listaProyectos;
    contenedor.replaceChildren();
    if (!nombres.length) {
      contenedor.append(el("div", "ctj-vacio", "Aún no tienes proyectos. Pulsa ➕ Nuevo y construye con el dock de piezas o pídeselo a la IA."));
      return;
    }
    for (const nombre of nombres) {
      const datos = guardados[nombre];
      const fila = el("div", "ctj-fila-lista");
      fila.append(
        el("strong", null, nombre),
        el("span", "ctj-fila-meta", `${datos.mapa?.bloques?.length ?? 0} piezas · ${EMOJIS_MODO[datos.modo] ?? "🎮"} ${datos.modo ?? "obby"}${datos.publicado ? " · 🌐 publicado" : ""}`),
      );
      const abrir = el("button", "hud-button hud-primary", "✏️ Abrir");
      abrir.type = "button";
      abrir.addEventListener("click", () => this.abrirProyecto(nombre));
      const publicar = el("button", "hud-button", "🌐 Publicar");
      publicar.type = "button";
      publicar.title = "Publica este juego en el lobby (1-12 jugadores)";
      publicar.addEventListener("click", () => this.publicarProyecto(nombre));
      const borrar = el("button", "hud-button ctj-peligro", "✕");
      borrar.type = "button";
      borrar.title = "Borrar proyecto";
      borrar.addEventListener("click", () => this._borrarProyecto(nombre));
      fila.append(abrir, publicar, borrar);
      contenedor.append(fila);
    }
  }

  _nuevoProyecto() {
    const guardados = leerMapasGuardados();
    if (Object.keys(guardados).length >= MAX_PROYECTOS) {
      this.hud.toast(`Límite Beta: ${MAX_PROYECTOS} juegos por creador. Borra uno para crear otro.`);
      return;
    }
    this._proyectoActual = null;
    this.engine.cargarMapa({ version: 2, bloques: [] }, { undo: false });
    this.irEditor();
    this.hud.toast("Lienzo nuevo: construye con el dock o pídeselo a la IA ✨");
  }

  abrirProyecto(nombre) {
    const datos = leerMapasGuardados()[nombre];
    if (!datos?.mapa) return;
    this._proyectoActual = nombre;
    this.engine.cargarMapa(datos.mapa, { undo: false });
    if (datos.modo) this.setModo(datos.modo);
    if (datos.jugadores) this.setJugadores(datos.jugadores);
    this.irEditor();
    this.hud.toast(`Proyecto «${nombre}» abierto ✏️`);
  }

  _borrarProyecto(nombre) {
    const guardados = leerMapasGuardados();
    delete guardados[nombre];
    localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
    if (this._proyectoActual === nombre) this._proyectoActual = null;
    this._refrescarProyectos();
    this.hud.toast(`Proyecto «${nombre}» borrado 🗑️`);
  }

  publicarProyecto(nombre) {
    const datos = leerMapasGuardados()[nombre];
    if (!datos?.mapa) return;
    if (this.engine.estado !== "edicion") this.alternarPrueba();
    this._proyectoActual = nombre;
    this.engine.cargarMapa(datos.mapa, { undo: false });
    if (datos.modo) this.setModo(datos.modo);
    if (datos.jugadores) this.setJugadores(datos.jugadores);
    this.irEditor();
    this.abrirPublicar();
    this.hud.toast(`Publicando «${nombre}» 🌐`);
  }

  guardarProyecto() {
    const mapa = this.engine.aJSON();
    if (!mapa.bloques.length) {
      this.hud.toast("No hay nada que guardar todavía");
      return;
    }
    const guardados = leerMapasGuardados();
    if (this._proyectoActual && guardados[this._proyectoActual]) {
      Object.assign(guardados[this._proyectoActual], { mapa, modo: this.engine.modo.id, jugadores: this.engine.jugadores, fecha: Date.now() });
    } else {
      if (Object.keys(guardados).length >= MAX_PROYECTOS) {
        this.hud.toast(`Límite Beta: ${MAX_PROYECTOS} juegos por creador`);
        return;
      }
      let n = 1;
      let nombre = `Mi juego ${n}`;
      while (guardados[nombre]) {
        n += 1;
        nombre = `Mi juego ${n}`;
      }
      guardados[nombre] = { mapa, modo: this.engine.modo.id, jugadores: this.engine.jugadores, fecha: Date.now() };
      this._proyectoActual = nombre;
    }
    localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
    this.hud.toast(`Proyecto guardado 💾 (autoguardado cada 15 s)`);
  }

  _autoGuardar() {
    if (this.engine.estado !== "edicion") return;
    const mapa = this.engine.aJSON();
    if (!mapa.bloques.length) return;
    if (this._proyectoActual) {
      const guardados = leerMapasGuardados();
      if (guardados[this._proyectoActual]) {
        Object.assign(guardados[this._proyectoActual], { mapa, modo: this.engine.modo.id, jugadores: this.engine.jugadores, fecha: Date.now() });
        localStorage.setItem(CLAVE_MAPAS, JSON.stringify(guardados));
      }
      return;
    }
    localStorage.setItem(CLAVE_PROYECTO, JSON.stringify({ mapa, modo: this.engine.modo.id, jugadores: this.engine.jugadores, fecha: Date.now() }));
  }

  _tarjetasJuegos() {
    const buscar = (this.buscarJuegos?.value ?? "").toLowerCase().trim();
    const ejemplos = mapasEjemplo();
    const publicados = Object.entries(leerMapasGuardados())
      .filter(([, datos]) => datos.publicado)
      .map(([nombre, datos]) => ({ id: `proy-${nombre}`, nombre, mapa: datos.mapa, modo: datos.modo, max: datos.jugadores, autor: "tú" }));
    const sala = this._misMinijuegos();
    const todos = [...ejemplos, ...publicados, ...sala];
    const vistos = new Set();
    return todos.filter((juego) => {
      const clave = `${juego.nombre ?? ""}:${juego.mapa?.bloques?.length ?? 0}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      if (!buscar) return true;
      return `${juego.nombre ?? ""} ${juego.modo ?? ""} ${juego.autor ?? ""}`.toLowerCase().includes(buscar);
    });
  }

  _refrescarCatalogo() {
    const contenedor = this.tarjetasCatalogo;
    contenedor.replaceChildren();
    const lista = this._tarjetasJuegos();
    if (!lista.length) {
      contenedor.append(el("div", "ctj-vacio", "No hay juegos con ese nombre. Importa un código CTJ1- o publica el tuyo con 🚀."));
      return;
    }
    for (const juego of lista) {
      const tarjeta = el("div", "ctj-tarjeta");
      tarjeta.append(
        el("div", "ctj-tarjeta-icono", juego.ejemplo ? juego.emoji : EMOJIS_MODO[juego.modo] ?? "🎮"),
        el("strong", null, juego.nombre ?? "Sin nombre"),
        el("span", "ctj-fila-meta", `${EMOJIS_MODO[juego.modo] ?? "🎮"} ${juego.modo ?? "obby"} · máx. ${juego.max ?? 12} jugadores · por ${juego.autor ?? "?"}${juego.ejemplo ? " · ejemplo" : ""}`),
      );
      const jugar = el("button", "hud-button hud-primary", "▶ Jugar");
      jugar.type = "button";
      jugar.addEventListener("click", () => this._jugarDesdeCatalogo(juego));
      tarjeta.append(jugar);
      contenedor.append(tarjeta);
    }
  }

  _jugarDesdeCatalogo(juego) {
    if (!juego?.mapa || !Array.isArray(juego.mapa.bloques)) {
      this.hud.toast("Ese juego no tiene mapa válido");
      return;
    }
    this.irEditor();
    if (this.engine.estado !== "edicion") this.alternarPrueba();
    this.engine.cargarMapa(juego.mapa, { undo: false });
    if (juego.modo && juego.modo !== this.engine.modo.id) this.setModo(juego.modo);
    if (juego.max) this.setJugadores(juego.max);
    this.alternarPrueba();
    this.hud.toast(`Jugando «${juego.nombre}» — ⧉ Volver al editor cuando quieras`);
  }

  _importarCodigoJugar() {
    try {
      const mapa = codigoAMapa(this.codigoJugar.value);
      this._jugarDesdeCatalogo({ id: "importado", nombre: "Juego importado", mapa, modo: null, max: null, autor: "código" });
      this.codigoJugar.value = "";
    } catch (error) {
      this.hud.toast(error?.message ?? "Código inválido");
    }
  }

  // ------------------------------------------------------------- varios

  _evitarAreasBoxity() {
    const ajustar = () => {
      let tope = 65;
      for (const area of this.sdk.ui.reservedAreas()) tope = Math.max(tope, area.top + area.height + GAP);
      const esquina = document.querySelector(".hud-corner");
      if (esquina) {
        const caja = esquina.getBoundingClientRect();
        if (caja.height) tope = Math.max(tope, caja.bottom + GAP);
      }
      document.documentElement.style.setProperty("--ctj-top", `${tope}px`);
    };
    this.sdk.ui.onReservedAreasChange(ajustar);
    new ResizeObserver(ajustar).observe(document.body);
  }
}
