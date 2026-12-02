'use client';
import { assetFinanceStatus, financeLabels, financeQuestionApplies } from '../lib/asset-finance-status';
import { licenceLabels, licenceCanRenew, licenceShowsRegistration, parseLicenceStatus } from '../lib/licence-share-readiness';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {treatmentLabel} from '../lib/accounting-paperwork';
import SettlementConfirmation from './SettlementConfirmation';
import AssetFlowProgress from './asset-register/AssetFlowProgress';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import RegisterActionButton from './asset-register/RegisterActionButton';
import actionStyles from './leads/ManageActionGrid.module.css';
import { createPortal } from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import DateInput from './DateInput';
import { RegisterPaperworkField, usePaperworkRecord } from './RegisterPaperworkRecord';
import { bookFields, paperworkFields, visibleQuestion, type PaperworkSection } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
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
  formatRegisterValueInput: (value: unknown) => string;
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

export default function AssetPaperworkFields(props: Props) {
  const { assetStatusEditView, assetStatusError, openAssetStatusEditView, assetLicenseApplicable, isSavingAssetStatus, summaries } = props;
  return (
    <section data-asset-paperwork data-finance-slide={['finance','insurance','accounting'].includes(assetStatusEditView) || undefined} className={`${styles.manualStageCard} ${styles.manualSingleStageCard} ${styles.manualCompactStageCard} ${styles.assetUpdateStageCard} ${styles.fullWidth} ${styles.assetStatusStageCard} ${styles.paperworkPanel}`}>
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
        <PaperworkEditor key={`${props.ownerPaperwork?.assetId ?? ''}/${assetStatusEditView}`} {...props} section={assetStatusEditView} />
      )}
    </section>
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

