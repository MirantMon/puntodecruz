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
  // Contorno: de la letra rellena se quedan solo los cuadros del borde
  // (los que tienen algún vecino arriba, abajo o a los lados sin rellenar)
  if (trazo === 'contorno') {
    const borde = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      if (!celdas[i]) continue;
      const vacio = (xx, yy) => xx < 0 || yy < 0 || xx >= cw || yy >= ch || !celdas[yy * cw + xx];
      if (vacio(x - 1, y) || vacio(x + 1, y) || vacio(x, y - 1) || vacio(x, y + 1)) borde[i] = 1;
    }
    return recortar(borde, cw, ch);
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

// ===================== Opciones de bordado =====================
const tecnica = () => $('tecnica').value;            // 'cruz' | 'pespunte'
const modo = () => $('modo').value;                  // 'tela' | 'papel'

// ===================== Análisis del diseño =====================
// Divide el diseño en "tramos" (grupos de puntadas que se tocan, como una letra o el punto de la i),
// los ordena como se lee (por líneas, de izquierda a derecha) y calcula la distancia entre tramos
// para decidir si el hilo puede pasar por detrás o conviene rematar y cortar.
function analizar(d) {
  const { w, h, c } = d;
  const marca = new Int32Array(w * h).fill(-1);
  const tramos = [];
  for (let i = 0; i < c.length; i++) {
    if (!c[i] || marca[i] >= 0) continue;
    const t = { celdas: [], x0: w, x1: 0, y0: h, y1: 0 };
    const pila = [i]; marca[i] = tramos.length;
    while (pila.length) {
      const j = pila.pop(), x = j % w, y = (j / w) | 0;
      t.celdas.push(j);
      if (x < t.x0) t.x0 = x; if (x > t.x1) t.x1 = x; if (y < t.y0) t.y0 = y; if (y > t.y1) t.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, k = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && c[k] && marca[k] < 0) { marca[k] = tramos.length; pila.push(k); }
      }
    }
    tramos.push(t);
  }
  // Agrupar en líneas: primero los tramos grandes definen la altura de cada línea
  // Los tramos pequeños (puntos de la i, tildes) se unen a la línea más cercana
  const bandas = [];
  for (const t of [...tramos].sort((a, b) => b.celdas.length - a.celdas.length)) {
    const cy = (t.y0 + t.y1) / 2;
    let b = bandas.find(b => cy >= b.y0 - 1 && cy <= b.y1 + 1);
    if (!b && t.celdas.length <= 6 && bandas.length) {
      const dist = b2 => cy < b2.y0 ? b2.y0 - cy : cy > b2.y1 ? cy - b2.y1 : 0;
      b = bandas.reduce((m, b2) => dist(b2) < dist(m) ? b2 : m);
    }
    if (!b) { b = { y0: t.y0, y1: t.y1, tramos: [] }; bandas.push(b); }
    b.tramos.push(t);
  }
  bandas.sort((a, b) => a.y0 - b.y0);
  const orden = [];
  for (const b of bandas) { b.tramos.sort((a, b2) => a.x0 - b2.x0 || a.y0 - b2.y0); orden.push(...b.tramos); }
  // Primera celda de cada tramo (la de más a la izquierda y arriba): ahí va la etiqueta y se empieza
  for (const t of orden) {
    t.inicio = t.celdas.reduce((m, j) => {
      const a = [j % w, (j / w) | 0], b = [m % w, (m / w) | 0];
      return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? j : m;
    }, t.celdas[0]);
  }
  // Distancia mínima (en puntadas) desde cada tramo al anterior
  for (let k = 1; k < orden.length; k++) {
    const A = orden[k - 1], B = orden[k];
    let min = Infinity;
    for (const i of A.celdas) {
      const ax = i % w, ay = (i / w) | 0;
      for (const j of B.celdas) {
        const dx = ax - (j % w), dy = ay - ((j / w) | 0), dd = dx * dx + dy * dy;
        if (dd < min) min = dd;
      }
    }
    B.salto = Math.sqrt(min);
    B.nuevaLinea = bandas.findIndex(b => b.tramos.includes(B)) !== bandas.findIndex(b => b.tramos.includes(A));
  }
  // Pespunte: cada cuadro es un agujero (su esquina superior izquierda) y se unen los vecinos.
  // La diagonal solo se usa si no hay ya un camino recto, para no duplicar trazos.
  const segs = [];
  const en = (x, y) => x >= 0 && y >= 0 && x < w && y < h && c[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!c[y * w + x]) continue;
    let n = 0;
    if (en(x + 1, y)) { segs.push([x, y, x + 1, y]); n++; }
    if (en(x, y + 1)) { segs.push([x, y, x, y + 1]); n++; }
    if (en(x + 1, y + 1) && !en(x + 1, y) && !en(x, y + 1)) { segs.push([x, y, x + 1, y + 1]); n++; }
    if (en(x - 1, y + 1) && !en(x - 1, y) && !en(x, y + 1)) { segs.push([x, y, x - 1, y + 1]); n++; }
    // Puntada suelta (sin vecinos): una diagonal corta
    if (!n && !en(x - 1, y) && !en(x, y - 1) && !en(x - 1, y - 1) && !en(x + 1, y - 1)) segs.push([x, y, x + 1, y + 1]);
  }
  // Cada línea de pespunte pertenece al tramo de su cuadro de origen
  for (const t of tramos) t.segs = [];
  for (const g of segs) tramos[marca[g[1] * w + g[0]]].segs.push(g);
  // Recorrido de cada tramo, para cruz y para pespunte
  for (const t of orden) { t.rutaC = rutaCruz(d, t); t.rutaP = rutaPespunte(d, t); }
  return { orden, segs, w };
}

// ===================== Cálculos: puntadas, hilo y tiempo =====================
function metricas(d, cmPunto) {
  const a = d.analisis, hebras = +$('hebras').value, pes = tecnica() === 'pespunte';
  const papel = modo() === 'papel';
  const umbral = papel ? 4 : 2;                                  // cm que puede cruzar el hilo por detrás
  let celdas = 0; for (const v of d.c) celdas += v;
  // Hebra por puntada (cm): cruz = 2 diagonales delante + 2 lados detrás; pespunte = largo delante + detrás
  let cmHebra;
  if (pes) cmHebra = a.segs.reduce((s, g) => s + Math.hypot(g[2] - g[0], g[3] - g[1]), 0) * cmPunto * 2;
  else cmHebra = celdas * (2 * Math.SQRT2 + 2) * cmPunto;
  let cortes = 1, cruces = 0;
  const pasos = a.orden.map((t, k) => {
    const cm = k ? t.salto * cmPunto : 0;
    const corta = k > 0 && (t.nuevaLinea || cm > umbral);
    if (corta) cortes++; else if (k) cruces += cm;
    return { n: k + 1, puntadas: t.celdas.length, cm, corta, nuevaLinea: !!t.nuevaLinea };
  });
  // 25 % de margen por desperdicio + recorridos por detrás + 6 cm de cola en cada inicio
  const totalCm = (cmHebra * 1.25 + cruces + cortes * 6) * hebras;
  const madejaCm = 800 * 6;                                     // madeja DMC: 8 m de 6 hebras
  const puntadas = pes ? a.segs.length : celdas;
  const ritmo = pes ? [200, 400] : [120, 250];                  // puntadas por hora (de principiante a con práctica)
  let horas = [puntadas / ritmo[1], puntadas / ritmo[0]];
  if (papel) {                                                   // perforar: unos 3 s por agujero
    const agujeros = pes ? new Set(a.segs.flatMap(g => [g[0] + ',' + g[1], g[2] + ',' + g[3]])).size : celdas * 2;
    horas = horas.map(hh => hh + agujeros * 3 / 3600);
  }
  return { puntadas, celdas, totalCm, madejas: Math.max(1, Math.ceil(totalCm / madejaCm)),
           fraccion: totalCm / madejaCm, horas, cortes, pasos, umbral, hebras };
}
const fmtHoras = h => {
  const m = Math.max(5, Math.round(h * 60 / 5) * 5);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
};

