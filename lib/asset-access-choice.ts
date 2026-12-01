import { assetDetailLine, assetDisplayFacts, type AssetDisplayFact } from './asset-display-details';
export type AssetAccessOption = { id: string; title: string; kind?: string; detailFacts?: AssetDisplayFact[]; registerId?: string | null; registerName?: string; yearModel?: number | null; serialNumber?: string; usage?: number | null; usageMetric?: 'hours' | 'km' | 'percentage' | 'not_applicable' };
export function assetAccessChoice(asset: AssetAccessOption) {
  const usage = typeof asset.usage === 'number' && asset.usageMetric && asset.usageMetric !== 'not_applicable'
    ? `${asset.usage.toLocaleString('en-ZA')}${asset.usageMetric === 'percentage' ? '%' : ` ${asset.usageMetric}`}` : '';
  return {
    id: asset.id, title: asset.title,
    detail: [asset.kind ? asset.kind.charAt(0).toUpperCase() + asset.kind.slice(1) : 'Asset', asset.registerName].filter(Boolean).join(' · '),
    meta: assetDetailLine(asset.detailFacts ?? assetDisplayFacts({yearModel: asset.yearModel, usage})),
    serialNumber: asset.serialNumber,
  };
}

