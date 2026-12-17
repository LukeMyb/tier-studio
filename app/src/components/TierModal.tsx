import { Copy, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type TierModalMode = 'create' | 'duplicate';

interface TierModalProps {
  mode: TierModalMode;
  packId: string;
  sourceTierId: string;
  sourceTitle: string;
  existingTierIds: string[];
  onClose: () => void;
  onSubmit: (payload: {
    id: string;
    title: string;
    copyFrom?: string;
  }) => Promise<void>;
}

const INVALID_ID_CHARS = /[<>:"/\\|?*]/;

function validateTierIdInput(id: string, existingIds: string[]): string | null {
  const trimmed = id.trim();
  if (!trimmed) {
    return 'Tier ID を入力してください（例: pve, pvp）';
  }
  if (trimmed.toLowerCase().endsWith('.json')) {
    return '末尾に .json は付けずに入力してください';
  }
  if (
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    INVALID_ID_CHARS.test(trimmed) ||
    trimmed.endsWith('.') ||
    trimmed.endsWith(' ')
  ) {
    return 'ファイル名に使えない文字が含まれています';
  }
  if (existingIds.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) {
    return `「${trimmed}」は既に存在します`;
  }
  return null;
}

export function TierModal({
  mode,
  packId,
  sourceTierId,
  sourceTitle,
  existingTierIds,
  onClose,
  onSubmit,
}: TierModalProps) {
  const defaultId = mode === 'duplicate' ? `${sourceTierId}-copy` : '';
  const defaultTitle =
    mode === 'duplicate' ? `${sourceTitle} (コピー)` : '';

  const [id, setId] = useState(defaultId);
  const [title, setTitle] = useState(defaultTitle);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    idInputRef.current?.focus();
    idInputRef.current?.select();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validateTierIdInput(id, existingTierIds);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const trimmedId = id.trim();
    const trimmedTitle = title.trim() || trimmedId;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await onSubmit({
        id: trimmedId,
        title: trimmedTitle,
        copyFrom: mode === 'duplicate' ? sourceTierId : undefined,
      });
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Tier 表の作成に失敗しました';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDuplicate = mode === 'duplicate';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            {isDuplicate ? (
              <Copy className="h-4 w-4 text-amber-400" />
            ) : (
              <Plus className="h-4 w-4 text-amber-400" />
            )}
            <h2
              id="tier-modal-title"
              className="text-sm font-semibold text-zinc-100"
            >
              {isDuplicate ? 'Tier 表を複製' : '新規 Tier 表を作成'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {isDuplicate && (
            <p className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-400">
              複製元:{' '}
              <span className="font-medium text-zinc-200">
                {sourceTitle} ({sourceTierId})
              </span>
            </p>
          )}

          <div>
            <label
              htmlFor="tier-id-input"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Tier ID（ファイル名）<span className="ml-1 text-red-400">*</span>
            </label>
            <input
              id="tier-id-input"
              ref={idInputRef}
              type="text"
              value={id}
              maxLength={64}
              placeholder="例: pve, pvp, raid-2026"
              onChange={(e) => {
                setId(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400"
            />
            <p className="mt-1 truncate text-[11px] text-zinc-500">
              保存先: packs/{packId}/tiers/{id.trim() || '<tier-id>'}.json
            </p>
          </div>

          <div>
            <label
              htmlFor="tier-title-input"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              表示タイトル（省略時は Tier ID）
            </label>
            <input
              id="tier-title-input"
              type="text"
              value={title}
              maxLength={80}
              placeholder="例: PvE 攻略 Tier表"
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400"
            />
          </div>

          {errorMessage && (
            <p className="rounded-md border border-red-900/70 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {errorMessage}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-md bg-amber-500 px-4 py-1.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              {isSubmitting
                ? '作成中...'
                : isDuplicate
                  ? '複製して開く'
                  : '作成して開く'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