// ===================== Color DMC más parecido =====================
// Comparación en espacio Lab (CIE76), que se parece más a cómo percibimos el color que el RGB.
function aLab(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  let [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722,
        z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
let dmcLab = null;
function dmcCercano(hex) {
  if (typeof DMC === 'undefined') return null;
  dmcLab = dmcLab || DMC.map(c => aLab(c[2]));
  const L = aLab(hex);
  let mejor = 0, dmin = Infinity;
  dmcLab.forEach((l, i) => {
    const dd = (l[0] - L[0]) ** 2 + (l[1] - L[1]) ** 2 + (l[2] - L[2]) ** 2;
    if (dd < dmin) { dmin = dd; mejor = i; }
  });
  const [codigo, nombre, h] = DMC[mejor];
  return { codigo, nombre, hex: '#' + h, exacto: Math.sqrt(dmin) < 2 };
}
function pintarDmc() {
  const c = dmcCercano($('color').value), p = $('dmc-info');
  if (!c) { p.textContent = ''; return; }
  p.textContent = '';
  const m = el('span', 'muestra-dmc'); m.style.background = c.hex;
  p.append(m, `Hilo más parecido: DMC ${c.codigo} (${c.nombre})`);
  $('btn-dmc').hidden = c.exacto;
}

// ===================== Progreso (puntadas ya bordadas) =====================
// Se guarda en el navegador, ligado a este diseño concreto: si cambias el texto, empieza de cero.
let progreso = { clave: '', hechas: new Set() };
function claveDiseno(d) {
  let hsh = 2166136261;
  for (let i = 0; i < d.c.length; i++) if (d.c[i]) { hsh ^= i; hsh = Math.imul(hsh, 16777619); }
  return `${d.w}x${d.h}-${(hsh >>> 0).toString(36)}`;
}
// Se guarda un registro por diseño, así cada caso guardado conserva su propio progreso
function leerMapaProgreso() {
  const g = almacen.leer('pc-progreso', null);
  if (!g) return {};
  if (g.clave && Array.isArray(g.hechas)) return { [g.clave]: g.hechas };   // formato antiguo
  return g;
}
function cargarProgreso(d) {
  const clave = claveDiseno(d), mapa = leerMapaProgreso();
  progreso = { clave, hechas: new Set(mapa[clave] || []) };
}
function guardarProgreso() {
  const mapa = leerMapaProgreso();
  if (progreso.hechas.size) mapa[progreso.clave] = [...progreso.hechas];
  else delete mapa[progreso.clave];
  const claves = Object.keys(mapa);
  for (const k of claves.slice(0, Math.max(0, claves.length - 30))) delete mapa[k];   // máximo 30 diseños
  if (Object.keys(mapa).length) almacen.escribir('pc-progreso', mapa); else almacen.borrar('pc-progreso');
}
function pintarProgreso(d) {
  let total = 0; for (const v of d.c) total += v;
  const n = progreso.hechas.size;
  $('progreso-texto').textContent = n
    ? `Llevas ${n} de ${total} cuadros bordados (${Math.round(n / total * 100)} %).`
    : 'Toca o haz clic en un cuadro del patrón para marcarlo como bordado.';
  $('btn-reiniciar-progreso').hidden = !n;
}

// ===================== Vista previa (bordado simulado) =====================
function dibujarPreview(d, color) {
  const cv = $('preview');
  const t = Math.max(6, Math.min(14, Math.floor(1400 / d.w)));   // tamaño de cuadro en pantalla
  cv.width = d.w * t; cv.height = d.h * t;
  const ctx = cv.getContext('2d');
  const papel = modo() === 'papel';
  ctx.fillStyle = papel ? '#fbfaf7' : '#efeae0'; ctx.fillRect(0, 0, cv.width, cv.height);
  const oscuro = mezclar(color, '#000000', 0.35), claro = mezclar(color, '#ffffff', 0.18);
  ctx.lineCap = 'round';
  if (tecnica() === 'pespunte') {
    // Solo los agujeros que se usan (en papel no hay más)
    if (!papel) {
      ctx.fillStyle = '#d9d1c2';
      for (let y = 0; y <= d.h; y++) for (let x = 0; x <= d.w; x++) ctx.fillRect(x * t - 1, y * t - 1, 2, 2);
    }
    for (const [lw, col] of [[t * 0.36, oscuro], [t * 0.24, color]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      for (const [x1, y1, x2, y2] of d.analisis.segs) { ctx.moveTo(x1 * t, y1 * t); ctx.lineTo(x2 * t, y2 * t); }
      ctx.stroke();
    }
    return;
  }
  // Agujeros de la tela aida
  ctx.fillStyle = '#d9d1c2';
  if (!papel) for (let y = 0; y <= d.h; y++) for (let x = 0; x <= d.w; x++) ctx.fillRect(x * t - 1, y * t - 1, 2, 2);
  // Cada puntada: dos diagonales, la de encima un poco más clara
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
// así las hojas impresas encajan entre sí. Con "hechas" se marcan en gris las puntadas ya bordadas.
const HOJA_M = { izq: 38, sup: 34, der: 10, inf: 10 };          // márgenes para la numeración
function dibujarHoja(d, color, c0, c1, f0, f1, t = 16, hechas = null) {
  const cols = c1 - c0, filas = f1 - f0;
  const cv = document.createElement('canvas');
  cv.width = HOJA_M.izq + cols * t + HOJA_M.der; cv.height = HOJA_M.sup + filas * t + HOJA_M.inf;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const ox = HOJA_M.izq, oy = HOJA_M.sup;
  const pes = tecnica() === 'pespunte';
  const hecha = i => hechas && hechas.has(i);

  // Cuadros con puntada (en pespunte, un fondo suave para ver por dónde va el trazo)
  for (let y = f0; y < f1; y++) for (let x = c0; x < c1; x++) {
    const i = y * d.w + x;
    if (!d.c[i]) continue;
    const X = ox + (x - c0) * t, Y = oy + (y - f0) * t;
    if (pes) {
      if (hecha(i)) { ctx.fillStyle = '#e4e4e4'; ctx.fillRect(X, Y, t, t); }
      continue;
    }
    ctx.fillStyle = hecha(i) ? '#c9c9c9' : color; ctx.fillRect(X, Y, t, t);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, t * 0.09);
    const p = t * 0.27;
    ctx.beginPath(); ctx.moveTo(X + p, Y + p); ctx.lineTo(X + t - p, Y + t - p);
    ctx.moveTo(X + t - p, Y + p); ctx.lineTo(X + p, Y + t - p); ctx.stroke();
  }
  // Rejilla: fina cada cuadro, gruesa cada 10
  for (let x = c0; x <= c1; x++) {
    const g = x % 10 === 0;
    ctx.strokeStyle = g ? '#000' : '#b5b5b5'; ctx.lineWidth = g ? 1.6 : 0.6;
    const X = ox + (x - c0) * t + 0.5;
    ctx.beginPath(); ctx.moveTo(X, oy); ctx.lineTo(X, oy + filas * t); ctx.stroke();
  }
  for (let y = f0; y <= f1; y++) {
    const g = y % 10 === 0;
    ctx.strokeStyle = g ? '#000' : '#b5b5b5'; ctx.lineWidth = g ? 1.6 : 0.6;
    const Y = oy + (y - f0) * t + 0.5;
    ctx.beginPath(); ctx.moveTo(ox, Y); ctx.lineTo(ox + cols * t, Y); ctx.stroke();
  }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, cols * t, filas * t);

  // Pespunte: líneas de agujero a agujero, encima de la rejilla
  if (pes) {
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, cols * t, filas * t); ctx.clip();
    ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, t * 0.22);
    for (const [x1, y1, x2, y2] of d.analisis.segs) {
      if (Math.max(x1, x2) < c0 || Math.min(x1, x2) > c1 || Math.max(y1, y2) < f0 || Math.min(y1, y2) > f1) continue;
      const i = y1 * d.w + x1;
      ctx.strokeStyle = hecha(i) ? '#a8a8a8' : color;
      ctx.beginPath();
      ctx.moveTo(ox + (x1 - c0) * t, oy + (y1 - f0) * t); ctx.lineTo(ox + (x2 - c0) * t, oy + (y2 - f0) * t);
      ctx.stroke();
    }
    ctx.fillStyle = '#000';
    for (const [x1, y1, x2, y2] of d.analisis.segs) for (const [x, y] of [[x1, y1], [x2, y2]]) {
      if (x < c0 || x > c1 || y < f0 || y > f1) continue;
      ctx.beginPath(); ctx.arc(ox + (x - c0) * t, oy + (y - f0) * t, Math.max(1.5, t * 0.09), 0, 7); ctx.fill();
    }
    ctx.restore();
  }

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

  // Número de cada tramo, en un círculo azul junto a su primera puntada (el orden sugerido)
  const r = Math.max(7, t * 0.45);
  ctx.font = `600 ${Math.round(r * 1.15)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  d.analisis.orden.forEach((tr, k) => {
    const [x, y] = pes ? tr.rutaP[0] : tr.rutaC[0];
    if (x < c0 || x >= c1 || y < f0 || y >= f1) return;
    const X = ox + (x - c0) * t - r * 0.6, Y = oy + (y - f0) * t - r * 0.6;
    ctx.fillStyle = '#1f5fbf'; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(k + 1, X, Y + 0.5);
  });
  return cv;
}

// Reparte el patrón en hojas de tamaño parecido (cortes en múltiplos de 10)
function trocear(d, maxC, maxF) {
  const nC = Math.ceil(d.w / maxC), nF = Math.ceil(d.h / maxF);
  const paso = (total, n) => n === 1 ? total : Math.ceil(total / n / 10) * 10;
  const pc = paso(d.w, nC), pf = paso(d.h, nF);
  const hojas = [];
  for (let f0 = 0; f0 < d.h; f0 += pf) for (let c0 = 0; c0 < d.w; c0 += pc)
    hojas.push({ c0, c1: Math.min(d.w, c0 + pc), f0, f1: Math.min(d.h, f0 + pf) });
  return hojas;
}

function dibujarPaginas(d, color) {
  const cont = $('paginas');
  cont.innerHTML = '';
  const hojas = trocear(d, PAG_COLS, PAG_FILAS);
  hojas.forEach((hj, k) => {
    const div = el('div', 'pagina');
    const h3 = el('h3', null, hojas.length > 1
      ? `Hoja ${k + 1} de ${hojas.length} · columnas ${hj.c0 + 1}–${hj.c1}, filas ${hj.f0 + 1}–${hj.f1}`
      : `Patrón completo · ${d.w} × ${d.h} cuadros`);
    const t = 16;
    const cv = dibujarHoja(d, color, hj.c0, hj.c1, hj.f0, hj.f1, t, progreso.hechas);
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', h3.textContent);
    cv.classList.add('marcable');
    // Tocar un cuadro lo marca o desmarca como bordado
    cv.addEventListener('click', ev => {
      const r = cv.getBoundingClientRect(), k2 = cv.width / r.width;
      const x = Math.floor(((ev.clientX - r.left) * k2 - HOJA_M.izq) / t) + hj.c0;
      const y = Math.floor(((ev.clientY - r.top) * k2 - HOJA_M.sup) / t) + hj.f0;
      if (x < hj.c0 || x >= hj.c1 || y < hj.f0 || y >= hj.f1) return;
      const i = y * d.w + x;
      if (!d.c[i]) return;
      progreso.hechas.has(i) ? progreso.hechas.delete(i) : progreso.hechas.add(i);
      guardarProgreso();
      dibujarPaginas(d, color);
      pintarProgreso(d);
    });
    const marco = el('div', 'lienzo');
    marco.appendChild(cv);
    div.append(h3, marco);
    cont.appendChild(div);
  });
}

// ===================== Lista de la compra y tutorial =====================
const BASTIDORES = [10, 13, 15, 18, 20, 23, 25, 30];                       // Ø en cm
const MARCOS = [[10, 15], [13, 18], [15, 20], [18, 24], [20, 25], [21, 29.7], [24, 30], [30, 40], [29.7, 42], [40, 50], [50, 70]];
const AGUJA = { 11: 22, 14: 24, 16: 26, 18: 26 };

function marcoCercano(W, H) {
  let mejor = null;
  for (const [a, b] of MARCOS) for (const [w, h] of [[a, b], [b, a]]) {
    if (w >= W && h >= H && (!mejor || w * h < mejor.w * mejor.h)) mejor = { w, h };
  }
  return mejor;
}
const nombreMarco = m => `${fmt(m.w).replace(',0', '')} × ${fmt(m.h).replace(',0', '')} cm`;

function listaCompra(d, e, o, m) {
  const papel = modo() === 'papel', items = [];
  const dmc = dmcCercano($('color').value);
  const hilo = dmc ? `DMC ${dmc.codigo} (${dmc.nombre})` : 'mouliné del color elegido';
  if (papel) {
    const tam = (e.W <= 21 && e.H <= 29.7) || (e.W <= 29.7 && e.H <= 21) ? 'A4' :
                (e.W <= 29.7 && e.H <= 42) || (e.W <= 42 && e.H <= 29.7) ? 'A3' : `a medida (${fmt(e.W)} × ${fmt(e.H)} cm o más)`;
    items.push(`Cartulina o papel de 250–300 g/m², mate, tamaño ${tam}.`);
  } else {
    const lado = Math.max(e.tw, e.th) + 4;
    const bast = BASTIDORES.find(b => b >= lado);
    const tw = Math.max(e.W + 10, (bast || 0) + 6), th = Math.max(e.H + 10, (bast || 0) + 6);
    items.push(o.telaAida
      ? `Tela aida ${o.telaAida} (o lino de ${o.telaAida * 2} hilos bordando sobre 2): un trozo de ${Math.ceil(tw)} × ${Math.ceil(th)} cm.`
      : `Tela de bordar de ${Math.ceil(tw)} × ${Math.ceil(th)} cm. Con una ${o.telaNombre} tendrás que marcar tú los agujeros (o usa la plantilla); la aida más parecida es la ${AIDAS.reduce((m, a) => Math.abs(25.4 / a - o.telaMm) < Math.abs(25.4 / m - o.telaMm) ? a : m)}.`);
    items.push(bast ? `Bastidor de ${bast} cm de diámetro (cubre todo el texto sin moverlo).`
                    : 'Bastidor de 20–25 cm que irás moviendo por zonas, o un bastidor de barras.');
  }
  items.push(`Hilo: ${hilo} · ${m.madejas} madeja${m.madejas > 1 ? 's' : ''} (gastarás aprox. el ${Math.max(1, Math.round(m.fraccion * 100))} % de ${m.madejas > 1 ? 'ellas' : 'una'}).`);
  items.push(papel ? 'Aguja de tapicería nº 24, punzón o aguja gruesa para perforar, un corcho o plancha de goma EVA y cinta de carrocero.'
                   : `Aguja de tapicería (punta roma) nº ${AGUJA[o.telaAida] || 24}.`);
  if (o.conFoto) items.push(`Foto impresa a ${fmt(e.fw)} × ${fmt(e.fh)} cm${o.borde > 0 ? ` (con borde: ${fmt(e.pw)} × ${fmt(e.ph)} cm)` : ''}.`);
  const mc = marcoCercano(e.W, e.H);
  items.push(mc ? `Marco estándar: ${nombreMarco(mc)}` + (mc.w - e.W > 0.5 || mc.h - e.H > 0.5
      ? ` (sobran ${fmt(mc.w - e.W)} cm de ancho y ${fmt(mc.h - e.H)} de alto: puedes subir el margen para llenarlo).` : '.')
    : `Marco a medida de ${fmt(e.W)} × ${fmt(e.H)} cm.`);
  return items.filter(Boolean);
}

function pasosTutorial(d, e, o, m) {
  const papel = modo() === 'papel', pes = tecnica() === 'pespunte';
  const cx = e.T.x + e.tw / 2, cy = e.T.y + e.th / 2;
  const P = [];
  if (papel) {
    P.push(['Prepara el papel', `Imprime la «Plantilla para perforar» al 100 % y comprueba que su regla mide 5 cm. Pégala con cinta de carrocero sobre la cartulina, alineando los bordes${o.conFoto ? ' (o el hueco de la foto)' : ''}.`]);
    P.push(['Perfora', 'Apoya la cartulina sobre el corcho o la goma EVA y pincha cada punto con el punzón, bien recto. Quita la plantilla y mira el papel a contraluz para comprobar que no falta ningún agujero.']);
  } else {
    P.push(['Prepara la tela', `Marca el centro del texto: está a ${fmt(cx)} cm del borde izquierdo y ${fmt(cy)} cm del superior de la tela visible (suma los centímetros de reserva que dejes para el bastidor). Dobla la tela o hilvana una cruz suave en ese punto y monta el bastidor con la tela tensa como un tambor.`]);
  }
  P.push(['Prepara el hilo', `Corta trozos de ${papel ? 40 : 50} cm como máximo (más largo se enreda${papel ? ' y el papel lo desgasta' : ''}). Separa las ${m.hebras === 1 ? 'hebras una a una y usa 1' : `hebras una a una y vuelve a juntar ${m.hebras}`}: así quedan planas y cubren mejor.`]);
  if (papel) {
    P.push(['Empieza sin nudo', 'Saca la aguja por el primer agujero desde detrás dejando 2 cm de cola, y pega la cola en el revés con un trocito de cinta. Un nudo en papel acaba saliéndose por el agujero.']);
  } else if (m.hebras === 2) {
    P.push(['Empieza sin nudo (método del lazo)', 'Corta UNA hebra del doble de largo y dóblala por la mitad: enhebra las dos puntas y deja el lazo colgando. Sube la aguja desde detrás en la primera puntada, baja por el agujero siguiente y pasa la aguja por dentro del lazo en el revés. Queda sujeto sin nudo.']);
  } else {
    P.push(['Empieza sin nudo', 'Deja 3 cm de cola en el revés y sujétala con la mano mientras haces las primeras 4–5 puntadas por encima de ella. Los nudos se notan como bultos por delante, sobre todo al enmarcar.']);
  }
  if (pes) {
    P.push(['Pespunte', `Cada línea del patrón es una puntada de agujero a agujero. Sube la aguja un agujero por delante, bájala en el final de la puntada anterior y repite: así el trazo queda continuo. Sigue cada letra como si la escribieras, empezando por el círculo azul.${papel ? ' Tira suave: si tensas, el papel se rasga.' : ''}`]);
  } else {
    P.push(['Cada cruz', 'Primero la diagonal «/» (de abajo izquierda a arriba derecha) y luego la «\\» por encima. Que la de arriba vaya siempre en el mismo sentido en todo el bordado: es lo que hace que se vea limpio. Si el cuadro siguiente está justo encima, haz la «/» al revés (sube por arriba a la derecha y baja por abajo a la izquierda): así no deshaces la puntada anterior.']);
    P.push(['El orden', 'Borda cada letra como si la escribieras: empieza en su círculo azul y avanza siempre al cuadro de al lado, completando cada cruz antes de pasar a la siguiente. Así no hay saltos largos por detrás. El «Bordar paso a paso» de abajo te lo enseña cruz a cruz. Cuando tengas soltura, en filas rectas puedes hacer primero todas las «/» y volver cerrando con las «\\».']);
  }
  P.push(['Rematar', papel ? 'Cuando acabes un tramo o te queden unos 6 cm de hilo, pasa la aguja por debajo de 2–3 puntadas del revés y pega la punta con cinta.'
                           : 'Cuando acabes un tramo o te queden unos 8 cm de hilo, pasa la aguja por debajo de 3–4 puntadas del revés, vuelve un poco en sentido contrario y corta al ras. Sin nudos.']);
  P.push(['Entre letras', `Si la siguiente letra está a menos de ${m.umbral} cm, pasa el hilo por detrás${papel ? '' : ', deslizándolo por debajo de puntadas ya hechas'}. Si está más lejos, remata y empieza de nuevo: un hilo largo por detrás se ${papel ? 'suelta' : 'transparenta'}. Abajo tienes el orden tramo a tramo.`]);
  P.push(['Al terminar', papel ? 'Cubre el revés con otra cartulina o papel pegado por los bordes para proteger los hilos y las cintas.'
                               : 'Si hace falta, lávalo a mano con agua fría y plánchalo del revés sobre una toalla, para no aplastar las puntadas. Después, enmárcalo.']);
  return P;
}

// Rellena un contenedor con el tutorial completo (se usa en pantalla y en el PDF)
// En pantalla, los pasos y los tramos van plegados; en el PDF, todo seguido
function construirTutorial(cont, d, e, o, m, compacto) {
  const abiertos = [...cont.querySelectorAll('details[open]')].map(x => x.dataset.bloque);
  const bloque = (id, titulo) => {
    if (compacto) { cont.appendChild(el('h3', null, titulo)); return cont; }
    const det = el('details', 'plegable'), dentro = el('div', 'plegable-cuerpo');
    det.dataset.bloque = id; det.open = abiertos.includes(id);
    det.append(el('summary', null, titulo), dentro);
    cont.appendChild(det);
    return dentro;
  };
  cont.innerHTML = '';
  cont.appendChild(el(compacto ? 'h3' : 'h4', null, 'Lista de la compra'));
  const ul = el('ul');
  for (const t of listaCompra(d, e, o, m)) ul.appendChild(el('li', null, t));
  cont.appendChild(ul);
  const cPasos = bloque('pasos', compacto ? 'Paso a paso' : 'Instrucciones de principio a fin');
  const ol = el('ol', 'pasos');
  for (const [t, txt] of pasosTutorial(d, e, o, m)) {
    const li = el('li'); li.append(el('strong', null, t + '. '), txt); ol.appendChild(li);
  }
  cPasos.appendChild(ol);
  const cTramos = bloque('tramos', `Orden de los tramos (${m.pasos.length})`);
  cTramos.appendChild(el('p', 'ayuda', 'Cada tramo es un grupo de puntadas que se tocan (una letra, o el punto de la i). Su número está en el círculo azul del patrón.'));
  const tl = el('ol', 'tramos');
  for (const p of m.pasos) {
    const li = el('li');
    const antes = p.n === 1 ? 'Empieza aquí. '
      : p.corta ? (p.nuevaLinea ? 'Nueva línea: remata, corta y empieza de nuevo. ' : `Está a ${fmt(p.cm)} cm: remata, corta y empieza de nuevo. `)
      : `Está a ${fmt(p.cm)} cm: pasa el hilo por detrás. `;
    li.append(el('span', p.corta || p.n === 1 ? 'corta' : 'pasa', antes), `${p.puntadas} ${p.puntadas === 1 ? 'cuadro' : 'cuadros'}.`);
    if (!compacto) {
      const b = el('button', 'enlace', 'Ver paso a paso');
      b.type = 'button';
      b.addEventListener('click', () => { guia.tramo = p.n - 1; guia.paso = 0; dibujarGuia(); $('guia').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('guia').focus({ preventScroll: true }); });
      li.append(' ', b);
    }
    tl.appendChild(li);
  }
  cTramos.appendChild(tl);
  if (compacto) cont.classList.add('compacto');
}


// ===================== Ruta dentro de cada tramo =====================
// Ordena las puntadas de un tramo "como si escribieras la letra": empieza en un extremo
// (el más alto; si hay empate, el de más a la derecha, como el gancho de una G) y avanza
// siempre a un cuadro vecino. Prefiere seguir recto y los vecinos con menos salidas,
// para no dejar cuadros sueltos atrás. Si se queda sin vecinos, salta al más cercano.
const VEC8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function elegirInicio(nodos, vecinos) {
  // Una "punta" es un cuadro con un solo vecino, o con dos vecinos que se tocan entre sí
  // (el final de un trazo de dos cuadros de grosor). Entre las puntas, la más alta y a la derecha.
  const toca = (p, q) => Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
  const esPunta = (x, y) => {
    const v = vecinos(x, y);
    return v.length <= 1 || (v.length === 2 && Array.isArray(v[0]) && toca(v[0], v[1]));
  };
  const mejorDe = lista => lista.reduce((m, p) => (p[1] < m[1] || (p[1] === m[1] && p[0] > m[0])) ? p : m);
  const puntas = nodos.filter(([x, y]) => esPunta(x, y));
  if (puntas.length) return mejorDe(puntas);
  let gMin = Math.min(...nodos.map(([x, y]) => vecinos(x, y).length));
  return mejorDe(nodos.filter(([x, y]) => vecinos(x, y).length === gMin));
}

// Punto de cruz: lista ordenada de cuadros [x, y, salto]
function rutaCruz(d, t) {
  const w = d.w, en = new Set(t.celdas);
  const libres = new Set(t.celdas);
  const vec = (x, y, conj) => VEC8.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => conj.has(b * w + a));
  let [x, y] = elegirInicio(t.celdas.map(i => [i % w, (i / w) | 0]), (a, b) => vec(a, b, en));
  const ruta = [];
  let dir = null, salto = false;
  while (true) {
    libres.delete(y * w + x);
    ruta.push([x, y, salto]);
    if (!libres.size) break;
    const cand = vec(x, y, libres);
    if (cand.length) {
      let best = null, bs = Infinity;
      for (const [a, b] of cand) {
        const dx = a - x, dy = b - y;
        const giro = dir ? (dx === dir[0] && dy === dir[1] ? 0 : (dx === dir[0] || dy === dir[1]) ? 0.5 : 1) : 0;
        const s = vec(a, b, libres).length * 1 + (dx && dy ? 0.6 : 0) + giro * 0.4;
        if (s < bs) { bs = s; best = [a, b]; }
      }
      dir = [best[0] - x, best[1] - y]; [x, y] = best; salto = false;
    } else {
      // Sin vecinos libres: salta al cuadro libre más cercano (va por detrás, muy corto)
      let best = null, bd = Infinity;
      for (const i of libres) {
        const dd = (i % w - x) ** 2 + (((i / w) | 0) - y) ** 2;
        if (dd < bd) { bd = dd; best = [i % w, (i / w) | 0]; }
      }
      dir = null; [x, y] = best; salto = true;
    }
  }
  return ruta;
}

// Pespunte: lista ordenada de puntadas [x1, y1, x2, y2, salto] recorriendo las líneas del tramo
function rutaPespunte(d, t) {
  const clave = (x, y) => x + ',' + y;
  const ady = new Map();
  t.segs.forEach((s, k) => {
    for (const [a, b] of [[s[0], s[1]], [s[2], s[3]]]) {
      const c = clave(a, b);
      if (!ady.has(c)) ady.set(c, []);
      ady.get(c).push(k);
    }
  });
  const usado = new Set();
  const libresDe = c => (ady.get(c) || []).filter(k => !usado.has(k));
  const nodos = [...ady.keys()].map(c => c.split(',').map(Number));
  let [x, y] = elegirInicio(nodos, (a, b) => ady.get(clave(a, b)));
  const ruta = [];
  let dir = null, salto = false;
  while (usado.size < t.segs.length) {
    const cand = libresDe(clave(x, y));
    if (cand.length) {
      let best = null, bs = Infinity;
      for (const k of cand) {
        const s = t.segs[k];
        const [a, b] = s[0] === x && s[1] === y ? [s[2], s[3]] : [s[0], s[1]];
        const dx = a - x, dy = b - y;
        const giro = dir ? (dx === dir[0] && dy === dir[1] ? 0 : 1) : 0;
        const sc = libresDe(clave(a, b)).length - 1 + giro * 0.5;
        if (sc < bs) { bs = sc; best = [k, a, b]; }
      }
      usado.add(best[0]);
      ruta.push([x, y, best[1], best[2], salto]);
      dir = [best[1] - x, best[2] - y]; x = best[1]; y = best[2]; salto = false;
    } else {
      let best = null, bd = Infinity;
      for (const [c, ks] of ady) {
        if (!ks.some(k => !usado.has(k))) continue;
        const [a, b] = c.split(',').map(Number), dd = (a - x) ** 2 + (b - y) ** 2;
        if (dd < bd) { bd = dd; best = [a, b]; }
      }
      x = best[0]; y = best[1]; dir = null; salto = true;
    }
  }
  return ruta;
}

// ===================== Modo "Bordar paso a paso" =====================
const guia = { tramo: 0, paso: 0, reproduciendo: null };

function pasosDelTramo(d, k) {
  const t = d.analisis.orden[k];
  return tecnica() === 'pespunte' ? t.rutaP : t.rutaC;
}

// Cada cruz termina en su esquina de arriba a la izquierda. Si el cuadro siguiente está justo
// encima, ese agujero es también su esquina de abajo a la izquierda: subir por él desharía la
// puntada. En ese caso la primera diagonal «/» se hace al revés; la «\» queda encima igualmente.
function subeAlAnterior(pasos, p) {
  return p > 0 && pasos[p][0] === pasos[p - 1][0] && pasos[p][1] === pasos[p - 1][1] - 1;
}

// Esquinas [dx, dy] del cuadro en el orden en que pasa la aguja: sube, baja, sube, baja
function agujerosCruz(pasos, p) {
  return subeAlAnterior(pasos, p) ? [[1, 0], [0, 1], [1, 1], [0, 0]] : [[0, 1], [1, 0], [1, 1], [0, 0]];
}

// Pespunte (punto atrás): sube un agujero por delante y baja donde terminó la puntada anterior.
// Si por un salto tocara subir por el agujero donde se acaba de bajar, se hace al revés.
function agujerosPespunte(pasos, p) {
  let sube, baja = null;
  for (let k = 0; k <= p; k++) {
    const [a, b, e2, f] = pasos[k];
    const alReves = baja && baja[0] === e2 && baja[1] === f;
    [sube, baja] = alReves ? [[a, b], [e2, f]] : [[e2, f], [a, b]];
  }
  return [sube, baja];
}

function textoPaso(d, k, p, m) {
  const pes = tecnica() === 'pespunte', papel = modo() === 'papel';
  const pasos = pasosDelTramo(d, k), paso = pasos[p];
  const info = m.pasos[k];
  const partes = [];
  if (p === 0) {
    if (k === 0 || info.corta) {
      partes.push(papel ? 'Hilo nuevo: deja 2 cm de cola por detrás y pégala con cinta.'
        : m.hebras === 2 ? 'Hilo nuevo con el método del lazo (lo explico en «Instrucciones de principio a fin», más arriba).'
        : 'Hilo nuevo: deja 3 cm de cola por detrás y sujétala con las primeras puntadas.');
    } else {
      partes.push(`Vienes del tramo ${k}: pasa el hilo por detrás (${fmt(info.cm)} cm) hasta aquí, sin cortar.`);
    }
  } else if (paso[pes ? 4 : 2]) {
    partes.push('Salto corto: pasa el hilo por detrás hasta este cuadro.');
  }
  if (pes) {
    partes.push('Sube la aguja por el agujero 1 y bájala por el agujero 2. Así avanzas por detrás y vuelves hacia atrás por delante: el trazo queda continuo.');
  } else if (subeAlAnterior(pasos, p)) {
    partes.push('Este cuadro está justo encima del anterior, así que cambia el orden: si subieras por el agujero donde acabas de bajar, desharías la puntada.');
    partes.push('Sube la aguja por el 1 (arriba a la derecha), bájala por el 2 (abajo a la izquierda), súbela por el 3 (abajo a la derecha) y bájala por el 4 (arriba a la izquierda). Cruz terminada.');
  } else {
    partes.push('Sube la aguja por el 1 (abajo a la izquierda), bájala por el 2 (arriba a la derecha), súbela por el 3 (abajo a la derecha) y bájala por el 4 (arriba a la izquierda). Cruz terminada.');
  }
  if (p === pasos.length - 1) {
    const sig = m.pasos[k + 1];
    if (!sig) partes.push('¡Último tramo! Remata pasando el hilo por debajo de 3–4 puntadas del revés y corta.');
    else if (sig.corta) partes.push(`Tramo terminado. Remata por detrás y corta: el tramo ${k + 2} está lejos.`);
    else partes.push(`Tramo terminado. No cortes: pasa por detrás al tramo ${k + 2}.`);
  }
  return partes;
}

function dibujarGuia() {
  const cont = $('guia');
  if (!ultimo) { cont.hidden = true; return; }
  cont.hidden = false;
  const { d } = ultimo, color = $('color').value, pes = tecnica() === 'pespunte';
  const orden = d.analisis.orden;
  guia.tramo = Math.min(Math.max(0, guia.tramo), orden.length - 1);
  const pasos = pasosDelTramo(d, guia.tramo);
  guia.paso = Math.min(Math.max(0, guia.paso), pasos.length - 1);
  const t = orden[guia.tramo];

  // Ventana: el tramo con 2 cuadros de margen, ampliado para que se vea bien
  const x0 = t.x0 - 2, y0 = t.y0 - 2, cols = t.x1 - t.x0 + 5, filas = t.y1 - t.y0 + 5;
  const cv = $('guia-lienzo');
  // Ancho disponible: la sección entera en móvil; algo más de la mitad si el texto va al lado
  const ancho = $('guia').clientWidth || 600;
  const anchoCss = Math.min(window.innerWidth >= 1100 ? ancho * 0.6 : ancho, 720);
  const c = Math.max(16, Math.min(44, Math.floor(anchoCss / cols), Math.floor(620 / filas)));
  const dpr = window.devicePixelRatio || 1;
  cv.width = cols * c * dpr; cv.height = filas * c * dpr;
  cv.style.width = `${cols * c}px`;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cols * c, filas * c);
  // Otros tramos cercanos en gris muy claro, para situarte
  for (let y = y0; y < y0 + filas; y++) for (let x = x0; x < x0 + cols; x++) {
    if (x < 0 || y < 0 || x >= d.w || y >= d.h || !d.c[y * d.w + x]) continue;
    ctx.fillStyle = '#f1ecec'; ctx.fillRect((x - x0) * c, (y - y0) * c, c, c);
  }
  // Rejilla
  ctx.strokeStyle = '#d0d0d0'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= cols; i++) { ctx.moveTo(i * c + .5, 0); ctx.lineTo(i * c + .5, filas * c); }
  for (let j = 0; j <= filas; j++) { ctx.moveTo(0, j * c + .5); ctx.lineTo(cols * c, j * c + .5); }
  ctx.stroke();

  const claro = mezclar(color, '#ffffff', 0.72);
  ctx.lineCap = 'round';
  if (!pes) {
    // Cuadros del tramo: hechos en color, pendientes en claro con su número de orden
    pasos.forEach(([x, y], k) => {
      const X = (x - x0) * c, Y = (y - y0) * c, hecho = k < guia.paso;
      ctx.fillStyle = k === guia.paso ? '#fff3c4' : hecho ? color : claro;
      ctx.fillRect(X + 1, Y + 1, c - 1, c - 1);
      if (hecho) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, c * 0.08);
        const p = c * 0.25;
        ctx.beginPath(); ctx.moveTo(X + p, Y + p); ctx.lineTo(X + c - p, Y + c - p);
        ctx.moveTo(X + c - p, Y + p); ctx.lineTo(X + p, Y + c - p); ctx.stroke();
      } else if (k !== guia.paso && c >= 16) {
        ctx.fillStyle = '#4a403a'; ctx.font = `${Math.round(c * 0.42)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(k + 1, X + c / 2, Y + c / 2);
      }
    });
    // Puntada actual: las dos diagonales y los 4 agujeros numerados
    const [x, y] = pasos[guia.paso], X = (x - x0) * c, Y = (y - y0) * c;
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, c * 0.12);
    ctx.beginPath(); ctx.moveTo(X, Y + c); ctx.lineTo(X + c, Y); ctx.stroke();
    ctx.setLineDash([c * 0.15, c * 0.12]);
    ctx.beginPath(); ctx.moveTo(X + c, Y + c); ctx.lineTo(X, Y); ctx.stroke();
    ctx.setLineDash([]);
    agujerosNumerados(ctx, agujerosCruz(pasos, guia.paso).map(([dx, dy]) => [X + dx * c, Y + dy * c]), c);
  } else {
    // Pespunte: puntadas hechas en color, pendientes en claro, la actual con sus 2 agujeros
    pasos.forEach(([a, b, e2, f], k) => {
      ctx.strokeStyle = k < guia.paso ? color : k === guia.paso ? color : claro;
      ctx.lineWidth = k === guia.paso ? Math.max(3, c * 0.18) : Math.max(2, c * 0.12);
      ctx.beginPath(); ctx.moveTo((a - x0) * c, (b - y0) * c); ctx.lineTo((e2 - x0) * c, (f - y0) * c); ctx.stroke();
    });
    agujerosNumerados(ctx, agujerosPespunte(pasos, guia.paso).map(([x, y]) => [(x - x0) * c, (y - y0) * c]), c);
  }

  // Textos y botones
  const m = metricas(d, escena ? escena.cmPunto : 2.54 / telaActual().count);
  $('guia-pos').textContent = `Tramo ${guia.tramo + 1} de ${orden.length} · ${pes ? 'puntada' : 'cruz'} ${guia.paso + 1} de ${pasos.length}`;
  const ul = $('guia-texto'); ul.innerHTML = '';
  for (const tx of textoPaso(d, guia.tramo, guia.paso, m)) ul.appendChild(el('li', null, tx));
  $('guia-ant').disabled = guia.tramo === 0 && guia.paso === 0;
  $('guia-sig').disabled = guia.tramo === orden.length - 1 && guia.paso === pasos.length - 1;
  $('guia-tramo-ant').disabled = guia.tramo === 0;
  $('guia-tramo-sig').disabled = guia.tramo === orden.length - 1;
}

