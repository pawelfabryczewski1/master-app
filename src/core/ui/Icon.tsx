/** Line icons for navigation and toolbars: one 24 px grid, one stroke width, coloured by the text around them. */
const PATHS = {
  star: <path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.500L12 16.6 7.1 19.200l.9-5.5-4-3.9 5.6-.8z" />,
  layers: <path d="m12 4 8.5 4.500L12 13 3.5 8.500zM3.5 12.5 12 17l8.5-4.500M3.5 16.5 12 21l8.5-4.5" />,
  tv: <><path d="M3.5 5h17v11.500h-17zM8.5 20h7" /></>,
  user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.500a7 7 0 0 1 14 0" /></>,
  video: <><path d="M3.5 6.500h11.500v11H3.500zM15 10.500l5.5-3v9l-5.5-3" /></>,
  warning: <path d="M12 4.5 21 19.500H3zM12 10v4.500M12 17h.01" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  today: <><path d="M4 11.5 12 4l8 7.5" /><path d="M6.5 10v9.5h11V10" /></>,
  progress: <><path d="M4 19.5h16" /><path d="m4.5 14.5 5-5 3.5 3.5 6.5-7" /><path d="M15 6h4.5v4.5" /></>,
  message: <><path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16h-6l-4.5 4v-4H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5Z" /><path d="M8 10.5h8" /></>,
  settings: <><circle cx="12" cy="12" r="2.8" /><path d="M10.4 5.2L10.7 2.9L13.3 2.9L13.6 5.2L15.7 6.1L17.5 4.7L19.3 6.5L17.9 8.3L18.8 10.4L21.1 10.7L21.1 13.3L18.8 13.6L17.9 15.7L19.3 17.5L17.5 19.3L15.7 17.9L13.6 18.8L13.3 21.1L10.7 21.1L10.4 18.8L8.3 17.9L6.5 19.3L4.7 17.5L6.1 15.7L5.2 13.6L2.9 13.3L2.9 10.7L5.2 10.4L6.1 8.3L4.7 6.5L6.5 4.7L8.3 6.1Z" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  checklist: <path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20M4 6l1 1 1.5-2M4 11.5l1 1 1.5-2M4 17l1 1 1.5-2" />,
  search: <><circle cx="11" cy="11" r="6" /><path d="m15.5 15.5 4.5 4.5" /></>,
  calendar: <><path d="M5 6h14v13.5H5zM5 10.5h14M8.5 3.5V7M15.5 3.5V7" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4" /></>,
  moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />,
  lock: <><path d="M6 11h12v8.5H6z" /><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></>,
  check: <path d="m5.5 12.5 4.2 4.2L18.5 7.5" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4" />,
  compact: <path d="M4 5h16M4 9.7h16M4 14.3h16M4 19h16" />,
  list: <path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01" />,
  grid: <path d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" />,
  previous: <path d="M6 5.5v13M18.5 6v12l-9-6z" />,
  next: <path d="M18 5.5v13M5.5 6v12l9-6z" />,
  repeat: <path d="M4.6 12a7.4 7.4 0 1 1 2.3 5.4M4.5 19.5v-4.6h4.6" />,
  rotate: <><path d="M4.5 9.5h15v8h-15zM16.5 12.5v2" /><path d="M8 6a6 6 0 0 1 8-1.5M16.5 2v3h-3" /></>,
  airplay: <><path d="M6.5 17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-1.5" /><path d="m12 14.5 4.5 5.5h-9z" fill="currentColor" /></>,
  skip: <path d="M4.5 17a7.2 7.2 0 0 1 14-2.6M19.5 9.5v5.2h-5.2" />,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-6' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
