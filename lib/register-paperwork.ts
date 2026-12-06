import {pledgeQuestion, pledgePurposes} from './asset-finance-status';
import {coverTerms} from './insurance-cover-terms';
import {accountingTreatments, accountingVatOptions, canDepreciate, hasBookValue} from './accounting-paperwork';
import {agriculturalMotor, agriculturalMotorLevels, liabilityOnly} from './asset-insurance-cover';
import { licenceLabels, parseLicenceStatus, type LicenceStatus } from './licence-share-readiness';
export const audiences = ['Owner', 'Dealer', 'Insurer', 'Financier', 'Accountant', 'Licence renewal partner'] as const;
export type Audience = typeof audiences[number];
export type FinanceAudience = Extract<Audience, 'Financier' | 'Accountant'>;
export type PaperworkSection = 'accounting' | 'finance' | 'insurance' | 'license';

// Legacy revisions keep their original audit data. Active forms and shared history omit these fields.
const retiredFollowUpKeys = new Set(['waiting','waitingField','waitingFor','waitingFrom','reviewOn']);
const retiredLicenceKeys = new Set(['submitted','submissionDate','renewalNote','renewalReference']);

export function isRetiredPaperworkField(section: PaperworkSection, key: string) {
  return retiredFollowUpKeys.has(key) || (section === 'license' && retiredLicenceKeys.has(key));
}

export type PaperworkField = {
  key: string;
  label: string;
  type?: 'date' | 'money' | 'number';
  options?: readonly string[];
  when?: [string, string];
  basisFor?: string;
  licenceStatuses?: LicenceStatus[];
  insurance?: 'active' | 'individual';
};