function agujerosNumerados(ctx, puntos, c) {
  const r = Math.max(8, c * 0.26);
  ctx.font = `700 ${Math.round(r * 1.2)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  puntos.forEach(([X, Y], i) => {
    ctx.fillStyle = i % 2 === 0 ? '#1f5fbf' : '#2b2420';     // azul = la aguja sube; oscuro = baja
    ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(i + 1, X, Y + 0.5);
  });
}

function moverGuia(delta) {
  const { d } = ultimo, orden = d.analisis.orden;
  let k = guia.tramo, p = guia.paso + delta;
  if (p >= pasosDelTramo(d, k).length) { if (k < orden.length - 1) { k++; p = 0; } else p--; }
  if (p < 0) { if (k > 0) { k--; p = pasosDelTramo(d, k).length - 1; } else p = 0; }
  guia.tramo = k; guia.paso = p;
  dibujarGuia();
}
function pararReproduccion() {
  clearInterval(guia.reproduciendo); guia.reproduciendo = null;
  $('guia-play').textContent = '▶ Reproducir';
}
$('guia-sig').addEventListener('click', () => { pararReproduccion(); moverGuia(1); });
$('guia-ant').addEventListener('click', () => { pararReproduccion(); moverGuia(-1); });
$('guia-tramo-sig').addEventListener('click', () => { pararReproduccion(); guia.tramo++; guia.paso = 0; dibujarGuia(); });
$('guia-tramo-ant').addEventListener('click', () => { pararReproduccion(); guia.tramo--; guia.paso = 0; dibujarGuia(); });
$('guia-play').addEventListener('click', () => {
  if (guia.reproduciendo) { pararReproduccion(); return; }
  $('guia-play').textContent = '❚❚ Pausa';
  guia.reproduciendo = setInterval(() => {
    const { d } = ultimo, fin = guia.paso === pasosDelTramo(d, guia.tramo).length - 1;
    if (fin) { pararReproduccion(); return; }          // se para al acabar cada tramo
    moverGuia(1);
  }, 900);
});
$('guia').addEventListener('keydown', ev => {
  if (ev.key === 'ArrowRight') { ev.preventDefault(); pararReproduccion(); moverGuia(1); }
  if (ev.key === 'ArrowLeft') { ev.preventDefault(); pararReproduccion(); moverGuia(-1); }
});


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
    tela: telaActual().count,
    telaNombre: telaActual().nombre,
    telaAida: telaActual().aida,
    telaMm: telaActual().mm,
    conFoto: $('con-foto').checked,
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
  if (!o.conFoto) {
    // Solo la frase: el texto ocupa todo el cuadro, con su margen alrededor
    const T = { x: o.margen, y: o.margen };
    return { cmPunto, tw, th, fw: 0, fh: 0, pw: 0, ph: 0, F: { ...T }, T, W: Math.max(1, tw + 2 * o.margen), H: Math.max(1, th + 2 * o.margen) };
  }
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
  const papel = modo() === 'papel';
  ctx.fillStyle = papel ? '#fbfaf7' : '#ede6d8'; ctx.fillRect(0, 0, e.W * ppcm, e.H * ppcm);
  const tp = e.cmPunto * ppcm;                     // tamaño de una puntada en píxeles
  if (tp >= 3 && !papel) {
    ctx.strokeStyle = 'rgba(120,100,70,.10)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < e.W * ppcm; x += tp) { ctx.moveTo(x, 0); ctx.lineTo(x, e.H * ppcm); }
    for (let y = 0; y < e.H * ppcm; y += tp) { ctx.moveTo(0, y); ctx.lineTo(e.W * ppcm, y); }
    ctx.stroke();
  }
  // Foto con su borde blanco (si el cuadro lleva foto)
  const px = e.F.x * ppcm, py = e.F.y * ppcm;
  if (o.conFoto && o.borde > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(px, py, e.pw * ppcm, e.ph * ppcm); }
  const ix = px + o.borde * ppcm, iy = py + o.borde * ppcm, iw = e.fw * ppcm, ih = e.fh * ppcm;
  if (!o.conFoto) {
    // nada que pintar
  } else if (foto.img) {
    ctx.drawImage(o.bn ? foto.gris : foto.img, ix, iy, iw, ih);
  } else {
    ctx.fillStyle = '#cdc3b1'; ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = '#6b5f57'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(12, Math.min(28, iw / 12))}px system-ui, sans-serif`;
    ctx.fillText('Aquí irá tu foto', ix + iw / 2, iy + ih / 2);
  }
  // Texto bordado
  if (d) {
    const oscuro = mezclar(color, '#000000', 0.3);
    const p = tp * 0.14;
    ctx.lineCap = 'round';
    if (tecnica() === 'pespunte') {
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, tp * 0.28);
      ctx.beginPath();
      const X = x => (e.T.x + (x - MARGEN) * e.cmPunto) * ppcm, Y = y => (e.T.y + (y - MARGEN) * e.cmPunto) * ppcm;
      for (const [x1, y1, x2, y2] of d.analisis.segs) { ctx.moveTo(X(x1), Y(y1)); ctx.lineTo(X(x2), Y(y2)); }
      ctx.stroke();
    } else for (let y = MARGEN; y < d.h - MARGEN; y++) for (let x = MARGEN; x < d.w - MARGEN; x++) {
      if (!d.c[y * d.w + x]) continue;
      const X = (e.T.x + (x - MARGEN) * e.cmPunto) * ppcm, Y = (e.T.y + (y - MARGEN) * e.cmPunto) * ppcm;
      ctx.strokeStyle = tp > 5 ? oscuro : color; ctx.lineWidth = Math.max(1, tp * 0.36);
      ctx.beginPath(); ctx.moveTo(X + p, Y + tp - p); ctx.lineTo(X + tp - p, Y + p);
      ctx.moveTo(X + p, Y + p); ctx.lineTo(X + tp - p, Y + tp - p); ctx.stroke();
    }
  }
  // Guía de selección (solo en pantalla)
  if (conGuias && seleccion && o.conFoto) {
    ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#e7a33e';
    const r = seleccion === 'foto'
      ? [px, py, e.pw * ppcm, e.ph * ppcm]
      : [e.T.x * ppcm, e.T.y * ppcm, e.tw * ppcm, e.th * ppcm];
    ctx.strokeRect(r[0] - 3, r[1] - 3, r[2] + 6, r[3] + 6);
    ctx.setLineDash([]);
  }
}

