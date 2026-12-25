"""Train the sticker detector on rendered cubes only, then export plain weights.

Usage: python3 train.py <output-dir> [steps]
If <output-dir>/model.weights.h5 exists, training resumes from it.
No real photographs, videos or labels are read.
"""
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import tensorflow as tf

from render import SIZE, sample

STRIDE = 4
GRID = SIZE // STRIDE
VECTOR_SCALE = 32.0  # input pixels
CHANNELS = [16, 32, 48]
DILATIONS = [1, 2, 3, 4, 1, 1]


def targets(labels):
    heat = np.zeros((GRID, GRID), np.float32)
    reg = np.zeros((GRID, GRID, 6), np.float32)  # offset xy, u xy, v xy
    mask = np.zeros((GRID, GRID), np.float32)
    ys, xs = np.mgrid[0:GRID, 0:GRID]
    for cx, cy, ux, uy, vx, vy in labels:
        gx, gy = cx / STRIDE - 0.5, cy / STRIDE - 0.5
        ix, iy = int(round(gx)), int(round(gy))
        if not (0 <= ix < GRID and 0 <= iy < GRID):
            continue
        heat = np.maximum(heat, np.exp(-((xs - ix) ** 2 + (ys - iy) ** 2) / (2 * 0.8 ** 2)))
        for y in range(max(0, iy - 1), min(GRID, iy + 2)):
            for x in range(max(0, ix - 1), min(GRID, ix + 2)):
                reg[y, x] = (gx - x, gy - y, ux / VECTOR_SCALE, uy / VECTOR_SCALE, vx / VECTOR_SCALE, vy / VECTOR_SCALE)
                mask[y, x] = 1.0 if (x == ix and y == iy) else max(mask[y, x], 0.35)
    return heat, reg, mask


def make(seed):
    img, labels = sample(np.random.default_rng(seed))
    return (img, *targets(labels))


def build():
    inputs = tf.keras.Input((None, None, 3))
    x = tf.keras.layers.ZeroPadding2D(1)(inputs)
    x = tf.keras.layers.Conv2D(CHANNELS[0], 3, strides=2, use_bias=False)(x)
    x = tf.keras.layers.ReLU()(tf.keras.layers.BatchNormalization()(x))

    def separable(x, channels, stride=1, dilation=1):
        if stride == 2:
            x = tf.keras.layers.ZeroPadding2D(1)(x)
        x = tf.keras.layers.DepthwiseConv2D(3, strides=stride, dilation_rate=dilation, padding="valid" if stride == 2 else "same", use_bias=False)(x)
        x = tf.keras.layers.Conv2D(channels, 1, use_bias=False)(x)
        return tf.keras.layers.ReLU()(tf.keras.layers.BatchNormalization()(x))

    x = separable(x, CHANNELS[1], stride=2)
    for dilation in DILATIONS:
        x = separable(x, CHANNELS[2], dilation=dilation)
    bias = np.zeros(7, np.float32)
    bias[0] = -4.0
    outputs = tf.keras.layers.Conv2D(7, 1, bias_initializer=tf.keras.initializers.Constant(bias))(x)
    return tf.keras.Model(inputs, outputs)


def loss_fn(pred, heat, reg, mask):
    prob = tf.clip_by_value(tf.sigmoid(pred[..., 0]), 1e-4, 1 - 1e-4)
    positive = tf.cast(heat > 0.999, tf.float32)
    focal = -tf.reduce_sum(positive * tf.math.log(prob) * (1 - prob) ** 2 + (1 - positive) * (1 - heat) ** 4 * tf.math.log(1 - prob) * prob ** 2)
    count = tf.maximum(tf.reduce_sum(positive), 1.0)
    offset = tf.reduce_sum(tf.abs(pred[..., 1:3] - reg[..., 0:2]), -1)
    # A sticker's edge pair is only defined up to quarter turns: score the closest.
    u, v = reg[..., 2:4], reg[..., 4:6]
    options = [tf.concat(pair, -1) for pair in ((u, v), (v, -u), (-u, -v), (-v, u))]
    vectors = tf.reduce_min(tf.stack([tf.reduce_sum(tf.abs(pred[..., 3:7] - option), -1) for option in options], -1), -1)
    regression = tf.reduce_sum(mask * (offset * 0.3 + vectors)) / tf.maximum(tf.reduce_sum(mask), 1.0)
    return focal / count + 2.0 * regression


