import { useDroppable } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { ChevronDown, ChevronUp, Palette, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PackItemInfo, TierRowData } from '../types/tier';
import { toContainerDndId } from '../utils/dnd';
import { IconCard } from './IconCard';

const COLOR_PRESETS = [
  '#ff7f7f',
  '#ffbf7f',
  '#ffdf7f',
  '#ffff7f',
  '#bfff7f',
  '#7fff7f',
  '#7fffff',
  '#7fbfff',
  '#7f7fff',
  '#bf7fff',
  '#ff7fff',
  '#a1a1aa',
];

interface TierRowProps {
  tier: TierRowData;
  itemsMap: Record<string, PackItemInfo>;
  iconSize: number;
  showLabels: boolean;
  cacheBust?: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canDelete: boolean;
  onUpdateRow: (tierId: string, patch: { label?: string; color?: string }) => void;
  onMoveRow: (tierId: string, direction: 'up' | 'down') => void;
  onDeleteRow: (tierId: string) => void;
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
  canMoveUp,
  canMoveDown,
  canDelete,
  onUpdateRow,
  onMoveRow,
  onDeleteRow,
}: TierRowProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: toContainerDndId(tier.id),
  });

  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState(tier.label);
  const [isColorOpen, setIsColorOpen] = useState(false);
  const colorPopoverRef = useRef<HTMLDivElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditingLabel) {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }
  }, [isEditingLabel]);

  useEffect(() => {
    if (!isColorOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        colorPopoverRef.current &&
        !colorPopoverRef.current.contains(event.target as Node)
      ) {
        setIsColorOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsColorOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isColorOpen]);

  const startEditLabel = () => {
    setDraftLabel(tier.label);
    setIsEditingLabel(true);
  };

  const commitLabel = () => {
    setIsEditingLabel(false);
    const trimmed = draftLabel.trim();
    if (trimmed && trimmed !== tier.label) {
      onUpdateRow(tier.id, { label: trimmed });
    }
  };

  const cancelLabel = () => {
    setIsEditingLabel(false);
    setDraftLabel(tier.label);
  };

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
        className="flex w-24 shrink-0 items-center justify-center border-r border-zinc-800 px-2 py-2 text-center sm:w-28"
      >
        {isEditingLabel ? (
          <input
            ref={labelInputRef}
            type="text"
            value={draftLabel}
            maxLength={24}
            onChange={(e) => setDraftLabel(e.target.value)}
            onBlur={commitLabel}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitLabel();
              } else if (e.key === 'Escape') {
                cancelLabel();
              }
            }}
            style={{ color: textColor }}
            className="w-full rounded bg-black/15 px-1.5 py-1 text-center text-base font-bold outline-none ring-2 ring-black/30"
          />
        ) : (
          <button
            type="button"
            onClick={startEditLabel}
            title="クリックしてラベルを編集"
            className="h-full w-full cursor-text rounded px-1 py-1 text-lg font-bold break-words transition hover:bg-black/10"
          >
            {tier.label}
          </button>
        )}
      </div>

      <SortableContext items={tier.items} strategy={rectSortingStrategy}>
        <div
          ref={setNodeRef}
          style={{ minHeight: minRowHeight }}
          className={`flex flex-1 flex-wrap content-start items-center gap-2 p-2 transition-colors ${
            isOver
              ? 'bg-amber-500/10 ring-2 ring-inset ring-amber-400/70'
              : 'bg-zinc-900/90'
          }`}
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
      </SortableContext>

      <div
        data-export-ignore="true"
        className="relative flex w-12 shrink-0 flex-col items-center justify-center gap-1 border-l border-zinc-800 bg-zinc-950/70 py-1.5"
      >
        <div ref={colorPopoverRef} className="relative">
          <button
            type="button"
            onClick={() => setIsColorOpen((v) => !v)}
            title="行の色を変更"
            className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Palette className="h-3.5 w-3.5" />
          </button>

          {isColorOpen && (
            <div className="absolute top-0 right-9 z-30 w-44 rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 shadow-xl">
              <div className="mb-2 grid grid-cols-4 gap-1.5">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      onUpdateRow(tier.id, { color: preset });
                      setIsColorOpen(false);
                    }}
                    title={preset}
                    style={{ backgroundColor: preset }}
                    className={`h-7 w-full rounded border transition hover:scale-105 ${
                      tier.color.toLowerCase() === preset
                        ? 'border-white ring-2 ring-amber-400'
                        : 'border-zinc-700'
                    }`}
                  />
                ))}
              </div>
              <label className="flex items-center justify-between gap-2 border-t border-zinc-800 pt-2 text-xs text-zinc-400">
                <span>カスタム色</span>
                <input
                  type="color"
                  value={tier.color}
                  onChange={(e) =>
                    onUpdateRow(tier.id, { color: e.target.value })
                  }
                  className="h-6 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={() => onMoveRow(tier.id, 'up')}
            title="上へ移動"
            className="flex h-6 w-5 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={() => onMoveRow(tier.id, 'down')}
            title="下へ移動"
            className="flex h-6 w-5 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={!canDelete}
          onClick={() => onDeleteRow(tier.id)}
          title={
            canDelete
              ? 'この行を削除（アイコンは未配置に戻ります）'
              : '最後の 1 行は削除できません'
          }
          className="flex h-7 w-7 items-center justify-center rounded text-zinc-500 transition hover:bg-red-950/60 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-25"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
