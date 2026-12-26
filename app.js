import { analizar, convertir, prob, resumen } from "./nucleo.js";
import { evaluar } from "./motor.js";

const $ = id => document.getElementById(id);
const TIPOS = {
  brillante: ["!!", "#1baca6", "Brillante"], genial: ["!", "#5c8bb0", "Genial"],
  mejor: ["★", "#81b64c", "La mejor"], excelente: ["👍", "#81b64c", "Excelente"],
  buena: ["✓", "#95b776", "Buena"], imprecision: ["?!", "#f7c045", "Imprecisión"],
  omision: ["✗", "#ff7769", "Omisión"], error: ["?", "#ffa459", "Error"],
  grave: ["??", "#fa412d", "Error grave"]
};
let datos = { usuario: "", partidas: [], pendientes: {} }, actual = null, pos = 0, girado = false, reloj = null, limite = 100;

function el(tag, texto, clase) {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}
function insignia(cal) {
  const s = el("span", TIPOS[cal][0], "insignia");
  s.style.background = TIPOS[cal][1];
  s.title = TIPOS[cal][2];
  return s;
}
function aviso(texto) { $("aviso").textContent = texto || ""; $("aviso").hidden = !texto; }
function vista(v) {
  for (const s of ["lista", "revision", "rendimiento"]) $(s).hidden = s !== v;
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("activo", b.dataset.vista === v));
  if (v === "rendimiento") rendimiento();
  if (v !== "revision") pausar();
}

// ---------- Datos: chess.com y análisis guardados en este navegador ----------
const API = "https://api.chess.com/pub/player/";
const guardado = {};   // id -> análisis
const clave = id => `analisis:${datos.usuario}:${id}`;
const meses = {};      // url -> partidas ya convertidas
let archivos = [], cuantosMeses = 3, cola = [], trabajando = false;

async function bajar(url) {
  let r;
  try { r = await fetch(url); } catch { throw new Error("No pude conectar con chess.com. Revisa tu internet."); }
  if (r.status === 404) throw new Error("No existe ese usuario en chess.com");
  if (!r.ok) throw new Error(`chess.com respondió con el error ${r.status}. Prueba en un momento.`);
  return r.json();
}

async function sincronizar(usuario) {
  usuario = usuario.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(usuario)) throw new Error("Ese nombre de usuario no es válido");
  const lista = (await bajar(API + usuario + "/games/archives")).archives;
  if (usuario !== datos.usuario) {
    cola = [];
    datos = { usuario, partidas: [], pendientes: {} };
    for (const k in meses) delete meses[k];
    for (const k in guardado) delete guardado[k];
    cuantosMeses = 3;
  }
  archivos = lista;
  const elegidos = archivos.slice(-cuantosMeses).reverse();
  for (const [i, url] of elegidos.entries()) {
    // Los dos meses más recientes pueden cambiar; los anteriores no.
    if (i < 2 || !meses[url]) {
      $("estado").textContent = `Descargando mes ${i + 1} de ${elegidos.length}…`;
      meses[url] = (await bajar(url)).games.map(g => convertir(g, usuario)).filter(Boolean);
    }
  }
  if (usuario !== datos.usuario) return;
  datos.partidas = elegidos.flatMap(u => meses[u]).sort((a, b) => b.fin - a.fin);
  for (const p of datos.partidas) {
    if (guardado[p.id]) continue;
    try { const t = localStorage.getItem(clave(p.id)); if (t) guardado[p.id] = JSON.parse(t); } catch {}
  }
  try { localStorage.setItem("usuario", usuario); } catch {}
  history.replaceState(null, "", "?usuario=" + usuario);
}