def export(model, out):
    """Flatten to [conv, depthwise, pointwise..., head] with batch norm folded in."""
    layers = [l for l in model.layers if l.weights]
    spec, blobs, i = [], [], 0

    def fold(conv, norm):
        gamma, beta, mean, var = (w.numpy() for w in norm.weights)
        scale = gamma / np.sqrt(var + norm.epsilon)
        return conv * scale, beta - mean * scale

    while i < len(layers):
        layer = layers[i]
        if isinstance(layer, tf.keras.layers.DepthwiseConv2D):
            kernel = layer.weights[0].numpy()[..., 0]  # 3,3,in
            spec.append({"type": "depthwise", "in": kernel.shape[2], "stride": layer.strides[0], "dilation": layer.dilation_rate[0]})
            blobs.append(kernel)
            i += 1
            continue
        kernel = layer.weights[0].numpy()  # k,k,in,out
        if i + 1 < len(layers) and isinstance(layers[i + 1], tf.keras.layers.BatchNormalization):
            kernel, bias = fold(kernel, layers[i + 1])
            relu, i = True, i + 2
        else:
            bias, relu, i = layer.weights[1].numpy(), False, i + 1
        spec.append({"type": "conv", "size": kernel.shape[0], "in": kernel.shape[2], "out": kernel.shape[3], "stride": 2 if kernel.shape[0] == 3 else 1, "relu": relu})
        blobs += [kernel, bias]
    data = np.concatenate([b.astype("<f4").ravel() for b in blobs])
    header = json.dumps({"version": 1, "stride": STRIDE, "vectorScale": VECTOR_SCALE, "layers": spec}).encode()
    header += b" " * (-len(header) % 4)
    (out / "sticker-net.bin").write_bytes(np.uint32(len(header)).tobytes() + header + data.tobytes())
    print("exported", data.size, "parameters")


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    steps = int(sys.argv[2]) if len(sys.argv) > 2 else 12000
    tf.keras.utils.set_random_seed(7)
    count, batch = 24000, 24
    images = np.empty((count, SIZE, SIZE, 3), np.uint8)
    heat = np.empty((count, GRID, GRID), np.float16)
    reg = np.empty((count, GRID, GRID, 6), np.float16)
    mask = np.empty((count, GRID, GRID), np.float16)
    with Pool(2) as pool:
        for i, (img, h, r, m) in enumerate(pool.imap(make, range(count), 64)):
            images[i], heat[i], reg[i], mask[i] = img, h, r, m
    print("rendered", count, flush=True)
    model = build()
    resumed = (out / "model.weights.h5").exists()
    if resumed:
        model.load_weights(out / "model.weights.h5")
        print("resumed from checkpoint", flush=True)
    schedule = tf.keras.optimizers.schedules.CosineDecay(1e-4, steps, warmup_target=4e-3 if resumed else 6e-3, warmup_steps=500)
    optimizer = tf.keras.optimizers.Adam(schedule)

    @tf.function(jit_compile=False)
    def train_step(x, h, r, m):
        with tf.GradientTape() as tape:
            x = tf.cast(x, tf.float32) / 127.5 - 1.0
            loss = loss_fn(model(x, training=True), h, r, m)
        optimizer.apply_gradients(zip(tape.gradient(loss, model.trainable_variables), model.trainable_variables))
        return loss

    rng = np.random.default_rng(11)
    started, running = time.time(), None
    for step in range(1, steps + 1):
        index = rng.integers(0, count, batch)
        x = images[index]
        if rng.random() < 0.5:  # cheap extra photometric variety
            x = np.clip(x.astype(np.float32) * rng.uniform(0.8, 1.2, (batch, 1, 1, 3)), 0, 255).astype(np.uint8)
        loss = float(train_step(tf.constant(x), tf.constant(heat[index], tf.float32), tf.constant(reg[index], tf.float32), tf.constant(mask[index], tf.float32)))
        running = loss if running is None else running * 0.98 + loss * 0.02
        if step % 100 == 0:
            print(f"step {step} loss {running:.3f} elapsed {time.time() - started:.0f}s", flush=True)
        if step % 1000 == 0 or step == steps:
            model.save_weights(out / "model.weights.h5")
            export(model, out)


if __name__ == "__main__":
    main()
