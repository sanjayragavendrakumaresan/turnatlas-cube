export type StickerColorCandidate = "red" | "orange" | "yellow" | "green" | "blue";

export interface StickerCandidate {
  x: number;
  y: number;
  width: number;
  height: number;
  color: StickerColorCandidate;
  confidence: number;
}

export interface CubeRegionCandidate {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  candidateIndices: number[];
}

export interface StickerFrameObservation {
  timeSeconds: number;
  candidates: StickerCandidate[];
  cubeRegion?: CubeRegionCandidate | null;
}

interface Component {
  left: number;
  top: number;
  right: number;
  bottom: number;
  count: number;
  hueX: number;
  hueY: number;
}

/** Convert RGB channels in [0,255] to HSV hue in degrees and normalized S/V. */
function rgbToHsv(red: number, green: number, blue: number): [number, number, number] {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;
  return [hue, max === 0 ? 0 : delta / max, max];
}

function colorForHue(hue: number): StickerColorCandidate | null {
  if (hue < 15 || hue >= 345) return "red";
  if (hue < 42) return "orange";
  if (hue < 72) return "yellow";
  if (hue >= 78 && hue < 170) return "green";
  if (hue >= 185 && hue < 265) return "blue";
  return null;
}

/**
 * Finds compact, saturated colour regions that may be cube stickers.
 * These are proposals only: this function does not infer a face grid or a move.
 */
export function detectStickerCandidates(image: ImageData): StickerCandidate[] {
  const { width, height, data } = image;
  if (width < 8 || height < 8 || data.length !== width * height * 4) return [];

  const pixelCount = width * height;
  const mask = new Uint8Array(pixelCount);
  const hueCos = new Float32Array(pixelCount);
  const hueSin = new Float32Array(pixelCount);

  for (let pixel = 0, offset = 0; pixel < pixelCount; pixel++, offset += 4) {
    const [hue, saturation, value] = rgbToHsv(data[offset], data[offset + 1], data[offset + 2]);
    if (saturation < 0.38 || value < 0.2 || !colorForHue(hue)) continue;
    mask[pixel] = 1;
    const radians = hue * Math.PI / 180;
    hueCos[pixel] = Math.cos(radians);
    hueSin[pixel] = Math.sin(radians);
  }

  const visited = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  const candidates: StickerCandidate[] = [];
  for (let seed = 0; seed < pixelCount; seed++) {
    if (!mask[seed] || visited[seed]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    visited[seed] = 1;
    const component: Component = {
      left: seed % width, right: seed % width,
      top: Math.floor(seed / width), bottom: Math.floor(seed / width),
      count: 0, hueX: 0, hueY: 0,
    };

    while (head < tail) {
      const current = queue[head++];
      const x = current % width;
      const y = Math.floor(current / width);
      component.count++;
      component.left = Math.min(component.left, x);
      component.right = Math.max(component.right, x);
      component.top = Math.min(component.top, y);
      component.bottom = Math.max(component.bottom, y);
      component.hueX += hueCos[current];
      component.hueY += hueSin[current];

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const neighbor = ny * width + nx;
          if (mask[neighbor] && !visited[neighbor]) {
            visited[neighbor] = 1;
            queue[tail++] = neighbor;
          }
        }
      }
    }

    const boxWidth = component.right - component.left + 1;
    const boxHeight = component.bottom - component.top + 1;
    const boxArea = boxWidth * boxHeight;
    const aspect = boxWidth / boxHeight;
    const fill = component.count / boxArea;
    if (component.count < 18 || component.count > 900 || boxWidth < 4 || boxHeight < 4 ||
        boxWidth > 52 || boxHeight > 52 || aspect < 0.42 || aspect > 2.35 || fill < 0.2) continue;

    let hue = Math.atan2(component.hueY, component.hueX) * 180 / Math.PI;
    if (hue < 0) hue += 360;
    const color = colorForHue(hue);
    if (!color) continue;
    const compactness = Math.min(1, fill / 0.72);
    const sizeScore = Math.min(1, component.count / 90);
    candidates.push({
      x: component.left / width,
      y: component.top / height,
      width: boxWidth / width,
      height: boxHeight / height,
      color,
      confidence: Math.round((0.35 + compactness * 0.4 + sizeScore * 0.25) * 100) / 100,
    });
  }
  return candidates.sort((a, b) => b.confidence - a.confidence).slice(0, 48);
}

/**
 * Groups similarly sized, nearby colour patches into a provisional cube ROI.
 * This is deliberately not a face detector: it only narrows the region that
 * later geometric face/grid detection should inspect.
 */
export function detectCubeRegion(candidates: StickerCandidate[]): CubeRegionCandidate | null {
  if (candidates.length < 4) return null;
  const eligible = candidates.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => {
    const aspect = candidate.width / Math.max(candidate.height, 1e-6);
    const area = candidate.width * candidate.height;
    return aspect >= 0.55 && aspect <= 1.8 && area <= 0.014 && candidate.confidence >= 0.45;
  });
  if (eligible.length < 4) return null;

  const visited = new Set<number>();
  const clusters: Array<Array<{ candidate: StickerCandidate; index: number }>> = [];
  for (const seed of eligible) {
    if (visited.has(seed.index)) continue;
    const cluster = [seed];
    visited.add(seed.index);
    for (let cursor = 0; cursor < cluster.length; cursor++) {
      const current = cluster[cursor].candidate;
      const cx = current.x + current.width / 2;
      const cy = current.y + current.height / 2;
      for (const next of eligible) {
        if (visited.has(next.index)) continue;
        const nx = next.candidate.x + next.candidate.width / 2;
        const ny = next.candidate.y + next.candidate.height / 2;
        if (Math.hypot(cx - nx, cy - ny) <= 0.19) {
          visited.add(next.index);
          cluster.push(next);
        }
      }
    }
    if (cluster.length >= 4) clusters.push(cluster);
  }
  if (!clusters.length) return null;

  const score = (cluster: typeof clusters[number]) => {
    const colors = new Set(cluster.map(item => item.candidate.color)).size;
    const left = Math.min(...cluster.map(item => item.candidate.x));
    const top = Math.min(...cluster.map(item => item.candidate.y));
    const right = Math.max(...cluster.map(item => item.candidate.x + item.candidate.width));
    const bottom = Math.max(...cluster.map(item => item.candidate.y + item.candidate.height));
    const area = (right - left) * (bottom - top);
    return cluster.length + colors * 0.35 - area * 2;
  };
  const best = clusters.sort((a, b) => score(b) - score(a))[0];
  const left = Math.max(0, Math.min(...best.map(item => item.candidate.x)) - 0.025);
  const top = Math.max(0, Math.min(...best.map(item => item.candidate.y)) - 0.025);
  const right = Math.min(1, Math.max(...best.map(item => item.candidate.x + item.candidate.width)) + 0.025);
  const bottom = Math.min(1, Math.max(...best.map(item => item.candidate.y + item.candidate.height)) + 0.025);
  const colors = new Set(best.map(item => item.candidate.color)).size;
  return {
    x: left, y: top, width: right - left, height: bottom - top,
    confidence: Math.round(Math.min(0.95, 0.35 + best.length * 0.055 + colors * 0.035) * 100) / 100,
    candidateIndices: best.map(item => item.index),
  };
}
