'use client';

import {financeLabels, ownFinancePledge, type AssetFinanceStatus} from '../lib/asset-finance-status';
import type {Answers} from '../lib/register-paperwork';
import type {AssetStatusDraft} from './AssetPaperworkFields';
import PaperworkSectionOverview, {type SectionSummary} from './PaperworkSectionOverview';

const sections = {
  'Finance status': 'receipt', 'Agreement details': 'briefcase', 'Shared facility': 'box',
  Security: 'key', 'Payment terms': 'clock', 'Settlement quote': 'receipt', Notes: 'receipt', Documents: 'box',
} as const;
export type FinanceSection = keyof typeof sections;
export type FinanceOverviewContext = {
  savedDraft?: AssetStatusDraft;
  statusRecorded: boolean;
  documents: number;
  queuedDocuments: number;
  facility?: {members: number; balance: string; day: string; changed: boolean};
};
const ready = (caption: string): SectionSummary => ({state:'ready', caption});
const optional = (caption:string):SectionSummary => ({state:'optional',caption});
const deferred = (caption:string):SectionSummary => ({state:'deferred',caption});
const partial = (caption: string): SectionSummary => ({state:'partial', caption});
const complete = (caption: string): SectionSummary => ({state:'complete', caption});

function describe(section: FinanceSection, draft: AssetStatusDraft, status: AssetFinanceStatus, a: Answers, context: FinanceOverviewContext): SectionSummary {
  const group = draft.financeType === 'bulk_group';
  const saved = context.savedDraft;
  const balance = draft.financeCurrentOutstandingExVat.trim();
  const lender = draft.financierName.trim();
  const coverage = group ? 'Several assets' : draft.financeType === 'asset_specific' ? 'This asset only' : '';
  const pending = (keys: (keyof AssetStatusDraft)[]) => !saved || keys.some(key => saved[key] !== draft[key]);
  switch (section) {
    case 'Finance status':
      if (status === 'unknown') return context.statusRecorded ? deferred('Finance status to confirm') : partial('Choose finance status');
      if (pending(status === 'yes' ? ['financeStatus','financeType'] : ['financeStatus'])) return partial(financeLabels[status] + ' · Awaiting save');
      return complete([financeLabels[status], status === 'yes' && coverage].filter(Boolean).join(' · '));
    case 'Agreement details':
      if (status==='yes' && !coverage) return draft.financeType==='unknown' ? deferred('Agreement scope to confirm') : partial('Choose which assets the agreement covers');
      if (balance && !group && !a.balanceDate) return partial('Add the statement date');
      if (!balance && !group && a.balanceDate && status === 'yes') return partial('Add the outstanding balance');
      if (!lender) return draft.financeReferenceNumber || balance ? partial('Add the financier') : partial('Add the financier name');
      if (pending(['financierName','financeReferenceNumber','financeType','financeCurrentOutstandingExVat'])) return partial('Agreement details awaiting save');
      return complete([lender, draft.financeReferenceNumber].filter(Boolean).join(' · '));
    case 'Shared facility': {
      const facility = context.facility;
      if (!facility) return ready('Open shared facility details');
      if (facility.members < 2) return partial('Choose at least two assets');
      if (facility.balance && !facility.day) return partial('Add the facility statement date');
      if (facility.day && !facility.balance) return partial('Add the facility balance');
      if (facility.changed || pending(['financeType','financeStatus'])) return partial('Use Done to save the facility');
      return complete(facility.members + ' assets on this facility');
    }
    case 'Security':
      if (a.pledged === 'No') return complete(a.released ? 'Released · ' + a.released : 'No current pledge');
      if (a.pledged === 'Unknown') return deferred('Pledge to confirm with lender');
      if (a.pledged !== 'Yes') return partial('Confirm whether this asset is pledged');
      if (a.securityPurpose==='Unsure') return deferred('Security purpose to confirm');
      if (!a.securityPurpose) return partial('Confirm what the asset secures');
      if (a.securityPurpose === 'Another loan or facility' && !a.securityPurposeOther) return partial('Describe the secured facility');
      if (a.securityAmountBasis === 'Amount stated' && !a.securityAmount) return partial('Add the secured amount');
      if (a.securityAmountBasis === 'Unknown') return deferred('Secured amount to confirm');
      return complete(a.securityPurpose === 'An overdraft' ? 'Pledged against an overdraft' :
        a.securityPurpose === ownFinancePledge ? 'Secures this finance agreement' : a.securityPurposeOther || a.securityPurpose);
    case 'Payment terms': {
      const frequency = a.paymentFrequency;
      const amount = frequency === 'Monthly' || (!frequency && draft.financeMonthlyPaymentExVat) ? draft.financeMonthlyPaymentExVat : a.scheduledInstalment;
      if (!frequency && !amount) {
        const started = [draft.financeOriginalAmountExVat, draft.financeInterestRatePercent, draft.financeTermMonths,
          draft.financeBalloonPaymentExVat, a.agreementStart, a.agreementEnd, a.nextPayment].some(Boolean);
        return started ? partial('Add instalment and frequency') : optional('Add payment terms');
      }
      if (!frequency) return partial('Add the payment frequency');
      if (!amount) return partial('Add the instalment amount');
      if (frequency === 'Other' && !a.paymentFrequencyOther) return partial('Describe the payment schedule');
      if (pending(['financeMonthlyPaymentExVat','financeOriginalAmountExVat','financeInterestRatePercent','financeTermMonths','financeBalloonPaymentExVat'])) return partial('Payment terms awaiting save');
      return complete((frequency === 'Other' ? a.paymentFrequencyOther : frequency) + ' · R ' + amount);
    }
    case 'Settlement quote':
      if (!a.quote && !a.quoteExpiry) return optional('Add a settlement quote');
      if (!a.quote) return partial('Add the quote amount');
      if (!a.quoteExpiry) return partial('Add the quote expiry date');
      return complete('Expires ' + a.quoteExpiry);
    case 'Notes':
      if (!draft.financeNote.trim()) return optional('Add a finance note');
      if (pending(['financeNote'])) return partial('Finance note awaiting save');
      return complete(draft.financeNote.trim());
    case 'Documents':
      if (context.queuedDocuments) return partial('Documents awaiting upload');
      return context.documents ? complete(context.documents + (context.documents === 1 ? ' document attached' : ' documents attached')) :
        optional('Attach finance documents');
  }
}

export default function FinancePaperworkOverview({topics, draft, status, answers, context, busy, onOpen, lastSection}: {
  topics: FinanceSection[]; draft: AssetStatusDraft; status: AssetFinanceStatus; answers: Answers; context: FinanceOverviewContext;
  busy: boolean; onOpen: (topic: FinanceSection) => void; lastSection?: string;
}) {
  const tiles = topics.map(title=>({title, icon:sections[title], ...describe(title,draft,status,answers,context)}));
  return <PaperworkSectionOverview kind="Finance" tiles={tiles} busy={busy} onOpen={onOpen} lastSection={lastSection}/>;
}
