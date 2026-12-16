'use strict';

const CLAVE = 'mis-tarjetas-v1';
const COLORES = ['#1f6b4a', '#1d4f91', '#a3331f', '#6b3a8c', '#8a5a00', '#2f3a40'];

// Nombre en ZXing (lector) -> tipo en bwip-js (dibujo)
const FORMATOS = {
  QR_CODE: ['qrcode', 'QR'],
  EAN_13: ['ean13', 'EAN-13 (13 cifras)'],
  CODE_128: ['code128', 'Code 128'],
  EAN_8: ['ean8', 'EAN-8 (8 cifras)'],
  UPC_A: ['upca', 'UPC-A (12 cifras)'],
  UPC_E: ['upce', 'UPC-E'],
  CODE_39: ['code39', 'Code 39'],
  CODE_93: ['code93', 'Code 93'],
  ITF: ['interleaved2of5', 'ITF'],
  CODABAR: ['rationalizedCodabar', 'Codabar'],
  PDF_417: ['pdf417', 'PDF417'],
  AZTEC: ['azteccode', 'Aztec'],
  DATA_MATRIX: ['datamatrix', 'Data Matrix'],
};
const CUADRADOS = ['QR_CODE', 'AZTEC', 'DATA_MATRIX'];

const $ = id => document.getElementById(id);
let tarjetas = [];
let actual = null;      // tarjeta abierta
let borrador = null;    // { id, tipo, color } mientras se edita
let bloqueo = null;     // mantiene la pantalla encendida
let camara = null;
let relojMensaje;

/* ---------- Datos ---------- */

function esTarjeta(t) {
  if (!t || typeof t.id !== 'string' || typeof t.nombre !== 'string') return false;
  if (!COLORES.includes(t.color) || typeof t.nota !== 'string') return false;
  if (t.tipo === 'codigo') return Object.hasOwn(FORMATOS, t.formato) && typeof t.valor === 'string' && t.valor !== '';
  return t.tipo === 'enlace' && typeof t.destino === 'string' &&
    (t.modo === 'atajo' || (t.modo === 'web' && direccionWeb(t.destino) !== null));
}

function cargar() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) || '[]');
    tarjetas = datos.filter(esTarjeta);
  } catch { tarjetas = []; }
}

function guardar(nuevas) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(nuevas));
  } catch {
    avisar('No se ha podido guardar. ¿Estás en navegación privada?');
    return false;
  }
  tarjetas = nuevas;
  return true;
}

function direccionWeb(texto) {
  const t = texto.trim();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

/* ---------- Pantallas ---------- */

function mostrar(id) {
  for (const p of ['p-lista', 'p-ver', 'p-editar']) $(p).hidden = p !== id;
  if (id !== 'p-ver') soltarPantalla();
  window.scrollTo(0, 0);
}

function avisar(texto) {
  $('mensaje').textContent = texto;
  clearTimeout(relojMensaje);
  relojMensaje = setTimeout(() => { $('mensaje').textContent = ''; }, 4000);
}

function pintarLista() {
  $('lista').replaceChildren(...tarjetas.map(t => {
    const b = document.createElement('button');
    b.className = 'tarjeta';
    b.style.background = t.color;
    const nombre = document.createElement('b');
    nombre.textContent = t.nombre;
    const pie = document.createElement('span');
    pie.textContent = t.tipo === 'codigo' ? (t.nota || 'Ver código') : (t.nota || 'Abrir app');
    b.append(nombre, pie);
    b.onclick = () => abrir(t);
    return b;
  }));
  $('vacio').hidden = tarjetas.length > 0;
  mostrar('p-lista');
}

function abrir(t) {
  actual = t;
  $('v-nombre').textContent = t.nombre;
  $('v-nota').textContent = t.nota;
  const esCodigo = t.tipo === 'codigo';
  $('v-codigo').hidden = !esCodigo;
  $('v-valor').replaceChildren();
  if (esCodigo) {
    $('v-valor').textContent = t.valor;
    $('v-canvas').setAttribute('aria-label', 'Código de ' + t.nombre);
    try { dibujar($('v-canvas'), t.formato, t.valor); }
    catch { avisar('No se puede dibujar este código. Revisa el número y el tipo.'); }
    mantenerPantalla();
  } else {
    const b = document.createElement('button');
    b.textContent = 'Abrir ' + t.nombre;
    b.onclick = () => irA(t);
    $('v-valor').append(b);
  }
  mostrar('p-ver');
  if (!esCodigo) irA(t);
}

function irA(t) {
  location.href = t.modo === 'atajo'
    ? 'shortcuts://run-shortcut?name=' + encodeURIComponent(t.destino)
    : direccionWeb(t.destino);
}

/* ---------- Códigos ---------- */

function dibujar(canvas, formato, valor) {
  let texto = valor;
  if (formato === 'CODABAR' && !/^[A-D].*[A-D]$/i.test(texto)) texto = 'A' + texto + 'A';
  const opciones = {
    bcid: FORMATOS[formato][0], text: texto, backgroundcolor: 'FFFFFF',
    scale: CUADRADOS.includes(formato) ? 10 : 4, padding: 10,
  };
  if (formato === 'PDF_417') opciones.columns = 4;
  else if (!CUADRADOS.includes(formato)) opciones.height = 28;
  bwipjs.toCanvas(canvas, opciones);
}

function leerCodigo(lienzo) {
  try {
    const fuente = new ZXing.HTMLCanvasElementLuminanceSource(lienzo);
    const pistas = new Map([
      [ZXing.DecodeHintType.TRY_HARDER, true],
      [ZXing.DecodeHintType.POSSIBLE_FORMATS, Object.keys(FORMATOS).map(f => ZXing.BarcodeFormat[f])],
    ]);
    const r = new ZXing.MultiFormatReader().decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(fuente)), pistas);
    const formato = ZXing.BarcodeFormat[r.getBarcodeFormat()];
    return Object.hasOwn(FORMATOS, formato) ? { formato, valor: r.getText() } : null;
  } catch { return null; }
}

