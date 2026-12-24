import { t } from '../i18n';

/** Waiting for data. Shows only when it takes a moment, so a fast screen doesn't flash. */
export const Loading = ({ className = 'pt-safe px-6 pb-6' }: { className?: string }) => (
  <p role="status" className={`loading-in text-muted ${className}`}>{t.ui.loading}</p>
);
