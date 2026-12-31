// Motor de reglas del Cacho (ver REGLAS.md). Sin red ni 3D: solo datos.
// Las funciones que cambian la partida la modifican en el lugar y lanzan
// un Error con un mensaje para el jugador cuando la jugada no vale.

export const MAX = 5;
export const NOMBRES = { 1: 'ases', 2: 'patos', 3: 'trenes', 4: 'cuadras', 5: 'quinas', 6: 'senas' };
export const NOMBRE1 = { 1: 'as', 2: 'pato', 3: 'tren', 4: 'cuadra', 5: 'quina', 6: 'sena' };

export const textoApuesta = a => `${a.cantidad} ${a.cantidad === 1 ? NOMBRE1[a.valor] : NOMBRES[a.valor]}`;

// ---------------------------------------------------------------------
// Apuestas
// ---------------------------------------------------------------------
export const minimoAses = cantidad => Math.floor(cantidad / 2) + 1;

/** La menor cantidad que se puede apostar de `valor` sobre la apuesta `actual`. */
export function cantidadMinima(actual, valor) {
  if (!actual) return 1;
  const A = actual.cantidad, V = actual.valor;
  if (V !== 1 && valor !== 1) return valor > V ? A : A + 1;   // 3.3
  if (V !== 1 && valor === 1) return minimoAses(A);            // 3.4
  if (V === 1 && valor === 1) return A + 1;                    // 3.5
  return A * 2 + 1;                                            // 3.6
}

export function esApuestaValida(actual, nueva, totalDados = Infinity) {
  const { cantidad: c, valor: v } = nueva || {};
  if (!Number.isInteger(c) || !Number.isInteger(v) || v < 1 || v > 6 || c < 1) return false;
  if (c > totalDados) return false;
  return c >= cantidadMinima(actual, v);
}

/** Cuántos dados cumplen la apuesta: los ases son comodín salvo cuando se apuestan ases. */
export function contar(dados, valor) {
  return dados.filter(d => d === valor || (valor !== 1 && d === 1)).length;
}

export const esSalpicon = dados => dados.length === MAX && new Set(dados).size === MAX;

// ---------------------------------------------------------------------
// Partida
// ---------------------------------------------------------------------
const dado = rng => 1 + Math.floor(rng() * 6);
const jug = (p, id) => p.jugadores.find(j => j.id === id);
export const activos = p => p.jugadores.filter(j => j.cantidad > 0);
export const totalDados = p => activos(p).reduce((s, j) => s + j.cantidad, 0);

function falla(msg) { throw new Error(msg); }

export function crearPartida() {
  return { fase: 'sala', jugadores: [], ronda: 0 };
}

export function agregarJugador(p, id, nombre) {
  nombre = String(nombre || '').trim().slice(0, 16) || 'Jugador';
  const ya = jug(p, id);
  if (ya) { ya.nombre = nombre; return ya; }
  if (p.fase !== 'sala') falla('La partida ya empezó');
  if (p.jugadores.length >= 6) falla('La sala está llena (máximo 6)');
  const j = { id, nombre, cantidad: MAX, reserva: 0, dados: [], salpicon: false };
  p.jugadores.push(j);
  return j;
}

/**
 * Saca a un jugador. En la sala desaparece; con la partida empezada (por ejemplo,
 * se le murió el celular) queda sin dados y, si la ronda estaba en juego, se
 * vuelve a repartir sin él para que nadie quede esperando su turno.
 */
export function quitarJugador(p, id, rng = Math.random) {
  if (p.fase === 'sala') { p.jugadores = p.jugadores.filter(j => j.id !== id); return; }
  const j = jug(p, id);
  if (!j || j.cantidad === 0) return;
  const enJuego = p.fase === 'direccion' || p.fase === 'apuestas';
  const iniciador = p.iniciador === id ? siguiente(p, id, p.direccion || 1) : p.iniciador;
  j.cantidad = 0; j.reserva = 0; j.retirado = true;
  if (enJuego) j.dados = [];
  if (activos(p).length <= 1) {
    p.ganador = activos(p)[0]?.id ?? null;
    p.fase = 'fin';
    return;
  }
  if (enJuego) nuevaRonda(p, iniciador, rng, false);
  else if (p.fase === 'revelar' && p.resultado.inicia === id) {
    p.resultado.inicia = siguiente(p, id, p.direccion || 1);
    p.resultado.ciega = false;
  }
}