function usarLectura(r) {
  $('e-valor').value = r.valor;
  $('e-formato').value = r.formato;
  $('e-error').textContent = '';
  avisar('Código leído');
}

async function escanear() {
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch {
    avisar('No hay acceso a la cámara. Puedes usar una foto o escribir el número.');
    return;
  }
  const video = $('video');
  const sesion = camara = { flujo };
  video.srcObject = flujo;
  $('p-camara').hidden = false;
  try { await video.play(); } catch { /* cerrada antes de empezar */ }

  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  let anterior = ''; // se pide la misma lectura dos veces para no guardar un error
  const mirar = () => {
    if (camara !== sesion) return;
    if (video.videoWidth) {
      const escala = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
      lienzo.width = video.videoWidth * escala;
      lienzo.height = video.videoHeight * escala;
      ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
      const r = leerCodigo(lienzo);
      if (r) {
        const clave = r.formato + ' ' + r.valor;
        if (clave === anterior) { cerrarCamara(); usarLectura(r); return; }
        anterior = clave;
      }
    }
    setTimeout(mirar, 120);
  };
  mirar();
}

function cerrarCamara() {
  if (camara) camara.flujo.getTracks().forEach(p => p.stop());
  camara = null;
  $('video').srcObject = null;
  $('p-camara').hidden = true;
}

