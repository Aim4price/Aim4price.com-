'use client';
import dynamic from 'next/dynamic';
import trackingStyles from './asset-register/AssetTrackingPanel.module.css';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from './WebsitePortal';
import type {AssetMovementSetting} from '../lib/asset-tracking';
import AssetUsualSiteControl from './AssetUsualSiteControl';
import AssetLocationPickerMap from './AssetLocationPickerMap';
import editorStyles from './AssetLocationEditor.module.css';
import mapStyles from './AssetLocationPickerMap.module.css';
import AssetActionIcon from './asset-register/AssetActionIcon';
import advancedStyles from './asset-register/AdvancedSettings.module.css';
import styles from '../app/asset-register/page.module.css';
// Shared location dialogs do not need the owner-only tracking and QR-code bundle.
const AssetTrackingPanel = dynamic(() => import('./asset-register/AssetTrackingPanel'), {
 loading: () => <p role="status">Loading tracking device…</p>,
});
const movementOptions = [
  { fixed: false, label: 'Yes, it can move', description: 'Track its route.' },
  { fixed: true, label: 'No, it stays put', description: 'Fixed pin, tracking off.' },
];

export type AssetLocationValue={latitude:number|null;longitude:number|null;locationText:string|null};
export type AssetLocationUpdate={latitude:number;longitude:number;locationText:string;gpsAccuracyMeters:number|null;source:'device'|'manual'};
export type FixedLocationUpdate = {fixedLocation:boolean;lastKnownLat:number|null;lastKnownLng:number|null;lastKnownLocationText:string};
type LocationView = 'choice' | 'methods' | 'manual' | 'map' | 'tracking' | 'movement';
type LocationEditorProps = {
  location: AssetLocationValue;
  onSave: (value: AssetLocationUpdate) => Promise<void>;
  siteEndpoint?: string;
  showLocationSummary?: boolean;
  viewMapHref?: string;
  onTracking?: () => void;
  trackingAssetId?: string;
  modeAssetId?: string;
  fixedLocation?: boolean;
  onModeChange?: (item: FixedLocationUpdate) => void;
  statusHost?: HTMLSpanElement | null;
};
export default function AssetLocationEditor({location, onSave, siteEndpoint, showLocationSummary = true, viewMapHref,
  onTracking, trackingAssetId, modeAssetId, fixedLocation = false, onModeChange, statusHost}: LocationEditorProps) {
 const [view, setView] = useState<LocationView>('choice');
 const [lat, setLat] = useState(String(location.latitude ?? ''));
 const [lng, setLng] = useState(String(location.longitude ?? ''));
 const [note, setNote] = useState(/^GPS\s+-?\d/i.test(location.locationText || '') ? '' : location.locationText || '');
 const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
 const [setting, setSetting] = useState<AssetMovementSetting | null>(null);
 const [loadError, setLoadError] = useState(false), [retry, setRetry] = useState(0);
 const [confirmDevice, setConfirmDevice] = useState<string | null>(null);
 const firstAction = useRef<HTMLButtonElement>(null), movementButton = useRef<HTMLButtonElement>(null);
 const heading = useRef<HTMLHeadingElement>(null);
 const endpoint = modeAssetId ? `/api/asset-register/${encodeURIComponent(modeAssetId)}/tracking` : '';
 const fixed = setting?.fixedLocation ?? fixedLocation;
 const hasMenu = Boolean(siteEndpoint || modeAssetId || onTracking || trackingAssetId);
 let screen: LocationView | 'loading' = view;
 if (endpoint && !setting) screen = 'loading';
 else if (view === 'choice' && endpoint && !setting?.confirmed) screen = 'movement';
 else if (view === 'choice' && !hasMenu) screen = 'methods';

 useEffect(() => {
   if (!endpoint) return;
   const controller = new AbortController();
   setSetting(null);
   setLoadError(false);
   async function loadMovement() {
     try {
       const response = await fetch(`${endpoint}?view=movement`, {signal: controller.signal, cache:'no-store'});
       if (!response.ok) throw Error();
       const result: AssetMovementSetting = await response.json();
       if (typeof result.confirmed !== 'boolean' || typeof result.fixedLocation !== 'boolean' || typeof result.hasTracker !== 'boolean') throw Error();
       if (!controller.signal.aborted) setSetting(result);
     } catch {
       if (!controller.signal.aborted) setLoadError(true);
     }
   }
   void loadMovement();
   return () => controller.abort();
 }, [endpoint, retry]);

 useEffect(() => {
   if (screen === 'movement' || screen === 'methods') heading.current?.focus({preventScroll:true});
 }, [screen, confirmDevice]);

 function navigate(next: LocationView) {
   setError('');
   setSaved(false);
   setView(next);
 }
 function returnToChoices(focusChange = false) {
   setConfirmDevice(null);
   navigate('choice');
   requestAnimationFrame(() => (focusChange ? movementButton.current : firstAction.current)?.focus({preventScroll:true}));
 }

 async function changeMode(nextFixed: boolean, confirmedDeviceId?: string) {
   if (!endpoint || !setting || busy) return;
   if (setting.confirmed && fixed === nextFixed) {
     returnToChoices(true);
     return;
   }
   setBusy(true);
   setError('');
   try {
     const response = await fetch(endpoint, {
       method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({fixedLocation:nextFixed, confirmedDeviceId})
     });
     const data = await response.json();
     if (response.status === 409 && data.confirmDeviceId) { setConfirmDevice(data.confirmDeviceId); return; }
     if (!response.ok) throw Error(data.error || 'Could not update the movement setting.');
     const item: FixedLocationUpdate = data.item;
     setSetting({fixedLocation:item.fixedLocation, confirmed:true, hasTracker:false});
     setLat(String(item.lastKnownLat ?? '')); setLng(String(item.lastKnownLng ?? '')); setNote(item.lastKnownLocationText || '');
     onModeChange?.(item);
     returnToChoices();
     window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated'));
   } catch (cause) {
     setError(cause instanceof Error ? cause.message : 'Could not update the movement setting.');
   } finally { setBusy(false); }
 }
 async function save(value:AssetLocationUpdate){setBusy(true);setError('');setSaved(false);try{await onSave(value);setLat(String(value.latitude));setLng(String(value.longitude));setSaved(true);setView('choice')}catch(e){setError(e instanceof Error?e.message:'Could not save location.')}finally{setBusy(false)}}
 function manualSave(){const a=Number(lat),b=Number(lng);if(!lat.trim()||!lng.trim()||!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>90||Math.abs(b)>180){setError('Enter valid latitude and longitude.');return}void save({latitude:a,longitude:b,locationText:note,gpsAccuracyMeters:null,source:'manual'})}
 function device(){if(!navigator.geolocation){setError('Location is unavailable on this device. Enter coordinates or choose on the map.');return}setBusy(true);setError('');navigator.geolocation.getCurrentPosition(p=>void save({latitude:p.coords.latitude,longitude:p.coords.longitude,gpsAccuracyMeters:p.coords.accuracy,source:'device',locationText:note}),()=>{setBusy(false);setError('Could not access device location. Allow location access, or enter coordinates manually.')},{enableHighAccuracy:true,timeout:15000,maximumAge:0})}
 if(screen==='tracking'&&trackingAssetId)return <section className={trackingStyles.trackingView}><div className={`${mapStyles.toolbar} ${trackingStyles.backRow}`}><button type="button" onClick={()=>setView('choice')}>Back</button></div><AssetTrackingPanel assetId={trackingAssetId}/></section>;
 if (screen === 'loading') return <section className={editorStyles.movementPanel}>
   {loadError ? <><p role="alert">Could not load the movement setting.</p><div className={editorStyles.movementActions}>
     <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button>
   </div></> : <p role="status">Loading location settings…</p>}
 </section>;
 if (screen === 'movement') {
   return <section className={editorStyles.movementPanel} data-location-view="movement">
     <h4 ref={heading} tabIndex={-1}>
       {confirmDevice ? 'Stop tracking this asset?' : 'Can this asset move?'}
     </h4>
     {confirmDevice ? <div className={editorStyles.confirm} role="group" aria-label="Confirm stopping tracking">
       <p>The paired phone will be disconnected. The current map pin and recorded routes will be kept.</p>
       <div className={editorStyles.movementActions}>
         <button type="button" disabled={busy} onClick={() => {setConfirmDevice(null);setError('');}}>Cancel</button>
         <button type="button" disabled={busy} onClick={() => void changeMode(true, confirmDevice)}>Stop tracking and use fixed location</button>
       </div>
     </div> : <>
       <div className={editorStyles.movementOptions} role="group" aria-label="Asset movement">
         {movementOptions.map(option => <button key={option.label} type="button" aria-pressed={setting?.confirmed ? fixed === option.fixed : undefined}
           disabled={busy} onClick={() => void changeMode(option.fixed)}>
           <svg viewBox="0 0 24 24" aria-hidden="true" className={editorStyles.radioIcon}>
             <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7"/>
             {setting?.confirmed && fixed === option.fixed && <circle cx="12" cy="12" r="4.5" fill="currentColor"/>}
           </svg>
           <span><strong>{option.label}</strong><small>{option.description}</small></span>
         </button>)}
       </div>
       {setting?.confirmed && <div className={editorStyles.movementActions}>
         <button type="button" disabled={busy} onClick={() => returnToChoices(true)}>Back</button>
       </div>}
     </>}
     {busy && <p role="status">Saving movement setting…</p>}
     {error && <p role="alert" className={styles.assetSettingsError}>{error}</p>}
   </section>;
 }
 const pinLabel = fixed ? (lat && lng ? 'Edit fixed location' : 'Set fixed location') : 'Current location';
 const movementStatus = endpoint && setting?.confirmed && screen === 'choice' && <span className={editorStyles.movementStatus}>
   <span>{fixed ? 'Fixed location' : 'Can move'}</span><span aria-hidden="true"> · </span>
   <button ref={movementButton} type="button" aria-label="Change asset movement" onClick={() => navigate('movement')}>Change</button>
 </span>;
 const gridClass = `${styles.assetSettingsLocationChoiceGrid} ${advancedStyles.locationChoices} ${editorStyles.choiceGrid}`;
 return <section data-location-view={!hasMenu && screen === 'methods' ? 'choice' : screen} className={`${styles.assetSettingsSection} ${styles.assetSettingsLocationSection} ${editorStyles.editor}`}>
 {movementStatus && (statusHost ? createPortal(movementStatus, statusHost) : movementStatus)}
 {screen==='choice' || screen==='methods' ? <>
 {showLocationSummary && (screen === 'choice' || !hasMenu) && <div className={styles.assetSettingsLocationCurrent}><div className={styles.assetSettingsLocationCurrentMain}><AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/><div><strong>{note||'Asset location'}</strong><p>{lat&&lng?`${lat}, ${lng}`:'No location saved yet.'}</p></div>{lat&&lng&&<a className={styles.assetSettingsMapLink} href={viewMapHref||`https://www.google.com/maps?q=${encodeURIComponent(lat+','+lng)}`} target={viewMapHref?undefined:"_blank"} rel="noreferrer">{viewMapHref?'View on asset map':'View map'}</a>}</div></div>}
 {screen === 'choice' ? <div data-movement-menu className={gridClass}>
   <button ref={firstAction} type="button" className={styles.assetSettingsOptionButton} data-location-action="position" onClick={() => navigate('methods')}>
     <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>
     <span><strong>{pinLabel}</strong><small>{fixed ? 'Set its map pin.' : 'Update its map pin.'}</small></span>
   </button>
   {siteEndpoint && <AssetUsualSiteControl endpoint={siteEndpoint} fixedLocation={fixed} pin={[location.latitude,location.longitude,location.locationText].join(',')}/>}
   {!fixed && (onTracking || trackingAssetId) && <button type="button" className={styles.assetSettingsOptionButton} data-location-action="tracking"
     onClick={() => onTracking ? onTracking() : navigate('tracking')}>
     <svg className={styles.assetSettingsOptionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
       <rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 5h4M11 18h2"/><circle cx="12" cy="11" r="2.5"/>
     </svg>
     <span><strong>{setting?.hasTracker ? 'Manage tracking' : 'Set up tracking'}</strong>
       <small>{setting?.hasTracker ? 'View paired tracker.' : 'Connect a tracker.'}</small></span>
   </button>}
 </div> : <>
   {hasMenu && <div className={mapStyles.toolbar}>
     <button type="button" disabled={busy} onClick={() => returnToChoices()}>Back</button><h4 ref={heading} tabIndex={-1}>{pinLabel}</h4>
   </div>}
   <div data-movement-menu={hasMenu || undefined} className={gridClass}>
     {([['device','Use device location','Use this device’s GPS.'],['map','Choose on map','Drop a pin.'],['manual','Enter coordinates','Latitude & longitude.']] as const).map(([method,label,description]) =>
       <button type="button" className={styles.assetSettingsOptionButton} disabled={busy} data-location-action={method} key={method}
         onClick={() => { if (method === 'device') {setError('');setSaved(false);device();} else navigate(method); }}>
         <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>
         <span><strong>{busy && method === 'device' ? 'Getting location…' : label}</strong><small>{description}</small></span>
       </button>)}
   </div>
 </>}
 </> : <><div className={mapStyles.toolbar}><button type="button" disabled={busy} onClick={() => navigate('methods')}>Back</button><span>{view==='map'?'Choose the asset’s position':'Enter the asset’s coordinates'}</span></div>
 {view==='map'&&<AssetLocationPickerMap latitude={lat} longitude={lng} onChange={(a,b)=>{setLat(a);setLng(b);setSaved(false);}}/>}
 <div className={styles.assetSettingsStaticGrid}><label className={styles.assetSettingsField}><span>Latitude</span><input value={lat} inputMode="decimal" onChange={e=>{setLat(e.target.value);setSaved(false)}} onPaste={e=>{const pair=e.clipboardData.getData('text').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(pair){e.preventDefault();setLat(pair[1]);setLng(pair[2])}}} placeholder="-33.924869"/></label><label className={styles.assetSettingsField}><span>Longitude</span><input value={lng} inputMode="decimal" onChange={e=>{setLng(e.target.value);setSaved(false)}} placeholder="18.424055"/></label></div>
 <label className={styles.assetSettingsField}><span>Optional location note</span><textarea rows={2} maxLength={180} value={note} onChange={e=>{setNote(e.target.value);setSaved(false)}} placeholder="Example: Main shed, north camp, client yard"/></label>
 <div className={styles.assetSettingsActions}><button className={styles.primaryButton} type="button" disabled={busy} data-keyboard-action onClick={manualSave}>{busy?'Saving…':'Save location'}</button></div></>}
 {error&&<p role="alert" className={styles.assetSettingsError}>{error}</p>}{saved&&<p role="status" className={styles.assetSettingsLocationSuccess}>Location saved to the asset.</p>}
 </section>;
}


