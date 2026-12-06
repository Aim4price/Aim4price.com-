import {depreciationStatus, depreciationStatusChoices, purchaseInclVat, treatmentLabel} from '../lib/accounting-paperwork';
import type {Answers} from '../lib/register-paperwork';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Accounting treatment':'receipt', 'Acquisition details':'briefcase', 'Asset status':'box',
  'Depreciation setup':'clock', 'Depreciation terms':'receipt', 'Value in your accounts':'tag', 'Disposal details':'receipt', Notes:'receipt', Documents:'box',
} as const;
export type AccountingSection = keyof typeof icons;
export const accountingSections = Object.keys(icons) as AccountingSection[];
export const accountingHelp:Record<AccountingSection,string> = {
  'Accounting treatment':'Choose how the business records this asset in its books.',
  'Acquisition details':'Use the invoice or acquisition record for the date, cost, supplier and reference.',
  'Asset status':'Record whether the business still holds and uses this asset.',
  'Depreciation setup':'Choose the depreciation status, then enter the dates and method from the asset schedule.',
  'Depreciation terms':'Use the figures on your accountant’s asset schedule.',
  'Value in your accounts':'Copy the reporting date and net book value from your accounting records.',
  'Disposal details':'Use the sale or disposal record for the date, proceeds and reference.',
  Notes:'Add anything the accountant should know about this asset.',
  Documents:'Attach the invoice, asset schedule or other supporting records.',
};
export function hasDepreciationTerms(a:Answers) {
  return [a.life,a.residual,a.depreciationRate,a.estimatedUnits,a.unitName,a.residualVat].some(Boolean);
}
export type AccountingDocuments = {documents:number; queuedDocuments:number};

// Partial older records can be opened even before their treatment is confirmed.
export function hasAccountingDetails(topic:AccountingSection, a:Answers, docs:AccountingDocuments) {
  switch (topic) {
    case 'Accounting treatment': return true;
    case 'Acquisition details': return Boolean(a.acquisitionDate || a.acquisitionCost || a.supplier || a.reference);
    case 'Asset status': return Boolean(a.assetClass || a.inUse || a.disposition);
    case 'Depreciation setup': return Boolean(a.depreciates || a.start || a.method || a.available);
    case 'Depreciation terms': return hasDepreciationTerms(a);
    case 'Value in your accounts': return Boolean(a.bookDate || a.carrying || a.accumulated);
    case 'Disposal details': return Boolean(a.disposalDate || a.proceeds || a.disposalReference);
    case 'Notes': return Boolean(a.note?.trim());
    case 'Documents': return Boolean(docs.documents || docs.queuedDocuments);
  }
}

const ready = (caption:string):SectionSummary => ({state:'optional',caption});
const deferred = (caption:string):SectionSummary => ({state:'deferred',caption});
const partial = (caption:string):SectionSummary => ({state:'partial',caption});
const complete = (caption:string):SectionSummary => ({state:'complete',caption});
const dated = (day:string) => day.split('-').reverse().join('/');
const rand = (amount:string) => 'R '+Number(amount).toLocaleString('en-ZA',{maximumFractionDigits:2});

