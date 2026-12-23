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
  // Keep colour classes separate: a binary mask joins touching stickers of
  // different colours into one component, which is then rejected as oversized.
  const mask = new Uint8Array(pixelCount);
  const colorLabels: Record<StickerColorCandidate, number> = {
    red: 1, orange: 2, yellow: 3, green: 4, blue: 5,
  };
  const hueCos = new Float32Array(pixelCount);
  const hueSin = new Float32Array(pixelCount);

  for (let pixel = 0, offset = 0; pixel < pixelCount; pixel++, offset += 4) {
    const [hue, saturation, value] = rgbToHsv(data[offset], data[offset + 1], data[offset + 2]);
    const color = colorForHue(hue);
    if (saturation < 0.28 || value < 0.16 || !color) continue;
    mask[pixel] = colorLabels[color];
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
          if (mask[neighbor] === mask[current] && !visited[neighbor]) {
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
    const maxComponentWidth = Math.max(52, Math.round(width * 0.22));
    const maxComponentHeight = Math.max(52, Math.round(height * 0.16));
    const maxComponentArea = Math.max(900, Math.round(pixelCount * 0.018));
    if (component.count < 10 || component.count > maxComponentArea || boxWidth < 3 || boxHeight < 3 ||
        boxWidth > maxComponentWidth || boxHeight > maxComponentHeight ||
        aspect < 0.3 || aspect > 3.2 || fill < 0.12) continue;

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
 * Groups nearby sticker-like colour patches into a conservative cube proposal.
 *
 * The previous implementation used a fixed 0.19-frame neighbour radius. At
 * 480x853 that joined objects more than 160px apart, so hands, clothing and
 * background patches could win simply by producing more colour components.
 * Neighbour distance is now tied to the observed patch size, clusters are
 * bounded, and a temporal prior prevents the ROI jumping to a distant object.
 *
 * This remains a coarse ROI proposal, not a cube/face/move detector.
 */
export function detectCubeRegion(
  candidates: StickerCandidate[],
  previousRegion?: CubeRegionCandidate | null,
): CubeRegionCandidate | null {
  if (candidates.length < 4) return null;
  const eligible = candidates.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => {
    const aspect = candidate.width / Math.max(candidate.height, 1e-6);
    const area = candidate.width * candidate.height;
    return aspect >= 0.55 && aspect <= 1.8 && area <= 0.014 && candidate.confidence >= 0.45;
  });
  if (eligible.length < 4) return null;

  const distanceLimit = (a: StickerCandidate, b: StickerCandidate) => {
    const aSize = Math.max(a.width, a.height);
    const bSize = Math.max(b.width, b.height);
    return Math.max(0.035, Math.min(0.085, Math.max(aSize, bSize) * 2.8));
  };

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
        if (Math.hypot(cx - nx, cy - ny) <= distanceLimit(current, next.candidate)) {
          visited.add(next.index);
          cluster.push(next);
        }
      }
    }
    if (cluster.length >= 4) clusters.push(cluster);
  }
  if (!clusters.length) return null;

  const describe = (cluster: typeof clusters[number]) => {
    const left = Math.min(...cluster.map(item => item.candidate.x));
    const top = Math.min(...cluster.map(item => item.candidate.y));
    const right = Math.max(...cluster.map(item => item.candidate.x + item.candidate.width));
    const bottom = Math.max(...cluster.map(item => item.candidate.y + item.candidate.height));
    const width = right - left;
    const height = bottom - top;
    const colors = new Set(cluster.map(item => item.candidate.color)).size;
    const area = width * height;
    const centerX = left + width / 2;
    const centerY = top + height / 2;
    return { left, top, right, bottom, width, height, colors, area, centerX, centerY };
  };

  const plausible = clusters.map(cluster => ({ cluster, bounds: describe(cluster) }))
    .filter(({ cluster, bounds }) =>
      bounds.width >= 0.055 && bounds.height >= 0.055 &&
      bounds.width <= 0.34 && bounds.height <= 0.34 &&
      bounds.area <= 0.095 &&
      bounds.width / Math.max(bounds.height, 1e-6) >= 0.45 &&
      bounds.width / Math.max(bounds.height, 1e-6) <= 2.2 &&
      bounds.colors >= 2 &&
      cluster.length <= 18
    );
  if (!plausible.length) return null;

  const previousCenter = previousRegion
    ? { x: previousRegion.x + previousRegion.width / 2, y: previousRegion.y + previousRegion.height / 2 }
    : null;

  const ranked = plausible.map(item => {
    const { cluster, bounds } = item;
    const meanConfidence = cluster.reduce((sum, entry) => sum + entry.candidate.confidence, 0) / cluster.length;
    const colourScore = Math.min(1, (bounds.colors - 1) / 3);
    const countScore = Math.min(1, cluster.length / 9);
    const compactScore = Math.max(0, 1 - Math.abs(bounds.area - 0.035) / 0.095);
    const continuityDistance = previousCenter
      ? Math.hypot(bounds.centerX - previousCenter.x, bounds.centerY - previousCenter.y)
      : 0;
    const continuityScore = previousCenter ? Math.max(0, 1 - continuityDistance / 0.18) : 0.5;
    return { ...item, continuityDistance, score:
      countScore * 0.32 + colourScore * 0.28 + meanConfidence * 0.18 +
      compactScore * 0.12 + continuityScore * 0.10
    };
  }).filter(item => !previousCenter || item.continuityDistance <= 0.18)
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  if (!best || best.score < 0.48) return null;

  const padding = 0.018;
  const left = Math.max(0, best.bounds.left - padding);
  const top = Math.max(0, best.bounds.top - padding);
  const right = Math.min(1, best.bounds.right + padding);
  const bottom = Math.min(1, best.bounds.bottom + padding);
  return {
    x: left, y: top, width: right - left, height: bottom - top,
    confidence: Math.round(Math.min(0.9, best.score) * 100) / 100,
    candidateIndices: best.cluster.map(item => item.index),
  };
}
