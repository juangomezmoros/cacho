// Pruebas del motor de reglas: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esApuestaValida, cantidadMinima, contar, esSalpicon, crearPartida, agregarJugador,
  empezar, jugar, vistaPara, siguiente, textoResultado, quitarJugador,
} from './reglas.js';

const ap = (cantidad, valor) => ({ cantidad, valor });

test('3.3 subir apuestas normales (ejemplos de tres cuatros)', () => {
  const actual = ap(3, 4);
  assert.ok(esApuestaValida(actual, ap(4, 4)));
  assert.ok(esApuestaValida(actual, ap(5, 4)));
  assert.ok(esApuestaValida(actual, ap(3, 5)));
  assert.ok(esApuestaValida(actual, ap(3, 6)));
  assert.ok(esApuestaValida(actual, ap(4, 2)));
  assert.ok(!esApuestaValida(actual, ap(3, 4)));
  assert.ok(!esApuestaValida(actual, ap(2, 5)));
  assert.ok(!esApuestaValida(actual, ap(3, 3)));
});

test('3.4 tabla de ases mínimos', () => {
  const tabla = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 8: 5 };
  for (const [n, ases] of Object.entries(tabla)) {
    assert.equal(cantidadMinima(ap(+n, 3), 1), ases, `${n} de algo`);
    assert.ok(esApuestaValida(ap(+n, 3), ap(ases, 1)));
    assert.ok(!esApuestaValida(ap(+n, 3), ap(ases - 1, 1)));
  }
});

test('3.5 y 3.6 subir dentro de ases y salir de ases', () => {
  assert.ok(esApuestaValida(ap(3, 1), ap(4, 1)));
  assert.ok(!esApuestaValida(ap(3, 1), ap(3, 1)));
  assert.ok(esApuestaValida(ap(3, 1), ap(7, 2)));
  assert.ok(esApuestaValida(ap(3, 1), ap(7, 6)));
  assert.ok(esApuestaValida(ap(3, 1), ap(8, 2)));
  assert.ok(!esApuestaValida(ap(3, 1), ap(6, 6)));
});

test('primera apuesta libre y tope de dados en mesa', () => {
  assert.ok(esApuestaValida(null, ap(1, 1)));
  assert.ok(esApuestaValida(null, ap(2, 5), 10));
  assert.ok(!esApuestaValida(null, ap(11, 5), 10));
  assert.ok(!esApuestaValida(null, ap(0, 5)));
  assert.ok(!esApuestaValida(null, ap(2, 7)));
});

test('contar con comodín, salvo en ases', () => {
  const d = [1, 4, 4, 2, 1, 6];
  assert.equal(contar(d, 4), 4);
  assert.equal(contar(d, 1), 2);
  assert.equal(contar(d, 3), 2);
});

test('salpicón: cinco valores distintos', () => {
  assert.ok(esSalpicon([1, 2, 3, 4, 5]));
  assert.ok(esSalpicon([6, 2, 3, 4, 5]));
  assert.ok(!esSalpicon([1, 2, 3, 4, 4]));
  assert.ok(!esSalpicon([1, 2, 3, 4]));
});

// Partida de prueba con dados puestos a mano
function partida(n = 3) {
  const p = crearPartida();
  for (let i = 0; i < n; i++) agregarJugador(p, 'j' + i, 'J' + i);
  let k = 0;
  empezar(p, () => (k++ * 0.37) % 1);
  return p;
}
function preparar(p, dados, iniciador = 'j0', dir = 1) {
  p.jugadores.forEach((j, i) => { j.dados = dados[i]; j.cantidad = dados[i].length; });
  p.iniciador = p.turno = iniciador;
  p.fase = 'direccion';
  jugar(p, iniciador, { tipo: 'direccion', dir });
}

