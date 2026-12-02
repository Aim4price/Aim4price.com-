'use client';
import {financeQuestionApplies} from '../lib/asset-finance-status';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import SharedPaperworkDocuments from './documents/SharedPaperworkDocuments';
import AssetFlowProgress from './asset-register/AssetFlowProgress';
import SettlementConfirmation from './SettlementConfirmation';
import LeadActionDialog from './leads/LeadActionDialog';
import { RegisterPaperworkField } from './RegisterPaperworkRecord';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import { actionFields,bookFields, paperworkFields, validateAnswers, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';

const titles = {
  accounting:'Acquisition and classification',
  insurance:'Listing and cover details',
  finance:'Finance details',
  license:'Licence type and renewal',
};

const sectionPages = {
  accounting: [['treatment','assetClass'],['acquisitionDate','acquisitionCost'],['supplier','reference'],
    ['inUse','depreciates'],['available','start'],['method','life'],['residual','fullyDepreciated'],['bookDate','carrying'],['accumulated'],
    ['disposition'],['disposalDate','proceeds'],['disposalReference','note']],
  insurance: [['insuranceStatus','listing'],['insuranceInsurerName','insurancePolicyNumber'],['insuranceRenewalDate','section'],
    ['cover'],['usualLocation'],['group','assetGroupAmount'],['scheduledAmount'],['basis','excess'],['liabilityLimit'],['insuranceNote']],
};
const financePages = [
  ['financierName', 'financeReferenceNumber'], ['acquired'], ['pledged'], ['securityHolder','securityPurpose'],['securityAgreement'],
  ['securityPurposeOther','facility'], ['securityAmountBasis','securityAmount'], ['paymentFrequency','paymentFrequencyOther'], ['agreementStart','nextPayment'],
  ['financeOriginalAmountExVat','financeMonthlyPaymentExVat','scheduledInstalment'],
  ['financeInterestRatePercent','financeTermMonths'], ['financeBalloonPaymentExVat','agreementEnd'], ['financeNote'],
  ['financeCurrentOutstandingExVat', 'balanceDate'], ['quote', 'quoteExpiry'], ['settled'], ['released'],
];

export default function RegisterPaperworkDialog({asset,section,onClose,onSaved,share,canUploadDocuments=false,canDownload=false}: {
  asset:{id:string;title:string}; section:PaperworkSection; canUploadDocuments?:boolean; canDownload?:boolean; onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; share:{token:string;action:string};
}) {
  const [record,setRecord] = useState<{answers:Answers;version:string} | null>(null);
  const initial=useRef<Answers>({});
  const [busy,setBusy] = useState(false);
  const [confirmSettlement,setConfirmSettlement] = useState(false);
  const [settleField,setSettleField] = useState('');
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const [reviewedPages,setReviewedPages] = useState<string[]>([]);
  const [pageIndex,setPageIndex] = useState(0);
  const permitted=actionFields(section,share.action).filter(key=>section!=='finance' || (record && financeQuestionApplies(key,record.answers.financeStatus,record.answers.sharedFacility==='Yes',record.answers)));
  const endpoint = '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action);
  useEffect(() => {
    const controller = new AbortController();
    setPageIndex(0);
    setSettleField('');
    setReviewedPages([]);
    setRecord(null);
    setError('');
    fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async response => {
      if (!response.ok) throw Error('Could not load the saved details.');
      const data=await response.json();initial.current=data.answers;setRecord(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  },[endpoint,attempt]);
  function change(key:string,value:string) {
    setRecord(previous => previous && {...previous,answers:{...previous.answers,[key]:value}});
    setError('');
  }
  async function save(confirmed = false) {
    if (!record || busy) return;
    if (!confirmed && section==='finance' && record.answers.financeStatus==='Financed' && record.answers.settled && record.answers.settled!==initial.current.settled) {
      setConfirmSettlement(true);
      return;
    }
    setBusy(true);
    try {
      const answers = validateAnswers(section,Object.fromEntries(Object.entries(record.answers).filter(([key])=>key!=='sharedFacility' && permitted.includes(key) && visibleQuestion(fields.find(field=>field.key===key)!,record.answers))));
      const changes = Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '') ||
        bookFields.some(f=>f.key===key) && bookFields.some(f=>answers[f.key]!==initial.current[f.key])));
      if (!Object.keys(changes).length) {onClose();return;}
      const expected = section==='finance' ? Object.fromEntries(Object.keys(changes).map(key=>[key,initial.current[key] ?? ''])) : undefined;
      const response = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({version:record.version,answers:changes,expected})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
      onSaved(result.item);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); }
    finally {setBusy(false);}
  }
  const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
  const applicable = record ? fields.filter(field=>permitted.includes(field.key) && visibleQuestion(field,record.answers)) : [];
  const topics = section === 'finance' ? financePages : section === 'license' ? null : sectionPages[section];
  const pages = (topics
    ? topics.map(keys => ({id: keys[0], fields: keys.flatMap(key => applicable.filter(field => field.key === key))}))
    : [{id: 'license', fields: applicable}]
  ).filter(topic => topic.fields.length > 0);
  if (canUploadDocuments && pages.length && share.action !== 'settle') pages.push({id:'documents',fields:[]});
  const page = Math.max(0,Math.min(pageIndex,pages.length-1));
  const chooseEvent = section==='finance' && share.action==='settle' && applicable.length>1;
  const visibleFields = chooseEvent ? applicable.filter(field=>field.key===settleField) : pages[page]?.fields ?? [];
  function next() {
    if (!record) return;
    try {
      const values=Object.fromEntries(visibleFields.map(field=>[field.key,record.answers[field.key] ?? '']));
      if ('accumulated' in values && values.accumulated) Object.assign(values,{bookDate:record.answers.bookDate,carrying:record.answers.carrying});
      validateAnswers(section,values);
      setError('');
      const id = pages[page].id;
      setReviewedPages(previous => previous.includes(id) ? previous : [...previous, id]);
      setPageIndex(page+1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the details.');
    }
  }
  const canRenew = ['Licensed','Expired'].includes(record?.answers.licenseStatus ?? '');
  const title = section === 'accounting' && share.action === 'dispose' ? 'Disposal details' :
    section === 'accounting' && share.action === 'books' ? 'Book figures' : titles[section];
  return createPortal(<LeadActionDialog className={section !== 'license' ? ui.partnerFinance : undefined} title={title} assetTitle={asset.title} onClose={onClose} busy={busy}
    progress={!chooseEvent && <AssetFlowProgress label="Paperwork progress" current={page} reviewed={reviewedPages}
      steps={pages.map(topic => ({id: topic.id, label: topic.id==='documents' ? 'Documents' : topic.fields[0].label}))} />}
    footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={chooseEvent && settleField ? ()=>{setSettleField('');setRecord(current=>current && {...current,answers:{...initial.current}});} : page > 0 ? () => {setError(''); setPageIndex(page-1);} : onClose}>Back</button>
      {record && (!applicable.length || (section==='license' && share.action==='renew' && !canRenew)) &&
        <button type="button" className={styles.primaryButton} onClick={onClose}>Done</button>}
      {!chooseEvent && page + 1 < pages.length && <button type="button" className={styles.primaryButton} disabled={busy} onClick={next}>Next</button>}
      {(chooseEvent ? Boolean(settleField) : page + 1 >= pages.length) && record && applicable.length > 0 && !(section==='license' && share.action==='renew' && !canRenew) && <button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void save()}>{busy && <span aria-hidden="true" className={ui.spinner} />}{busy ? 'Saving…' : 'Done'}</button>}
    </>}>
    {confirmSettlement && <SettlementConfirmation busy={busy} error={error} onClose={()=>setConfirmSettlement(false)} onConfirm={()=>void save(true)} />}
    {error && <p role="alert">{error}</p>}
    {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p> :
      <div data-finance-slide={section !== 'license' || undefined} className={ui.editor}><fieldset className={ui.fields} disabled={busy}>
        {section === 'accounting' && !applicable.length && <p>Book figures do not apply to this accounting treatment.</p>}
        {section === 'finance' && !permitted.length && <p>This action does not apply to the current finance status.</p>}
        {section === 'license' && share?.action === 'renew' && canRenew && <>
          <label className={ui.field}><span>Licence status</span><input readOnly value={record.answers.licenseStatus || 'Unknown'}/></label>
          <label className={ui.field}><span>Expiry date</span><input readOnly value={record.answers.licenseRenewalDate || 'Expiry unknown'}/></label>
        </>}
        {section === 'license' && share.action === 'renew' && !fields.some(field=>permitted.includes(field.key) && visibleQuestion(field,record.answers)) &&
          <p>Renewal applies to licensed or expired discs.</p>}
        {chooseEvent && !settleField && <>
          <button type="button" className={styles.secondaryButton} onClick={()=>setSettleField('settled')}>Record settlement</button>
          <button type="button" className={styles.secondaryButton} onClick={()=>setSettleField('released')}>Record security release</button>
        </>}
        {pages[page]?.id==='documents' && <div className={ui.wide}>
          <SharedPaperworkDocuments section={section} assetId={asset.id} assetTitle={asset.title} specialist canView
            allowDownload={canDownload} endpoint={`/api/asset-share-links/${share.token}/assets/${asset.id}/documents`}/>
        </div>}
        {visibleFields.map(field =>
          <RegisterPaperworkField disabled={field.key==='pledged' && initial.current.pledged==='Yes'} insurance={section==='insurance' ? {answers:record.answers,change} : undefined} accounting={section==='accounting' ? {answers:record.answers,change} : undefined} coverProfile={record.answers.coverProfile} pagedChoices={section !== 'license'} key={field.key} field={field} value={record.answers[field.key] ?? ''} onChange={value => change(field.key,value)} />
        )}
      </fieldset></div>}
  </LeadActionDialog>,document.body);
}
