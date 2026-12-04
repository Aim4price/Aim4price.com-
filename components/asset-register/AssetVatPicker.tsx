'use client';

import AssetChoiceCards from './AssetChoiceCards';
import layout from '../../app/asset-register/asset-update-refinements.module.css';

const options = [
  {value: 'Excluding VAT', label: 'Excluding VAT', description: 'Amount before VAT'},
  {value: 'Including VAT', label: 'Including VAT', description: 'Amount with VAT included'},
] as const;

export type AssetVatBasis = typeof options[number]['value'];

export function shortVatBasis(basis: string) {
  if (basis === 'Including VAT') return 'Incl. VAT';
  if (basis === 'Excluding VAT') return 'Excl. VAT';
  return 'Choose VAT';
}

export default function AssetVatPicker({label, value, onChange, disabled, explainBasis}: {
  label: string; value: string; onChange: (basis: AssetVatBasis) => void; disabled?: boolean; explainBasis?: boolean;
}) {
  const selected = options.find(option => option.value === value)?.value ?? '';
  return <AssetChoiceCards<AssetVatBasis> label={label} subtitle={explainBasis ? "Choose the VAT basis for this amount." : undefined} hideLabel className={layout.vatValueSelect}
    value={selected} compactLabel={shortVatBasis(value)} options={options.map(({value,label,description})=>({value,label,description:explainBasis ? description : undefined}))}
    placeholder={shortVatBasis(value)} disabled={disabled} onChange={onChange} />;
}
