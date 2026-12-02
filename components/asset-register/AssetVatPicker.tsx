'use client';

import AssetChoiceCards from './AssetChoiceCards';
import layout from '../../app/asset-register/asset-update-refinements.module.css';

const options = [
  {value: 'Excluding VAT', label: 'Excluding VAT'},
  {value: 'Including VAT', label: 'Including VAT'},
] as const;

export type AssetVatBasis = typeof options[number]['value'];

export function shortVatBasis(basis: string) {
  if (basis === 'Including VAT') return 'Incl. VAT';
  if (basis === 'Excluding VAT') return 'Excl. VAT';
  return 'Choose VAT';
}

export default function AssetVatPicker({label, value, onChange, disabled}: {
  label: string; value: string; onChange: (basis: AssetVatBasis) => void; disabled?: boolean;
}) {
  const selected = options.find(option => option.value === value)?.value ?? '';
  return <AssetChoiceCards<AssetVatBasis> label={label} hideLabel className={layout.vatValueSelect}
    value={selected} compactLabel={shortVatBasis(value)} options={[...options]}
    placeholder={shortVatBasis(value)} disabled={disabled} onChange={onChange} />;
}