export const paperworkFields: Record<PaperworkSection, PaperworkField[][]> = {
  accounting: [
    [
      {key:'acquisitionDate', label:'Acquisition date', type:'date'},
      {key:'acquisitionCost', label:'Acquisition cost excl. VAT', type:'money'},
      {key:'acquisitionGross', label:'Purchase amount incl. VAT', type:'money', when:['vatBasis','Including VAT']},
      {key:'supplier', label:'Supplier'},
      {key:'reference', label:'Accounting reference'},
      {key:'assetClass', label:'Asset class'},
      {key:'treatment', label:'Accounting treatment', options:accountingTreatments},
      {key:'customTreatment', label:'Treatment name', when:['treatment','Other']},
      {key:'vatBasis', label:'Purchase VAT basis', options:accountingVatOptions},
    ],
    [
      {key:'depreciates', label:'Does depreciation apply?', options:['Yes','No','Not started yet','Unknown'], when:['treatment','Fixed asset']},
      {key:'available', label:'Available for use', type:'date', when:['depreciates','Yes']},
      {key:'start', label:'Depreciation start date', type:'date', when:['depreciates','Yes']},
      {key:'method', label:'Depreciation method', when:['depreciates','Yes']},
      {key:'methodOther', label:'Method name', when:['method','Other']},
      {key:'depreciationRate', label:'Annual rate (%)', type:'number', when:['method','Diminishing balance']},
      {key:'estimatedUnits', label:'Expected lifetime units', type:'number', when:['method','Units of production']},
      {key:'unitName', label:'Unit of measure', when:['method','Units of production']},
      {key:'life', label:'Useful life in years', type:'number', when:['depreciates','Yes']},
      {key:'residual', label:'Residual value', type:'money', when:['depreciates','Yes']},
      {key:'residualVat', label:'Residual value VAT basis', options:accountingVatOptions, basisFor:'residual'},
      {key:'fullyDepreciated', label:'Fully depreciated?', options:['Yes','No','Unknown'], when:['depreciates','Yes']},
      {key:'inUse', label:'Still in use?', when:['treatment','Fixed asset'], options:['Yes','No','Unknown']},
    ],
    [
      {key:'note', label:'Accounting note'},
      {key:'disposition', label:'Disposal status', options:['Held','Disposed','Unknown']},
      {key:'disposalDate', label:'Disposal date', type:'date'},
      {key:'proceeds', label:'Disposal proceeds', type:'money'},
      {key:'proceedsVat', label:'Disposal proceeds VAT basis', options:accountingVatOptions, basisFor:'proceeds'},
      {key:'disposalReference', label:'Disposal reference'},
    ],
  ],
  finance: [[
    {key:'financeStatus',label:'Finance status',options:['Financed','Paid off','Bought outright','Not financed','Unknown','Not applicable']},
    {key:'financierName',label:'Financier'},
    {key:'financeReferenceNumber',label:'Agreement reference'},
    {key:'financeCurrentOutstandingExVat',label:'Outstanding balance excl. VAT',type:'money'},
    {key:'financeOriginalAmountExVat',label:'Original amount excl. VAT',type:'money'},
    {key:'financeMonthlyPaymentExVat',label:'Monthly instalment excl. VAT',type:'money'},
    {key:'financeInterestRatePercent',label:'Interest rate %',type:'number'},
    {key:'financeTermMonths',label:'Term in months',type:'number'},
    {key:'financeBalloonPaymentExVat',label:'Balloon excl. VAT',type:'money'},
    {key:'financeNote',label:'Finance note'},
    {key:'settled',label:'Confirmed settlement date',type:'date'},
    {key:'released',label:'Security release date',type:'date'},
    {key:'acquired', label:'Acquisition method', options:['Bought outright','Bought on finance','Leased','Other','Unknown']},
    {key:'pledged', label:'Pledged as security?', options:['Yes','No','Unknown']},
    {key:'securityHolder', label:'Security holder'},
    {key:'securityPurpose', label:pledgeQuestion, options:pledgePurposes},
    {key:'securityPurposeOther', label:'Describe the facility', when:['securityPurpose','Another loan or facility']},
    {key:'facility', label:'Facility reference'},
    {key:'securityAmountBasis', label:'Amount secured by this asset', options:['Amount stated','No separate amount stated','Unknown']},
    {key:'securityAmount', label:'Secured amount as stated (R)', type:'money', when:['securityAmountBasis','Amount stated']},
    {key:'balanceDate', label:'Balance as at', type:'date'},
    {key:'agreementStart', label:'Agreement start date', type:'date'},
    {key:'paymentFrequency', label:'Payment frequency', options:['Monthly','Weekly','Quarterly','Twice yearly','Annually','Seasonal','Other']},
    {key:'paymentFrequencyOther', label:'Payment schedule', when:['paymentFrequency','Other']},
    {key:'scheduledInstalment', label:'Instalment excl. VAT', type:'money'},
    {key:'nextPayment', label:'Next payment due', type:'date'},
    {key:'agreementEnd', label:'Agreement end date', type:'date'},
    {key:'quote', label:'Settlement quote amount', type:'money'},
    {key:'quoteExpiry', label:'Settlement quote expiry', type:'date'},
  ]],
  insurance: [[
    {key:'insuranceStatus',label:'Insurance status',options:['Insured','Not insured','Unknown','Not applicable']},
    {insurance:'individual',key:'scheduledAmount',label:'Sum insured',type:'money'},
    {insurance:'individual',key:'insuredValueExVat',label:'Scheduled amount excluding VAT',type:'money'},
    {insurance:'active',key:'insuranceInsurerName',label:'Insurer name'},
    {insurance:'active',key:'insurancePolicyNumber',label:'Policy number'},
    {insurance:'active',key:'insuranceRenewalDate',label:'Policy renewal date',type:'date'},
    {insurance:'active',key:'listing', label:'How is it listed?', options:['Individually','Under a group','Unknown']},
    {insurance:'active',key:'group', label:'Group reference', when:['listing','Under a group']},
    {insurance:'active',key:'assetGroupAmount',label:'Asset share under group cover',type:'money',when:['listing','Under a group']},
    {insurance:'active',key:'groupLimit',label:'Group insurance limit',type:'money',when:['listing','Under a group']},
    {insurance:'active',key:'section', label:'Policy section or schedule item'},
    {insurance:'active',key:'cover', label:'Confirmed cover type'},
    {insurance:'active',key:'agriculturalMotorLevel', label:'Agricultural motor cover level', options:agriculturalMotorLevels},
    {insurance:'active',key:'coverTerms', label:'Cover terms'},
    {insurance:'active',key:'basis', label:'Valuation basis'},
    {insurance:'active',key:'vatBasis', label:'Scheduled amount VAT basis', options:['Excluding VAT','Including VAT','No VAT','Unknown']},
    {insurance:'active',key:'liabilityLimit',label:'Liability limit',type:'money'},
    {insurance:'active',key:'excess', label:'Asset-specific excess'},
    {insurance:'active',key:'usualLocation',label:'Usual location'},
    {insurance:'active',key:'insuranceNote',label:'Insurance note'},
  ]],
  license: [[
    {key:'licenseStatus', label:'Licence status', options:Object.values(licenceLabels)},
    {key:'licenseRegistrationNumber', label:'Registration number', licenceStatuses:['yes','expired','no','deregistration_pending','deregistered']},
    {key:'licenseRenewalDate', label:'Licence disc expiry date', type:'date', licenceStatuses:['yes','expired']},
    {key:'type', label:'Licence type', licenceStatuses:['yes','expired']},
    {key:'deregistrationSubmitted', label:'Deregistration submitted', type:'date', licenceStatuses:['deregistration_pending','deregistered']},
    {key:'deregistrationReference', label:'Deregistration reference', licenceStatuses:['deregistration_pending','deregistered']},
    {key:'firstApplication', label:'First licence application underway?', options:['Yes','No','Unknown'], licenceStatuses:['no']},
    {key:'applicationDate', label:'Application date', type:'date', when:['firstApplication','Yes'], licenceStatuses:['no']},
    {key:'applicationReference', label:'Application reference', when:['firstApplication','Yes'], licenceStatuses:['no']},
    {key:'deregistrationReason', label:'Reason for deregistration', licenceStatuses:['deregistration_pending','deregistered']},
    {key:'deregistrationDate', label:'Confirmed deregistration date', type:'date', licenceStatuses:['deregistered']},
    {key:'licenseNote', label:'Licence note', licenceStatuses:['yes','expired','no','deregistration_pending','deregistered']},
  ]],
};

