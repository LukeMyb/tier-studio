import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createTierList,
  deleteTierList,
  fetchPacks,
  fetchTierList,
  renameTierList,
  saveTierList,
  saveTierListKeepalive,
} from '../api/client';
import type {
  PackSummary,
  TierDetailResponse,
  TierListData,
  TierSettings,
} from '../types/tier';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const STORAGE_PACK_KEY = 'tier-studio:selectedPackId';
const STORAGE_TIERS_BY_PACK_KEY = 'tier-studio:selectedTierByPack';
const AUTOSAVE_DEBOUNCE_MS = 400;

const NEW_ROW_COLORS = [
  '#7fff7f',
  '#7fffff',
  '#7fbfff',
  '#bf7fff',
  '#ff7fff',
  '#ff7f7f',
  '#ffbf7f',
  '#ffdf7f',
];

interface PendingSave {
  packId: string;
  tierId: string;
  tierList: TierListData;
}

function loadSavedPackId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_PACK_KEY);
  } catch {
    return null;
  }
}

function loadSavedTiersByPack(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_TIERS_BY_PACK_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.length > 0) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function loadSavedTierIdForPack(packId: string): string | undefined {
  return loadSavedTiersByPack()[packId];
}

function saveSelection(packId: string, tierId: string): void {
  try {
    window.localStorage.setItem(STORAGE_PACK_KEY, packId);
    const current = loadSavedTiersByPack();
    current[packId] = tierId;
    window.localStorage.setItem(
      STORAGE_TIERS_BY_PACK_KEY,
      JSON.stringify(current),
    );
  } catch {
    // Ignore storage quota or access errors
  }
}

function pickInitialPack(packs: PackSummary[]): PackSummary | null {
  if (packs.length === 0) {
    return null;
  }
  const savedPackId = loadSavedPackId();
  return packs.find((p) => p.id === savedPackId) ?? packs[0];
}

function pickTierForPack(pack: PackSummary, preferredTierId?: string): string {
  if (preferredTierId && pack.tiers.some((t) => t.id === preferredTierId)) {
    return preferredTierId;
  }
  return pack.tiers[0]?.id ?? 'default';
}

function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, 'ja', { numeric: true, sensitivity: 'base' });
}

