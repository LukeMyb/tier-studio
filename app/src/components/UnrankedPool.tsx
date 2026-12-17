import { useDroppable } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { RotateCcw, Search, Tag, Type, X } from 'lucide-react';
import { useMemo } from 'react';
import type { PackItemInfo } from '../types/tier';
import { UNRANKED_CONTAINER_ID, toContainerDndId } from '../utils/dnd';
import { IconCard } from './IconCard';

const ICON_SIZE_OPTIONS = [
  { label: '小', size: 56 },
  { label: '中', size: 72 },
  { label: '大', size: 96 },
] as const;

interface UnrankedPoolProps {
  unrankedOrder: string[];
  itemsMap: Record<string, PackItemInfo>;
  iconSize: number;
  showLabels: boolean;
  placedCount: number;
  searchQuery: string;
  selectedTag: string | null;
  cacheBust?: number;
  onSearchQueryChange: (query: string) => void;
  onSelectTag: (tag: string | null) => void;
  onChangeIconSize: (size: number) => void;
  onToggleShowLabels: () => void;
  onResetAll: () => void;
}

export function UnrankedPool({
  unrankedOrder,
  itemsMap,
  iconSize,
  showLabels,
  placedCount,
  searchQuery,
  selectedTag,
  cacheBust,
  onSearchQueryChange,
  onSelectTag,
  onChangeIconSize,
  onToggleShowLabels,
  onResetAll,
}: UnrankedPoolProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: toContainerDndId(UNRANKED_CONTAINER_ID),
  });

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of Object.values(itemsMap)) {
      for (const tag of item.tags) {
        tagSet.add(tag);
      }
    }
    return [...tagSet].sort((a, b) =>
      a.localeCompare(b, 'ja', { numeric: true, sensitivity: 'base' }),
    );
  }, [itemsMap]);

  const validUnranked = useMemo(
    () => unrankedOrder.filter((filename) => Boolean(itemsMap[filename])),
    [unrankedOrder, itemsMap],
  );

  const isDefaultUnrankedOrder = useMemo(() => {
    const initialOrder = Object.keys(itemsMap).sort((a, b) =>
      a.localeCompare(b, 'ja', { numeric: true, sensitivity: 'base' }),
    );
    return (
      validUnranked.length === initialOrder.length &&
      validUnranked.every((id, idx) => id === initialOrder[idx])
    );
  }, [itemsMap, validUnranked]);

  const canReset = placedCount > 0 || !isDefaultUnrankedOrder;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isFiltered = Boolean(normalizedQuery || selectedTag);

  const visibleFilenames = useMemo(() => {
    if (!isFiltered) {
      return validUnranked;
    }
    return validUnranked.filter((filename) => {
      const item = itemsMap[filename];
      if (!item) return false;
      if (selectedTag && !item.tags.includes(selectedTag)) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      if (item.label.toLowerCase().includes(normalizedQuery)) {
        return true;
      }
      if (item.filename.toLowerCase().includes(normalizedQuery)) {
        return true;
      }
      return item.tags.some((tag) =>
        tag.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [isFiltered, validUnranked, itemsMap, selectedTag, normalizedQuery]);

  const handleResetClick = () => {
    if (!canReset) {
      return;
    }
    const message =
      placedCount > 0
        ? `配置済みの ${placedCount} 件をすべて未配置に戻し、並び順も初期状態にリセットしますか？`
        : '未配置プールの並び順を初期状態に戻しますか？';
    const ok = window.confirm(message);
    if (ok) {
      onResetAll();
    }
  };

  return (
    <section
      className={`rounded-xl border p-4 transition-colors ${
        isOver
          ? 'border-amber-400/70 bg-amber-500/5'
          : 'border-zinc-800 bg-zinc-900/70'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-zinc-200">未配置プール</h3>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
            {isFiltered
              ? `${visibleFilenames.length} / ${validUnranked.length} 件`
              : `${validUnranked.length} 件`}
          </span>
          {isFiltered && (
            <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
              絞り込み中（プール内並び替え停止）
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="名前・タグで検索..."
              className="w-44 rounded-md border border-zinc-700 bg-zinc-950 py-1 pr-7 pl-8 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400 sm:w-52"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                title="検索をクリア"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="アイコンサイズ"
            className="inline-flex overflow-hidden rounded-md border border-zinc-700 bg-zinc-950 text-xs"
          >
            {ICON_SIZE_OPTIONS.map((opt) => {
              const active = iconSize === opt.size;
              return (
                <button
                  key={opt.size}
                  type="button"
                  onClick={() => onChangeIconSize(opt.size)}
                  title={`${opt.size}px`}
                  className={`px-2.5 py-1 font-medium transition ${
                    active
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleShowLabels}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              showLabels
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            <span>名前表示 {showLabels ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            disabled={!canReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-red-500/60 hover:bg-red-950/40 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>すべて未配置に戻す</span>
          </button>
        </div>
      </div>

      {allTags.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <Tag className="mr-0.5 h-3.5 w-3.5 text-zinc-500" />
          <button
            type="button"
            onClick={() => onSelectTag(null)}
            className={`rounded-full px-2.5 py-0.5 text-xs transition ${
              selectedTag === null
                ? 'bg-amber-500 font-medium text-zinc-950'
                : 'border border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
            }`}
          >
            すべて
          </button>
          {allTags.map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag(active ? null : tag)}
                className={`rounded-full px-2.5 py-0.5 text-xs transition ${
                  active
                    ? 'bg-amber-500 font-medium text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}

      <SortableContext items={visibleFilenames} strategy={rectSortingStrategy}>
        <div
          ref={setNodeRef}
          className="min-h-24 rounded-lg border border-dashed border-zinc-800/90 p-2"
        >
          {visibleFilenames.length === 0 ? (
            <div className="flex min-h-20 items-center justify-center text-sm text-zinc-500">
              {validUnranked.length === 0
                ? '未配置のアイコンはありません（ここへドロップして戻せます）'
                : '条件に一致する未配置アイコンがありません'}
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