function encolar(id, primero) {
  if (guardado[id]) return;
  if (primero) cola = [id, ...cola.filter(x => x !== id)];
  else if (!cola.includes(id)) cola.push(id);
  datos.pendientes[id] ??= "en espera";
  trabajar();
}
async function trabajar() {
  if (trabajando) return;
  trabajando = true;
  while (cola.length) {
    const d = datos, id = cola.shift(), p = d.partidas.find(p => p.id === id);
    if (p && !guardado[id]) {
      try {
        const r = await analizar(p.pgn, evaluar, (i, n) => { d.pendientes[id] = `${i} de ${n}`; alAvanzar(id); });
        if (d === datos) {
          guardado[id] = r;
          try { localStorage.setItem(clave(id), JSON.stringify(r)); }
          catch { aviso("Este navegador no tiene más espacio: los análisis nuevos se perderán al cerrar."); }
        }
      } catch (e) { aviso(e.message); }
    }
    delete d.pendientes[id];
    alAvanzar(id);
    if (!$("lista").hidden) cargarLista();
  }
  trabajando = false;
}
function alAvanzar(id) {
  if (actual?.partida.id !== id) return;
  actual.avance = datos.pendientes[id];
  if (guardado[id] && !actual.analisis) { actual.analisis = guardado[id]; dibujarTodo(); }
  else if (!actual.analisis) ir(pos);
}

function cargarLista() {
  const n = Object.keys(datos.pendientes).length;
  $("estado").textContent = (datos.partidas.length ? `${datos.partidas.length} partidas terminadas.` : datos.usuario ? "No hay partidas en estos meses." : "Escribe tu usuario para empezar.")
    + (n ? ` Analizando: faltan ${n}.` : "");
  $("filas").replaceChildren(...datos.partidas.slice(0, limite).map(p => {
    const tr = el("tr"), a = guardado[p.id];
    tr.append(el("td", new Date(p.inicio * 1000).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })),
      el("td", p.ritmo), el("td", `${p.rival} (${p.rival_elo ?? "?"})`), el("td", p.resultado, p.resultado),
      el("td", a ? a.precision[p.color] : datos.pendientes[p.id] ? "analizando…" : "sin analizar", a ? "" : "suave"));
    tr.onclick = () => abrir(p.id);
    return tr;
  }));
  $("mas").hidden = datos.partidas.length <= limite;
  $("antiguas").hidden = !datos.usuario || cuantosMeses >= archivos.length;
}

function abrir(id) {
  pausar();
  const partida = datos.partidas.find(p => p.id === id);
  actual = { partida, analisis: guardado[id], avance: datos.pendientes[id] };
  pos = 0;
  girado = partida.color === "negras";
  vista("revision");
  encolar(id, true);
  dibujarTodo();
}

function dibujarTodo() {
  const a = actual.analisis, p = actual.partida;
  $("jugadas").replaceChildren();
  $("resumen").replaceChildren();
  $("grafica").replaceChildren();
  if (a) {
    a.jugadas.forEach((j, i) => {
      if (i % 2 === 0 || i === 0) $("jugadas").append(el("li", Math.floor(i / 2) + 1 + ".", "suave"));
      const li = el("li");
      li.dataset.i = i + 1;
      li.append(insignia(j.calificacion), j.san);
      li.onclick = () => ir(i + 1);
      $("jugadas").append(li);
    });
    const nombre = c => c === p.color ? p.yo : p.rival;
    const fila = (celdas, tag = "td") => { const tr = el("tr"); celdas.forEach(c => { const td = el(tag); td.append(c); tr.append(td); }); $("resumen").append(tr); };
    fila(["", nombre("blancas"), "", nombre("negras")], "th");
    fila(["Precisión", String(a.precision.blancas ?? "-"), "", String(a.precision.negras ?? "-")]);
    for (const [cal, t] of Object.entries(TIPOS))
      fila([t[2], String(a.cuenta.blancas[cal] || 0), insignia(cal), String(a.cuenta.negras[cal] || 0)]);
    const puntos = [a.cp_inicial, ...a.jugadas.map(j => j.cp)].map((cp, i) =>
      `${100 * i / a.jugadas.length},${30 * (1 - prob(cp))}`);
    $("grafica").innerHTML = `<polygon fill="#fff" points="0,30 ${puntos.join(" ")} 100,30"/><line x1="0" y1="15" x2="100" y2="15" stroke="#888" stroke-width=".3"/><line id="marca" y1="0" y2="30" stroke="#81b64c" stroke-width=".6"/>`;
  }
  ir(pos);
}