test('tirada inicial: empate se desempata solo entre empatados', () => {
  const p = crearPartida();
  ['a', 'b', 'c'].forEach(id => agregarJugador(p, id, id));
  const seq = [5, 5, 2, 3, 6].map(v => (v - 1) / 6 + 0.01);
  let k = 0;
  empezar(p, () => seq[k++] ?? 0.1);
  assert.equal(p.inicial.tiradas.length, 2);
  assert.deepEqual(p.inicial.tiradas[1].map(t => t.id), ['a', 'b']);
  assert.equal(p.inicial.ganador, 'b');
  assert.equal(p.iniciador, 'b');
  assert.equal(p.fase, 'direccion');
});

test('dirección y turnos (horario y antihorario)', () => {
  const p = partida(3);
  preparar(p, [[2], [3], [4]], 'j0', -1);
  assert.equal(siguiente(p, 'j0'), 'j2');
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  assert.equal(p.turno, 'j2');
  assert.throws(() => jugar(p, 'j1', { tipo: 'dudar' }), /No es tu turno/);
});

test('dudar: apuesta correcta pierde el que duda y él inicia', () => {
  const p = partida(2);
  preparar(p, [[4, 4, 1, 2, 3], [4, 5, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 4, valor: 4 });   // hay 4 (tres cuatros + un as)
  jugar(p, 'j1', { tipo: 'dudar' });
  assert.equal(p.fase, 'revelar');
  assert.equal(p.resultado.hay, 4);
  assert.equal(p.resultado.perdedor, 'j1');
  assert.equal(p.jugadores[1].cantidad, 4);
  assert.equal(p.resultado.inicia, 'j1');
  assert.match(textoResultado(p), /J1 dudó 4 cuadras de J0 y había 4 cuadras\. J1 pierde un dado/);
  jugar(p, 'j1', { tipo: 'siguiente' });
  assert.equal(p.fase, 'direccion');
  assert.equal(p.iniciador, 'j1');
  assert.equal(p.jugadores[1].dados.length, 4);
});

test('dudar: apuesta incorrecta pierde el que apostó', () => {
  const p = partida(2);
  preparar(p, [[2, 2, 3, 3, 5], [6, 6, 6, 5, 5]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 2, valor: 1 });
  jugar(p, 'j1', { tipo: 'dudar' });
  assert.equal(p.resultado.perdedor, 'j0');
  assert.equal(p.jugadores[0].cantidad, 4);
});

test('cazar exacto con 5 dados da reserva, y la reserva protege la próxima pérdida', () => {
  const p = partida(2);
  preparar(p, [[3, 3, 2, 2, 2], [3, 1, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 4, valor: 3 });
  jugar(p, 'j1', { tipo: 'cazar' });
  assert.equal(p.resultado.verdad, true);
  assert.equal(p.jugadores[1].cantidad, 5);
  assert.equal(p.jugadores[1].reserva, 1);
  assert.equal(p.resultado.inicia, 'j1');
  assert.match(textoResultado(p), /guarda un dado de reserva/);

  jugar(p, 'j1', { tipo: 'siguiente' });
  preparar(p, [[2, 2, 2, 2, 2], [6, 6, 6, 6, 6]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 4 });
  jugar(p, 'j0', { tipo: 'dudar' });
  assert.equal(p.resultado.perdedor, 'j1');
  assert.equal(p.resultado.efecto, 'reserva');
  assert.equal(p.jugadores[1].cantidad, 5);
  assert.equal(p.jugadores[1].reserva, 0);
});

test('cazar con menos de 5 gana un dado; cazar mal pierde y el cazador inicia', () => {
  const p = partida(2);
  preparar(p, [[2, 2, 2], [2, 5]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 4, valor: 2 });
  jugar(p, 'j1', { tipo: 'cazar' });
  assert.equal(p.jugadores[1].cantidad, 3);

  jugar(p, 'j1', { tipo: 'siguiente' });
  preparar(p, [[2, 2, 2], [3, 5, 6]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 2, valor: 2 });
  jugar(p, 'j0', { tipo: 'cazar' });
  assert.equal(p.resultado.perdedor, 'j0');
  assert.equal(p.jugadores[0].cantidad, 2);
  assert.equal(p.resultado.inicia, 'j0');
});

test('salpicón: el siguiente no puede cazar; dudar salpicón verdadero pierde quien duda', () => {
  const p = partida(3);
  preparar(p, [[1, 2, 3, 4, 5], [6, 6, 6, 6, 6], [2, 2, 2, 2, 2]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 3, valor: 6 });
  jugar(p, 'j1', { tipo: 'salpicon' });
  assert.throws(() => jugar(p, 'j2', { tipo: 'cazar' }), /salpicón/);
  assert.throws(() => jugar(p, 'j2', { tipo: 'apostar', cantidad: 3, valor: 5 }), /no sube/);
  jugar(p, 'j2', { tipo: 'apostar', cantidad: 4, valor: 6 });
  assert.equal(p.salpicon, null);
  jugar(p, 'j0', { tipo: 'cazar' });                 // ya se puede cazar otra vez: hay 5 senas
  assert.equal(p.resultado.verdad, false);
});

test('dudar salpicón verdadero: pierde quien duda', () => {
  const p = partida(2);
  preparar(p, [[1, 2, 3, 4, 5], [6, 6, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'salpicon' });
  jugar(p, 'j1', { tipo: 'dudar' });
  assert.equal(p.resultado.verdad, true);
  assert.equal(p.resultado.perdedor, 'j1');
  assert.equal(p.jugadores[0].cantidad, 5);          // el salpicón verdadero no gana dado
});

test('salpicón falso: pierde quien lo declaró', () => {
  const p = partida(2);
  preparar(p, [[1, 2, 3, 4, 4], [6, 6, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'salpicon' });
  assert.throws(() => jugar(p, 'j1', { tipo: 'salpicon' }), /solo se puede dudar o subir/);
  jugar(p, 'j1', { tipo: 'dudar' });
  assert.equal(p.resultado.tipo, 'salpicon');
  assert.equal(p.resultado.verdad, false);
  assert.equal(p.resultado.perdedor, 'j0');
  assert.match(textoResultado(p), /era falso/);
});

test('salpicón: solo con 5 dados y una vez por ronda', () => {
  const p = partida(2);
  preparar(p, [[1, 2, 3, 4, 5], [6, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'salpicon' });
  assert.throws(() => jugar(p, 'j1', { tipo: 'salpicon' }), /./);
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 2, valor: 3 });
  assert.throws(() => jugar(p, 'j0', { tipo: 'salpicon' }), /Ya declaraste/);
});

test('ronda ciega por pérdida del segundo dado', () => {
  const p = partida(3);
  preparar(p, [[2, 3], [4, 4, 4], [5, 5]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 3, valor: 4 });
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 4, valor: 4 });
  jugar(p, 'j2', { tipo: 'dudar' });              // hay 3 cuadras: pierde j1 (3 → 2), no es ciega
  assert.equal(p.resultado.ciega, false);
  jugar(p, 'j1', { tipo: 'siguiente' });
  preparar(p, [[2, 3], [4, 4], [5, 5]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 4 });
  jugar(p, 'j2', { tipo: 'dudar' });              // hay 2: pierde j1 (2 → 1) → ciega
  assert.equal(p.resultado.ciega, true);
  jugar(p, 'j1', { tipo: 'siguiente' });
  assert.equal(p.ciega, true);
  assert.equal(p.iniciador, 'j1');
  assert.deepEqual(vistaPara(p, 'j0').jugadores[0].dados, [0, 0]);
  assert.equal(vistaPara(p, 'j1').jugadores[1].dados.length, 1);
  assert.notEqual(vistaPara(p, 'j1').jugadores[1].dados[0], 0);
});

test('vista: los dados ajenos van ocultos hasta revelar', () => {
  const p = partida(2);
  preparar(p, [[2, 3], [4, 5]]);
  const v = vistaPara(p, 'j0');
  assert.deepEqual(v.jugadores[0].dados, [2, 3]);
  assert.deepEqual(v.jugadores[1].dados, [0, 0]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  jugar(p, 'j1', { tipo: 'dudar' });
  assert.deepEqual(vistaPara(p, 'j0').jugadores[1].dados, [4, 5]);
});

test('eliminación, salto de turno y ganador', () => {
  const p = partida(3);
  preparar(p, [[2], [3, 3], [4, 4]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 2, valor: 2 });
  jugar(p, 'j1', { tipo: 'dudar' });                // hay 1 pato: j0 eliminado
  assert.equal(p.resultado.efecto, 'eliminado');
  assert.equal(p.resultado.inicia, 'j1');           // j0 no puede iniciar
  jugar(p, 'j1', { tipo: 'siguiente' });
  preparar(p, [[], [3], [4]], 'j1');
  assert.equal(siguiente(p, 'j2'), 'j1');           // se salta a j0
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 2, valor: 3 });
  jugar(p, 'j2', { tipo: 'dudar' });                // hay 1: j1 eliminado
  assert.equal(p.ganador, 'j2');
  jugar(p, 'j2', { tipo: 'siguiente' });
  assert.equal(p.fase, 'fin');
});

