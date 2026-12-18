import { Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PackItemInfo, TierListData } from '../types/tier';
import { TierRow } from './TierRow';

interface TierBoardProps {
  boardRef?: RefObject<HTMLElement | null>;
  tierList: TierListData;
  itemsMap: Record<string, PackItemInfo>;
  cacheBust?: number;
  onUpdateTitle: (title: string) => void;
  onUpdateRow: (tierId: string, patch: { label?: string; color?: string }) => void;
  onMoveRow: (tierId: string, direction: 'up' | 'down') => void;
  onAddRow: () => void;
  onDeleteRow: (tierId: string) => void;
}

export function TierBoard({
  boardRef,
  tierList,
  itemsMap,
  cacheBust,
  onUpdateTitle,
  onUpdateRow,
  onMoveRow,
  onAddRow,
  onDeleteRow,
}: TierBoardProps) {
  const { iconSize, showLabels } = tierList.settings;
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(tierList.title);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [isEditingTitle]);

  const startEditTitle = () => {
    setDraftTitle(tierList.title);
    setIsEditingTitle(true);
  };

  const commitTitle = () => {
    setIsEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== tierList.title) {
      onUpdateTitle(trimmed);
    }
  };

  const cancelTitle = () => {
    setIsEditingTitle(false);
    setDraftTitle(tierList.title);
  };

  const placedCount = tierList.tiers.reduce(
    (sum, row) => sum + row.items.length,
    0,
  );

  return (
    <section
      ref={boardRef}
      className="rounded-xl border border-zinc-800 bg-zinc-900 shadow-lg"
    >
      <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-zinc-800 bg-zinc-950/70 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={draftTitle}
              maxLength={80}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitTitle();
                } else if (e.key === 'Escape') {
                  cancelTitle();
                }
              }}
              className="w-full max-w-md rounded border border-amber-400/70 bg-zinc-900 px-2 py-0.5 text-base font-semibold text-zinc-100 outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startEditTitle}
              title="クリックしてタイトルを編集"
              className="group inline-flex min-w-0 items-center gap-2 rounded px-1 py-0.5 text-left transition hover:bg-zinc-800/70"
            >
              <h2 className="truncate text-base font-semibold text-zinc-100">
                {tierList.title}
              </h2>
              <Pencil
                data-export-ignore="true"
                className="h-3.5 w-3.5 shrink-0 text-zinc-500 opacity-40 transition group-hover:text-amber-400 group-hover:opacity-100"
              />
            </button>
          )}
        </div>

        <span
          data-export-ignore="true"
          className="shrink-0 text-xs text-zinc-500"
        >
          {placedCount} 配置済み
        </span>
      </div>

      <div>
        {tierList.tiers.map((tier, index) => (
          <TierRow
            key={tier.id}
            tier={tier}
            itemsMap={itemsMap}
            iconSize={iconSize}
            showLabels={showLabels}
            cacheBust={cacheBust}
            canMoveUp={index > 0}
            canMoveDown={index < tierList.tiers.length - 1}
            canDelete={tierList.tiers.length > 1}
            onUpdateRow={onUpdateRow}
            onMoveRow={onMoveRow}
            onDeleteRow={onDeleteRow}
          />
        ))}
      </div>

      <div
        data-export-ignore="true"
        className="rounded-b-xl border-t border-zinc-800 bg-zinc-950/60 px-3 py-2"
      >
        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-zinc-700 px-3 py-1 text-xs font-medium text-zinc-300 transition hover:border-amber-400/60 hover:bg-zinc-900 hover:text-amber-300"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Tier 行を追加</span>
        </button>
      </div>
    </section>
  );
}
