import { useDroppable } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import type { PackItemInfo } from '../types/tier';
import { UNRANKED_CONTAINER_ID, toContainerDndId } from '../utils/dnd';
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
  const { setNodeRef, isOver } = useDroppable({
    id: toContainerDndId(UNRANKED_CONTAINER_ID),
  });

  const visibleFilenames = unrankedOrder.filter((filename) =>
    Boolean(itemsMap[filename]),
  );

  return (
    <section
      className={`rounded-xl border p-4 transition-colors ${
        isOver
          ? 'border-amber-400/70 bg-amber-500/5'
          : 'border-zinc-800 bg-zinc-900/70'
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-zinc-200">未配置プール</h3>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
            {visibleFilenames.length} 件
          </span>
        </div>
      </div>

      <SortableContext items={visibleFilenames} strategy={rectSortingStrategy}>
        <div
          ref={setNodeRef}
          className="min-h-24 rounded-lg border border-dashed border-zinc-800/90 p-2"
        >
          {visibleFilenames.length === 0 ? (
            <div className="flex min-h-20 items-center justify-center text-sm text-zinc-500">
              未配置のアイコンはありません（ここへドロップして戻せます）
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {visibleFilenames.map((filename) => {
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
          )}
        </div>
      </SortableContext>
    </section>
  );
}
