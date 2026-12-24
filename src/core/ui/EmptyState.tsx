import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

export interface EmptyAction { label: string; to?: string; onClick?: () => void }

/** Nothing here: says why, what to do next, and offers it. The first action is the main one. `page`: it is the whole screen, so its title is the heading. */
export function EmptyState({ icon, title, text, actions = [], children, page }: { icon?: IconName; title: string; text?: string; actions?: (EmptyAction | false | undefined)[]; children?: ReactNode; page?: boolean }) {
  const Title = page ? 'h1' : 'p';
  const shown = actions.filter((a): a is EmptyAction => !!a);
  return (
    <div className="mx-auto max-w-md px-4 py-8 text-center">
      {icon && <span aria-hidden className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-surface-2 text-muted"><Icon name={icon} className="size-7" /></span>}
      <Title className="text-lg font-semibold break-words">{title}</Title>
      {text && <p className="mt-1 text-muted">{text}</p>}
      {children}
      {shown.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {shown.map((a, i) => {
            const look = `flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold ${i === 0 ? 'bg-accent text-on-accent' : 'bg-surface-2'}`;
            return a.to ? <Link key={a.label} to={a.to} className={look}>{a.label}</Link> : <button key={a.label} type="button" onClick={a.onClick} className={look}>{a.label}</button>;
          })}
        </div>
      )}
    </div>
  );
}
