/**
 * Controlador de la UI de Crea tu Juego (Beta).
 *
 * Barra superior (selector de modos, límite de jugadores 1-100, ▶ PRUEBA,
 * contador de Créditos IA y tienda modal de Gems), panel izquierdo de opciones
 * con buscador instantáneo y pincel, y panel derecho de la IA Ayudadora.
 * Construido con los tokens del kit de Boxity (hud-button, hud-panel...).
 * La barra respeta las áreas reservadas de Boxity (toolbar y chat).
 */
import { contarOpciones, buscarOpciones, CATEGORIAS } from "./opciones";
import { JUGADORES_MAX, listaModos, rangoJugadores, sujetarJugadores } from "./modos";

const CLAVE_CREDITOS = "ctj-creditos-ia";
const COSTE_IA = 2;
const GAP = 8;

/** Planes de Créditos IA que se pagan con Gems de Boxity (Legion.SDK.bux). */
const PLANES = [
  { id: "creditos-100", nombre: "Bolsa Inicial", creditos: 100, gems: 50 },
  { id: "creditos-500", nombre: "Bolsa Pro", creditos: 500, gems: 200 },
  { id: "creditos-2000", nombre: "Bolsa Mega", creditos: 2000, gems: 650 },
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
    this.categoria = "colisiones";

    this.root = el("div", "ctj-root");
    document.getElementById("ui").append(this.root);
    this._creditos = Number(localStorage.getItem(CLAVE_CREDITOS) ?? 250) || 0;
    this._construirBarra();
    this._construirPanelOpciones();
    this._construirPanelIA();
    this._construirTienda();
    this._evitarAreasBoxity();
    this.refrescarTodo();
  }

  // ------------------------------------------------------------- créditos

  get creditos() {
    return this._creditos;
  }

  ganarCreditos(n) {
    this._creditos += n;
    localStorage.setItem(CLAVE_CREDITOS, String(this._creditos));
    this.contadorCreditos.textContent = `${this._creditos} Créditos IA`;
  }

  gastarCreditos(n) {
    if (this._creditos < n) {
      this.hud.toast("Te faltan Créditos IA: abre la tienda de Gems");
      this.abrirTienda();
      return false;
    }
    this.ganarCreditos(-n);
    return true;
  }

  // ---------------------------------------------------------- barra superior

  _construirBarra() {
    const barra = el("div", "ctj-topbar");
    this.barra = barra;

    this.selectorModo = el("div", "ctj-modos");
    for (const modo of listaModos()) {
      const boton = el("button", "ctj-modo");
      boton.type = "button";
      boton.textContent = modo.nombre;
      boton.style.setProperty("--modo-color", modo.color);
      boton.addEventListener("click", () => this.setModo(modo.id));
      this.selectorModo.append(boton);
    }

    const grupoJugadores = el("div", "ctj-jugadores");
    this.jugadoresNumero = el("span", "ctj-jugadores-n", "8");
    this.jugadoresRango = el("input");
    this.jugadoresRango.type = "range";
    this.jugadoresRango.min = "1";
    this.jugadoresRango.max = String(JUGADORES_MAX);
    this.jugadoresRango.value = "8";
    this.jugadoresRango.setAttribute("aria-label", "Límite de jugadores de la sala");
    this.jugadoresRango.addEventListener("input", () => this.setJugadores(Number(this.jugadoresRango.value)));
    grupoJugadores.append(this.jugadoresNumero, this.jugadoresRango);

    this.botonPrueba = el("button", "hud-button hud-primary ctj-prueba");
    this.botonPrueba.type = "button";
    this.botonPrueba.textContent = "▶ PRUEBA";
    this.botonPrueba.addEventListener("click", () => this.alternarPrueba());

    this.contadorCreditos = el("div", "hud-button ctj-creditos", `${this._creditos} Créditos IA`);

    this.botonGems = el("button", "hud-button hud-shop ctj-gems");
    this.botonGems.type = "button";
    this.botonGems.textContent = "💎 Gems";
    this.botonGems.addEventListener("click", () => this.abrirTienda());

    const toggles = el("div", "ctj-toggles");
    const botonOpciones = el("button", "hud-button ctj-toggle", "Opciones");
    botonOpciones.addEventListener("click", () => this.panelOpciones.classList.toggle("ctj-abierta"));
    const botonIA = el("button", "hud-button ctj-toggle", "IA");
    botonIA.addEventListener("click", () => this.panelIA.classList.toggle("ctj-abierta"));
    toggles.append(botonOpciones, botonIA);

    barra.append(this.selectorModo, grupoJugadores, this.botonPrueba, this.contadorCreditos, this.botonGems, toggles);
    this.root.append(barra);
  }

  setModo(id) {
    const modo = this.engine.setModo(id);
    for (const boton of this.selectorModo.children) boton.classList.toggle("activa", boton.textContent === modo.nombre);
    this.setJugadores(this.engine.jugadores);
    this.hud.toast(`Modo ${modo.nombre}: ${modo.descripcion}`);
  }

  setJugadores(valor) {
    const [min, max] = rangoJugadores(this.engine.modo.id);
    const sujetado = sujetarJugadores(this.engine.modo.id, valor);
    this.engine.setJugadores(sujetado);
    this.jugadoresRango.min = String(min);
    this.jugadoresRango.max = String(max);
    this.jugadoresRango.value = String(sujetado);
    this.jugadoresNumero.textContent = `${sujetado} jug.`;
  }

  alternarPrueba() {
    if (this.engine.estado === "edicion") {
      this.engine.empezarPrueba();
      this.botonPrueba.textContent = "⏹ VOLVER AL EDITOR";
      this.botonPrueba.classList.remove("hud-primary");
      this.botonPrueba.classList.add("hud-ad");
      this.panelOpciones.classList.remove("ctj-abierta");
    } else {
      this.engine.terminarPrueba();
      this.botonPrueba.textContent = "▶ PRUEBA";
      this.botonPrueba.classList.add("hud-primary");
      this.botonPrueba.classList.remove("hud-ad");
    }
  }

  // -------------------------------------------------------- panel izquierdo

  _construirPanelOpciones() {
    const panel = el("div", "ctj-panel ctj-izquierda");
    this.panelOpciones = panel;

    const cabecera = el("div", "ctj-panel-cabecera");
    cabecera.append(el("strong", null, "Opciones"), el("span", "ctj-contador", `${contarOpciones()} disponibles`));
    panel.append(cabecera);

    this.buscador = el("input", "ctj-buscador");
    this.buscador.type = "search";
    this.buscador.placeholder = "Buscar opción…";
    this.buscador.addEventListener("input", () => this.refrescarOpciones());
    panel.append(this.buscador);

    const pestañas = el("div", "ctj-categorias");
    for (const categoria of CATEGORIAS) {
      const boton = el("button", "ctj-categoria");
      boton.type = "button";
      boton.textContent = categoria.nombre;
      boton.style.setProperty("--cat-color", categoria.color);
      boton.addEventListener("click", () => {
        this.categoria = this.categoria === categoria.id ? null : categoria.id;
        for (const otra of pestañas.children) otra.classList.remove("activa");
        if (this.categoria) boton.classList.add("activa");
        this.refrescarOpciones();
      });
      pestañas.append(boton);
    }
    panel.append(pestañas);

    this.listaOpciones = el("div", "ctj-lista");
    panel.append(this.listaOpciones);

    const pie = el("div", "ctj-panel-pie");
    this.infoPincel = el("span", "ctj-pincel");
    const borrar = el("button", "hud-button hud-shop", "Borrar selección");
    borrar.type = "button";
    borrar.addEventListener("click", () => this.engine.borrarSeleccion());
    pie.append(this.infoPincel, borrar);
    panel.append(pie);

    this.root.append(panel);
  }

  refrescarOpciones() {
    const resultados = buscarOpciones({
      texto: this.buscador.value,
      categoria: this.categoria,
      limite: 60,
    });
    this.listaOpciones.replaceChildren();
    for (const opcion of resultados) {
      const item = el("button", "ctj-opcion");
      item.type = "button";
      item.append(el("strong", null, opcion.nombre), el("span", null, opcion.descripcion));
      item.addEventListener("click", () => this.elegirOpcion(opcion, item));
      this.listaOpciones.append(item);
    }
    if (!resultados.length) this.listaOpciones.append(el("div", "ctj-vacio", "Sin resultados"));
  }

  elegirOpcion(opcion, item) {
    for (const otro of this.listaOpciones.children) otro.classList.remove("elegida");
    item.classList.add("elegida");
    const esBloqueColor = opcion.params?.color != null && opcion.params?.tamaño != null;
    this.engine.setPincel({
      color: opcion.params?.color ?? this.engine.pincel.color,
      tamaño: esBloqueColor ? opcion.params.tamaño : 1,
      opcion: opcion.id,
    });
    this.infoPincel.textContent = `Pincel: ${opcion.nombre}`;
  }

  // ---------------------------------------------------------- panel derecho

  _construirPanelIA() {
    const panel = el("div", "ctj-panel ctj-derecha");
    this.panelIA = panel;

    const cabecera = el("div", "ctj-panel-cabecera");
    cabecera.append(el("strong", null, "🤖 IA Ayudadora"), el("span", "ctj-contador", `${COSTE_IA} créditos por mapa`));
    panel.append(cabecera);

    this.mensajes = el("div", "ctj-mensajes");
    this.mensajes.append(this._burbujaIA("Describe tu mapa y genero los bloques en JSON. Prueba: «obby con lava y 3 checkpoints» o «arena con muros rojos»."));
    panel.append(this.mensajes);

    const fila = el("div", "ctj-fila-ia");
    this.entradaIA = el("textarea", "ctj-entrada");
    this.entradaIA.rows = 2;
    this.entradaIA.placeholder = "Ej.: torre azul con trampolines y monedas…";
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

  enviarPrompt() {
    const prompt = this.entradaIA.value.trim();
    if (!prompt) return;
    if (!this.gastarCreditos(COSTE_IA)) return;
    this.entradaIA.value = "";

    const usuario = el("div", "ctj-mensaje ctj-usuario");
    usuario.textContent = prompt;
    this.mensajes.append(usuario);

    const { mapa, modo, resumen } = this._generarMapa(prompt);
    const cargados = this.engine.cargarMapa(mapa);
    if (modo) this.setModo(modo);
    this.mensajes.append(this._burbujaIA(`${resumen} Cargué ${cargados} bloques.`));
    this.mensajes.scrollTop = this.mensajes.scrollHeight;
  }

  /**
   * La IA Ayudadora (beta local): convierte el prompt en un mapa JSON de
   * bloques. Reconoce estructuras, colores y efectos por palabras clave.
   */
  _generarMapa(prompt) {
    const texto = prompt.toLowerCase();
    const color = this._colorDe(texto) ?? 0x8fd16f;
    const bloques = [];
    const push = (x, y, z, c, opcion = null, tamaño = 1) => bloques.push({ x, y, z, color: c, opcion, tamaño });

    const conCheckpoints = /checkpoint|chequeo|guardar/.test(texto) || /obby/.test(texto);
    const conLava = /lava|fuego|pinchos|peligro/.test(texto);
    const conMonedas = /moneda|coin|dinero/.test(texto);
    const conTrampolines = /trampol[ií]n|rebote|salto/.test(texto);
    const conMeta = /meta|final|goal|llegar/.test(texto) || /obby/.test(texto);
    const modo = /obby/.test(texto) ? "obby" : /arena|pelea|lucha|combate/.test(texto) ? "actions" : /historia|narrativ/.test(texto) ? "historia" : /rpg|misi[óo]n/.test(texto) ? "rpg" : /solo|single/.test(texto) ? "single" : null;

    const opcionDe = (tipo, fuerza) => this._idOpcion(tipo, fuerza);
    const lavaId = conLava ? opcionDe("lava", 1) : null;
    const reboteId = conTrampolines ? opcionDe("rebote", 1.75) : null;
    const checkpointId = conCheckpoints ? opcionDe("checkpoint", 1) : null;
    const monedaId = conMonedas ? opcionDe("moneda", 1) : null;
    const metaId = conMeta ? opcionDe("meta", 1) : null;

    const escalones = (Number(texto.match(/(\d+)\s*(escal|paso|nivel)/)?.[1]) || 6);
    const alto = (Number(texto.match(/(\d+)\s*(alto|torre|pisos?)/)?.[1]) || 5);
    const largo = (Number(texto.match(/(\d+)\s*(largo|metros|bloques)/)?.[1]) || 10);

    let checkpointsPuestos = 0;
    const cadaCheckpoint = Math.max(2, Math.floor(escalones / 3));

    if (/torre/.test(texto)) {
      for (let i = 0; i < Math.min(alto, 20); i++) {
        push(0, i + 0.5, -i * 3, color);
        if (i > 0 && i % 3 === 0) push(3, i + 0.5, -i * 3, 0xffd93d, reboteId ?? checkpointId);
      }
      push(0, Math.min(alto, 20) + 0.5, -Math.min(alto, 20) * 3, 0xffffff, metaId);
    } else if (/muro|pared|arena|recinto/.test(texto)) {
      for (let i = -largo; i <= largo; i += 2) {
        push(i, 0.5, -largo, color, i % 6 === 0 ? lavaId : null);
        push(i, 0.5, largo, color);
      }
      for (let j = -largo + 2; j < largo; j += 2) {
        push(-largo, 0.5, j, color);
        push(largo, 0.5, j, color);
      }
      for (let k = 0; k < 4; k++) push((k - 1.5) * 4, 0.5, 0, 0xffd93d, reboteId);
    } else {
      for (let i = 0; i < escalones; i++) {
        const x = i * 3;
        const y = 0.5 + i * 1.5;
        push(x, y, 0, color);
        if (conLava && i > 0) push(x, y - 1.5, 3, 0xff5722, lavaId);
        if (conTrampolines && i % 2 === 1) push(x + 3, y + 1.5, 0, 0xffd93d, reboteId);
        if (conMonedas) push(x + 1.5, y + 1, 0, 0xf5b920, monedaId);
        if (conCheckpoints && i > 0 && i % cadaCheckpoint === 0) {
          push(x, y + 1.5, -3, 0x40e0d0, checkpointId);
          checkpointsPuestos++;
        }
      }
      push(escalones * 3, 0.5 + escalones * 1.5 + 0.5, 0, 0xffffff, metaId);
    }

    const piezas = ["torre", "muro", "arena", "recinto"].filter((p) => texto.includes(p));
    const resumen = `Mapa ${this._nombreColor(color)} de ${escalones} tramos${piezas.length ? ` (${piezas.join(", ")})` : ""}${conLava ? " con lava" : ""}${checkpointsPuestos ? `, ${checkpointsPuestos} checkpoints` : ""}${conMonedas ? " y monedas" : ""}.`;
    return { mapa: { version: 1, bloques }, modo, resumen };
  }

  _colorDe(texto) {
    const COLORES = {
      rojo: 0xff6b6b, azul: 0x6bc5ff, verde: 0x8fd16f, amarillo: 0xffd93d, naranja: 0xffb347,
      morado: 0xc77dff, rosa: 0xff9ff3, blanco: 0xf1f5f9, negro: 0x1e293b, gris: 0x94a3b8,
      marron: 0xa0784a, dorado: 0xf5b920, turquesa: 0x40e0d0, lava: 0xff5722, hielo: 0x9bd9f2,
    };
    for (const [nombre, hex] of Object.entries(COLORES)) {
      if (texto.includes(nombre)) return hex;
    }
    return null;
  }

  _nombreColor(hex) {
    const NOMBRES = {
      0xff6b6b: "rojo", 0x6bc5ff: "azul", 0x8fd16f: "verde", 0xffd93d: "amarillo", 0xffb347: "naranja",
      0xc77dff: "morado", 0xff9ff3: "rosa", 0xf1f5f9: "blanco", 0x1e293b: "negro", 0x94a3b8: "gris",
      0xa0784a: "marrón", 0xf5b920: "dorado", 0x40e0d0: "turquesa", 0xff5722: "lava", 0x9bd9f2: "hielo",
    };
    return NOMBRES[hex] ?? "personalizado";
  }

  _idOpcion(tipo, fuerza) {
    const encontrada = buscarOpciones({ texto: tipo, limite: 400 }).find(
      (opcion) => opcion.tipo === tipo && Math.abs((opcion.params?.fuerza ?? 1) - fuerza) < 0.13,
    );
    return encontrada?.id ?? null;
  }

  // ---------------------------------------------------------- tienda modal

  _construirTienda() {
    const fondo = el("div", "ctj-modal-fondo");
    fondo.hidden = true;
    const modal = el("div", "hud-panel ctj-modal");
    modal.append(el("h2", null, "💎 Tienda de Gems"));

    modal.append(el("p", "ctj-modal-nota", "Los planes de Créditos IA se pagan con Gems de Boxity. Las compras se activan al publicar el juego."));

    for (const plan of PLANES) {
      const fila = el("div", "ctj-plan");
      fila.append(
        el("strong", null, plan.nombre),
        el("span", null, `${plan.creditos} Créditos IA`),
        el("span", "ctj-plan-precio", `${plan.gems} Gems`),
      );
      const boton = el("button", "hud-button hud-shop", "Comprar");
      boton.type = "button";
      boton.disabled = true;
      boton.title = "Disponible al publicar el juego";
      boton.addEventListener("click", () => this.hud.toast("Las compras de Gems estarán disponibles al publicar"));
      fila.append(boton);
      modal.append(fila);
    }

    const cerrar = el("button", "hud-button hud-primary", "Cerrar");
    cerrar.type = "button";
    cerrar.addEventListener("click", () => (fondo.hidden = true));
    modal.append(cerrar);
    fondo.append(modal);
    fondo.addEventListener("click", (event) => {
      if (event.target === fondo) fondo.hidden = true;
    });
    this.modalTienda = fondo;
    this.root.append(fondo);
  }

  abrirTienda() {
    this.modalTienda.hidden = false;
    this.sdk.ads.screen("panel");
  }

  // ------------------------------------------------------------- varios

  _evitarAreasBoxity() {
    const ajustar = () => {
      let tope = 8;
      for (const area of this.sdk.ui.reservedAreas()) tope = Math.max(tope, area.top + area.height + GAP);
      const esquina = document.querySelector(".hud-corner");
      if (esquina) {
        const caja = esquina.getBoundingClientRect();
        if (caja.height) tope = Math.max(tope, caja.bottom + GAP);
      }
      this.barra.style.top = `${tope}px`;
      const alturaBarra = this.barra.getBoundingClientRect().height;
      this.root.style.setProperty("--ctj-panel-top", `${tope + (alturaBarra || 48) + GAP}px`);
    };
    this.sdk.ui.onReservedAreasChange(ajustar);
    new ResizeObserver(ajustar).observe(document.body);
  }

  refrescarTodo() {
    this.contadorCreditos.textContent = `${this._creditos} Créditos IA`;
    this.setModo(this.engine.modo.id);
    this.setJugadores(this.engine.jugadores);
    this.refrescarOpciones();
    this.infoPincel.textContent = "Pincel: bloque clásico";
  }
}
