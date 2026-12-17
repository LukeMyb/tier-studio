import { buildIconUrl } from '../api/client';
import type { PackItemInfo } from '../types/tier';

interface IconCardProps {
  item: PackItemInfo;
  iconSize: number;
  showLabels: boolean;
  cacheBust?: number;
}

export function IconCard({
  item,
  iconSize,
  showLabels,
  cacheBust,
}: IconCardProps) {
  const tooltip =
    item.tags.length > 0
      ? `${item.label} [${item.tags.join(', ')}]`
      : item.label;

  return (
    <div
      title={tooltip}
      style={{ width: iconSize, height: iconSize }}
      className="group relative shrink-0 overflow-hidden rounded-md border border-zinc-700/80 bg-zinc-800 select-none"
    >
      <img
        src={buildIconUrl(item.url, cacheBust)}
        alt={item.label}
        draggable={false}
        loading="lazy"
        className="h-full w-full object-cover"
      />
      {showLabels && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-zinc-950/80 px-1 py-0.5 text-center text-[10px] leading-tight text-zinc-100">
          {item.label}
        </div>
      )}
    </div>
  );
}
