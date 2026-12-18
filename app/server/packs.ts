import fs from 'node:fs/promises';
import path from 'node:path';
import {
  HttpError,
  PACKS_DIR,
  atomicWriteFile,
  isImageFilename,
  renameWithRetry,
  resolveWithin,
  validatePathSegment,
  waitForPendingFileWrites,
} from './utils.ts';

export interface PackMetaItem {
  label?: string;
  tags?: string[];
}

export interface PackMetaJson {
  schemaVersion?: number;
  name?: string;
  description?: string;
  items?: Record<string, PackMetaItem>;
}

export interface PackItemInfo {
  filename: string;
  label: string;
  tags: string[];
  url: string;
}

export interface TierListSummary {
  id: string;
  title: string;
  updatedAt: string | null;
}

export interface PackSummary {
  id: string;
  name: string;
  description: string;
  iconCount: number;
  tiers: TierListSummary[];
}

export interface TierRowData {
  id: string;
  label: string;
  color: string;
  items: string[];
}

export interface TierSettings {
  iconSize: number;
  showLabels: boolean;
}

export interface TierListData {
  schemaVersion: 1;
  title: string;
  updatedAt: string;
  settings: TierSettings;
  tiers: TierRowData[];
  unrankedOrder: string[];
}

export interface TierDetailResponse {
  packId: string;
  tierId: string;
  packName: string;
  description: string;
  items: Record<string, PackItemInfo>;
  tierList: TierListData;
  synced: boolean;
}

const DEFAULT_TIER_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  color: string;
}> = [
  { id: 'tier-s', label: 'S', color: '#ff7f7f' },
  { id: 'tier-a', label: 'A', color: '#ffbf7f' },
  { id: 'tier-b', label: 'B', color: '#ffdf7f' },
  { id: 'tier-c', label: 'C', color: '#ffff7f' },
  { id: 'tier-d', label: 'D', color: '#bfff7f' },
];

const DEFAULT_ICON_SIZE = 72;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, 'ja', { numeric: true, sensitivity: 'base' });
}

function isEnoent(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'ENOENT'
  );
}

async function isDirectory(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function readPackMeta(packDir: string): Promise<PackMetaJson | null> {
  const metaPath = resolveWithin(packDir, 'pack.json');
  try {
    const raw = await fs.readFile(metaPath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as PackMetaJson;
  } catch (err) {
    if (!isEnoent(err)) {
      console.warn(`[tier-studio] Ignoring invalid pack.json at ${metaPath}:`, err);
    }
    return null;
  }
}

async function listIconFilenames(packDir: string): Promise<string[]> {
  const iconsDir = resolveWithin(packDir, 'icons');
  const entries = await fs.readdir(iconsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && isImageFilename(entry.name))
    .map((entry) => entry.name)
    .sort(compareNatural);
}

async function listTierSummaries(packDir: string): Promise<TierListSummary[]> {
  const tiersDir = resolveWithin(packDir, 'tiers');
  let entries;
  try {
    entries = await fs.readdir(tiersDir, { withFileTypes: true });
  } catch (err) {
    if (isEnoent(err)) {
      return [{ id: 'default', title: '総合Tier表', updatedAt: null }];
    }
    throw err;
  }

  const jsonFiles = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.name.startsWith('.') &&
        entry.name.toLowerCase().endsWith('.json'),
    )
    .map((entry) => entry.name);

  if (jsonFiles.length === 0) {
    return [{ id: 'default', title: '総合Tier表', updatedAt: null }];
  }

  const summaries: TierListSummary[] = [];
  for (const fileName of jsonFiles) {
    const id = fileName.slice(0, -'.json'.length);
    if (!id) {
      continue;
    }
    let title = id === 'default' ? '総合Tier表' : id;
    let updatedAt: string | null = null;
    try {
      const raw = await fs.readFile(resolveWithin(tiersDir, fileName), 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        if (typeof record.title === 'string' && record.title.trim()) {
          title = record.title;
        }
        if (typeof record.updatedAt === 'string') {
          updatedAt = record.updatedAt;
        }
      }
    } catch {
      // Malformed JSON still appears in the list so it can be recovered/inspected.
    }
    summaries.push({ id, title, updatedAt });
  }

  summaries.sort((a, b) => {
    if (a.id === 'default') return -1;
    if (b.id === 'default') return 1;
    return compareNatural(a.id, b.id);
  });

  return summaries;
}

export async function listPacks(): Promise<PackSummary[]> {
  let entries;
  try {
    entries = await fs.readdir(PACKS_DIR, { withFileTypes: true });
  } catch (err) {
    if (isEnoent(err)) {
      return [];
    }
    throw err;
  }

  const packs: PackSummary[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) {
      continue;
    }
    const packDir = resolveWithin(PACKS_DIR, entry.name);
    const iconsDir = resolveWithin(packDir, 'icons');
    if (!(await isDirectory(iconsDir))) {
      continue;
    }

    const [meta, icons, tiers] = await Promise.all([
      readPackMeta(packDir),
      listIconFilenames(packDir),
      listTierSummaries(packDir),
    ]);

    packs.push({
      id: entry.name,
      name:
        typeof meta?.name === 'string' && meta.name.trim()
          ? meta.name.trim()
          : entry.name,
      description:
        typeof meta?.description === 'string' ? meta.description.trim() : '',
      iconCount: icons.length,
      tiers,
    });
  }

  packs.sort((a, b) => compareNatural(a.id, b.id));
  return packs;
}

