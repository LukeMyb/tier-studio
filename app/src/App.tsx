import { AlertCircle, FolderOpen, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchPacks, fetchTierList } from './api/client';
import { Header } from './components/Header';
import { TierBoard } from './components/TierBoard';
import { UnrankedPool } from './components/UnrankedPool';
import type { PackSummary, TierDetailResponse } from './types/tier';

const STORAGE_PACK_KEY = 'tier-studio:selectedPackId';
const STORAGE_TIER_KEY = 'tier-studio:selectedTierId';

function pickInitialPack(packs: PackSummary[]): PackSummary | null {
  if (packs.length === 0) {
    return null;
  }
  const savedPackId = sessionStorage.getItem(STORAGE_PACK_KEY);
  return packs.find((p) => p.id === savedPackId) ?? packs[0];
}

function pickTierForPack(pack: PackSummary, preferredTierId?: string): string {
  if (preferredTierId && pack.tiers.some((t) => t.id === preferredTierId)) {
    return preferredTierId;
  }
  return pack.tiers[0]?.id ?? 'default';
}

export default function App() {
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [selectedTierId, setSelectedTierId] = useState<string>('default');
  const [detail, setDetail] = useState<TierDetailResponse | null>(null);
  const [isLoadingPacks, setIsLoadingPacks] = useState(true);
  const [isRescanning, setIsRescanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanVersion, setScanVersion] = useState(0);

  const isLoadingTier = Boolean(
    selectedPackId &&
      !error &&
      (!detail ||
        detail.packId !== selectedPackId ||
        detail.tierId !== selectedTierId),
  );

  const applyPacksList = useCallback(
    (nextPacks: PackSummary[], preserveSelection: boolean) => {
      setPacks(nextPacks);

      if (nextPacks.length === 0) {
        setSelectedPackId(null);
        setDetail(null);
        return;
      }

      setSelectedPackId((prevPackId) => {
        const targetPack = preserveSelection
          ? (nextPacks.find((p) => p.id === prevPackId) ?? nextPacks[0])
          : pickInitialPack(nextPacks);
        if (!targetPack) {
          return null;
        }
        const savedTierId =
          sessionStorage.getItem(STORAGE_TIER_KEY) ?? undefined;
        setSelectedTierId((prevTierId) =>
          pickTierForPack(
            targetPack,
            preserveSelection ? prevTierId : savedTierId,
          ),
        );
        return targetPack.id;
      });
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();

    fetchPacks(controller.signal)
      .then((nextPacks) => {
        if (!controller.signal.aborted) {
          applyPacksList(nextPacks, false);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'パック一覧の取得に失敗しました';
        setError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingPacks(false);
        }
      });

    return () => controller.abort();
  }, [applyPacksList]);

  useEffect(() => {
    if (!selectedPackId) {
      return;
    }
    sessionStorage.setItem(STORAGE_PACK_KEY, selectedPackId);
    sessionStorage.setItem(STORAGE_TIER_KEY, selectedTierId);

    const controller = new AbortController();

    fetchTierList(selectedPackId, selectedTierId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetail(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Tier 表の読み込みに失敗しました';
        setError(message);
      });

    return () => controller.abort();
  }, [selectedPackId, selectedTierId, scanVersion]);

  const handleSelectPack = (packId: string) => {
    const pack = packs.find((p) => p.id === packId);
    setError(null);
    setSelectedPackId(packId);
    if (pack) {
      setSelectedTierId(pickTierForPack(pack));
    } else {
      setSelectedTierId('default');
    }
  };

  const handleSelectTier = (tierId: string) => {
    setError(null);
    setSelectedTierId(tierId);
  };

  const handleRescan = async () => {
    setIsRescanning(true);
    setError(null);
    try {
      const nextPacks = await fetchPacks();
      applyPacksList(nextPacks, true);
      setScanVersion((v) => v + 1);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : '再スキャンに失敗しました';
      setError(message);
    } finally {
      setIsRescanning(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Header
        packs={packs}
        selectedPackId={selectedPackId}
        selectedTierId={selectedTierId}
        isRescanning={isRescanning}
        onSelectPack={handleSelectPack}
        onSelectTier={handleSelectTier}
        onRescan={handleRescan}
      />

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6">
        {error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-900/70 bg-red-950/40 p-4 text-sm text-red-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div>
                <p className="font-medium">読み込みエラー</p>
                <p className="mt-0.5 text-red-300/90">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRescan}
              className="shrink-0 rounded-md border border-red-700/70 px-3 py-1 text-xs font-medium text-red-100 hover:bg-red-900/40"
            >
              再試行
            </button>
          </div>
        )}

        {isLoadingPacks ? (
          <div className="flex min-h-64 items-center justify-center text-sm text-zinc-400">
            パックを読み込み中...
          </div>
        ) : packs.length === 0 ? (
          <section className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800 text-amber-400">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-100">
              アイコンパックが見つかりません
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                packs/&lt;pack-id&gt;/icons/
              </code>{' '}
              に画像ファイル（.png / .webp / .jpg）を配置し、「再スキャン」を押してください。
            </p>
            <button
              type="button"
              onClick={handleRescan}
              disabled={isRescanning}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRescanning ? 'animate-spin' : ''}`}
              />
              <span>再スキャン</span>
            </button>
          </section>
        ) : isLoadingTier && !detail ? (
          <div className="flex min-h-64 items-center justify-center text-sm text-zinc-400">
            Tier 表を読み込み中...
          </div>
        ) : detail ? (
          <>
            {detail.description && (
              <p className="text-sm text-zinc-400">{detail.description}</p>
            )}
            <TierBoard
              tierList={detail.tierList}
              itemsMap={detail.items}
              cacheBust={scanVersion}
            />
            <UnrankedPool
              unrankedOrder={detail.tierList.unrankedOrder}
              itemsMap={detail.items}
              iconSize={detail.tierList.settings.iconSize}
              showLabels={detail.tierList.settings.showLabels}
              cacheBust={scanVersion}
            />
          </>
        ) : null}
      </main>
    </div>
  );
}
