import { classifyColor, type Palette } from "../facelets/color";
import type { FaceGrid } from "../facelets/types";
import type { FaceObservation } from "./decoder";

/** Turn a detected grid into a decoder observation, or null if its centre is unreadable. */
export function observeFace(grid: FaceGrid, palette: Palette): FaceObservation | null {
  const cells = grid.cells.map(cell => classifyColor(cell.rgb, cell.purity, palette));
  const center = cells[4];
  if (!center || Math.max(...center) < 0.7) return null;
  return { center: center.indexOf(Math.max(...center)), cells };
}