function ir(n) {
  if (!actual) return;
  const a = actual.analisis, p = actual.partida;
  pos = Math.max(0, Math.min(n, a ? a.jugadas.length : 0));
  const j = a && pos ? a.jugadas[pos - 1] : null;
  const fen = j ? j.fen : a ? a.inicial : "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  tablero(fen, j);
  const jugador = c => c === p.color ? `${p.yo} (${p.mi_elo ?? "?"})` : `${p.rival} (${p.rival_elo ?? "?"})`;
  $("jugadorArriba").textContent = jugador(girado ? "blancas" : "negras");
  $("jugadorAbajo").textContent = jugador(girado ? "negras" : "blancas");

  const cp = a ? (j ? j.cp : a.cp_inicial) : 0;
  $("barra").classList.toggle("girada", girado);
  $("blanco").style.height = 100 * prob(cp) + "%";
  $("valor").textContent = j && j.mate !== null ? (j.mate === 0 ? "#" : "M" + Math.abs(j.mate)) : (Math.abs(cp) / 100).toFixed(1);

  const c = $("comentario");
  c.replaceChildren();
  if (!a) {
    c.textContent = `Stockfish está analizando: ${actual.avance ?? "en espera"}…`;
  } else if (j) {
    const b = el("b");
    b.append(insignia(j.calificacion), `${j.san} · ${TIPOS[j.calificacion][2]}`);
    c.append(b);
    if (j.uci !== j.mejor)
      c.append(el("div", `La mejor era ${j.mejor_san} (flecha verde).`));
  } else c.textContent = "Usa las flechas del teclado o ▶ Ver para recorrer la partida.";

  document.querySelectorAll("#jugadas li[data-i]").forEach(li => {
    const activa = +li.dataset.i === pos;
    li.classList.toggle("actual", activa);
    if (activa) li.parentElement.scrollTop = li.offsetTop - li.parentElement.offsetTop - 90;
  });
  const marca = $("marca");
  if (marca) { const x = 100 * pos / a.jugadas.length; marca.setAttribute("x1", x); marca.setAttribute("x2", x); }
}

// Casilla "e4" -> [columna, fila] en pantalla
function lugar(casilla) {
  const c = casilla.charCodeAt(0) - 97, f = 8 - casilla[1];
  return girado ? [7 - c, 7 - f] : [c, f];
}
function tablero(fen, j) {
  const piezas = {};
  fen.split(" ")[0].split("/").forEach((fila, f) => {
    let c = 0;
    for (const ch of fila) {
      if (+ch) c += +ch;
      else piezas["abcdefgh"[c++] + (8 - f)] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
    }
  });
  const casillas = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const c = girado ? 7 - x : x, f = girado ? 7 - y : y;
    const nombre = "abcdefgh"[c] + (8 - f);
    const d = el("div", undefined, (c + f) % 2 ? "oscura" : "");
    if (j && (nombre === j.uci.slice(0, 2) || nombre === j.uci.slice(2, 4))) d.classList.add("ultima");
    if (piezas[nombre]) { const img = el("img"); img.src = `pieces/${piezas[nombre]}.svg`; img.alt = piezas[nombre]; d.append(img); }
    if (j && nombre === j.uci.slice(2, 4)) d.append(insignia(j.calificacion));
    if (x === 0 || y === 7) d.append(el("small", (y === 7 ? nombre[0] : "") + (x === 0 ? nombre[1] : "")));
    casillas.push(d);
  }
  $("tablero").replaceChildren(...casillas);
  let svg = "";
  if (j && j.uci !== j.mejor) {
    const [x1, y1] = lugar(j.mejor.slice(0, 2)), [x2, y2] = lugar(j.mejor.slice(2, 4));
    svg = `<defs><marker id="punta" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="2.6" markerHeight="2.6" orient="auto"><path d="M0 0L4 2L0 4z" fill="#81b64c"/></marker></defs><line x1="${x1 + .5}" y1="${y1 + .5}" x2="${x2 + .5}" y2="${y2 + .5}" stroke="#81b64c" stroke-width=".18" opacity=".9" marker-end="url(#punta)"/>`;
  }
  $("flecha").innerHTML = svg;
}

