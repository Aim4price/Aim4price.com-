'use client';
import {useEffect, useMemo, useState} from 'react';
import {OutsideShareDialog} from '../leads/SharedAssetExport';
import LeadActionDialog from '../leads/LeadActionDialog';
import SharedEnquiryAccess from '../SharedEnquiryAccess';
import {savedDetail} from '../../lib/asset-display-details';
import type {ExternalShareFileRequest} from '../../lib/external-file-share';
import type {ExternalAssetShareItem} from '../../lib/asset-external-share';
import type {ReportRow} from '../../lib/register-audience-report';
import type {WorkspaceAsset} from './SharedRegisterWorkspace';
import styles from '../../app/asset-register/page.module.css';

const endpoint = '/api/received-register/licence-group';
type Preview = {name:string; version:string; entries:{row:ReportRow; photos:string[]}[]};

type Selection = {key:string; members:{id:string; token:string}[]};
function request(selection:Selection, action:'preview'|'check'|'pdf', version?:string): ExternalShareFileRequest {
  return {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...selection,action,version}),
  };
}

export default function LicenceGroupDialog({action, members, guestReturnTo, onClose}:{
  action:'share'|'manage'; members:WorkspaceAsset[]; guestReturnTo?:string; onClose:()=>void;
}) {
  const group = members[0].group!;
  const selection = useMemo(() => ({
    key:group.key,
    members:members.flatMap(asset => asset.licenceExportToken ? [{id:asset.id,token:asset.licenceExportToken}] : []),
  }), [group.key,members]);
  const allowedCount = selection.members.length;
  const [preview,setPreview] = useState<Preview>();
  const [attempt,setAttempt] = useState(0);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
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
  },[action,selection,allowedCount,guestReturnTo,attempt]);

  const fileName = (preview?.name || group.name).replace(/[\\/:*?"<>|]/g,'-')+' - licence report.pdf';
  async function download() {
    if (busy) return;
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
      report:{id:'licence-group-report',kind:'report',label:'Group licence report',description:'Licence details for the selected group',
        fileName,url:endpoint,request:request(selection,'pdf',preview.version),contentType:'application/pdf'},
    }}/>;
  }
  return <LeadActionDialog title={action==='manage' ? group.name : 'Share outside Aim4price'} assetTitle={action==='manage' ? count : group.name}
    assetSubtitle={guestReturnTo ? undefined : scope} onClose={onClose} busy={busy}>
    {guestReturnTo ? <SharedEnquiryAccess returnTo={guestReturnTo} access="sign-in" embedded/>
      : action==='manage' ? <button type="button" className={styles.assetReportOptionButton} disabled={busy || !allowedCount} onClick={()=>void download()}>
          <span><strong>{busy ? 'Downloading…' : 'Download group report'}</strong><small>Licence details for this group · PDF</small></span>
        </button>
      : !error && <p role="status">Loading shared assets…</p>}
    {error && <p role="alert">{error} {action==='share' && <button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry</button>}</p>}
  </LeadActionDialog>;
}
