import type { PackItemInfo, TierListData } from '../types/tier';
import { TierRow } from './TierRow';

interface TierBoardProps {
  tierList: TierListData;
  itemsMap: Record<string, PackItemInfo>;
  cacheBust?: number;
}

export function TierBoard({ tierList, itemsMap, cacheBust }: TierBoardProps) {
  const { iconSize, showLabels } = tierList.settings;

  return (
    <section className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-lg">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/70 px-4 py-2.5">
        <h2 className="text-base font-semibold text-zinc-100">
          {tierList.title}
        </h2>
        <span className="text-xs text-zinc-500">
          {tierList.tiers.reduce((sum, row) => sum + row.items.length, 0)} 配置済み
        </span>
      </div>

      <div>
        {tierList.tiers.map((tier) => (
          <TierRow
            key={tier.id}
            tier={tier}
            itemsMap={itemsMap}
            iconSize={iconSize}
            showLabels={showLabels}
            cacheBust={cacheBust}
          />
        ))}
      </div>
    </section>
  );
}
