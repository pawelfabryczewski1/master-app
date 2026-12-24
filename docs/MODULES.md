# Add content: modules

A module is one object of type `AppModule` (`src/core/modules.ts`). Add it to the list in `src/app/modules.ts` and its tabs, screens, cards and data appear. `src/core` never changes for new content. `dev/testModule.tsx` uses every part and is a good file to copy.

| Part | What it adds |
|---|---|
| `id` | Part of stored names, so never change it after publishing |
| `tabs` | A tab with one or more sections. Order: `tabs` in `src/app/config.ts` |
| `routes` | Screens. `need`: permission. `fullScreen`: without tabs. `private`: covered by the mirroring helper |
| `today.items` | Cards for Today. The base shows one: unfinished, planned, done, day off, then suggestion |
| `today.places` | Something under the main card: progress, this week, quick start |
| `today.looks` | Another way to draw Today, with matching colours if you like |
| `settings` | A section in Settings that shows its current value while closed |
| `permissions` | Own permissions and the built-in roles that have them |
| `tables` | Own database tables. They are in the backup by themselves |
| `notInBackup` | Tables too large for the backup file, such as videos |
| `start` | Runs once at every start, for example to add built-in content |

## Data
```ts
interface Skill extends Stored { name: string }
export const skills = repo<Skill>('skills', 'skills');   // module id, table
await skills.create({ name: 'First' });
await skills.remove(id);  await skills.restore(id);       // deleting can always be undone
```
To change tables later, add a new `version` with an `upgrade`; never edit an old one.

## TV
Call `useTvShow(show, actions)` in the screen that is running. The same description draws the TV page, the big-screen view and the remote. `useAirPlayVideo(url, playing)` lets an iPhone send the video. Put videos in `public/media/`: they work offline after the first view, and publishing adds the silent sound track that AirPlay needs.

## Permissions, once accounts are on
Also add a migration, for example `supabase/migrations/20270101000000_skills.sql`:
```sql
select public.add_permission('skills.edit', 'Skills', 'Edit skills', 100, array['admin', 'coach']);
```
Hiding a button is not protection. If a module stores something on the server, its tables need row-level security that calls `has_perm('…')`.

## Words
Words of a module belong in its own language file. English first; Polish is a second file of the same shape.
