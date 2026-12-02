import {purchaseExVat} from './accounting-paperwork';
import type {Answers} from './register-paperwork';

// The schedule keeps the amount as entered. Other register editors use the exclusive column.
export function insuranceSchedule(saved: Answers, liveAmount: string | number | null | undefined) {
  const live = liveAmount == null ? '' : String(liveAmount);
  const previous = saved.insuredValueExVat;
  const changedElsewhere = previous !== undefined && (
    (previous === '') !== (live === '') || Number(previous) !== Number(live)
  );
  const scheduledAmount = changedElsewhere ? live : saved.scheduledAmount ?? live;
  const vatBasis = changedElsewhere && saved.listing !== 'Under a group'
    ? (live ? 'Excluding VAT' : '')
    : saved.vatBasis || (scheduledAmount ? 'Excluding VAT' : '');
  return {scheduledAmount, vatBasis};
}

export function scheduledAmountExVat(amount: string, basis: string) {
  if (!amount || !['Including VAT', 'Excluding VAT', 'No VAT'].includes(basis)) return '';
  return basis === 'Including VAT' ? purchaseExVat(amount) : amount;
}
