{
// ===================== Ajustes generales =====================
const S = 12;            // píxeles de alta resolución por cada cuadro de tela (más = más fino, más lento)
const PAG_COLS = 100;    // máximo de columnas por hoja impresa
const PAG_FILAS = 64;    // máximo de filas por hoja impresa
const MARGEN = 3;        // cuadros vacíos alrededor del diseño en el patrón

const $ = id => document.getElementById(id);
const lienzoTrabajo = document.createElement('canvas');
const ctxT = lienzoTrabajo.getContext('2d', { willReadFrequently: true });

let ultimo = null;       // último patrón generado

// Almacén local con respaldo en memoria si el navegador bloquea localStorage
const almacen = {
  leer(clave, porDefecto) {
    try { return JSON.parse(localStorage.getItem(clave)) ?? porDefecto; }
    catch { return this._memoria[clave] ?? porDefecto; }
  },
  escribir(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); return true; }
    catch { this._memoria[clave] = valor; return false; }
  },
  borrar(clave) { try { localStorage.removeItem(clave); } catch {} delete this._memoria[clave]; },
  _memoria: {}
};

// ===================== Adelgazado (Zhang–Suen) =====================
// Reduce los trazos de la letra a una línea de 1 píxel de ancho.
// Así cada trazo se convierte en una fila de puntadas, como un bordado a mano.
function adelgazar(img, w, h) {
  const borrar = [];
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (let paso = 0; paso < 2; paso++) {
      borrar.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!img[i]) continue;
          // Vecinos en el sentido de las agujas del reloj empezando por arriba
          const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1],
                p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          // Número de transiciones 0→1 alrededor del píxel
          const a = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) +
                    (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
          if (a !== 1) continue;
          if (paso === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
          borrar.push(i);
        }
      }
      if (borrar.length) { cambio = true; for (const i of borrar) img[i] = 0; }
    }
  }
  return img;
}

// ===================== Texto → cuadrícula =====================
// Dibuja una línea de texto en un lienzo grande y la reduce a cuadros de tela.
function lineaACuadricula(texto, fuente, tam, trazo) {
  const px = tam * S;
  ctxT.font = `${px}px "${fuente}"`;
  const m = ctxT.measureText(texto);
  const w = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 4 * S;
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 4 * S;
  if (!texto.trim() || w <= 4 * S) return null;
  lienzoTrabajo.width = w; lienzoTrabajo.height = h;
  ctxT.font = `${px}px "${fuente}"`;               // al cambiar el tamaño del lienzo se reinicia el contexto
  ctxT.fillStyle = '#000';
  ctxT.fillText(texto, 2 * S + m.actualBoundingBoxLeft, 2 * S + m.actualBoundingBoxAscent);
  const datos = ctxT.getImageData(0, 0, w, h).data;
  let bin = new Uint8Array(w * h);
  for (let i = 0; i < bin.length; i++) bin[i] = datos[i * 4 + 3] > 127 ? 1 : 0;

  const fino = trazo === 'fino';
  if (fino) bin = adelgazar(bin, w, h);

  // Contamos cuántos píxeles caen en cada cuadro
  const cw = Math.floor(w / S), ch = Math.floor(h / S);
  const celdas = new Uint8Array(cw * ch);
  const umbral = fino ? Math.max(2, Math.floor(S / 4)) : S * S * 0.35;
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let n = 0;
    for (let y = cy * S; y < (cy + 1) * S; y++) for (let x = cx * S; x < (cx + 1) * S; x++) n += bin[y * w + x];
    celdas[cy * cw + cx] = n >= umbral ? 1 : 0;
  }
  return recortar(celdas, cw, ch);
}

// Quita los bordes vacíos
function recortar(c, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const nw = x1 - x0 + 1, nh = y1 - y0 + 1, r = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) r[y * nw + x] = c[(y + y0) * w + x + x0];
  return { w: nw, h: nh, c: r };
}

// ===================== Reparto en líneas =====================
// Busca la forma de cortar las palabras en N líneas con el ancho más equilibrado.
function repartir(texto, n, fuente) {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (n <= 1 || palabras.length <= 1) return [palabras.join(' ')];
  n = Math.min(n, palabras.length);
  ctxT.font = `100px "${fuente}"`;
  const ancho = s => ctxT.measureText(s).width;
  let mejor = null, mejorMax = Infinity;
  // Prueba todos los cortes posibles (pocas palabras → es instantáneo)
  (function probar(inicio, restantes, acum) {
    if (restantes === 1) {
      const lineas = [...acum, palabras.slice(inicio).join(' ')];
      const max = Math.max(...lineas.map(ancho));
      if (max < mejorMax) { mejorMax = max; mejor = lineas; }
      return;
    }
    for (let fin = inicio + 1; fin <= palabras.length - restantes + 1; fin++) {
      probar(fin, restantes - 1, [...acum, palabras.slice(inicio, fin).join(' ')]);
    }
  })(0, n, []);
  return mejor;
}

// ===================== Composición del diseño =====================
function componer(lineas, fuente, tam, trazo, alin) {
  const grids = lineas.map(l => lineaACuadricula(l, fuente, tam, trazo)).filter(Boolean);
  if (!grids.length) return null;
  const hueco = Math.max(3, Math.round(tam * 0.2));   // separación entre líneas
  const W = Math.max(...grids.map(g => g.w)) + 2 * MARGEN;
  const H = grids.reduce((s, g) => s + g.h, 0) + hueco * (grids.length - 1) + 2 * MARGEN;
  const c = new Uint8Array(W * H);
  let y = MARGEN;
  for (const g of grids) {
    const libre = W - 2 * MARGEN - g.w;
    const x = MARGEN + (alin === 'izq' ? 0 : alin === 'der' ? libre : Math.floor(libre / 2));
    for (let gy = 0; gy < g.h; gy++) for (let gx = 0; gx < g.w; gx++)
      if (g.c[gy * g.w + gx]) c[(y + gy) * W + x + gx] = 1;
    y += g.h + hueco;
  }
  return { w: W, h: H, c };
}

