/* A small painter for pictures that are drawn when somebody asks for them: letters, bars, and a PNG at the end. No
   fonts, no browser and no library, because the Worker runs it. The build uses it for the states. */
import letters from './letters.json';

export type Face = keyof typeof letters;
export type Color = [number, number, number];
type Glyph = [width: number, path: string];
const FACES = letters as unknown as Record<Face, Record<string, Glyph>>, UNITS = 1000;
/** A letter the fonts here don't have is written without its accent, or left out. */
const glyph = (face: Face, c: string): Glyph | undefined => FACES[face][c] ?? FACES[face][c.normalize('NFKD')[0]];
export const chars = (s: string) => [...s.normalize('NFC').replace(/'/g, '’')];
/** Large letters stand a little closer. */
const track = (face: Face) => (face === 'text' || face === 'strong' ? 0 : -0.024);
export const wide = (text: string, face: Face, size: number) => chars(text).reduce((n, c) => n + ((glyph(face, c)?.[0] ?? 0) / UNITS + track(face)) * size, 0);

const steps = new Map<string, (string | number)[][]>();
const parse = (path: string) => steps.get(path) ?? steps.set(path, [...path.matchAll(/([MLQCZ])([^MLQCZ]*)/g)].map((m) => [m[1], ...(m[2] ? m[2].split(' ').map(Number) : [])])).get(path)!;

/** Every color has 16 strengths over the ground, so the whole picture is one byte for each point. */
const STRENGTHS = 16;
export class Canvas {
  readonly dots: Uint8Array;
  private readonly inks: Color[] = [];
  constructor(readonly width: number, readonly height: number, readonly ground: Color) { this.dots = new Uint8Array(width * height); }
  private ink(color: Color): number {
    let i = this.inks.findIndex((c) => c.join() === color.join());
    if (i < 0) i = this.inks.push(color) - 1;
    return i * STRENGTHS;
  }
  rect(x: number, y: number, w: number, h: number, color: Color) {
    const full = this.ink(color) + STRENGTHS - 1, x0 = Math.max(0, Math.round(x)), x1 = Math.min(this.width, Math.round(x + w));
    for (let r = Math.max(0, Math.round(y)); r < Math.min(this.height, Math.round(y + h)); r++) this.dots.fill(full, r * this.width + x0, r * this.width + x1);
  }
  /** Writes one line and gives back where it ends. `y` is the line the letters stand on. */
  text(text: string, x: number, y: number, face: Face, size: number, color: Color): number {
    for (const c of chars(text)) { const g = glyph(face, c); if (!g) continue; if (g[1]) this.fill(g[1], x, y, size / UNITS, this.ink(color)); x += (g[0] / UNITS + track(face)) * size; }
    return x;
  }
  /** Fills an outline with soft edges: how much of each point it covers is added up along the row. */
  private fill(path: string, x0: number, y0: number, k: number, ink: number) {
    const lines: [number, number, number, number][] = [];
    let x = 0, y = 0, sx = 0, sy = 0;
    const X = (v: number) => x0 + v * k, Y = (v: number) => y0 - v * k, to = (a: number, b: number) => { lines.push([x, y, a, b]); x = a; y = b; };
    for (const [step, ...v] of parse(path) as [string, ...number[]][]) {
      if (step === 'M') { x = sx = X(v[0]); y = sy = Y(v[1]); }
      else if (step === 'L') to(X(v[0]), Y(v[1]));
      else if (step === 'Z') to(sx, sy);
      else {
        const p = [x, y, ...v.map((n, i) => (i % 2 ? Y(n) : X(n)))], far = Math.hypot(p[p.length - 2] - x, p[p.length - 1] - y), n = Math.max(2, Math.min(24, Math.ceil(Math.sqrt(far) * 1.6)));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          if (step === 'Q') to(u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5]);
          else to(u ** 3 * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t ** 3 * p[6], u ** 3 * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t ** 3 * p[7]);
        }
      }
    }
    if (!lines.length) return;
    const left = Math.floor(Math.min(...lines.map((l) => Math.min(l[0], l[2])))) - 1, top = Math.floor(Math.min(...lines.map((l) => Math.min(l[1], l[3])))), w = Math.ceil(Math.max(...lines.map((l) => Math.max(l[0], l[2])))) - left + 3, h = Math.ceil(Math.max(...lines.map((l) => Math.max(l[1], l[3])))) - top + 1;
    const sum = new Float32Array(w * h);
    for (let [ax, ay, bx, by] of lines) {
      if (ay === by) continue;
      const way = ay < by ? 1 : -1;
      if (way < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
      const slope = (bx - ax) / (by - ay);
      for (let r = Math.floor(ay); r < by; r++) {
        const y1 = Math.max(ay, r), y2 = Math.min(by, r + 1), d = (y2 - y1) * way, xa = ax + (y1 - ay) * slope - left, xb = ax + (y2 - ay) * slope - left, lo = Math.min(xa, xb), hi = Math.max(xa, xb), first = Math.floor(lo), end = Math.ceil(hi), at = (r - top) * w + first;
        if (end <= first + 1) { const m = (lo + hi) / 2 - first; sum[at] += d - d * m; sum[at + 1] += d * m; continue; }
        /* The edge crosses several points of the row, and each gets the share the edge leaves it. */
        const s = 1 / (hi - lo), from = lo - first, a0 = 0.5 * s * (1 - from) ** 2, over = hi - end + 1, am = 0.5 * s * over * over, n = end - first;
        sum[at] += d * a0;
        if (n === 2) sum[at + 1] += d * (1 - a0 - am);
        else {
          const a1 = s * (1.5 - from);
          sum[at + 1] += d * (a1 - a0);
          for (let q = 2; q < n - 1; q++) sum[at + q] += d * s;
          sum[at + n - 1] += d * (1 - (a1 + (n - 3) * s) - am);
        }
        sum[at + n] += d * am;
      }
    }
    for (let r = 0; r < h; r++) for (let c = 0, a = 0; c < w; c++) {
      a += sum[r * w + c];
      const px = left + c, py = top + r, strength = Math.round(Math.min(1, Math.abs(a)) * (STRENGTHS - 1));
      if (strength && px >= 0 && px < this.width && py >= 0 && py < this.height) this.dots[py * this.width + px] = ink + strength;
    }
  }

  /** The finished file. `deflate` is zlib's, which Node and the Worker both have. */
  png(deflate: (data: Uint8Array) => Uint8Array): Uint8Array {
    const { width, height, dots, inks, ground } = this, rows = new Uint8Array((width + 1) * height), colors = new Uint8Array(3 * STRENGTHS * Math.max(1, inks.length));
    for (let r = 0; r < height; r++) rows.set(dots.subarray(r * width, (r + 1) * width), r * (width + 1) + 1);
    (inks.length ? inks : [ground]).forEach((ink, i) => { for (let s = 0; s < STRENGTHS; s++) for (let c = 0; c < 3; c++) colors[(i * STRENGTHS + s) * 3 + c] = Math.round(ground[c] + ((ink[c] - ground[c]) * s) / (STRENGTHS - 1)); });
    const head = new Uint8Array(13), v = new DataView(head.buffer);
    v.setUint32(0, width); v.setUint32(4, height); head[8] = 8; head[9] = 3;
    return join([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('PLTE', colors), chunk('IDAT', deflate(rows)), chunk('IEND', new Uint8Array())]);
  }
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) crc = TABLE[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  v.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return out;
}
function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
