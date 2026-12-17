import type { PackItemInfo } from '../types/tier';
import { IconCard } from './IconCard';

interface UnrankedPoolProps {
  unrankedOrder: string[];
  itemsMap: Record<string, PackItemInfo>;
  iconSize: number;
  showLabels: boolean;
  cacheBust?: number;
}

export function UnrankedPool({
  unrankedOrder,
  itemsMap,
  iconSize,
  showLabels,
  cacheBust,
}: UnrankedPoolProps) {
  const visibleItems = unrankedOrder
    .map((filename) => itemsMap[filename])
    .filter((item): item is PackItemInfo => Boolean(item));

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-zinc-200">未配置プール</h3>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
            {visibleItems.length} 件
          </span>
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="flex min-h-24 items-center justify-center rounded-lg border border-dashed border-zinc-800 text-sm text-zinc-500">
          未配置のアイコンはありません
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {visibleItems.map((item) => (
            <IconCard
              key={item.filename}
              item={item}
              iconSize={iconSize}
              showLabels={showLabels}
              cacheBust={cacheBust}
            />
          ))}
        </div>
      )}
    </section>
  );
}