/** Cambia el puesto en la mesa (el orden define horario y antihorario). */
export function moverJugador(p, id, delta) {
  if (p.fase !== 'sala') return;
  const i = p.jugadores.findIndex(j => j.id === id), k = i + delta;
  if (i < 0 || k < 0 || k >= p.jugadores.length) return;
  [p.jugadores[i], p.jugadores[k]] = [p.jugadores[k], p.jugadores[i]];
}

/** El siguiente jugador con dados en la dirección dada. */
export function siguiente(p, id, dir = p.direccion || 1) {
  const n = p.jugadores.length;
  let i = p.jugadores.findIndex(j => j.id === id);
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (p.jugadores[i].cantidad > 0) return p.jugadores[i].id;
  }
  return null;
}

/** Tirada inicial (con desempate solo entre empatados) y primera ronda. */
export function empezar(p, rng = Math.random) {
  if (p.fase !== 'sala' && p.fase !== 'fin') falla('La partida ya empezó');
  if (p.jugadores.length < 2) falla('Se necesitan al menos 2 jugadores');
  for (const j of p.jugadores) { j.cantidad = MAX; j.reserva = 0; }
  p.ronda = 0; p.ganador = null;
  let candidatos = p.jugadores.map(j => j.id);
  const tiradas = [];
  for (;;) {
    const t = candidatos.map(id => ({ id, valor: dado(rng) }));
    tiradas.push(t);
    const max = Math.max(...t.map(x => x.valor));
    candidatos = t.filter(x => x.valor === max).map(x => x.id);
    if (candidatos.length === 1) break;
  }
  p.inicial = { tiradas, ganador: candidatos[0] };
  nuevaRonda(p, candidatos[0], rng, false);
}

function nuevaRonda(p, iniciador, rng, ciega) {
  p.ronda++;
  p.iniciador = iniciador; p.turno = iniciador; p.direccion = null;
  p.apuesta = null; p.salpicon = null; p.resultado = null; p.ciega = ciega; p.historial = [];
  for (const j of p.jugadores) {
    j.salpicon = false; j.vio = false;
    j.dados = Array.from({ length: j.cantidad }, () => dado(rng));
  }
  p.fase = 'direccion';
}

function perder(p, id) {
  const j = jug(p, id);
  if (j.reserva > 0) { j.reserva--; return 'reserva'; }
  j.cantidad--;
  return j.cantidad === 0 ? 'eliminado' : 'dado';
}
function ganar(p, id) {
  const j = jug(p, id);
  if (j.cantidad >= MAX) { j.reserva++; return 'reserva'; }
  j.cantidad++;
  return 'dado';
}

