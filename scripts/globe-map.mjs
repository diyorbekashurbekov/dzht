// Глобустың картасын бір рет жасайды: public/globe.png
// Әр пиксель — жағалауға дейінгі қашықтық (128 — жағалау, одан үлкені — құрлық). Сонда кез келген өлшемде жиегі анық шығады.
// Қажет: npm i --no-save world-atlas topojson-client playwright
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { feature } from "topojson-client";

const W = 1024, H = 512, K = 4, SPREAD = 14; // SPREAD — соңғы пиксельмен
const topo = JSON.parse(readFileSync("node_modules/world-atlas/land-50m.json", "utf8"));
const polys = feature(topo, topo.objects.land).features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates));

const browser = await chromium.launch();
const page = await browser.newPage();
const bits = await page.evaluate(
  ({ polys, w, h }) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff";
    for (const rings of polys) {
      // 180° меридианды кесіп өтетін жағалау үзілмесін: бойлықты жалғастырып, картаны үш рет қатар саламыз.
      const open = rings.map((ring) => {
        let shift = 0;
        const out = ring.map(([lon, lat], i) => {
          if (i) {
            const d = lon - ring[i - 1][0];
            if (d > 180) shift -= 360;
            else if (d < -180) shift += 360;
          }
          return [lon + shift, lat];
        });
        // Полюсті айналып өтетін құрлық (Антарктида): полюске дейін жабамыз.
        if (Math.abs(out.at(-1)[0] - out[0][0]) > 180) out.push([out.at(-1)[0], -90], [out[0][0], -90]);
        return out;
      });
      // Алдымен құрлық, сосын оның ішіндегі теңіздер (мысалы, Каспий) ойылады.
      open.forEach((ring, n) => {
        g.globalCompositeOperation = n ? "destination-out" : "source-over";
        for (const turn of [-360, 0, 360]) {
          g.beginPath();
          ring.forEach(([lon, lat], i) => g[i ? "lineTo" : "moveTo"](((lon + turn + 180) / 360) * w, ((90 - lat) / 180) * h));
          g.fill();
        }
      });
    }
    const d = g.getImageData(0, 0, w, h).data;
    let s = "";
    for (let i = 3; i < d.length; i += 4) s += d[i] > 127 ? "1" : "0";
    return s;
  },
  { polys, w: W * K, h: H * K },
);
await browser.close();

// Евклид қашықтығы (Felzenszwalb), ені бойынша айналмалы: 180° меридианда тігіс болмайды.
const w = W * K, h = H * K, pad = 128, PW = w + pad * 2;
const INF = 1e9;
function edt1(f, n) {
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
  return d;
}
function edt(isSeed) {
  const g = new Float64Array(PW * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < PW; x++) g[y * PW + x] = isSeed(y, (x - pad + w) % w) ? 0 : 1e7;
  const col = new Float64Array(h);
  for (let x = 0; x < PW; x++) {
    for (let y = 0; y < h; y++) col[y] = g[y * PW + x];
    const d = edt1(col, h);
    for (let y = 0; y < h; y++) g[y * PW + x] = d[y];
  }
  for (let y = 0; y < h; y++) g.set(edt1(g.slice(y * PW, (y + 1) * PW), PW), y * PW);
  return g;
}
const land = (y, x) => bits.charCodeAt(y * w + x) === 49;
const toLand = edt(land), toSea = edt((y, x) => !land(y, x));
const raw = Buffer.alloc((W + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W + 1)] = 0;
  for (let x = 0; x < W; x++) {
    let sum = 0;
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) {
      const p = (y * K + j) * PW + pad + x * K + i;
      sum += Math.sqrt(toSea[p]) - Math.sqrt(toLand[p]);
    }
    const d = sum / (K * K) / K;
    raw[y * (W + 1) + 1 + x] = Math.max(0, Math.min(255, Math.round(128 + (d / SPREAD) * 127)));
  }
}
// PNG, 8 бит сұр. Әр жолға Up сүзгісі: файл кішірек болады.
for (let y = H - 1; y > 0; y--) {
  raw[y * (W + 1)] = 2;
  for (let x = 1; x <= W; x++) raw[y * (W + 1) + x] = (raw[y * (W + 1) + x] - raw[(y - 1) * (W + 1) + x]) & 255;
}
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8); o.writeUInt32BE(d.length, 0); o.writeUInt32BE(crc(b), 4); return Buffer.concat([o.subarray(0, 4), b, o.subarray(4)]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8;
writeFileSync("public/globe.png", Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
