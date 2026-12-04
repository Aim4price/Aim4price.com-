'use client';
import { assetFinanceStatus, normalizeFinanceStatusChoice, ownFinancePledge, financeLabels, financeQuestionApplies } from '../lib/asset-finance-status';
import { licenceExpiryNotice } from '../lib/licence-summary';
import { licenceLabels, licenceCanRenew, licenceShowsRegistration, parseLicenceStatus } from '../lib/licence-share-readiness';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {treatmentLabel} from '../lib/accounting-paperwork';
import LeadActionDialog from './leads/LeadActionDialog';
import SettlementConfirmation from './SettlementConfirmation';
import AssetFlowProgress from './asset-register/AssetFlowProgress';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import RegisterActionButton from './asset-register/RegisterActionButton';
import actionStyles from './leads/ManageActionGrid.module.css';
import { createPortal } from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import DateInput from './DateInput';
import { RegisterPaperworkField, usePaperworkRecord } from './RegisterPaperworkRecord';
import { actionFields, bookFields, paperworkFields, visibleQuestion, type PaperworkSection } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import AssetNetAmountField from './asset-register/AssetNetAmountField';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import { useDialogPageSize } from './asset-register/useDialogPageSize';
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
  licenseRegistrationNumber: string;
  licenseRenewalDate: string;
  licenseNote: string;
};
const QUICK_FINANCE_STATUS_OPTIONS: Array<{ value: FinanceStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Financed', description: 'Active agreement' },
  { value: 'paid', label: 'Paid off', description: 'Agreement settled' },
  { value: 'outright', label: financeLabels.outright, description: 'Paid in full at purchase' },
  { value: 'no', label: 'Not financed', description: 'No active loan' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'Outside finance' },
];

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
  { value: '', label: 'Select finance type', description: 'Optional.' },
  { value: 'asset_specific', label: 'Asset-specific finance', description: 'One asset' },
  { value: 'bulk_group', label: 'Bulk / group finance', description: 'Several assets' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
];

type Section = Exclude<PaperworkSection, 'accounting'>;
const PAPERWORK_LABELS: Record<Section, string> = { finance: 'Finance', insurance: 'Insurance', license: 'Licence' };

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
  bulkFinanceControl?: ReactNode;
  facilityBalanceControl?: ReactNode;
  facilityDateControl?: ReactNode;
  facilityReady?: boolean;
  ownerPaperwork?: {
    assetId: string;
    openAccounting: () => void;
    returnToPaperwork: () => void;
    assetAutosaving?: boolean;
    onSaved: (item: RegisterAsset, securityOnly?: boolean) => void;
    setSaving: (busy: boolean) => void;
    retryAssetSave?: () => void;
    assetSavePending: boolean;
  };
  exitRef?: {current: (() => void) | null};
  onReturn?: () => void;
  footerHost?: HTMLElement | null;
  progressHost?: HTMLElement | null;
};

function AccountingSummary({assetId}: {assetId:string}) {
  const record = usePaperworkRecord('/api/asset-register/'+encodeURIComponent(assetId)+'/paperwork?section=accounting','accounting');
  if (!record.loaded) return <small>{record.error ? 'Open to review' : 'Loading…'}</small>;
  const {treatment,customTreatment} = record.answers;
  return <small>{treatment === 'Needs review' ? 'Ask my accountant' : treatmentLabel(treatment,customTreatment) || 'Choose treatment'}</small>;
}