// ===================== Colores =====================
function mezclar(hex, conHex, t) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(conHex.slice(1), 16);
  const ch = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// ===================== Vista previa (bordado simulado) =====================
function dibujarPreview(d, color) {
  const cv = $('preview');
  const t = Math.max(6, Math.min(14, Math.floor(1400 / d.w)));   // tamaño de cuadro en pantalla
  cv.width = d.w * t; cv.height = d.h * t;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#efeae0'; ctx.fillRect(0, 0, cv.width, cv.height);
  // Agujeros de la tela aida
  ctx.fillStyle = '#d9d1c2';
  for (let y = 0; y <= d.h; y++) for (let x = 0; x <= d.w; x++) ctx.fillRect(x * t - 1, y * t - 1, 2, 2);
  // Cada puntada: dos diagonales, la de encima un poco más clara
  const oscuro = mezclar(color, '#000000', 0.35), claro = mezclar(color, '#ffffff', 0.18);
  ctx.lineCap = 'round';
  const p = t * 0.14;
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    if (!d.c[y * d.w + x]) continue;
    const X = x * t, Y = y * t;
    ctx.strokeStyle = oscuro; ctx.lineWidth = t * 0.42;
    ctx.beginPath(); ctx.moveTo(X + p, Y + t - p); ctx.lineTo(X + t - p, Y + p);
    ctx.moveTo(X + p, Y + p); ctx.lineTo(X + t - p, Y + t - p); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = t * 0.3;
    ctx.beginPath(); ctx.moveTo(X + p, Y + t - p); ctx.lineTo(X + t - p, Y + p); ctx.stroke();
    ctx.strokeStyle = claro; ctx.lineWidth = t * 0.3;
    ctx.beginPath(); ctx.moveTo(X + p, Y + p); ctx.lineTo(X + t - p, Y + t - p); ctx.stroke();
  }
}

// ===================== Patrón (cuadrícula numerada) =====================
// Dibuja el trozo [c0,c1) × [f0,f1) del diseño. La numeración y el centro son globales,
// así las hojas impresas encajan entre sí.
function dibujarHoja(d, color, c0, c1, f0, f1, t = 16) {
  const cols = c1 - c0, filas = f1 - f0;
  const mI = 38, mS = 34, mD = 10, mInf = 10;          // márgenes para la numeración
  const cv = document.createElement('canvas');
  cv.width = mI + cols * t + mD; cv.height = mS + filas * t + mInf;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const ox = mI, oy = mS;

  // Cuadros con puntada
  for (let y = f0; y < f1; y++) for (let x = c0; x < c1; x++) {
    if (!d.c[y * d.w + x]) continue;
    const X = ox + (x - c0) * t, Y = oy + (y - f0) * t;
    ctx.fillStyle = color; ctx.fillRect(X, Y, t, t);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, t * 0.09);
    const p = t * 0.27;
    ctx.beginPath(); ctx.moveTo(X + p, Y + p); ctx.lineTo(X + t - p, Y + t - p);
    ctx.moveTo(X + t - p, Y + p); ctx.lineTo(X + p, Y + t - p); ctx.stroke();
  }
  // Rejilla: fina cada cuadro, gruesa cada 10
  for (let x = c0; x <= c1; x++) {
    const g = x % 10 === 0;
    ctx.strokeStyle = g ? '#000' : '#a9a9a9'; ctx.lineWidth = g ? 1.6 : 0.6;
    const X = ox + (x - c0) * t + 0.5;
    ctx.beginPath(); ctx.moveTo(X, oy); ctx.lineTo(X, oy + filas * t); ctx.stroke();
  }
  for (let y = f0; y <= f1; y++) {
    const g = y % 10 === 0;
    ctx.strokeStyle = g ? '#000' : '#a9a9a9'; ctx.lineWidth = g ? 1.6 : 0.6;
    const Y = oy + (y - f0) * t + 0.5;
    ctx.beginPath(); ctx.moveTo(ox, Y); ctx.lineTo(ox + cols * t, Y); ctx.stroke();
  }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, cols * t, filas * t);

  // Numeración
  ctx.fillStyle = '#000'; ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for (let x = c0; x <= c1; x++) if (x % 10 === 0 && x > 0) ctx.fillText(x, ox + (x - c0) * t, oy - 4);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let y = f0; y <= f1; y++) if (y % 10 === 0 && y > 0) ctx.fillText(y, ox - 6, oy + (y - f0) * t);

  // Centro del diseño completo
  const cx = Math.floor(d.w / 2), cy = Math.floor(d.h / 2);
  ctx.strokeStyle = 'rgba(220,40,40,.85)'; ctx.lineWidth = 1.5; ctx.fillStyle = '#000';
  if (cx >= c0 && cx <= c1) {
    const X = ox + (cx - c0) * t;
    ctx.beginPath(); ctx.moveTo(X, oy); ctx.lineTo(X, oy + filas * t); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X, oy - 1); ctx.lineTo(X - 6, oy - 14); ctx.lineTo(X + 6, oy - 14); ctx.fill();
  }
  if (cy >= f0 && cy <= f1) {
    const Y = oy + (cy - f0) * t;
    ctx.beginPath(); ctx.moveTo(ox, Y); ctx.lineTo(ox + cols * t, Y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox - 1, Y); ctx.lineTo(ox - 14, Y - 6); ctx.lineTo(ox - 14, Y + 6); ctx.fill();
  }
  return cv;
}