function buildItemsMap(
  packId: string,
  icons: string[],
  meta: PackMetaJson | null,
): Record<string, PackItemInfo> {
  const metaItems =
    meta?.items && typeof meta.items === 'object' ? meta.items : {};
  const result: Record<string, PackItemInfo> = {};

  for (const filename of icons) {
    const itemMeta = metaItems[filename];
    const fallbackLabel = path.basename(filename, path.extname(filename));
    const label =
      typeof itemMeta?.label === 'string' && itemMeta.label.trim()
        ? itemMeta.label.trim()
        : fallbackLabel;
    const tags = Array.isArray(itemMeta?.tags)
      ? itemMeta.tags
          .filter((tag): tag is string => typeof tag === 'string')
          .map((tag) => tag.trim())
          .filter(Boolean)
      : [];

    result[filename] = {
      filename,
      label,
      tags,
      url: `/api/packs/${encodeURIComponent(packId)}/icons/${encodeURIComponent(filename)}`,
    };
  }

  return result;
}

function sanitizeSettings(raw: unknown): TierSettings {
  const record =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  const rawSize = typeof record.iconSize === 'number' ? record.iconSize : DEFAULT_ICON_SIZE;
  const iconSize = Number.isFinite(rawSize)
    ? Math.max(40, Math.min(160, Math.round(rawSize)))
    : DEFAULT_ICON_SIZE;
  const showLabels =
    typeof record.showLabels === 'boolean' ? record.showLabels : false;

  return { iconSize, showLabels };
}

export function syncTierListWithIcons(
  raw: Record<string, unknown> | null,
  icons: string[],
  fallbackTitle: string,
): { data: TierListData; synced: boolean } {
  const validIconSet = new Set(icons);
  const seen = new Set<string>();
  let synced = false;

  const title =
    raw && typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim()
      : fallbackTitle;

  const updatedAt =
    raw && typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
      ? raw.updatedAt
      : new Date().toISOString();

  const settings = sanitizeSettings(raw?.settings);

  const rawTiers = raw && Array.isArray(raw.tiers) ? raw.tiers : null;
  const tiers: TierRowData[] = [];

  if (rawTiers && rawTiers.length > 0) {
    const usedIds = new Set<string>();
    rawTiers.forEach((entry, index) => {
      const record =
        typeof entry === 'object' && entry !== null
          ? (entry as Record<string, unknown>)
          : {};
      let id =
        typeof record.id === 'string' && record.id.trim()
          ? record.id.trim()
          : `tier-${index + 1}`;
      while (usedIds.has(id)) {
        id = `${id}-${index + 1}`;
      }
      usedIds.add(id);

      const label =
        typeof record.label === 'string' ? record.label : `Tier ${index + 1}`;
      const color =
        typeof record.color === 'string' && HEX_COLOR_PATTERN.test(record.color)
          ? record.color
          : '#a1a1aa';

      const rawItems = Array.isArray(record.items) ? record.items : [];
      const items: string[] = [];
      for (const item of rawItems) {
        if (typeof item !== 'string') {
          synced = true;
          continue;
        }
        if (!validIconSet.has(item) || seen.has(item)) {
          synced = true;
          continue;
        }
        seen.add(item);
        items.push(item);
      }

      tiers.push({ id, label, color, items });
    });
  } else {
    synced = true;
    for (const tpl of DEFAULT_TIER_TEMPLATES) {
      tiers.push({ id: tpl.id, label: tpl.label, color: tpl.color, items: [] });
    }
  }

  const rawUnranked =
    raw && Array.isArray(raw.unrankedOrder) ? raw.unrankedOrder : [];
  const unrankedOrder: string[] = [];
  for (const item of rawUnranked) {
    if (typeof item !== 'string') {
      synced = true;
      continue;
    }
    if (!validIconSet.has(item) || seen.has(item)) {
      synced = true;
      continue;
    }
    seen.add(item);
    unrankedOrder.push(item);
  }

  for (const icon of icons) {
    if (!seen.has(icon)) {
      seen.add(icon);
      unrankedOrder.push(icon);
      synced = true;
    }
  }

  return {
    data: {
      schemaVersion: 1,
      title,
      updatedAt,
      settings,
      tiers,
      unrankedOrder,
    },
    synced,
  };
}

