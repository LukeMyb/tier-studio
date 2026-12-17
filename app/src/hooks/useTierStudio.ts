import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchPacks,
  fetchTierList,
  saveTierList,
  saveTierListKeepalive,
} from '../api/client';
import type {
  PackSummary,
  TierDetailResponse,
  TierListData,
} from '../types/tier';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const STORAGE_PACK_KEY = 'tier-studio:selectedPackId';
const STORAGE_TIER_KEY = 'tier-studio:selectedTierId';
const AUTOSAVE_DEBOUNCE_MS = 400;

interface PendingSave {
  packId: string;
  tierId: string;
  tierList: TierListData;
}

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

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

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
    sessionStorage.setItem(STORAGE_PACK_KEY, selectedPackId);
    sessionStorage.setItem(STORAGE_TIER_KEY, selectedTierId);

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
        setSelectedTierId(pickTierForPack(pack));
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
  };
}
