import type {Answers} from '../lib/register-paperwork';
import {agriculturalMotor, liabilityOnly} from '../lib/asset-insurance-cover';
import {coverTerms} from '../lib/insurance-cover-terms';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Insurance status':'briefcase', 'Policy schedule':'receipt', 'Policy details':'briefcase',
  'Sum insured':'tag', 'Group cover':'box', 'Terms and limits':'receipt', 'Usual location':'place', Notes:'receipt', Documents:'box',
} as const;
export type InsuranceSection = keyof typeof icons;
export type InsuranceOverviewContext = {statusRecorded:boolean; documents:number; queuedDocuments:number; draft?:boolean};

const ready = (caption:string):SectionSummary=>({state:'optional',caption});
const deferred = (caption:string):SectionSummary=>({state:'deferred',caption});
const partial = (caption:string):SectionSummary=>({state:'partial',caption});
const complete = (caption:string):SectionSummary=>({state:'complete',caption});
const rand = (value:string) => 'R '+Number(value.replace(/\s/g,'')).toLocaleString('en-ZA',{maximumFractionDigits:2});

export function insuranceTile(title: InsuranceSection, a: Answers, recorded: boolean, context:InsuranceOverviewContext): SectionTile<InsuranceSection> {
  const covers = (a.cover || '').split('\n').filter(Boolean);
  function summary(): SectionSummary {
    switch (title) {
      case 'Insurance status':
        if (!recorded) return partial('Choose the current cover status');
        if (!a.insuranceStatus || a.insuranceStatus==='Unknown') return deferred('Insurance status to confirm');
        return complete([a.insuranceStatus, a.insuranceStatus==='Insured' && a.listing && a.listing!=='Unknown' && a.listing].filter(Boolean).join(' · '));
      case 'Policy schedule':
        if (a.listing==='Unknown') return deferred('Policy listing to confirm');
        if ( (!a.listing && (a.section || covers.length))) return partial('Confirm how the asset is listed');
        if (!a.listing) return partial('Choose listing and cover');
        if (!covers.length) return partial('Add the cover shown on the schedule');
        if (covers.includes(agriculturalMotor)) {
          if (a.agriculturalMotorLevel==='To confirm') return deferred('Motor cover level to confirm');
          if (!a.agriculturalMotorLevel) return partial('Confirm the agricultural motor cover level');
          if (covers.length===1) return complete(agriculturalMotor+' · '+a.agriculturalMotorLevel);
        }
        return complete(a.listing+' · '+(covers.length===1 ? covers[0] : covers.length+' covers'));
      case 'Policy details':
        if (!a.insuranceInsurerName && !a.insurancePolicyNumber && !a.insuranceRenewalDate) return partial('Add insurer and policy number');
        if (!a.insuranceInsurerName) return partial('Add the insurer');
        if (!a.insurancePolicyNumber) return partial('Add the policy number');
        return complete(a.insuranceInsurerName+' · '+a.insurancePolicyNumber);
      case 'Sum insured':
        if (!a.scheduledAmount) return partial('Add this asset’s scheduled amount');
        if (a.vatBasis==='Unknown') return deferred('Sum insured VAT basis to confirm');
        if (!a.vatBasis) return partial('Confirm the VAT basis');
        return complete(rand(a.scheduledAmount)+' · '+a.vatBasis);
      case 'Group cover':
        if (!a.group) return partial('Add the group reference');
        return complete(a.group+(a.groupLimit ? ' · Group limit '+rand(a.groupLimit) : ''));
      case 'Terms and limits': {
        const terms=coverTerms(a.coverTerms).filter(term=>covers.includes(term.cover));
        const valueTerms=terms.filter(t=>!liabilityOnly({...a,cover:t.cover}));
        const missing=valueTerms.find(t=>t.basis==='First loss' && !t.limit && !t.percent);
        if (missing) return partial(covers.length===1 ? 'Add the first-loss amount or percentage' : missing.cover+' · Add first-loss limit');
        if (valueTerms.some(t=>t.basis==='To confirm')) return deferred('Cover limit basis to confirm');
        if (covers.includes(agriculturalMotor) && a.agriculturalMotorLevel && !['Third party only','To confirm'].includes(a.agriculturalMotorLevel) &&
            !terms.some(t=>t.cover===agriculturalMotor && t.basis)) return partial('Choose the agricultural motor limit basis');
        if (liabilityOnly(a) && !a.liabilityLimit) return partial('Add the liability limit from the schedule');
        if (covers.length===1 && valueTerms[0]?.basis) {
          const term=valueTerms[0];
          return complete([term.cover===agriculturalMotor && a.agriculturalMotorLevel,term.basis,term.limit && rand(term.limit),term.percent && term.percent+'%'].filter(Boolean).join(' · '));
        }
        if (a.liabilityLimit) return complete('Liability limit '+rand(a.liabilityLimit));
        if (terms.length) return complete('Terms recorded for '+terms.length+(terms.length===1?' cover':' covers'));
        if (a.basis || a.excess) return complete(a.basis || 'Excess · '+a.excess);
        return ready(covers.length ? 'Add limits and excess' : 'Add policy terms');
      }
      case 'Usual location': return a.usualLocation ? complete(a.usualLocation) : ready('Confirm the insured location');
      case 'Notes': return a.insuranceNote?.trim() ? complete(a.insuranceNote.trim()) : ready('Add an insurance note');
      case 'Documents':
        if (context.queuedDocuments) return partial('Documents awaiting upload');
        return context.documents ? complete(context.documents+(context.documents===1?' document attached':' documents attached')) : ready('Attach policy documents');
    }
  }
  const detail = summary();
  if (context.draft && detail.state==='complete' && title!=='Documents') {
    return {title,icon:icons[title],...partial(detail.caption+' · Save with asset')};
  }
  return {title,icon:icons[title],...detail};
}
