'use client';

import {useState} from 'react';
import {createPortal} from './WebsitePortal';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import AssetLocationPickerMap from './AssetLocationPickerMap';
import {formatSitePin, isNoBase, noUsualBase, questionForSite, splitSite} from '../lib/asset-site';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import form from './AssetDetailChoiceField.module.css';

export type SiteChoices = {
  assetSite?: string; savedSite?: string; siteFixed?: string; siteProfile?: string; siteAllowsNoBase?: string;
};
type Props = {
  context:SiteChoices; value:string; target:'asset'|'insurance'; allowAssetUpdate?:boolean;
  onClose:()=>void; onSave:(site:string,alsoSave:boolean)=>void | Promise<void>;
};
type Step = 'choices'|'base'|'pin'|'manual'|'map'|'none'|'clear';

export default function AssetSitePicker({context,value,target,allowAssetUpdate,onClose,onSave}:Props) {
  const {assetSite='',savedSite='',siteProfile='',siteFixed,siteAllowsNoBase} = context;
  const fixed = siteFixed === 'yes';
  const title = questionForSite(siteProfile);
  const [step,setStep] = useState<Step>('choices');
  const [draft,setDraft] = useState(()=>splitSite(value));
  const [alsoSave,setAlsoSave] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const options = [
    ...(target === 'insurance' && assetSite && (!isNoBase(assetSite) || siteAllowsNoBase !== 'no') ? [{value:'base' as const,label:'Use asset location'}] : []),
    ...(savedSite && (target === 'asset' || savedSite !== assetSite) ? [{value:'pin' as const,label:fixed?'Use fixed location':'Use saved map position'}] : []),
    {value:'manual' as const,label:'Enter a site or address'},
    {value:'map' as const,label:'Choose on map'},
    ...(siteAllowsNoBase !== 'no' ? [{value:'none' as const,label:noUsualBase}] : []),
    ...((target==='asset' ? assetSite : value) ? [{value:'clear' as const,label:target==='asset'?'Clear usual location':'Clear policy location'}] : []),
  ];
  const captions:Partial<Record<Step,string>> = {
    base:'Use the usual location saved on the asset', pin:'Use the position already on the map',
    manual:'Enter a farm, premises or street address', map:'Pin the insured site on the map',
    none:'This asset has no regular base', clear:'Remove the location from this insurance record',
  };
  function choose(next:Step) {
    setStep(next); setError('');
    setAlsoSave(false);
    const current = splitSite(value);
    if (next === 'map' && !current.latitude) {
      const base = splitSite(assetSite);
      const initial = base.latitude ? base : splitSite(savedSite);
      setDraft({...initial,label:current.label || initial.label});
    } else setDraft(current);
  }

  const selected = step==='pin' ? savedSite : step==='base' ? assetSite : step==='none' ? noUsualBase :
    step==='map' ? formatSitePin(draft.label,draft.latitude,draft.longitude) : step==='manual' ? draft.label.trim() : '';
  const useExistingFixed = fixed && step==='pin';
  async function save() {
    if (busy || (!selected && step!=='clear')) return;
    setError('');setBusy(true);
    try {
      await onSave(target==='asset' && useExistingFixed ? '' : selected, alsoSave);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this location.');
    } finally {setBusy(false);}
  }

  if (step==='choices') return <AssetChoiceDialog singleLine wrapDescriptions={target==='insurance'} title={title}
    subtitle={target==='insurance' ? 'Choose the usual location to record for insurance.' : undefined} value=""
    options={target==='insurance' ? options.map(option=>({...option,description:captions[option.value]})) : options}
    onClose={onClose} onBack={onClose} onSelect={choose}/>;
  return createPortal(<LeadActionDialog title={title} assetTitle={target==='insurance' ? captions[step] || '' : ''} className={form.dialog} busy={busy}
    onClose={onClose} closeLabel="Close location choice" footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>setStep('choices')}>Back</button>
      <button type="button" className={styles.primaryButton} disabled={busy || (!selected && step!=='clear')} onClick={()=>void save()}>
        {busy?'Saving…':step==='clear'?'Clear location':target==='asset'?'Save location':'Use location'}
      </button>
    </>}>
    <div className={ui.siteEntry}>
      {step==='map' && <AssetLocationPickerMap latitude={draft.latitude} longitude={draft.longitude}
        onChange={(latitude,longitude)=>setDraft(current=>({...current,latitude,longitude}))}/>}
      {(step==='manual' || step==='map') ? <label className={styles.field}>
        <span>{step==='manual'?'Site or address':'Site name (optional)'}</span>
        <input autoFocus={step==='manual'} value={draft.label} maxLength={step==='map'?1900:2000}
          onChange={event=>setDraft({...draft,label:event.target.value})}/>
      </label> : <p>{step==='clear' ? (target==='asset'?'Clear the saved usual location?':'Clear the confirmed policy location?') : selected}</p>}
      {target==='insurance' && allowAssetUpdate && selected && selected!==assetSite && !useExistingFixed &&
        <label className={`${ui.financeOption} ${ui.paperworkCard}`} data-state={alsoSave ? 'complete' : 'ready'}><input type="checkbox" checked={alsoSave} onChange={e=>setAlsoSave(e.target.checked)}/>
          <span><strong>Also save to asset</strong><small>Use as its usual location</small></span></label>}
      {error && <p role="alert">{error}</p>}
    </div>
  </LeadActionDialog>,document.body);
}
