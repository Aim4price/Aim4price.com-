'use client';
import dynamic from 'next/dynamic';
import trackingStyles from './asset-register/AssetTrackingPanel.module.css';
import {useEffect, useRef, useState} from 'react';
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
  { fixed: false, label: 'Can move', description: 'Route tracking is available.' },
  { fixed: true, label: 'Stays in one place', description: 'Keep the map pin and turn off route tracking.' },
];

export type AssetLocationValue={latitude:number|null;longitude:number|null;locationText:string|null};
export type AssetLocationUpdate={latitude:number;longitude:number;locationText:string;gpsAccuracyMeters:number|null;source:'device'|'manual'};
export type FixedLocationUpdate = {fixedLocation:boolean;lastKnownLat:number|null;lastKnownLng:number|null;lastKnownLocationText:string};
export default function AssetLocationEditor({location,onSave,siteEndpoint,showLocationSummary=true,viewMapHref,onTracking,trackingAssetId,modeAssetId,fixedLocation=false,onModeChange}:{siteEndpoint?:string;showLocationSummary?:boolean;modeAssetId?:string;fixedLocation?:boolean;onModeChange?:(item:FixedLocationUpdate)=>void;trackingAssetId?:string;onTracking?:()=>void;viewMapHref?:string;location:AssetLocationValue;onSave:(value:AssetLocationUpdate)=>Promise<void>}) {
 const [view,setView]=useState<'choice'|'manual'|'map'|'tracking'|'movement'>('choice'),[lat,setLat]=useState(String(location.latitude??'')),[lng,setLng]=useState(String(location.longitude??'')),[note,setNote]=useState(/^GPS\s+-?\d/i.test(location.locationText||'')?'':location.locationText||''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [confirmDevice,setConfirmDevice]=useState<string|null>(null);
 const movementButton = useRef<HTMLButtonElement>(null);
 const movementHeading = useRef<HTMLHeadingElement>(null);
 useEffect(() => {
   if (view === 'movement') movementHeading.current?.focus({preventScroll:true});
 }, [view, confirmDevice]);

 function returnToLocationChoices() {
   setConfirmDevice(null);
   setError('');
   setView('choice');
   requestAnimationFrame(() => movementButton.current?.focus({preventScroll:true}));
 }

 async function changeMode(fixed:boolean, confirmedDeviceId?:string) {
   if (!modeAssetId || busy) return;
   if (fixed === fixedLocation) {
     returnToLocationChoices();
     return;
   }
   setBusy(true);setError('');setSaved(false);
   try {
     const response=await fetch(`/api/asset-register/${encodeURIComponent(modeAssetId)}/tracking`, {
       method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fixedLocation:fixed,confirmedDeviceId})
     });
     const data=await response.json();
     if(response.status===409 && data.confirmDeviceId){setConfirmDevice(data.confirmDeviceId);return;}
     if(!response.ok)throw Error(data.error||'Could not update the location setting.');
     const item:FixedLocationUpdate=data.item;
     setLat(String(item.lastKnownLat??''));setLng(String(item.lastKnownLng??''));setNote(item.lastKnownLocationText||'');
     onModeChange?.(item);
     returnToLocationChoices();
     window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated'));
   }catch(e){setError(e instanceof Error?e.message:'Could not update the location setting.');}
   finally{setBusy(false);}
 }
 async function save(value:AssetLocationUpdate){setBusy(true);setError('');setSaved(false);try{await onSave(value);setLat(String(value.latitude));setLng(String(value.longitude));setSaved(true);setView('choice')}catch(e){setError(e instanceof Error?e.message:'Could not save location.')}finally{setBusy(false)}}
 function manualSave(){const a=Number(lat),b=Number(lng);if(!lat.trim()||!lng.trim()||!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>90||Math.abs(b)>180){setError('Enter valid latitude and longitude.');return}void save({latitude:a,longitude:b,locationText:note,gpsAccuracyMeters:null,source:'manual'})}
 function device(){if(!navigator.geolocation){setError('Location is unavailable on this device. Enter coordinates or choose on the map.');return}setBusy(true);setError('');navigator.geolocation.getCurrentPosition(p=>void save({latitude:p.coords.latitude,longitude:p.coords.longitude,gpsAccuracyMeters:p.coords.accuracy,source:'device',locationText:note}),()=>{setBusy(false);setError('Could not access device location. Allow location access, or enter coordinates manually.')},{enableHighAccuracy:true,timeout:15000,maximumAge:0})}
 if(view==='tracking'&&trackingAssetId)return <section className={trackingStyles.trackingView}><div className={`${mapStyles.toolbar} ${trackingStyles.backRow}`}><button type="button" onClick={()=>setView('choice')}>Back</button></div><AssetTrackingPanel assetId={trackingAssetId}/></section>;
 if (view === 'movement' && modeAssetId) {
   return <section className={editorStyles.movementPanel} data-location-view="movement">
     <h4 ref={movementHeading} tabIndex={-1}>
       {confirmDevice ? 'Stop tracking this asset?' : 'Does this asset move?'}
     </h4>
     {confirmDevice ? <div className={editorStyles.confirm} role="group" aria-label="Confirm stopping tracking">
       <p>The paired phone will be disconnected. The current map pin and recorded routes will be kept.</p>
       <div className={editorStyles.movementActions}>
         <button type="button" disabled={busy} onClick={() => {setConfirmDevice(null);setError('');}}>Cancel</button>
         <button type="button" disabled={busy} onClick={() => void changeMode(true, confirmDevice)}>Stop tracking and use fixed location</button>
       </div>
     </div> : <>
       <div className={editorStyles.movementOptions} role="group" aria-label="Asset movement">
         {movementOptions.map(option => <button key={option.label} type="button" aria-pressed={fixedLocation === option.fixed}
           disabled={busy} onClick={() => void changeMode(option.fixed)}>
           <strong>{option.label}</strong><small>{option.description}</small>
         </button>)}
       </div>
       <div className={editorStyles.movementActions}>
         <button type="button" disabled={busy} onClick={returnToLocationChoices}>Back</button>
       </div>
     </>}
     {busy && <p role="status">Saving movement setting…</p>}
     {error && <p role="alert" className={styles.assetSettingsError}>{error}</p>}
   </section>;
 }
 return <section data-location-view={view} className={`${styles.assetSettingsSection} ${styles.assetSettingsLocationSection} ${editorStyles.editor}`}>
 {view==='choice'?<>{showLocationSummary && <div className={styles.assetSettingsLocationCurrent}><div className={styles.assetSettingsLocationCurrentMain}><AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/><div><strong>{note||'Asset location'}</strong><p>{lat&&lng?`${lat}, ${lng}`:'No location saved yet.'}</p></div>{lat&&lng&&<a className={styles.assetSettingsMapLink} href={viewMapHref||`https://www.google.com/maps?q=${encodeURIComponent(lat+','+lng)}`} target={viewMapHref?undefined:"_blank"} rel="noreferrer">{viewMapHref?'View on asset map':'View map'}</a>}</div></div>}
 <div data-movement-menu={modeAssetId ? true : undefined} className={`${styles.assetSettingsLocationChoiceGrid} ${advancedStyles.locationChoices} ${trackingAssetId?trackingStyles.locationChoices:""}`}>
 {siteEndpoint && <AssetUsualSiteControl endpoint={siteEndpoint} fixedLocation={fixedLocation} pin={[location.latitude,location.longitude,location.locationText].join(',')} />}
 {[['device','Use device location','Use your current GPS position.'],['map','Choose on map','Pin the asset’s location.'],['manual','Enter coordinates','Type latitude and longitude.']].map(([mode,label,description])=><button type="button" className={styles.assetSettingsOptionButton} disabled={busy} data-location-action={mode} key={mode} onClick={()=>{setError('');if(mode==='device')device();else setView(mode as 'manual'|'map')}}><AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/><span><strong>{busy&&mode==='device'?'Getting location…':label}</strong><small>{description}</small></span></button>)}{!fixedLocation && (onTracking || trackingAssetId) && <button type="button" className={styles.assetSettingsOptionButton} disabled={busy} data-location-action="tracking" onClick={()=>{setError('');if(onTracking)onTracking();else setView('tracking')}}><svg className={styles.assetSettingsOptionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 5h4M11 18h2"/><circle cx="12" cy="11" r="2.5"/></svg><span><strong>Tracking device</strong><small>Set up asset tracking.</small></span></button>}
 {modeAssetId && <button ref={movementButton} type="button" className={styles.assetSettingsOptionButton}
   data-location-action="movement" disabled={busy} onClick={() => {setError('');setSaved(false);setView('movement');}}>
   <svg className={styles.assetSettingsOptionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
     <path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>
   </svg>
   <span><strong>Asset movement</strong><small>{fixedLocation ? 'Stays in one place' : 'This asset can move'}</small></span>
 </button>}
 </div></>:<><div className={mapStyles.toolbar}><button type="button" disabled={busy} onClick={()=>setView('choice')}>Back</button><span>{view==='map'?'Choose the asset’s position':'Enter the asset’s coordinates'}</span></div>
 {view==='map'&&<AssetLocationPickerMap latitude={lat} longitude={lng} onChange={(a,b)=>{setLat(a);setLng(b);setSaved(false);}}/>}
 <div className={styles.assetSettingsStaticGrid}><label className={styles.assetSettingsField}><span>Latitude</span><input value={lat} inputMode="decimal" onChange={e=>{setLat(e.target.value);setSaved(false)}} onPaste={e=>{const pair=e.clipboardData.getData('text').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(pair){e.preventDefault();setLat(pair[1]);setLng(pair[2])}}} placeholder="-33.924869"/></label><label className={styles.assetSettingsField}><span>Longitude</span><input value={lng} inputMode="decimal" onChange={e=>{setLng(e.target.value);setSaved(false)}} placeholder="18.424055"/></label></div>
 <label className={styles.assetSettingsField}><span>Optional location note</span><textarea rows={2} maxLength={180} value={note} onChange={e=>{setNote(e.target.value);setSaved(false)}} placeholder="Example: Main shed, north camp, client yard"/></label>
 <div className={styles.assetSettingsActions}><button className={styles.primaryButton} type="button" disabled={busy} onClick={manualSave}>{busy?'Saving…':'Save location'}</button></div></>}
 {error&&<p role="alert" className={styles.assetSettingsError}>{error}</p>}{saved&&<p role="status" className={styles.assetSettingsLocationSuccess}>Location saved to the asset.</p>}
 </section>;
}


