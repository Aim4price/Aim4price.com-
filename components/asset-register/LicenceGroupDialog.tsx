'use client';
import {useEffect, useId, useMemo, useState} from 'react';
import {OutsideShareDialog} from '../leads/SharedAssetExport';
import LeadActionDialog from '../leads/LeadActionDialog';
import SharedEnquiryAccess from '../SharedEnquiryAccess';
import {savedDetail} from '../../lib/asset-display-details';
import type {ExternalShareFileRequest} from '../../lib/external-file-share';
import type {ExternalAssetShareItem} from '../../lib/asset-external-share';
import type {ReportRow} from '../../lib/register-audience-report';
import type {WorkspaceAsset} from './SharedRegisterWorkspace';
import {useLeadDialog} from '../leads/useLeadDialog';
import {DownloadIcon} from './AssetActionIcon';
import registerStyles from '../../app/asset-register/page.module.css';
import accountStyles from '../../app/account/page.module.css';
import styles from './AssetGroupManagerModal.module.css';
import registerActions from './RegisterActionButton.module.css';


type Preview = {name:string; version:string; entries:{row:ReportRow; photos:string[]}[]};

type Selection = {key:string; members:{id:string; token:string}[]};
function request(selection:Selection, action:'preview'|'check'|'pdf', version?:string): ExternalShareFileRequest {
  return {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...selection,action,version}),
  };
}

function GroupManageMenu({name, count, scope, selection, fileName, endpoint, subject, onClose}:{
  name:string; count:string; scope?:string; selection:Selection; fileName:string; endpoint:string; subject:string; onClose:()=>void;
}) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useLeadDialog(onClose, busy);
  async function download() {
    if (busy || !selection.members.length) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(endpoint,request(selection,'pdf'));
      if (!response.ok) throw Error();
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a'); a.href=url; a.download=fileName; a.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch {setError('Could not download the group report. Check your access and try again.');}
    finally {setBusy(false);}
  }

  return (
    <div className={`${registerStyles.modalOverlay} ${styles.accountBackdrop}`} data-website-overlay role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className={registerStyles.modalBackdrop} data-website-overlay onClick={() => { if (!busy) onClose(); }} />
      <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`${styles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${styles.manageModal}`}>
        <header className={`${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${styles.manageHeader}`} data-download-header="true">
          <div className={registerStyles.modalHeaderText}>
            <h3 id={titleId}>{name}</h3>
            <p>{count}</p>
            {scope && <p>{scope}</p>}
          </div>
          <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
            aria-label="Close group manager" data-modal-close="true" onClick={onClose} disabled={busy}>×</button>
        </header>
        <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${styles.manageMenuBody}`} data-download-body="true">
          <div className={`${registerStyles.optionsContent} ${styles.manageMenuContent}`} data-download-body="true">
            <div className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${styles.manageMenuGrid} ${registerActions.menu}`} data-download-grid="true">
              <button type="button" className={`${registerStyles.optionActionButton} ${styles.manageMenuAction}`}
                data-download-option="true" disabled={busy || !selection.members.length} onClick={download}>
                <i className={`${styles.manageMenuIconTile} ${styles.manageMenuReportIcon}`} aria-hidden="true">
                  <DownloadIcon className={styles.manageMenuIconGlyph} />
                </i>
                <span>
                  <strong>{busy ? 'Downloading…' : 'Download group report'}</strong>
                  <small className={styles.menuOptionSubtitle}>{subject} details for this group · PDF</small>
                </span>
              </button>
            </div>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>
      </section>
    </div>
  );
}

export default function LicenceGroupDialog({action, members, finance=false, guestReturnTo, onClose}:{
  action:'share'|'manage'; members:WorkspaceAsset[]; finance?:boolean; guestReturnTo?:string; onClose:()=>void;
}) {
  const endpoint=finance ? '/api/received-register/finance-group' : '/api/received-register/licence-group';
  const subject=finance ? 'Finance' : 'Licence';
  const group = members[0].group!;
  const selection = useMemo(() => ({
    key:group.key,
    members:members.flatMap(asset=>{
      const token=finance ? asset.financeExportToken : asset.licenceExportToken;
      return token ? [{id:asset.id,token}] : [];
    }),
  }), [group.key,members,finance]);
  const allowedCount = selection.members.length;
  const [preview,setPreview] = useState<Preview>();
  const [attempt,setAttempt] = useState(0);
  const [error,setError] = useState('');
  const scope = allowedCount < members.length
    ? `${allowedCount} of ${members.length} assets have download permission.`
    : undefined;
  const count = `${members.length} grouped ${members.length === 1 ? 'asset' : 'assets'}`;
  useEffect(()=>{
    if (action !== 'share' || guestReturnTo || !allowedCount) return;
    const controller = new AbortController();
    setError('');
    setPreview(undefined);
    async function loadPreview() {
      try {
        const response = await fetch(endpoint,{...request(selection,'preview'),signal:controller.signal});
        if (!response.ok) throw Error();
        const result:Preview = await response.json();
        if (!controller.signal.aborted) setPreview(result);
      } catch {
        if (!controller.signal.aborted) setError('Could not open the shared group. Check that you still have download access.');
      }
    }
    void loadPreview();
    return ()=>controller.abort();
  },[action,selection,allowedCount,guestReturnTo,attempt,endpoint]);

  const fileName = (preview?.name || group.name).replace(/[\\/:*?"<>|]/g,'-')+' - '+subject.toLowerCase()+' report.pdf';
  if (action === 'share' && preview) {
    const assets:ExternalAssetShareItem[] = preview.entries.map(({row,photos})=>({
      title:String(row.Asset),photoUrls:photos,publicUrl:null,serialNumber:savedDetail(row['Serial / VIN']),
      yearModel:null,usage:'',condition:'',
      replacementPriceExVat:null,valueExVat:null,
    }));
    const heading = ['AIM4PRICE ASSET DETAILS', preview.name, `${assets.length} ${assets.length === 1 ? 'asset' : 'assets'}`].join('\n');
    const message = [heading,
      ...preview.entries.map(({row},i)=>[`${i+1}. ${row.Asset}`,...Object.entries(row)
        .filter(([key,value])=>key!=='Asset' && (key==='Status' || savedDetail(value)))
        .map(([key,value])=>`${key}: ${value}`)].join('\n')), 'Shared from Aim4price.'].join('\n\n').trim();
    return <OutsideShareDialog title={preview.name} photos={[]} availabilityUrl={endpoint} onClose={onClose} group={{
      assets,message,scopeLabel:scope,check:request(selection,'check',preview.version),
      report:{id:subject.toLowerCase()+'-group-report',kind:'report',label:'Group '+subject.toLowerCase()+' report',description:subject+' details for the selected group',
        fileName,url:endpoint,request:request(selection,'pdf',preview.version),contentType:'application/pdf'},
    }}/>;
  }
  if (action === 'manage' && !guestReturnTo) {
    return <GroupManageMenu endpoint={endpoint} subject={subject} name={group.name} count={count} scope={scope} selection={selection} fileName={fileName} onClose={onClose} />;
  }
  return <LeadActionDialog title={action==='manage' ? group.name : 'Share outside Aim4price'} assetTitle={action==='manage' ? count : group.name}
    assetSubtitle={guestReturnTo ? undefined : scope} onClose={onClose}>
    {guestReturnTo ? <SharedEnquiryAccess returnTo={guestReturnTo} access="sign-in" embedded/>
      : !error && <p role="status">Loading shared assets…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry</button></p>}
  </LeadActionDialog>;
}
