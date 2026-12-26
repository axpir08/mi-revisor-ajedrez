import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../lib/chess.js";
import { calificar, convertir, resumen, analizar } from "../nucleo.js";

const pgn = '[UTCDate "2026.12.01"]\n[UTCTime "20:00:00"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n';
const cruda = { url: "https://www.chess.com/game/live/1", rules: "chess", pgn, end_time: 1796155500, time_class: "blitz",
  white: { username: "A", result: "checkmated" }, black: { username: "Yo", result: "win" } };

test("calificar", () => {
  assert.equal(calificar({ perdida: 0.4, esMejor: false }), "grave");
  assert.equal(calificar({ perdida: 0.15, esMejor: false, perdidaRival: 0.3 }), "omision");
  assert.equal(calificar({ perdida: 0, esMejor: true, sacrificio: true }), "brillante");
});
test("convertir y resumir", () => {
  const p = convertir(cruda, "yo");
  assert.deepEqual([p.id, p.color, p.resultado, p.inicio], ["live-1", "negras", "victoria", 1796155200]);
  assert.equal(convertir({ ...cruda, rules: "chess960" }, "yo"), null);
  assert.equal(convertir({ ...cruda, pgn: "basura {" }, "yo"), null);
  assert.equal(resumen([p], {}).dias.filter(d => d.partidas)[0].victorias, 100);
});
test("analizar con un motor de mentira", async () => {
  const r = await analizar(pgn, async fen => ({ cp: 0, mate: null, segunda: null,
    mejor: ((m) => m.from + m.to)(new Chess(fen).moves({ verbose: true }).find(m => m.san === "e4") ?? new Chess(fen).moves({ verbose: true })[0]) }));
  assert.equal(r.jugadas.length, 4);
  assert.equal(r.jugadas[3].calificacion, "mejor");
  assert.equal(r.jugadas[0].mejor_san, "e4");
});
