// Simulación de miles de partidas entre robots: node simular.mjs [partidas] [perfiles]
// Partidas completas con el motor real (reglas.js). Busca errores de tres formas:
// 1) el motor lanza error si una jugada no vale;
// 2) después de cada ronda se revisan "invariantes" (cosas que siempre deben cumplirse);
// 3) se revisa que la vista de cada celular no filtre dados ajenos ni qué robot es cuál.
const dir = new URL('./', import.meta.url).href;
const R = await import(dir + 'reglas.js');
const { PERFILES, jugadaRobot } = await import(dir + 'robots.js');

const PARTIDAS = +(process.argv[2] || 1500);
const mesa = (process.argv[3] || 'astuto,logico,mentiroso,logico').split(',');
const ids = mesa.map((perfil, i) => `${perfil}${i}`);
const stats = Object.fromEntries(ids.map(id => [id, { jugadas: 0, mentiras: 0, gana: 0 }]));
const fallas = [];
let anuladas = 0, rondas = 0, ciegas = 0, miradas = 0, reservasGanadas = 0, reservasGastadas = 0;
const falla = (msg, extra) => { if (fallas.length < 8) fallas.push([msg, extra]); };

for (let g = 0; g < PARTIDAS; g++) {
  const p = R.crearPartida();
  ids.forEach((id, i) => { R.agregarJugador(p, id, id); p.jugadores[i].robot = mesa[i]; });
  R.empezar(p);
  let antes = p.jugadores.map(j => j.cantidad + j.reserva);
  for (let paso = 0; paso < 20000 && p.fase !== 'fin'; paso++) {
    if (p.fase === 'revelar') {
      // --- invariantes de la ronda que terminó ---
      rondas++;
      const r = p.resultado;
      if (r.anulada) anuladas++;
      const esperado = p.jugadores.map(() => 0);
      const idx = id => p.jugadores.findIndex(j => j.id === id);
      // en ronda ciega con miradas no cuenta la jugada: solo pierden los que miraron
      if (r.anulada && (!r.miraron.length || r.efecto != null)) falla('ronda anulada mal', r);
      if (!r.anulada && r.perdedor) esperado[idx(r.perdedor)]--;
      if (!r.anulada && r.ganador) esperado[idx(r.ganador)]++;
      if (r.anulada) {
        const vivos = r.miraron.map(m => p.jugadores[idx(m.id)]).filter(j => j.cantidad > 0);
        if (vivos.length && !vivos.some(j => j.id === r.inicia)) falla('no inicia uno de los que miraron', r);
        if (vivos.length && p.jugadores[idx(r.inicia)].cantidad !== Math.min(...vivos.map(j => j.cantidad))) falla('no inicia el de menos dados', r);
      }
      for (const m of r.miraron) esperado[idx(m.id)]--;
      p.jugadores.forEach((j, i) => {
        const delta = j.cantidad + j.reserva - antes[i];
        // quien queda en 0 sin reserva pudo "perder" dos veces y quedar igual en 0
        if (delta !== esperado[i] && !(j.cantidad === 0 && delta > esperado[i])) falla('dados no cuadran', { j: j.id, delta, esperado: esperado[i], r });
        if (j.cantidad < 0 || j.cantidad > R.MAX || j.reserva < 0) falla('cantidad imposible', j);
        if (j.reserva > 0 && j.cantidad < R.MAX) falla('reserva con menos de 5', j);
        if (r.efecto === 'reserva' && r.ganador === j.id) reservasGanadas++;
      });
      if (r.efecto === 'reserva' && r.perdedor) reservasGastadas++;
      if (r.tipo === 'duda' || r.tipo === 'caza') {
        const hay = R.contar(p.jugadores.flatMap(j => j.dados), r.apuesta.valor);
        if (hay !== r.hay) falla('conteo distinto', r);
      }
      R.jugar(p, p.resultado.inicia, { tipo: 'siguiente' });
      if (p.fase === 'fin') break;
      antes = p.jugadores.map(j => j.cantidad + j.reserva);
      p.jugadores.forEach(j => { if (j.dados.length !== j.cantidad) falla('dados ≠ cantidad', j); });
      continue;
    }
    if (p.ciega && p.fase === 'direccion') {
      ciegas++;
      // un jugador curioso: a veces mira en ronda ciega
      for (const j of p.jugadores) if (j.cantidad > 1 && !j.vio && Math.random() < 0.3) { R.jugar(p, j.id, { tipo: 'mirar' }); miradas++; }
    }
    // --- ninguna vista filtra secretos ---
    if (paso % 7 === 0) for (const j of p.jugadores) {
      const v = R.vistaPara(p, j.id);
      for (const o of v.jugadores) {
        if (o.robot) falla('la vista revela el robot', o.id);
        if (o.id !== j.id && o.dados.some(d => d !== 0)) falla('la vista filtra dados ajenos', o.id);
        if (o.id === j.id && p.ciega && j.cantidad > 1 && !j.vio && o.dados.some(d => d !== 0)) falla('ronda ciega filtra mis dados', o.id);
      }
    }
    const id = p.fase === 'direccion' ? p.iniciador : p.turno;
    const a = jugadaRobot(p, id);
    if (!a) { falla('robot sin jugada', { fase: p.fase, id }); break; }
    if (a.tipo === 'apostar' || a.tipo === 'salpicon') { stats[id].jugadas++; if (a.mintio) stats[id].mentiras++; }
    try { R.jugar(p, id, a); }
    catch (e) { falla('el motor rechazó: ' + e.message, { a, apuesta: p.apuesta }); break; }
  }
  if (p.fase !== 'fin') falla('partida sin terminar', p.fase);
  else stats[p.ganador].gana++;
}

console.log(`${PARTIDAS} partidas, ${rondas} rondas, ${ciegas} rondas ciegas, ${miradas} miradas, ${anuladas} rondas anuladas por miradas, reservas ganadas ${reservasGanadas} / gastadas ${reservasGastadas}`);
console.log('FALLAS:', fallas.length ? fallas : 'ninguna');
for (const [id, s] of Object.entries(stats))
  console.log(id.padEnd(12), `gana ${(100 * s.gana / PARTIDAS).toFixed(1)}%`, `| farol ${(100 * s.mentiras / s.jugadas).toFixed(1)}%`);
