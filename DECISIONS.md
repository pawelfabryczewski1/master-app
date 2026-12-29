# Decisions

Why things are the way they are. Newest at the end.

**1. A repository of its own, taken from LevelApp.** General parts were copied and adapted from `my-fitness-app` at commit `892838f`. Nothing there was changed, and the two share no code at run time. A shared package would tie two apps together before the common part has settled; the third app is the moment to decide again.

**2. `src/core` and `src/app`.** `app` may use `core`, never the other way. Core reads the configuration through `config()`. `tests/structure.test.ts` stops the build when core imports from `app`, names an app, or uses a word from a sport or a gym. "Coach" is allowed: it is one of the five built-in roles, and an app can rename it.

**3. Content is a module.** One object adds tabs, screens, Today cards, settings, permissions, tables and TV scenes. The sample module in `dev/` proves it in tests and is only loaded by `npm run dev`.

**4. The app's id is in front of every stored name.** All apps on `pawelfabryczewski1.github.io` share one browser storage. Settings, databases, caches, the TV channel and the sign-in are named after the id. Only two files of core may touch the browser's storage directly; a test checks it.

**5. Each module has its own database.** So a module can change its tables without touching others. The backup reads all of them by itself.

**6. Backup: one file, all or nothing.** It carries the app's id; files of other apps and newer versions are refused with a clear message. If one part can't be written, everything goes back to how it was.

**7. Deleting marks a record.** Every delete can be undone. `purge()` removes for good after 30 days.

**8. Fourteen themes.** LevelApp's four themes that belong to its Today styles stayed there. Colour names are neutral (`info`, `notice`, `done`). Every pair passes WCAG AA, tested. The colours follow the look of Today until someone picks a theme; a picked theme always wins.

**9. One card on Today.** The most important thing first: unfinished, planned, done, day off, suggestion. With no module it is a friendly empty page, without invented content.

**10. TV scenes are general.** A module describes what to show (heading, picture, countdown, next, progress), and the same drawing is used by the TV page, the big-screen view and the remote.

**11. Phone and TV need a server to meet.** Browsers on two devices can't find each other alone. Until there is a Supabase project, the TV page works in a second window on the same computer, and the app says so. Mirroring works without it.

**12. Accounts are complete, but off.** No Supabase project exists yet. The build has no server address, so there is no sign-in, no Account and no Administration. The server workflow does nothing until its variables are set, and it only runs by hand.

**13. General permissions.** `content.*`, `media.*`, `personal.use`, `users.*`, `system.*`, `reports.*`. Modules add their own, in the app and with `add_permission()` in the database.

**14. English now, ready for Polish.** All visible text is in language files; a test looks for text in the screens. A language shows up in Settings when both the base and the app have it.

**15. No LevelApp branding.** The logo is "Summit", an M as two peaks with a ball above, in `src/app/brand.ts`. Pawel chose it on 24 December 2026 from three directions. The intro has a drawn animation and no video.

**16. Sport, then technique, each technique a description.** Filming, analysis, sessions, tests and progress are written once in `src/skills`. A technique is one file in `src/skills/packs` with its moments, measures, questions, drills and tests. A test checks that every pack is complete. People can also add their own technique in any sport; those are scored by their own questions, because the app can't know how to measure them.

**17. Analysis on the phone.** Body tracking runs in the browser: no server, no cost, and no video leaves the device. The camera sees one side, so left and right, spin and a locked ankle can't be measured; questions and tests cover those.

**18. MediaPipe stays at 0.10.35.** Version 1.5.0 sends usage numbers to Google. A test stops the build when that address shows up in the installed program. Check this before every update.

**19. Scores are practice guides.** The good ranges are starting values from coaching practice and a few studies, noted in each pack. No coach has checked them yet. A clip without the basic shape of the technique gets no score.

**20. Videos are not in the backup.** They would make the file hundreds of megabytes. Results, sessions and tests are in it.

**21. "Goal kick" is the goalkeeper's kick** from the goal area, not a shot at goal. Decided by Pawel on 24 December 2026.

**22. Volleyball has five techniques.** Float serve, jump serve, forearm pass, overhead set and spike. Pawel asked for volleyball techniques such as the serve; the other three are the core skills besides it. Jump serve and spike share one file, because everything from the run-up on is the same movement.

**23. The forearm pass uses the marked moment as it is.** A good pass is calm, so there is no fastest or highest point the app could find by itself.

**24. Arms at the ball may be a little bent.** Measured players hit serves and spikes with 120 to 146° at the elbow, so 130° and more gets full points, also in the float serve (148° before).

**25. Benchmarks are videos people bring themselves.** The app has no videos of professionals and loads none from links, for reasons of copyright. They stay on the phone, apart from one's own clips: they never count in progress, Today or the choice of drills.

**26. What a benchmark video can't tell is left out, not guessed.** With a moving camera only angles (and times) count, and people mark the moments themselves. Unknown slow motion leaves out times and speeds, unknown height leaves out centimetres. Not being sure whether the camera moved counts as moving.

**27. No score for "how similar to the professional".** Good ranges decide what matters: a difference inside the range is style, and where the benchmark is outside it, it is no model. Bodies differ, so copying is not the goal.

**28. Benchmarks are followed in a cut-out around one person.** One's own clips keep the tracking they had, so earlier scores stay comparable, unless someone chooses a person there too. When a person was chosen, the mark also only has to be near the hit, because the person is looked for at that moment: the app finds the hit in the stretch that it followed, and follows again from there if it was off. With a moving camera or an unknown speed the mark itself counts.

**29. A video is woken before it is shown.** Safari on the iPhone shows nothing of a video until it has played (WebKit bug 197608). The app plays it without sound for a moment and draws the pictures itself. If that isn't allowed, for example while saving battery, a button asks for a tap.

**30. The app finds the ball by itself.** A second small model looks at about 20 pictures around the hit. Only something the size of the ball that flies away from the hand counts, on a path bent by gravity. Where that path begins is also the moment of the hit. If nothing fits, the person marks the ball in an enlarged picture.

**31. One bad fault weighs as much as all the rest.** A part, and the total, is half the average and half the weakest value. On 25 December 2026 a real bad serve scored 99, because no rule looked at the speed of the ball or the arm, and the average hid what was wrong. Serves now count both. Below about 10 m/s no ball gets from the end line over the net, so that end of the range is physics; the rest are still starting values, set with only two real serves. Stored clips are judged again when the rules change (`RULES`).

**32. Scores of a clip as bars or as one chart.** Settings, Training. Bars are the standard. Techniques with two parts always have bars.

**33. The app finds the hit by itself; the slider is only a hint.** Before, the mark had to be within about 0.2 seconds of the hit, or there was no score at all, and the slider starts in the middle of the clip. Now the app first follows the body through the whole clip (up to 8 seconds before and after the mark) with fewer pictures, takes the fastest moment that looks like the technique, and then looks closely there. With several hits, one near the mark counts more. Calm movements such as the forearm pass still use the mark as it is.

**34. The score is saved before the ball is looked for.** The search takes a second model and several seconds. If the phone stops the page there, nothing is lost: the score from the body stays, and the clip says that the search was cut off. It never starts again by itself after a cut-off, so a clip can always be opened. An analysis that fails shows the technical reason, because nobody can read an error log on an iPhone.