export const depreciationMethods = ['Straight-line','Diminishing balance','Units of production','Other','To confirm'];

export type Answers = Record<string, string>;
export const bookFields: PaperworkField[] = [
  {key:'bookDate', label:'Reporting date', type:'date'},
  {key:'carrying', label:'Carrying amount', type:'money'},
  {key:'accumulated', label:'Accumulated depreciation', type:'money'},
  {key:'carryingVat', label:'Carrying amount VAT basis', options:accountingVatOptions, basisFor:'carrying'},
  {key:'accumulatedVat', label:'Depreciation VAT basis', options:accountingVatOptions, basisFor:'accumulated'},
];

export function visibleQuestion(field: PaperworkField, answers: Answers, ownerNotes = false): boolean {
  if (ownerNotes && (field.key === 'insuranceNote' || field.key === 'licenseNote')) return true;
  if (['methodOther','depreciationRate','estimatedUnits','unitName'].includes(field.key) && (!canDepreciate(answers.treatment) || answers.depreciates!=='Yes')) return false;
  if (field.key==='life' && answers.method==='Units of production') return false;
  if (field.key==='financeMonthlyPaymentExVat') return answers.paymentFrequency==='Monthly' || !answers.paymentFrequency && Boolean(answers.financeMonthlyPaymentExVat);
  if (field.key==='scheduledInstalment') return answers.paymentFrequency!=='Monthly' && Boolean(answers.paymentFrequency || !answers.financeMonthlyPaymentExVat);
  if (field.basisFor) {
    const amount = [...bookFields, ...paperworkFields.accounting.flat()].find(item => item.key === field.basisFor)!;
    return visibleQuestion(amount, answers);
  }
  if (field.key === 'depreciates') return canDepreciate(answers.treatment);
  if (field.insurance && answers.insuranceStatus !== 'Insured') return false;
  if (field.insurance && ['scheduledAmount','insuredValueExVat','assetGroupAmount','basis','vatBasis'].includes(field.key) && liabilityOnly(answers)) return false;
  if (field.key==='agriculturalMotorLevel' && !answers.cover?.split('\n').includes(agriculturalMotor)) return false;
  if (field.key==='coverTerms' && !answers.cover?.trim()) return false;
  if (field.key === 'groupLimit' && !answers.group?.trim()) return false;
  if (field.key === 'liabilityLimit' && !(liabilityOnly(answers) || /liability|comprehensive motor|agricultural motor|third party/i.test(answers.cover || ''))) return false;
  if (field.insurance === 'individual' && answers.listing !== 'Individually') return false;
  if (['bookDate','carrying','accumulated'].includes(field.key)) {
    if (answers.treatment && !hasBookValue(answers.treatment)) return false;
    if (field.key === 'accumulated' && answers.treatment &&
        !(canDepreciate(answers.treatment) && (answers.depreciates === 'Yes' || !answers.depreciates && answers.accumulated))) return false;
  }
  if (['disposalDate','disposalReference','proceeds'].includes(field.key) &&
      !(answers.disposition === 'Disposed' || !answers.disposition && (answers.disposalDate || answers.disposalReference || answers.proceeds))) return false;
  if (field.licenceStatuses && !field.licenceStatuses.includes(parseLicenceStatus(answers.licenseStatus) ?? 'unknown')) return false;
  if (!field.when) return true;
  const [key, value] = field.when;
  return answers[key] === value && (key !== 'depreciates' || canDepreciate(answers.treatment));
}

