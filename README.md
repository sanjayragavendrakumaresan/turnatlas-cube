# turnatlas-cube
Open-source browser-based Rubik’s Cube video solve reconstruction and move-by-move replay.

## Current prototype

The browser-only prototype reads a short local video, looks for 3×3 faces and sticker colours, and, if you enter the scramble, suggests the first turns for you to check. It also supports manual move labels and 3D replay.

**Automatic reconstruction does not work yet.** On the one labelled recording it was measured on, it got through 5 of 91 quarter turns before losing track, and no held-out video has been evaluated. See [the evaluation](docs/reconstruction-evaluation.md). Clips stay in the browser; do not commit private footage.

## Run locally

Requirements: Node.js and pnpm 10.18.0.

```sh
pnpm install --frozen-lockfile
pnpm dev:static
```

Checks: `pnpm check`, `pnpm test`, and `pnpm build:static`.

Contributions are welcome, especially reproducible datasets with consent/licensing provenance, cube pose and move recognition, and evaluation. Keep source/model/dataset/dependency terms distinct; original project source is MIT licensed (see `LICENSE`).