function terminarRonda(p, r) {
  // Ronda ciega (sección 7): en ella no se pueden mirar los dados. Si alguien miró,
  // al destapar no cuenta la duda, la caza ni el salpicón: solo pierden un dado los que
  // miraron, y empieza de ellos el que quede con menos dados; si empatan, el primero
  // a la derecha (antihorario) de quien inició la ronda.
  const vieron = p.ciega ? p.jugadores.filter(j => j.vio && j.cantidad > 0) : [];
  r.miraron = vieron.map(j => ({ id: j.id, efecto: perder(p, j.id) }));
  if (vieron.length) {
    r.anulada = true; r.efecto = null;
    const orden = [];
    let i = p.jugadores.findIndex(j => j.id === p.iniciador);
    for (let k = 0; k < p.jugadores.length; k++) {
      i = (i - 1 + p.jugadores.length) % p.jugadores.length;
      orden.push(p.jugadores[i]);
    }
    const vivos = orden.filter(j => j.vio && j.cantidad > 0);
    const menos = Math.min(...vivos.map(j => j.cantidad));
    r.inicia = vivos.length ? vivos.find(j => j.cantidad === menos).id : siguiente(p, p.iniciador, -1);
  } else if (r.ganador) r.efecto = ganar(p, r.ganador);
  else r.efecto = perder(p, r.perdedor);
  // quien pierde (o el cazador) inicia; si quedó eliminado, el siguiente en la mesa
  let inicia = r.inicia;
  if (jug(p, inicia).cantidad === 0) inicia = siguiente(p, inicia);
  r.inicia = inicia;
  // Ronda ciega (sección 7): la inicia quien acaba de quedar con 1 dado
  // (también si llegó a 1 por haber mirado en una ronda ciega)
  const bajo = (r.perdedor === inicia && r.efecto === 'dado') || r.miraron.some(m => m.id === inicia && m.efecto === 'dado');
  r.ciega = bajo && jug(p, inicia).cantidad === 1;
  p.resultado = r;
  p.fase = 'revelar';
  if (activos(p).length <= 1) p.ganador = activos(p)[0]?.id ?? null;
}

/**
 * Aplica la jugada `a` del jugador `id`. Tipos:
 * direccion {dir: 1|-1} · apostar {cantidad, valor} · dudar · cazar · salpicon · siguiente
 */
export function jugar(p, id, a, rng = Math.random) {
  const j = jug(p, id);
  if (!j) falla('No estás en esta partida');
  const tipo = a && a.tipo;

  if (tipo === 'siguiente') {
    if (p.fase !== 'revelar') return;
    if (p.ganador != null || activos(p).length <= 1) { p.fase = 'fin'; return; }
    // así nadie le quita a los demás la mesa revelada antes de tiempo
    if (id !== p.resultado.inicia) falla('Pasa a la siguiente ronda quien la inicia');
    nuevaRonda(p, p.resultado.inicia, rng, p.resultado.ciega);
    return;
  }

  if (tipo === 'mirar') {
    if ((p.fase !== 'direccion' && p.fase !== 'apuestas') || !p.ciega) falla('Ahora puedes ver tus dados sin problema');
    if (j.cantidad === 0) falla('No tienes dados');
    if (puedeVer(p, j)) falla('Ya puedes ver tus dados');
    j.vio = true;
    return;
  }

  if (tipo === 'direccion') {
    if (p.fase !== 'direccion') falla('Ahora no se elige dirección');
    if (id !== p.iniciador) falla('La dirección la elige quien inicia la ronda');
    p.direccion = a.dir === -1 ? -1 : 1;
    p.fase = 'apuestas';
    return;
  }

  if (p.fase !== 'apuestas') falla('Ahora no se puede jugar');
  if (p.turno !== id) falla('No es tu turno');

  if (tipo === 'apostar') {
    const nueva = { cantidad: a.cantidad, valor: a.valor };
    if (!esApuestaValida(p.apuesta, nueva, totalDados(p))) falla('Esa apuesta no sube la anterior');
    p.apuesta = { ...nueva, de: id };
    p.historial = [...(p.historial || []), { ...nueva, de: id }];
    p.salpicon = null;
    p.turno = siguiente(p, id);
    return;
  }

  if (tipo === 'salpicon') {
    if (j.cantidad !== MAX) falla('El salpicón es solo con 5 dados');
    if (j.salpicon) falla('Ya declaraste salpicón en esta ronda');
    if (p.salpicon) falla('Después de un salpicón solo se puede dudar o subir');
    j.salpicon = true;
    p.salpicon = { de: id };
    p.turno = siguiente(p, id);
    return;
  }

  if (tipo === 'dudar') {
    if (p.salpicon) {
      const de = p.salpicon.de, verdad = esSalpicon(jug(p, de).dados);
      const perdedor = verdad ? id : de;
      terminarRonda(p, { tipo: 'salpicon', por: id, contra: de, verdad, perdedor, inicia: perdedor });
      return;
    }
    if (!p.apuesta) falla('Todavía no hay apuesta para dudar');
    const todos = p.jugadores.flatMap(x => x.dados);
    const hay = contar(todos, p.apuesta.valor);
    const verdad = hay >= p.apuesta.cantidad;
    const perdedor = verdad ? id : p.apuesta.de;
    terminarRonda(p, { tipo: 'duda', por: id, contra: p.apuesta.de, apuesta: p.apuesta, hay, verdad, perdedor, inicia: perdedor });
    return;
  }

  if (tipo === 'cazar') {
    if (!p.apuesta) falla('Todavía no hay apuesta para cazar');
    if (p.salpicon) falla('Después de un salpicón no se puede cazar');
    const todos = p.jugadores.flatMap(x => x.dados);
    const hay = contar(todos, p.apuesta.valor);
    const exacta = hay === p.apuesta.cantidad;
    const r = { tipo: 'caza', por: id, contra: p.apuesta.de, apuesta: p.apuesta, hay, verdad: exacta, inicia: id };
    if (exacta) r.ganador = id; else r.perdedor = id;
    terminarRonda(p, r);
    return;
  }

  falla('Jugada desconocida');
}