export class PaperworkValidationError extends Error {}

export function validateDeregistrationDates(answers: Answers, changes: Answers) {
  if (answers.licenseStatus === 'Deregistered' && (changes.deregistrationDate || changes.deregistrationSubmitted) &&
      answers.deregistrationDate && answers.deregistrationSubmitted && answers.deregistrationDate < answers.deregistrationSubmitted) {
    throw new PaperworkValidationError('The confirmation date must be on or after the submission date.');
  }
}

export function validateAnswers(section: PaperworkSection, input: unknown): Answers {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid answers.');
  const fields = [...paperworkFields[section].flat(), ...(section === 'accounting' ? bookFields : [])];
  const result: Answers = {};
  for (const [key, raw] of Object.entries(input)) {
    if ((section==='finance' && (key==='showPaymentTerms' || key==='showSettlementQuote' || key==='financeStatusConfirmed')) || (section==='accounting' && key==='showBookFigures')) {
      if (raw!=='Yes' && raw!=='No') throw Error('Invalid paperwork selection.');
      result[key]=raw;
      continue;
    }
    const field = fields.find(item => item.key === key);
    if (!field || typeof raw !== 'string' || raw.length > (key==='coverTerms'?64000:2000)) throw Error('Invalid paperwork field.');
    const value = raw.trim();
    if (key==='coverTerms') coverTerms(value);
    if (field.key === 'customTreatment' && (value.length > 80 || /[\r\n]/.test(value))) throw Error('Use a single treatment name of up to 80 characters.');
    if (value && field.options && !field.options.includes(value)) throw Error('Choose a valid '+field.label+'.');
    if (value && field.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value)) throw Error('Enter a valid '+field.label+'.');
    if (value && (field.type === 'money' || field.type === 'number') && !/^\d{1,12}(\.\d{1,2})?$/.test(value)) throw Error('Enter a valid '+field.label+'.');
    if (key === 'financeTermMonths' && value && !/^\d+$/.test(value)) throw Error('Enter the term in whole months.');
    result[key] = value;
  }
  if (result.depreciationRate && Number(result.depreciationRate)>100) throw Error('Enter a rate of 100% or less.');
  return result;
}

export const businessAudienceBySubtype: Record<string, Audience> = {
  'accounting-services': 'Accountant',
  'finance-services': 'Financier',
  'insurance-services': 'Insurer',
  'licensing-services': 'Licence renewal partner',
  'machinery-dealer': 'Dealer',
  'motor-dealer': 'Dealer',
  auctioneer: 'Dealer',
  'auction-house': 'Dealer',
  'maintenance-services': 'Dealer',
  'equipment-middleman': 'Dealer',
  contributor: 'Dealer',
};

