import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, runTransaction, onSnapshot, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, INICIO, FIN } from './config.js';

const $ = id => document.getElementById(id);
const BEBIDAS = { vinillo: 'Vinillo', cerveza: 'Cerveza/Tinto', copa: 'Copa', cachimba: 'Cachimba' };
const aviso = t => { $('aviso').textContent = t; };
const abierto = () => Date.now() >= INICIO && Date.now() < FIN;
let usuario = null, borrador = {}, enviando = false, dejarDeEscuchar = null;

function cuentaAtras() {
  const dia = d => { const p = new Date(d); return Date.UTC(p.getFullYear(), p.getMonth(), p.getDate()); };
  const dias = Math.max(0, Math.round((dia(INICIO) - dia(Date.now())) / 86400000));
  const h = new Date();
  let meses = (INICIO.getFullYear() - h.getFullYear()) * 12 + INICIO.getMonth() - h.getMonth();
  if (INICIO.getDate() < h.getDate()) meses--;
  $('titulo').textContent = 'Fiestas de Huércal ' + INICIO.getFullYear();
  $('dias').textContent = 'Días: ' + dias;
  $('semanas').textContent = 'Semanas: ' + Math.floor(dias / 7);
  $('meses').textContent = 'Meses: ' + Math.max(0, meses);
}

const filas = Object.entries(BEBIDAS).map(([k, nombre]) => {
  const fila = document.createElement('div');
  fila.className = 'fila';
  fila.innerHTML = '<span></span><button class="menos">−</button><button>+</button>';
  const [texto, menos, mas] = fila.children;
  menos.ariaLabel = 'Quitar ' + nombre;
  mas.ariaLabel = 'Añadir ' + nombre;
  const cambiar = d => {
    borrador[k] = Math.min(20, Math.max(0, (borrador[k] || 0) + d));
    localStorage.setItem('borrador-' + usuario.uid, JSON.stringify(borrador));
    pintar();
  };
  menos.onclick = () => cambiar(-1);
  mas.onclick = () => cambiar(1);
  $('contadores').append(fila);
  return () => {
    const v = borrador[k] || 0;
    texto.textContent = nombre + ': ' + v;
    menos.disabled = !abierto() || enviando || v === 0;
    mas.disabled = !abierto() || enviando || v === 20;
  };
});

function pintar() {
  if (!usuario) return;
  filas.forEach(f => f());
  $('enviar').disabled = !abierto() || enviando || !Object.values(borrador).some(v => v > 0);
  $('enviar').textContent = Date.now() < INICIO ? 'Se abre el ' + INICIO.toLocaleDateString('es-ES')
    : Date.now() >= FIN ? 'Plazo cerrado' : enviando ? 'Enviando…' : 'Enviar ✓';
}

function pintarRanking(snap) {
  const total = {};
  snap.forEach(d => {
    const e = d.data();
    const t = total[e.uid] ||= { nombre: e.nombre, vinillo: 0, cerveza: 0, copa: 0, cachimba: 0 };
    for (const k in BEBIDAS) t[k] += e[k];
  });
  const suma = t => t.vinillo + t.cerveza + t.copa;
  $('ranking').replaceChildren(...Object.values(total).sort((a, b) => suma(b) - suma(a)).map(t => {
    const li = document.createElement('li');
    const detalle = document.createElement('small');
    li.textContent = t.nombre + ': ' + suma(t);
    detalle.textContent = Object.entries(BEBIDAS).map(([k, n]) => n + ' ' + t[k]).join(', ');
    li.append(detalle);
    return li;
  }));
}

cuentaAtras();
setInterval(() => { cuentaAtras(); pintar(); }, 30000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

if (firebaseConfig.apiKey === 'PON_AQUI') {
  aviso('Falta configurar Firebase en config.js');
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);   // la sesión se queda guardada en el móvil
  const db = getFirestore(app);

  onAuthStateChanged(auth, u => {
    dejarDeEscuchar?.();
    usuario = u;
    $('acceso').hidden = !!u;
    $('app').hidden = !u;
    if (!u) return aviso('');
    aviso('Hola, ' + u.email.split('@')[0]);
    borrador = JSON.parse(localStorage.getItem('borrador-' + u.uid) || '{}');
    dejarDeEscuchar = onSnapshot(collection(db, 'envios'), pintarRanking,
      () => aviso('No se pudo cargar el ranking.'));
    pintar();
  });

  $('acceso').onsubmit = async ev => {
    ev.preventDefault();
    const correo = $('usuario').value.trim().toLowerCase() + '@huercal.example';
    const entrar = ev.submitter?.value === 'registro' ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
    try {
      await entrar(auth, correo, $('clave').value);
      $('clave').value = '';
    } catch (e) {
      aviso(e.code === 'auth/email-already-in-use' ? 'Ese usuario ya existe.'
        : e.code === 'auth/network-request-failed' ? 'Sin conexión.'
        : 'Usuario o contraseña incorrectos.');
    }
  };

  $('enviar').onclick = async () => {
    const datos = {};
    for (const k in BEBIDAS) datos[k] = borrador[k] || 0;
    const resumen = Object.entries(BEBIDAS).map(([k, n]) => n + ': ' + datos[k]).join('\n');
    if (!confirm(resumen + '\n\n¿Enviar? Después no se puede borrar ni cambiar.')) return;
    enviando = true; pintar();
    try {
      // La transacción falla si no hay conexión: no quedan envíos a medias
      await runTransaction(db, async tx => tx.set(doc(collection(db, 'envios')), {
        ...datos, uid: usuario.uid, nombre: usuario.email.split('@')[0], creado: serverTimestamp()
      }));
      borrador = {};
      localStorage.removeItem('borrador-' + usuario.uid);
      aviso('Enviado ✓');
    } catch (e) {
      aviso('No se ha enviado. Revisa la conexión y el plazo.');
    }
    enviando = false; pintar();
  };

  $('salir').onclick = () => signOut(auth);
}
