'use client';

import {useEffect,useState} from 'react';
import AssetSitePicker, {type SiteChoices} from './AssetSitePicker';
import AssetActionIcon from './asset-register/AssetActionIcon';
import styles from '../app/asset-register/page.module.css';

export default function AssetUsualSiteControl({endpoint,fixedLocation,pin}:{
  endpoint:string; fixedLocation:boolean; pin:string;
}) {
  const [context,setContext]=useState<SiteChoices|null>(null);
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setContext(null);setError('');
    void fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async res=>{
      if (!res.ok) throw Error('Could not load the usual location.');
      const result=await res.json();
      if (!controller.signal.aborted) setContext(result);
    }).catch(cause=>{if (!controller.signal.aborted) setError(cause.message);});
    return ()=>controller.abort();
  },[endpoint,fixedLocation,pin,retry]);
  const fixed = context?.siteFixed==='yes';
  const site = context?.assetSite || (fixed && context?.savedSite) || '';
  return <>
    <button type="button" className={styles.assetSettingsOptionButton} data-location-action="base"
      disabled={!context && !error} onClick={()=>error ? setRetry(n=>n+1) : setOpen(true)}>
      <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>
      <span>
        <strong>{fixedLocation ? 'Assign to a site' : 'Set usual site'}</strong>
        <small data-saved-site={site && !error ? true : undefined} title={error ? undefined : site || undefined}>
          {error ? 'Retry loading site' : !context ? 'Loading…' : site || (fixedLocation ? 'Select a site.' : 'Choose its base.')}
        </small>
      </span>
    </button>
    {notice && <p role="status">{notice}</p>}
    {open && context && <AssetSitePicker context={context} target="asset" value={site} onClose={()=>setOpen(false)}
      onSave={async value=>{
        const response=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({expected:context.assetSite,site:value})});
        const data=await response.json();
        if (!response.ok) {
          if (response.status===409) {setNotice(data.error || 'Location changed. Review the latest site.');setOpen(false);setRetry(n=>n+1);}
          throw Error(data.error || 'Could not save the usual location.');
        }
        setContext(data);
        setNotice('Location saved.');
      }}/>}
  </>;
}