function dibujarPaginas(d, color) {
  const cont = $('paginas');
  cont.innerHTML = '';
  // Repartimos columnas y filas en hojas de tamaño parecido (cortes en múltiplos de 10
  // para que coincidan con las líneas gruesas y no queden hojas con una tira suelta)
  const nCols = Math.ceil(d.w / PAG_COLS), nFilas = Math.ceil(d.h / PAG_FILAS);
  const paso = (total, n) => n === 1 ? total : Math.ceil(total / n / 10) * 10;
  const pc = paso(d.w, nCols), pf = paso(d.h, nFilas);
  const total = Math.ceil(d.w / pc) * Math.ceil(d.h / pf);
  let n = 0;
  for (let fy = 0; fy < nFilas; fy++) for (let fx = 0; fx < nCols; fx++) {
    if (fx * pc >= d.w || fy * pf >= d.h) continue;
    n++;
    const c0 = fx * pc, c1 = Math.min(d.w, c0 + pc);
    const f0 = fy * pf, f1 = Math.min(d.h, f0 + pf);
    const div = document.createElement('div');
    div.className = 'pagina';
    const h3 = document.createElement('h3');
    h3.textContent = total > 1
      ? `Hoja ${n} de ${total} · columnas ${c0 + 1}–${c1}, filas ${f0 + 1}–${f1}`
      : `Patrón completo · ${d.w} × ${d.h} puntadas`;
    const cv = dibujarHoja(d, color, c0, c1, f0, f1);
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', h3.textContent);
    const marco = document.createElement('div');
    marco.className = 'lienzo';
    marco.appendChild(cv);
    div.append(h3, marco);
    cont.appendChild(div);
  }
}


// ===================== Foto =====================
// Se reduce a 1600 px como máximo y se convierte a JPEG. Solo se guarda en
// localStorage si la usuaria marca "Recordar la foto" (cabe en el límite de unos 5 MB).
const foto = { img: null, gris: null, ratio: 4 / 3, url: null };

function prepararFoto(src) {
  return new Promise((ok, mal) => {
    const im = new Image();
    im.onload = () => {
      foto.img = im;
      foto.url = src;
      foto.ratio = im.naturalWidth / im.naturalHeight;
      // Versión en blanco y negro calculada una sola vez (ctx.filter no funciona en todos los Safari)
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        p[i] = p[i + 1] = p[i + 2] = g;
      }
      x.putImageData(d, 0, 0);
      foto.gris = c;
      $('btn-quitar-foto').hidden = false;
      ok();
    };
    im.onerror = mal;
    im.src = src;
  });
}

$('foto').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  const lector = new FileReader();
  lector.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.85);
      prepararFoto(url).then(() => { guardarFotoSiProcede(); dibujarComposicion(); });
    };
    im.src = lector.result;
  };
  lector.readAsDataURL(f);
});

// Guarda la foto actual solo si la casilla está marcada
function guardarFotoSiProcede() {
  if (!$('recordar-foto').checked || !foto.url) return;
  if (!almacen.escribir('pc-foto', foto.url))
    avisar('Este navegador no permite guardar la foto para la próxima vez; se usará solo ahora.');
}

$('recordar-foto').addEventListener('change', e => {
  almacen.escribir('pc-recordar-foto', e.target.checked);
  if (e.target.checked) guardarFotoSiProcede();
  else almacen.borrar('pc-foto');            // la foto sigue visible en esta sesión
});

$('btn-quitar-foto').addEventListener('click', () => {
  almacen.borrar('pc-foto');
  foto.img = foto.gris = foto.url = null; foto.ratio = 4 / 3;
  $('foto').value = '';
  $('btn-quitar-foto').hidden = true;
  dibujarComposicion();
});

// ===================== Escena (todo en centímetros) =====================
// El texto tiene un tamaño fijo en cm (puntadas ÷ puntadas por cm de la tela).
// La foto se dimensiona en cm, y de ahí sale el tamaño al que hay que imprimirla.
let libre = almacen.leer('pc-libre', { foto: { x: 0, y: 0 }, texto: { x: 17, y: 3 } });
let seleccion = 'texto';

function opcionesComp() {
  return {
    tela: +$('tela').value,
    bn: $('bn').checked,
    disp: $('disposicion').value,
    ajuste: $('ajuste').value,
    fotoAncho: +$('foto-ancho').value,
    fotoAlto: +$('foto-alto').value,
    hueco: +$('hueco').value,
    margen: +$('margen').value,
    borde: +$('borde').value
  };
}

function calcularEscena(d, o) {
  const cmPunto = 2.54 / o.tela;
  // Medida del texto sin los cuadros de margen del patrón
  const tw = d ? (d.w - 2 * MARGEN) * cmPunto : 0;
  const th = d ? (d.h - 2 * MARGEN) * cmPunto : 0;
  // Con foto, el alto sale de su proporción; sin foto, se usa el alto elegido
  const fw = o.fotoAncho, fh = foto.img ? o.fotoAncho / foto.ratio : o.fotoAlto;
  const pw = fw + 2 * o.borde, ph = fh + 2 * o.borde;        // foto con su borde blanco
  const k = { inicio: 0, centro: 0.5, final: 1 }[o.ajuste];
  let F, T;                                                  // esquinas superiores izquierdas
  switch (o.disp) {
    case 'derecha':   F = { x: 0, y: 0 }; T = { x: pw + o.hueco, y: (ph - th) * k }; break;
    case 'izquierda': T = { x: 0, y: (ph - th) * k }; F = { x: tw + o.hueco, y: 0 }; break;
    case 'debajo':    F = { x: 0, y: 0 }; T = { x: (pw - tw) * k, y: ph + o.hueco }; break;
    case 'encima':    T = { x: (pw - tw) * k, y: 0 }; F = { x: 0, y: th + o.hueco }; break;
    default:          F = { ...libre.foto }; T = { ...libre.texto };
  }
  // Normalizamos para que lo más a la izquierda/arriba empiece en el margen
  const minX = Math.min(F.x, T.x), minY = Math.min(F.y, T.y);
  F.x += o.margen - minX; F.y += o.margen - minY;
  T.x += o.margen - minX; T.y += o.margen - minY;
  const W = Math.max(F.x + pw, T.x + tw) + o.margen;
  const H = Math.max(F.y + ph, T.y + th) + o.margen;
  return { cmPunto, tw, th, fw, fh, pw, ph, F, T, W, H};
}