async function leerFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const lienzo = document.createElement('canvas');
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    const mayor = Math.max(img.naturalWidth, img.naturalHeight);
    for (const lado of [1200, 2000, 700]) {
      const escala = Math.min(1, lado / mayor);
      const w = Math.round(img.naturalWidth * escala), h = Math.round(img.naturalHeight * escala);
      const margen = 30; // las capturas recortadas al ras no dejan borde blanco
      lienzo.width = w + margen * 2;
      lienzo.height = h + margen * 2;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(img, margen, margen, w, h);
      const r = leerCodigo(lienzo);
      if (r) return usarLectura(r);
    }
    avisar('No encuentro ningún código. Prueba con una foto más cercana y recta.');
  } catch {
    avisar('No se ha podido abrir esa foto.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- Pantalla encendida ---------- */

async function mantenerPantalla() {
  if (!navigator.wakeLock || bloqueo) return;
  try {
    const b = await navigator.wakeLock.request('screen');
    if ($('p-ver').hidden) { b.release(); return; }
    bloqueo = b;
    b.addEventListener('release', () => { if (bloqueo === b) bloqueo = null; });
  } catch { /* no imprescindible */ }
}
function soltarPantalla() {
  if (bloqueo) bloqueo.release();
  bloqueo = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cerrarCamara();
  else if (!$('p-ver').hidden && actual?.tipo === 'codigo') mantenerPantalla();
});

/* ---------- Editar ---------- */

function elegirTipo(tipo) {
  borrador.tipo = tipo;
  $('zona-codigo').hidden = tipo !== 'codigo';
  $('zona-enlace').hidden = tipo !== 'enlace';
  $('t-codigo').setAttribute('aria-pressed', tipo === 'codigo');
  $('t-enlace').setAttribute('aria-pressed', tipo === 'enlace');
  $('e-error').textContent = '';
}

function elegirColor(color) {
  borrador.color = color;
  for (const b of $('colores').children) b.setAttribute('aria-pressed', b.dataset.color === color);
}

function ajustarModo() {
  const atajo = $('e-modo').value === 'atajo';
  $('l-destino').textContent = atajo ? 'Nombre exacto del atajo' : 'Dirección web';
  $('ayuda-atajo').hidden = !atajo;
}

function editar(t) {
  borrador = { id: t?.id ?? null };
  $('e-titulo').textContent = t ? 'Editar tarjeta' : 'Nueva tarjeta';
  $('e-nombre').value = t?.nombre ?? '';
  $('e-nota').value = t?.nota ?? '';
  $('e-valor').value = t?.valor ?? '';
  $('e-formato').value = t?.formato ?? 'QR_CODE';
  $('e-modo').value = t?.modo ?? 'atajo';
  $('e-destino').value = t?.destino ?? '';
  $('zona-existente').hidden = !t;
  ajustarModo();
  elegirTipo(t?.tipo ?? 'codigo');
  elegirColor(t?.color ?? COLORES[tarjetas.length % COLORES.length]);
  mostrar('p-editar');
}

function guardarEdicion() {
  const error = texto => { $('e-error').textContent = texto; };
  const t = {
    id: borrador.id ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    tipo: borrador.tipo, color: borrador.color,
    nombre: $('e-nombre').value.trim(), nota: $('e-nota').value.trim(),
  };
  if (!t.nombre) return error('Ponle un nombre a la tarjeta.');

  if (t.tipo === 'codigo') {
    t.formato = $('e-formato').value;
    t.valor = $('e-valor').value;
    if (/^(EAN|UPC|ITF)/.test(t.formato)) t.valor = t.valor.replace(/\s/g, '');
    if (!t.valor.trim()) return error('Escanea el código o escribe su número.');
    try { dibujar(document.createElement('canvas'), t.formato, t.valor); }
    catch { return error('Ese número no vale para este tipo de código. Revisa las cifras o cambia el tipo.'); }
  } else {
    t.modo = $('e-modo').value;
    t.destino = $('e-destino').value.trim();
    if (!t.destino) return error(t.modo === 'atajo' ? 'Escribe el nombre del atajo.' : 'Escribe la dirección web.');
    if (t.modo === 'web') {
      t.destino = direccionWeb(t.destino);
      if (!t.destino) return error('Esa dirección web no es válida.');
    }
  }

  const nuevas = borrador.id ? tarjetas.map(x => x.id === t.id ? t : x) : [...tarjetas, t];
  if (guardar(nuevas)) pintarLista();
}

/* ---------- Copia de seguridad ---------- */

async function exportar() {
  if (!tarjetas.length) return avisar('No hay tarjetas que guardar.');
  const archivo = new File([JSON.stringify({ app: 'mis-tarjetas', tarjetas }, null, 1)], 'mis-tarjetas-copia.txt', { type: 'text/plain' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo] }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo);
  a.download = archivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function importar(archivo) {
  let nuevas;
  try {
    const datos = JSON.parse(await archivo.text());
    if (datos.app !== 'mis-tarjetas') throw new Error();
    nuevas = datos.tarjetas.filter(esTarjeta);
    if (!nuevas.length) throw new Error();
  } catch { return avisar('Ese archivo no es una copia de Mis tarjetas.'); }
  // Se suman a las que hay; si una ya existe, gana la de la copia
  const porId = new Map(tarjetas.map(t => [t.id, t]));
  for (const t of nuevas) porId.set(t.id, t);
  if (guardar([...porId.values()])) {
    pintarLista();
    avisar(nuevas.length === 1 ? '1 tarjeta recuperada' : nuevas.length + ' tarjetas recuperadas');
  }
}

/* ---------- Arranque ---------- */

for (const [id, [, nombre]] of Object.entries(FORMATOS)) $('e-formato').add(new Option(nombre, id));
COLORES.forEach((c, i) => {
  const b = document.createElement('button');
  b.dataset.color = c;
  b.style.background = c;
  b.setAttribute('aria-label', 'Color ' + (i + 1));
  b.onclick = () => elegirColor(c);
  $('colores').append(b);
});

$('b-nueva').onclick = () => editar(null);
$('b-volver').onclick = pintarLista;
$('b-editar').onclick = () => editar(actual);
$('b-cancelar').onclick = pintarLista;
$('b-guardar').onclick = guardarEdicion;
$('t-codigo').onclick = () => elegirTipo('codigo');
$('t-enlace').onclick = () => elegirTipo('enlace');
$('e-modo').onchange = ajustarModo;
$('b-escanear').onclick = escanear;
$('b-cerrar-camara').onclick = cerrarCamara;
$('b-foto').onclick = () => $('f-foto').click();
$('f-foto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) leerFoto(f); };
$('b-subir').onclick = () => {
  const t = tarjetas.find(x => x.id === borrador.id);
  if (guardar([t, ...tarjetas.filter(x => x !== t)])) pintarLista();
};
$('b-borrar').onclick = () => {
  if (!confirm('¿Borrar esta tarjeta? No se puede deshacer.')) return;
  if (guardar(tarjetas.filter(x => x.id !== borrador.id))) pintarLista();
};
$('b-exportar').onclick = exportar;
$('b-importar').onclick = () => $('f-importar').click();
$('f-importar').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importar(f); };

$('aviso-instalar').hidden = !/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone === true;
cargar();
pintarLista();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
