import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { AlertCircle, CheckCircle2, FolderOpen, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { IconCardOverlay } from './components/IconCard';
import { TierBoard } from './components/TierBoard';
import { TierModal, type TierModalMode } from './components/TierModal';
import { UnrankedPool } from './components/UnrankedPool';
import { useExportPng } from './hooks/useExportPng';
import { useServerSession } from './hooks/useServerSession';
import { useTierStudio } from './hooks/useTierStudio';
import type { TierListData } from './types/tier';
import {
  UNRANKED_CONTAINER_ID,
  findItemContainer,
  hasPlacementChanged,
  moveItemBetweenContainers,
  reorderItemInContainer,
  resolveOverContainer,
  tierCollisionDetection,
} from './utils/dnd';

export default function App() {
  useServerSession();

  const {
    packs,
    selectedPackId,
    selectedTierId,
    detail,
    isLoadingPacks,
    isLoadingTier,
    isRescanning,
    error,
    scanVersion,
    saveStatus,
    saveError,
    selectPack,
    selectTier,
    rescan,
    retrySave,
    setTierListTransient,
    commitTierList,
    updateTitle,
    updateSettings,
    updateTierRow,
    moveTierRow,
    addTierRow,
    deleteTierRow,
    resetAllToUnranked,
    createTier,
    renameTier,
    deleteTier,
  } = useTierStudio();

  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [tierModalMode, setTierModalMode] = useState<TierModalMode | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const dragSnapshotRef = useRef<TierListData | null>(null);
  const boardRef = useRef<HTMLElement | null>(null);
  const { isExporting, downloadPng, savePngToExports } = useExportPng();

  useEffect(() => {
    if (!toastMessage) {
      return;
    }
    const timer = window.setTimeout(() => setToastMessage(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const isUnrankedFiltered = Boolean(searchQuery.trim() || selectedTag);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleSelectPack = (packId: string) => {
    setSearchQuery('');
    setSelectedTag(null);
    setActionError(null);
    void selectPack(packId);
  };

  const handleDeleteTier = async (tierId: string) => {
    setActionError(null);
    try {
      await deleteTier(tierId);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Tier 表の削除に失敗しました';
      setActionError(message);
    }
  };

  const handleDownloadPng = async () => {
    if (!boardRef.current || !selectedPackId) {
      return;
    }
    setActionError(null);
    try {
      const filename = await downloadPng(
        boardRef.current,
        selectedPackId,
        selectedTierId,
      );
      setToastMessage(`PNG をダウンロードしました: ${filename}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'PNG の書き出しに失敗しました';
      setActionError(message);
    }
  };

  const handleSavePngToExports = async () => {
    if (!boardRef.current || !selectedPackId) {
      return;
    }
    setActionError(null);
    try {
      const saved = await savePngToExports(
        boardRef.current,
        selectedPackId,
        selectedTierId,
      );
      setToastMessage(`保存しました: ${saved.relativePath}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'exports フォルダへの保存に失敗しました';
      setActionError(message);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    if (!detail) {
      return;
    }
    dragSnapshotRef.current = detail.tierList;
    setActiveDragId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) {
      return;
    }
    const activeId = String(active.id);
    const overId = String(over.id);

    setTierListTransient((prev) => {
      const fromContainer = findItemContainer(prev, activeId);
      const toContainer = resolveOverContainer(prev, overId);
      if (!fromContainer || !toContainer || fromContainer === toContainer) {
        return prev;
      }
      return moveItemBetweenContainers(
        prev,
        activeId,
        fromContainer,
        toContainer,
        overId,
      );
    });
  };

  const handleDragCancel = () => {
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    setActiveDragId(null);
    if (snapshot) {
      setTierListTransient(() => snapshot);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    setActiveDragId(null);

    if (!detail) {
      return;
    }

    let finalTierList = detail.tierList;

    if (over) {
      const activeId = String(active.id);
      const overId = String(over.id);
      const activeContainer = findItemContainer(finalTierList, activeId);
      const overContainer = resolveOverContainer(finalTierList, overId);

      if (activeContainer && overContainer) {
        if (activeContainer !== overContainer) {
          finalTierList = moveItemBetweenContainers(
            finalTierList,
            activeId,
            activeContainer,
            overContainer,
            overId,
          );
        } else if (activeId !== overId) {
          const skipFilteredUnrankedReorder =
            activeContainer === UNRANKED_CONTAINER_ID && isUnrankedFiltered;
          if (!skipFilteredUnrankedReorder) {
            finalTierList = reorderItemInContainer(
              finalTierList,
              activeContainer,
              activeId,
              overId,
            );
          }
        }
      }
    }

    if (snapshot && hasPlacementChanged(snapshot, finalTierList)) {
      commitTierList(finalTierList);
    } else if (snapshot) {
      setTierListTransient(() => snapshot);
    }
  };

  const activeItem =
    activeDragId && detail ? (detail.items[activeDragId] ?? null) : null;

  const placedCount = detail
    ? detail.tierList.tiers.reduce((sum, row) => sum + row.items.length, 0)
    : 0;

  const currentPack = packs.find((p) => p.id === selectedPackId) ?? null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Header
        packs={packs}
        selectedPackId={selectedPackId}
        selectedTierId={selectedTierId}
        isRescanning={isRescanning}
        isExporting={isExporting}
        canExport={Boolean(detail)}
        saveStatus={saveStatus}
        saveError={saveError}
        onSelectPack={handleSelectPack}
        onSelectTier={(tierId) => {
          setActionError(null);
          void selectTier(tierId);
        }}
        onOpenRenameTier={() => {
          setActionError(null);
          setTierModalMode('rename');
        }}
        onOpenCreateTier={() => {
          setActionError(null);
          setTierModalMode('create');
        }}
        onOpenDuplicateTier={() => {
          setActionError(null);
          setTierModalMode('duplicate');
        }}
        onDeleteTier={(tierId) => void handleDeleteTier(tierId)}
        onRescan={() => {
          setActionError(null);
          void rescan();
        }}
        onRetrySave={retrySave}
        onDownloadPng={() => void handleDownloadPng()}
        onSavePngToExports={() => void handleSavePngToExports()}
      />

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6">
        {toastMessage && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-800/70 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="rounded p-0.5 text-emerald-300/80 hover:bg-emerald-900/40 hover:text-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {(error || actionError) && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-900/70 bg-red-950/40 p-4 text-sm text-red-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div>
                <p className="font-medium">エラー</p>
                <p className="mt-0.5 text-red-300/90">{actionError ?? error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                void rescan();
              }}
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
              onClick={() => void rescan()}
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
          <DndContext
            sensors={sensors}
            collisionDetection={tierCollisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            {detail.description && (
              <p className="text-sm text-zinc-400">{detail.description}</p>
            )}
            <TierBoard
              boardRef={boardRef}
              tierList={detail.tierList}
              itemsMap={detail.items}
              cacheBust={scanVersion}
              onUpdateTitle={updateTitle}
              onUpdateRow={updateTierRow}
              onMoveRow={moveTierRow}
              onAddRow={addTierRow}
              onDeleteRow={deleteTierRow}
            />
            <UnrankedPool
              unrankedOrder={detail.tierList.unrankedOrder}
              itemsMap={detail.items}
              iconSize={detail.tierList.settings.iconSize}
              showLabels={detail.tierList.settings.showLabels}
              placedCount={placedCount}
              searchQuery={searchQuery}
              selectedTag={selectedTag}
              cacheBust={scanVersion}
              onSearchQueryChange={setSearchQuery}
              onSelectTag={setSelectedTag}
              onChangeIconSize={(iconSize) => updateSettings({ iconSize })}
              onToggleShowLabels={() =>
                updateSettings({ showLabels: !detail.tierList.settings.showLabels })
              }
              onResetAll={resetAllToUnranked}
            />
            <DragOverlay dropAnimation={null}>
              {activeItem ? (
                <IconCardOverlay
                  item={activeItem}
                  iconSize={detail.tierList.settings.iconSize}
                  showLabels={detail.tierList.settings.showLabels}
                  cacheBust={scanVersion}
                />
              ) : null}
            </DragOverlay>
          </DndContext>
        ) : null}
      </main>

      {tierModalMode && selectedPackId && detail && currentPack && (
        <TierModal
          mode={tierModalMode}
          packId={selectedPackId}
          sourceTierId={selectedTierId}
          sourceTitle={detail.tierList.title}
          existingTierIds={currentPack.tiers.map((t) => t.id)}
          onClose={() => setTierModalMode(null)}
          onSubmit={(payload) =>
            tierModalMode === 'rename'
              ? renameTier(selectedTierId, {
                  id: payload.id,
                  title: payload.title,
                })
              : createTier(payload)
          }
        />
      )}
    </div>
  );
}
