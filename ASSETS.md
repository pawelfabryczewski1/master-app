# Where pictures, sounds and fonts come from

| What | Source | Licence |
|---|---|---|
| Name, icon, launch pictures, TV card | Drawn for this app (`src/app/brand.ts`, `npm run icons`) | Own |
| Icons, graphic on the intro page | Drawn in code (`src/core/ui/Icon.tsx`, `IntroPage.tsx`) | Own |
| Beeps | Calculated in code (`src/core/cues/audio.ts`) | Own |
| Space Grotesk 700, latin | https://github.com/floriankarsten/space-grotesk | SIL Open Font License 1.1 |
| Drawn figures in drills and filming help | Drawn in code (`src/skills/ui/figure.ts`) | Own |
| Body tracking program, `@mediapipe/tasks-vision` 0.10.35 | https://www.npmjs.com/package/@mediapipe/tasks-vision | Apache License 2.0 |
| Ball model, `public/vision/ball_detector.tflite` (EfficientDet-Lite2, int8) | https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector | Apache License 2.0 |
| Body tracking model, `public/vision/pose_landmarker_full.task` | https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker | Apache License 2.0 |

Voice is the one built into the phone. Add a line for every file that is added.
