/* Shapes on a flat map. Plain arithmetic, so the Worker can use the projection too. */
export type Point = [number, number];
export type Ring = Point[];
export type Project = (lon: number, lat: number) => Point;

/** An equal-area cone: two parallels, the longitude that points up, the latitude at the middle, then scale and position. */
export type Cone = [p0: number, p1: number, lon: number, lat: number, k: number, x: number, y: number];
const rad = (d: number) => (d * Math.PI) / 180;
export function cone([p0, p1, lon0, lat0, k, tx, ty]: Cone): Project {
  const s0 = Math.sin(rad(p0)), n = (s0 + Math.sin(rad(p1))) / 2, c = 1 + s0 * (2 * n - s0), r0 = Math.sqrt(c) / n;
  const raw = (l: number, p: number): Point => { const r = Math.sqrt(c - 2 * n * Math.sin(p)) / n; return [r * Math.sin(l * n), r0 - r * Math.cos(l * n)]; };
  const [, middle] = raw(0, rad(lat0));
  return (lon, lat) => { const [x, y] = raw(rad(((lon - lon0 + 540) % 360) - 180), rad(lat)); return [tx + k * x, ty - k * (y - middle)]; };
}

export interface Topology { arcs: number[][][]; transform: { scale: Point; translate: Point }; objects: Record<string, { geometries: Shape[] }> }
export interface Shape { type: string; id: string; arcs: unknown; properties: { name: string } }

export function decode({ arcs, transform: { scale: [a, b], translate: [c, d] } }: Topology): Ring[] {
  return arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]): Point => [(x += dx) * a + c, (y += dy) * b + d]); });
}

/** Drop the point that makes the smallest triangle until every triangle is at least `least`. Shared borders stay shared, because each arc is thinned once. */
export function thin(points: Ring, least: number): Ring {
  const p = points.slice(), area = (a: Point, b: Point, c: Point) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  while (p.length > 3) {
    let small = Infinity, at = -1;
    for (let i = 1; i < p.length - 1; i++) { const s = area(p[i - 1], p[i], p[i + 1]); if (s < small) { small = s; at = i; } }
    if (small >= least) break;
    p.splice(at, 1);
  }
  return p;
}

export function rings(shape: Shape, arcs: Ring[]): Ring[] {
  const polygons = (shape.type === 'Polygon' ? [shape.arcs] : shape.arcs ?? []) as number[][][];
  return polygons.flatMap((polygon) => polygon.map((ring) => ring.flatMap((i, n) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; return n ? a.slice(1) : a; })));
}

const size = (r: Ring) => Math.abs(r.reduce((sum, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return sum + x * v - u * y; }, 0) / 2);

/** An SVG path with one decimal. Islands smaller than `least` are left out, but never the largest piece. */
export function path(shape: Ring[], least = 0): string {
  const big = Math.max(...shape.map(size)), say = (v: number) => String(v / 10).replace(/^(-?)0\./, '$1.');
  return shape.filter((r) => size(r) >= least || size(r) === big).map((r) => {
    let px = 0, py = 0, out = '';
    r.forEach(([x, y], i) => {
      const X = Math.round(x * 10), Y = Math.round(y * 10);
      if (!i) out = `M${say(X)} ${say(Y)}l`;
      else if (X !== px || Y !== py) { const a = say(X - px), b = say(Y - py); out += (out.endsWith('l') || a[0] === '-' ? '' : ' ') + a + (b[0] === '-' ? '' : ' ') + b; }
      [px, py] = [X, Y];
    });
    return `${out}z`;
  }).join('');
}

export function inside(shape: Ring[], [x, y]: Point): boolean {
  let within = false;
  for (const r of shape) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [u, v] = r[j]; if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) within = !within; }
  return within;
}

export function bounds(shape: Ring[]): [number, number, number, number] {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of shape) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}

export function miles(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLon - aLon) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
}
