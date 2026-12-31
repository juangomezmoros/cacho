// Robots de cacho. Viven en el celular de quien creó la sala y juegan en su turno.
// Cada robot solo usa sus propios dados (y en ronda ciega, ni esos); del resto sabe
// cuántos dados hay en la mesa y calcula probabilidades.
// "Mentir" = hacer una apuesta que, con lo que el robot sabe, probablemente es falsa
// (o cantar un salpicón que no tiene).
import { MAX, contar, cantidadMinima, esApuestaValida, esSalpicon, totalDados, puedeVer } from './reglas.js';

export const PERFILES = {
  logico: { nombre: 'Lógico', mentira: 0.05, dudaSalpicon: 0.35 },
  mentiroso: { nombre: 'Mentiroso', mentira: 0.25, dudaSalpicon: 0.5 },
};
export const idRobot = perfil => 'robot-' + perfil;
export const esRobot = id => typeof id === 'string' && id.startsWith('robot-');

// ---------- Probabilidades ----------
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return r;
}
const pEx = (n, k, p) => binom(n, k) * p ** k * (1 - p) ** (n - k);
const pValor = v => (v === 1 ? 1 / 6 : 1 / 3);   // los ases son comodín de los demás valores

/** Probabilidad de que en la mesa haya al menos `a.cantidad` del valor, sabiendo mis dados. */
export function probAlMenos(mios, desconocidos, a) {
  const falta = a.cantidad - contar(mios, a.valor);
  if (falta <= 0) return 1;
  let s = 0;
  for (let k = falta; k <= desconocidos; k++) s += pEx(desconocidos, k, pValor(a.valor));
  return s;
}
export const probExacta = (mios, desconocidos, a) => pEx(desconocidos, a.cantidad - contar(mios, a.valor), pValor(a.valor));

// ---------- Decisión ----------
/**
 * ctx: { dados: los que el robot ve, cantidad: los que tiene, total: dados en la mesa,
 *        apuesta, salpicon (hay uno pendiente), yaSalpicon (ya cantó en esta ronda), rand }
 * Devuelve una jugada para reglas.jugar() más `mintio`.
 */
export function decidir(perfil, ctx) {
  const rand = ctx.rand || Math.random;
  const { dados, total, apuesta } = ctx;
  const desconocidos = total - dados.length;
  const P = a => probAlMenos(dados, desconocidos, a);
  const quiereMentir = rand() < perfil.mentira;

  // Un salpicón pendiente: dudarlo o subir la apuesta que venía (no se puede cazar)
  if (ctx.salpicon && rand() < perfil.dudaSalpicon) return { tipo: 'dudar', mintio: false };

  // Cantar salpicón: a veces cuando lo tiene; el que miente, a veces sin tenerlo
  const puedeSalpicon = apuesta && ctx.cantidad === MAX && dados.length === MAX && !ctx.yaSalpicon && !ctx.salpicon;
  if (puedeSalpicon && esSalpicon(dados) && rand() < 0.5) return { tipo: 'salpicon', mintio: false };
  if (puedeSalpicon && !esSalpicon(dados) && quiereMentir && rand() < 0.2) return { tipo: 'salpicon', mintio: true };

  const apostar = (a, mintio) => ({ tipo: 'apostar', cantidad: a.cantidad, valor: a.valor, mintio });

  // Abrir la ronda (o subir tras un salpicón cantado antes de cualquier apuesta)
  if (!apuesta) {
    const valores = [2, 3, 4, 5, 6].map(v => ({ v, c: contar(dados, v), r: rand() }));
    if (quiereMentir) {
      // farol: un valor que casi no tengo, uno más de lo esperado
      const { v } = valores.sort((a, b) => a.c - b.c || a.r - b.r)[0];
      const cantidad = Math.min(total, Math.max(1, Math.round(contar(dados, v) + desconocidos * pValor(v)) + 1));
      return apostar({ cantidad, valor: v }, P({ cantidad, valor: v }) < 0.5);
    }
    const { v } = valores.sort((a, b) => b.c - a.c || a.r - b.r)[0];
    let cantidad = 1;
    while (cantidad < total && P({ cantidad: cantidad + 1, valor: v }) >= 0.6) cantidad++;
    return apostar({ cantidad, valor: v }, false);
  }

  // Subidas posibles: para cada valor, la mínima y una o dos más
  const cands = [];
  for (let v = 1; v <= 6; v++) {
    const min = cantidadMinima(apuesta, v);
    for (let extra = 0; extra <= 2; extra++) {
      const a = { cantidad: min + extra, valor: v };
      if (esApuestaValida(apuesta, a, total)) cands.push({ a, p: P(a), r: rand() });
    }
  }
  cands.sort((x, y) => y.p - x.p || x.a.cantidad - y.a.cantidad || x.r - y.r);
  const mejor = cands[0];

  const pVerdad = P(apuesta);
  const pExacta = probExacta(dados, desconocidos, apuesta);
  if (!ctx.salpicon && pExacta >= 0.3 && pExacta > 1 - pVerdad) return { tipo: 'cazar', mintio: false };
  if (!mejor || (!ctx.salpicon && 1 - pVerdad > mejor.p)) return { tipo: 'dudar', mintio: false };

  if (quiereMentir) {
    // farol: una subida que probablemente es falsa, pero no absurda
    const faroles = cands.filter(c => c.p >= 0.08 && c.p < 0.45);
    const f = faroles.length ? faroles[Math.floor(rand() * faroles.length)] : cands[cands.length - 1];
    return apostar(f.a, f.p < 0.5);
  }
  return apostar(mejor.a, false);
}

/**
 * La jugada del robot `id` en la partida `p`, o null si no le toca nada.
 * `perfil` permite cambiar el perfil (para pruebas).
 */
export function jugadaRobot(p, id, rand = Math.random, perfil) {
  const j = p.jugadores.find(x => x.id === id);
  if (!j || j.cantidad === 0) return null;
  perfil = perfil || PERFILES[j.robot];
  if (!perfil) return null;
  if (p.fase === 'direccion' && p.iniciador === id) return { tipo: 'direccion', dir: rand() < 0.5 ? 1 : -1 };
  if (p.fase !== 'apuestas' || p.turno !== id) return null;
  return decidir(perfil, {
    dados: puedeVer(p, j) ? j.dados : [],
    cantidad: j.cantidad,
    total: totalDados(p),
    apuesta: p.apuesta ? { cantidad: p.apuesta.cantidad, valor: p.apuesta.valor } : null,
    salpicon: !!p.salpicon,
    yaSalpicon: j.salpicon,
    rand,
  });
}