test('siguiente ronda: solo la pasa quien la inicia', () => {
  const p = partida(3);
  preparar(p, [[2, 2], [3, 3], [4, 4]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  jugar(p, 'j1', { tipo: 'dudar' });                // apuesta correcta: pierde e inicia j1
  assert.throws(() => jugar(p, 'j2', { tipo: 'siguiente' }), /quien la inicia/);
  assert.equal(p.fase, 'revelar');
  jugar(p, 'j1', { tipo: 'siguiente' });
  assert.equal(p.fase, 'direccion');
});

test('sacar a un jugador a mitad de ronda: se reparte de nuevo sin él', () => {
  const p = partida(3);
  preparar(p, [[2, 2], [3, 3], [4, 4]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });   // turno de j1
  const ronda = p.ronda;
  quitarJugador(p, 'j1', () => 0.5);
  assert.equal(p.jugadores[1].cantidad, 0);
  assert.equal(p.jugadores[1].dados.length, 0);
  assert.equal(p.fase, 'direccion');
  assert.equal(p.ronda, ronda + 1);                 // ronda nueva: los celulares vuelven a agitar
  assert.equal(p.iniciador, 'j0');
  assert.equal(p.apuesta, null);
  jugar(p, 'j0', { tipo: 'direccion', dir: 1 });
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  assert.equal(p.turno, 'j2');                      // se salta al que salió
});

test('sacar a quien inicia o a quien debía pasar la ronda', () => {
  const p = partida(3);
  preparar(p, [[2, 2], [3, 3], [4, 4]]);
  p.fase = 'direccion'; p.iniciador = 'j0';
  quitarJugador(p, 'j0', () => 0.5);
  assert.equal(p.iniciador, 'j1');

  const q = partida(3);
  preparar(q, [[2, 2], [3, 3], [4, 4]]);
  jugar(q, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  jugar(q, 'j1', { tipo: 'dudar' });                // inicia j1
  quitarJugador(q, 'j1');
  assert.equal(q.resultado.inicia, 'j2');
  jugar(q, 'j2', { tipo: 'siguiente' });
  assert.equal(q.iniciador, 'j2');
});

test('sacar al penúltimo termina la partida', () => {
  const p = partida(2);
  preparar(p, [[2, 2], [3, 3]]);
  quitarJugador(p, 'j1');
  assert.equal(p.fase, 'fin');
  assert.equal(p.ganador, 'j0');
});

// ---------------------------------------------------------------------
// Dado de reserva (5.1): lo que JP vio en la prueba
// ---------------------------------------------------------------------
test('reserva: gano con 5 → 5+1; pierdo → 5 (se va la reserva, no un dado); pierdo otra → 4', () => {
  const p = partida(2);
  preparar(p, [[3, 3, 2, 2, 2], [3, 1, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 4, valor: 3 });
  jugar(p, 'j1', { tipo: 'cazar' });                       // exacto con 5 dados
  assert.deepEqual([p.jugadores[1].cantidad, p.jugadores[1].reserva], [5, 1]);
  jugar(p, 'j1', { tipo: 'siguiente' });
  assert.equal(p.jugadores[1].dados.length, 5, 'la reserva no se juega como sexto dado');

  preparar(p, [[2, 2, 2, 2, 2], [6, 6, 6, 6, 6]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 4 });
  jugar(p, 'j0', { tipo: 'dudar' });                       // j1 pierde: gasta la reserva
  assert.deepEqual([p.jugadores[1].cantidad, p.jugadores[1].reserva], [5, 0]);
  assert.match(textoResultado(p), /gasta su dado de reserva y sigue con 5/);

  jugar(p, 'j1', { tipo: 'siguiente' });
  preparar(p, [[2, 2, 2, 2, 2], [6, 6, 6, 6, 6]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 4 });
  jugar(p, 'j0', { tipo: 'dudar' });                       // sin reserva: ahora sí pierde un dado
  assert.deepEqual([p.jugadores[1].cantidad, p.jugadores[1].reserva], [4, 0]);
  jugar(p, 'j1', { tipo: 'siguiente' });
  assert.equal(p.jugadores[1].dados.length, 4);
});

test('reserva: se acumulan varias y cada pérdida gasta una (también al cazar mal o dudar un salpicón verdadero)', () => {
  const p = partida(2);
  p.jugadores[0].reserva = 2;
  preparar(p, [[2, 3, 4, 5, 6], [6, 6, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 2, valor: 6 });
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 6 });
  jugar(p, 'j0', { tipo: 'cazar' });                       // hay 6 senas: caza mal
  assert.deepEqual([p.jugadores[0].cantidad, p.jugadores[0].reserva], [5, 1]);
  jugar(p, 'j0', { tipo: 'siguiente' });
  preparar(p, [[2, 3, 4, 5, 6], [6, 6, 6, 6, 6]], 'j1');
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 2, valor: 6 });
  jugar(p, 'j0', { tipo: 'salpicon' });
  jugar(p, 'j1', { tipo: 'dudar' });                       // salpicón verdadero: pierde j1 (sin reserva)
  assert.deepEqual([p.jugadores[1].cantidad, p.jugadores[1].reserva], [4, 0]);
  assert.deepEqual([p.jugadores[0].cantidad, p.jugadores[0].reserva], [5, 1]);
});

test('reserva: con menos de 5, cazar bien suma un dado de verdad', () => {
  const p = partida(2);
  preparar(p, [[3, 3, 2], [3, 6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 3, valor: 3 });
  jugar(p, 'j1', { tipo: 'cazar' });
  assert.deepEqual([p.jugadores[1].cantidad, p.jugadores[1].reserva], [5, 0]);
});

// ---------------------------------------------------------------------
// Ronda ciega: se puede mirar, pero al final cuesta un dado
// ---------------------------------------------------------------------
function rondaCiega(dados = [[1], [4, 4, 4], [5, 5, 2]]) {
  const p = partida(dados.length);
  preparar(p, dados, 'j0');
  p.ciega = true;
  return p;
}

test('ronda ciega: si alguien mira, sus dados se le muestran solo a él y nadie más se entera', () => {
  const p = rondaCiega();
  assert.deepEqual(vistaPara(p, 'j1').jugadores[1].dados, [0, 0, 0]);
  jugar(p, 'j1', { tipo: 'mirar' });                       // en cualquier momento, no solo en su turno
  assert.deepEqual(vistaPara(p, 'j1').jugadores[1].dados, [4, 4, 4]);
  assert.equal(vistaPara(p, 'j2').jugadores[1].vio, undefined, 'los demás no saben quién miró');
  assert.deepEqual(vistaPara(p, 'j2').jugadores[1].dados, [0, 0, 0]);
  assert.throws(() => jugar(p, 'j0', { tipo: 'mirar' }), /Ya puedes ver/);   // con 1 dado sí ve
});

test('ronda ciega (escenario de JP): inicia uno con 1 dado, dos miran, alguien duda → solo pierden los que miraron', () => {
  // j0 inicia con 1 dado · j1 no mira · j2 mira · j3 no mira · j4 mira · j1 duda
  const p = rondaCiega([[3], [2, 2, 2], [4, 4, 4], [5, 5, 5], [6, 6, 6]]);
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 2, valor: 6 });
  jugar(p, 'j2', { tipo: 'mirar' });
  jugar(p, 'j1', { tipo: 'apostar', cantidad: 3, valor: 6 });
  jugar(p, 'j2', { tipo: 'apostar', cantidad: 4, valor: 6 });
  jugar(p, 'j3', { tipo: 'apostar', cantidad: 5, valor: 6 });
  jugar(p, 'j4', { tipo: 'mirar' });
  jugar(p, 'j4', { tipo: 'apostar', cantidad: 6, valor: 6 });
  jugar(p, 'j0', { tipo: 'dudar' });                       // había 3 senas: normalmente perdería j4...
  assert.equal(p.resultado.anulada, true);
  assert.deepEqual(p.jugadores.map(j => j.cantidad), [1, 3, 2, 3, 2], '...pero solo pierden j2 y j4, por mirar');
  // empatan j2 y j4 con 2: empieza el primero a la derecha (antihorario) de j0 → j4
  assert.equal(p.resultado.inicia, 'j4');
  assert.match(textoResultado(p), /era ronda ciega y miraron sus dados: J2 \(pierde un dado\), J4 \(pierde un dado\)\. No cuenta la jugada\. Empieza J4/);
  jugar(p, 'j4', { tipo: 'siguiente' });
  assert.equal(p.iniciador, 'j4');
  assert.equal(p.ciega, false);
  assert.ok(p.jugadores.every(j => !j.vio));
});