let pasoActual = 1;
// Alto de la ventana sin contar el teclado del móvil, para que el dibujo no cambie de tamaño al escribir
let altoPantalla = window.innerHeight, anchoPantalla = window.innerWidth;
let escena = null, escalaPantalla = 1, tocado = false, esperaTutorial;
function pintarTutorial() {
  const cont = $('tutorial');
  if (!ultimo || !escena) { cont.innerHTML = ''; return; }
  const o = opcionesComp();
  construirTutorial(cont, ultimo.d, escena, o, metricas(ultimo.d, escena.cmPunto));
}
function dibujarComposicion() {
  const o = opcionesComp();
  $('caja-foto').hidden = $('caja-ajustes-foto').hidden = $('caja-diseno-foto').hidden = !o.conFoto;
  $('caja-foto-alto').hidden = !!foto.img;
  $('con-diseno').hidden = !ultimo; $('sin-diseno').hidden = !!ultimo;
  $('caja-tela-mm').hidden = $('tela').value !== 'mm';
  for (const id of ['foto-ancho', 'foto-alto', 'hueco', 'margen', 'borde'])
    $(id + '-out').textContent = String(+$(id).value).replace('.', ',');
  $('ajuste').disabled = o.disp === 'libre';
  const d = ultimo?.d || null;
  const e = calcularEscena(d, o);
  escena = e;
  const cv = $('comp');
  const anchoCss = cv.parentElement.clientWidth || 800;
  // En móvil el dibujo va pegado arriba: se limita su alto para dejar sitio a los controles
  const altoMax = window.innerWidth < 900 ? Math.max(110, Math.min(260, altoPantalla * 0.26)) : pasoActual === 3 ? 420 : 560;
  const ppcm = Math.min(anchoCss / e.W, altoMax / e.H);      // píxeles de pantalla por cm
  escalaPantalla = ppcm;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(e.W * ppcm * dpr); cv.height = Math.round(e.H * ppcm * dpr);
  cv.style.width = `${e.W * ppcm}px`;
  cv.tabIndex = o.conFoto ? 0 : -1;
  cv.classList.toggle('movible', o.conFoto);
  cv.setAttribute('aria-label', `${o.conFoto ? 'Cuadro con la foto y el texto bordado' : 'Texto bordado'}: ${$('frase').value.trim().replace(/\s+/g, ' ') || 'sin frase'}`);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pintarEscena(ctx, e, d, o, ppcm, document.activeElement === cv || arrastre);
  pintarMedidas(e, o, d);
  clearTimeout(esperaTutorial); esperaTutorial = setTimeout(() => { pintarTutorial(); pintarResumenPlantilla(); evaluarEspacio(); }, 200);
  if (tocado) guardarAjustes();   // solo se guarda cuando la usuaria cambia algo
}

