# AirPlay and TV

Three ways, because no single one does everything:

| | Mirror the iPhone | Send a video | TV screen and remote |
|---|---|---|---|
| TV shows | Everything on the phone | Only the video, full screen | A page of its own with large text |
| Works with | Apple TV, Smart TVs with AirPlay | The same | Any TV or computer with a web browser. Not Apple TV |
| Start it | In Control Center. No web app can start, stop or see it | AirPlay button where there is a video | Open `/tv/` on the TV, type its code on the phone |
| Needs | The same Wi-Fi | The same Wi-Fi; a video published with the app | Internet and the server |

**Without a server** the TV page works only in a second window on the same computer. Phone and TV find each other through Supabase Realtime, so this starts working once the build has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see SETUP-accounts.md). The app says so.

## How it is built
- The phone owns everything and sends a complete scene at each change; the TV only draws it. Countdowns are sent as points in time, so they can't drift. When the TV goes away, the phone carries on.
- `src/core/tv/protocol.ts` describes a scene, `SceneView.tsx` draws it on the TV page and in the big-screen view.
- AirPlay sends a video to a TV only if it has a sound track. Otherwise the TV gets a music note. `scripts/tv-sound.sh` adds a silent one to the published copies.
- The TV page is built separately for old TV browsers (`vite.tv.config.ts`).