// ===================== Dibujo de la composición =====================
function pintarEscena(ctx, e, d, o, ppcm, conGuias) {
  const color = $('color').value;
  // Tela de lino
  ctx.fillStyle = '#ede6d8'; ctx.fillRect(0, 0, e.W * ppcm, e.H * ppcm);
  const tp = e.cmPunto * ppcm;                     // tamaño de una puntada en píxeles
  if (tp >= 3) {
    ctx.strokeStyle = 'rgba(120,100,70,.10)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < e.W * ppcm; x += tp) { ctx.moveTo(x, 0); ctx.lineTo(x, e.H * ppcm); }
    for (let y = 0; y < e.H * ppcm; y += tp) { ctx.moveTo(0, y); ctx.lineTo(e.W * ppcm, y); }
    ctx.stroke();
  }
  // Foto con su borde blanco
  const px = e.F.x * ppcm, py = e.F.y * ppcm;
  if (o.borde > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(px, py, e.pw * ppcm, e.ph * ppcm); }
  const ix = px + o.borde * ppcm, iy = py + o.borde * ppcm, iw = e.fw * ppcm, ih = e.fh * ppcm;
  if (foto.img) {
    ctx.drawImage(o.bn ? foto.gris : foto.img, ix, iy, iw, ih);
  } else {
    ctx.fillStyle = '#cdc3b1'; ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = '#6b5f57'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(12, Math.min(28, iw / 12))}px system-ui, sans-serif`;
    ctx.fillText('Sube una foto', ix + iw / 2, iy + ih / 2);
  }
  // Texto bordado
  if (d) {
    const oscuro = mezclar(color, '#000000', 0.3);
    const p = tp * 0.14;
    ctx.lineCap = 'round';
    for (let y = MARGEN; y < d.h - MARGEN; y++) for (let x = MARGEN; x < d.w - MARGEN; x++) {
      if (!d.c[y * d.w + x]) continue;
      const X = (e.T.x + (x - MARGEN) * e.cmPunto) * ppcm, Y = (e.T.y + (y - MARGEN) * e.cmPunto) * ppcm;
      ctx.strokeStyle = tp > 5 ? oscuro : color; ctx.lineWidth = Math.max(1, tp * 0.36);
      ctx.beginPath(); ctx.moveTo(X + p, Y + tp - p); ctx.lineTo(X + tp - p, Y + p);
      ctx.moveTo(X + p, Y + p); ctx.lineTo(X + tp - p, Y + tp - p); ctx.stroke();
    }
  }
  // Guía de selección (solo en pantalla)
  if (conGuias && seleccion) {
    ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#e7a33e';
    const r = seleccion === 'foto'
      ? [px, py, e.pw * ppcm, e.ph * ppcm]
      : [e.T.x * ppcm, e.T.y * ppcm, e.tw * ppcm, e.th * ppcm];
    ctx.strokeRect(r[0] - 3, r[1] - 3, r[2] + 6, r[3] + 6);
    ctx.setLineDash([]);
  }
}

let escena = null, escalaPantalla = 1, tocado = false;
function dibujarComposicion() {
  const o = opcionesComp();
  $('caja-foto-alto').hidden = !!foto.img;
  for (const id of ['foto-ancho', 'foto-alto', 'hueco', 'margen', 'borde'])
    $(id + '-out').textContent = String(+$(id).value).replace('.', ',');
  $('ajuste').disabled = o.disp === 'libre';
  const d = ultimo?.d || null;
  const e = calcularEscena(d, o);
  escena = e;
  const cv = $('comp');
  const anchoCss = cv.parentElement.clientWidth || 800;
  const ppcm = Math.min(anchoCss / e.W, 560 / e.H);          // píxeles de pantalla por cm
  escalaPantalla = ppcm;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(e.W * ppcm * dpr); cv.height = Math.round(e.H * ppcm * dpr);
  cv.style.width = `${e.W * ppcm}px`;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pintarEscena(ctx, e, d, o, ppcm, document.activeElement === cv || arrastre);
  pintarMedidas(e, o, d);
  if (tocado) guardarAjustes();   // solo se guarda cuando la usuaria cambia algo
}

const fmt = n => n.toFixed(1).replace('.', ',');
function pintarMedidas(e, o, d) {
  const items = [];
  if (d) items.push(['Texto bordado', `${fmt(e.tw)} × ${fmt(e.th)} cm`,
    `${d.w - 2 * MARGEN} × ${d.h - 2 * MARGEN} puntadas en aida ${o.tela}`]);
  items.push(['Imprime la foto a', `${fmt(e.fw)} × ${fmt(e.fh)} cm`,
    o.borde > 0 ? `con borde blanco: papel de ${fmt(e.pw)} × ${fmt(e.ph)} cm` :
    (foto.img ? 'sin borde, recortada al ras' : 'medida libre: al subir la foto se ajusta a su proporción')]);
  items.push(['Tela visible (marco)', `${fmt(e.W)} × ${fmt(e.H)} cm`,
    'deja unos 5 cm más por cada lado para el bastidor']);
  items.push(['Dónde va la foto', `${fmt(e.F.x)} cm · ${fmt(e.F.y)} cm`, 'desde el borde izquierdo y el superior de la tela visible']);
  if (d) items.push(['Dónde empieza el texto', `${fmt(e.T.x)} cm · ${fmt(e.T.y)} cm`, 'desde el borde izquierdo y el superior de la tela visible']);
  if (d) items.push(['Peso del texto', `${Math.round(e.tw / e.pw * 100)} %`, 'del ancho de la foto (agranda la foto para que ocupe menos)']);
  const ul = $('medidas');
  ul.innerHTML = '';
  for (const [t, v, n] of items) {
    const li = document.createElement('li');
    li.append(t);
    const s = document.createElement('strong'); s.textContent = v;
    const sm = document.createElement('span'); sm.className = 'ayuda'; sm.style.display = 'block'; sm.textContent = n;
    li.append(s, sm);
    ul.appendChild(li);
  }
}

// ===================== Mover con ratón, dedo o teclado =====================
let arrastre = null;
function pasarALibre() {
  if ($('disposicion').value === 'libre') return;
  // Partimos de la posición actual para que nada "salte"
  libre = { foto: { ...escena.F }, texto: { ...escena.T } };
  $('disposicion').value = 'libre';
}
function queHay(cx, cy) {
  const e = escena, x = cx / escalaPantalla, y = cy / escalaPantalla;
  if (ultimo && x >= e.T.x && x <= e.T.x + e.tw && y >= e.T.y && y <= e.T.y + e.th) return 'texto';
  if (x >= e.F.x && x <= e.F.x + e.pw && y >= e.F.y && y <= e.F.y + e.ph) return 'foto';
  return null;
}
const cvComp = $('comp');
cvComp.addEventListener('pointerdown', ev => {
  const r = cvComp.getBoundingClientRect();
  const q = queHay(ev.clientX - r.left, ev.clientY - r.top);
  if (!q) return;
  tocado = true;
  pasarALibre();
  seleccion = q;
  arrastre = { q, x0: ev.clientX, y0: ev.clientY, ppcm: escalaPantalla, ini: { ...libre[q] } };
  cvComp.setPointerCapture(ev.pointerId);
  cvComp.classList.add('arrastrando');
  dibujarComposicion();
});
cvComp.addEventListener('pointermove', ev => {
  if (!arrastre) return;
  // Usamos la escala del inicio del arrastre: aunque la tela crezca, el gesto es estable
  libre[arrastre.q] = {
    x: arrastre.ini.x + (ev.clientX - arrastre.x0) / arrastre.ppcm,
    y: arrastre.ini.y + (ev.clientY - arrastre.y0) / arrastre.ppcm
  };
  dibujarComposicion();
});
const soltar = () => { if (!arrastre) return; arrastre = null; cvComp.classList.remove('arrastrando'); dibujarComposicion(); };
cvComp.addEventListener('pointerup', soltar);
cvComp.addEventListener('pointercancel', soltar);
cvComp.addEventListener('focus', dibujarComposicion);
cvComp.addEventListener('blur', dibujarComposicion);
cvComp.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'f' || k === 't') { seleccion = k === 'f' ? 'foto' : 'texto'; dibujarComposicion(); return; }
  const mov = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (!mov) return;
  ev.preventDefault();
  tocado = true;
  pasarALibre();
  const paso = ev.shiftKey ? 2 : 0.5;          // cm por pulsación
  libre[seleccion] = { x: libre[seleccion].x + mov[0] * paso, y: libre[seleccion].y + mov[1] * paso };
  dibujarComposicion();
});

// ===================== Guardar y recuperar ajustes =====================
const CAMPOS = ['frase', 'fuente', 'lineas', 'tela', 'tamano', 'color', 'bn', 'disposicion', 'ajuste', 'foto-ancho', 'foto-alto', 'hueco', 'margen', 'borde'];
function guardarAjustes() {
  const a = {};
  for (const id of CAMPOS) a[id] = $(id).type === 'checkbox' ? $(id).checked : $(id).value;
  a.trazo = document.querySelector('input[name=trazo]:checked').value;
  a.alin = document.querySelector('input[name=alin]:checked').value;
  almacen.escribir('pc-ajustes', a);
  almacen.escribir('pc-libre', libre);
}
function cargarAjustes() {
  const a = almacen.leer('pc-ajustes', null);
  if (!a) return;
  for (const id of CAMPOS) if (id in a) { if ($(id).type === 'checkbox') $(id).checked = a[id]; else $(id).value = a[id]; }
  for (const n of ['trazo', 'alin']) {
    const r = document.querySelector(`input[name=${n}][value="${a[n]}"]`);
    if (r) r.checked = true;
  }
}

// ===================== Flujo principal =====================
function avisar(t) {
  const s = document.createElement('span'); s.id = 'aviso'; s.textContent = ' ' + t;
  $('info').appendChild(s);
}

function leerOpciones() {
  return {
    texto: $('frase').value,
    fuente: $('fuente').value,
    lineas: +$('lineas').value,
    tam: +$('tamano').value,
    trazo: document.querySelector('input[name=trazo]:checked').value,
    alin: document.querySelector('input[name=alin]:checked').value,
    color: $('color').value,
    tela: +$('tela').value
  };
}

async function generar() {
  const o = leerOpciones();
  $('tamano-out').textContent = o.tam;
  // Los saltos de línea escritos a mano mandan; si no hay, reparto automático
  const manual = o.texto.includes('\n');
  $('lineas').disabled = manual;
  let letraOk = true;
  try { await document.fonts.load(`40px "${o.fuente}"`, o.texto || 'a'); } catch (e) {}
  if (!document.fonts.check(`40px "${o.fuente}"`, o.texto || 'a')) letraOk = false;
  const lineas = manual
    ? o.texto.split('\n').map(s => s.trim()).filter(Boolean)
    : repartir(o.texto, o.lineas, o.fuente);
  const d = componer(lineas, o.fuente, o.tam, o.trazo, o.alin);
  if (!d) {
    $('info').textContent = 'Escribe una frase para generar el patrón.';
    $('preview').width = 0; $('paginas').innerHTML = '';
    ultimo = null; dibujarComposicion(); return;
  }
  ultimo = { d, o };
  let puntadas = 0; for (const v of d.c) puntadas += v;
  $('info').textContent =
    `${d.w - 2 * MARGEN} × ${d.h - 2 * MARGEN} puntadas · ${puntadas} puntadas en total` +
    (lineas.length > 1 ? ` · ${lineas.length} líneas` : '');
  if (!letraOk) avisar('No se ha podido cargar la letra (¿sin conexión?). Se usa una letra del sistema.');
  dibujarComposicion();
  dibujarPreview(d, o.color);
  dibujarPaginas(d, o.color);
}

// Los controles de composición solo redibujan el cuadro (rápido);
// los de texto recalculan el patrón (más lento), con un pequeño retraso mientras se escribe.
let espera;
function alCambiar(ev) {
  tocado = true;
  if (ev.target.id === 'foto' || ev.target.id === 'recordar-foto') return;
  if (ev.target.id === 'disposicion' && ev.target.value === 'libre' && escena) {
    libre = { foto: { ...escena.F }, texto: { ...escena.T } };
  }
  if (ev.target.hasAttribute('data-comp')) { dibujarComposicion(); return; }
  clearTimeout(espera); espera = setTimeout(generar, 250);
}
$('form').addEventListener('submit', e => e.preventDefault());
$('form').addEventListener('input', alCambiar);
$('form').addEventListener('change', alCambiar);
window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(dibujarComposicion, 150); });

// ===================== Descargas e impresión =====================
function descargar(canvas, nombre) {
  canvas.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, 'image/png');
}
function nombreBase() {
  const t = (ultimo?.o.texto || 'patron').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return t || 'patron';
}
$('btn-png-comp').addEventListener('click', () => {
  // Composición a 40 píxeles por cm, sin guías de selección
  const o = opcionesComp(), e = calcularEscena(ultimo?.d || null, o), ppcm = 40;
  const c = document.createElement('canvas');
  c.width = Math.round(e.W * ppcm); c.height = Math.round(e.H * ppcm);
  pintarEscena(c.getContext('2d'), e, ultimo?.d || null, o, ppcm, false);
  descargar(c, `${nombreBase()}-composicion.png`);
});
$('btn-png-patron').addEventListener('click', () => {
  if (!ultimo) return;
  const { d } = ultimo;
  descargar(dibujarHoja(d, $('color').value, 0, d.w, 0, d.h, 14), `${nombreBase()}-patron.png`);
});
// ===================== Impresión en A4 =====================
// Antes de imprimir se construye #impresion con páginas de tamaño A4 exacto
// y se fija la orientación con una regla @page. Al terminar se vacía.
const A4 = { apaisada: { w: 277, h: 189 }, vertical: { w: 190, h: 276 } };   // mm útiles (márgenes de 10 mm)
const CAB = 16;                                                                // mm de cabecera en cada hoja
const n1 = v => (Math.round(v * 100) / 100).toString();                        // número corto para SVG

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}
function fijarPagina(orient) {
  let st = $('estilo-pagina');
  if (!st) { st = document.createElement('style'); st.id = 'estilo-pagina'; document.head.appendChild(st); }
  st.textContent = `@page { size: A4 ${orient === 'vertical' ? 'portrait' : 'landscape'}; margin: 10mm; }`;
}
function nuevaHoja(orient, titulo, detalle) {
  const h = el('section', `hoja ${orient}`);
  const cab = el('div', 'hoja-cab');
  cab.append(el('h1', null, titulo), el('p', null, detalle));
  h.appendChild(cab);
  $('impresion').appendChild(h);
  return h;
}
function lanzarImpresion() {
  // Pequeña espera para que el navegador decodifique las imágenes antes del diálogo
  setTimeout(() => { try { window.print(); } catch (e) {} }, 150);
}
window.addEventListener('afterprint', () => { $('impresion').innerHTML = ''; });
function fraseCorta() {
  const t = (ultimo?.o.texto || '').replace(/\s+/g, ' ').trim();
  return t.length > 60 ? t.slice(0, 57) + '…' : t;
}

// ---------- Patrón completo: resumen + vista previa + hojas de cuadrícula ----------
function imprimirPatron() {
  if (!ultimo) return;
  const { d } = ultimo, o = opcionesComp(), color = $('color').value;
  const e = calcularEscena(d, o);
  const imp = $('impresion');
  imp.innerHTML = '';
  fijarPagina('apaisada');

  // Troceado del patrón en hojas que quepan en A4 apaisado con cuadros de ~2,7 mm como mínimo
  const celda = 2.7;
  const maxC = Math.floor(A4.apaisada.w / celda / 10) * 10 - 2;          // deja sitio a la numeración
  const maxF = Math.floor((A4.apaisada.h - CAB) / celda / 10) * 10 - 2;
  const nC = Math.ceil(d.w / maxC), nF = Math.ceil(d.h / maxF);
  const pc = nC === 1 ? d.w : Math.ceil(d.w / nC / 10) * 10;
  const pf = nF === 1 ? d.h : Math.ceil(d.h / nF / 10) * 10;
  const hojasPatron = Math.ceil(d.w / pc) * Math.ceil(d.h / pf);
  const total = 2 + hojasPatron;
  let pag = 0;
  const det = () => `${fraseCorta()} · página ${++pag} de ${total}`;

  // 1. Resumen
  const h1 = nuevaHoja('apaisada', 'Patrón de punto de cruz', det());
  const res = el('div', 'resumen');
  const caja = el('div', 'img');
  const cv = document.createElement('canvas'), ppcm = Math.min(40, 2400 / e.W);
  cv.width = Math.round(e.W * ppcm); cv.height = Math.round(e.H * ppcm);
  pintarEscena(cv.getContext('2d'), e, d, o, ppcm, false);
  const im = new Image(); im.alt = 'Composición'; im.src = cv.toDataURL('image/jpeg', 0.9);
  caja.appendChild(im);
  const dl = el('dl');
  const fila = (t, v, conColor) => {
    const dd = el('dd', null, v);
    if (conColor) { const m = el('span', 'muestra'); m.style.background = color; dd.prepend(m); }
    dl.append(el('dt', null, t), dd);
  };
  fila('Frase', (ultimo.o.texto || '').replace(/\s*\n\s*/g, ' / '));
  fila('Letra', `${ultimo.o.fuente} · tamaño ${ultimo.o.tam} · trazo ${ultimo.o.trazo}`);
  fila('Tela', `Aida ${o.tela} (${(o.tela / 2.54).toFixed(1).replace('.', ',')} puntadas por cm)`);
  fila('Hilo', color.toUpperCase(), true);
  fila('Texto bordado', `${d.w - 2 * MARGEN} × ${d.h - 2 * MARGEN} puntadas · ${fmt(e.tw)} × ${fmt(e.th)} cm`);
  fila('Foto impresa', `${fmt(e.fw)} × ${fmt(e.fh)} cm` + (o.borde > 0 ? ` (papel ${fmt(e.pw)} × ${fmt(e.ph)} cm)` : ''));
  fila('Tela visible', `${fmt(e.W)} × ${fmt(e.H)} cm (+5 cm por lado para el bastidor)`);
  fila('Foto', `a ${fmt(e.F.x)} cm del borde izquierdo y ${fmt(e.F.y)} cm del superior`);
  fila('Texto', `a ${fmt(e.T.x)} cm del borde izquierdo y ${fmt(e.T.y)} cm del superior`);
  dl.appendChild(el('h2', null, 'Cómo usarlo'));
  const ol = el('ol');
  for (const t of [
    'Marca el centro de la zona del texto en la tela (las flechas del patrón señalan ese centro).',
    'Borda desde el centro hacia fuera; cada cuadro coloreado es una puntada.',
    'Las líneas gruesas van cada 10 puntadas y la numeración continúa entre hojas.'
  ]) ol.appendChild(el('li', null, t));
  dl.appendChild(ol);
  res.append(caja, dl);
  h1.appendChild(res);

  // 2. Vista previa del bordado
  const h2 = nuevaHoja('apaisada', 'Vista previa del bordado', det());
  const c2 = el('div', 'hoja-cuerpo');
  const im2 = new Image(); im2.alt = 'Vista previa'; im2.src = $('preview').toDataURL('image/png');
  c2.appendChild(im2); h2.appendChild(c2);

  // 3. Hojas de la cuadrícula
  let n = 0;
  for (let f0 = 0; f0 < d.h; f0 += pf) for (let c0 = 0; c0 < d.w; c0 += pc) {
    n++;
    const c1 = Math.min(d.w, c0 + pc), f1 = Math.min(d.h, f0 + pf);
    const h = nuevaHoja('apaisada',
      hojasPatron > 1 ? `Patrón · hoja ${n} de ${hojasPatron}` : 'Patrón',
      `columnas ${c0 + 1}–${c1} · filas ${f0 + 1}–${f1} · ${det()}`);
    const cuerpo = el('div', 'hoja-cuerpo');
    const img = new Image(); img.alt = `Hoja ${n}`;
    img.src = dibujarHoja(d, color, c0, c1, f0, f1, 24).toDataURL('image/png');
    cuerpo.appendChild(img); h.appendChild(cuerpo);
  }
  lanzarImpresion();
}

// ---------- Plantilla para perforar a tamaño real ----------
// Dibuja en SVG (medidas en mm) un punto en cada agujero de la tela/papel.
// Si no cabe en un A4, se divide en hojas que se recortan por la línea y se unen.
function imprimirPlantilla() {
  if (!ultimo) return;
  const { d } = ultimo, o = opcionesComp();
  const e = calcularEscena(d, o);
  const soloTexto = $('plantilla-solo-texto').checked;
  const mmP = e.cmPunto * 10;                                  // mm por puntada

  // Zona a imprimir (mm), con origen en la esquina superior izquierda de la tela visible
  const Z = soloTexto
    ? { x: e.T.x * 10 - 10, y: e.T.y * 10 - 10, w: e.tw * 10 + 20, h: e.th * 10 + 20 }
    : { x: 0, y: 0, w: e.W * 10, h: e.H * 10 };

  // Orientación con menos hojas (en empate, vertical)
  const hojas = or => Math.ceil(Z.w / A4[or].w) * Math.ceil(Z.h / (A4[or].h - CAB));
  const orient = hojas('vertical') <= hojas('apaisada') ? 'vertical' : 'apaisada';
  const aw = A4[orient].w, ah = A4[orient].h - CAB;
  const nC = Math.ceil(Z.w / aw), nF = Math.ceil(Z.h / ah), total = nC * nF;

  // Agujeros: las 4 esquinas de cada puntada (sin repetir) y las diagonales en gris
  const agujeros = new Set();
  let lineas = '';
  for (let y = MARGEN; y < d.h - MARGEN; y++) for (let x = MARGEN; x < d.w - MARGEN; x++) {
    if (!d.c[y * d.w + x]) continue;
    const cx = x - MARGEN, cy = y - MARGEN;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) agujeros.add(`${cx + a},${cy + b}`);
    const X0 = n1(e.T.x * 10 + cx * mmP), Y0 = n1(e.T.y * 10 + cy * mmP);
    const X1 = n1(e.T.x * 10 + (cx + 1) * mmP), Y1 = n1(e.T.y * 10 + (cy + 1) * mmP);
    lineas += `M${X0} ${Y0}L${X1} ${Y1}M${X1} ${Y0}L${X0} ${Y1}`;
  }
  let puntos = '';
  const r = Math.min(0.45, mmP * 0.2);
  for (const k of agujeros) {
    const [a, b] = k.split(',').map(Number);
    puntos += `<circle cx="${n1(e.T.x * 10 + a * mmP)}" cy="${n1(e.T.y * 10 + b * mmP)}" r="${n1(r)}"/>`;
  }
  // Foto y borde de la tela (solo en la plantilla completa)
  let fondo = '';
  if (!soloTexto) {
    fondo += `<rect x="0" y="0" width="${n1(e.W * 10)}" height="${n1(e.H * 10)}" fill="none" stroke="#999" stroke-width=".3" stroke-dasharray="3 2"/>`;
    const fx = e.F.x * 10, fy = e.F.y * 10, fw = e.pw * 10, fh = e.ph * 10;
    fondo += `<rect x="${n1(fx)}" y="${n1(fy)}" width="${n1(fw)}" height="${n1(fh)}" fill="#f2f2f2" stroke="#666" stroke-width=".3" stroke-dasharray="2 1.5"/>`;
    fondo += `<text x="${n1(fx + fw / 2)}" y="${n1(fy + fh / 2)}" font-size="5" text-anchor="middle" fill="#666" font-family="sans-serif">FOTO ${fmt(e.pw)} × ${fmt(e.ph)} cm</text>`;
  } else {
    fondo += `<rect x="${n1(Z.x)}" y="${n1(Z.y)}" width="${n1(Z.w)}" height="${n1(Z.h)}" fill="none" stroke="#999" stroke-width=".3" stroke-dasharray="3 2"/>`;
  }
  const dibujo = `${fondo}<path d="${lineas}" stroke="#c8c8c8" stroke-width=".2" fill="none"/><g fill="#000">${puntos}</g>`;

  // Regla de comprobación de 5 cm
  let marcas = '';
  for (let i = 0; i <= 50; i += 10) marcas += `<line x1="${i}" y1="0" x2="${i}" y2="3" stroke="#000" stroke-width=".3"/>`;
  const regla = `<svg width="52mm" height="7mm" viewBox="-1 0 52 7"><line x1="0" y1="3" x2="50" y2="3" stroke="#000" stroke-width=".4"/>${marcas}<text x="25" y="6.6" font-size="2.8" text-anchor="middle" font-family="sans-serif">debe medir 5 cm (imprime al 100 %)</text></svg>`;

  const imp = $('impresion');
  imp.innerHTML = '';
  fijarPagina(orient);
  let n = 0;
  for (let fy = 0; fy < nF; fy++) for (let fx = 0; fx < nC; fx++) {
    n++;
    const x0 = Z.x + fx * aw, y0 = Z.y + fy * ah;
    const w = Math.min(aw, Z.x + Z.w - x0), h = Math.min(ah, Z.y + Z.h - y0);
    const vecinas = [];
    if (fx > 0) vecinas.push(`izquierdo con la hoja ${n - 1}`);
    if (fy > 0) vecinas.push(`superior con la hoja ${n - nC}`);
    const detalle = (total > 1 ? `Hoja ${n} de ${total}` + (vecinas.length ? ` · une el borde ${vecinas.join(' y el ')}` : '') + ' · recorta por la línea de puntos' : fraseCorta());
    const hoja = nuevaHoja(orient, 'Plantilla para perforar', detalle);
    const cab = hoja.querySelector('.hoja-cab');
    const rg = el('div', 'regla'); rg.innerHTML = regla; cab.appendChild(rg);
    const cuerpo = el('div', 'plantilla');
    // Borde de corte si hay varias hojas
    const corte = total > 1 ? `<rect x="${n1(x0)}" y="${n1(y0)}" width="${n1(w)}" height="${n1(h)}" fill="none" stroke="#000" stroke-width=".25" stroke-dasharray="1 1"/>` : '';
    cuerpo.innerHTML = `<svg width="${n1(w)}mm" height="${n1(h)}mm" viewBox="${n1(x0)} ${n1(y0)} ${n1(w)} ${n1(h)}">${dibujo}${corte}</svg>`;
    hoja.appendChild(cuerpo);
  }
  lanzarImpresion();
}

$('btn-imprimir').addEventListener('click', imprimirPatron);
$('btn-plantilla').addEventListener('click', imprimirPlantilla);

// ===================== Borrar lo guardado =====================
// Confirmación sin ventanas emergentes: hay que pulsar dos veces en 4 segundos
let confirmando = null;
$('btn-borrar-todo').addEventListener('click', ev => {
  const b = ev.currentTarget;
  if (!confirmando) {
    b.dataset.texto = b.textContent;
    b.textContent = 'Pulsa otra vez para confirmar';
    confirmando = setTimeout(() => { b.textContent = b.dataset.texto; confirmando = null; }, 4000);
    return;
  }
  clearTimeout(confirmando);
  $('btn-quitar-foto').click();
  $('recordar-foto').checked = false;
  // Se borra al final, porque quitar la foto vuelve a guardar los ajustes al redibujar
  for (const k of ['pc-ajustes', 'pc-libre', 'pc-foto', 'pc-recordar-foto']) almacen.borrar(k);
  location.reload();
});

// ===================== Arranque =====================
cargarAjustes();
// La foto solo se recupera si se pidió recordarla; si quedó de una versión anterior, se borra
const recordar = almacen.leer('pc-recordar-foto', false) === true;
$('recordar-foto').checked = recordar;
if (!recordar) almacen.borrar('pc-foto');
const fotoGuardada = recordar ? almacen.leer('pc-foto', null) : null;
(fotoGuardada ? prepararFoto(fotoGuardada).catch(() => {}) : Promise.resolve()).then(generar);
}
