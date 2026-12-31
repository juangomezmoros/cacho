// Conexión entre celulares con PeerJS (global `Peer`, cargado en index.html).
// El anfitrión guarda la partida, aplica las reglas y le manda a cada uno su vista.
import { crearPartida, agregarJugador, quitarJugador, moverJugador, empezar, jugar, vistaPara } from './reglas.js';
import { PERFILES, NOMBRES_ROBOT, esRobot, jugadaRobot } from './robots.js';

const PREFIJO = 'cacho-jp-';
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function rand() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
const nuevoCodigo = () => Array.from({ length: 4 }, () => LETRAS[Math.floor(rand() * LETRAS.length)]).join('');

// ?prueba=b separa los datos guardados, para probar varios jugadores en pestañas del mismo navegador
const NS = (new URLSearchParams(location.search).get('prueba') || '').replace(/\W/g, '');
function guardarLS(k, v) { try { k += NS; v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function leerLS(k) { try { return JSON.parse(localStorage.getItem(k + NS)); } catch { return null; } }

const aleatorio = n => Array.from({ length: n }, () => Math.floor(rand() * 36).toString(36)).join('');

/** Id fijo de este celular, para poder reconectarse a la misma silla. Lo ven todos. */
export function miId() {
  let id = leerLS('cacho.id');
  if (!id) { id = aleatorio(12); guardarLS('cacho.id', id); }
  return id;
}
/** Clave secreta de este celular: solo la conoce el anfitrión, y prueba que la silla es tuya. */
function miClave() {
  let c = leerLS('cacho.clave');
  if (!c) { c = aleatorio(24); guardarLS('cacho.clave', c); }
  return c;
}

export const sesionGuardada = () => leerLS('cacho.sesion');
export const olvidarSesion = () => { guardarLS('cacho.sesion', null); guardarLS('cacho.partida', null); };

function hayPeer() {
  if (typeof window.Peer !== 'function') throw new Error('No se pudo cargar la conexión. Revisa el internet y recarga.');
}

// ---------------------------------------------------------------------
// Anfitrión
// ---------------------------------------------------------------------
export function crearSala({ nombre, codigo, alCambiar, alAviso }) {
  hayPeer();
  const yo = miId();
  const guardada = codigo && leerLS('cacho.partida');
  const recuperando = !!(guardada && guardada.codigo === codigo);
  let p = recuperando ? guardada.p : crearPartida();
  const claves = (recuperando && guardada.claves) || {};   // id del jugador → su clave secreta
  const codigoNuevo = !codigo;
  codigo = codigo || nuevoCodigo();
  if (!p.jugadores.some(j => j.id === yo)) agregarJugador(p, yo, nombre);
  guardarLS('cacho.sesion', { rol: 'anfitrion', codigo, nombre });

  const conns = new Map();   // id del jugador → conexión
  let peer, cerrado = false, timer;

  function abrir() {
    if (cerrado) return;
    peer = new Peer(PREFIJO + codigo, { debug: 0 });
    peer.on('open', () => difundir());
    peer.on('connection', conn => {
      conn.on('data', msg => recibir(conn, msg));
      conn.on('close', () => {
        if (conn.jugador && conns.get(conn.jugador) === conn) { conns.delete(conn.jugador); difundir(); }
      });
    });
    peer.on('disconnected', () => { if (!cerrado) try { peer.reconnect(); } catch {} });
    peer.on('error', e => {
      if (cerrado) return;
      if (e.type === 'unavailable-id' && codigoNuevo && p.fase === 'sala' && p.jugadores.length === 1) {
        codigo = nuevoCodigo();                       // el código ya existía: otro
        guardarLS('cacho.sesion', { rol: 'anfitrion', codigo, nombre });
        peer.destroy(); abrir(); return;
      }
      if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        alAviso(e.type === 'unavailable-id' ? 'Recuperando la sala…' : 'Sin conexión, reintentando…');
        clearTimeout(timer);
        timer = setTimeout(() => { peer.destroy(); abrir(); }, 3000);
      }
    });
  }

  function recibir(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hola') {
      const id = String(msg.id), clave = String(msg.clave || '');
      const rechazar = texto => { conn.send({ t: 'error', msg: texto, fatal: true }); setTimeout(() => conn.close(), 500); };
      // Los ids los ven todos: para volver a una silla hay que traer su clave secreta
      if (id === yo || esRobot(id) || clave.length < 16 || (claves[id] && claves[id] !== clave)) {
        rechazar('Ese puesto es de otro celular'); return;
      }
      try { agregarJugador(p, id, msg.nombre); }
      catch (e) { rechazar(e.message); return; }
      claves[id] = clave;
      const vieja = conns.get(id);
      if (vieja && vieja !== conn) try { vieja.close(); } catch {}
      conn.jugador = id;
      conns.set(id, conn);
      guardar(); difundir();
    } else if (msg.t === 'jugada' && conn.jugador) {
      const err = ejecutar(conn.jugador, msg.a);
      if (err) conn.send({ t: 'error', msg: err });
    }
  }

  function ejecutar(id, a) {
    const copia = JSON.parse(JSON.stringify(p));
    try {
      if (a && ['empezar', 'mover', 'quitar', 'robot'].includes(a.tipo)) {
        if (id !== yo) throw new Error('Eso lo hace quien creó la sala');
        if (a.tipo === 'empezar') empezar(copia, rand);
        if (a.tipo === 'mover') moverJugador(copia, a.id, a.delta);
        if (a.tipo === 'robot') {
          // personalidad y nombre al azar: nadie sabe qué robot es cuál hasta el final
          const usados = copia.jugadores.map(j => j.robot).filter(Boolean);
          const libres = Object.keys(PERFILES).filter(k => !usados.includes(k));
          const opciones = libres.length ? libres : Object.keys(PERFILES);
          const perfil = opciones[Math.floor(rand() * opciones.length)];
          const nombres = NOMBRES_ROBOT.filter(n => !copia.jugadores.some(j => j.nombre === n));
          const nombre = nombres[Math.floor(rand() * nombres.length)] || 'Robot';
          agregarJugador(copia, 'robot-' + aleatorio(8), nombre).robot = perfil;
        }
        if (a.tipo === 'quitar') {
          if (a.id === yo) throw new Error('No te puedes sacar a ti mismo');
          quitarJugador(copia, a.id, rand);
          const c = conns.get(a.id);
          if (c) { c.send({ t: 'error', msg: 'Quien creó la sala te sacó de la partida', fatal: true }); conns.delete(a.id); }
        }
      } else if (a && a.tipo === 'siguiente' && copia.resultado && (id === yo || esRobot(copia.resultado.inicia))) {
        // quien creó la sala puede pasar la ronda por quien la inicia (por si se desconectó);
        // si la inicia un robot, cualquiera la pasa cuando todos hayan visto
        jugar(copia, copia.resultado.inicia, a, rand);
      } else jugar(copia, id, a, rand);
    } catch (e) { return e.message; }
    p = copia; guardar(); difundir();
    return null;
  }

  function guardar() { guardarLS('cacho.partida', { codigo, p, claves }); }

  // Los robots juegan solos en su turno, con una pausa como si pensaran
  let timerRobot = null, claveRobot = null;
  function programarRobots() {
    const id = p.fase === 'direccion' ? p.iniciador : p.fase === 'apuestas' ? p.turno : null;
    const clave = id && esRobot(id) ? `${p.ronda}:${p.fase}:${id}:${JSON.stringify(p.apuesta)}:${!!p.salpicon}` : null;
    if (clave === claveRobot) return;
    clearTimeout(timerRobot); claveRobot = clave;
    if (!clave || cerrado) return;
    const pausa = p.fase === 'direccion' ? 1800 + rand() * 800 : 1600 + rand() * 1800;
    timerRobot = setTimeout(() => {
      claveRobot = null;
      if (cerrado) return;
      const a = jugadaRobot(p, id, rand);
      if (a) ejecutar(id, a);
    }, pausa);
  }

  function difundir() {
    const robots = p.jugadores.filter(j => esRobot(j.id)).map(j => j.id);
    const conectados = [yo, ...conns.keys(), ...robots];
    for (const [id, c] of conns) if (c.open) c.send({ t: 'estado', v: vistaPara(p, id), conectados, codigo });
    alCambiar(vistaPara(p, yo), { conectados, anfitrion: true, codigo });
    programarRobots();
  }

  abrir();
  difundir();
  return {
    get codigo() { return codigo; },
    jugar(a) { const err = ejecutar(yo, a); if (err) alAviso(err); },
    salir() {
      cerrado = true; clearTimeout(timer); clearTimeout(timerRobot); olvidarSesion();
      // avisar a todos antes de cortar, para que no se queden buscando la sala
      for (const c of conns.values()) try { c.open && c.send({ t: 'error', msg: 'Quien creó la sala la cerró', fatal: true }); } catch {}
      setTimeout(() => { try { peer.destroy(); } catch {} }, 600);
    },
  };
}

