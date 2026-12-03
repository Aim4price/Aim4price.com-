export const financeLabels = {
  yes:'Financed', paid:'Paid off', outright:'Bought outright', no:'Not financed', unknown:'Unknown', not_applicable:'Not applicable',
} as const;
export type AssetFinanceStatus = keyof typeof financeLabels;

export function assetFinanceStatus(asset:{isFinanced?:boolean; specsJson?:Record<string,unknown> | null}):AssetFinanceStatus {
  const specs = asset.specsJson ?? {};
  return normalizeFinanceStatusChoice(specs.financeStatus ?? specs.finance_status ?? specs.financedStatus ?? specs.financed_status,
    asset.isFinanced === undefined ? 'unknown' : asset.isFinanced ? 'yes' : 'no');
}

export function normalizeFinanceStatusChoice(value:unknown, fallback:AssetFinanceStatus = 'unknown'):AssetFinanceStatus {
  const key = String(value ?? '')
    .trim().toLowerCase().replace(/[\s-]+/g,'_');
  if (Object.hasOwn(financeLabels,key)) return key as AssetFinanceStatus;
  if (['paid_off','settled','settled_in_full','fully_paid'].includes(key)) return 'paid';
  if (['bought_outright','paid_cash','cash_purchase','bought_cash'].includes(key)) return 'outright';
  if (['financed','true','y','is_financed'].includes(key)) return 'yes';
  if (['not_financed','unfinanced','false','n'].includes(key)) return 'no';
  if (['n/a','na','n_a','not_aplicable','not_relevant','does_not_apply'].includes(key)) return 'not_applicable';
  if (['not_sure','unsure','maybe'].includes(key)) return 'unknown';
  return fallback;
}

export function financeCardLabel(status:string | undefined) {
  return status === 'paid' || status === 'outright' ? financeLabels[status] : 'Financed';
}

export function withoutActiveFinance(status:AssetFinanceStatus) {
  return status === 'no' || status === 'paid' || status === 'outright';
}

export function isGroupFinance(value:unknown) {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g,'_');
  return ['bulk_group','bulk','group','group_finance'].includes(key);
}

export function financeQuestionApplies(key:string, status:string, group:boolean, security?:{pledged?:string;released?:string}) {
  const active = status === 'Financed';
  const history = active || status === 'Paid off';
  const acquisition = history || status === 'Not financed' || status === financeLabels.outright;
  switch (key) {
    case 'financeStatus': return status==='Unknown' && !group;
    case 'waiting': case 'waitingField': case 'waitingFor': case 'waitingFrom': case 'reviewOn': return status!=='Not applicable';
    case 'acquired': return acquisition && status !== financeLabels.outright;
    case 'securityAgreement': return history && (!security || security.pledged==='Yes');
    case 'pledged': return acquisition;
    case 'securityHolder': case 'securityPurpose': case 'securityPurposeOther': case 'securityAmountBasis': case 'securityAmount':
      return acquisition && (!security || security.pledged==='Yes');
    case 'financeNote': case 'agreementStart': return history;
    case 'paymentFrequency': case 'paymentFrequencyOther': case 'scheduledInstalment': return history && !group;
    case 'nextPayment': return active && !group;
    case 'financeOriginalAmountExVat': case 'financeMonthlyPaymentExVat': case 'financeInterestRatePercent':
    case 'financeTermMonths': case 'financeBalloonPaymentExVat': return active && !group;
    case 'facility': return acquisition && (!security || (group && status !== financeLabels.outright) || security.pledged==='Yes');
    case 'released': return acquisition && (!security || security.pledged==='Yes' || Boolean(security.released));
    case 'financierName': case 'financeReferenceNumber': return history;
    case 'settled': return history && (!group || status === 'Paid off');
    case 'agreementEnd': return active;
    case 'financeCurrentOutstandingExVat': case 'balanceDate': case 'quote': case 'quoteExpiry': return active && !group;
    default: return false;
  }
}