const fmt = n => n.toFixed(1).replace('.', ',');
function pintarMedidas(e, o, d) {
  const items = [];
  const papel = modo() === 'papel';
  $('resumen-corto').textContent = '';
  if (d) {
    const m = metricas(d, e.cmPunto), pes = tecnica() === 'pespunte';
    items.push([pes ? 'Puntadas de pespunte' : 'Puntadas de cruz', `${m.puntadas}`,
      `${m.pasos.length} tramos · ${m.cortes} ${m.cortes === 1 ? 'hilo' : 'veces empiezas hilo'}`]);
    items.push(['Hilo necesario', `${m.madejas} madeja${m.madejas > 1 ? 's' : ''}`,
      `unos ${fmt(m.totalCm / 100)} m de hebra con ${m.hebras} hebra${m.hebras > 1 ? 's' : ''} (el ${Math.max(1, Math.round(m.fraccion * 100))} % de una madeja)`]);
    items.push(['Tiempo estimado', `${fmtHoras(m.horas[0])} – ${fmtHoras(m.horas[1])}`,
      (papel ? 'incluye perforar; ' : '') + 'de bordar con soltura a ir empezando']);
    items.push(['Texto bordado', `${fmt(e.tw)} × ${fmt(e.th)} cm`,
      `${d.w - 2 * MARGEN} × ${d.h - 2 * MARGEN} cuadros de ${fmtN(Math.round(o.telaMm * 100) / 100)} mm (${o.telaNombre})`]);
  }
  if (d) $('resumen-corto').textContent = `Bordado de ${fmt(e.tw)} × ${fmt(e.th)} cm · ${items[1][1]} de hilo`;
  if (o.conFoto) items.push(['Imprime la foto a', `${fmt(e.fw)} × ${fmt(e.fh)} cm`,
    o.borde > 0 ? `con borde blanco: papel de ${fmt(e.pw)} × ${fmt(e.ph)} cm` :
    (foto.img ? 'sin borde, recortada al ras' : 'medida libre: al subir la foto se ajusta a su proporción')]);
  items.push([papel ? 'Papel visible (marco)' : 'Tela visible (marco)', `${fmt(e.W)} × ${fmt(e.H)} cm`,
    papel ? 'tamaño de la cartulina o de la abertura del marco' : 'deja unos 5 cm más por cada lado para el bastidor']);
  if (o.conFoto) items.push(['Dónde va la foto', `${fmt(e.F.x)} cm · ${fmt(e.F.y)} cm`, 'desde el borde izquierdo y el superior de la tela visible']);
  if (d) items.push(['Dónde empieza el texto', `${fmt(e.T.x)} cm · ${fmt(e.T.y)} cm`, 'desde el borde izquierdo y el superior de la tela visible']);
  if (d && o.conFoto) items.push(['Peso del texto', `${Math.round(e.tw / e.pw * 100)} %`, 'del ancho de la foto (agranda la foto para que ocupe menos)']);
  // Arriba, lo imprescindible; el resto, en «Todas las medidas»
  const clave = ['Texto bordado', 'Hilo necesario', 'Tiempo estimado', 'Imprime la foto a'];
  $('medidas').innerHTML = $('medidas-clave').innerHTML = '';
  for (const [t, v, n] of items) {
    const ul = $(clave.includes(t) ? 'medidas-clave' : 'medidas');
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
  if (!$('con-foto').checked) return null;      // solo la frase: no hay nada que recolocar
  const e = escena, x = cx / escalaPantalla, y = cy / escalaPantalla;
  if (ultimo && x >= e.T.x && x <= e.T.x + e.tw && y >= e.T.y && y <= e.T.y + e.th) return 'texto';
  if (x >= e.F.x && x <= e.F.x + e.pw && y >= e.F.y && y <= e.F.y + e.ph) return 'foto';
  return null;
}
const cvComp = $('comp');
cvComp.addEventListener('pointerdown', ev => {
  if (ev.pointerType !== 'mouse' && pasoActual !== 2) return;   // con el dedo, solo en «Tu cuadro»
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
  if (!$('con-foto').checked) return;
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
const CAMPOS = ['modo', 'tecnica', 'hebras', 'firma', 'firma-fuente', 'firma-tamano', 'firma-alin', 'frase', 'fuente', 'lineas', 'tela', 'tamano', 'color', 'bn', 'con-foto', 'disposicion', 'ajuste', 'foto-ancho', 'foto-alto', 'hueco', 'margen', 'borde', 'pl-contenido', 'pl-orient', 'pl-escala', 'pl-lineas', 'pl-espejo', 'cq-mm', 'cq-hojas', 'cq-orient', 'tela-mm', 'esp-ancho', 'esp-alto'];
function leerAjustes() {
  const a = {};
  for (const id of CAMPOS) a[id] = $(id).type === 'checkbox' ? $(id).checked : $(id).value;
  a.trazo = document.querySelector('input[name=trazo]:checked').value;
  a.alin = document.querySelector('input[name=alin]:checked').value;
  return a;
}
function aplicarAjustes(a) {
  // Lo guardado antes de poder elegir «sin foto» siempre llevaba el hueco de la foto
  a = { 'con-foto': true, ...a };
  for (const id of CAMPOS) if (id in a) { if ($(id).type === 'checkbox') $(id).checked = a[id]; else $(id).value = a[id]; }
  for (const n of ['trazo', 'alin']) {
    const r = document.querySelector(`input[name=${n}][value="${a[n]}"]`);
    if (r) r.checked = true;
  }
  marcarLetra();
}
// Las muestras de letra reflejan el valor de #fuente
function marcarLetra() {
  const r = document.querySelector(`input[name=letra][value="${$('fuente').value}"]`);
  if (r) r.checked = true;
}
function guardarAjustes() {
  almacen.escribir('pc-ajustes', leerAjustes());
  almacen.escribir('pc-libre', libre);
}
function cargarAjustes() {
  const a = almacen.leer('pc-ajustes', null);
  if (a) aplicarAjustes(a);
}

// ===================== Ejemplos para empezar =====================
const EJEMPLOS = {
  nombre:  { conFoto: false, trazo: 'fino', campos: { frase: 'Alicia', fuente: 'Dancing Script', lineas: 1, tamano: 34, color: '#e04848' } },
  foto:    { conFoto: true, trazo: 'fino', campos: { frase: 'Siempre juntos', fuente: 'Caveat', lineas: 2, tamano: 26, color: '#e04848' } },
  azulejo: { conFoto: false, trazo: 'relleno', campos: { frase: 'Mi casa', fuente: 'Cinzel', lineas: 1, tamano: 32, color: '#0e365c' } }   // DMC 820
};
// Los ejemplos se ofrecen hasta que se escribe una frase propia, para no pisarla
const FRASES_EJEMPLO = [$('frase').defaultValue, ...Object.values(EJEMPLOS).map(x => x.campos.frase)];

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
    tela: telaActual().count
  };
}

// Carga una letra; si falla (conexión lenta o cortada), lo intenta hasta 3 veces
async function cargarLetra(fuente, texto) {
  const f = `40px "${fuente}"`;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(ok => setTimeout(ok, 500 * i));
    try { await document.fonts.load(f, texto); } catch (e) {}
    if (document.fonts.check(f, texto)) return true;
  }
  return false;
}

let turnoGenerar = 0;
async function generar() {
  const turno = ++turnoGenerar;
  const o = leerOpciones();
  $('tamano-out').textContent = o.tam;
  // Los saltos de línea escritos a mano mandan; si no hay, reparto automático
  const manual = o.texto.includes('\n');
  $('lineas').disabled = manual;
  $('ejemplos').hidden = !!o.texto.trim() && !FRASES_EJEMPLO.includes(o.texto);
  let letraOk = await cargarLetra(o.fuente, o.texto || 'a');
  if (turno !== turnoGenerar) return;          // ya hay un cambio más reciente en marcha
  const lineas = manual
    ? o.texto.split('\n').map(s => s.trim()).filter(Boolean)
    : repartir(o.texto, o.lineas, o.fuente);
  let d = componer(lineas, o.fuente, o.tam, o.trazo, o.alin);
  // Firma o segunda frase: se compone aparte con su letra y se añade debajo del texto
  const firma = $('firma').value.trim();
  $('firma-tamano-out').textContent = $('firma-tamano').value;
  if (d && firma) {
    const ff = $('firma-fuente').value;
    letraOk = await cargarLetra(ff, firma) && letraOk;
    if (turno !== turnoGenerar) return;
    const f = componer([firma], ff, +$('firma-tamano').value, o.trazo, 'izq');
    if (f) d = unir(d, f, $('firma-alin').value, Math.max(3, Math.round(o.tam * 0.25)));
  }
  if (!d) {
    $('info').textContent = 'Escribe una frase para generar el patrón.';
    $('preview').width = 0; $('paginas').innerHTML = '';
    ultimo = null; pintarDmc(); dibujarComposicion(); return;
  }
  d.analisis = analizar(d);
  ultimo = { d, o, lineas, firma: firma ? { texto: firma, fuente: $('firma-fuente').value, tam: +$('firma-tamano').value, alin: $('firma-alin').value } : null };
  guia.tramo = 0; guia.paso = 0;
  cargarProgreso(d);
  $('info').textContent = '';
  if (!letraOk) avisar('No se ha podido cargar la letra (¿sin conexión?). Se usa una letra del sistema.');
  redibujar();
}

// Junta el texto principal y la firma en un solo diseño (la firma debajo)
function unir(a, b, alin, hueco) {
  const aw = a.w - 2 * MARGEN, ah = a.h - 2 * MARGEN, bw = b.w - 2 * MARGEN, bh = b.h - 2 * MARGEN;
  const W = Math.max(aw, bw) + 2 * MARGEN, H = ah + hueco + bh + 2 * MARGEN;
  const c = new Uint8Array(W * H);
  const pegar = (g, gw, gh, x0, y0) => {
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++)
      if (g.c[(y + MARGEN) * g.w + x + MARGEN]) c[(y0 + y) * W + x0 + x] = 1;
  };
  const pos = (w) => MARGEN + (alin === 'izq' ? 0 : alin === 'der' ? Math.max(aw, bw) - w : Math.floor((Math.max(aw, bw) - w) / 2));
  pegar(a, aw, ah, aw >= bw ? MARGEN : pos(aw), MARGEN);
  pegar(b, bw, bh, pos(bw), MARGEN + ah + hueco);
  return { w: W, h: H, c };
}

// Redibuja todo lo que depende del diseño ya calculado (sin volver a procesar las letras)
function redibujar() {
  pintarDmc();
  if (!ultimo) { dibujarComposicion(); return; }
  const { d } = ultimo, color = $('color').value;
  dibujarComposicion();
  dibujarPreview(d, color);
  dibujarPaginas(d, color);
  pintarProgreso(d);
  dibujarGuia();
}

