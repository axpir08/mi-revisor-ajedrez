// Stockfish 19 (versión ligera) dentro del navegador, hablando UCI.
let obrero, oyente;

function enviar(orden, fin) {
  return new Promise((ok, mal) => {
    const lineas = [];
    const reloj = setTimeout(() => { apagar(); mal(new Error("Stockfish no responde. Recarga la página.")); }, 60000);
    oyente = linea => {
      lineas.push(linea);
      if (linea.startsWith(fin)) { clearTimeout(reloj); ok(lineas); }
    };
    obrero.postMessage(orden);
  });
}
function apagar() { obrero?.terminate(); obrero = null; }

async function encender() {
  if (obrero) return;
  obrero = new Worker("lib/stockfish-19-lite-single.js");
  obrero.onmessage = e => oyente?.(String(e.data));
  await enviar("uci", "uciok");
  obrero.postMessage("setoption name MultiPV value 2");
  await enviar("isready", "readyok");
}

export async function evaluar(fen) {
  await encender();
  obrero.postMessage("position fen " + fen);
  const lineas = await enviar("go depth 16 movetime 700", "bestmove");
  const signo = fen.split(" ")[1] === "w" ? 1 : -1, info = {};
  for (const l of lineas) {
    const m = l.match(/ multipv (\d) score (cp|mate) (-?\d+).* pv (\S+)/);
    if (m) info[m[1]] = {
      mate: m[2] === "mate" ? signo * m[3] : null,
      cp: signo * (m[2] === "mate" ? Math.sign(m[3]) * (10000 - Math.abs(m[3])) : +m[3]),
      mejor: m[4]
    };
  }
  return { ...info[1], mejor: lineas.at(-1).split(" ")[1], segunda: info[2]?.cp ?? null };
}