export function useTierStudio() {
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [selectedTierId, setSelectedTierId] = useState<string>('default');
  const [detail, setDetail] = useState<TierDetailResponse | null>(null);
  const [isLoadingPacks, setIsLoadingPacks] = useState(true);
  const [isRescanning, setIsRescanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanVersion, setScanVersion] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const pendingSaveRef = useRef<PendingSave | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const saveSeqRef = useRef(0);
  const detailRef = useRef<TierDetailResponse | null>(null);
  const selectedPackIdRef = useRef<string | null>(null);
  const selectedTierIdRef = useRef<string>('default');

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  useEffect(() => {
    selectedPackIdRef.current = selectedPackId;
    selectedTierIdRef.current = selectedTierId;
  }, [selectedPackId, selectedTierId]);

  const isLoadingTier = Boolean(
    selectedPackId &&
      !error &&
      (!detail ||
        detail.packId !== selectedPackId ||
        detail.tierId !== selectedTierId),
  );

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const executeSave = useCallback(async () => {
    clearDebounceTimer();
    const pending = pendingSaveRef.current;
    if (!pending) {
      return;
    }

    const seq = ++saveSeqRef.current;
    setSaveStatus('saving');
    setSaveError(null);

    try {
      const saved = await saveTierList(
        pending.packId,
        pending.tierId,
        pending.tierList,
      );

      if (saveSeqRef.current === seq) {
        pendingSaveRef.current = null;
        setSaveStatus('saved');
        setDetail((prev) => {
          if (
            !prev ||
            prev.packId !== saved.packId ||
            prev.tierId !== saved.tierId
          ) {
            return prev;
          }
          return {
            ...prev,
            tierList: {
              ...prev.tierList,
              updatedAt: saved.tierList.updatedAt,
            },
          };
        });
        setPacks((prevPacks) =>
          prevPacks.map((pack) => {
            if (pack.id !== saved.packId) return pack;
            return {
              ...pack,
              tiers: pack.tiers.map((t) =>
                t.id === saved.tierId
                  ? {
                      ...t,
                      title: saved.tierList.title,
                      updatedAt: saved.tierList.updatedAt,
                    }
                  : t,
              ),
            };
          }),
        );
      }
    } catch (err: unknown) {
      if (saveSeqRef.current === seq) {
        const message =
          err instanceof Error ? err.message : '保存に失敗しました';
        setSaveStatus('error');
        setSaveError(message);
      }
    }
  }, [clearDebounceTimer]);

  const flushSave = useCallback(async () => {
    await executeSave();
  }, [executeSave]);

  const applyPacksList = useCallback(
    (nextPacks: PackSummary[], preserveSelection: boolean) => {
      setPacks(nextPacks);

      if (nextPacks.length === 0) {
        setSelectedPackId(null);
        setDetail(null);
        return;
      }

      const prevPackId = selectedPackIdRef.current;
      const targetPack = preserveSelection
        ? (nextPacks.find((p) => p.id === prevPackId) ?? nextPacks[0])
        : pickInitialPack(nextPacks);

      if (!targetPack) {
        setSelectedPackId(null);
        return;
      }

      const preferredTierId =
        preserveSelection && targetPack.id === prevPackId
          ? selectedTierIdRef.current
          : loadSavedTierIdForPack(targetPack.id);

      setSelectedPackId(targetPack.id);
      setSelectedTierId(pickTierForPack(targetPack, preferredTierId));
    },
    [],
  );

  // Initial pack list load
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

  // Load selected tier list (does not trigger save)
  useEffect(() => {
    if (!selectedPackId) {
      return;
    }
    saveSelection(selectedPackId, selectedTierId);

    const controller = new AbortController();

    fetchTierList(selectedPackId, selectedTierId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetail(data);
          setError(null);
          setSaveStatus('idle');
          setSaveError(null);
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

  // Flush pending save with keepalive on page unload / tab hide
  useEffect(() => {
    const flushKeepalive = () => {
      const pending = pendingSaveRef.current;
      if (!pending) {
        return;
      }
      clearDebounceTimer();
      saveTierListKeepalive(pending.packId, pending.tierId, pending.tierList);
      pendingSaveRef.current = null;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushKeepalive();
      }
    };

    window.addEventListener('beforeunload', flushKeepalive);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flushKeepalive);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearDebounceTimer();
    };
  }, [clearDebounceTimer]);

  const setTierListTransient = useCallback(
    (updater: (prev: TierListData) => TierListData) => {
      setDetail((prev) => {
        if (!prev) {
          return prev;
        }
        const nextTierList = updater(prev.tierList);
        if (nextTierList === prev.tierList) {
          return prev;
        }
        return {
          ...prev,
          tierList: nextTierList,
        };
      });
    },
    [],
  );

  const commitTierList = useCallback(
    (nextTierList: TierListData) => {
      const current = detailRef.current;
      if (!current) {
        return;
      }

      setDetail((prev) =>
        prev ? { ...prev, tierList: nextTierList } : prev,
      );

      pendingSaveRef.current = {
        packId: current.packId,
        tierId: current.tierId,
        tierList: nextTierList,
      };
      saveSeqRef.current += 1;
      setSaveStatus('dirty');
      setSaveError(null);

      clearDebounceTimer();
      debounceTimerRef.current = window.setTimeout(() => {
        void executeSave();
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [clearDebounceTimer, executeSave],
  );

  const selectPack = useCallback(
    async (packId: string) => {
      await flushSave();
      const pack = packs.find((p) => p.id === packId);
      setError(null);
      setSaveStatus('idle');
      setSaveError(null);
      setSelectedPackId(packId);
      if (pack) {
        const savedTierId = loadSavedTierIdForPack(packId);
        setSelectedTierId(pickTierForPack(pack, savedTierId));
      } else {
        setSelectedTierId('default');
      }
    },
    [flushSave, packs],
  );

  const selectTier = useCallback(
    async (tierId: string) => {
      await flushSave();
      setError(null);
      setSaveStatus('idle');
      setSaveError(null);
      setSelectedTierId(tierId);
    },
    [flushSave],
  );

  const rescan = useCallback(async () => {
    setIsRescanning(true);
    setError(null);
    try {
      await flushSave();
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
  }, [applyPacksList, flushSave]);

  const retrySave = useCallback(() => {
    void flushSave();
  }, [flushSave]);

  const mutateTierList = useCallback(
    (updater: (prev: TierListData) => TierListData) => {
      const current = detailRef.current;
      if (!current) {
        return;
      }
      const next = updater(current.tierList);
      if (next !== current.tierList) {
        commitTierList(next);
      }
    },
    [commitTierList],
  );

  const updateTitle = useCallback(
    (title: string) => {
      const trimmed = title.trim();
      if (!trimmed) {
        return;
      }
      mutateTierList((prev) =>
        prev.title === trimmed ? prev : { ...prev, title: trimmed },
      );
    },
    [mutateTierList],
  );

  const updateSettings = useCallback(
    (patch: Partial<TierSettings>) => {
      mutateTierList((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
    },
    [mutateTierList],
  );

  const updateTierRow = useCallback(
    (tierId: string, patch: { label?: string; color?: string }) => {
      mutateTierList((prev) => ({
        ...prev,
        tiers: prev.tiers.map((tier) =>
          tier.id === tierId ? { ...tier, ...patch } : tier,
        ),
      }));
    },
    [mutateTierList],
  );

  const moveTierRow = useCallback(
    (tierId: string, direction: 'up' | 'down') => {
      mutateTierList((prev) => {
        const index = prev.tiers.findIndex((t) => t.id === tierId);
        if (index === -1) {
          return prev;
        }
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= prev.tiers.length) {
          return prev;
        }
        const nextTiers = [...prev.tiers];
        const [moved] = nextTiers.splice(index, 1);
        nextTiers.splice(targetIndex, 0, moved);
        return { ...prev, tiers: nextTiers };
      });
    },
    [mutateTierList],
  );

  const addTierRow = useCallback(() => {
    mutateTierList((prev) => {
      const existingIds = new Set(prev.tiers.map((t) => t.id));
      let suffix = prev.tiers.length + 1;
      let newId = `tier-${Date.now()}-${suffix}`;
      while (existingIds.has(newId)) {
        suffix += 1;
        newId = `tier-${Date.now()}-${suffix}`;
      }
      const nextColor = NEW_ROW_COLORS[prev.tiers.length % NEW_ROW_COLORS.length];
      const defaultLabels = ['S', 'A', 'B', 'C', 'D', 'E', 'F'];
      const existingLabels = new Set(prev.tiers.map((t) => t.label));
      const suggestedLabel =
        defaultLabels.find((label) => !existingLabels.has(label)) ??
        `Tier ${prev.tiers.length + 1}`;

      return {
        ...prev,
        tiers: [
          ...prev.tiers,
          {
            id: newId,
            label: suggestedLabel,
            color: nextColor,
            items: [],
          },
        ],
      };
    });
  }, [mutateTierList]);

  const deleteTierRow = useCallback(
    (tierId: string) => {
      mutateTierList((prev) => {
        if (prev.tiers.length <= 1) {
          return prev;
        }
        const target = prev.tiers.find((t) => t.id === tierId);
        if (!target) {
          return prev;
        }
        return {
          ...prev,
          tiers: prev.tiers.filter((t) => t.id !== tierId),
          unrankedOrder: [...prev.unrankedOrder, ...target.items],
        };
      });
    },
    [mutateTierList],
  );

  const resetAllToUnranked = useCallback(() => {
    const current = detailRef.current;
    if (!current) {
      return;
    }
    const initialOrder = Object.keys(current.items).sort(compareNatural);
    mutateTierList((prev) => {
      const placedCount = prev.tiers.reduce((sum, t) => sum + t.items.length, 0);
      const isAlreadyDefault =
        placedCount === 0 &&
        prev.unrankedOrder.length === initialOrder.length &&
        prev.unrankedOrder.every((id, idx) => id === initialOrder[idx]);
      if (isAlreadyDefault) {
        return prev;
      }
      return {
        ...prev,
        tiers: prev.tiers.map((t) => ({ ...t, items: [] })),
        unrankedOrder: initialOrder,
      };
    });
  }, [mutateTierList]);

  const createTier = useCallback(
    async (payload: { id: string; title: string; copyFrom?: string }) => {
      if (!selectedPackId) {
        throw new Error('パックが選択されていません');
      }
      await flushSave();
      const created = await createTierList(selectedPackId, payload);
      const nextPacks = await fetchPacks();
      setPacks(nextPacks);
      setError(null);
      setSaveStatus('idle');
      setSaveError(null);
      setSelectedTierId(created.tierId);
    },
    [flushSave, selectedPackId],
  );

  const renameTier = useCallback(
    async (tierId: string, payload: { id: string; title: string }) => {
      if (!selectedPackId) {
        throw new Error('パックが選択されていません');
      }
      await flushSave();
      const renamed = await renameTierList(selectedPackId, tierId, payload);
      setPacks((prevPacks) =>
        prevPacks.map((pack) =>
          pack.id === renamed.packId ? { ...pack, tiers: renamed.tiers } : pack,
        ),
      );
      setDetail((prev) => {
        if (
          !prev ||
          prev.packId !== renamed.packId ||
          prev.tierId !== renamed.oldTierId
        ) {
          return prev;
        }
        return {
          ...prev,
          tierId: renamed.tierId,
          tierList: renamed.tierList,
        };
      });
      setError(null);
      setSaveStatus('saved');
      setSaveError(null);
      if (renamed.tierId !== selectedTierIdRef.current) {
        setSelectedTierId(renamed.tierId);
      }
    },
    [flushSave, selectedPackId],
  );

  const deleteTier = useCallback(
    async (tierId: string) => {
      if (!selectedPackId) {
        return;
      }
      const pending = pendingSaveRef.current;
      if (
        pending &&
        pending.packId === selectedPackId &&
        pending.tierId === tierId
      ) {
        clearDebounceTimer();
        pendingSaveRef.current = null;
        saveSeqRef.current += 1;
      } else {
        await flushSave();
      }

      const result = await deleteTierList(selectedPackId, tierId);
      const nextPacks = await fetchPacks();
      setPacks(nextPacks);
      setError(null);
      setSaveStatus('idle');
      setSaveError(null);

      const fallbackTierId = result.tiers[0]?.id ?? 'default';
      setSelectedTierId(fallbackTierId);
    },
    [clearDebounceTimer, flushSave, selectedPackId],
  );

  return {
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
  };
}