async function resolveExistingPackDir(rawPackId: string): Promise<{
  packId: string;
  packDir: string;
}> {
  const packId = validatePathSegment(rawPackId, 'packId');
  const packDir = resolveWithin(PACKS_DIR, packId);
  const iconsDir = resolveWithin(packDir, 'icons');

  if (!(await isDirectory(iconsDir))) {
    throw new HttpError(404, `Pack not found: ${packId}`);
  }

  return { packId, packDir };
}

export async function getPackIconFilePath(
  rawPackId: string,
  rawFilename: string,
): Promise<string> {
  const { packDir } = await resolveExistingPackDir(rawPackId);
  const filename = validatePathSegment(rawFilename, 'filename');

  if (!isImageFilename(filename)) {
    throw new HttpError(400, 'Unsupported image file type');
  }

  const iconPath = resolveWithin(packDir, 'icons', filename);
  try {
    const stat = await fs.stat(iconPath);
    if (!stat.isFile()) {
      throw new HttpError(404, 'Icon not found');
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (isEnoent(err)) {
      throw new HttpError(404, 'Icon not found');
    }
    throw err;
  }

  return iconPath;
}

export async function getTierList(
  rawPackId: string,
  rawTierId: string,
): Promise<TierDetailResponse> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);
  const tierId = validatePathSegment(rawTierId, 'tierId');

  const [meta, icons] = await Promise.all([
    readPackMeta(packDir),
    listIconFilenames(packDir),
  ]);

  const tierPath = resolveWithin(packDir, 'tiers', `${tierId}.json`);
  let rawTierJson: Record<string, unknown> | null = null;

  try {
    const rawText = await fs.readFile(tierPath, 'utf-8');
    const parsed: unknown = JSON.parse(rawText);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new HttpError(500, `Tier JSON is malformed: ${tierId}`);
    }
    rawTierJson = parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) {
      throw err;
    }
    if (isEnoent(err)) {
      if (tierId !== 'default') {
        throw new HttpError(404, `Tier list not found: ${tierId}`);
      }
      rawTierJson = null;
    } else if (err instanceof SyntaxError) {
      throw new HttpError(500, `Tier JSON syntax error: ${tierId}`);
    } else {
      throw err;
    }
  }

  const fallbackTitle = tierId === 'default' ? '総合Tier表' : tierId;
  const { data: tierList, synced } = syncTierListWithIcons(
    rawTierJson,
    icons,
    fallbackTitle,
  );

  return {
    packId,
    tierId,
    packName:
      typeof meta?.name === 'string' && meta.name.trim()
        ? meta.name.trim()
        : packId,
    description:
      typeof meta?.description === 'string' ? meta.description.trim() : '',
    items: buildItemsMap(packId, icons, meta),
    tierList,
    synced,
  };
}