// ---------------------------------------------------------------------
// Jugador que se une
// ---------------------------------------------------------------------
export function unirse({ codigo, nombre, alCambiar, alAviso, alFatal }) {
  hayPeer();
  codigo = String(codigo).trim().toUpperCase();
  const yo = miId();
  guardarLS('cacho.sesion', { rol: 'jugador', codigo, nombre });
  let peer = null, conn = null, gen = 0, cerrado = false, timer;

  function conectar() {
    if (cerrado) return;
    if (!peer || peer.destroyed) {
      peer = new Peer({ debug: 0 });
      peer.on('open', abrirConn);
      peer.on('disconnected', () => { if (!cerrado) try { peer.reconnect(); } catch {} });
      peer.on('error', e => {
        if (cerrado) return;
        if (e.type === 'peer-unavailable') { alAviso(`Buscando la sala ${codigo}…`); reintentar(false); }
        else { alAviso('Sin conexión, reintentando…'); reintentar(true); }
      });
    } else if (peer.open) abrirConn();
  }

  function abrirConn() {
    const mia = ++gen;
    try { conn && conn.close(); } catch {}
    conn = peer.connect(PREFIJO + codigo, { reliable: true, serialization: 'json' });
    conn.on('open', () => { if (mia === gen) conn.send({ t: 'hola', id: yo, clave: miClave(), nombre }); });
    conn.on('data', msg => {
      if (mia !== gen || !msg) return;
      if (msg.t === 'estado') alCambiar(msg.v, { conectados: msg.conectados, anfitrion: false, codigo });
      else if (msg.t === 'error') {
        if (msg.fatal) { cerrado = true; olvidarSesion(); try { peer.destroy(); } catch {} alFatal(msg.msg); }
        else alAviso(msg.msg);
      }
    });
    conn.on('close', () => { if (mia === gen && !cerrado) { alAviso('Se cortó la conexión, reconectando…'); reintentar(false); } });
  }

  function reintentar(desdeCero) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (desdeCero && peer) { try { peer.destroy(); } catch {} peer = null; }
      conectar();
    }, 2500);
  }

  conectar();
  return {
    codigo,
    jugar(a) {
      if (conn && conn.open) conn.send({ t: 'jugada', a });
      else alAviso('Sin conexión con la sala');
    },
    salir() { cerrado = true; clearTimeout(timer); try { peer && peer.destroy(); } catch {} olvidarSesion(); },
  };
}
