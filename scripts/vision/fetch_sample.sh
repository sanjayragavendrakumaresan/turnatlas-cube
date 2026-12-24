#!/usr/bin/env bash
# Download the labelled real solve used for evaluation into research-data/ (git-ignored).
# Video: CC BY-SA 4.0, (c) 2026 Manas. Labels come from the AGPL-3.0 cubed-core
# repository and are used for evaluation only; neither file is committed here.
set -euo pipefail
out="${1:-research-data/gtd1}"
mkdir -p "$out"
base=https://github.com/KingBobJoeIV/cubed-core/releases/download/v1.0.0
curl -fSL -o "$out/clip.mp4" "$base/gtD1s_decoder-demo-clip_f3919-f9722.mp4"
curl -fSL -o "$out/truth.json" https://raw.githubusercontent.com/KingBobJoeIV/cubed-core/7a10a554c40f81eeb444683fdd164b54b81143ba/apps/lab-web/public/demo/gtd1/ble-ground-truth.json
( cd "$out" && sha256sum -c - <<'SUMS'
7329c9b3c46007f618b043a61ee00b34c56c74aa22b8a803270c6ea4c9013776  clip.mp4
8b26129ba8f24929705433f8b8579b2d56fd840b19fb48d05f38c56f8295eec3  truth.json
SUMS
)