export async function saveTierList(
  rawPackId: string,
  rawTierId: string,
  rawBody: unknown,
): Promise<{ packId: string; tierId: string; tierList: TierListData }> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);
  const tierId = validatePathSegment(rawTierId, 'tierId');

  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    throw new HttpError(400, 'Tier list payload must be a JSON object');
  }

  const record = rawBody as Record<string, unknown>;
  if (!Array.isArray(record.tiers)) {
    throw new HttpError(400, 'Tier list payload must include a tiers array');
  }

  const icons = await listIconFilenames(packDir);
  const fallbackTitle = tierId === 'default' ? '総合Tier表' : tierId;
  const { data } = syncTierListWithIcons(record, icons, fallbackTitle);
  const normalized: TierListData = {
    ...data,
    updatedAt: new Date().toISOString(),
  };

  const tierPath = resolveWithin(packDir, 'tiers', `${tierId}.json`);
  await atomicWriteFile(tierPath, `${JSON.stringify(normalized, null, 2)}\n`);

  return {
    packId,
    tierId,
    tierList: normalized,
  };
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function listExistingTierIdsOnDisk(packDir: string): Promise<string[]> {
  const tiersDir = resolveWithin(packDir, 'tiers');
  try {
    const entries = await fs.readdir(tiersDir, { withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isFile() &&
          !entry.name.startsWith('.') &&
          entry.name.toLowerCase().endsWith('.json'),
      )
      .map((entry) => entry.name.slice(0, -'.json'.length))
      .filter(Boolean);
  } catch (err) {
    if (isEnoent(err)) {
      return [];
    }
    throw err;
  }
}

export async function createTierList(
  rawPackId: string,
  rawBody: unknown,
): Promise<{ packId: string; tierId: string; tierList: TierListData }> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);

  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const record = rawBody as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id.trim()) {
    throw new HttpError(400, 'Tier id is required');
  }

  const trimmedId = record.id.trim();
  if (trimmedId.toLowerCase().endsWith('.json')) {
    throw new HttpError(400, 'Tier id must not end with .json');
  }
  const tierId = validatePathSegment(trimmedId, 'tierId');

  const targetPath = resolveWithin(packDir, 'tiers', `${tierId}.json`);
  if (await fileExists(targetPath)) {
    throw new HttpError(409, `Tier list already exists: ${tierId}`);
  }

  const existingIds = await listExistingTierIdsOnDisk(packDir);
  const icons = await listIconFilenames(packDir);

  // If this pack has no saved JSON yet and user creates a non-default pattern,
  // materialize default.json first so the initial default tier does not disappear.
  if (existingIds.length === 0 && tierId !== 'default') {
    const { data: defaultData } = syncTierListWithIcons(null, icons, '総合Tier表');
    const defaultPath = resolveWithin(packDir, 'tiers', 'default.json');
    await atomicWriteFile(defaultPath, `${JSON.stringify(defaultData, null, 2)}\n`);
  }

  const requestedTitle =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim()
      : '';

  let nextTierList: TierListData;

  if (typeof record.copyFrom === 'string' && record.copyFrom.trim()) {
    const sourceDetail = await getTierList(packId, record.copyFrom.trim());
    const clonedTiers = sourceDetail.tierList.tiers.map((row) => ({
      ...row,
      items: [...row.items],
    }));
    nextTierList = {
      schemaVersion: 1,
      title: requestedTitle || `${sourceDetail.tierList.title} (コピー)`,
      updatedAt: new Date().toISOString(),
      settings: { ...sourceDetail.tierList.settings },
      tiers: clonedTiers,
      unrankedOrder: [...sourceDetail.tierList.unrankedOrder],
    };
  } else {
    const { data } = syncTierListWithIcons(
      null,
      icons,
      requestedTitle || tierId,
    );
    nextTierList = {
      ...data,
      updatedAt: new Date().toISOString(),
    };
  }

  await atomicWriteFile(targetPath, `${JSON.stringify(nextTierList, null, 2)}\n`);

  return {
    packId,
    tierId,
    tierList: nextTierList,
  };
}

