// Gera os ícones PNG do Monetts (logo "M" roxo, igual ao brand-mark do app)
// durante o build, usando só a biblioteca padrão do Node. Os PNGs gerados
// ficam em public/ e não vão para o Git (ver .gitignore).
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(outDir, { recursive: true });

// Letra M desenhada como polígono num quadrado de 100x100.
const M = [[27,73],[27,27],[37.5,27],[50,48],[62.5,27],[73,27],[73,73],[62.5,73],[62.5,43],[50,62],[37.5,43],[37.5,73]];
const inPolygon = (x, y, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const TOP = [169, 155, 220];    // #a99bdc
const BOTTOM = [117, 98, 181];  // #7562b5

// Renderiza com supersampling 2x para bordas suaves.
// radius: canto arredondado em % do tamanho (0 = quadrado cheio).
// mScale: escala da letra (menor no maskable, para caber na zona segura).
function render(size, { radius = 0.30, mScale = 1 } = {}) {
  const SS = 2, big = size * SS;
  const acc = new Float64Array(size * size * 4);
  const r = radius * 100;
  const poly = M.map(([x, y]) => [50 + (x - 50) * mScale, 50 + (y - 50) * mScale]);
  for (let by = 0; by < big; by++) {
    for (let bx = 0; bx < big; bx++) {
      const x = ((bx + 0.5) / big) * 100, y = ((by + 0.5) / big) * 100;
      // distância ao retângulo arredondado (SDF) para o alfa dos cantos
      const qx = Math.abs(x - 50) - (50 - r), qy = Math.abs(y - 50) - (50 - r);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      if (d > 0) continue;
      const t = Math.min(1, Math.max(0, (x * 0.57 + y * 0.82) / 139));
      let [cr, cg, cb] = TOP.map((c, i) => c + (BOTTOM[i] - c) * t);
      if (inPolygon(x, y, poly)) [cr, cg, cb] = [255, 255, 255];
      const o = (Math.floor(by / SS) * size + Math.floor(bx / SS)) * 4;
      acc[o] += cr; acc[o + 1] += cg; acc[o + 2] += cb; acc[o + 3] += 255;
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < acc.length; i++) rgba[i] = Math.round(acc[i] / (SS * SS));
  return rgba;
}

// --- Codificador PNG mínimo (RGBA, sem filtro, zlib do Node) ---
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const icons = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['icon-maskable-512.png', 512, { radius: 0, mScale: 0.78 }],
  ['apple-touch-icon.png', 180, { radius: 0 }],
];
for (const [name, size, opts] of icons) {
  writeFileSync(join(outDir, name), encodePng(size, render(size, opts)));
  console.log('ícone gerado:', name);
}
