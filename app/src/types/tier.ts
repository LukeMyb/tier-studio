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