export async function renameTierList(
  rawPackId: string,
  rawTierId: string,
  rawBody: unknown,
): Promise<{
  packId: string;
  oldTierId: string;
  tierId: string;
  tierList: TierListData;
  tiers: TierListSummary[];
}> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);
  const oldTierId = validatePathSegment(rawTierId, 'tierId');

  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const record = rawBody as Record<string, unknown>;
  let newTierId = oldTierId;
  if (record.id !== undefined) {
    if (typeof record.id !== 'string' || !record.id.trim()) {
      throw new HttpError(400, 'Tier id is required');
    }
    const trimmedId = record.id.trim();
    if (trimmedId.toLowerCase().endsWith('.json')) {
      throw new HttpError(400, 'Tier id must not end with .json');
    }
    newTierId = validatePathSegment(trimmedId, 'tierId');
  }

  if (record.title !== undefined && typeof record.title !== 'string') {
    throw new HttpError(400, 'Tier title must be a string');
  }
  const requestedTitle =
    typeof record.title === 'string' ? record.title.trim() : undefined;

  await waitForPendingFileWrites();

  const oldPath = resolveWithin(packDir, 'tiers', `${oldTierId}.json`);
  const oldExists = await fileExists(oldPath);
  if (!oldExists && oldTierId !== 'default') {
    throw new HttpError(404, `Tier list not found: ${oldTierId}`);
  }

  const isSameId = newTierId === oldTierId;
  const isCaseOnlyRename =
    !isSameId && newTierId.toLowerCase() === oldTierId.toLowerCase();

  const newPath = resolveWithin(packDir, 'tiers', `${newTierId}.json`);
  if (!isSameId) {
    const existingIds = await listExistingTierIdsOnDisk(packDir);
    if (isCaseOnlyRename) {
      if (process.platform !== 'win32' && existingIds.includes(newTierId)) {
        throw new HttpError(409, `Tier list already exists: ${newTierId}`);
      }
    } else {
      const hasConflict = existingIds.some(
        (existing) => existing.toLowerCase() === newTierId.toLowerCase(),
      );
      if (hasConflict || (await fileExists(newPath))) {
        throw new HttpError(409, `Tier list already exists: ${newTierId}`);
      }
    }
  }

  const currentDetail = await getTierList(packId, oldTierId);
  const nextTitle =
    requestedTitle !== undefined
      ? requestedTitle || newTierId
      : currentDetail.tierList.title;

  const nextTierList: TierListData = {
    ...currentDetail.tierList,
    title: nextTitle,
    updatedAt: new Date().toISOString(),
  };

  const serialized = `${JSON.stringify(nextTierList, null, 2)}\n`;

  if (isSameId) {
    await atomicWriteFile(oldPath, serialized);
  } else if (isCaseOnlyRename) {
    if (oldExists) {
      await atomicWriteFile(oldPath, serialized);
      await renameWithRetry(oldPath, newPath);
    } else {
      await atomicWriteFile(newPath, serialized);
    }
  } else {
    await atomicWriteFile(newPath, serialized);
    if (oldExists) {
      await fs.unlink(oldPath).catch((err) => {
        if (!isEnoent(err)) {
          throw err;
        }
      });
    }
  }

  const tiers = await listTierSummaries(packDir);

  return {
    packId,
    oldTierId,
    tierId: newTierId,
    tierList: nextTierList,
    tiers,
  };
}

export async function deleteTierList(
  rawPackId: string,
  rawTierId: string,
): Promise<{ packId: string; deletedTierId: string; tiers: TierListSummary[] }> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);
  const tierId = validatePathSegment(rawTierId, 'tierId');

  const existingIds = await listExistingTierIdsOnDisk(packDir);
  if (existingIds.length <= 1) {
    throw new HttpError(400, '最後の Tier 表は削除できません');
  }

  const targetPath = resolveWithin(packDir, 'tiers', `${tierId}.json`);
  if (!(await fileExists(targetPath))) {
    throw new HttpError(404, `Tier list not found: ${tierId}`);
  }

  await fs.unlink(targetPath);
  const tiers = await listTierSummaries(packDir);

  return {
    packId,
    deletedTierId: tierId,
    tiers,
  };
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function formatLocalTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function sanitizeExportLabel(label: string | undefined): string {
  if (!label) {
    return '';
  }
  const withoutControls = Array.from(label)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code > 0x1f && code !== 0x7f;
    })
    .join('');

  return withoutControls
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
    .slice(0, 48);
}

export async function saveExportPng(
  rawPackId: string,
  pngBuffer: Buffer,
  suggestedLabel?: string,
): Promise<{ packId: string; filename: string; relativePath: string }> {
  const { packId, packDir } = await resolveExistingPackDir(rawPackId);

  if (
    pngBuffer.byteLength < PNG_SIGNATURE.byteLength ||
    !pngBuffer.subarray(0, PNG_SIGNATURE.byteLength).equals(PNG_SIGNATURE)
  ) {
    throw new HttpError(400, 'Invalid PNG image data');
  }

  const timestamp = formatLocalTimestamp(new Date());
  const safeLabel = sanitizeExportLabel(suggestedLabel);
  const filename = safeLabel ? `${timestamp}_${safeLabel}.png` : `${timestamp}.png`;
  const exportPath = resolveWithin(packDir, 'exports', filename);

  await atomicWriteFile(exportPath, pngBuffer);

  return {
    packId,
    filename,
    relativePath: `packs/${packId}/exports/${filename}`,
  };
}
