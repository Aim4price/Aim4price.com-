export const financeLabels = {
  yes:'Financed', paid:'Paid off', no:'Not financed', unknown:'Unknown', not_applicable:'Not applicable',
} as const;
export type AssetFinanceStatus = keyof typeof financeLabels;

export function assetFinanceStatus(asset:{isFinanced?:boolean; specsJson?:Record<string,unknown> | null}):AssetFinanceStatus {
  const specs = asset.specsJson ?? {};
  const key = String(specs.financeStatus ?? specs.finance_status ?? specs.financedStatus ?? specs.financed_status ?? '')
    .trim().toLowerCase().replace(/[\s-]+/g,'_');
  if (Object.hasOwn(financeLabels,key)) return key as AssetFinanceStatus;
  if (['paid_off','settled','settled_in_full','fully_paid'].includes(key)) return 'paid';
  if (['financed','true','y','is_financed'].includes(key)) return 'yes';
  if (['not_financed','unfinanced','false','n'].includes(key)) return 'no';
  if (['n/a','na','n_a','not_aplicable','not_relevant','does_not_apply'].includes(key)) return 'not_applicable';
  if (['not_sure','unsure','maybe'].includes(key)) return 'unknown';
  return asset.isFinanced === undefined ? 'unknown' : asset.isFinanced ? 'yes' : 'no';
}

export function isGroupFinance(value:unknown) {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g,'_');
  return ['bulk_group','bulk','group','group_finance'].includes(key);
}

export function financeQuestionApplies(key:string, status:string, group:boolean, security?:{pledged?:string;released?:string}) {
  const active = status === 'Financed';
  const history = active || status === 'Paid off';
  const acquisition = history || status === 'Not financed';
  switch (key) {
    case 'acquired': case 'pledged': return acquisition;
    case 'facility': return acquisition && (!security || group || security.pledged==='Yes');
    case 'released': return acquisition && (!security || security.pledged==='Yes' || Boolean(security.released));
    case 'financierName': case 'financeReferenceNumber': return history;
    case 'settled': return history && (!group || status === 'Paid off');
    case 'agreementEnd': return active;
    case 'financeCurrentOutstandingExVat': case 'balanceDate': case 'quote': case 'quoteExpiry': return active && !group;
    default: return false;
  }
}