// Los controles de composición solo redibujan el cuadro (rápido);
// los de texto recalculan el patrón (más lento), con un pequeño retraso mientras se escribe.
let espera;
function alCambiar(ev) {
  if (ev.target.id.startsWith('cq-')) return;     // la cuadrícula en blanco no depende del diseño
  tocado = true;
  if (ev.target.name === 'letra') {
    if (ev.type !== 'change') return;
    $('fuente').value = ev.target.value;
    // Azulejo (Cinzel) necesita más cuerpo para leerse bien
    if (ev.target.value === 'Cinzel') {
      const fino = document.querySelector('input[name=trazo][value=fino]');
      if (fino.checked) document.querySelector('input[name=trazo][value=relleno]').checked = true;
      if (+$('tamano').value < 30) $('tamano').value = 32;
    }
  }
  if (ev.target.id === 'foto' || ev.target.id === 'recordar-foto') return;
  if (ev.target.id === 'disposicion' && ev.target.value === 'libre' && escena) {
    libre = { foto: { ...escena.F }, texto: { ...escena.T } };
  }
  // Al cambiar entre tela y papel se proponen los ajustes típicos de cada uno
  if (ev.target.id === 'modo' && ev.type === 'change') {
    const papel = ev.target.value === 'papel';
    $('tela').value = papel ? '11' : '14';
    $('tecnica').value = papel ? 'pespunte' : 'cruz';
    $('det-plantilla').open = papel;           // en papel, la plantilla es lo primero que hace falta
  }
  $('ayuda-fuente').hidden = $('fuente').value !== 'Cinzel' && $('firma-fuente').value !== 'Cinzel';
  if (ev.target.hasAttribute('data-comp')) { dibujarComposicion(); return; }
  if (ev.target.hasAttribute('data-dibujo')) { redibujar(); return; }
  clearTimeout(espera); espera = setTimeout(generar, 250);
}
$('form').addEventListener('submit', e => e.preventDefault());
$('form').addEventListener('input', alCambiar);
$('form').addEventListener('change', alCambiar);
let esperaAncho;
window.addEventListener('resize', () => {
  // Si solo cambia el alto en un móvil, es el teclado o la barra del navegador: no se toca nada
  if (window.innerWidth === anchoPantalla && window.innerWidth < 900) return;
  anchoPantalla = window.innerWidth; altoPantalla = window.innerHeight;
  clearTimeout(esperaAncho); esperaAncho = setTimeout(() => { dibujarComposicion(); if (ultimo) dibujarGuia(); }, 150);
});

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
  st.textContent = `@page { size: A4 ${orient === 'vertical' ? 'portrait' : 'landscape'}; margin: 0; }`;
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
  const trozos = trocear(d, maxC, maxF);
  const hojasPatron = trozos.length;
  const total = 3 + hojasPatron;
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
  fila('Tela', `${o.telaNombre.charAt(0).toUpperCase() + o.telaNombre.slice(1)} (${(o.tela / 2.54).toFixed(1).replace('.', ',')} puntadas por cm)`);
  const m = metricas(d, e.cmPunto), dmc = dmcCercano(color);
  fila('Técnica', `${tecnica() === 'pespunte' ? 'Pespunte' : 'Punto de cruz'} sobre ${modo() === 'papel' ? 'papel' : 'tela'} · ${m.hebras} hebra${m.hebras > 1 ? 's' : ''}`);
  fila('Hilo', `${dmc ? `DMC ${dmc.codigo} (${dmc.nombre})` : color.toUpperCase()} · ${m.madejas} madeja${m.madejas > 1 ? 's' : ''} · unos ${fmt(m.totalCm / 100)} m de hebra`, true);
  fila('Puntadas', `${m.puntadas} en ${m.pasos.length} tramos · tiempo estimado ${fmtHoras(m.horas[0])} – ${fmtHoras(m.horas[1])}`);
  fila('Texto bordado', `${d.w - 2 * MARGEN} × ${d.h - 2 * MARGEN} puntadas · ${fmt(e.tw)} × ${fmt(e.th)} cm`);
  if (o.conFoto) fila('Foto impresa', `${fmt(e.fw)} × ${fmt(e.fh)} cm` + (o.borde > 0 ? ` (papel ${fmt(e.pw)} × ${fmt(e.ph)} cm)` : ''));
  fila('Tela visible', `${fmt(e.W)} × ${fmt(e.H)} cm (+5 cm por lado para el bastidor)`);
  if (o.conFoto) fila('Foto', `a ${fmt(e.F.x)} cm del borde izquierdo y ${fmt(e.F.y)} cm del superior`);
  fila('Texto', `a ${fmt(e.T.x)} cm del borde izquierdo y ${fmt(e.T.y)} cm del superior`);
  dl.appendChild(el('h2', null, 'Cómo usarlo'));
  const ol = el('ol');
  for (const t of [
    'En la página siguiente tienes la lista de la compra y el paso a paso.',
    'Los círculos azules del patrón numeran los tramos en el orden sugerido.',
    'Las líneas gruesas van cada 10 cuadros y la numeración continúa entre hojas; las flechas marcan el centro.'
  ]) ol.appendChild(el('li', null, t));
  dl.appendChild(ol);
  res.append(caja, dl);
  h1.appendChild(res);

  // 2. Vista previa del bordado
  const h2 = nuevaHoja('apaisada', 'Vista previa del bordado', det());
  const c2 = el('div', 'hoja-cuerpo');
  const im2 = new Image(); im2.alt = 'Vista previa'; im2.src = $('preview').toDataURL('image/png');
  c2.appendChild(im2); h2.appendChild(c2);

  // 3. Cómo bordarlo: lista de la compra, pasos y orden de tramos (en tres columnas)
  const ht = nuevaHoja('apaisada', 'Cómo bordarlo', det());
  const tut = el('div', 'tut-print');
  construirTutorial(tut, d, e, o, metricas(d, e.cmPunto), true);
  ht.appendChild(tut);

  // 4. Hojas de la cuadrícula
  let n = 0;
  for (const { c0, c1, f0, f1 } of trozos) {
    n++;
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
// Calcula qué se imprime, a qué escala y en cuántas hojas (lo usan el resumen y la impresión)
const ROTULO = 7, SEPARA = 8;      // mm: rótulo de cada plantilla y hueco entre la normal y la de espejo
function planPlantilla() {
  if (!ultimo) return null;
  const { d } = ultimo, o = opcionesComp();
  const e = calcularEscena(d, o);
  const soloTexto = $('pl-contenido').value === 'texto';
  const k = Math.min(4, Math.max(0.25, (+$('pl-escala').value || 100) / 100));
  // Zona a imprimir en mm reales (antes de escalar), con origen en la esquina de la tela visible
  const Z = soloTexto
    ? { x: e.T.x * 10 - 5, y: e.T.y * 10 - 5, w: e.tw * 10 + 10, h: e.th * 10 + 10 }
    : { x: 0, y: 0, w: e.W * 10, h: e.H * 10 };
  const espejo = $('pl-espejo').checked;
  const porCara = or => Math.ceil(Z.w * k / A4[or].w - 1e-6) * Math.ceil(Z.h * k / (A4[or].h - CAB) - 1e-6);
  // La de espejo va debajo de la normal si caben las dos en la hoja; si no, en hojas aparte
  const caben = or => porCara(or) === 1 && 2 * (Z.h * k + ROTULO) + SEPARA <= A4[or].h - CAB + 1e-6;
  const hojas = or => !espejo ? porCara(or) : caben(or) ? 1 : 2 * porCara(or);
  const elegida = $('pl-orient').value;
  const orient = elegida !== 'auto' ? elegida : hojas('vertical') <= hojas('apaisada') ? 'vertical' : 'apaisada';
  const aw = A4[orient].w, ah = A4[orient].h - CAB;
  const nC = Math.ceil(Z.w * k / aw - 1e-6), nF = Math.ceil(Z.h * k / ah - 1e-6);
  return { d, o, e, soloTexto, k, Z, orient, aw, ah, nC, nF, espejo, juntas: espejo && caben(orient), total: nC * nF, hojas: hojas(orient) };
}

// Escala máxima (en % entero) para que la zona quepa en una sola hoja
function escalaUnaHoja() {
  const p = planPlantilla();
  if (!p) return 100;
  const cabe = or => Math.min(A4[or].w / p.Z.w,
    p.espejo ? (A4[or].h - CAB - SEPARA - 2 * ROTULO) / (2 * p.Z.h) : (A4[or].h - CAB) / p.Z.h);
  const or = $('pl-orient').value;
  const f = or === 'auto' ? Math.max(cabe('vertical'), cabe('apaisada')) : cabe(or);
  return Math.max(25, Math.min(400, Math.floor(f * 100)));
}

function pintarResumenPlantilla() {
  const p = planPlantilla(), r = $('pl-resumen');
  if (!p) { r.textContent = ''; return; }
  const { e, k, Z, soloTexto } = p;
  const pct = Math.round(k * 100);
  let t = `Medirá ${fmt(Z.w * k / 10)} × ${fmt(Z.h * k / 10)} cm y ocupará ${p.hojas} ${p.hojas === 1 ? 'hoja' : 'hojas'} A4 en ${p.orient === 'vertical' ? 'vertical' : 'horizontal'}${p.espejo ? ', con la de espejo incluida' : ''}.`;
  if (pct !== 100) {
    if (p.o.conFoto) t += ` Al ${pct} %, imprime también la foto al ${pct} %: ${fmt(e.fw * k)} × ${fmt(e.fh * k)} cm.`;
    if (modo() === 'tela') t += ' Ojo: en tela los agujeros ya no coincidirán con la cuadrícula de la aida; la escala solo tiene sentido en papel.';
  }
  if (soloTexto && p.o.conFoto) {
    const dx = (Z.x / 10 - e.F.x - p.o.borde) * k, dy = (Z.y / 10 - e.F.y - p.o.borde) * k;
    t += ` Para colocarla: la esquina superior izquierda de la línea de puntos va ${fmt(Math.abs(dx))} cm ${dx >= 0 ? 'a la derecha' : 'a la izquierda'} y ${fmt(Math.abs(dy))} cm ${dy >= 0 ? 'por debajo' : 'por encima'} de la esquina superior izquierda de la foto.`;
    // Vista por detrás, la izquierda de la foto queda a la derecha
    if (p.espejo) t += ` La de espejo, con la foto boca abajo: la esquina superior derecha de la línea de puntos va ${fmt(Math.abs(dx))} cm ${dx >= 0 ? 'a la izquierda' : 'a la derecha'} y ${fmt(Math.abs(dy))} cm ${dy >= 0 ? 'por debajo' : 'por encima'} de la esquina superior derecha.`;
  }
  r.textContent = t;
  r.classList.toggle('aviso', pct !== 100 && modo() === 'tela');
}

// ---------- Plantilla para perforar ----------
// Dibuja en SVG (medidas en mm) un punto en cada agujero. A escala 100 % mide lo mismo que
// el bordado; con otra escala se amplía o reduce todo (también hay que imprimir la foto igual).
function imprimirPlantilla() {
  const p = planPlantilla();
  if (!p) return;
  const { d, o, e, soloTexto, k, Z, orient, aw, ah, nC, nF, total, espejo, juntas } = p;
  const mmP = e.cmPunto * 10;                                  // mm por puntada (antes de escalar)
  const X = v => n1(v * k), conLineas = $('pl-lineas').checked;
  const px = c => e.T.x * 10 + c * mmP, py = c => e.T.y * 10 + c * mmP;

  // Agujeros (sin repetir) y, si se quiere, las líneas de cada puntada en gris
  const agujeros = new Set();
  let lineas = '';
  if (tecnica() === 'pespunte') {
    for (const [x1, y1, x2, y2] of d.analisis.segs) {
      agujeros.add(`${x1 - MARGEN},${y1 - MARGEN}`); agujeros.add(`${x2 - MARGEN},${y2 - MARGEN}`);
      lineas += `M${X(px(x1 - MARGEN))} ${X(py(y1 - MARGEN))}L${X(px(x2 - MARGEN))} ${X(py(y2 - MARGEN))}`;
    }
  } else for (let y = MARGEN; y < d.h - MARGEN; y++) for (let x = MARGEN; x < d.w - MARGEN; x++) {
    if (!d.c[y * d.w + x]) continue;
    const cx = x - MARGEN, cy = y - MARGEN;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) agujeros.add(`${cx + a},${cy + b}`);
    lineas += `M${X(px(cx))} ${X(py(cy))}L${X(px(cx + 1))} ${X(py(cy + 1))}M${X(px(cx + 1))} ${X(py(cy))}L${X(px(cx))} ${X(py(cy + 1))}`;
  }
  // Puntos de tamaño fijo en el papel (unos 0,8 mm), escale como escale
  const r = n1(Math.min(0.45, mmP * k * 0.2));
  let puntos = '';
  for (const c of agujeros) {
    const [a, b] = c.split(',').map(Number);
    puntos += `<circle cx="${X(px(a))}" cy="${X(py(b))}" r="${r}"/>`;
  }
  let fondo = '', rotuloFoto = () => '';
  if (!soloTexto) {
    fondo += `<rect x="0" y="0" width="${X(e.W * 10)}" height="${X(e.H * 10)}" fill="none" stroke="#999" stroke-width=".3" stroke-dasharray="3 2"/>`;
    const fx = e.F.x * 10, fy = e.F.y * 10, fw = e.pw * 10, fh = e.ph * 10;
    if (o.conFoto) fondo += `<rect x="${X(fx)}" y="${X(fy)}" width="${X(fw)}" height="${X(fh)}" fill="#f2f2f2" stroke="#666" stroke-width=".3" stroke-dasharray="2 1.5"/>`;
    if (o.conFoto) rotuloFoto = inv => `<text x="${X(inv ? 2 * Z.x + Z.w - fx - fw / 2 : fx + fw / 2)}" y="${X(fy + fh / 2)}" font-size="5" text-anchor="middle" fill="#666" font-family="sans-serif">FOTO ${fmt(e.pw * k)} × ${fmt(e.ph * k)} cm</text>`;
  } else {
    // Solo el texto: un rectángulo de puntos que sirve para recortar y alinear sobre la foto
    fondo += `<rect x="${X(Z.x)}" y="${X(Z.y)}" width="${X(Z.w)}" height="${X(Z.h)}" fill="none" stroke="#999" stroke-width=".3" stroke-dasharray="3 2"/>`;
  }
  const trazos = fondo + (conLineas ? `<path d="${lineas}" stroke="#c8c8c8" stroke-width=".2" fill="none"/>` : '') + `<g fill="#000">${puntos}</g>`;

  const dibujo = trazos + rotuloFoto(false);
  // En espejo: el mismo dibujo volteado de izquierda a derecha dentro de su zona
  const dibujoEspejo = `<g transform="matrix(-1 0 0 1 ${n1((2 * Z.x + Z.w) * k)} 0)">${trazos}</g>` + rotuloFoto(true);

  // Regla de comprobación de 5 cm (siempre a tamaño real)
  let marcas = '';
  for (let i = 0; i <= 50; i += 10) marcas += `<line x1="${i}" y1="0" x2="${i}" y2="3" stroke="#000" stroke-width=".3"/>`;
  const regla = `<svg width="52mm" height="7mm" viewBox="-1 0 52 7"><line x1="0" y1="3" x2="50" y2="3" stroke="#000" stroke-width=".4"/>${marcas}<text x="25" y="6.6" font-size="2.8" text-anchor="middle" font-family="sans-serif">debe medir 5 cm (imprime al 100 %)</text></svg>`;

  const imp = $('impresion');
  imp.innerHTML = '';
  fijarPagina(orient);
  const pct = Math.round(k * 100);
  const zx = Z.x * k, zy = Z.y * k, zw = Z.w * k, zh = Z.h * k;
  // Una cara completa (normal o en espejo), partida en las hojas que haga falta
  const imprimirCara = (dib, titulo) => {
    let n = 0;
    for (let fy = 0; fy < nF; fy++) for (let fx = 0; fx < nC; fx++) {
      n++;
      const x0 = zx + fx * aw, y0 = zy + fy * ah;
      const w = Math.min(aw, zx + zw - x0), h = Math.min(ah, zy + zh - y0);
      const vecinas = [];
      if (fx > 0) vecinas.push(`izquierdo con la hoja ${n - 1}`);
      if (fy > 0) vecinas.push(`superior con la hoja ${n - nC}`);
      const detalle = (total > 1 ? `Hoja ${n} de ${total}` + (vecinas.length ? ` · une el borde ${vecinas.join(' y el ')}` : '') + ' · ' : '')
        + (pct !== 100 ? `escala ${pct} % · ` : '') + (soloTexto ? `recorta por la línea de puntos y colócala sobre ${o.conFoto ? 'la foto' : 'el papel'}` : fraseCorta());
      const hoja = nuevaHoja(orient, titulo, detalle);
      const cab = hoja.querySelector('.hoja-cab');
      const rg = el('div', 'regla'); rg.innerHTML = regla; cab.appendChild(rg);
      const cuerpo = el('div', 'plantilla');
      const corte = total > 1 ? `<rect x="${n1(x0)}" y="${n1(y0)}" width="${n1(w)}" height="${n1(h)}" fill="none" stroke="#000" stroke-width=".25" stroke-dasharray="1 1"/>` : '';
      cuerpo.innerHTML = `<svg width="${n1(w)}mm" height="${n1(h)}mm" viewBox="${n1(x0)} ${n1(y0)} ${n1(w)} ${n1(h)}">${dib}${corte}</svg>`;
      hoja.appendChild(cuerpo);
    }
  };
  const lado = o.conFoto ? 'de la foto' : 'del papel';
  if (juntas) {
    // Las dos en la misma hoja: la normal arriba y la de espejo justo debajo
    const hoja = nuevaHoja(orient, 'Plantilla para perforar', (pct !== 100 ? `escala ${pct} % · ` : '') + (soloTexto ? 'recorta por la línea de puntos la que vayas a usar' : fraseCorta()));
    const rg = el('div', 'regla'); rg.innerHTML = regla; hoja.querySelector('.hoja-cab').appendChild(rg);
    for (const [dib, rotulo] of [[dibujo, `Normal: se coloca por delante ${lado}`], [dibujoEspejo, `En espejo: se coloca por detrás ${lado}`]]) {
      const cuerpo = el('div', 'plantilla');
      cuerpo.innerHTML = `<svg width="${n1(zw)}mm" height="${n1(zh)}mm" viewBox="${n1(zx)} ${n1(zy)} ${n1(zw)} ${n1(zh)}">${dib}</svg>`;
      hoja.append(el('p', 'plantilla-rotulo', rotulo), cuerpo);
    }
  } else {
    imprimirCara(dibujo, 'Plantilla para perforar');
    if (espejo) imprimirCara(dibujoEspejo, `Plantilla en espejo (por detrás ${lado})`);
  }
  lanzarImpresion();
}

