import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { buildIconUrl } from '../api/client';
import type { PackItemInfo } from '../types/tier';

interface IconCardBaseProps {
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
}: IconCardBaseProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.filename });

  const tooltip =
    item.tags.length > 0
      ? `${item.label} [${item.tags.join(', ')}]`
      : item.label;

  const style: React.CSSProperties = {
    width: iconSize,
    height: iconSize,
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      title={tooltip}
      {...attributes}
      {...listeners}
      className={`group relative shrink-0 touch-none overflow-hidden rounded-md border bg-zinc-800 select-none ${
        isDragging
          ? 'border-dashed border-amber-400/80 opacity-35'
          : 'cursor-grab border-zinc-700/80 transition-colors hover:border-zinc-400 active:cursor-grabbing'
      }`}
    >
      <img
        src={buildIconUrl(item.url, cacheBust)}
        alt={item.label}
        draggable={false}
        loading="lazy"
        className="pointer-events-none h-full w-full object-cover"
      />
      {showLabels && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-zinc-950/80 px-1 py-0.5 text-center text-[10px] leading-tight text-zinc-100">
          {item.label}
        </div>
      )}
    </div>
  );
}

export function IconCardOverlay({
  item,
  iconSize,
  showLabels,
  cacheBust,
}: IconCardBaseProps) {
  return (
    <div
      style={{ width: iconSize, height: iconSize }}
      className="relative shrink-0 scale-105 cursor-grabbing overflow-hidden rounded-md border-2 border-amber-400 bg-zinc-800 shadow-2xl shadow-black/70 select-none"
    >
      <img
        src={buildIconUrl(item.url, cacheBust)}
        alt={item.label}
        draggable={false}
        className="pointer-events-none h-full w-full object-cover"
      />
      {showLabels && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-zinc-950/80 px-1 py-0.5 text-center text-[10px] leading-tight text-zinc-100">
          {item.label}
        </div>
      )}
    </div>
  );
}
