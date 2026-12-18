import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FolderDown,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { SaveStatus } from '../hooks/useTierStudio';
import type { PackSummary } from '../types/tier';

interface HeaderProps {
  packs: PackSummary[];
  selectedPackId: string | null;
  selectedTierId: string;
  isRescanning: boolean;
  isExporting: boolean;
  canExport: boolean;
  saveStatus: SaveStatus;
  saveError: string | null;
  onSelectPack: (packId: string) => void;
  onSelectTier: (tierId: string) => void;
  onOpenRenameTier: () => void;
  onOpenCreateTier: () => void;
  onOpenDuplicateTier: () => void;
  onDeleteTier: (tierId: string) => void;
  onRescan: () => void;
  onRetrySave: () => void;
  onDownloadPng: () => void;
  onSavePngToExports: () => void;
}

function formatTierOptionLabel(title: string, id: string): string {
  return title === id ? title : `${title} (${id})`;
}

function SaveStatusBadge({
  status,
  error,
  onRetry,
}: {
  status: SaveStatus;
  error: string | null;
  onRetry: () => void;
}) {
  if (status === 'idle') {
    return null;
  }

  if (status === 'dirty') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        未保存
      </span>
    );
  }

  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
        保存中...
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
        <Check className="h-3.5 w-3.5" />
        保存済み
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onRetry}
      title={error ?? '保存エラー'}
      className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-200 transition hover:bg-red-500/25"
    >
      <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
      保存エラー（再試行）
    </button>
  );
}

export function Header({
  packs,
  selectedPackId,
  selectedTierId,
  isRescanning,
  isExporting,
  canExport,
  saveStatus,
  saveError,
  onSelectPack,
  onSelectTier,
  onOpenRenameTier,
  onOpenCreateTier,
  onOpenDuplicateTier,
  onDeleteTier,
  onRescan,
  onRetrySave,
  onDownloadPng,
  onSavePngToExports,
}: HeaderProps) {
  const currentPack = packs.find((p) => p.id === selectedPackId) ?? null;
  const currentTierSummary =
    currentPack?.tiers.find((t) => t.id === selectedTierId) ?? null;
  const canDeleteTier = Boolean(currentPack && currentPack.tiers.length > 1);

  const handleDeleteClick = () => {
    if (!canDeleteTier) {
      return;
    }
    const displayLabel = currentTierSummary
      ? formatTierOptionLabel(currentTierSummary.title, currentTierSummary.id)
      : selectedTierId;
    const ok = window.confirm(
      `Tier 表「${displayLabel}」を削除しますか？\n対応する JSON ファイルが削除されます。`,
    );
    if (ok) {
      onDeleteTier(selectedTierId);
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Layers className="h-4 w-4" />
          </div>
          <h1 className="text-base font-bold tracking-tight text-zinc-100">
            tier-studio
          </h1>
          <SaveStatusBadge
            status={saveStatus}
            error={saveError}
            onRetry={onRetrySave}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {packs.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-zinc-400">
              <span>パック</span>
              <select
                value={selectedPackId ?? ''}
                onChange={(e) => onSelectPack(e.target.value)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
              >
                {packs.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.name} ({pack.iconCount})
                  </option>
                ))}
              </select>
            </label>
          )}

          {currentPack && currentPack.tiers.length > 0 && (
            <div className="flex items-center gap-1.5">
              <label className="flex items-center gap-2 text-xs text-zinc-400">
                <span>Tier表</span>
                <select
                  value={selectedTierId}
                  onChange={(e) => onSelectTier(e.target.value)}
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                >
                  {currentPack.tiers.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {formatTierOptionLabel(tier.title, tier.id)}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={onOpenRenameTier}
                title="現在の Tier 表の名前・ID を編集"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 transition hover:border-amber-400/70 hover:bg-zinc-800 hover:text-amber-300"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onOpenCreateTier}
                title="新規 Tier 表を作成"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 transition hover:border-amber-400/70 hover:bg-zinc-800 hover:text-amber-300"
              >
                <Plus className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenDuplicateTier}
                title="現在の Tier 表を複製"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 transition hover:border-amber-400/70 hover:bg-zinc-800 hover:text-amber-300"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleDeleteClick}
                disabled={!canDeleteTier}
                title={
                  canDeleteTier
                    ? '現在の Tier 表を削除'
                    : '最後の 1 つは削除できません'
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-400 transition hover:border-red-500/60 hover:bg-red-950/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onRescan}
            disabled={isRescanning}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRescanning ? 'animate-spin' : ''}`}
            />
            <span>アイコン再スキャン</span>
          </button>

          {canExport && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onDownloadPng}
                disabled={isExporting}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>PNG エクスポート</span>
              </button>

              <button
                type="button"
                onClick={onSavePngToExports}
                disabled={isExporting}
                title={
                  selectedPackId
                    ? `packs/${selectedPackId}/exports/ へ直接保存`
                    : 'exports フォルダへ保存'
                }
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition hover:border-amber-400/70 hover:bg-zinc-800 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <FolderDown className="h-4 w-4" />
                <span className="hidden sm:inline">フォルダ保存</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