function PaperworkPanel({section,children}: {section:Props['assetStatusEditView']; children:ReactNode}) {
  return <section data-asset-paperwork data-finance-slide={['finance','insurance','accounting'].includes(section) || undefined}
    className={`${styles.manualStageCard} ${styles.manualSingleStageCard} ${styles.manualCompactStageCard} ${styles.assetUpdateStageCard} ${styles.fullWidth} ${styles.assetStatusStageCard} ${styles.paperworkPanel}`}>{children}</section>;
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

type TextFieldKey = Exclude<keyof AssetStatusDraft, 'financeStatus' | 'insuranceStatus' | 'licenseStatus' | 'financeType'>;
type FieldOptions = { kind?: 'amount' | 'percent' | 'months' | 'registration'; placeholder?: string };
type PaperworkPage = { title: string; fields: ReactNode; security?: boolean };

function isSecurityField(key: string) {
  return key === 'pledged' || key === 'facility' || key === 'released' || key.startsWith('security');
}

function FinanceOption({title, caption, checked, onChange}: {
  title: string; caption: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return <label className={ui.financeOption}>
    <input type="checkbox" aria-labelledby={id} aria-describedby={id+'-caption'} checked={checked} onChange={e=>onChange(e.target.checked)} />
    <span><strong id={id}>{title}</strong><small id={id+'-caption'}>{caption}</small></span>
  </label>;
}

type EditorControls = Pick<Props,'documentControls'|'isSavingAssetStatus'|'footerHost'|'progressHost'|'exitRef'|'onReturn'>;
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
  const {documentControls, isSavingAssetStatus, footerHost, progressHost, onReturn, exitRef} = 'form' in props ? props.form : props;
  const draft = form?.assetStatusDraft;
  const {bulkFinanceControl, facilityBalanceControl, facilityDateControl, facilityReady} = form ?? {};
  const ownerContext = form?.ownerPaperwork;
  const endpoint = sharedRecord?.endpoint ?? (ownerContext && `/api/asset-register/${encodeURIComponent(ownerContext.assetId)}/paperwork?section=${section}`);
  const partner = sharedRecord?.finance;
  const accounting = sharedRecord?.accounting;
  const record = usePaperworkRecord(endpoint, section, Boolean(partner));
  const ownerPaperwork = sharedRecord ?? ownerContext;
  const [reviewedPages, setReviewedPages] = useState<string[]>([]);
  const [pageTitle, setPageTitle] = useState(partner?.action==='agreement' ? 'Agreement' : '');
  const layout = useDialogPageSize(true, 140, 250, 2, 355);
  const roomy = layout.size >= 4;
  const [termsChoice, setTermsChoice] = useState<boolean>();
  const selected = (key:string, fallback:boolean) => record.answers[key] ? record.answers[key] === 'Yes' : fallback;
  const showQuote = selected('showSettlementQuote', Boolean(record.answers.quote || record.answers.quoteExpiry));
  const [settlementOpen,setSettlementOpen] = useState(false);
  const [settlementDate,setSettlementDate] = useState('');
  const navigating = useRef(false);
  const purchaseDocumentReturn = useRef('');
  const pledged = record.answers.pledged === 'Yes';
  const hasRelease = Boolean(record.answers.released);
  const [releaseOpen,setReleaseOpen] = useState(false);
  const [confirmEvent,setConfirmEvent] = useState<{key:'released'|'settled'; proceed:()=>Promise<void>}>();
  const [eventChoice,setEventChoice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [pageTitle]);

  function field(key: TextFieldKey, label: string, { kind, placeholder = 'Optional' }: FieldOptions = {}) {
    if (!form && !partner) return null;
    const value = partner ? record.answers[key] ?? '' : draft?.[key] ?? '';
    const update = form?.updateAssetStatusDraftField ?? record.change;
    if (kind === 'amount') {
      return <AssetNetAmountField wholeRand={section === 'insurance'} key={key} label={label.replace(/ (excl\.|excluding) VAT$/i,'')} value={value} className={ui.field}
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
        <DateInput value={draft[key]} onValueChange={value => update(key, value)} />
      </label>
    );
  }

  const pages: PaperworkPage[] = [];
  const definitions = [...paperworkFields[section].flat(), ...(section === 'accounting' ? bookFields : [])];
  const statusChoice = partner ? normalizeFinanceStatusChoice(record.answers.financeStatus) : assetFinanceStatus({specsJson:{financeStatus:draft?.financeStatus}});
  const financeStatus = financeLabels[statusChoice];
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
      if (!field || !visibleQuestion(field, record.answers)) return [];
      return <RegisterPaperworkField disabled={section==='finance' && Boolean(field.options) && (isSavingAssetStatus || (ownerContext?.assetSavePending && !isSecurityField(key)) || Boolean(partner && key==='pledged' && record.saved.pledged==='Yes'))} insurance={section==='insurance' ? record : undefined} accounting={section==='accounting' ? record : undefined} coverProfile={record.answers.coverProfile} pagedChoices={section !== 'license'} key={key} field={key === 'securityPurpose' && !['yes','paid'].includes(statusChoice)
        ? {...field, options: field.options?.filter(option => option !== ownFinancePledge)} : field} value={record.answers[key] || (key==='disposition' && (record.answers.disposalDate || record.answers.proceeds || record.answers.disposalReference) ? 'Disposed' : '')}
        onChange={value => {
          record.change(key,value);
          if (section !== 'finance' || !field.options) return;
          // Keep a partially typed settlement date on screen while recording the pledge.
          const openSecurity = key === 'pledged' && value === 'Yes' &&
            heading.current?.parentElement?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity() !== false;
          void navigate(()=>{
            if (key==='pledged') {
              setReleaseOpen(false);
              if (openSecurity) setPageTitle('Security details');
            } else if (key === 'securityPurpose' && pages.some(page => page.title === 'Secured facility')) {
              setPageTitle('Secured facility');
            }
          },{[key]:value});
        }} />;
    });
  }

  function questions(title: string, ...keys: string[]) {
    if (accounting?.field && (!keys.includes(accounting.field) || !record.allowedFields?.includes(accounting.field))) return;
    const fields = questionFields(...keys);
    const limit = section === 'accounting' ? (roomy ? 4 : 2)
      : section === 'insurance' ? Math.max(2,Math.min(3,layout.size)) : Math.max(1,fields.length);
    for (let start=0; start<fields.length; start+=limit) {
      pages.push({title:start ? title+' (continued)' : title,fields:fields.slice(start,start+limit),security:section==='finance' && keys.every(isSecurityField)});
    }
  }

  const licenceStatus = ownerPaperwork && section === 'license'
    ? parseLicenceStatus(record.answers.licenseStatus) ?? 'unknown' : draft?.licenseStatus ?? 'unknown';
  let showNotes = false;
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
        case 'financeStatus': return <AssetChoiceCards singleLine confirmLabel="Save status" className={ui.field} label="Finance status"
          value={statusChoice} options={QUICK_FINANCE_STATUS_OPTIONS} onChange={value=>{
            if (partner) record.change('financeStatus',QUICK_FINANCE_STATUS_OPTIONS.find(option=>option.value===value)!.label);
            else if (active && value==='paid') {setSettlementDate('');setSettlementOpen(true);}
            else form?.setAssetFinanceStatus(value);
          }}/>;
        case 'financeType': return form && <AssetChoiceCards singleLine confirmLabel="Save type" className={ui.field} label="Finance type"
          value={draft?.financeType ?? ''} options={FINANCE_TYPE_OPTIONS} onChange={form.setAssetFinanceType} placeholder="Select finance type"/>;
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
    function financePage(title:string,...keys:string[]) {
      const visible = keys.filter(key=>!partner || financeApplies(key));
      if (partner?.field && !visible.includes(partner.field)) return;
      const fields = visible.flatMap(key=>{
        const node = control(key);
        return node ? [<Fragment key={key}>{node}</Fragment>] : [];
      });
      if (fields.length) pages.push({title,fields,security:visible.every(isSecurityField)});
    }
    financePage('Finance','financeStatus',...(active ? ['financeType'] : []),...(paid && !partner ? ['settled'] : []),
      ...(securityApplies && (roomy || noAgreement) && !partner ? ['pledged'] : []));
    if (partner) financePage('Acquisition','acquired');
    if (partner || (!roomy && (active || paid))) financePage('Security','pledged');
    if (securityApplies && pledged) {
      financePage('Security details','securityPurpose');
      financePage('Secured facility','securityHolder','facility','securityPurposeOther');
      financePage('Secured amount','securityAmountBasis','securityAmount');
      if (!partner) {
        if (releaseOpen) financePage('Confirm release','released');
        else pages.push({title:'Security release',security:true,fields:
          <FinanceOption title="Record release" caption="Security released by lender" checked={false} onChange={()=>{setReleaseOpen(true);setPageTitle('Confirm release');}}/>});
      }
    } else if (partner && groupFinance) financePage('Secured facility','facility');
    else if (!partner && securityApplies && hasRelease) financePage('Security release','released');

    if (partner?.action==='settle') {
      const both = financeApplies('settled') && financeApplies('released') && !partner.field;
      if (both) pages.push({title:'Settlement or release',fields:<>
        <button type="button" className={styles.secondaryButton} onClick={()=>{setEventChoice('settled');setPageTitle('Settlement');}}>Record settlement</button>
        <button type="button" className={styles.secondaryButton} onClick={()=>{setEventChoice('released');setPageTitle('Security release');}}>Record security release</button></>});
      if (!both || eventChoice==='settled') financePage('Settlement','settled');
      if (!both || eventChoice==='released') financePage('Security release','released');
    }

    const balanceKeys = active && !groupFinance ? ['financeCurrentOutstandingExVat','balanceDate'] : [];
    if (active || paid) financePage('Agreement','financierName','financeReferenceNumber',...(roomy && !partner ? balanceKeys : []));
    if (!roomy || partner) financePage('Balance',...balanceKeys);

    if (active && groupFinance && bulkFinanceControl) {
      pages.push({title:'Group assets',fields:bulkFinanceControl});
      if (facilityBalanceControl || facilityDateControl) pages.push({title:'Facility balance',fields:<>{facilityBalanceControl}{facilityDateControl}</>});
    }
    if (active && !groupFinance && !partner) {
      pages.push({title:'Optional details', fields:<div className={ui.financeOptions}>
        <FinanceOption title="Payment terms" caption="Instalment, rate & term" checked={includeTerms} onChange={checked=>ownerPaperwork ? record.change('showPaymentTerms',checked?'Yes':'No') : setTermsChoice(checked)} />
        {ownerPaperwork && <>
          <FinanceOption title="Settlement quote" caption="Amount & expiry" checked={showQuote} onChange={checked=>record.change('showSettlementQuote',checked?'Yes':'No')} />
          <button type="button" className={styles.secondaryButton} onClick={()=>{setSettlementDate('');setSettlementOpen(true);}}>Mark as paid off</button>
        </>}
      </div>});
    }
    if (partner || active && !groupFinance && includeTerms) {
      financePage('Payment schedule','paymentFrequency','paymentFrequencyOther');
      financePage('Payment dates','agreementStart','nextPayment');
      const instalment = ownerPaperwork && record.answers.paymentFrequency!=='Monthly' && (record.answers.paymentFrequency || !values?.financeMonthlyPaymentExVat)
        ? 'scheduledInstalment' : 'financeMonthlyPaymentExVat';
      financePage('Payments','financeOriginalAmountExVat',instalment,...(roomy ? ['financeInterestRatePercent'] : []));
      if (!roomy) financePage('Rate and term','financeInterestRatePercent','financeTermMonths');
      financePage('End of agreement',...(roomy ? ['financeTermMonths'] : []),'financeBalloonPaymentExVat','agreementEnd');
    }
    if (partner || (active && !groupFinance && showQuote)) financePage('Settlement quote','quote','quoteExpiry');
    if (partner) financePage('Notes','financeNote');
  } else if (section === 'insurance' && form && draft) {
    const {setAssetInsuranceStatus} = form;
    const status = ownerPaperwork ? record.answers.insuranceStatus : QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.value===draft.insuranceStatus)?.label;
    const insured = status === 'Insured';
    const value = QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===status)?.value ?? 'unknown';
    showNotes = insured;
    pages.push({title:'Insurance', fields:<>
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
      questions('Cover terms','coverTerms');
      questions('Group cover','group','assetGroupAmount');
      questions('Group limit','groupLimit');
      questions('Scheduled value','scheduledAmount');
      questions('Policy terms','basis','excess','liabilityLimit');
      if (insured) questions('Insurance notes','insuranceNote');
    } else if (insured) pages.push({title:'Policy details',fields:<>
      {field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal / expiry date')}
    </>});
  } else if (section === 'license') {
    showNotes = licenceShowsRegistration(licenceStatus);
    pages.push({
      title: 'Licence',
      fields: <>
        <AssetChoiceCards confirmLabel="Save status" className={ui.field} label="Licence status" value={licenceStatus}
          labelNote={licenceExpiryNotice(licenceStatus, (ownerPaperwork ? record.answers.licenseRenewalDate : draft?.licenseRenewalDate) || '')}
          options={QUICK_LICENSE_STATUS_OPTIONS} onChange={value => {
            if (!ownerPaperwork) { form?.setAssetLicenseStatus(value); return; }
            const label = licenceLabels[value];
            record.change('licenseStatus', label);
          }} />
        {ownerPaperwork ? questionFields('licenseRegistrationNumber',...(roomy ? ['type'] : []),'licenseRenewalDate') : <>
          {showNotes && field('licenseRegistrationNumber','Registration number',{kind:'registration'})}
          {licenceCanRenew(licenceStatus) && date('licenseRenewalDate','Licence disc expiry date')}
        </>}
      </>,
    });
    if (!roomy) questions('Licence details','type');
    questions('First licence application', 'firstApplication','applicationDate','applicationReference');
    questions('Deregistration dates','deregistrationSubmitted','deregistrationDate');
    questions('Deregistration details','deregistrationReference','deregistrationReason');
  } else {
    questions('Classification','treatment','assetClass');
    const booksApply = visibleQuestion(bookFields[0],record.answers);
    const includeBooks = selected('showBookFigures', Boolean(record.answers.bookDate || record.answers.carrying || record.answers.accumulated));
    if (!accounting && booksApply && pages.length) {
      const classification = pages[0];
      classification.fields = <>{classification.fields}<div className={ui.financeOptions}>
        <FinanceOption title="Book figures" caption="Enter a value at a reporting date" checked={includeBooks}
          onChange={checked=>record.change('showBookFigures',checked ? 'Yes' : 'No')}/>
      </div></>;
    }
    if (booksApply && (accounting || includeBooks)) {
      const keys = accounting?.field === 'carrying' ? ['bookDate','carrying'] : ['bookDate','carrying','accumulated'];
      questions('Book figures',...keys);
    }
    if (accounting?.field === 'reference' || accounting?.field === 'supplier') {
      questions('Purchase details','supplier','reference');
    } else {
      questions('Acquisition details','acquisitionDate','acquisitionCost','supplier','reference');
    }
    questions('Asset status','inUse','disposition','depreciates','fullyDepreciated');
    questions('Disposal details','disposalDate','proceeds','disposalReference');
    questions('Depreciation details','available','start','method','methodOther');
    questions('Depreciation terms','life','depreciationRate','estimatedUnits','unitName','residual');
    questions('Accounting notes','note');
  }

  if (section === 'finance' && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const note = showNotes && <label className={`${styles.field} ${ui.field}`}>
      <span>Finance note</span><textarea rows={2} value={draft.financeNote} onChange={e=>update('financeNote',e.target.value)} placeholder="Optional" />
    </label>;
    if (note) pages.push({title:'Notes',fields:note});
  } else if (section === 'license' && ownerPaperwork) {
    questions('Licence notes','licenseNote');
  } else if ((section === 'license' || (section === 'insurance' && !ownerPaperwork)) && showNotes && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const label = PAPERWORK_LABELS[section];
    const key = `${section}Note` as const;
    pages.push({title:`${label} notes`,fields:<label className={`${styles.field} ${ui.field} ${ui.wide}`}>
      <span>{label} note <small>(optional)</small></span>
      <textarea rows={3} value={draft[key]} onChange={event => update(key, event.target.value)} placeholder="Optional" />
    </label>});
  }

  if (documentControls?.[section] && (!accounting || (!accounting.field && pages.length>0)) && (!partner || (pages.length>0 && !partner.field && partner.action!=='settle'))) {
    const files = <div className={ui.wide}>{documentControls[section]}</div>;
    const notes = pages[pages.length - 1];
    if (section === 'accounting' && roomy && notes?.title === 'Accounting notes') {
      notes.title = 'Notes and documents';
      notes.fields = <>{notes.fields}{files}</>;
    } else {
      pages.push({title:'Choose files', fields:files});
    }
  }

  if (accounting && !pages.length) pages.push({title:'Accounting',fields:<p>This question does not apply to this asset.</p>});
  if (partner && !pages.length) pages.push({title:'Finance',fields:<p>{
    partner.field ? 'This detail is no longer available to edit.' :
    partner.action==='confirmStatus' ? 'Finance status is already recorded. The owner can change it in Paperwork.' :
    groupFinance && partner.action==='balance' ? 'The owner records the balance on the shared finance agreement.' :
    financeStatus==='Unknown' ? 'The owner or an authorised financier can confirm the finance status in Paperwork.' :
    'This action does not apply to the current finance status.'
  }</p>});

  // Keep the same topic when a resize combines fields into a larger slide.
  const groupedPage: Record<string,string> = {
    Balance:'Agreement', 'Rate and term':'Payments', Security:'Finance', 'Licence details':'Licence',
  };
  if (section === 'accounting') {
    groupedPage['Notes and documents'] = 'Accounting notes';
    groupedPage['Choose files'] = 'Notes and documents';
    groupedPage['Accounting notes'] = 'Notes and documents';
  }
  const title = pages.some(p=>p.title===pageTitle) ? pageTitle : groupedPage[pageTitle] ?? pageTitle.replace(/ \(continued\)$/, '');
  const current = Math.max(0, pages.findIndex(p=>p.title===title));
  const page = pages[current];
  const uploadPage = section === 'accounting' && page?.title.startsWith('Acquisition details')
    ? pages.find(item=>item.title === 'Notes and documents' || item.title === 'Choose files') : undefined;
  const loading = Boolean(ownerPaperwork && !record.loaded);
  const onlySecurityEdits = section === 'finance' && record.dirty && record.dirtyKeys.every(isSecurityField);
  const waitingForAsset = Boolean(ownerContext?.assetSavePending && record.dirty && !onlySecurityEdits);
  const busy = isSavingAssetStatus || (waitingForAsset && !page?.security);
  const lastPage = current === pages.length - 1;
  function finish() {
    if (sharedRecord) return sharedRecord.returnToPaperwork();
    if (section==='accounting' || (ownerContext && section!=='finance')) return ownerContext?.returnToPaperwork();
    return form?.finishAssetStatusSection(section);
  }

  async function navigate(destination: () => void | Promise<void>, overrides?: Record<string,string>, pagingSecurity = false, confirmed = false) {
    const securityChoice = section === 'finance' && Boolean(overrides && Object.keys(overrides).every(isSecurityField));
    const securityOnly = overrides ? securityChoice : onlySecurityEdits || pagingSecurity;
    if (navigating.current || isSavingAssetStatus) return;
    if (!securityOnly && ownerContext?.assetSavePending && (record.dirty || overrides)) return;
    if (!securityChoice && heading.current?.parentElement?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity() === false) return;
    if (partner && !confirmed) {
      const changedEvent = (['released','settled'] as const).find(key=>record.dirtyKeys.includes(key) && record.answers[key] &&
        (key==='released' || record.saved.financeStatus==='Financed'));
      if (changedEvent) {
        setConfirmEvent({key:changedEvent,proceed:async()=>{setConfirmEvent(undefined);await navigate(destination,overrides,pagingSecurity,true);}});
        return;
      }
    }
    navigating.current = true;
    try {
      if ((record.dirty || overrides) && ownerPaperwork) {
        ownerPaperwork.setSaving(true);
        try {
          const item = await record.save(overrides, securityOnly ? isSecurityField : undefined);
          if (item) ownerContext?.onSaved(item, securityOnly);
          sharedRecord?.onPersisted();
        } catch (error) {
          record.setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.');
          return;
        } finally {
          ownerPaperwork.setSaving(false);
        }
      }
      await destination();
    } finally { navigating.current = false; }
  }

  function exitSection() {
    if (busy || ownerContext?.assetSavePending) return;
    if (loading) ownerPaperwork?.returnToPaperwork();
    else void navigate(finish);
  }

  useLayoutEffect(() => {
    if (!exitRef) return;
    exitRef.current = exitSection;
    return () => { exitRef.current = null; };
  });

  function previousPage() {
    if (purchaseDocumentReturn.current && (page.title === 'Notes and documents' || page.title === 'Choose files')) {
      setPageTitle(purchaseDocumentReturn.current);
      purchaseDocumentReturn.current = '';
    } else {
      setPageTitle(pages[current - 1].title);
    }
  }

  function advance() {
    if (lastPage) return finish();
    setReviewedPages(previous => previous.includes(page.title) ? previous : [...previous, page.title]);
    setPageTitle(pages[current + 1].title);
  }

  const navigation = (
    <div className={styles.assetUpdateFooterActions}>
      {ownerContext?.retryAssetSave && <button type="button" className={styles.secondaryButton} onClick={ownerContext.retryAssetSave}>Retry save</button>}
      {exitRef && <button type="button" className={styles.secondaryButton} onClick={exitSection}
        disabled={busy || ownerContext?.assetSavePending}>Exit</button>}
      {current > 0 ? (
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => navigate(previousPage, undefined, page.security)}>Back</button>
      ) : onReturn && (
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => navigate(onReturn)}>Back to paperwork</button>
      )}
      {page?.title!=='Settlement or release' && <button type="button" className={styles.primaryButton} disabled={busy || loading || (page?.title === 'Group assets' && facilityReady === false) || (lastPage && ownerContext?.assetSavePending)}
        onClick={() => navigate(advance, undefined, !lastPage && page?.security)}>
        {(isSavingAssetStatus || ownerContext?.assetAutosaving || loading) && <span aria-hidden="true" className={ui.spinner} />}
        {isSavingAssetStatus ? 'Saving…' : loading ? 'Loading…' : lastPage ? 'Done' : 'Next'}
      </button>}
    </div>
  );
  return (
    <>
      {confirmEvent?.key==='settled' && <SettlementConfirmation busy={busy} error={record.error}
        onClose={()=>setConfirmEvent(undefined)} onConfirm={()=>void confirmEvent.proceed()}/>}
      {confirmEvent?.key==='released' && createPortal(<LeadActionDialog title="Confirm security release?" assetTitle="This records the release date and clears the current pledge."
        busy={busy} onClose={()=>setConfirmEvent(undefined)} footer={<>
          <button type="button" className={styles.secondaryButton} onClick={()=>setConfirmEvent(undefined)}>Back</button>
          <button type="button" className={styles.primaryButton} onClick={()=>void confirmEvent.proceed()}>Confirm release</button></>}>
        <p>Release date · {record.answers.released}</p></LeadActionDialog>,document.body)}
      {settlementOpen && <SettlementConfirmation
        date={ownerPaperwork && !groupFinance ? settlementDate : undefined} onDate={setSettlementDate}
        group={groupFinance} busy={busy || Boolean(ownerContext?.assetSavePending)}
        error={record.error} onClose={()=>setSettlementOpen(false)}
        onConfirm={()=>{
          if (ownerPaperwork && !groupFinance) {
            void navigate(()=>{setSettlementOpen(false);setPageTitle('Finance');},{settled:settlementDate});
          } else {
            setSettlementOpen(false);
            form?.setAssetFinanceStatus('paid');
          }
        }} />}
      {progressHost && !loading && createPortal(
        <AssetFlowProgress label="Paperwork progress" steps={pages.map(({title}) => ({id: title, label: title}))}
          current={current} reviewed={reviewedPages} />,
        progressHost,
      )}
      <div ref={layout.ref} className={ui.editor}>
        <h4 ref={heading} tabIndex={-1} className={ui.heading}>{page?.title}</h4>
        {uploadPage && !loading && <button type="button" className={ui.textAction} disabled={busy}
          onClick={()=>void navigate(()=>{
            purchaseDocumentReturn.current = page.title;
            setPageTitle(uploadPage.title);
          })}>Attach a purchase document</button>}
        {ownerPaperwork && record.error && <p role="alert" className={styles.assetStatusError}>{record.error}</p>}
        {partner && record.error && record.loaded && <button type="button" className={styles.secondaryButton} onClick={sharedRecord?.returnToPaperwork}>Leave without saving these edits</button>}
        {record.conflicts.length>0 && <div role="group">{record.conflicts.map(key=><p key={key}>{definitions.find(f=>f.key===key)?.label || key} · Saved: {record.saved[key] || 'Empty'} · Yours: {record.answers[key] || 'Empty'}</p>)}
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(false)}>Keep my edits</button>
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(true)}>Use saved values</button></div>}
        {loading ? record.error
          ? <button type="button" className={styles.secondaryButton} onClick={record.retry}>Retry</button>
          : <p role="status">Loading paperwork…</p>
          : <fieldset className={ui.fields} disabled={isSavingAssetStatus} aria-label={page?.title}>{page?.fields}</fieldset>}
      </div>
      {footerHost ? createPortal(navigation, footerHost) : navigation}
    </>
  );
}