export function accountAudience(type:string,subtype:string): Audience | null {
  if (type === 'owner') return 'Owner';
  if (type === 'licensing') return 'Licence renewal partner';
  if (type === 'insurance') return 'Insurer';
  if (type === 'finance') return subtype === 'accountant' ? 'Accountant' : 'Financier';
  if (type === 'dealer' || type === 'business') {
    return businessAudienceBySubtype[subtype] ?? null;
  }
  return null;
}

/** A recipient's business type selects the view. Only the original share supplies its data. */
export function unsharedBusinessDetails(profile: {accountType:string; accountSubtype:string} | undefined, sharedAudience: unknown): string | undefined {
  if (!profile) return;
  const audience = accountAudience(profile.accountType, profile.accountSubtype);
  if (!audience || audience === 'Owner' || audience === sharedAudience) return;
  if (audience === 'Dealer') {
    if (!sharedAudience || sharedAudience === 'Owner') return;
    return 'Dealer details not shared';
  }
  const labels = {Insurer:'Insurance', Financier:'Finance', Accountant:'Accounting', 'Licence renewal partner':'Licence'};
  return labels[audience] + ' details not shared';
}

export const specialistActions: Partial<Record<Audience,Record<string,string>>> = {
  Insurer:{cover:'Update insurance details',upload:'Upload insurance documents',history:'View insurance history'},
  Financier:{confirmStatus:'Confirm finance status',agreement:'Update agreement',balance:'Balance or quote',settle:'Settlement or release',assetIdentity:'Update asset identity',serialNumber:'Update serial / VIN',viewDocuments:'View finance documents',upload:'Upload finance documents',addPhotos:'Add photos',history:'View finance history'},
  Accountant:{classify:'Update acquisition and classification',books:'Update value in accounts',dispose:'Record disposal details',upload:'Upload accounting documents',history:'View accounting history'},
  'Licence renewal partner':{assetIdentity:'Update asset identity',yearModel:'Update year model',licence:'Update licence details',upload:'Upload licence documents',history:'View licence history',serialNumber:'Update serial / VIN',addPhotos:'Add photos'},
};
export function licenceShareActions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  // Older links granted identity and year together.
  const actions = value.includes('updateAsset') ? [...value,'assetIdentity','yearModel'] : value;
  return Object.keys(specialistActions['Licence renewal partner']!).filter(action => actions.includes(action));
}

// Figures can be withheld while a financier still maintains non-monetary agreement details.
export function financeFigureField(key:string) {
  return ['financeCurrentOutstandingExVat','balanceDate','quote','quoteExpiry','financeOriginalAmountExVat',
    'financeMonthlyPaymentExVat','scheduledInstalment','financeInterestRatePercent','financeBalloonPaymentExVat',
    'securityAmount','securityAmountBasis','acquisitionCost','financeNote','paymentFrequency','paymentFrequencyOther'].includes(key);
}

export function actionFields(section:PaperworkSection,action:string):string[] {
  const fields=paperworkFields[section];
  if(section==='accounting') {
    if(action==='classify')return fields[0].map(f=>f.key);
    if(action==='books')return [...fields[1].map(f=>f.key),...bookFields.map(f=>f.key)];
    if(action==='dispose')return [...fields[2].map(f=>f.key)];
  }
  if(section==='finance') {
    if(action==='confirmStatus')return ['financeStatus'];
    if(action==='balance')return ['financeCurrentOutstandingExVat','balanceDate','quote','quoteExpiry'];
    if(action==='settle')return ['settled','released'];
    if(action==='agreement')return fields.flat().map(f=>f.key).filter(k=>!['financeStatus','financeCurrentOutstandingExVat','balanceDate','quote','quoteExpiry','settled','released'].includes(k));
  }
  if(section==='license' && action==='licence')return fields.flat().map(f=>f.key);
  return section==='insurance' && action==='cover' ? fields.flat().map(f=>f.key).filter(key=>key!=='groupLimit') : [];
}
export function documentForAudience(audience:Audience,category:string,type:string|null) {
  if(audience==='Owner' || audience==='Dealer')return true;
  if(audience==='Accountant')return category==='tax-accounting'||type==='invoice-proof-of-purchase';
  return category===({Insurer:'insurance',Financier:'finance','Licence renewal partner':'licence'} as const)[audience];
}
