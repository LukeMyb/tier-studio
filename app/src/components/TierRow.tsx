import type { PackItemInfo, TierRowData } from '../types/tier';
import { IconCard } from './IconCard';

interface TierRowProps {
  tier: TierRowData;
  itemsMap: Record<string, PackItemInfo>;
  iconSize: number;
  showLabels: boolean;
  cacheBust?: number;
}

function getContrastTextColor(hexColor: string): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hexColor);
  if (!match) {
    return '#18181b';
  }
  const intVal = Number.parseInt(match[1], 16);
  const r = (intVal >> 16) & 0xff;
  const g = (intVal >> 8) & 0xff;
  const b = intVal & 0xff;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#18181b' : '#fafafa';
}

export function TierRow({
  tier,
  itemsMap,
  iconSize,
  showLabels,
  cacheBust,
}: TierRowProps) {
  const textColor = getContrastTextColor(tier.color);
  const minRowHeight = Math.max(iconSize + 16, 80);

  return (
    <div className="flex border-b border-zinc-800 last:border-b-0">
      <div
        style={{
          backgroundColor: tier.color,
          color: textColor,
          minHeight: minRowHeight,
        }}
        className="flex w-24 shrink-0 items-center justify-center border-r border-zinc-800 px-2 py-2 text-center text-lg font-bold break-words select-none sm:w-28"
      >
        {tier.label}
      </div>

      <div
        style={{ minHeight: minRowHeight }}
        className="flex flex-1 flex-wrap content-start items-center gap-2 bg-zinc-900/90 p-2"
      >
        {tier.items.map((filename) => {
          const item = itemsMap[filename];
          if (!item) {
            return null;
          }
          return (
            <IconCard
              key={filename}
              item={item}
              iconSize={iconSize}
              showLabels={showLabels}
              cacheBust={cacheBust}
            />
          );
        })}
      </div>
    </div>
  );
}
