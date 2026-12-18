import type {
  PackSummary,
  TierDetailResponse,
  TierListData,
  TierListSummary,
} from '../types/tier';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `HTTP ${response.status}`;
    throw new ApiError(response.status, message);
  }

  return parsed as T;
}

export async function fetchPacks(signal?: AbortSignal): Promise<PackSummary[]> {
  const data = await requestJson<{ packs: PackSummary[] }>('/api/packs', {
    signal,
  });
  return data.packs;
}

export async function fetchTierList(
  packId: string,
  tierId: string,
  signal?: AbortSignal,
): Promise<TierDetailResponse> {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers/${encodeURIComponent(tierId)}`;
  return requestJson<TierDetailResponse>(url, { signal });
}

export async function saveTierList(
  packId: string,
  tierId: string,
  tierList: TierListData,
): Promise<{ packId: string; tierId: string; tierList: TierListData }> {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers/${encodeURIComponent(tierId)}`;
  return requestJson<{ packId: string; tierId: string; tierList: TierListData }>(
    url,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(tierList),
    },
  );
}

export function saveTierListKeepalive(
  packId: string,
  tierId: string,
  tierList: TierListData,
): void {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers/${encodeURIComponent(tierId)}`;
  void fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(tierList),
    keepalive: true,
  }).catch(() => undefined);
}

export async function createTierList(
  packId: string,
  payload: { id: string; title: string; copyFrom?: string },
): Promise<{ packId: string; tierId: string; tierList: TierListData }> {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers`;
  return requestJson<{ packId: string; tierId: string; tierList: TierListData }>(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function renameTierList(
  packId: string,
  tierId: string,
  payload: { id: string; title: string },
): Promise<{
  packId: string;
  oldTierId: string;
  tierId: string;
  tierList: TierListData;
  tiers: TierListSummary[];
}> {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers/${encodeURIComponent(tierId)}`;
  return requestJson<{
    packId: string;
    oldTierId: string;
    tierId: string;
    tierList: TierListData;
    tiers: TierListSummary[];
  }>(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function deleteTierList(
  packId: string,
  tierId: string,
): Promise<{ packId: string; deletedTierId: string; tiers: TierListSummary[] }> {
  const url = `/api/packs/${encodeURIComponent(packId)}/tiers/${encodeURIComponent(tierId)}`;
  return requestJson<{
    packId: string;
    deletedTierId: string;
    tiers: TierListSummary[];
  }>(url, {
    method: 'DELETE',
  });
}

export async function saveExportPng(
  packId: string,
  dataUrl: string,
  label?: string,
): Promise<{ packId: string; filename: string; relativePath: string }> {
  const url = `/api/packs/${encodeURIComponent(packId)}/exports`;
  return requestJson<{
    packId: string;
    filename: string;
    relativePath: string;
  }>(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ dataUrl, label }),
  });
}

export function buildIconUrl(baseUrl: string, cacheBust?: number): string {
  if (!cacheBust) {
    return baseUrl;
  }
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}v=${cacheBust}`;
}