test('ronda ciega: de los que miraron empieza el que quede con menos dados; si queda con 1, otra ronda ciega', () => {
  const p = rondaCiega([[3], [2, 2, 2, 2], [4, 4], [5, 5, 5]]);
  jugar(p, 'j1', { tipo: 'mirar' });
  jugar(p, 'j2', { tipo: 'mirar' });
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 1, valor: 2 });
  jugar(p, 'j1', { tipo: 'cazar' });                       // la caza tampoco cuenta
  assert.deepEqual(p.jugadores.map(j => j.cantidad), [1, 3, 1, 3]);
  assert.equal(p.resultado.inicia, 'j2');
  assert.equal(p.resultado.ciega, true, 'j2 quedó con 1 dado e inicia');
});

test('ronda ciega: sin miradas se juega normal; mirar con reserva gasta la reserva; fuera de ronda ciega no hay "mirar"', () => {
  const p = rondaCiega();
  jugar(p, 'j0', { tipo: 'apostar', cantidad: 2, valor: 4 });
  jugar(p, 'j1', { tipo: 'dudar' });                       // hay 4 cuadras con el as: pierde j1 normal
  assert.equal(p.resultado.anulada, undefined);
  assert.equal(p.jugadores[1].cantidad, 2);

  const q = rondaCiega();
  q.jugadores[1].reserva = 1;
  jugar(q, 'j1', { tipo: 'mirar' });
  jugar(q, 'j0', { tipo: 'apostar', cantidad: 1, valor: 5 });
  jugar(q, 'j1', { tipo: 'dudar' });
  assert.deepEqual([q.jugadores[1].cantidad, q.jugadores[1].reserva], [3, 0]);

  const r = partida(2);
  preparar(r, [[2, 3], [4, 5]]);
  assert.throws(() => jugar(r, 'j0', { tipo: 'mirar' }));
});

test('vista: qué robot es cuál no viaja a los celulares hasta el final', () => {
  const p = partida(2);
  p.jugadores[1].robot = 'mentiroso';
  assert.equal(vistaPara(p, 'j0').jugadores[1].robot, undefined);
  p.fase = 'fin';
  assert.equal(vistaPara(p, 'j0').jugadores[1].robot, 'mentiroso');
});
