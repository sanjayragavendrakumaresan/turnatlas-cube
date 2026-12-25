"""Write TensorFlow reference outputs for the TypeScript inference test.

Usage: python3 parity.py <checkpoint-dir> <frame.png> <out.json>
"""
import json
import sys

import cv2
import numpy as np

from train import build

model = build()
model.load_weights(f"{sys.argv[1]}/model.weights.h5")
rgb = cv2.imread(sys.argv[2])[:, :, ::-1].astype(np.float32)
h, w = rgb.shape[0] // 2, rgb.shape[1] // 2
half = rgb[: h * 2, : w * 2].reshape(h, 2, w, 2, 3).mean(axis=(1, 3))
out = model(half[None] / 127.5 - 1, training=False).numpy()[0]
# Every location with a plausible score, plus a coarse regular sample.
cells = sorted({(int(y), int(x)) for y, x in zip(*np.where(out[..., 0] > -2))} |
               {(y, x) for y in range(0, out.shape[0], 9) for x in range(0, out.shape[1], 7)})
json.dump({"height": out.shape[0], "width": out.shape[1],
           "cells": [[y, x, *[round(float(v), 5) for v in out[y, x]]] for y, x in cells]}, open(sys.argv[3], "w"))
