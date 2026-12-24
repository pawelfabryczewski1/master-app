// A small sample module that uses every connection of the base: tab, screens, Today, settings,
// permission, stored data, video for AirPlay, and a show for the TV. It is the example to copy for a real
// module, it proves in tests that core needs no change, and it is never in the published app.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCan } from '../src/core/access/session';
import type { Stored } from '../src/core/data/db';
import { mediaRepo, repo } from '../src/core/data/repo';
import type { AppModule } from '../src/core/modules';
import { AirPlayButton } from '../src/core/tv/AirPlayButton';
import { useAirPlayVideo } from '../src/core/tv/airplay';
import { useTvShow } from '../src/core/tv/show';
import { TvRemote, useRemote } from '../src/core/tv/TvRemote';
import { EmptyState } from '../src/core/ui/EmptyState';
import { Media } from '../src/core/ui/Media';
import { toast } from '../src/core/ui/toastStore';

/** Searched for in the finished build: it must not be there. */
export const MARKER = 'sample-module-marker';

interface Note extends Stored { title: string; done: boolean; photo?: Blob }
interface Pref extends Stored { size: 'small' | 'large' }
export const notes = repo<Note>('sample', 'notes');
export const prefs = repo<Pref>('sample', 'prefs');

const VIDEO = `${import.meta.env?.BASE_URL ?? '/'}tv/follow-on-iphone.mp4`;

function NotesPage() {
  const list = useLiveQuery(() => notes.list(), []);
  const canShare = useCan('notes.share');
  const remove = async (n: Note) => {
    await notes.remove(n.id);
    toast(`${n.title} deleted`, { action: { label: 'Undo', run: () => notes.restore(n.id) } });
  };
  return (
    <div className="h-full overflow-y-auto p-4" data-marker={MARKER}>
      <button className="min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent" onClick={() => void notes.create({ title: `Note ${(list?.length ?? 0) + 1}`, done: false })}>Add note</button>
      {list?.length === 0 && <EmptyState icon="checklist" title="No notes yet" text="Add one to try the sample module." />}
      <ul className="mt-3">
        {list?.map((n) => (
          <li key={n.id} className="flex items-center gap-2 border-b border-line">
            <Link to={`/notes/${n.id}`} className="flex min-h-14 flex-1 items-center">{n.title}</Link>
            <button onClick={() => void remove(n)} className="min-h-12 px-3 text-danger" aria-label={`Delete ${n.title}`}>Delete</button>
          </li>
        ))}
      </ul>
      {canShare && <p className="mt-4 text-muted">You may share notes.</p>}
    </div>
  );
}

function NotePage() {
  const { id = '' } = useParams();
  const note = useLiveQuery(() => notes.get(id), [id]);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [stoppedAt, setStoppedAt] = useState<number>();
  const remote = useRemote();
  const running = stoppedAt === undefined;
  const toggle = () => {
    if (running) return setStoppedAt(Date.now());
    setStartedAt(startedAt + Date.now() - stoppedAt);
    setStoppedAt(undefined);
  };
  useAirPlayVideo(VIDEO, running);
  useTvShow(note && {
    mode: 'run', title: 'Sample module', label: 'Now', heading: note.title, above: 'Sample', facts: ['One of three'],
    media: { video: VIDEO }, steps: ['Look at the picture.', 'Wait for the countdown.', 'Go on.'],
    timer: { startedAt, endsAt: startedAt + 60_000, stoppedAt }, paused: !running, next: 'Another note',
    plan: { before: 0, now: 60_000, after: 60_000 }, progress: '1 of 2', cue: { id: note.id, sound: 'go' },
  }, [{ id: 'toggle', label: running ? 'Pause' : 'Go on', run: toggle }, { id: 'again', label: 'Start again', run: () => { setStartedAt(Date.now()); setStoppedAt(undefined); } }]);
  if (!note) return null;
  if (remote) return <TvRemote />;
  return (
    <div className="pt-safe h-full overflow-y-auto p-4">
      <div className="flex items-center"><Link to="/notes" className="flex min-h-12 flex-1 items-center text-accent">‹ Notes</Link><AirPlayButton /></div>
      <h1 className="text-2xl font-bold">{note.title}</h1>
      <Media source={{ video: VIDEO }} label="Sample video" playing={running} className="mt-3 aspect-video" />
      <button onClick={toggle} className="mt-3 min-h-12 w-full rounded-xl bg-surface-2 font-semibold">{running ? 'Pause' : 'Go on'}</button>
    </div>
  );
}

function SampleSettings() {
  const pref = useLiveQuery(async () => (await prefs.list())[0]);
  return (
    <div className="px-4">
      <button className="min-h-12 w-full rounded-xl bg-surface-2 font-semibold"
        onClick={() => void (pref ? prefs.update(pref.id, { size: pref.size === 'small' ? 'large' : 'small' }) : prefs.create({ size: 'large' }))}>
        Size: {pref?.size ?? 'small'}
      </button>
    </div>
  );
}

function Count() {
  const n = useLiveQuery(async () => (await notes.list()).length);
  return n ? <p className="rounded-2xl bg-surface p-4">{n} notes so far</p> : null;
}

export const testModule: AppModule = {
  id: 'sample',
  tabs: [{ key: 'notes', label: 'Notes', icon: 'checklist', sections: [{ to: '/notes', label: 'Notes' }, { to: '/notes-shared', label: 'Shared' }] }],
  routes: [
    { path: '/notes', Component: NotesPage, need: 'content.view' },
    { path: '/notes/:id', Component: NotePage, need: 'content.view', fullScreen: true },
    { path: '/notes-shared', Component: function Shared() { useEffect(() => undefined); return <EmptyState title="Nothing shared" />; }, need: 'notes.share' },
  ],
  today: {
    items: async () => {
      const open = (await notes.list()).find((n) => !n.done);
      return open ? [{ kind: 'unfinished', title: open.title, text: 'You started this note.', action: { label: 'Go on', to: `/notes/${open.id}` } }]
        : [{ kind: 'suggestion', title: 'Write a note', text: 'A sample card.', action: { label: 'Notes', to: '/notes' } }];
    },
    places: { progress: Count },
    looks: [{ id: 'sample-look', name: 'Sample look', help: 'Only a title.', theme: 'pure-light', Component: ({ item }) => <h1 className="p-4 text-3xl font-bold">{item?.title ?? 'Nothing'}</h1> }],
  },
  settings: [{ id: 'sample', title: 'Sample module', Component: SampleSettings, useSummary: () => useLiveQuery(async () => (await prefs.list())[0]?.size) ?? 'small' }],
  permissions: [{ key: 'notes.share', module: 'Notes', label: 'Share notes', sort: 100, roles: ['admin', 'coach', 'user'] }],
  tables: [{ version: 1, stores: { notes: 'id, updatedAt', prefs: 'id' } }],
};
/** Used by the tests, to prove that pictures survive a backup. */
export { mediaRepo };
