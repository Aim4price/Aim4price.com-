'use client';
import { assetFinanceStatus, normalizeFinanceStatusChoice, ownFinancePledge, financeLabels, financeQuestionApplies } from '../lib/asset-finance-status';
import { licenceExpiryNotice } from '../lib/licence-summary';
import { licenceLabels, licenceCanRenew, licenceShowsRegistration, parseLicenceStatus } from '../lib/licence-share-readiness';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {coverTerms} from '../lib/insurance-cover-terms';
import {agriculturalMotor, liabilityOnly} from '../lib/asset-insurance-cover';
import {financeDateHints} from './finance-paperwork-copy';
import {depreciationStatus, depreciationStatusChoices, treatmentLabel} from '../lib/accounting-paperwork';
import LeadActionDialog from './leads/LeadActionDialog';
import SettlementConfirmation from './SettlementConfirmation';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import RegisterActionButton from './asset-register/RegisterActionButton';
import actionStyles from './leads/ManageActionGrid.module.css';
import { createPortal } from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import DateInput from './DateInput';
import { RegisterPaperworkField, usePaperworkRecord } from './RegisterPaperworkRecord';
import { actionFields, bookFields, paperworkFields, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import AssetNetAmountField from './asset-register/AssetNetAmountField';
import StraightLineBookValues, {type BookValueEditor} from './StraightLineBookValues';
import {usesStraightLine} from '../lib/straight-line-estimate';
import {AccountingTreatmentDialog} from './AccountingPaperworkField';
import {accountingSections, accountingTile, accountingHelp, hasDepreciationTerms, hasAccountingDetails, type AccountingDocuments, type AccountingSection} from './accounting-paperwork-overview';
import PaperworkSectionOverview from './PaperworkSectionOverview';
import {licenceDateHints, licenceTile, type LicenceOverviewContext, type LicenceSection} from './licence-paperwork-overview';
import {insuranceTile,type InsuranceOverviewContext,type InsuranceSection} from './insurance-paperwork-overview';
import FinancePaperworkOverview, {type FinanceOverviewContext, type FinanceSection} from './FinancePaperworkOverview';
import AssetChoiceCards, {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import {PaperworkCardContext} from './asset-register/paperworkCardLayout';
import styles from '../app/asset-register/page.module.css';
export type AssetStatusChoice = 'yes'|'no'|'unknown'|'not_applicable'|'expired'|'deregistered' | 'deregistration_pending';
export type FinanceStatusChoice = AssetStatusChoice|'paid'|'outright';
export type AssetStatusDraft = {
  financeStatus: FinanceStatusChoice;
  financeType: string;
  financeCurrentOutstandingExVat: string;
  financierName: string;
  financeNote: string;
  financeBoughtWhen: string;
  financeBoughtForExVat: string;
  financeOriginalAmountExVat: string;
  financeMonthlyPaymentExVat: string;
  financeInterestRatePercent: string;
  financeTermMonths: string;
  financeBalloonPaymentExVat: string;
  financeSettlementDate: string;
  financeReferenceNumber: string;
  insuranceStatus: AssetStatusChoice;
  insuredValueExVat: string;
  insuranceInsurerName: string;
  insurancePolicyNumber: string;
  insuranceRenewalDate: string;
  insuranceNote: string;
  licenseStatus: AssetStatusChoice;
  licenseStatusConfirmed?: boolean;
  licenseRegistrationNumber: string;
  licenseRenewalDate: string;
  licenseNote: string;
};
const QUICK_FINANCE_STATUS_OPTIONS: Array<{ value: FinanceStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Financed', description: 'An active finance agreement' },
  { value: 'paid', label: 'Paid off', description: 'Agreement settled' },
  { value: 'outright', label: financeLabels.outright, description: 'Paid in full at purchase' },
  { value: 'no', label: 'Not financed', description: 'No current finance agreement recorded' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'Finance does not apply to this asset' },
];

const currentFinanceOptions = [
  {value:'yes',label:'Financed',description:'There is an active finance agreement'},
  {value:'no',label:'No active finance',description:'The asset has no current finance agreement'},
  {value:'unknown',label:'To confirm',description:'Check whether an agreement is active'},
  {value:'not_applicable',label:'Not applicable',description:'Finance is outside the scope of this record'},
] as const;
const financeHistoryOptions = [
  {value:'paid',label:'Paid off',description:'The finance agreement was settled'},
  {value:'outright',label:'Bought outright',description:'Paid in full at purchase'},
  {value:'no',label:'History unknown',description:'Record only that there is no active agreement'},
] as const;

const QUICK_INSURANCE_STATUS_OPTIONS: Array<{ value: AssetStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Insured', description: 'Active policy' },
  { value: 'no', label: 'Not insured', description: 'No active cover' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'Outside scope' },
];

const QUICK_LICENSE_STATUS_OPTIONS: Array<{ value: AssetStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Licensed', description: 'Valid licence disc' },
  { value: 'expired', label: 'Expired', description: 'Disc has expired' },
  { value: 'deregistration_pending', label: 'Deregistration pending', description: 'Awaiting confirmation' },
  { value: 'deregistered', label: 'Deregistered', description: 'Deregistration confirmed' },
  { value: 'no', label: 'Unlicensed', description: 'No licence held' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'No licence required' },
];

const FINANCE_TYPE_OPTIONS: Array<{ value: string; label: string; description: string }> = [
  { value: 'asset_specific', label: 'This asset only', description: 'An individual finance agreement' },
  { value: 'bulk_group', label: 'Several assets', description: 'One shared finance facility' },
  { value: 'unknown', label: 'To confirm', description: 'Check the agreement later' },
];

type Section = Exclude<PaperworkSection, 'accounting'>;
const PAPERWORK_LABELS: Record<PaperworkSection, string> = { accounting: 'Accounting', finance: 'Finance', insurance: 'Insurance', license: 'Licence' };

type Props = {
  assetStatusDraft: AssetStatusDraft;
  assetStatusEditView: PaperworkSection | 'hub';
  assetLicenseApplicable: boolean;
  openAssetStatusEditView: (section: Section) => void;
  updateAssetStatusDraftField: <K extends keyof AssetStatusDraft>(key: K, value: AssetStatusDraft[K]) => void;
  setAssetFinanceStatus: (value: FinanceStatusChoice) => void;
  setAssetFinanceType: (value: string) => void;
  setAssetInsuranceStatus: (value: AssetStatusChoice) => void;
  setAssetLicenseStatus: (value: AssetStatusChoice) => void;
  handleInsuredValueChange: (value: string) => void;
  finishAssetStatusSection: (section: Section) => void | Promise<void>;
  isSavingAssetStatus: boolean;
  assetStatusError: string;
  summaries: Record<Section, string>;
  documentControls?: Partial<Record<PaperworkSection, ReactNode>>;
  accountingOverview?: AccountingDocuments;
  licenceOverview?: LicenceOverviewContext;
  financeOverview?: FinanceOverviewContext;
  insuranceOverview?: InsuranceOverviewContext;
  bulkFinanceControl?: ReactNode;
  facilityBalanceControl?: ReactNode;
  facilityDateControl?: ReactNode;
  facilityReady?: boolean;
  saveSharedDraft?: () => Promise<void>;
  sharedDraftDirty?: boolean;
  ownerPaperwork?: {
    assetId: string;
    openAccounting: () => void;
    returnToPaperwork: () => void;
    assetAutosaving?: boolean;
    onSaved: (item: RegisterAsset, securityOnly?: boolean) => void;
    setSaving: (busy: boolean) => void;
    retryAssetSave?: () => void;
    assetSavePending: boolean;
    financeDirty: boolean;
    saveFinanceSection: (topic: BoardTopic) => Promise<boolean>;
    saveFinanceStatus: (status:FinanceStatusChoice) => Promise<boolean>;
  };
  exitRef?: {current: (() => void) | null};
  onReturn?: () => void;
  footerHost?: HTMLElement | null;
};

function AccountingSummary({assetId}: {assetId:string}) {
  const record = usePaperworkRecord('/api/asset-register/'+encodeURIComponent(assetId)+'/paperwork?section=accounting','accounting');
  if (!record.loaded) return <small>{record.error ? 'Open to review' : 'Loading…'}</small>;
  const {treatment,customTreatment} = record.answers;
  return <small>{treatment === 'Needs review' ? 'Ask my accountant' : treatmentLabel(treatment,customTreatment) || 'Choose treatment'}</small>;
}

function PaperworkPanel({section,children}: {section:Props['assetStatusEditView']; children:ReactNode}) {
  return <section data-asset-paperwork data-finance-slide={section !== 'hub' || undefined}
    className={`${styles.manualStageCard} ${styles.manualSingleStageCard} ${styles.manualCompactStageCard} ${styles.assetUpdateStageCard} ${styles.fullWidth} ${styles.assetStatusStageCard} ${styles.paperworkPanel}`}>
    <PaperworkCardContext.Provider value={true}>{children}</PaperworkCardContext.Provider>
  </section>;
}

export default function AssetPaperworkFields(props: Props) {
  const { assetStatusEditView, assetStatusError, openAssetStatusEditView, assetLicenseApplicable, isSavingAssetStatus, summaries } = props;
  return (
    <PaperworkPanel section={assetStatusEditView}>
      {assetStatusError && <p role="alert" className={styles.assetStatusError}>{assetStatusError}</p>}
      {assetStatusEditView === 'hub' ? (
        <div className={`${styles.assetUpdateMenuBody} ${styles.ownerCommandModal} ${actionStyles.paperworkHub}`}>
          <div className={`${styles.optionsGrid} ${styles.assetOptionsGrid} ${styles.ownerCommandGrid} ${actionStyles.grid}`} data-manage-actions>
            {(['finance', 'insurance', 'license'] as const)
              .filter(section => section !== 'license' || assetLicenseApplicable)
              .map(section => (
                <RegisterActionButton key={section} className={`${styles.optionActionButton} ${styles.ownerCommandAction}`}
                  data-manage-action={section} onClick={() => openAssetStatusEditView(section)} disabled={isSavingAssetStatus}>
                  <AssetUpdateSectionIcon section={section} className={styles.buttonIcon} />
                  <span><strong>{PAPERWORK_LABELS[section]}</strong><small>{summaries[section]}</small></span>
                </RegisterActionButton>
              ))}
            {props.ownerPaperwork && (
              <RegisterActionButton className={`${styles.optionActionButton} ${styles.ownerCommandAction}`}
                data-manage-action="accounting" onClick={props.ownerPaperwork.openAccounting} disabled={isSavingAssetStatus}>
                <AssetUpdateSectionIcon section="accounting" className={styles.buttonIcon} />
                <span><strong>Accounting</strong><AccountingSummary key={props.ownerPaperwork.assetId} assetId={props.ownerPaperwork.assetId} /></span>
              </RegisterActionButton>
            )}
          </div>
        </div>
      ) : (assetStatusEditView !== 'license' || assetLicenseApplicable) && (
        <PaperworkEditor key={`${props.ownerPaperwork?.assetId ?? ''}/${assetStatusEditView}`} form={props} section={assetStatusEditView} />
      )}
    </PaperworkPanel>
  );
}

type TextFieldKey = Exclude<keyof AssetStatusDraft, 'financeStatus' | 'insuranceStatus' | 'licenseStatus' | 'licenseStatusConfirmed' | 'financeType'>;
type FieldOptions = { kind?: 'amount' | 'percent' | 'months' | 'registration'; placeholder?: string };
type BoardTopic = FinanceSection | InsuranceSection | AccountingSection | LicenceSection;
type PaperworkGroup = { licenceTopic?: LicenceSection; accountingTopic?: AccountingSection; insuranceTopic?: InsuranceSection; topic?: FinanceSection; title: string; fields: ReactNode; requiresFacility?: boolean };

function isSecurityField(key: string) {
  return key === 'pledged' || key === 'facility' || key === 'released' || key.startsWith('security');
}

function FinanceOption({title, caption, checked, onChange}: {
  title: string; caption: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return <label className={`${ui.financeOption} ${ui.paperworkCard}`} data-state={checked ? 'complete' : 'ready'} title={caption}>
    <input type="checkbox" aria-labelledby={id} aria-describedby={id+'-caption'} checked={checked} onChange={e=>onChange(e.target.checked)} />
    <span><strong id={id}>{title}</strong><small id={id+'-caption'}>{caption}</small></span>
  </label>;
}

type EditorControls = Pick<Props,'documentControls'|'isSavingAssetStatus'|'footerHost'|'exitRef'|'onReturn'>;
type SharedPaperworkRecord = Pick<NonNullable<Props['ownerPaperwork']>, 'returnToPaperwork'|'setSaving'> & {
  endpoint:string; onPersisted:()=>void; accounting?:{action:string;field?:string}; finance?:{action:string; field?:string};
};
type EditorProps = {section:PaperworkSection; form:Props} |
  (EditorControls & {section:'license'|'finance'|'accounting'; sharedRecord:SharedPaperworkRecord});

export function SharedPaperworkFields(props: EditorControls & {section:'license'|'finance'|'accounting'; sharedRecord:SharedPaperworkRecord}) {
  return <PaperworkPanel section={props.section}><PaperworkEditor {...props}/></PaperworkPanel>;
}

function PaperworkEditor(props: EditorProps) {
  const {section} = props;
  const form = 'form' in props ? props.form : undefined;
  const sharedRecord = 'sharedRecord' in props ? props.sharedRecord : undefined;
  const {documentControls, isSavingAssetStatus, footerHost, onReturn, exitRef} = 'form' in props ? props.form : props;
  const draft = form?.assetStatusDraft;
  const {bulkFinanceControl, facilityBalanceControl, facilityDateControl, facilityReady} = form ?? {};
  const ownerContext = form?.ownerPaperwork;
  const endpoint = sharedRecord?.endpoint ?? (ownerContext && `/api/asset-register/${encodeURIComponent(ownerContext.assetId)}/paperwork?section=${section}`);
  const partner = sharedRecord?.finance;
  const accounting = sharedRecord?.accounting;
  const record = usePaperworkRecord(endpoint, section, Boolean(partner), Boolean((form?.insuranceOverview || form?.licenceOverview) && ownerContext));
  const ownerPaperwork = sharedRecord ?? ownerContext;
  const board = section === 'finance' ? form?.financeOverview : undefined;
  const insuranceBoard = section === 'insurance' ? form?.insuranceOverview : undefined;
  const accountingBoard = section === 'accounting' && ownerContext ? form?.accountingOverview : undefined;
  const licenceBoard = section === 'license' ? form?.licenceOverview : undefined;
  const hasBoard = Boolean(board || insuranceBoard || accountingBoard || licenceBoard);
  const [chooseTreatment,setChooseTreatment] = useState(false);
  const [initialCover,setInitialCover] = useState<string>();
  const [savingSection,setSavingSection] = useState(false);
  const [openTopic,setOpenTopic] = useState<BoardTopic>();
  const [statusSelection,setStatusSelection] = useState<FinanceStatusChoice|''>();
  const [choosingHistory,setChoosingHistory] = useState(false);
  const [statusConfirmed,setStatusConfirmed] = useState(false);
  const bookEditor = useRef<BookValueEditor>(null);
  const [bookLookupBlocked,setBookLookupBlocked] = useState(false);
  const straightLineBooks = section === 'accounting' && usesStraightLine(record.answers) &&
    Boolean(accountingBoard || (accounting?.action==='books' && Object.hasOwn(record.answers,'acquisitionCost')));
  const lastTopic = useRef<BoardTopic>();
  const [termsChoice, setTermsChoice] = useState<boolean>();
  const selected = (key:string, fallback:boolean) => record.answers[key] ? record.answers[key] === 'Yes' : fallback;
  const showQuote = selected('showSettlementQuote', Boolean(record.answers.quote || record.answers.quoteExpiry));
  const [settlementOpen,setSettlementOpen] = useState(false);
  const [settlementDate,setSettlementDate] = useState('');
  const navigating = useRef(false);
  const documentsGroup = useRef<HTMLFieldSetElement>(null);
  const pledged = record.answers.pledged === 'Yes';
  const hasRelease = Boolean(record.answers.released);
  const [releaseDate,setReleaseDate] = useState<string>();
  const [confirmEvent,setConfirmEvent] = useState<{key:'released'|'settled'; proceed:()=>Promise<void>}>();
  const [eventChoice,setEventChoice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (openTopic || !lastTopic.current) heading.current?.focus();
  }, [openTopic]);

  function field(key: TextFieldKey, label: string, { kind, placeholder = 'Optional' }: FieldOptions = {}) {
    if (!form && !partner) return null;
    const value = partner ? record.answers[key] ?? '' : draft?.[key] ?? '';
    const update = form?.updateAssetStatusDraftField ?? record.change;
    if (kind === 'amount') {
      return <AssetNetAmountField explainBasis={section === 'finance' || Boolean(insuranceBoard)} wholeRand={section === 'insurance'} key={key} label={label.replace(/ (excl\.|excluding) VAT$/i,'')} value={value} className={ui.field}
        onChange={value=>key === 'insuredValueExVat' ? form?.handleInsuredValueChange(value) : update(key,value)}/>;
    }
    const numeric = kind === 'percent' || kind === 'months';
    function change(value: string) {
      if (kind === 'registration') update(key, value.toUpperCase());
      else update(key, value);
    }
    return (
      <label className={`${styles.field} ${ui.field}`}>
        <span>{label} {section !== 'finance' && <small>(optional)</small>}</span>
        <input value={value} onChange={event => change(event.target.value)} placeholder={placeholder}
          type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined}
          step={numeric ? (kind === 'months' ? 1 : 0.01) : undefined} />
      </label>
    );
  }

  function date(key: TextFieldKey, label: string) {
    if (!form || !draft) return null;
    const update = form.updateAssetStatusDraftField;
    return (
      <label className={`${styles.field} ${ui.field}`}>
        <span>{label} {section !== 'finance' && <small>(optional)</small>}</span>
        <DateInput calendarHint={section === 'finance' ? financeDateHints.agreementEnd : insuranceBoard ? 'Use the renewal date on the current policy schedule.' : licenceDateHints[key]} value={draft[key]} onValueChange={value => update(key, value)} />
      </label>
    );
  }

  let groups: PaperworkGroup[] = [];
  const definitions = [...paperworkFields[section].flat(), ...(section === 'accounting' ? bookFields : [])];
  const statusChoice = partner ? normalizeFinanceStatusChoice(record.answers.financeStatus) : assetFinanceStatus({specsJson:{financeStatus:draft?.financeStatus}});
  const financeStatus = financeLabels[statusChoice];
  const financeStatusRecorded = Boolean(board?.statusRecorded || statusConfirmed || record.saved.financeStatusConfirmed==='Yes');
  const groupFinance = partner ? record.answers.sharedFacility==='Yes' : draft?.financeType === 'bulk_group';
  const granted = partner ? actionFields('finance',partner.action).filter(key=>record.allowedFields?.includes(key)) : [];
  const financeApplies = (key:string) => (!partner || granted.includes(key)) && financeQuestionApplies(key,
    partner && key==='financeStatus' ? record.saved.financeStatus : financeStatus, groupFinance,partner ? record.answers : undefined);
  function questionFields(...keys: string[]) {
    if (!ownerPaperwork) return [];
    return keys.flatMap(key => {
      const field = definitions.find(field => field.key === key);
      if (section === 'finance' && !financeApplies(key)) return [];
      if (accounting && !record.allowedFields?.includes(key)) return [];
      if (!field || !visibleQuestion(field, record.answers, Boolean(insuranceBoard || licenceBoard))) return [];
      if (accountingBoard && key==='depreciates') {
        return <AssetChoiceCards key={key} label="Depreciation status" className={ui.field}
          subtitle="What is this asset’s depreciation status in your books?" singleLine wrapDescriptions confirmLabel="Save choice"
          value={depreciationStatus(record.answers)} options={[...depreciationStatusChoices]} onChange={choice=>{
            const applies = choice==='current' || choice==='finished';
            const updates:Answers={depreciates:applies ? 'Yes' : choice==='none' ? 'No' : choice==='future' ? 'Not started yet' : 'Unknown'};
            if (applies) updates.fullyDepreciated=choice==='finished' ? 'Yes' : 'No';
            for (const [key,value] of Object.entries(updates)) record.change(key,value);
            const setup=accountingTile('Depreciation setup',{...record.answers,...updates},accountingBoard);
            void saveChoice(updates,setup.state!=='partial');
          }}/>;
      }
      return <RegisterPaperworkField finance={section==='finance'} disabled={section==='finance' && Boolean(field.options) && (isSavingAssetStatus || (ownerContext?.assetSavePending && !isSecurityField(key)) || Boolean(partner && key==='pledged' && record.saved.pledged==='Yes'))} insurance={section==='insurance' ? {...record,initialCover,coverTermSave: insuranceBoard && ownerContext ? {
        save:raw=>navigate(returnToOverview,{coverTerms:raw},false,openTopic),error:record.error,
      } : undefined} : undefined} accounting={section==='accounting' ? record : undefined} coverProfile={record.answers.coverProfile} pagedChoices={section !== 'license' || Boolean(licenceBoard)} key={key} field={key === 'securityPurpose' && !['yes','paid'].includes(statusChoice)
        ? {...field, options: field.options?.filter(option => option !== ownFinancePledge)} : field} value={record.answers[key] || (key==='disposition' && (record.answers.disposalDate || record.answers.proceeds || record.answers.disposalReference) ? 'Disposed' : '')}
        onChange={value => {
          record.change(key,value);
          const updates={[key]:value};
          const next={...record.answers,...updates};
          if (accountingBoard && (key==='method' || key==='disposition' || key==='inUse')) {
            const topic=key==='method' ? 'Depreciation setup' : 'Asset status';
            void saveChoice(updates,accountingTile(topic,next,accountingBoard).state!=='partial');
          } else if (licenceBoard && key==='firstApplication') {
            void saveChoice(updates,value!=='Yes');
          } else if (board && key==='pledged') {
            void saveChoice(updates,value!=='Yes' && !hasRelease);
          } else if (insuranceBoard && (key==='listing' || key==='cover')) {
            const schedule=insuranceTile('Policy schedule',next,insuranceRecorded,insuranceBoard);
            const motor=next.cover?.split('\n').includes(agriculturalMotor);
            const needsBasis=motor && insuranceTile('Terms and limits',next,insuranceRecorded,insuranceBoard).state==='partial';
            void saveChoice(updates,schedule.state!=='partial' && !needsBasis);
          }
          if (board || section !== 'finance' || !field.options) return;
          // Security choices save independently of an in-flight asset status edit.
          void navigate(()=>{}, {[key]:value});
        }} />;
    });
  }

  function accountingSectionHelp(topic: AccountingSection) {
    if (topic === 'Value in your accounts' && straightLineBooks) return 'Choose a reporting date to estimate the figures, or enter the amounts from your accountant’s register.';
    if (topic === 'Value in your accounts' && record.answers.treatment === 'Fixed asset' &&
        accounting?.field !== 'carrying' && visibleQuestion(bookFields[2], record.answers) &&
        (!accounting || record.allowedFields?.includes('accumulated'))) {
      return 'Copy the date, net book value and total depreciation from your accountant’s fixed asset register.';
    }
    return accountingHelp[topic];
  }

  function questions(title: string, ...keys: string[]) {
    if (accounting?.field && (!keys.includes(accounting.field) || !record.allowedFields?.includes(accounting.field))) return;
    const fields = questionFields(...keys);
    if (fields.length) groups.push({title,fields});
  }

  const licenceStatus = ownerPaperwork && section === 'license'
    ? parseLicenceStatus(record.answers.licenseStatus) ?? 'unknown' : draft?.licenseStatus ?? 'unknown';
  const licenceRecorded = licenceStatus !== 'unknown' || statusConfirmed || record.hasRevision || Boolean(draft?.licenseStatusConfirmed);
  const licenceAnswers:Answers = ownerContext ? record.saved : {
    licenseRegistrationNumber:draft?.licenseRegistrationNumber || '', licenseRenewalDate:draft?.licenseRenewalDate || '', licenseNote:draft?.licenseNote || '',
  };
  const nextLicenceStatus = licenceBoard && statusSelection ? parseLicenceStatus(statusSelection) : undefined;
  const clearsLicenceDetails = nextLicenceStatus && nextLicenceStatus !== licenceStatus &&
    paperworkFields.license.flat().some(field=>field.licenceStatuses && field.key!=='licenseRegistrationNumber' && field.key!=='licenseNote' &&
      licenceAnswers[field.key] && field.licenceStatuses.includes(licenceStatus) && !field.licenceStatuses.includes(nextLicenceStatus));
  let showNotes = false;
  const insuranceStatus = ownerPaperwork ? record.answers.insuranceStatus :
    QUICK_INSURANCE_STATUS_OPTIONS.find(option=>option.value===draft?.insuranceStatus)?.label;
  const insuranceRecorded = statusConfirmed || Boolean(insuranceBoard?.statusRecorded || insuranceStatus==='Insured');
  const insuranceTopics: InsuranceSection[] = ['Insurance status'];
  function insuranceSection(topic: InsuranceSection, title:string, ...keys:string[]) {
    const start = groups.length;
    questions(title,...keys);
    for (const group of groups.slice(start)) group.insuranceTopic = topic;
  }
  if (section === 'finance') {
    const active = statusChoice === 'yes';
    const paid = statusChoice === 'paid';
    const noAgreement = statusChoice === 'no' || statusChoice === 'outright';
    const securityApplies = active || paid || noAgreement;
    const values = partner ? record.answers : draft;
    const includeTerms = selected('showPaymentTerms',termsChoice ?? [values?.financeOriginalAmountExVat,values?.financeMonthlyPaymentExVat,
      values?.financeInterestRatePercent,values?.financeTermMonths,values?.financeBalloonPaymentExVat,record.answers.agreementEnd,
      record.answers.agreementStart,record.answers.paymentFrequency,record.answers.nextPayment,draft?.financeSettlementDate,
      record.answers.scheduledInstalment,record.answers.paymentFrequencyOther].some(Boolean));
    showNotes = active || paid;

    function control(key:string):ReactNode {
      switch (key) {
        case 'financeStatus': return <AssetChoiceCards singleLine wrapDescriptions subtitle="How is this asset financed today?" confirmLabel="Save status" className={ui.field} label="Finance status"
          value={statusChoice} options={QUICK_FINANCE_STATUS_OPTIONS} onChange={value=>{
            if (partner) record.change('financeStatus',QUICK_FINANCE_STATUS_OPTIONS.find(option=>option.value===value)!.label);
            else if (active && value==='paid') {setSettlementDate('');setSettlementOpen(true);}
            else form?.setAssetFinanceStatus(value);
          }}/>;
        case 'financeType': return form && <AssetChoiceCards singleLine wrapDescriptions subtitle="Check which assets are listed in the agreement." confirmLabel="Save type" className={ui.field} label="What does this agreement cover?"
          value={draft?.financeType ?? ''} options={FINANCE_TYPE_OPTIONS} onChange={form.setAssetFinanceType} placeholder="Choose agreement coverage"/>;
        case 'showPaymentTerms': return <FinanceOption title="Payment terms" caption="Instalments, interest and dates" checked={includeTerms}
          onChange={checked=>ownerPaperwork ? record.change(key,checked?'Yes':'No') : setTermsChoice(checked)}/>;
        case 'showSettlementQuote': return <FinanceOption title="Settlement quote" caption="Lender’s quote and expiry" checked={showQuote}
          onChange={checked=>record.change(key,checked?'Yes':'No')}/>;
        case 'recordRelease': return <button type="button" className={ui.textAction} onClick={()=>setReleaseDate('')}>Record security release</button>;
        case 'groupAssets': return bulkFinanceControl;
        case 'facilityBalance': return facilityBalanceControl;
        case 'facilityDate': return facilityDateControl;
        case 'financierName': return field(key,'Financier',{placeholder:'Bank or finance house'});
        case 'financeReferenceNumber': return field(key,'Agreement reference');
        case 'financeCurrentOutstandingExVat': return field(key,'Outstanding balance',{kind:'amount'});
        case 'financeOriginalAmountExVat': return field(key,'Loan amount excl. VAT',{kind:'amount'});
        case 'financeMonthlyPaymentExVat': return field(key,record.answers.paymentFrequency==='Monthly' ? 'Monthly instalment excl. VAT' : 'Instalment excl. VAT',{kind:'amount'});
        case 'financeInterestRatePercent': return field(key,'Interest rate %',{kind:'percent'});
        case 'financeTermMonths': return field(key,'Finance term (months)',{kind:'months'});
        case 'financeBalloonPaymentExVat': return field(key,'Balloon excl. VAT',{kind:'amount'});
        case 'agreementEnd': if (!ownerPaperwork) return date('financeSettlementDate','Agreement end'); break;
      }
      const [question] = questionFields(key);
      return question;
    }
    function financeGroup(title: string, ...keys: string[]) {
      const allowed = keys.filter(key => !partner || financeApplies(key));
      if (partner?.field && !allowed.includes(partner.field)) return;
      const fields = allowed.flatMap(key => {
        const node = control(key);
        return node ? [{key, node}] : [];
      });
      if (fields.length) groups.push({
        topic: board ? (title === 'Agreement terms' || title === 'Repayments' ? 'Payment terms' : title as FinanceSection) : undefined,
        title, fields: fields.map(({key,node}) => <Fragment key={key}>{node}</Fragment>),
        requiresFacility: fields.some(({key}) => key === 'groupAssets'),
      });
    }

    if (!board) financeGroup('Finance status','financeStatus',...(active ? ['financeType'] : []),
      ...(paid && !partner ? ['settled'] : []),...(securityApplies && !partner ? ['pledged'] : []));

    const individual = draft?.financeType==='asset_specific';
    const balanceKeys = active && (board ? individual : !groupFinance) ? ['financeCurrentOutstandingExVat','balanceDate'] : [];
    const optionalKeys = !board && active && !groupFinance && !partner
      ? ['showPaymentTerms', ...(ownerPaperwork ? ['showSettlementQuote'] : [])] : [];
    if (active || paid) financeGroup(board ? 'Agreement details' : 'Agreement',
      ...(board && active ? ['financeType'] : []), ...(board && paid ? ['settled'] : []), 'financierName','financeReferenceNumber',
      ...(!partner ? balanceKeys : []), ...optionalKeys);
    if (partner) {
      financeGroup('Acquisition','acquired');
      financeGroup('Balance',...balanceKeys);
    }
    if (active && groupFinance && bulkFinanceControl) {
      financeGroup('Shared facility','groupAssets','facilityBalance','facilityDate');
    }

    const securityKeys = partner || (board && securityApplies) ? ['pledged'] : [];
    if (securityApplies && pledged) {
      securityKeys.push('securityPurpose','securityPurposeOther','securityHolder','facility','securityAmountBasis','securityAmount');
      if (!partner) securityKeys.push('recordRelease');
    } else if (partner && groupFinance) securityKeys.push('facility');
    else if (!partner && securityApplies && hasRelease) securityKeys.push('released');
    financeGroup('Security',...securityKeys);

    if (partner?.action==='settle') {
      const both = financeApplies('settled') && financeApplies('released') && !partner.field;
      if (both && !eventChoice) groups.push({title:'Settlement or release',fields:<>
        <button type="button" className={styles.secondaryButton} onClick={()=>setEventChoice('settled')}>Record settlement</button>
        <button type="button" className={styles.secondaryButton} onClick={()=>setEventChoice('released')}>Record security release</button></>});
      if (!both || eventChoice==='settled') financeGroup('Settlement','settled');
      if (!both || eventChoice==='released') financeGroup('Security release','released');
    }

    if (partner || (active && (board ? individual : !groupFinance && includeTerms))) {
      financeGroup('Agreement terms','financeOriginalAmountExVat','financeInterestRatePercent','agreementStart','financeTermMonths','agreementEnd');
      const instalment = ownerPaperwork && record.answers.paymentFrequency!=='Monthly' && (record.answers.paymentFrequency || !values?.financeMonthlyPaymentExVat)
        ? 'scheduledInstalment' : 'financeMonthlyPaymentExVat';
      financeGroup('Repayments','paymentFrequency','paymentFrequencyOther',instalment,'nextPayment','financeBalloonPaymentExVat');
    }
    if (partner || (active && (board ? individual && ownerPaperwork : !groupFinance && showQuote))) financeGroup('Settlement quote','quote','quoteExpiry');
    if (partner) financeGroup('Finance notes','financeNote');
  } else if (section === 'insurance' && form && draft) {
    const {setAssetInsuranceStatus} = form;
    const insured = insuranceStatus === 'Insured';
    const value = QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===insuranceStatus)?.value ?? 'unknown';
    showNotes = insured;
    if (insuranceBoard) {
      if (ownerContext) {
        insuranceSection('Policy schedule','Policy schedule','listing','section','cover');
        insuranceSection('Policy schedule','Agricultural motor','agriculturalMotorLevel');
        insuranceSection('Policy details','Policy details','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate');
        insuranceSection('Sum insured','Sum insured','scheduledAmount');
        insuranceSection('Group cover','Group cover','group','assetGroupAmount');
        insuranceSection('Group cover','Group limit','groupLimit');
        insuranceSection('Terms and limits','Policy terms','basis','excess','liabilityLimit');
        insuranceSection('Terms and limits','Cover terms','coverTerms');
        insuranceSection('Usual location','Usual location','usualLocation');
        if (insuranceRecorded || record.answers.insuranceNote) insuranceSection('Notes','Notes','insuranceNote');
      } else {
        // Before the asset exists, use the same draft fields that the add-asset form can persist.
        if (insured) groups.push(
          {insuranceTopic:'Policy details',title:'Policy details',fields:<>{field('insuranceInsurerName','Insurer name')}{field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal date')}</>},
          {insuranceTopic:'Sum insured',title:'Sum insured',fields:field('insuredValueExVat','Sum insured',{kind:'amount'})},
        );
        if (insuranceRecorded || draft.insuranceNote) groups.push({insuranceTopic:'Notes',title:'Notes',fields:
          <label className={ui.field}><span>Insurance note</span><textarea rows={3} maxLength={2000} value={draft.insuranceNote}
            placeholder="Optional" onChange={e=>form.updateAssetStatusDraftField('insuranceNote',e.target.value)}/></label>});
      }
    } else {
      groups.push({title:'Insurance', fields:<>
        <AssetChoiceCards singleLine confirmLabel="Save status" className={ui.field} label="Insurance status" value={value}
          options={QUICK_INSURANCE_STATUS_OPTIONS} onChange={next=>{
            if (!ownerPaperwork) {setAssetInsuranceStatus(next);return;}
            const label = QUICK_INSURANCE_STATUS_OPTIONS.find(option=>option.value===next)!.label;
            record.change('insuranceStatus',label);
          }} />
        {ownerPaperwork ? questionFields('listing') : insured && <>
          {field('insuredValueExVat','Insured amount excluding VAT',{kind:'amount'})}
          {field('insuranceInsurerName','Insurer name')}
        </>}
      </>});
      if (ownerPaperwork) {
        questions('Usual location','usualLocation');
        questions('Policy details','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate');
        questions('Schedule','section','cover');
        questions('Agricultural motor','agriculturalMotorLevel');
        questions('Cover terms','coverTerms');
        questions('Group cover','group','assetGroupAmount');
        questions('Group limit','groupLimit');
        questions('Scheduled value','scheduledAmount');
        questions('Policy terms','basis','excess','liabilityLimit');
        if (insured) questions('Insurance notes','insuranceNote');
      } else if (insured) groups.push({title:'Policy details',fields:<>
        {field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal / expiry date')}
      </>});
    }
  } else if (licenceBoard && form && draft) {
    function licenceQuestions(topic:LicenceSection, ...keys:string[]) {
      const start = groups.length;
      questions(topic,...keys);
      for (const group of groups.slice(start)) group.licenceTopic = topic;
    }
    if (ownerContext) {
      licenceQuestions('Licence details','licenseRegistrationNumber','type','licenseRenewalDate');
      licenceQuestions('First application','firstApplication','applicationDate','applicationReference');
      licenceQuestions('Deregistration','deregistrationSubmitted','deregistrationDate','deregistrationReference','deregistrationReason');
      if (licenceRecorded || licenceAnswers.licenseNote) licenceQuestions('Notes','licenseNote');
    } else {
      if (licenceShowsRegistration(licenceStatus)) groups.push({licenceTopic:'Licence details',title:'Licence details',fields:<>
        {field('licenseRegistrationNumber','Registration number',{kind:'registration'})}
        {licenceCanRenew(licenceStatus) && date('licenseRenewalDate','Licence disc expiry date')}
      </>});
      if (licenceRecorded || draft.licenseNote) groups.push({licenceTopic:'Notes',title:'Notes',fields:
        <label className={ui.field+' '+ui.wide}><span>Licence note</span><textarea rows={3} maxLength={2000} value={draft.licenseNote} placeholder="Optional"
          onChange={event=>form.updateAssetStatusDraftField('licenseNote',event.target.value)}/></label>});
    }
  } else if (section === 'license') {
    showNotes = licenceShowsRegistration(licenceStatus);
    groups.push({
      title: 'Licence',
      fields: <>
        <AssetChoiceCards confirmLabel="Save status" className={ui.field} label="Licence status" value={licenceStatus}
          labelNote={licenceExpiryNotice(licenceStatus, (ownerPaperwork ? record.answers.licenseRenewalDate : draft?.licenseRenewalDate) || '')}
          options={QUICK_LICENSE_STATUS_OPTIONS} onChange={value => {
            if (!ownerPaperwork) { form?.setAssetLicenseStatus(value); return; }
            const label = licenceLabels[value];
            record.change('licenseStatus', label);
          }} />
        {ownerPaperwork ? questionFields('licenseRegistrationNumber','type','licenseRenewalDate') : <>
          {showNotes && field('licenseRegistrationNumber','Registration number',{kind:'registration'})}
          {licenceCanRenew(licenceStatus) && date('licenseRenewalDate','Licence disc expiry date')}
        </>}
      </>,
    });
    questions('First licence application', 'firstApplication','applicationDate','applicationReference');
    questions('Deregistration dates','deregistrationSubmitted','deregistrationDate');
    questions('Deregistration details','deregistrationReference','deregistrationReason');
  } else {
    function accountingQuestions(topic:AccountingSection, title:string, ...keys:string[]) {
      const start = groups.length;
      questions(title,...keys);
      for (const group of groups.slice(start)) group.accountingTopic = topic;
    }
    if (!accountingBoard) accountingQuestions('Accounting treatment','Classification','treatment','assetClass');
    if (straightLineBooks && endpoint && (!accounting?.field || bookFields.some(f=>f.key===accounting.field))) {
      groups.push({accountingTopic:'Value in your accounts',title:'Value in your accounts',fields:
        <StraightLineBookValues key={endpoint+record.conflicts.join('|')} ref={bookEditor} endpoint={endpoint} answers={record.answers} onBlocked={setBookLookupBlocked}/>});
    } else if (visibleQuestion(bookFields[0],record.answers)) {
      const keys = accounting?.field === 'carrying' ? ['bookDate','carrying'] : ['bookDate','carrying','accumulated'];
      accountingQuestions('Value in your accounts','Value in your accounts',...keys);
    }
    if (accounting?.field === 'reference' || accounting?.field === 'supplier') {
      accountingQuestions('Acquisition details','Purchase details','supplier','reference');
    } else {
      accountingQuestions('Acquisition details','Acquisition details','acquisitionDate','acquisitionCost','supplier','reference');
    }
    accountingQuestions('Asset status','Asset status',...(accountingBoard ? ['assetClass'] : []),'disposition','inUse',...(!accountingBoard ? ['depreciates','fullyDepreciated'] : []));
    accountingQuestions('Disposal details','Disposal details','disposalDate','proceeds','disposalReference');
    accountingQuestions('Depreciation setup','Depreciation setup',...(accountingBoard ? ['depreciates'] : []),'available','start','method','methodOther');
    const method=record.answers.method;
    const termsRecorded=hasDepreciationTerms(record.answers);
    const methodChosen=Boolean(method && method!=='To confirm');
    if (!accountingBoard || termsRecorded || methodChosen) {
      const keys=['life','depreciationRate','estimatedUnits','unitName','residual'].filter(key=>{
        if (!accountingBoard || record.answers[key]) return true;
        if (key==='residual' && record.answers.residualVat) return true;
        return methodChosen && (key!=='life' || method==='Straight-line');
      });
      const title=accountingBoard && method && method!=='To confirm' ? (method==='Other' ? record.answers.methodOther || 'Depreciation' : method)+' details' : 'Depreciation terms';
      accountingQuestions('Depreciation terms',title,...keys);
    }
    accountingQuestions('Notes',accountingBoard ? 'Notes' : 'Accounting notes','note');
  }

  if (section === 'finance' && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const note = showNotes && <label className={`${styles.field} ${ui.field}`}>
      <span>Finance note</span><textarea rows={2} value={draft.financeNote} onChange={e=>update('financeNote',e.target.value)} placeholder="Optional" />
    </label>;
    if (note) groups.push({topic:'Notes',title:board ? 'Notes' : 'Finance notes',fields:note});
  } else if (section === 'license' && ownerPaperwork && !licenceBoard) {
    questions('Licence notes','licenseNote');
  } else if (((section === 'license' && !licenceBoard) || (section === 'insurance' && !ownerPaperwork && !insuranceBoard)) && showNotes && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const label = PAPERWORK_LABELS[section];
    const key = `${section}Note` as const;
    groups.push({title:`${label} notes`,fields:<label className={`${styles.field} ${ui.field} ${ui.wide}`}>
      <span>{label} note <small>(optional)</small></span>
      <textarea rows={3} value={draft[key]} onChange={event => update(key, event.target.value)} placeholder="Optional" />
    </label>});
  }

  if (documentControls?.[section] && (!accounting || (!accounting.field && groups.length>0)) && (!partner || (groups.length>0 && !partner.field && partner.action!=='settle'))) {
    groups.push({topic:'Documents',licenceTopic:'Documents',insuranceTopic:'Documents',accountingTopic:'Documents',title:section === 'accounting' || section === 'finance' || insuranceBoard || licenceBoard ? 'Documents' : 'Choose files', fields:<div className={ui.wide}>{documentControls[section]}</div>});
  }

  if (accounting && !groups.length) groups.push({title:'Accounting',fields:<p>This question does not apply to this asset.</p>});
  if (partner && !groups.length) groups.push({title:'Finance',fields:<p>{
    partner.field ? 'This detail is no longer available to edit.' :
    partner.action==='confirmStatus' ? 'Finance status is already recorded. The owner can change it in Paperwork.' :
    groupFinance && partner.action==='balance' ? 'The owner records the balance on the shared finance agreement.' :
    financeStatus==='Unknown' ? 'The owner or an authorised financier can confirm the finance status in Paperwork.' :
    'This action does not apply to the current finance status.'
  }</p>});

  const topics: FinanceSection[] = ['Finance status'];
  if (board) {
    for (const {topic} of groups) {
      if (topic === 'Documents' && statusChoice === 'unknown' && !financeStatusRecorded && !board.documents && !board.queuedDocuments) continue;
      if (topic && !topics.includes(topic)) topics.push(topic);
    }
    groups = groups.filter(item => item.topic === openTopic);
  }
  if (insuranceBoard) {
    for (const {insuranceTopic} of groups) {
      if (insuranceTopic === 'Documents' && !insuranceRecorded && !insuranceBoard.documents && !insuranceBoard.queuedDocuments) continue;
      if (insuranceTopic && !insuranceTopics.includes(insuranceTopic)) insuranceTopics.push(insuranceTopic);
    }
    groups = groups.filter(group=>group.insuranceTopic === openTopic);
  }
  const licenceTopics:LicenceSection[] = ['Licence status'];
  if (licenceBoard) {
    for (const {licenceTopic} of groups) {
      if (licenceTopic==='Documents' && !licenceRecorded && !licenceBoard.documents && !licenceBoard.queuedDocuments) continue;
      if (licenceTopic && !licenceTopics.includes(licenceTopic)) licenceTopics.push(licenceTopic);
    }
    groups = groups.filter(group=>group.licenceTopic===openTopic);
  }
  const accountingTopics = accountingBoard ? accountingSections.filter(topic=>
    topic==='Accounting treatment' || groups.some(group=>group.accountingTopic===topic) &&
      (record.saved.treatment || hasAccountingDetails(topic,record.saved,accountingBoard))) : [];
  const documentsGroupData = groups.find(item=>item.title==='Documents');
  if (accountingBoard) groups = groups.filter(group=>group.accountingTopic===openTopic);
  const atOverview = hasBoard && !openTopic;
  function returnToOverview() {
    setChooseTreatment(false);
    setStatusSelection(undefined);
    setOpenTopic(undefined);
  }
  function openBoardTopic(topic: BoardTopic) {
    lastTopic.current = topic;
    if (topic==='Terms and limits') {
      const managed:string[]=JSON.parse(record.saved.ownerManagedCovers || '[]');
      setInitialCover(coverTerms(record.saved.coverTerms).find(t=>!managed.includes(t.cover) &&
        !liabilityOnly({...record.saved,cover:t.cover}) && t.basis==='First loss' && !t.limit && !t.percent)?.cover);
    }
    if (topic === 'Accounting treatment') setChooseTreatment(true);
    else if (topic === 'Finance status') {
      setChoosingHistory(false);
      setStatusSelection(statusChoice==='unknown' && !financeStatusRecorded ? '' : statusChoice);
    }
    else if (topic === 'Licence status') setStatusSelection(licenceRecorded ? licenceStatus : '');
    else if (topic === 'Insurance status') setStatusSelection(insuranceRecorded ?
      QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===insuranceStatus)?.value ?? 'unknown' : '');
    else setOpenTopic(topic);
  }

  function cancelStatusChoice() {
    record.discardChange(licenceBoard ? 'licenseStatus' : 'insuranceStatus');
    setStatusSelection(undefined);
  }

  const showPurchaseUpload = section === 'accounting' && documentsGroupData && groups.some(group=>group.title==='Acquisition details');
  const editorTitle = atOverview || !hasBoard ? PAPERWORK_LABELS[section]+' paperwork' : openTopic==='Depreciation terms' ? groups[0]?.title || openTopic : openTopic;
  const loading = Boolean(ownerPaperwork && !record.loaded);
  const onlySecurityEdits = section === 'finance' && record.dirty && record.dirtyKeys.every(isSecurityField);
  const waitingForAsset = Boolean(ownerContext?.assetSavePending && record.dirty && !onlySecurityEdits);
  const busy = savingSection || isSavingAssetStatus || waitingForAsset;
  const hasPendingEdits = record.dirty || form?.sharedDraftDirty || Boolean(ownerContext?.assetSavePending || ownerContext?.financeDirty);
  function finish() {
    if (sharedRecord) return sharedRecord.returnToPaperwork();
    if (section==='accounting' || (ownerContext && section!=='finance')) return ownerContext?.returnToPaperwork();
    return form?.finishAssetStatusSection(section);
  }

  async function navigate(destination: () => void | Promise<void>, overrides?: Record<string,string>, confirmed = false, saveTopic?:BoardTopic):Promise<boolean> {
    const securityChoice = section === 'finance' && Boolean(overrides && Object.keys(overrides).every(isSecurityField));
    const securityOnly = overrides ? securityChoice : onlySecurityEdits;
    if (navigating.current || isSavingAssetStatus) return false;
    if (!securityOnly && ownerContext?.assetSavePending && (record.dirty || overrides)) return false;
    if (!securityChoice && heading.current?.parentElement?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity() === false) return false;
    if (partner && !confirmed) {
      const changedEvent = (['released','settled'] as const).find(key=>record.dirtyKeys.includes(key) && record.answers[key] &&
        (key==='released' || record.saved.financeStatus==='Financed'));
      if (changedEvent) {
        setConfirmEvent({key:changedEvent,proceed:async()=>{setConfirmEvent(undefined);await navigate(destination,overrides,true,saveTopic);}});
        return false;
      }
    }
    navigating.current = true;
    if (saveTopic) setSavingSection(true);
    try {
      if (saveTopic && section==='finance' && ownerContext && !await ownerContext.saveFinanceSection(saveTopic)) return false;
      if ((record.dirty || overrides) && ownerPaperwork) {
        ownerPaperwork.setSaving(true);
        try {
          const item = await record.save(overrides, securityOnly ? isSecurityField : undefined);
          if (item) ownerContext?.onSaved(item, securityOnly);
          sharedRecord?.onPersisted();
        } catch (error) {
          record.setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.');
          return false;
        } finally {
          ownerPaperwork.setSaving(false);
        }
      }
      await destination();
      return true;
    } finally {
      navigating.current = false;
      if (saveTopic) setSavingSection(false);
    }
  }

  function saveChoice(updates:Answers,sectionFinished:boolean) {
    return navigate(()=>{if (sectionFinished) returnToOverview();},updates,false,openTopic);
  }

  async function saveFinanceChoice(status:FinanceStatusChoice) {
    if (navigating.current) return;
    navigating.current=true;
    try {
      if (ownerContext) {
        if (status!==statusChoice || !financeStatusRecorded) {
          if (!await ownerContext.saveFinanceStatus(status)) return;
        }
      } else form?.setAssetFinanceStatus(status);
      setStatusConfirmed(true);
      setSettlementOpen(false);
      returnToOverview();
    } finally { navigating.current=false; }
  }

  function exitSection() {
    if (busy || ownerContext?.assetSavePending) return;
    if (loading) ownerPaperwork?.returnToPaperwork();
    else if (hasBoard && openTopic) {
      if (hasPendingEdits) void navigate(returnToOverview,undefined,false,openTopic);
      else returnToOverview();
    } else void navigate(finish);
  }

  useLayoutEffect(() => {
    if (!exitRef) return;
    exitRef.current = exitSection;
    return () => { exitRef.current = null; };
  });

  const sectionBlocked = busy || loading || Boolean(ownerContext?.assetSavePending);
  const incompleteFacility = facilityReady === false && (atOverview ? topics.includes('Shared facility') : groups.some(group=>group.requiresFacility));
  const sharedEditor = Boolean(sharedRecord || form?.saveSharedDraft);
  const sectionEditor = sharedEditor || (hasBoard ? Boolean(openTopic) : Boolean(ownerContext));
  const securitySaveAvailable = !hasBoard && onlySecurityEdits && !busy && !loading;
  const confirmingBooks = straightLineBooks && groups.some(g=>g.accountingTopic==='Value in your accounts') &&
    (Boolean(accountingBoard) || groups.length===1);
  function saveSection() {
    const books = bookEditor.current?.confirmedChanges();
    if (books===null) return;
    void navigate(()=>{
      if (form?.saveSharedDraft) return form.saveSharedDraft();
      if (hasBoard) returnToOverview();
      else if (!ownerContext?.assetSavePending) finish();
    },books,false,openTopic);
  }
  const navigation = (
    <div className={styles.assetUpdateFooterActions}>
      {ownerContext?.retryAssetSave && <button type="button" className={styles.secondaryButton} onClick={ownerContext.retryAssetSave}>Retry save</button>}
      {((!hasBoard && exitRef) || (hasBoard && loading)) && <button type="button" className={styles.secondaryButton} disabled={busy || ownerContext?.assetSavePending} onClick={exitSection}>Exit</button>}
      {!hasBoard && !sharedEditor && onReturn && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>void navigate(onReturn)}>Back to paperwork</button>}
      {!hasBoard && eventChoice && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{
        record.discardChange(eventChoice);
        setEventChoice('');
      }}>Back</button>}
      {sectionEditor ? <button type="button" data-paperwork-save className={styles.primaryButton}
        disabled={(sectionBlocked && !securitySaveAvailable) || incompleteFacility || bookLookupBlocked} onClick={saveSection}>
        {savingSection || isSavingAssetStatus ? 'Saving…' : confirmingBooks ? 'Confirm and save' : 'Save'}
      </button> : <button type="button" className={styles.primaryButton} disabled={sectionBlocked || incompleteFacility}
        onClick={()=>void navigate(finish)}>
        {loading ? 'Loading…' : ownerContext?.assetAutosaving || isSavingAssetStatus ? 'Saving…' : 'Done'}
      </button>}
    </div>
  );
  return (
    <>
      {accountingBoard && chooseTreatment && <AccountingTreatmentDialog answers={record.saved} busy={sectionBlocked} error={record.error}
        onClose={()=>{record.discardChange('treatment');record.discardChange('customTreatment');setChooseTreatment(false);}}
        onSave={(value,custom)=>{
          if (record.saved.treatment===value && (record.saved.customTreatment || '')===custom && !record.dirty) {
            returnToOverview();
            return;
          }
          void navigate(returnToOverview,{treatment:value,customTreatment:custom});
        }}/>}
      {(insuranceBoard || licenceBoard) && statusSelection !== undefined && <AssetChoiceDialog title={licenceBoard ? 'Licence status' : 'Insurance status'}
        subtitle={licenceBoard ? (clearsLicenceDetails ? 'Saving this status clears details specific to the previous status. Your registration number, notes and documents stay with the asset.' : 'Choose the current status from the asset’s licensing records.') : insuranceStatus === 'Insured' && statusSelection !== 'yes' ?
          'Saving this status clears the current policy and cover details. Your notes and documents stay with the asset.' : 'What is the current cover status of this asset?'}
        singleLine wrapDescriptions options={licenceBoard ? QUICK_LICENSE_STATUS_OPTIONS : QUICK_INSURANCE_STATUS_OPTIONS} value={statusSelection} busy={sectionBlocked}
        onSelect={setStatusSelection} onBack={cancelStatusChoice} onClose={cancelStatusChoice}
        error={record.error} confirmAction={<button type="button" className={styles.primaryButton} disabled={sectionBlocked || !statusSelection} onClick={()=>{
          const choices=licenceBoard ? QUICK_LICENSE_STATUS_OPTIONS : QUICK_INSURANCE_STATUS_OPTIONS;
          const selected=choices.find(option=>option.value===statusSelection);
          if (!selected) return;
          const key=licenceBoard ? 'licenseStatus' : 'insuranceStatus';
          if (ownerContext && (licenceBoard ? licenceRecorded : insuranceRecorded) && record.saved[key] === selected.label) {
            returnToOverview();
            return;
          }
          void navigate(()=>{
            if (!ownerContext && licenceBoard) form?.setAssetLicenseStatus(selected.value);
            else if (!ownerContext) form?.setAssetInsuranceStatus(selected.value);
            setStatusConfirmed(true);
            returnToOverview();
          }, ownerContext ? {[key]:selected.label} : undefined);
        }}>Save status</button>} />}
      {board && statusSelection !== undefined && <AssetChoiceDialog key={choosingHistory ? 'history':'status'}
        title={choosingHistory ? 'Finance history' : 'Finance status'}
        subtitle={choosingHistory ? 'How was the asset paid for? Choose History unknown if you only know its current status.' : 'Is there an active finance agreement on this asset?'}
        singleLine wrapDescriptions options={choosingHistory ? [...financeHistoryOptions] : [...currentFinanceOptions]}
        error={record.error || form?.assetStatusError} value={!choosingHistory && ['paid','outright'].includes(statusSelection) ? 'no' : statusSelection} busy={sectionBlocked}
        onSelect={value=>setStatusSelection(value==='no' && !choosingHistory && ['paid','outright'].includes(statusChoice) ? statusChoice : value)}
        onBack={()=>choosingHistory ? setChoosingHistory(false) : setStatusSelection(undefined)} onClose={()=>setStatusSelection(undefined)}
        confirmAction={<button type="button" className={styles.primaryButton} disabled={sectionBlocked || !statusSelection} onClick={()=>{
          if (!choosingHistory && ['paid','outright','no'].includes(statusSelection)) { setChoosingHistory(true); return; }
          if (statusSelection==='unknown' && statusChoice==='unknown' && ownerContext && !financeStatusRecorded) {
            void navigate(()=>{setStatusConfirmed(true);returnToOverview();},{financeStatusConfirmed:'Yes'});
            return;
          }
          if (statusChoice === 'yes' && statusSelection === 'paid') {
            setStatusSelection(undefined); setSettlementDate(''); setSettlementOpen(true);
          } else if (statusSelection) void saveFinanceChoice(statusSelection);
        }}>{!choosingHistory && ['paid','outright','no'].includes(statusSelection) ? 'Continue' : 'Save status'}</button>} />}
      {confirmEvent?.key==='settled' && <SettlementConfirmation busy={busy} error={record.error}
        onClose={()=>setConfirmEvent(undefined)} onConfirm={()=>void confirmEvent.proceed()}/>}
      {confirmEvent?.key==='released' && createPortal(<LeadActionDialog title="Confirm security release?" assetTitle="This records the release date and clears the current pledge."
        busy={busy} onClose={()=>setConfirmEvent(undefined)} footer={<>
          <button type="button" className={styles.secondaryButton} onClick={()=>setConfirmEvent(undefined)}>Back</button>
          <button type="button" className={styles.primaryButton} onClick={()=>void confirmEvent.proceed()}>Confirm release</button></>}>
        <p>Release date · {record.answers.released}</p></LeadActionDialog>,document.body)}
      {releaseDate !== undefined && createPortal(<LeadActionDialog title="Record security release" assetTitle="Use the date the lender confirmed release of this asset."
        busy={busy} onClose={()=>setReleaseDate(undefined)} footer={<>
          <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>setReleaseDate(undefined)}>Cancel</button>
          <button type="button" className={styles.primaryButton} disabled={busy || !releaseDate}
            onClick={()=>void navigate(()=>{setReleaseDate(undefined);if (board) returnToOverview();},{released:releaseDate})}>Confirm release</button></>}>
        <label className={ui.field}><span>Security release date</span><DateInput calendarHint={financeDateHints.released} value={releaseDate} onValueChange={setReleaseDate}/></label>
        {record.error && <p role="alert">{record.error}</p>}
      </LeadActionDialog>,document.body)}
      {settlementOpen && <SettlementConfirmation
        date={ownerPaperwork && !groupFinance ? settlementDate : undefined} onDate={setSettlementDate}
        group={groupFinance} busy={busy || Boolean(ownerContext?.assetSavePending)}
        error={record.error} onClose={()=>setSettlementOpen(false)}
        onConfirm={()=>{
          if (ownerPaperwork && !groupFinance) {
            void navigate(()=>{
              setSettlementOpen(false);
              if (board) returnToOverview();
            },{settled:settlementDate});
          } else if (board) void saveFinanceChoice('paid');
          else {
            setSettlementOpen(false);
            form?.setAssetFinanceStatus('paid');
          }
        }} />}
      <div className={ui.editor}>
        <h4 ref={heading} tabIndex={-1} className={ui.heading}>{editorTitle}</h4>
        {accountingBoard && openTopic && <p className={ui.sectionHelp}>{accountingSectionHelp(openTopic as AccountingSection)}</p>}
        {showPurchaseUpload && !loading && <button type="button" className={ui.textAction} disabled={busy}
          onClick={()=>{
            if (accountingBoard) void navigate(()=>{
              openBoardTopic('Documents');
            },undefined,false,openTopic);
            else documentsGroup.current?.focus();
          }}>Attach a purchase document</button>}
        {ownerPaperwork && record.error && <p role="alert" className={styles.assetStatusError}>{record.error}</p>}
        {partner && record.error && record.loaded && <button type="button" className={styles.secondaryButton} onClick={sharedRecord?.returnToPaperwork}>Leave without saving these edits</button>}
        {record.conflicts.length>0 && <div role="group">{record.conflicts.map(key=><p key={key}>{definitions.find(f=>f.key===key)?.label || key} · Saved: {record.saved[key] || 'Empty'} · Yours: {record.answers[key] || 'Empty'}</p>)}
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(false)}>Keep my edits</button>
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(true)}>Use saved values</button></div>}
        {loading ? record.error
          ? <button type="button" className={styles.secondaryButton} onClick={record.retry}>Retry</button>
          : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p>
          : licenceBoard && atOverview ? <PaperworkSectionOverview kind="Licence" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={licenceTopics.map(topic=>licenceTile(topic,licenceStatus,licenceRecorded,licenceAnswers,licenceBoard))}/>
          : accountingBoard && atOverview ? <PaperworkSectionOverview kind="Accounting" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={accountingTopics.map(topic=>accountingTile(topic,record.saved,accountingBoard))}/>
          : board && draft && atOverview ? <FinancePaperworkOverview topics={topics} draft={draft} status={statusChoice}
            answers={record.answers} context={{...board,statusRecorded:financeStatusRecorded}} busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}/>
          : insuranceBoard && draft && atOverview ? <PaperworkSectionOverview kind="Insurance" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={insuranceTopics.map(topic=>insuranceTile(topic, ownerContext ? record.saved : {
              insuranceInsurerName:draft.insuranceInsurerName, insurancePolicyNumber:draft.insurancePolicyNumber, insuranceRenewalDate:draft.insuranceRenewalDate,
              insuranceNote:draft.insuranceNote, scheduledAmount:draft.insuredValueExVat, vatBasis:'Excluding VAT', insuranceStatus:insuranceStatus || '',
            }, insuranceRecorded, insuranceBoard))}/>
          : groups.map(group=><fieldset key={group.title} className={section === 'finance' ? `${ui.fields} ${ui.financeFields}` : ui.fields}
              ref={group===documentsGroupData ? documentsGroup : undefined} tabIndex={group===documentsGroupData ? -1 : undefined}
              disabled={isSavingAssetStatus || savingSection} aria-label={group.title}>
              {group.title!==editorTitle && <legend className={ui.groupHeading}>{group.title}</legend>}
              {accounting && group.accountingTopic && <p className={ui.sectionHelp+' '+ui.wide}>{accountingSectionHelp(group.accountingTopic)}</p>}
              {group.fields}
            </fieldset>)}
      </div>
      {footerHost ? createPortal(navigation, footerHost) : navigation}
    </>
  );
}