function PaperworkEditor({
  section, assetStatusDraft: draft, updateAssetStatusDraftField: update, setAssetFinanceStatus,
  setAssetFinanceType, setAssetInsuranceStatus, setAssetLicenseStatus, formatRegisterValueInput,
  handleInsuredValueChange, documentControls, bulkFinanceControl, facilityBalanceControl, facilityDateControl, facilityReady, isSavingAssetStatus, footerHost, progressHost,
  finishAssetStatusSection, onReturn, exitRef, ownerPaperwork: ownerContext,
}: Props & { section: PaperworkSection }) {
  const endpoint = ownerContext && `/api/asset-register/${encodeURIComponent(ownerContext.assetId)}/paperwork?section=${section}`;
  const record = usePaperworkRecord(endpoint, section);
  const ownerPaperwork = ownerContext;
  const [reviewedPages, setReviewedPages] = useState<string[]>([]);
  const [pageTitle, setPageTitle] = useState('');
  const layout = useDialogPageSize(true, 140, 250, 2, 355);
  const roomy = layout.size >= 4;
  const [termsChoice, setTermsChoice] = useState<boolean>();
  const selected = (key:string, fallback:boolean) => record.answers[key] ? record.answers[key] === 'Yes' : fallback;
  const includeTerms = selected('showPaymentTerms', termsChoice ?? [draft.financeOriginalAmountExVat, draft.financeMonthlyPaymentExVat, draft.financeInterestRatePercent,
    draft.financeTermMonths, draft.financeBalloonPaymentExVat, record.answers.agreementEnd, record.answers.agreementStart, record.answers.paymentFrequency, record.answers.nextPayment, draft.financeSettlementDate,record.answers.scheduledInstalment,record.answers.paymentFrequencyOther].some(Boolean));
  const showQuote = selected('showSettlementQuote', Boolean(record.answers.quote || record.answers.quoteExpiry));
  const [settlementOpen,setSettlementOpen] = useState(false);
  const [settlementDate,setSettlementDate] = useState('');
  const navigating = useRef(false);
  const pledged = record.answers.pledged === 'Yes';
  const hasRelease = Boolean(record.answers.released);
  const [releaseOpen,setReleaseOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [pageTitle]);

  function field(key: TextFieldKey, label: string, { kind, placeholder = 'Optional' }: FieldOptions = {}) {
    const numeric = kind === 'percent' || kind === 'months';
    function change(value: string) {
      if (key === 'insuredValueExVat') handleInsuredValueChange(value);
      else if (kind === 'amount') update(key, formatRegisterValueInput(value));
      else if (kind === 'registration') update(key, value.toUpperCase());
      else update(key, value);
    }
    return (
      <label className={`${styles.field} ${ui.field}`}>
        <span>{label} {section !== 'finance' && <small>(optional)</small>}</span>
        <input value={draft[key]} onChange={event => change(event.target.value)} placeholder={placeholder}
          type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined}
          step={numeric ? (kind === 'months' ? 1 : 0.01) : undefined} inputMode={kind === 'amount' ? 'numeric' : undefined} />
      </label>
    );
  }

  function date(key: TextFieldKey, label: string) {
    return (
      <label className={`${styles.field} ${ui.field}`}>
        <span>{label} {section !== 'finance' && <small>(optional)</small>}</span>
        <DateInput value={draft[key]} onValueChange={value => update(key, value)} />
      </label>
    );
  }

  const pages: PaperworkPage[] = [];
  const definitions = [...paperworkFields[section].flat(), ...(section === 'accounting' ? bookFields : [])];
  const financeStatus = financeLabels[assetFinanceStatus({specsJson:{financeStatus:draft.financeStatus}})];
  const groupFinance = draft.financeType === 'bulk_group';
  const financeApplies = (key:string) => financeQuestionApplies(key, financeStatus, groupFinance);
  function questionFields(...keys: string[]) {
    if (!ownerPaperwork) return [];
    return keys.flatMap(key => {
      const field = definitions.find(field => field.key === key);
      if (section === 'finance' && !financeApplies(key)) return [];
      if (!field || !visibleQuestion(field, record.answers)) return [];
      return <RegisterPaperworkField disabled={section==='finance' && Boolean(field.options) && (isSavingAssetStatus || (ownerPaperwork.assetSavePending && !isSecurityField(key)))} insurance={section==='insurance' ? record : undefined} accounting={section==='accounting' ? record : undefined} coverProfile={record.answers.coverProfile} pagedChoices={section !== 'license'} key={key} field={field} value={record.answers[key] || (key==='disposition' && (record.answers.disposalDate || record.answers.proceeds || record.answers.disposalReference) ? 'Disposed' : '')}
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
            }
          },{[key]:value});
        }} />;
    });
  }

  function questions(title: string, ...keys: string[]) {
    const fields = questionFields(...keys);
    const limit = section === 'insurance' || section === 'accounting' ? Math.max(2,Math.min(3,layout.size)) : Math.max(1,fields.length);
    for (let start=0; start<fields.length; start+=limit) {
      pages.push({title:start ? title+' (continued)' : title,fields:fields.slice(start,start+limit),security:section==='finance' && keys.every(isSecurityField)});
    }
  }

  const licenceStatus = ownerPaperwork && section === 'license'
    ? parseLicenceStatus(record.answers.licenseStatus) ?? 'unknown' : draft.licenseStatus;
  let showNotes = false;
  if (section === 'finance') {
    const active = draft.financeStatus === 'yes';
    const paid = draft.financeStatus === 'paid';
    const noAgreement = draft.financeStatus === 'no' || draft.financeStatus === 'outright';
    const securityApplies = active || paid || noAgreement;
    showNotes = active || paid;
    pages.push({title:'Finance', fields:<>
      <AssetChoiceCards singleLine confirmLabel="Save status" className={ui.field} label="Finance status" value={draft.financeStatus}
        options={QUICK_FINANCE_STATUS_OPTIONS} onChange={value => {
          if (active && value==='paid') {
            setSettlementDate('');
            setSettlementOpen(true);
            return;
          }
          setAssetFinanceStatus(value);
        }} />
      {active && <AssetChoiceCards singleLine confirmLabel="Save type" className={ui.field} label="Finance type"
        value={draft.financeType} options={FINANCE_TYPE_OPTIONS} onChange={setAssetFinanceType} placeholder="Select finance type" />}
      {paid && questionFields('settled')}
      {securityApplies && (roomy || noAgreement) && questionFields('pledged')}
    </>});
    if (!roomy && (active || paid)) questions('Security','pledged');
    if (securityApplies && pledged) {
      questions('Security details','securityHolder','securityPurpose');
      questions('Secured agreement','securityAgreement');
      questions('Secured facility','securityPurposeOther','facility');
      questions('Secured amount','securityAmountBasis','securityAmount');
      if (releaseOpen) questions('Confirm release','released');
      else pages.push({title:'Security release',security:true,fields:<>
        <FinanceOption title="Record release" caption="Security released by lender" checked={false} onChange={()=>{setReleaseOpen(true);setPageTitle('Confirm release');}} />
      </>});
    } else if (securityApplies && hasRelease) questions('Security release','released');

    const balance = active && !groupFinance && <>
      {field('financeCurrentOutstandingExVat', 'Balance excl. VAT', {kind:'amount'})}
      {questionFields('balanceDate')}
    </>;
    if (active || paid) pages.push({title:'Agreement', fields:<>
      {field('financierName', 'Financier', {placeholder:'Bank or finance house'})}
      {field('financeReferenceNumber', 'Agreement reference')}
      {roomy && balance}
    </>});
    if (balance && !roomy) pages.push({title:'Balance', fields:balance});

    if (active && groupFinance && bulkFinanceControl) {
      pages.push({title:'Group assets', fields:bulkFinanceControl});
      if (facilityBalanceControl || facilityDateControl) {
        pages.push({title:'Facility balance', fields:<>{facilityBalanceControl}{facilityDateControl}</>});
      }
    }
    if (active && !groupFinance) {
      pages.push({title:'Optional details', fields:<div className={ui.financeOptions}>
        <FinanceOption title="Payment terms" caption="Instalment, rate & term" checked={includeTerms} onChange={checked=>ownerPaperwork ? record.change('showPaymentTerms',checked?'Yes':'No') : setTermsChoice(checked)} />
        {ownerPaperwork && <>
          <FinanceOption title="Settlement quote" caption="Amount & expiry" checked={showQuote} onChange={checked=>record.change('showSettlementQuote',checked?'Yes':'No')} />
          <button type="button" className={styles.secondaryButton} onClick={()=>{setSettlementDate('');setSettlementOpen(true);}}>Mark as paid off</button>
        </>}
      </div>});
      if (includeTerms) {
        questions('Payment schedule','paymentFrequency','paymentFrequencyOther');
        questions('Payment dates','agreementStart','nextPayment');
        const interest = field('financeInterestRatePercent','Interest rate %',{kind:'percent'});
        const term = field('financeTermMonths','Finance term (months)',{kind:'months'});
        pages.push({title:'Payments', fields:<>
          {field('financeOriginalAmountExVat','Loan amount excl. VAT',{kind:'amount'})}
          {record.answers.paymentFrequency && record.answers.paymentFrequency!=='Monthly' ? questionFields('scheduledInstalment')
            : field('financeMonthlyPaymentExVat','Monthly instalment excl. VAT',{kind:'amount'})}
          {roomy && interest}
        </>});
        if (!roomy) pages.push({title:'Rate and term', fields:<>{interest}{term}</>});
        pages.push({title:'End of agreement', fields:<>
          {roomy && term}
          {field('financeBalloonPaymentExVat','Balloon excl. VAT',{kind:'amount'})}
          {ownerPaperwork ? questionFields('agreementEnd') : date('financeSettlementDate','Agreement end')}
        </>});
      }
      if (showQuote) questions('Settlement quote','quote','quoteExpiry');
    }
  } else if (section === 'insurance') {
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
      questions('Group cover','group','assetGroupAmount');
      questions('Group limit','groupLimit');
      questions('Scheduled value','scheduledAmount');
      questions('Policy terms','basis','excess','liabilityLimit');
      if (insured && roomy && documentControls?.insurance) {
        pages.push({title:'Notes and documents',fields:<div className={ui.financeFiles}>{questionFields('insuranceNote')}{documentControls.insurance}</div>});
      } else {
        if (insured) questions('Insurance notes','insuranceNote');
        if (insured && documentControls?.insurance) pages.push({title:'Insurance documents',fields:documentControls.insurance});
      }
    } else if (insured) pages.push({title:'Policy details',fields:<>
      {field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal / expiry date')}
    </>});
  } else if (section === 'license') {
    showNotes = licenceShowsRegistration(licenceStatus);
    pages.push({
      title: 'Licence',
      fields: <>
        <AssetChoiceCards confirmLabel="Save status" className={ui.field} label="Licence status" value={licenceStatus}
          options={QUICK_LICENSE_STATUS_OPTIONS} onChange={value => {
            if (!ownerPaperwork) { setAssetLicenseStatus(value); return; }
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
    questions('Renewal', 'submitted','submissionDate','renewalNote');
    questions('First licence application', 'firstApplication','applicationDate','applicationReference');
    questions('Deregistration', 'deregistrationReason','deregistrationDate');
  } else {
    questions('Classification','treatment','assetClass');
    questions('Acquisition','acquisitionDate','acquisitionCost');
    questions('Purchase details','supplier','reference');
    questions('Asset use','inUse','depreciates');
    questions('Depreciation dates','available','start');
    questions('Depreciation terms','method','life','residual');
    questions('Depreciation status','fullyDepreciated');
    const includeBooks = selected('showBookFigures',Boolean(record.answers.bookDate || record.answers.carrying));
    if ((record.answers.treatment || record.answers.bookDate) && visibleQuestion(bookFields[0],record.answers)) {
      pages.push({title:'Book value',fields:<div className={ui.financeOptions}>
        <FinanceOption title="Book figures" caption="Value at a reporting date" checked={includeBooks} onChange={checked=>record.change('showBookFigures',checked?'Yes':'No')}/>
      </div>});
      if (includeBooks) {
        questions('Book figures','bookDate','carrying');
        questions('Accumulated depreciation','accumulated');
      }
    }
    questions('Disposal status','disposition');
    questions('Disposal details','disposalDate','proceeds','disposalReference');
    if (roomy && documentControls?.accounting) {
      pages.push({title:'Notes and documents',fields:<div className={ui.financeFiles}>{questionFields('note')}{documentControls.accounting}</div>});
    } else {
      questions('Accounting notes','note');
      if (documentControls?.accounting) pages.push({title:'Accounting documents',fields:documentControls.accounting});
    }
  }

  if (section === 'finance') {
    const note = showNotes && <label className={`${styles.field} ${ui.field}`}>
      <span>Finance note</span><textarea rows={2} value={draft.financeNote} onChange={e=>update('financeNote',e.target.value)} placeholder="Optional" />
    </label>;
    const files = (showNotes || (['no','outright'].includes(draft.financeStatus) && pledged)) && documentControls?.finance;
    if (note && files && roomy) {
      pages.push({title:'Notes and documents', fields:<div className={ui.financeFiles}>{note}{files}</div>});
    } else {
      if (note) pages.push({title:'Notes',fields:note});
      if (files) pages.push({title:'Documents',fields:files});
    }
  } else if (section !== 'accounting' && !(section==='insurance' && ownerPaperwork) && (showNotes || section==='license' && documentControls?.license)) {
    const noteKey = `${section}Note` as const;
    const label = PAPERWORK_LABELS[section];
    const licenceNote = section === 'license' && ownerPaperwork ? questionFields('licenseNote') : null;
    pages.push({
      title: !showNotes && !licenceNote ? `${label} documents` : documentControls?.[section] ? `${label} notes and documents` : `${label} notes`,
      fields: <>
        {licenceNote}
        {showNotes && !licenceNote && <label className={`${styles.field} ${ui.field} ${ui.wide}`}>
          <span>{label} note <small>(optional)</small></span>
          <textarea rows={3} value={draft[noteKey]} onChange={event => update(noteKey, event.target.value)} placeholder="Optional" />
        </label>}
        {documentControls?.[section]}
      </>,
    });
  }

  // Keep the same topic when a resize combines fields into a larger slide.
  const groupedPage: Record<string,string> = {
    Balance:'Agreement', 'Rate and term':'Payments', Security:'Finance', 'Licence details':'Licence',
    Notes:'Notes and documents', Documents:'Notes and documents',
    'Accounting notes':'Notes and documents', 'Accounting documents':'Notes and documents',
    'Insurance notes':'Notes and documents', 'Insurance documents':'Notes and documents',
    'Notes and documents':section==='finance' ? 'Notes' : section==='accounting' ? 'Accounting notes' : 'Insurance notes',
  };
  const title = pages.some(p=>p.title===pageTitle) ? pageTitle : groupedPage[pageTitle] ?? pageTitle.replace(/ \(continued\)$/, '');
  const current = Math.max(0, pages.findIndex(p=>p.title===title));
  const page = pages[current];
  const loading = Boolean(ownerPaperwork && !record.loaded);
  const onlySecurityEdits = section === 'finance' && record.dirty && record.dirtyKeys.every(isSecurityField);
  const waitingForAsset = Boolean(ownerPaperwork?.assetSavePending && record.dirty && !onlySecurityEdits);
  const busy = isSavingAssetStatus || (waitingForAsset && !page?.security);
  const lastPage = current === pages.length - 1;
  const finish = () => section === 'accounting' || (ownerPaperwork && section !== 'finance')
    ? ownerPaperwork?.returnToPaperwork() : finishAssetStatusSection(section);

  async function navigate(destination: () => void | Promise<void>, overrides?: Record<string,string>, pagingSecurity = false) {
    const securityChoice = section === 'finance' && Boolean(overrides && Object.keys(overrides).every(isSecurityField));
    const securityOnly = overrides ? securityChoice : onlySecurityEdits || pagingSecurity;
    if (navigating.current || isSavingAssetStatus) return;
    if (!securityOnly && ownerPaperwork?.assetSavePending && (record.dirty || overrides)) return;
    if (!securityChoice && heading.current?.parentElement?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity() === false) return;
    navigating.current = true;
    try {
      if ((record.dirty || overrides) && ownerPaperwork) {
        ownerPaperwork.setSaving(true);
        try {
          const item = await record.save(overrides, securityOnly ? isSecurityField : undefined);
          if (item) ownerPaperwork.onSaved(item, securityOnly);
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
    if (busy || ownerPaperwork?.assetSavePending) return;
    if (loading) ownerPaperwork?.returnToPaperwork();
    else void navigate(finish);
  }

  useLayoutEffect(() => {
    if (!exitRef) return;
    exitRef.current = exitSection;
    return () => { exitRef.current = null; };
  });

  function advance() {
    if (lastPage) return finish();
    setReviewedPages(previous => previous.includes(page.title) ? previous : [...previous, page.title]);
    setPageTitle(pages[current + 1].title);
  }

  const navigation = (
    <div className={styles.assetUpdateFooterActions}>
      {ownerPaperwork?.retryAssetSave && <button type="button" className={styles.secondaryButton} onClick={ownerPaperwork.retryAssetSave}>Retry save</button>}
      {exitRef && <button type="button" className={styles.secondaryButton} onClick={exitSection}
        disabled={busy || ownerPaperwork?.assetSavePending}>Exit</button>}
      {current > 0 ? (
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => navigate(() => setPageTitle(pages[current - 1].title), undefined, page.security)}>Back</button>
      ) : onReturn && (
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => navigate(onReturn)}>Back to paperwork</button>
      )}
      <button type="button" className={styles.primaryButton} disabled={busy || loading || (page?.title === 'Group assets' && facilityReady === false) || (lastPage && ownerPaperwork?.assetSavePending)}
        onClick={() => navigate(advance, undefined, !lastPage && page?.security)}>
        {(isSavingAssetStatus || ownerPaperwork?.assetAutosaving || loading) && <span aria-hidden="true" className={ui.spinner} />}
        {isSavingAssetStatus ? 'Saving…' : loading ? 'Loading…' : lastPage ? 'Done' : 'Next'}
      </button>
    </div>
  );
  return (
    <>
      {settlementOpen && <SettlementConfirmation
        date={ownerPaperwork && !groupFinance ? settlementDate : undefined} onDate={setSettlementDate}
        group={groupFinance} busy={busy || Boolean(ownerPaperwork?.assetSavePending)}
        error={record.error} onClose={()=>setSettlementOpen(false)}
        onConfirm={()=>{
          if (ownerPaperwork && !groupFinance) {
            void navigate(()=>{setSettlementOpen(false);setPageTitle('Finance');},{settled:settlementDate});
          } else {
            setSettlementOpen(false);
            setAssetFinanceStatus('paid');
          }
        }} />}
      {progressHost && !loading && createPortal(
        <AssetFlowProgress label="Paperwork progress" steps={pages.map(({title}) => ({id: title, label: title}))}
          current={current} reviewed={reviewedPages} />,
        progressHost,
      )}
      <div ref={layout.ref} className={ui.editor}>
        <h4 ref={heading} tabIndex={-1} className={ui.heading}>{page?.title}</h4>
        {ownerPaperwork && record.error && <p role="alert" className={styles.assetStatusError}>{record.error}</p>}
        {loading ? record.error
          ? <button type="button" className={styles.secondaryButton} onClick={record.retry}>Retry</button>
          : <p role="status">Loading paperwork…</p>
          : <fieldset className={ui.fields} disabled={isSavingAssetStatus} aria-label={page?.title}>{page?.fields}</fieldset>}
      </div>
      {footerHost ? createPortal(navigation, footerHost) : navigation}
    </>
  );
}
