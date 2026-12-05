'use client';

import {useState} from 'react';
import {financeLabels, ownFinancePledge, type AssetFinanceStatus} from '../lib/asset-finance-status';
import type {Answers} from '../lib/register-paperwork';
import type {AssetStatusDraft} from './AssetPaperworkFields';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import {useDialogPageSize} from './asset-register/useDialogPageSize';
import ui from './AssetPaperworkFields.module.css';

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
type Tile = {state: 'ready'|'partial'|'complete'; caption: string};
const ready = (caption: string): Tile => ({state:'ready', caption});
const partial = (caption: string): Tile => ({state:'partial', caption});
const complete = (caption: string): Tile => ({state:'complete', caption});

function describe(section: FinanceSection, draft: AssetStatusDraft, status: AssetFinanceStatus, a: Answers, context: FinanceOverviewContext): Tile {
  const group = draft.financeType === 'bulk_group';
  const saved = context.savedDraft;
  const balance = draft.financeCurrentOutstandingExVat.trim();
  const lender = draft.financierName.trim();
  const coverage = group ? 'Several assets' : draft.financeType === 'asset_specific' ? 'This asset only' : '';
  const pending = (keys: (keyof AssetStatusDraft)[]) => !saved || keys.some(key => saved[key] !== draft[key]);
  switch (section) {
    case 'Finance status':
      if (status === 'unknown') return context.statusRecorded ? partial('To confirm') : ready('Choose finance status');
      if (pending(status === 'yes' ? ['financeStatus','financeType'] : ['financeStatus'])) return partial(financeLabels[status] + ' · Awaiting save');
      return complete([financeLabels[status], status === 'yes' && coverage].filter(Boolean).join(' · '));
    case 'Agreement details':
      if (balance && !group && !a.balanceDate) return partial('Add the statement date');
      if (!balance && !group && a.balanceDate && status === 'yes') return partial('Add the outstanding balance');
      if (!lender) return draft.financeReferenceNumber || balance ? partial('Add the financier') : ready('Add financier and agreement details');
      if (status === 'yes' && !coverage) return partial('Confirm which assets are covered');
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
      if (a.pledged === 'Unknown') return partial('Confirm with the lender');
      if (a.pledged !== 'Yes') return ready('Is this asset pledged as security?');
      if (!a.securityPurpose || a.securityPurpose === 'Unsure') return partial('Confirm what the asset secures');
      if (a.securityPurpose === 'Another loan or facility' && !a.securityPurposeOther) return partial('Describe the secured facility');
      if (a.securityAmountBasis === 'Amount stated' && !a.securityAmount) return partial('Add the secured amount');
      if (a.securityAmountBasis === 'Unknown') return partial('Confirm the secured amount');
      return complete(a.securityPurpose === 'An overdraft' ? 'Pledged against an overdraft' :
        a.securityPurpose === ownFinancePledge ? 'Secures this finance agreement' : a.securityPurposeOther || a.securityPurpose);
    case 'Payment terms': {
      const frequency = a.paymentFrequency;
      const amount = frequency === 'Monthly' || (!frequency && draft.financeMonthlyPaymentExVat) ? draft.financeMonthlyPaymentExVat : a.scheduledInstalment;
      if (!frequency && !amount) {
        const started = [draft.financeOriginalAmountExVat, draft.financeInterestRatePercent, draft.financeTermMonths,
          draft.financeBalloonPaymentExVat, a.agreementStart, a.agreementEnd, a.nextPayment].some(Boolean);
        return started ? partial('Add instalment and frequency') : ready('Add instalment and frequency');
      }
      if (!frequency) return partial('Add the payment frequency');
      if (!amount) return partial('Add the instalment amount');
      if (frequency === 'Other' && !a.paymentFrequencyOther) return partial('Describe the payment schedule');
      if (pending(['financeMonthlyPaymentExVat','financeOriginalAmountExVat','financeInterestRatePercent','financeTermMonths','financeBalloonPaymentExVat'])) return partial('Payment terms awaiting save');
      return complete((frequency === 'Other' ? a.paymentFrequencyOther : frequency) + ' · R ' + amount);
    }
    case 'Settlement quote':
      if (!a.quote && !a.quoteExpiry) return ready('Add quote amount and expiry');
      if (!a.quote) return partial('Add the quote amount');
      if (!a.quoteExpiry) return partial('Add the quote expiry date');
      return complete('Expires ' + a.quoteExpiry);
    case 'Notes':
      if (!draft.financeNote.trim()) return ready('Add a finance note');
      if (pending(['financeNote'])) return partial('Finance note awaiting save');
      return complete(draft.financeNote.trim());
    case 'Documents':
      if (context.queuedDocuments) return partial('Documents awaiting upload');
      return context.documents ? complete(context.documents + (context.documents === 1 ? ' document attached' : ' documents attached')) :
        ready('Upload an agreement or statement');
  }
}

export default function FinancePaperworkOverview({topics, draft, status, answers, context, busy, onOpen, lastSection}: {
  topics: FinanceSection[]; draft: AssetStatusDraft; status: AssetFinanceStatus; answers: Answers; context: FinanceOverviewContext;
  busy: boolean; onOpen: (topic: FinanceSection) => void; lastSection?: FinanceSection;
}) {
  const grid = useDialogPageSize(true, 78, 300, 8, 260);
  const [first, setFirst] = useState(Math.max(0, topics.indexOf(lastSection ?? 'Finance status')));
  const page = Math.min(Math.floor(first / grid.size), Math.ceil(topics.length / grid.size) - 1);
  const start = page * grid.size;
  return <div ref={grid.ref} className={ui.financeOverview} data-finance-overview>
    <div className={ui.financeTiles}>
      {topics.slice(start, start + grid.size).map(topic => {
        const {state, caption} = describe(topic, draft, status, answers, context);
        const stateLabel = state === 'complete' ? 'Complete' : state === 'partial' ? 'In progress' : '';
        return <button type="button" aria-haspopup={topic === 'Finance status' ? 'dialog' : undefined} key={topic} data-finance-section={topic} data-state={state} disabled={busy}
          aria-label={[topic, stateLabel, caption].filter(Boolean).join(' — ')} onClick={()=>onOpen(topic)}>
          {state === 'partial' ? <i aria-hidden="true" className={ui.partialRing}/> :
            state === 'complete' ? <AssetOptionIcon value="yes" className={ui.completeIcon}/> :
            topic === 'Payment terms' ? <AssetDetailIcon kind="year"/> : topic === 'Documents' ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5zM14 3v6h5"/></svg> :
            <AssetOptionIcon value={sections[topic]}/>}
          <span><strong>{topic}</strong><small>{caption}</small></span>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>
        </button>;
      })}
    </div>
    {topics.length > grid.size && <nav className={ui.pager} aria-label="Finance sections">
      <button type="button" disabled={page === 0} onClick={()=>setFirst(start-grid.size)}>Previous</button>
      <span>{page+1} / {Math.ceil(topics.length/grid.size)}</span>
      <button type="button" disabled={start + grid.size >= topics.length} onClick={()=>setFirst(start+grid.size)}>More sections</button>
    </nav>}
  </div>;
}
