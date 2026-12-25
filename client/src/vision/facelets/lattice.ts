import { fitHomography, project } from "./homography";
import { TUNING } from "./segment";
import type { FaceCell, FaceGrid, Point, RgbaImage, StickerQuad } from "./types";

interface Hypothesis {
  members: Array<{ index: number; column: number; row: number }>;
  homography: number[];
  residual: number;
}

const angleCos = (a: Point, b: Point) => Math.abs(a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || 1);

function hypothesisFrom(quads: StickerQuad[], seed: number, used: Set<number>, spacing: number): Hypothesis | null {
  const { u, v, center, area } = quads[seed];
  const det = u.x * v.y - u.y * v.x;
  if (!det) return null;
  // Same-face candidates: similar size and similar edge directions.
  const found: Array<{ index: number; i: number; j: number }> = [];
  quads.forEach((quad, index) => {
    if (used.has(index) || quad.area / area > 2 || area / quad.area > 2) return;
    if (index !== seed && (angleCos(u, quad.u) < TUNING.similar || angleCos(v, quad.v) < TUNING.similar)) return;
    const dx = quad.center.x - center.x;
    const dy = quad.center.y - center.y;
    const a = (dx * v.y - dy * v.x) / det / spacing;
    const b = (u.x * dy - u.y * dx) / det / spacing;
    const i = Math.round(a);
    const j = Math.round(b);
    if (Math.abs(i) > 2 || Math.abs(j) > 2 || Math.abs(a - i) > TUNING.tolerance || Math.abs(b - j) > TUNING.tolerance) return;
    found.push({ index, i, j });
  });

  // Choose the 3x3 window holding the most stickers.
  let best: typeof found = [];
  let origin = { i: 0, j: 0 };
  for (let i0 = -2; i0 <= 0; i0++) for (let j0 = -2; j0 <= 0; j0++) {
    const byCell = new Map<string, typeof found[number]>();
    for (const item of found) {
      if (item.i < i0 || item.i > i0 + 2 || item.j < j0 || item.j > j0 + 2) continue;
      byCell.set(`${item.i},${item.j}`, item);
    }
    const members = [...byCell.values()];
    // The window is only determined when stickers reach both of its far edges.
    const spans = members.length >= 4 &&
      Math.max(...members.map(m => m.i)) - Math.min(...members.map(m => m.i)) === 2 &&
      Math.max(...members.map(m => m.j)) - Math.min(...members.map(m => m.j)) === 2;
    if (spans && members.length > best.length) { best = members; origin = { i: i0, j: j0 }; }
  }
  if (best.length < 4) return null;

  const members = best.map(item => ({ index: item.index, column: item.i - origin.i, row: item.j - origin.j }));
  const source = members.map(m => ({ x: m.column, y: m.row }));
  const homography = fitHomography(source, members.map(m => quads[m.index].center));
  if (!homography) return null;
  const pitch = Math.sqrt(area) * spacing;
  const residual = Math.sqrt(members.reduce((sum, m) => {
    const p = project(homography, m.column, m.row);
    const c = quads[m.index].center;
    return sum + (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
  }, 0) / members.length) / pitch;
  if (residual > TUNING.residual) return null;
  return { members, homography, residual };
}

function sampleCell(image: RgbaImage, homography: number[], column: number, row: number): Omit<FaceCell, "supported"> {
  const channels: number[][] = [[], [], []];
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const p = project(homography, column + a * 0.085, row + b * 0.085);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    for (let c = 0; c < 3; c++) channels[c].push(image.data[(y * image.width + x) * 4 + c]);
  }
  const count = channels[0].length;
  const median = channels.map(values => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0) as [number, number, number];
  let close = 0;
  for (let i = 0; i < count; i++) {
    if (Math.hypot(channels[0][i] - median[0], channels[1][i] - median[1], channels[2][i] - median[2]) < 60) close++;
  }
  return { center: project(homography, column, row), rgb: median, purity: count < 30 ? 0 : close / count };
}

/** Fit up to three 3x3 face grids to the segmented stickers, strongest first. */
export function fitFaceGrids(image: RgbaImage, quads: StickerQuad[], spacing = TUNING.pitch): FaceGrid[] {
  const used = new Set<number>();
  const faces: FaceGrid[] = [];
  while (faces.length < 3) {
    let best: Hypothesis | null = null;
    for (let seed = 0; seed < quads.length; seed++) {
      if (used.has(seed)) continue;
      const candidate = hypothesisFrom(quads, seed, used, spacing);
      if (candidate && (!best || candidate.members.length - candidate.residual * 4 > best.members.length - best.residual * 4)) best = candidate;
    }
    if (!best) break;
    const { homography, members, residual } = best;
    members.forEach(m => used.add(m.index));
    const cells: FaceCell[] = [];
    for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
      cells.push({ ...sampleCell(image, homography, column, row), supported: members.some(m => m.column === column && m.row === row) });
    }
    faces.push({
      cells,
      corners: [[-0.5, -0.5], [2.5, -0.5], [2.5, 2.5], [-0.5, 2.5]].map(([x, y]) => project(homography, x, y)),
      support: members.length,
      residual,
      homography,
    });
    // Stickers already covered by this face cannot seed another one.
    quads.forEach((quad, index) => {
      if (cells.some(cell => Math.hypot(cell.center.x - quad.center.x, cell.center.y - quad.center.y) < Math.sqrt(quad.area) * 0.5)) used.add(index);
    });
  }
  return faces;
}