export function accountingTile(title:AccountingSection, a:Answers, docs:AccountingDocuments):SectionTile<AccountingSection> {
  function summary():SectionSummary {
    switch (title) {
      case 'Accounting treatment':
        if (!a.treatment) return partial('Choose how this asset is recorded');
        if (a.treatment === 'Needs review') return deferred('Treatment to confirm with accountant');
        if (a.treatment === 'Other' && !a.customTreatment) return partial('Add the treatment name');
        return complete(treatmentLabel(a.treatment,a.customTreatment));
      case 'Acquisition details':
        if (!hasAccountingDetails(title,a,docs)) return partial('Add the acquisition date and cost');
        if (!a.acquisitionDate) return partial('Add the acquisition date');
        if (!a.acquisitionCost) return partial('Add the acquisition cost');
        if (a.vatBasis === 'Unknown') return deferred('Purchase VAT basis to confirm');
        const gross = a.vatBasis === 'Including VAT';
        const amount = gross ? purchaseInclVat(a.acquisitionCost,a.acquisitionGross) : a.acquisitionCost;
        const basis = gross ? 'incl. VAT' : a.vatBasis === 'No VAT' ? 'no VAT' : 'excl. VAT';
        return complete(dated(a.acquisitionDate)+' · '+rand(amount)+' '+basis);
      case 'Asset status':
        if (!hasAccountingDetails(title,a,docs)) return partial('Confirm whether the asset is held or disposed');
        if (a.disposition === 'Unknown') return deferred('Disposal status to confirm');
        if (!a.disposition) return partial('Confirm held or disposed');
        if (a.treatment==='Fixed asset' && a.inUse==='Unknown') return deferred('Current use to confirm');
        if (a.treatment === 'Fixed asset' && !a.inUse) return partial('Confirm current use');
        return complete([a.disposition,a.inUse==='Yes' && 'Still in use'].filter(Boolean).join(' · '));
      case 'Depreciation setup': {
        if (a.depreciates==='Unknown') return deferred('Depreciation status to confirm');
        if (!a.depreciates) return partial('Choose the depreciation status');
        if (a.depreciates!=='Yes' || a.fullyDepreciated==='Yes') {
          const status=depreciationStatusChoices.find(option=>option.value===depreciationStatus(a));
          if (status) return complete(status.label);
        }
        if (a.method==='To confirm') return deferred('Method to confirm with accountant');
        if (!a.method) return partial('Choose the depreciation method');
        if (a.method==='Other' && !a.methodOther) return partial('Add the method name');
        if (!a.start) return partial('Add the depreciation start date');
        return complete((a.method==='Other' ? a.methodOther : a.method)+' · From '+dated(a.start));
      }
      case 'Depreciation terms': {
        if (a.fullyDepreciated==='Yes' && !hasDepreciationTerms(a)) return ready('Add terms from the asset schedule');
        if (a.method==='Straight-line') return a.life ? complete('Useful life · '+a.life+(Number(a.life)===1 ? ' year' : ' years')) : partial('Enter useful life');
        if (a.method==='Diminishing balance') return a.depreciationRate ? complete('Annual rate · '+a.depreciationRate+'%') : partial('Enter the annual rate');
        if (a.method==='Units of production') {
          if (!a.estimatedUnits) return partial('Enter expected lifetime usage');
          if (!a.unitName) return partial('Enter the unit of measure');
          return complete(Number(a.estimatedUnits).toLocaleString('en-ZA')+' '+a.unitName);
        }
        if (a.residual) return complete('Residual value · '+rand(a.residual));
        return hasDepreciationTerms(a) ? complete('Review recorded terms') : ready('Add terms from the asset schedule');
      }
      case 'Value in your accounts':
        if (!hasAccountingDetails(title,a,docs)) return ready('Add the date and net book value');
        if (!a.bookDate) return partial('Add the reporting date');
        if (!a.carrying) return partial('Add the net book value');
        if (a.carryingVat==='Unknown') return deferred('VAT basis of net book value to confirm');
        if (!a.carryingVat) return partial('Confirm the VAT basis of the net book value');
        return complete(rand(a.carrying)+' · '+dated(a.bookDate));
      case 'Disposal details':
        if (!hasAccountingDetails(title,a,docs)) return partial('Add the disposal date');
        if (!a.disposalDate) return partial('Add the disposal date');
        if (a.proceeds && (!a.proceedsVat || a.proceedsVat === 'Unknown')) return partial('Confirm the proceeds VAT basis');
        return complete([dated(a.disposalDate), a.proceeds && rand(a.proceeds)].filter(Boolean).join(' · '));
      case 'Notes': return a.note?.trim() ? complete(a.note.trim()) : ready('Add a note for the accountant');
      case 'Documents':
        if (docs.queuedDocuments) return partial('Documents awaiting upload');
        return docs.documents ? complete(docs.documents+(docs.documents===1?' document attached':' documents attached')) : ready('Attach accounting documents');
    }
  }
  return {title,icon:icons[title],...summary()};
}