/** Lo que puede ver el jugador `id`: los dados ajenos (y los propios en ronda ciega) van ocultos como 0. */
export const puedeVer = (p, j) => !p.ciega || j.cantidad === 1;

export function vistaPara(p, id) {
  const v = JSON.parse(JSON.stringify(p));
  const todoAbierto = p.fase === 'revelar' || p.fase === 'fin';
  for (const j of v.jugadores) {
    // qué robot es cuál solo se sabe al final; quién miró en ronda ciega, solo al revelar
    if (p.fase !== 'fin') delete j.robot;
    if (j.id !== id && !todoAbierto) delete j.vio;
    if (todoAbierto || (j.id === id && (puedeVer(p, j) || j.vio))) continue;
    j.dados = j.dados.map(() => 0);
  }
  v.yo = id;
  return v;
}

/** Texto del resultado de una ronda para mostrar a todos. */
export function textoResultado(p) {
  const r = p.resultado; if (!r) return '';
  const n = id => jug(p, id)?.nombre ?? '¿?';
  const efecto = (id, e) => ({
    reserva: r.ganador === id ? `${n(id)} guarda un dado de reserva` : `${n(id)} gasta su dado de reserva y sigue con ${jug(p, id).cantidad}`,
    dado: r.ganador === id ? `${n(id)} gana un dado` : `${n(id)} pierde un dado`,
    eliminado: `${n(id)} queda eliminado`,
  }[e]);
  if (r.anulada) {
    const quienes = r.miraron.map(m => `${n(m.id)} (${{ reserva: 'gasta su reserva', dado: 'pierde un dado', eliminado: 'queda eliminado' }[m.efecto]})`);
    const que = r.tipo === 'salpicon' ? `dudó el salpicón de ${n(r.contra)}` : `${r.tipo === 'duda' ? 'dudó' : 'cazó'} ${textoApuesta(r.apuesta)}`;
    return `${n(r.por)} ${que}, pero era ronda ciega y miraron sus dados: ${quienes.join(', ')}. No cuenta la jugada. Empieza ${n(r.inicia)}.`;
  }
  if (r.tipo === 'salpicon') {
    return `${n(r.por)} dudó el salpicón de ${n(r.contra)}: ${r.verdad ? 'era verdadero' : 'era falso'}. ${efecto(r.perdedor, r.efecto)}.`;
  }
  const hay = `había ${r.hay} ${r.hay === 1 ? NOMBRE1[r.apuesta.valor] : NOMBRES[r.apuesta.valor]}`;
  if (r.tipo === 'duda') {
    return `${n(r.por)} dudó ${textoApuesta(r.apuesta)} de ${n(r.contra)} y ${hay}. ${efecto(r.perdedor, r.efecto)}.`;
  }
  return `${n(r.por)} cazó ${textoApuesta(r.apuesta)} y ${hay}${r.verdad ? ', ¡exacto!' : ''}. ${efecto(r.verdad ? r.ganador : r.perdedor, r.efecto)}.`;
}
