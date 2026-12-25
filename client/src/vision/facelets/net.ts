/**
 * Minimal inference for the sticker network trained by scripts/vision/train.
 * Plain TypeScript: no runtime dependency, same results in browser and Node.
 * Tensors are height x width x channels, row-major.
 */
import { canonicalBasis } from "./segment";
import type { Point, RgbaImage, StickerQuad } from "./types";

interface Tensor { h: number; w: number; c: number; data: Float32Array }
type Layer =
  | { type: "depthwise"; in: number; stride: number; dilation: number; kernel: Float32Array }
  | { type: "conv"; size: number; in: number; out: number; stride: number; relu: boolean; kernel: Float32Array; bias: Float32Array };

export interface StickerNet { stride: number; vectorScale: number; layers: Layer[] }

/** Detection threshold, chosen on development-half real frames. */
export const NET_THRESHOLD = 0.25;
/** Sticker centre spacing relative to the edge length the network predicts. */
export const NET_PITCH = 1.05;

export function parseStickerNet(buffer: ArrayBuffer): StickerNet {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength)));
  if (header.version !== 1) throw new Error("Unsupported sticker model version.");
  let offset = 4 + headerLength;
  const take = (length: number) => {
    const values = new Float32Array(buffer.slice(offset, offset + length * 4));
    if (values.length !== length) throw new Error("Sticker model file is truncated.");
    offset += length * 4;
    return values;
  };
  const layers: Layer[] = header.layers.map((spec: Record<string, never>) => {
    const layer = spec as unknown as Layer;
    if (layer.type === "depthwise") return { ...layer, kernel: take(9 * layer.in) };
    return { ...layer, kernel: take(layer.size * layer.size * layer.in * layer.out), bias: take(layer.out) };
  });
  return { stride: header.stride, vectorScale: header.vectorScale, layers };
}

function depthwise(input: Tensor, layer: Extract<Layer, { type: "depthwise" }>): Tensor {
  const { stride, dilation, kernel } = layer;
  const pad = stride === 2 ? 1 : dilation;
  const h = stride === 2 ? Math.floor((input.h - 1) / 2) + 1 : input.h;
  const w = stride === 2 ? Math.floor((input.w - 1) / 2) + 1 : input.w;
  const c = input.c;
  const data = new Float32Array(h * w * c);
  for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
    const weights = kernel.subarray((ky * 3 + kx) * c, (ky * 3 + kx + 1) * c);
    const dy = ky * dilation - pad;
    const dx = kx * dilation - pad;
    for (let y = 0; y < h; y++) {
      const sy = y * stride + dy;
      if (sy < 0 || sy >= input.h) continue;
      for (let x = 0; x < w; x++) {
        const sx = x * stride + dx;
        if (sx < 0 || sx >= input.w) continue;
        const from = (sy * input.w + sx) * c;
        const to = (y * w + x) * c;
        for (let k = 0; k < c; k++) data[to + k] += input.data[from + k] * weights[k];
      }
    }
  }
  return { h, w, c, data };
}

function convolve(input: Tensor, layer: Extract<Layer, { type: "conv" }>): Tensor {
  const { size, stride, out, kernel, bias, relu } = layer;
  const pad = size === 3 ? 1 : 0;
  const h = stride === 2 ? Math.floor((input.h - 1) / 2) + 1 : input.h;
  const w = stride === 2 ? Math.floor((input.w - 1) / 2) + 1 : input.w;
  const c = input.c;
  const data = new Float32Array(h * w * out);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const to = (y * w + x) * out;
    for (let o = 0; o < out; o++) data[to + o] = bias[o];
    for (let ky = 0; ky < size; ky++) {
      const sy = y * stride + ky - pad;
      if (sy < 0 || sy >= input.h) continue;
      for (let kx = 0; kx < size; kx++) {
        const sx = x * stride + kx - pad;
        if (sx < 0 || sx >= input.w) continue;
        const from = (sy * input.w + sx) * c;
        const base = (ky * size + kx) * c * out;
        for (let k = 0; k < c; k++) {
          const value = input.data[from + k];
          if (value === 0) continue;
          const row = base + k * out;
          for (let o = 0; o < out; o++) data[to + o] += value * kernel[row + o];
        }
      }
    }
    if (relu) for (let o = 0; o < out; o++) if (data[to + o] < 0) data[to + o] = 0;
  }
  return { h, w, c: out, data };
}

export function runLayers(net: StickerNet, input: Tensor): Tensor {
  return net.layers.reduce((tensor, layer) => layer.type === "depthwise" ? depthwise(tensor, layer) : convolve(tensor, layer), input);
}

/** Half-resolution, normalised network input from an analysis frame. */
export function toInput(image: RgbaImage): Tensor {
  const h = image.height >> 1;
  const w = image.width >> 1;
  const data = new Float32Array(h * w * 3);
  const row = image.width * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * 2 * image.width + x * 2) * 4;
    for (let k = 0; k < 3; k++) {
      const sum = image.data[p + k] + image.data[p + 4 + k] + image.data[p + row + k] + image.data[p + row + 4 + k];
      data[(y * w + x) * 3 + k] = sum / 4 / 127.5 - 1;
    }
  }
  return { h, w, c: 3, data };
}

function meanColor(image: RgbaImage, center: Point, u: Point, v: Point): [number, number, number] {
  const sum = [0, 0, 0];
  let count = 0;
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const x = Math.round(center.x + (u.x * a + v.x * b) * 0.1);
    const y = Math.round(center.y + (u.y * a + v.y * b) * 0.1);
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    for (let k = 0; k < 3; k++) sum[k] += image.data[(y * image.width + x) * 4 + k];
    count++;
  }
  return sum.map(value => value / Math.max(1, count)) as [number, number, number];
}

/** Stickers predicted by the network, in analysis-frame pixels. */
export function detectStickerQuads(net: StickerNet, image: RgbaImage, threshold = NET_THRESHOLD): StickerQuad[] {
  const out = runLayers(net, toInput(image));
  const score = (x: number, y: number) => 1 / (1 + Math.exp(-out.data[(y * out.w + x) * out.c]));
  const quads: StickerQuad[] = [];
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const value = score(x, y);
    if (value < threshold) continue;
    let peak = true;
    for (let dy = -1; dy <= 1 && peak; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= out.w || ny >= out.h) continue;
      const other = score(nx, ny);
      if (other > value || (other === value && (dy < 0 || (dy === 0 && dx < 0)))) { peak = false; break; }
    }
    if (!peak) continue;
    const at = (y * out.w + x) * out.c;
    const scale = 2 * net.vectorScale;
    const center = { x: (x + out.data[at + 1] + 0.5) * net.stride * 2, y: (y + out.data[at + 2] + 0.5) * net.stride * 2 };
    const { u, v } = canonicalBasis(
      { x: out.data[at + 3] * scale, y: out.data[at + 4] * scale },
      { x: out.data[at + 5] * scale, y: out.data[at + 6] * scale });
    const area = Math.abs(u.x * v.y - u.y * v.x);
    if (area < 100) continue;
    const corner = (a: number, b: number) => ({ x: center.x + (u.x * a + v.x * b) / 2, y: center.y + (u.y * a + v.y * b) / 2 });
    quads.push({ center, u, v, area, corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], rgb: meanColor(image, center, u, v) });
  }
  return quads;
}
