import { segmentationClass } from "./color";
import type { Point, RgbaImage, StickerQuad } from "./types";

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

export function convexHull(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function polygonArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - a.y * b.x;
  }
  return Math.abs(area) / 2;
}

/** Reduce a convex polygon to four vertices by repeatedly dropping the least significant one. */
function toQuad(hull: Point[]): Point[] | null {
  const points = [...hull];
  while (points.length > 4) {
    let best = 0;
    let bestArea = Infinity;
    for (let i = 0; i < points.length; i++) {
      const area = Math.abs(cross(points[(i + points.length - 1) % points.length], points[i], points[(i + 1) % points.length]));
      if (area < bestArea) { bestArea = area; best = i; }
    }
    points.splice(best, 1);
  }
  return points.length === 4 ? points : null;
}

/** Order edge vectors so that u points mostly right and v mostly down, with positive handedness. */
export function canonicalBasis(a: Point, b: Point): { u: Point; v: Point } {
  const options: Array<[Point, Point]> = [];
  for (const [p, q] of [[a, b], [b, a]]) {
    for (const sp of [1, -1]) for (const sq of [1, -1]) {
      const u = { x: p.x * sp, y: p.y * sp };
      const v = { x: q.x * sq, y: q.y * sq };
      if (u.x * v.y - u.y * v.x > 0) options.push([u, v]);
    }
  }
  const score = ([u, v]: [Point, Point]) => u.x / Math.hypot(u.x, u.y) + v.y / Math.hypot(v.x, v.y);
  const [u, v] = options.sort((x, y) => score(y) - score(x))[0] ?? [a, b];
  return { u, v };
}

/** Find compact, convex, roughly quadrilateral colour regions bounded by edges. */
export const TUNING = { edges: [10, 16, 26, 40], solidity: 0.77, quadFill: 0.72, pitch: 1.26, tolerance: 0.32, residual: 0.1, similar: 0.9 };

function quadsAtThreshold(image: RgbaImage, edgeThreshold: number): StickerQuad[] {
  const { width, height, data } = image;
  const total = width * height;
  const labels = new Uint8Array(total);
  for (let p = 0; p < total; p++) labels[p] = segmentationClass(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);

  // Barrier pixels keep same-coloured neighbouring stickers apart.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!labels[p]) continue;
      let gradient = 0;
      for (let c = 0; c < 3; c++) {
        gradient = Math.max(gradient,
          Math.abs(data[(p + 1) * 4 + c] - data[(p - 1) * 4 + c]),
          Math.abs(data[(p + width) * 4 + c] - data[(p - width) * 4 + c]));
      }
      if (gradient > edgeThreshold * 2) labels[p] = 0;
    }
  }

  const minArea = total * 0.0006;
  const maxArea = total * 0.03;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const quads: StickerQuad[] = [];

  for (let seed = 0; seed < total; seed++) {
    const label = labels[seed];
    if (!label || visited[seed]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    visited[seed] = 1;
    const boundary: Point[] = [];
    let sx = 0, sy = 0, r = 0, g = 0, b = 0;
    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;
      sx += x; sy += y; r += data[p * 4]; g += data[p * 4 + 1]; b += data[p * 4 + 2];
      let edge = false;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const n = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || labels[n] !== label) { edge = true; continue; }
        if (!visited[n]) { visited[n] = 1; queue[tail++] = n; }
      }
      if (edge) boundary.push({ x, y });
    }
    if (tail < minArea || tail > maxArea) continue;
    const hull = convexHull(boundary);
    const hullArea = polygonArea(hull);
    if (hullArea <= 0 || tail / hullArea < TUNING.solidity) continue;
    const corners = toQuad(hull);
    if (!corners || polygonArea(corners) / hullArea < TUNING.quadFill) continue;
    const edgeA = { x: (corners[1].x - corners[0].x + corners[2].x - corners[3].x) / 2, y: (corners[1].y - corners[0].y + corners[2].y - corners[3].y) / 2 };
    const edgeB = { x: (corners[3].x - corners[0].x + corners[2].x - corners[1].x) / 2, y: (corners[3].y - corners[0].y + corners[2].y - corners[1].y) / 2 };
    const la = Math.hypot(edgeA.x, edgeA.y);
    const lb = Math.hypot(edgeB.x, edgeB.y);
    const sine = Math.abs(edgeA.x * edgeB.y - edgeA.y * edgeB.x) / (la * lb || 1);
    if (la < 6 || lb < 6 || la / lb > 3 || lb / la > 3 || sine < 0.5) continue;
    quads.push({
      center: { x: sx / tail, y: sy / tail },
      ...canonicalBasis(edgeA, edgeB),
      area: hullArea,
      corners,
      rgb: [r / tail, g / tail, b / tail],
    });
  }
  return quads;
}

/**
 * Union of quads found at several edge thresholds. No single threshold separates
 * touching stickers under both glare and shadow. Overlaps keep the larger quad.
 */
export function segmentStickerQuads(image: RgbaImage): StickerQuad[] {
  const merged: StickerQuad[] = [];
  const all = TUNING.edges.flatMap(threshold => quadsAtThreshold(image, threshold)).sort((a, b) => b.area - a.area);
  for (const quad of all) {
    const duplicate = merged.some(other =>
      Math.hypot(other.center.x - quad.center.x, other.center.y - quad.center.y) < 0.55 * Math.sqrt(Math.min(other.area, quad.area)));
    if (!duplicate) merged.push(quad);
  }
  return merged;
}