for (const id of ['pl-contenido', 'pl-orient', 'pl-escala', 'pl-lineas', 'pl-espejo']) {
  $(id).addEventListener('input', pintarResumenPlantilla);
  $(id).addEventListener('change', () => { pintarResumenPlantilla(); guardarAjustes(); });
}
$('pl-ajustar').addEventListener('click', () => { $('pl-escala').value = escalaUnaHoja(); pintarResumenPlantilla(); });
$('pl-real').addEventListener('click', () => { $('pl-escala').value = 100; pintarResumenPlantilla(); });

// ===================== Cuadrícula en blanco =====================
// Hojas A4 llenas de cuadros, para pintar a mano un diseño propio
const PIE_CUAD = 6;                                             // mm del pie de cada hoja
function planCuadricula() {
  const num = (id, min, max, defecto) => {
    const v = parseFloat($(id).value.replace(',', '.'));
    return Math.min(max, Math.max(min, Number.isFinite(v) ? v : defecto));
  };
  const mm = Math.round(num('cq-mm', 1, 30, 5) * 100) / 100, hojas = Math.round(num('cq-hojas', 1, 50, 1));
  const orient = $('cq-orient').value;
  // Solo cuadros enteros: los que caben en la zona imprimible
  const nx = Math.floor(A4[orient].w / mm + 1e-6), ny = Math.floor((A4[orient].h - PIE_CUAD) / mm + 1e-6);
  return { mm, hojas, orient, nx, ny };
}
function pintarResumenCuadricula() {
  const { mm, hojas, nx, ny } = planCuadricula();
  $('cq-resumen').textContent = `${hojas} ${hojas === 1 ? 'hoja' : 'hojas'} A4 con ${nx} × ${ny} cuadros de ${fmtN(mm)} mm${hojas === 1 ? '' : ' en cada una'}.`;
  $('cq-tela').textContent = `Tamaño real de mi tela (${fmtN(telaActual().mm)} mm)`;
}
function imprimirCuadricula() {
  const { mm, hojas, orient, nx, ny } = planCuadricula();
  const W = nx * mm, H = ny * mm, g = 0.4;                      // g: margen para que no se corte la línea del borde
  // Líneas finas en cada cuadro y gruesas cada 10, igual que en el patrón
  let finas = '', gruesas = '';
  for (let i = 0; i <= nx; i++) { const s = `M${n1(i * mm)} 0V${n1(H)}`; if (i % 10) finas += s; else gruesas += s; }
  for (let j = 0; j <= ny; j++) { const s = `M0 ${n1(j * mm)}H${n1(W)}`; if (j % 10) finas += s; else gruesas += s; }
  const svg = `<svg width="${n1(W + 2 * g)}mm" height="${n1(H + 2 * g)}mm" viewBox="${-g} ${-g} ${n1(W + 2 * g)} ${n1(H + 2 * g)}" fill="none">`
    + `<path d="${finas}" stroke="#a8a8a8" stroke-width=".15"/><path d="${gruesas}M0 0H${n1(W)}V${n1(H)}H0Z" stroke="#555" stroke-width=".35"/></svg>`;
  $('impresion').innerHTML = '';
  fijarPagina(orient);
  for (let k = 0; k < hojas; k++) {
    const hoja = el('section', `hoja ${orient}`), caja = el('div', 'cuadricula');
    caja.innerHTML = svg;
    hoja.append(caja, el('p', 'cuadricula-pie', `Cuadros de ${fmtN(mm)} mm · línea gruesa cada 10 cuadros (${fmtN(mm * 10)} mm) · imprime al 100 %`));
    $('impresion').appendChild(hoja);
  }
  lanzarImpresion();
}
for (const id of ['cq-mm', 'cq-hojas', 'cq-orient']) {
  $(id).addEventListener('input', pintarResumenCuadricula);
  $(id).addEventListener('change', () => { pintarResumenCuadricula(); guardarAjustes(); });
}
$('cq-tela').addEventListener('click', () => { $('cq-mm').value = Math.round(telaActual().mm * 100) / 100; pintarResumenCuadricula(); guardarAjustes(); });
$('det-cuadricula').addEventListener('toggle', pintarResumenCuadricula);   // la tela puede haber cambiado
$('btn-cuadricula').addEventListener('click', imprimirCuadricula);

$('btn-imprimir').addEventListener('click', imprimirPatron);
$('btn-plantilla').addEventListener('click', imprimirPlantilla);

$('btn-dmc').addEventListener('click', () => {
  const c = dmcCercano($('color').value);
  if (!c) return;
  $('color').value = c.hex; tocado = true; redibujar();
});
$('btn-reiniciar-progreso').addEventListener('click', () => {
  progreso.hechas.clear(); guardarProgreso();
  if (ultimo) { dibujarPaginas(ultimo.d, $('color').value); pintarProgreso(ultimo.d); }
});

// ===================== Tela o cuadrícula =====================
// La tela puede ser una aida estándar o una cuadrícula a medida en milímetros
// (para papel perforado a mano o una cuadrícula dibujada por ti).
const AIDAS = [11, 14, 16, 18];
const fmtN = n => String(Math.round(n * 100) / 100).replace('.', ',');
function telaActual() {
  if ($('tela').value === 'mm') {
    const mm = Math.min(10, Math.max(1, +$('tela-mm').value || 2));
    return { count: 25.4 / mm, mm, nombre: `cuadrícula de ${fmtN(mm)} mm`, aida: null };
  }
  const c = +$('tela').value;
  return { count: c, mm: 25.4 / c, nombre: `aida ${c}`, aida: c };
}

// ===================== ¿Cabe en mi espacio? =====================
// Con el espacio disponible calcula el tamaño de cuadro necesario y lo compara con lo
// que se puede bordar con comodidad en tela o en papel.
const LIMITES = {
  tela:  { comodo: 25.4 / 14, posible: 25.4 / 18, extremo: 25.4 / 20 },   // aida 14 · aida 18 · lino 40 sobre 2
  papel: { comodo: 2.3, posible: 2.0, extremo: 1.8 }                       // más junto, el papel se rasga
};

function evaluarEspacio() {
  const cont = $('cabe-resultado');
  cont.innerHTML = '';
  const ancho = +$('esp-ancho').value, alto = +$('esp-alto').value;
  if (!ultimo || !(ancho > 0)) {
    cont.appendChild(el('p', 'ayuda', 'Escribe el ancho del hueco donde quieres bordar el texto (y el alto, si también está limitado).'));
    return;
  }
  const d = ultimo.d, wc = d.w - 2 * MARGEN, hc = d.h - 2 * MARGEN;
  let p = ancho * 10 / wc;                                   // mm por cuadro que harían falta
  if (alto > 0) p = Math.min(p, alto * 10 / hc);
  const papel = modo() === 'papel', L = LIMITES[papel ? 'papel' : 'tela'];
  const t = telaActual();

  const cab = el('p', 'cabe-titular');
  cab.append('Tu texto tiene ', el('strong', null, `${wc} × ${hc} cuadros`),
    `. Para que quepa en ${fmtN(ancho)}${alto > 0 ? ` × ${fmtN(alto)}` : ''} cm, cada cuadro debe medir `,
    el('strong', null, `${fmtN(Math.floor(p * 100) / 100)} mm`), ` (unas ${fmtN(Math.round(25.4 / p * 10) / 10)} puntadas por pulgada).`);
  cont.appendChild(cab);

  // Veredicto
  let nivel, texto;
  if (p >= L.comodo) { nivel = 'ok'; texto = papel ? 'Cabe sin problema: los agujeros quedan lo bastante separados para que el papel aguante.' : 'Cabe sin problema con una aida normal.'; }
  else if (p >= L.posible) { nivel = 'justo'; texto = papel ? 'Cabe, pero justo: usa cartulina gruesa (300 g) y perfora con aguja fina, sin forzar.' : 'Cabe, pero con tela fina (aida 16–18): los agujeros cuestan de ver, mejor con buena luz o lupa.'; }
  else if (p >= L.extremo) { nivel = 'muy'; texto = papel ? 'Muy justo: con agujeros tan juntos el papel se rasga con facilidad. Mira las alternativas de abajo.' : 'Muy fino: necesitarías lino de 40 hilos bordando sobre 2, o una sola hebra. Posible, pero no para empezar.'; }
  else { nivel = 'no'; texto = 'No cabe de forma razonable en cuadrícula. Mira las alternativas de abajo.'; }
  cont.appendChild(el('p', `cabe-veredicto ${nivel}`, texto));

  const acc = el('div', 'acciones');
  const boton = (txt, fn, sec = true) => { const b = el('button', sec ? 'sec' : null, txt); b.type = 'button'; b.addEventListener('click', fn); acc.appendChild(b); };
  // Aida estándar más gruesa que quepa
  const aida = AIDAS.find(a => 25.4 / a <= p + 1e-6);
  if (aida && !papel && t.aida !== aida) boton(`Usar aida ${aida}`, () => { $('tela').value = String(aida); tocado = true; dibujarComposicion(); evaluarEspacio(); }, false);
  // Cuadrícula exacta (redondeada hacia abajo a décimas para no pasarse)
  const exacto = Math.floor(p * 10) / 10;
  if (nivel !== 'no' && exacto >= 1 && (papel || nivel !== 'ok' || !aida)) boton(`Usar cuadrícula exacta de ${fmtN(exacto)} mm`, () => {
    $('tela').value = 'mm'; $('tela-mm').value = exacto; tocado = true; dibujarComposicion(); evaluarEspacio();
  }, !(papel && nivel !== 'no'));
  if (acc.children.length) cont.appendChild(acc);

  // Alternativas cuando no cabe bien
  if (nivel !== 'ok') {
    cont.appendChild(el('h3', null, 'Otras formas de que quepa'));
    const ul = el('ul', 'cabe-alt');
    const alt = (titulo, desc, btnTxt, fn) => {
      const li = el('li');
      li.append(el('strong', null, titulo + '. '), desc);
      if (btnTxt) { const b = el('button', 'enlace', btnTxt); b.type = 'button'; b.addEventListener('click', fn); li.append(' ', b); }
      ul.appendChild(li);
    };
    const tam = +$('tamano').value, f = L.comodo / p;
    const nuevoTam = Math.floor(tam / f);
    if (nuevoTam >= 14 && nuevoTam < tam) {
      alt('Letra más pequeña', `Con tamaño ${nuevoTam} cabría con cuadros de ${fmtN(L.comodo)} mm o más.`, `Bajar a ${nuevoTam}`, () => {
        $('tamano').value = nuevoTam; tocado = true; generar().then(evaluarEspacio);
      });
    } else if (tam > 14) {
      alt('Letra más pequeña', 'Aun con la letra al mínimo legible (14) no llega, pero ayuda.', 'Bajar a 14', () => {
        $('tamano').value = 14; tocado = true; generar().then(evaluarEspacio);
      });
    }
    const n = +$('lineas').value, palabras = ($('frase').value.trim().match(/\S+/g) || []).length;
    if (!$('frase').value.includes('\n') && n < 4 && palabras > n) {
      alt('Más líneas', 'Repartir la frase en más líneas la hace más estrecha (y más alta).', `Probar en ${n + 1} líneas`, () => {
        $('lineas').value = String(n + 1); tocado = true; generar().then(evaluarEspacio);
      });
    }
    if (tecnica() === 'cruz') {
      alt('Pespunte en vez de cruz', 'Una línea de agujero a agujero. Necesita la mitad de agujeros, así que en papel aguanta cuadros más pequeños.', 'Cambiar a pespunte', () => {
        $('tecnica').value = 'pespunte'; tocado = true; redibujar(); evaluarEspacio();
      });
    }
    alt('Bordado libre, sin cuadrícula', `Se dibuja la frase a mano o se calca a ${fmtN(ancho)} cm de ancho y se borda siguiendo la letra con punto atrás, con puntadas de 2–3 mm. No depende de ninguna cuadrícula, así que cabe en cualquier tamaño en el que la letra se lea (unos 8 mm de alto o más para las minúsculas).`,
      'Imprimir plantilla de trazo libre', () => imprimirTrazoLibre(ancho, alto));
    cont.appendChild(ul);
  } else {
    const p2 = el('p', 'ayuda');
    const b = el('button', 'enlace', 'plantilla de trazo libre'); b.type = 'button';
    b.addEventListener('click', () => imprimirTrazoLibre(ancho, alto));
    p2.append('¿Prefieres bordarlo a mano alzada, sin cuadrícula? Imprime la ', b, ' a ese tamaño.');
    cont.appendChild(p2);
  }
}
for (const id of ['esp-ancho', 'esp-alto']) $(id).addEventListener('input', evaluarEspacio);

