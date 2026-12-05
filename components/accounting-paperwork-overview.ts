import {canDepreciate, depreciationStatus, depreciationStatusChoices, purchaseInclVat, treatmentLabel} from '../lib/accounting-paperwork';
import type {Answers} from '../lib/register-paperwork';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Accounting treatment':'receipt', 'Acquisition details':'briefcase', 'Asset status':'box',
  Depreciation:'clock', 'Book figures':'tag', 'Disposal details':'receipt', Notes:'receipt', Documents:'box',
} as const;
export type AccountingSection = keyof typeof icons;
export const accountingSections = Object.keys(icons) as AccountingSection[];
export type AccountingDocuments = {documents:number; queuedDocuments:number};

// Partial older records can be opened even before their treatment is confirmed.
export function hasAccountingDetails(topic:AccountingSection, a:Answers, docs:AccountingDocuments) {
  switch (topic) {
    case 'Accounting treatment': return true;
    case 'Acquisition details': return Boolean(a.acquisitionDate || a.acquisitionCost || a.supplier || a.reference);
    case 'Asset status': return Boolean(a.assetClass || a.inUse || a.disposition || a.depreciates);
    case 'Depreciation': return a.depreciates === 'Yes';
    case 'Book figures': return Boolean(a.bookDate || a.carrying || a.accumulated);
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
        if (canDepreciate(a.treatment) && a.depreciates==='Unknown') return deferred('Depreciation status to confirm with accountant');
        if (canDepreciate(a.treatment) && !depreciationStatus(a)) return partial('Choose the depreciation status');
        if (a.treatment==='Fixed asset' && a.inUse==='Unknown') return deferred('Current use to confirm');
        if (a.treatment === 'Fixed asset' && !a.inUse) return partial('Confirm current use');
        return complete([a.disposition,a.inUse==='Yes' && 'Still in use',canDepreciate(a.treatment) && depreciationStatusChoices.find(option=>option.value===depreciationStatus(a))?.label].filter(Boolean).join(' · '));
      case 'Depreciation':
        if (a.fullyDepreciated==='Yes') return complete('Fully depreciated');
        if (a.method==='To confirm') return deferred('Method to confirm with accountant');
        if (!a.method && !a.start && !a.available && !a.life && !a.residual) return partial('Add the depreciation method and start date');
        if (!a.method || a.method === 'To confirm') return partial('Confirm the depreciation method');
        if (a.method === 'Other' && !a.methodOther) return partial('Add the method name');
        if (!a.start) return partial('Add the depreciation start date');
        if (a.method === 'Units of production' && (!a.estimatedUnits || !a.unitName)) return partial('Add lifetime units and measure');
        if (a.method === 'Diminishing balance' && !a.depreciationRate) return partial('Add the annual rate');
        if (a.method === 'Straight-line' && !a.life) return partial('Add the useful life');
        return complete(a.method === 'Other' ? a.methodOther : a.method);
      case 'Book figures':
        if (!hasAccountingDetails(title,a,docs)) return ready('Add a dated carrying amount');
        if (!a.bookDate) return partial('Add the reporting date');
        if (!a.carrying) return partial('Add the carrying amount');
        if (a.carryingVat==='Unknown') return deferred('Book figure VAT basis to confirm');
        if (!a.carryingVat) return partial('Confirm the carrying amount VAT basis');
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
