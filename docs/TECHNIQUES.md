# Add a sport or a technique

1. Copy the closest file in `src/skills/packs` (`goalKick.ts` or `floatServe.ts`; `overheadSet.ts` for two hands, `forearmPass.ts` for a calm movement) and give it a new `id`. The id is part of stored records and addresses, so never change it after publishing.
2. Add it to its sport in `src/skills/packs/index.ts`, or add a new sport there with a name and an icon.
3. Run `npm test`. It tells you what is missing, for example a part without a drill for training at home.

Nothing else changes: the screens, Today, sessions, progress and the TV read the description.

| Part of a pack | What it does |
|---|---|
| `film` | Tips for the camera, and how many seconds around the hit are analysed |
| `parts` | The parts of the movement, each with its own score |
| `motion.forward` | How to tell which way is forward: the run-up (`travel`) or the feet |
| `motion.hitJoint`, `hitBy`, `minSpeed` | How the app finds the hit in the clip (`locate.ts` first, then exactly in `score.ts`). `whip` suits arms that are up before they swing |
| `motion.hitBy: 'mark'` | For calm movements without a fastest or highest point: the person's mark is the exact moment |
| `motion.looksRight` | A rough look whether it is this technique at all. If not, there is no score |
| `motion.moments` | Other key moments, found relative to the hit |
| `motion.measures` | A number with a good range and a limit (one per aim if needed), and what to say when it is low, right or high |
| `measures[].needs` | Only when the unit doesn't tell: what a benchmark video must show for this number. `angle` (° ), `length` (cm, % of height: still camera), `time` (s: known slow motion), `speed` (m/s: all of it) |
| `ball.find` | The app looks for the ball after the hit. For techniques where it flies forward and away |
| `ball: true` in a measure | Uses the speed of the ball (`m.flight`). Without a ball it is left out and the person is told |
| `questions` | What a camera can't see |
| `drills` | For each part and place (field, wall, home), plus `warmup` and `whole` |
| `tests` | Tries with points or with a number |
| `demo` | A few drawn poses. They are also the test: the demo has to score well |

`Motion` (`src/skills/analysis/motion.ts`) gives positions in metres, angles and speeds. Movement always goes to the right, and the kicking or hitting side is `main`.

Techniques hit in a jump share `jumpHit.ts`: run-up, jump, arm swing, contact, landing, their drills and the drawn body. `Motion` knows `inAir`, `takeoff` and `landing`, and a drawn pose with `air` flies.

Without `motion` a technique still works: the score then comes from the questions alone.

Comparing with a benchmark works for every technique without extra code. With `measures`, the ranges decide which differences matter. Without them, people name up to four moments themselves and see differences in posture, never better or worse.

Note in the file where the ranges come from, and have a coach check them.