// ---------- Plantilla de trazo libre: la frase a tamaño real, para calcar y bordar siguiendo la letra ----------
function imprimirTrazoLibre(anchoCm, altoCm) {
  if (!ultimo) return;
  const { lineas, o, firma } = ultimo;
  const mide = (txt, fuente) => { ctxT.font = `100px "${fuente}"`; return ctxT.measureText(txt).width / 100; };
  // Medidas en "unidades de tamaño de letra" para calcular la escala que llena el ancho
  const relF = firma ? firma.tam / o.tam : 0;
  const anchos = lineas.map(l => mide(l, o.fuente));
  const anchoFirma = firma ? mide(firma.texto, firma.fuente) * relF : 0;
  const anchoU = Math.max(...anchos, anchoFirma);
  const altoU = lineas.length * 1.25 + (firma ? relF * 1.35 : 0);
  let F = anchoCm * 10 / anchoU;                                   // tamaño de letra en mm
  if (altoCm > 0) F = Math.min(F, altoCm * 10 / altoU);
  const W = anchoU * F, H = altoU * F + F * 0.35;
  // Orientación y límite de la hoja
  const orient = W > A4.vertical.w ? 'apaisada' : 'vertical';
  const aw = A4[orient].w, ah = A4[orient].h - CAB - 22;
  const k = Math.min(1, aw / W, ah / H);
  const color = '#d9d9d9', borde = '#6f6f6f';
  const xPara = (w, alin) => alin === 'izq' ? 0 : alin === 'der' ? W - w : (W - w) / 2;
  const peso = f => f === 'Cinzel' ? ' font-weight="600"' : '';
  let svg = '';
  lineas.forEach((l, i) => {
    const y = F * (1 + i * 1.25);
    svg += `<text x="${n1(xPara(anchos[i] * F, o.alin))}" y="${n1(y)}" font-family="${o.fuente}"${peso(o.fuente)} font-size="${n1(F)}" fill="${color}" stroke="${borde}" stroke-width=".18"></text>`;
  });
  if (firma) {
    const Ff = F * relF, y = F * (lineas.length * 1.25) + Ff * 1.1;
    svg += `<text x="${n1(xPara(anchoFirma * F, firma.alin))}" y="${n1(y)}" font-family="${firma.fuente}"${peso(firma.fuente)} font-size="${n1(Ff)}" fill="${color}" stroke="${borde}" stroke-width=".18"></text>`;
  }
  const imp = $('impresion');
  imp.innerHTML = '';
  fijarPagina(orient);
  const hoja = nuevaHoja(orient, 'Plantilla de trazo libre', `${fmtN(Math.round(W * k) / 10)} × ${fmtN(Math.round(H * k) / 10)} cm · imprime al 100 %`);
  let marcas = '';
  for (let i = 0; i <= 50; i += 10) marcas += `<line x1="${i}" y1="0" x2="${i}" y2="3" stroke="#000" stroke-width=".3"/>`;
  const rg = el('div', 'regla');
  rg.innerHTML = `<svg width="52mm" height="7mm" viewBox="-1 0 52 7"><line x1="0" y1="3" x2="50" y2="3" stroke="#000" stroke-width=".4"/>${marcas}<text x="25" y="6.6" font-size="2.8" text-anchor="middle" font-family="sans-serif">debe medir 5 cm (imprime al 100 %)</text></svg>`;
  hoja.querySelector('.hoja-cab').appendChild(rg);
  const cuerpo = el('div', 'plantilla');
  cuerpo.innerHTML = `<svg width="${n1(W * k)}mm" height="${n1(H * k)}mm" viewBox="0 0 ${n1(W)} ${n1(H)}">${svg}</svg>`;
  // El texto se pone con textContent: la frase es de la usuaria y no debe interpretarse como código
  const textos = cuerpo.querySelectorAll('text');
  lineas.forEach((l, i) => { textos[i].textContent = l; });
  if (firma) textos[lineas.length].textContent = firma.texto;
  hoja.appendChild(cuerpo);
  const nota = el('p', 'nota-trazo');
  nota.textContent = (k < 1 ? `Aviso: a ${fmtN(anchoCm)} cm no cabe en un A4, así que se ha reducido al ${Math.round(k * 100)} %. ` : '')
    + 'Cómo usarla: calca la frase sobre la tela (al trasluz de una ventana, con rotulador borrable) o pon la hoja encima del papel o la foto. '
    + 'Borda con punto atrás siguiendo el centro de cada trazo, con puntadas de 2–3 mm; en las curvas, más cortas. '
    + 'En papel, perfora primero cada 2–3 mm a lo largo del trazo.';
  hoja.appendChild(nota);
  lanzarImpresion();
}

// ===================== Mis diseños =====================
// Cada diseño guarda los ajustes, las posiciones de la composición y una miniatura en
// localStorage. La foto (si se pide) va aparte en IndexedDB, que admite mucho más espacio.
const fotosGuardadas = {
  _db: null,
  abrir() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((ok, mal) => {
      try {
        const r = indexedDB.open('puntodecruz', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('fotos');
        r.onsuccess = () => { this._db = r.result; ok(r.result); };
        r.onerror = () => mal(r.error);
      } catch (e) { mal(e); }
    });
  },
  async _op(modoTx, fn) {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction('fotos', modoTx), req = fn(tx.objectStore('fotos'));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = () => mal(tx.error);
    });
  },
  poner(id, url) { return this._op('readwrite', st => st.put(url, id)); },
  leer(id) { return this._op('readonly', st => st.get(id)); },
  quitar(id) { return this._op('readwrite', st => st.delete(id)).catch(() => {}); },
  borrarTodo() {
    if (this._db) { this._db.close(); this._db = null; }
    return new Promise(ok => {
      try { const r = indexedDB.deleteDatabase('puntodecruz'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }
      catch { ok(); }
    });
  }
};

const leerDisenos = () => almacen.leer('pc-disenos', []);

function miniatura() {
  const o = opcionesComp(), e = calcularEscena(ultimo?.d || null, o);
  const ppcm = 220 / e.W;
  const c = document.createElement('canvas');
  c.width = 220; c.height = Math.max(1, Math.round(e.H * ppcm));
  pintarEscena(c.getContext('2d'), e, ultimo?.d || null, o, ppcm, false);
  return c.toDataURL('image/jpeg', 0.7);
}
function avisoDisenos(t, error) {
  const p = $('disenos-aviso');
  p.textContent = t; p.classList.toggle('aviso', !!error);
}

async function guardarDiseno(idExistente) {
  if (!ultimo) return;
  const lista = leerDisenos();
  const previo = idExistente ? lista.find(x => x.id === idExistente) : null;
  const nombre = previo ? previo.nombre
    : ($('diseno-nombre').value.trim() || (ultimo.o.texto || 'Diseño').replace(/\s+/g, ' ').trim().slice(0, 40));
  const conFoto = !!foto.url && $('con-foto').checked && $('diseno-foto').checked;
  const reg = {
    id: previo ? previo.id : Date.now().toString(36),
    nombre, fecha: new Date().toISOString(),
    ajustes: leerAjustes(), libre: JSON.parse(JSON.stringify(libre)),
    mini: miniatura(), conFoto
  };
  let error = false;
  if (conFoto) {
    try { await fotosGuardadas.poner(reg.id, foto.url); }
    catch { reg.conFoto = false; error = true; avisoDisenos('No se ha podido guardar la foto en este navegador; el diseño se guarda sin ella.', true); }
  } else if (previo && previo.conFoto) fotosGuardadas.quitar(reg.id);
  if (!almacen.escribir('pc-disenos', [reg, ...lista.filter(x => x.id !== reg.id)])) {
    avisoDisenos('Este navegador no deja guardar datos: el diseño solo durará mientras no cierres la página.', true);
  } else if (!error) {
    avisoDisenos(previo ? `«${nombre}» actualizado.` : `«${nombre}» guardado.`);
  }
  $('diseno-nombre').value = '';
  pintarDisenos();
}

async function abrirDiseno(id, conPdf) {
  const reg = leerDisenos().find(x => x.id === id);
  if (!reg) return;
  aplicarAjustes(reg.ajustes);
  if (reg.libre) libre = JSON.parse(JSON.stringify(reg.libre));
  // Si se guardó con foto, se recupera; si no, se mantiene la foto que haya ahora
  if (reg.conFoto) {
    try {
      const url = await fotosGuardadas.leer(id);
      if (url) await prepararFoto(url);
    } catch { avisoDisenos('No se ha podido recuperar la foto de este diseño.', true); }
  }
  tocado = true;
  $('ayuda-fuente').hidden = $('fuente').value !== 'Cinzel' && $('firma-fuente').value !== 'Cinzel';
  await generar();
  guardarAjustes();
  avisoDisenos(`Abierto «${reg.nombre}».`);
  if (conPdf) imprimirPatron();
  else { $('det-disenos').open = false; irAPaso(1); }
}

function borrarDiseno(id) {
  almacen.escribir('pc-disenos', leerDisenos().filter(x => x.id !== id));
  fotosGuardadas.quitar(id);
  pintarDisenos();
}

// Botón que pide una segunda pulsación en 4 segundos para confirmar (sin ventanas emergentes)
function botonConfirmar(texto, accion) {
  const b = el('button', 'sec', texto); b.type = 'button';
  let t = null;
  b.addEventListener('click', () => {
    if (!t) { b.textContent = '¿Seguro? Pulsa otra vez'; t = setTimeout(() => { b.textContent = texto; t = null; }, 4000); return; }
    clearTimeout(t); t = null; b.textContent = texto; accion();
  });
  return b;
}

function pintarDisenos() {
  const lista = leerDisenos(), ul = $('disenos-lista');
  ul.innerHTML = '';
  $('det-disenos').hidden = !lista.length;
  $('disenos-cuenta').textContent = lista.length;
  for (const reg of lista) {
    const li = el('li', 'diseno');
    const img = new Image(); img.src = reg.mini; img.alt = ''; img.className = 'diseno-mini';
    const info = el('div', 'diseno-info');
    const f = new Date(reg.fecha);
    info.append(el('strong', null, reg.nombre),
      el('span', 'ayuda', `${f.toLocaleDateString('es-ES')} ${f.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${reg.ajustes.fuente} · ${reg.conFoto ? 'con foto' : 'sin foto'}`));
    const acc = el('div', 'acciones');
    const abrir = el('button', null, 'Abrir'); abrir.type = 'button';
    abrir.addEventListener('click', () => abrirDiseno(reg.id, false));
    const pdf = el('button', 'sec', 'Abrir y sacar PDF'); pdf.type = 'button';
    pdf.addEventListener('click', () => abrirDiseno(reg.id, true));
    acc.append(abrir, pdf,
      botonConfirmar('Guardar lo actual aquí', () => guardarDiseno(reg.id)),
      botonConfirmar('Borrar', () => borrarDiseno(reg.id)));
    info.appendChild(acc);
    li.append(img, info);
    ul.appendChild(li);
  }
}
$('btn-guardar-diseno').addEventListener('click', () => guardarDiseno(null));
$('diseno-nombre').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); guardarDiseno(null); } });
pintarDisenos();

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
  for (const k of ['pc-ajustes', 'pc-libre', 'pc-foto', 'pc-recordar-foto', 'pc-progreso', 'pc-disenos']) almacen.borrar(k);
  fotosGuardadas.borrarTodo().finally(() => location.reload());
});

// ===================== Los tres pasos =====================
function irAPaso(n) {
  pasoActual = n;
  $('principal').dataset.paso = n;
  for (const k of [1, 2, 3]) $('paso-' + k).hidden = k !== n;
  for (const b of document.querySelectorAll('.pasos-nav [data-ir]')) {
    if (+b.dataset.ir === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  }
  if (n !== 3) pararReproduccion();
  // El ancho disponible cambia con el paso: se redibuja lo que depende de él
  dibujarComposicion();
  if (n === 3 && ultimo) dibujarGuia();
  $('titulo-' + n).focus({ preventScroll: true });
  if ($('principal').getBoundingClientRect().top < 0) $('principal').scrollIntoView({ block: 'start' });
}
for (const b of document.querySelectorAll('[data-ir]')) b.addEventListener('click', () => irAPaso(+b.dataset.ir));

for (const b of document.querySelectorAll('[data-ejemplo]')) b.addEventListener('click', () => {
  const x = EJEMPLOS[b.dataset.ejemplo];
  for (const [id, v] of Object.entries(x.campos)) $(id).value = v;
  $('con-foto').checked = x.conFoto;
  document.querySelector(`input[name=trazo][value=${x.trazo}]`).checked = true;
  $('ayuda-fuente').hidden = x.campos.fuente !== 'Cinzel';
  marcarLetra();
  tocado = true;
  generar();
});

// ===================== Arranque =====================
cargarAjustes();
$('det-plantilla').open = modo() === 'papel';
$('ayuda-fuente').hidden = $('fuente').value !== 'Cinzel' && $('firma-fuente').value !== 'Cinzel';
// La foto solo se recupera si se pidió recordarla; si quedó de una versión anterior, se borra
const recordar = almacen.leer('pc-recordar-foto', false) === true;
$('recordar-foto').checked = recordar;
if (!recordar) almacen.borrar('pc-foto');
const fotoGuardada = recordar ? almacen.leer('pc-foto', null) : null;
(fotoGuardada ? prepararFoto(fotoGuardada).catch(() => {}) : Promise.resolve()).then(generar);
}
