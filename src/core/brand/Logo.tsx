import { config, type Art } from '../config';

const Drawing = ({ art, height, className = '' }: { art: Art; height: number; className?: string }) => (
  <svg viewBox={`0 0 ${art.width} ${art.height}`} width={(art.width / art.height) * height} height={height} fill="none" className={className} aria-hidden dangerouslySetInnerHTML={{ __html: art.svg }} />
);

/** The app's icon on its tile. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-xl bg-surface-2"><Drawing art={config().brand.icon} height={size * 0.62} /></span>;
}

/** Symbol and name in one line. `height` is that of the symbol. */
export function LogoLockup({ height = 32 }: { height?: number }) {
  const { brand, name } = config();
  return (
    <span className="inline-flex items-center gap-2" role="img" aria-label={name}>
      {brand.mark && <Drawing art={brand.mark} height={height} />}
      <Drawing art={brand.word} height={brand.mark ? height * 0.7 : height} />
    </span>
  );
}