function pausar() { clearInterval(reloj); reloj = null; $("reproducir").textContent = "▶ Ver"; }
$("reproducir").onclick = () => {
  if (reloj) return pausar();
  if (!actual?.analisis) return;
  if (pos === actual.analisis.jugadas.length) ir(0);
  $("reproducir").textContent = "⏸ Pausa";
  reloj = setInterval(() => { ir(pos + 1); if (pos === actual.analisis.jugadas.length) pausar(); }, 1500);
};
const mover = { inicio: () => ir(0), atras: () => ir(pos - 1), adelante: () => ir(pos + 1), final: () => ir(999) };
document.querySelectorAll("[data-ir]").forEach(b => b.onclick = () => { pausar(); mover[b.dataset.ir](); });
document.addEventListener("keydown", e => {
  const t = { ArrowLeft: "atras", ArrowRight: "adelante", ArrowUp: "inicio", ArrowDown: "final" }[e.key];
  if (t && !$("revision").hidden) { e.preventDefault(); pausar(); mover[t](); }
});
$("girar").onclick = () => { girado = !girado; ir(pos); };
$("grafica").onclick = e => {
  if (!actual?.analisis) return;
  const r = $("grafica").getBoundingClientRect();
  ir(Math.round((e.clientX - r.left) / r.width * actual.analisis.jugadas.length));
};

function rendimiento() {
  const r = resumen(datos.partidas, guardado);
  const pinta = (id, grupos, titulo) => {
    const t = $(id);
    t.replaceChildren();
    const fila = (celdas, tag, clase) => { const tr = el("tr", undefined, clase); celdas.forEach(c => tr.append(el(tag, c))); t.append(tr); };
    fila([titulo, "Partidas", "Victorias", "Precisión", "Graves por partida", "Analizadas"], "th");
    for (const g of grupos.filter(g => g.partidas))
      fila([g.nombre, g.partidas, g.victorias + " %", g.precision ?? "-", g.graves ?? "-", g.analizadas], "td", g.partidas < 5 ? "poco" : "");
  };
  pinta("porDia", r.dias, "Día");
  pinta("porHora", r.horas, "Hora");
  const top = grupos => grupos.filter(g => g.partidas >= 5).sort((a, b) => b.victorias - a.victorias)[0];
  const d = top(r.dias), h = top(r.horas);
  const frases = [];
  if (d) frases.push(`Tu mejor día: ${d.nombre} (${d.victorias} % de victorias en ${d.partidas} partidas).`);
  if (h) frases.push(`Tu mejor hora: ${h.nombre} (${h.victorias} % en ${h.partidas}).`);
  $("mejores").textContent = frases.join(" ") || "Todavía hay pocas partidas para decir cuándo juegas mejor.";
}

document.querySelectorAll("nav button").forEach(b => b.onclick = () => vista(b.dataset.vista));
$("mas").onclick = () => { limite += 100; cargarLista(); };
$("todas").onclick = () => { datos.partidas.slice(0, 20).forEach(p => encolar(p.id)); cargarLista(); };

async function cargar(usuario) {
  aviso("");
  $("estado").textContent = "Descargando partidas…";
  try { await sincronizar(usuario); } catch (e) { aviso(e.message); }
  cargarLista();
}
$("formUsuario").onsubmit = e => { e.preventDefault(); cargar($("usuario").value); };
$("antiguas").onclick = () => { cuantosMeses += 12; cargar(datos.usuario); };

let inicial = new URLSearchParams(location.search).get("usuario");
try { inicial ||= localStorage.getItem("usuario"); } catch {}
cargarLista();
if (inicial) { $("usuario").value = inicial; cargar(inicial); }

// Cada minuto busca una partida recién terminada y la analiza.
setInterval(async () => {
  if (!datos.usuario) return;
  const antes = new Set(datos.partidas.map(p => p.id));
  try { await sincronizar(datos.usuario); } catch { return; }
  const nueva = datos.partidas[0];
  if (nueva && antes.size && !antes.has(nueva.id)) encolar(nueva.id);
  cargarLista();
}, 60000);
