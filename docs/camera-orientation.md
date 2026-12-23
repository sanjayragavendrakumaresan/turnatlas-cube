# Camera-relative cube orientation

This module establishes the rigid-body orientation layer for video-driven reconstruction.

## Coordinate convention

The canonical cube uses +X=R, +Y=U and +Z=F. `OrientationMatrix` maps canonical cube vectors into camera-relative cube axes. `orientCubies` rotates both cubie positions and sticker normals, so a view change cannot silently change the sticker identity.

## Centre-colour observations

`orientationFromFaceCenters` accepts colour-identified centre stickers paired with their outward camera-space axis normals. Two perpendicular centre observations are enough to determine a proper rigid rotation because the third axis follows from the right-handed coordinate system. Contradictory, non-axis-aligned, insufficient, or mirrored observations are rejected.

The observation producer is a separate computer-vision responsibility: it must detect the cube faces, locate centre stickers, classify their colours under changing illumination, and estimate each face normal from the image geometry. This module does not pretend that raw pixels have already been recognized.

## Video-only product requirement

The end-user workflow must accept a video file only. Smart-cube BLE transcripts and imported JSON are development/evaluation fixtures, not user inputs. The next vision milestone is a local face/centre detector that emits timestamped `FaceCenterObservation` values and tracks them across frames; only high-confidence estimates should update the replay orientation.

## Current limitation

This commit adds and tests the geometric orientation core. It does **not** yet detect stickers from arbitrary camera footage, identify turns, or produce a fully automatic video-only solve reconstruction. Occlusion, motion blur, perspective and changing lighting require the detector and temporal tracker to be evaluated separately.
