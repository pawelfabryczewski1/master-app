# MasterApp

Master your sport, one skill at a time: film a technique, see what to improve, train it with drills, and test whether it works. A phone-first web app that works offline and can be added to the home screen.

This repository is also a **base for further apps**: everything general is in `src/core`, everything that makes it MasterApp is in `src/app` and `src/skills`.

First techniques: the goalkeeper's **goal kick** (soccer) and, for volleyball, the **float serve, jump serve, forearm pass, overhead set and spike**. People can add their own technique in any sport. Videos are analysed on the phone and never uploaded. A clip can be compared with a **benchmark**: a video of someone else, for example a professional, or your own best try.

- App: https://pawelfabryczewski1.github.io/master-app/
- TV page: https://pawelfabryczewski1.github.io/master-app/tv/

## Start
```
npm ci
npm run dev      # http://localhost:5173, with a small sample module that is never published
npm test         # rules, data, themes, TV, accounts
npm run build    # app and TV page into dist/
```
The database tests need PostgreSQL: `TEST_PG=postgres://user:password@localhost:5432/postgres npm test`. Without it they are skipped here; GitHub always runs them.

## Where things are
| Folder | What |
|---|---|
| `src/core` | The base: start, navigation, Today, Settings, themes, data, backup, TV, accounts. Knows no app name and no sport; a test stops the build otherwise |
| `src/app` | This app: name, logo, texts, list of modules |
| `src/skills` | The training module: sports, techniques, filming, analysis, benchmarks, sessions, tests, progress. One file per technique in `packs` |
| `public/vision` | The body tracking model |
| `dev/testModule.tsx` | A sample module that uses every connection. Copy it to begin a real one |
| `supabase` | Accounts: database rules and one server function. Not in use until accounts are switched on |
| `tests` | Automated tests |

## Read next
- [docs/MODULES.md](docs/MODULES.md): add content
- [docs/TECHNIQUES.md](docs/TECHNIQUES.md): add a sport or a technique
- [docs/NEW-APP.md](docs/NEW-APP.md): make another app from this one
- [docs/SETUP-accounts.md](docs/SETUP-accounts.md): switch on accounts
- [docs/TV.md](docs/TV.md): AirPlay, mirroring and the TV page
- [docs/TEST-iphone.md](docs/TEST-iphone.md): what to check on a real phone and TV
- [DECISIONS.md](DECISIONS.md): why things are the way they are
