import { Link } from 'react-router-dom';
import { locale, t } from '../i18n';
import { modules, type TodayItem, type TodayPlace } from '../modules';
import { Icon } from '../ui/Icon';

const PLACES: TodayPlace[] = ['progress', 'week', 'quick'];
const TONE: Record<TodayItem['kind'], string> = { unfinished: 'text-notice', planned: 'text-accent', done: 'text-done', off: 'text-info', suggestion: 'text-accent' };

function MainCard({ item }: { item: TodayItem }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-surface">
      {item.picture && <img src={item.picture} alt="" className="aspect-video w-full object-cover" />}
      <div className="p-5">
        <p className={`text-sm font-bold tracking-wide uppercase ${TONE[item.kind]}`}>{t.today.kinds[item.kind]}</p>
        <h2 className="mt-1 text-2xl leading-tight font-bold break-words">{item.title}</h2>
        {item.text && <p className="mt-2 text-muted">{item.text}</p>}
        {item.action && <Link to={item.action.to} className="mt-5 flex min-h-14 items-center justify-center rounded-2xl bg-accent px-4 text-lg font-bold text-on-accent">{item.action.label}</Link>}
        {item.more && <Link to={item.more.to} className="mt-1 flex min-h-12 items-center justify-center font-semibold text-accent">{item.more.label}</Link>}
      </div>
    </section>
  );
}

/** Nothing planned, or nothing there yet: friendly, and no more than that. */
function Nothing() {
  return (
    <section className="flex flex-col items-center rounded-3xl bg-surface px-5 py-10 text-center">
      <span aria-hidden className="mb-4 flex size-16 items-center justify-center rounded-full bg-accent/10 text-accent"><Icon name="star" className="size-8" /></span>
      <h2 className="text-xl font-bold">{t.app.todayEmpty.title}</h2>
      <p className="mt-2 max-w-sm text-muted">{t.app.todayEmpty.text}</p>
    </section>
  );
}

/** What the modules put in one place. Hidden by CSS when every one of them returns nothing. */
function Place({ name }: { name: TodayPlace }) {
  const parts = modules().flatMap((m) => { const C = m.today?.places?.[name]; return C ? [{ id: m.id, C }] : []; });
  if (!parts.length) return null;
  return (
    <section className="hidden has-[.place>*]:block">
      <h2 className="mb-2 text-sm font-bold tracking-wide text-muted uppercase">{t.today[name]}</h2>
      <div className="place space-y-3">{parts.map(({ id, C }) => <C key={id} />)}</div>
    </section>
  );
}

export function StandardToday({ item }: { item?: TodayItem }) {
  const date = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div className="h-full overflow-y-auto px-4 pt-2 pb-8">
      <div className="max-w-xl space-y-6">
        <p className="font-semibold text-muted">{date}</p>
        {item ? <MainCard item={item} /> : <Nothing />}
        {PLACES.map((p) => <Place key={p} name={p} />)}
      </div>
    </div>
  );
}
