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
const GAP = 8;

/** Sugerencias rápidas para probar el Mega-Cerebro Arquitecto con un clic. */
const SUGERENCIAS = [
  "🌋 Obby de Lava 20 etapas",
  "🗼 Torre Infinita",
  "⚔️ Arena PvP",
  "🏰 Castillo",
];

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
    this._evitarAreasBoxity();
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

    this.botonPrueba = el("button", "hud-button hud-primary ctj-prueba");
    this.botonPrueba.type = "button";
    this.botonPrueba.textContent = "▶ PRUEBA";
    this.botonPrueba.addEventListener("click", () => this.alternarPrueba());

    barra.append(this.selectorModo, grupoJugadores, this.botonPrueba);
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
    this.refrescarOpciones();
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
        for (const otro of this.listaOpciones.children) otro.classList.remove("elegida");
        item.classList.add("elegida");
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
