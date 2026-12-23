# Evaluating the Cubed Core research decoder

## Why it matters

[KingBobJoeIV/cubed-core](https://github.com/KingBobJoeIV/cubed-core) is a research workbench specifically aimed at reconstructing 3×3 moves from ordinary high-frame-rate phone video. It is much closer to TurnAtlas's hard problem than an ordinary cube photo detector.

Its published pipeline is not a browser drop-in. The camera tracker produces face-pose and alignment observations; a separate temporal/state decoder turns observations plus a starting scramble into a candidate sequence. The public workbench is Python-based and its research decode path requires CUDA, FFmpeg/ffprobe, capture calibration, and separately distributed model/read-trust assets. The project documents WSL2/Linux for Windows users rather than promising native Windows research decoding.

## License and artifact boundaries

- The Cubed Core source repository declares **AGPL-3.0-only**.
- The dataset is a separate **CC BY-SA 4.0** distribution. Per-capture rights records and its current dataset card control the use of individual recordings.
- The published camera-tracker and read-trust artifacts have their own license and provenance metadata; do not assume the source-repository license, dataset license, and model terms are interchangeable.
- Do not copy Cubed Core source, weights, calibration, sample recordings, or annotations into this MIT-licensed repository until the project chooses a compatible distribution strategy and satisfies all applicable notices/terms.

## Known research limitations

The maintainers describe the available camera/model pipeline as overfit to a narrow solver/cube/camera setup. Its corpus is small and should be treated as a research starting point, not a representative benchmark. An exact scramble and calibration matched to the recording setup are important. BLE move logs may be used as training labels or closed evaluation references, but must not be passed into a camera-only prediction run.

## Recommended integration shape

1. Keep TurnAtlas's React client and report format independent of the external implementation.
2. Evaluate the upstream workbench in a separate, isolated checkout/environment first.
3. If licensing and technical evaluation justify it, define a versioned JSON adapter boundary for video metadata, scramble, result moves, timestamps, confidence, abstentions, and provenance.
4. Keep user video local by default. Never send it to a hosted inference endpoint without a separate, explicit product/privacy decision.
5. Require held-out whole-video evaluation across multiple solvers, cubes, camera views, and lighting before enabling any automatic move predictions in the product.

This note is a technical evaluation record, not a legal opinion or an endorsement of any accuracy claim.
