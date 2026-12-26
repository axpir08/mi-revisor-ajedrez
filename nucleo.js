// Reglas sin interfaz: leer partidas terminadas, calificar jugadas y resumir rendimiento.
import { Chess } from "./lib/chess.js";

const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const TABLAS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];
export const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

export const prob = cp => 1 / (1 + Math.exp(-0.00368208 * cp));
export const precision = perdida => Math.max(0, Math.min(100, 103.1668 * Math.exp(-4.354 * perdida) - 3.1669));

export function calificar({ perdida, esMejor, perdidaRival = 0, sacrificio = false, unica = false }) {
  if ((esMejor || perdida <= 0.02) && sacrificio) return "brillante";
  if (esMejor && unica) return "genial";
  if (esMejor) return "mejor";
  if (perdida <= 0.02) return "excelente";
  if (perdida <= 0.05) return "buena";
  if (perdida >= 0.10 && perdidaRival >= 0.10) return "omision";
  if (perdida <= 0.10) return "imprecision";
  return perdida <= 0.20 ? "error" : "grave";
}

export function leer(pgn) {
  const juego = new Chess();
  juego.loadPgn(pgn);
  return juego.history({ verbose: true });
}

export function convertir(g, usuario) {
  if (g.rules !== "chess" || !g.pgn) return null;
  try { if (!leer(g.pgn).length) return null; } catch { return null; }
  const color = g.white.username.toLowerCase() === usuario.toLowerCase() ? "blancas" : "negras";
  const [yo, rival] = color === "blancas" ? [g.white, g.black] : [g.black, g.white];
  const f = g.pgn.match(/\[UTCDate "(\d+)\.(\d+)\.(\d+)"\]/), h = g.pgn.match(/\[UTCTime "(\d+):(\d+):(\d+)"\]/);
  const inicio = f && h ? Date.UTC(f[1], f[2] - 1, f[3], h[1], h[2], h[3]) / 1000 : g.end_time;
  const partes = (g.url || "").match(/\/game\/(\w+)\/(\d+)/);
  return {
    id: partes ? `${partes[1]}-${partes[2]}` : String(g.end_time), color,
    resultado: yo.result === "win" ? "victoria" : TABLAS.includes(yo.result) ? "tablas" : "derrota",
    yo: yo.username, mi_elo: yo.rating, rival: rival.username, rival_elo: rival.rating,
    ritmo: g.time_class || "", inicio, fin: g.end_time, pgn: g.pgn
  };
}

// ¿La pieza movida queda ofrecida por al menos 2 puntos netos?
function esSacrificio(jugada) {
  if (jugada.piece === "p" || jugada.piece === "k") return false;
  const despues = new Chess(jugada.after);
  const capturas = despues.moves({ verbose: true }).filter(m => m.to === jugada.to);
  if (!capturas.length) return false;
  const defendida = despues.isAttacked(jugada.to, jugada.color);
  const menor = Math.min(...capturas.map(m => VALOR[m.piece]));
  return VALOR[jugada.piece] - (defendida ? menor : 0) - (VALOR[jugada.captured] || 0) >= 2;
}

const uciDe = m => m.from + m.to + (m.promotion || "");

// evaluar(fen) -> { mejor, cp, mate, segunda } desde el punto de vista de las blancas.
export async function analizar(pgn, evaluar, progreso = () => {}) {
  const jugadas = leer(pgn);
  const valorar = async fen => {
    const t = new Chess(fen);
    if (t.isCheckmate()) return { cp: t.turn() === "w" ? -10000 : 10000, mate: 0 };
    if (t.isGameOver()) return { cp: 0, mate: null };
    return evaluar(fen);
  };
  let antes = await valorar(jugadas[0].before);
  const res = { inicial: jugadas[0].before, cp_inicial: antes.cp, jugadas: [], cuenta: { blancas: {}, negras: {} } };
  const listas = { blancas: [], negras: [] };
  let perdidaRival = 0, anterior = null;
  for (const [i, j] of jugadas.entries()) {
    const color = j.color === "w" ? "blancas" : "negras", signo = j.color === "w" ? 1 : -1;
    const pAntes = prob(signo * antes.cp);
    const despues = await valorar(j.after);
    const pDespues = prob(signo * despues.cp);
    const mata = j.san.endsWith("#");
    const esMejor = uciDe(j) === antes.mejor || mata;
    const perdida = esMejor ? 0 : Math.max(0, pAntes - pDespues);
    const recaptura = !!anterior?.captured && !!j.captured && anterior.to === j.to;
    const mejor = new Chess(j.before).move({ from: antes.mejor.slice(0, 2), to: antes.mejor.slice(2, 4), promotion: antes.mejor[4] });
    const cal = calificar({
      perdida, esMejor, perdidaRival,
      sacrificio: esSacrificio(j) && pAntes < 0.95 && pDespues >= 0.5,
      unica: !mata && !recaptura && antes.segunda != null && pAntes - prob(signo * antes.segunda) > 0.10
    });
    res.jugadas.push({ san: j.san, uci: uciDe(j), fen: j.after, color, calificacion: cal,
      mejor: antes.mejor, mejor_san: mejor.san, cp: despues.cp, mate: despues.mate });
    res.cuenta[color][cal] = (res.cuenta[color][cal] || 0) + 1;
    listas[color].push(precision(perdida));
    perdidaRival = perdida; antes = despues; anterior = j;
    progreso(i + 1, jugadas.length);
  }
  const media = v => v.length ? Math.round(10 * v.reduce((a, b) => a + b, 0) / v.length) / 10 : null;
  res.precision = { blancas: media(listas.blancas), negras: media(listas.negras) };
  return res;
}

function grupo(nombre, lista, analisis) {
  const hechas = lista.filter(p => analisis[p.id]);
  const prec = hechas.map(p => analisis[p.id].precision[p.color]).filter(v => v != null);
  const graves = hechas.map(p => analisis[p.id].cuenta[p.color].grave || 0);
  const media = v => v.length ? Math.round(10 * v.reduce((a, b) => a + b, 0) / v.length) / 10 : null;
  return { nombre, partidas: lista.length, analizadas: hechas.length,
    victorias: lista.length ? Math.round(100 * lista.filter(p => p.resultado === "victoria").length / lista.length) : null,
    precision: media(prec), graves: media(graves) };
}

export function resumen(partidas, analisis) {
  const dias = DIAS.map(() => []), horas = Array.from({ length: 24 }, () => []);
  for (const p of partidas) {
    const t = new Date(p.inicio * 1000);
    dias[(t.getDay() + 6) % 7].push(p);
    horas[t.getHours()].push(p);
  }
  return { total: partidas.length,
    dias: dias.map((l, i) => grupo(DIAS[i], l, analisis)),
    horas: horas.map((l, i) => grupo(String(i).padStart(2, "0") + ":00", l, analisis)) };
}
