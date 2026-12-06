/* Real shared settings with fixture APIs; no production access or writes. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),puppeteer=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),fixture=path.join(root,'app/business/shared-settings-validation');
async function main(){let server,browser;try{
 await fs.mkdir(fixture);await fs.writeFile(path.join(fixture,'page.tsx'),`'use client';
import {useState} from 'react';
import Work from '../../../components/leads/SharedAssetWorkDialog';
import Location from '../../../components/leads/SharedAssetLocationDialog';
import PartnerFinance from '../../../components/RegisterPaperworkDialog';
import OwnerPaperwork from '../../../components/AssetPaperworkFields';
function OwnerFinance(){
  const [saving,setSaving]=useState(false);
  return <OwnerPaperwork {...{assetStatusEditView:'finance',isSavingAssetStatus:saving,
    assetStatusDraft:{financeStatus:'paid',financeType:'asset_specific',financeNote:''},
    ownerPaperwork:{assetId:'owner-paid',assetSavePending:true,setSaving,
      onSaved:(_item:unknown,securityOnly:boolean)=>{if(!securityOnly)throw Error('Pledge replaced the asset draft');}}
  } as React.ComponentProps<typeof OwnerPaperwork>}/>;
}
export default function Page(){const [action,setAction]=useState('');return <><button onClick={()=>setAction('balance')}>Partner balance</button>
  <button onClick={()=>setAction('settle')}>Partner settlement</button>
  <button onClick={()=>setAction('insurer')}>Partner insurance</button>
  {action==='insurer' && <PartnerFinance section="insurance" asset={{id:'policy',title:'Test tractor'}} share={{token:'example',action:'cover'}} onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  <button onClick={()=>setAction('owner-finance')}>Owner finance</button>
  {action==='owner-finance' && <OwnerFinance/>}
  {['balance','settle'].includes(action) && <PartnerFinance section="finance" asset={{id:'sample',title:'Sample tractor'}} share={{token:'example',action}} onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  <button onClick={()=>setAction('details')}>Details</button><button onClick={()=>setAction('location')}>Location</button>{action==='details'&&<Work endpoint="/api/fixture-settings" assetTitle="2023 Toyota Hilux" action="details" onClose={()=>setAction('')}/>} {action==='location'&&<Location endpoint="/api/fixture-settings" assetTitle="2023 Toyota Hilux" onClose={()=>setAction('')}/>}</>}`);
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3043'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'fixture-only-shared-cost'},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(timeout);reject(Error('Next exited '+code));});});
 browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});

 const page=await browser.newPage(),errors=[],writes=[];let canDetails=true;
 page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
 const draft=Object.fromEntries(['financeType','financeCurrentOutstandingExVat','financierName','financeNote','financeBoughtWhen','financeBoughtForExVat','financeOriginalAmountExVat','financeMonthlyPaymentExVat','financeInterestRatePercent','financeTermMonths','financeBalloonPaymentExVat','financeSettlementDate','financeReferenceNumber','insuredValueExVat','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate','insuranceNote','licenseRegistrationNumber','licenseRenewalDate','licenseNote'].map(k=>[k,'']));Object.assign(draft,{financeStatus:'unknown',insuranceStatus:'unknown',licenseStatus:'unknown'});
 const pledgeWrites=[],ownerAnswers={financeStatus:'Paid off'};
 const balanceAnswers={financeStatus:'Financed',sharedFacility:'No',pledged:'Yes'};
 let balanceVersion=0;
 const policy={insuranceStatus:'Unknown'},policyWrites=[];
 let failPledgeOnce=true;
 page.on('request',r=>{const u=new URL(r.url());if(!u.pathname.startsWith('/api/'))return r.continue();
 if(u.pathname==='/api/asset-register/owner-paid/paperwork'){
   if(r.method()==='PUT'){
     const patch=JSON.parse(r.postData()).answers;
     if(failPledgeOnce){
       failPledgeOnce=false;
       return r.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Retry pledge save'})});
     }
     pledgeWrites.push(patch);
     Object.assign(ownerAnswers,patch);
   }
   return r.respond({contentType:'application/json',body:JSON.stringify({answers:ownerAnswers,version:String(pledgeWrites.length),item:{}})});
 }
 if(u.pathname.endsWith('/assets/policy/role-paperwork')){
   if (r.method()==='PUT') {
     const patch=JSON.parse(r.postData()).answers;
     policyWrites.push(patch);Object.assign(policy,patch);
   }
   const allowedFields=policy.insuranceStatus==='Insured' ? ['insuranceStatus','insuranceInsurerName'] : ['insuranceStatus'];
   return r.respond({contentType:'application/json',body:JSON.stringify({version:String(policyWrites.length),answers:{...policy},allowedFields})});
 }
 if(u.pathname.endsWith('/role-paperwork')){
   if (r.method()==='PUT') {
     const body=JSON.parse(r.postData());
     if(body.version!==String(balanceVersion)) return r.respond({status:409,contentType:'application/json',body:'{}'});
     writes.push({body});
     Object.assign(balanceAnswers,body.answers);
     balanceVersion++;
   }
   const allowedFields=u.searchParams.get('action')==='settle' ? ['released','settled'] : ['financeCurrentOutstandingExVat','balanceDate','quote','quoteExpiry'];
   return r.respond({contentType:'application/json',body:JSON.stringify({answers:balanceAnswers,version:String(balanceVersion),allowedFields})});
 }
 if(r.method()==='POST')writes.push({path:u.pathname,body:JSON.parse(r.postData()||'{}')});let data={ok:true};if(u.pathname.endsWith('/paperwork')&&r.method()==='GET')data={ok:true,draft,kind:'vehicle'};else if(u.pathname.endsWith('/location')&&r.method()==='GET')data={ok:true,location:{latitude:null,longitude:null,locationText:''}};else if(u.pathname.endsWith('/details'))data={asset:{id:'10000000-0000-4000-8000-000000000001',title:'2023 Toyota Hilux',kind:'vehicle',yearModel:2023,usageReading:100,usageMetric:'km',condition:'good'},permissions:{yearModel:true,usage:true,condition:true,updateDetails:canDetails}};return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});});
 await page.evaluateOnNewDocument(()=>{Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});localStorage.setItem('aim4price.website-canvas.v2.intro','seen');navigator.geolocation.getCurrentPosition=success=>success({coords:{latitude:-34,longitude:19,accuracy:5}});window.mapLayers=[];window.mapZoom=5;window.L={
 markerClusterGroup(){},divIcon(options){window.mapPin=options;return options;},
 map(){const handlers={};return {
  setView(center,zoom){window.mapZoom=zoom;return this;},
  on(type,cb){handlers[type]=cb;if(type==='click')window.mapClick=cb;return this;},
  getZoom(){return window.mapZoom;},
  zoomIn(){window.mapZoom++;handlers.zoomend?.();},
  zoomOut(){window.mapZoom--;handlers.zoomend?.();},
  hasLayer(layer){return window.mapLayers.includes(layer.url);},
  removeLayer(layer){window.mapLayers=window.mapLayers.filter(url=>url!==layer.url);},
  invalidateSize(){},remove(){window.mapLayers=[];delete window.mapClick;}
 };},
 tileLayer(url){return {url,addTo(){window.mapLayers.push(url);return this;}};},
 marker(point,options){window.mapMarkerOptions=options;return {addTo(){return this;},on(){return this;},setLatLng(){return this;}};}
};});
 async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(n=>n.textContent.trim()===text||n.querySelector('strong')?.textContent===text),{},text);await page.$$eval('button',(nodes,text)=>nodes.find(n=>n.textContent.trim()===text||n.querySelector('strong')?.textContent===text).click(),text)}
 async function saveSection() {
  await page.click('[data-paperwork-save]:enabled');
  await page.waitForSelector('[data-paperwork-save]',{hidden:true});
 }
 async function fill(label,value){
  const handle=await page.waitForFunction(text=>Array.from(document.querySelectorAll('label'))
    .find(node=>node.textContent.trim().startsWith(text) && node.control?.matches('input,textarea'))?.control,{},label);
  const input=handle.asElement();
  assert(input,'Missing input '+label);
  await input.click({clickCount:3});
  await input.type(value);
 }
 async function choose(label,option,confirm){
  const trigger='button[aria-haspopup="dialog"][aria-label^="'+label+' —"]:enabled';
  await page.waitForSelector(trigger,{visible:true});
  await page.click(trigger);
  const card='[role="group"][aria-label="'+label+'"] button[title="'+option+'"]';
  await page.waitForSelector(card,{visible:true});await page.click(card);
  assert.equal(await page.$eval(card,e=>e.getAttribute('aria-pressed')),'true');
  await click(confirm || (label==='Finance type'?'Save type':'Save status'));await page.waitForSelector(card,{hidden:true});
 }
 await page.setViewport({width:1440,height:900});await page.goto('http://127.0.0.1:3043/business/shared-settings-validation',{waitUntil:'networkidle0',timeout:120000});
 await click('Details');
 await click('Paperwork');
 await click('Insurance');
 await choose('Insurance status','Insured');
 await page.click('button[aria-label^="Insured amount VAT —"]');
 await page.click('[role="group"][aria-label="Insured amount VAT"] button[title="Including VAT"]');
 await fill('Insured amount','402500');
 await fill('Insurer name','Example insurer');
 await fill('Policy number','P-123');
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[0].body.section,'insurance');
 assert.equal(writes[0].body.insuranceStatus,'yes');
 assert.equal(writes[0].body.insuredValueExVat,'350000');
 assert.equal(writes[0].body.insurancePolicyNumber,'P-123');

 await click('Finance');
 await choose('Finance status','Financed');
 await choose('What does this agreement cover?','This asset only','Save type');
 await fill('Financier','Example bank');
 const terms='[data-asset-paperwork] input[type="checkbox"]';
 await page.waitForSelector(terms);
 await page.$eval(terms,box=>box.closest('label').click());
 assert.equal(await page.$eval(terms,box=>box.checked),true);
 await page.waitForSelector('fieldset[aria-label="Agreement terms"]');
 await page.focus(terms);
 await page.keyboard.press('Space');
 assert.equal(await page.$eval(terms,box=>box.checked),false);
 await page.keyboard.press('Space');
 await fill('Interest rate','8.5');
 await fill('Finance term','48');
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[1].body.section,'finance');
 assert.equal(writes[1].body.financeInterestRatePercent,'8.5');
 assert.equal(writes[1].body.financeTermMonths,'48');

 await click('Licence');
 await page.click('button[aria-label^="Licence status —"]');
 const licenceCards = '[role="group"][aria-label="Licence status"] button';
 await page.waitForSelector(licenceCards);
 await page.evaluate(()=>document.fonts.ready);
 const originalViewport = page.viewport();
 for (const [width, deviceScaleFactor] of [[1920,1],[960,2],[390,1],[320,1]]) {
   await page.setViewport({width,height:900,deviceScaleFactor});
   // Allow the canvas scale and responsive columns to settle.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const pager = 'nav[aria-label="Choice pages"]';
   assert.equal(await page.$(pager),null);
   const seen = new Set();
   const captions = await page.$$eval(licenceCards, buttons => buttons.map(button => {
     const caption = button.querySelector('small');
     const text = document.createRange();
     text.selectNodeContents(caption);
     const bounds = button.getBoundingClientRect();
     const lines = [...text.getClientRects()];
     return {label:button.title, fits:lines.length === 1 && lines.every(line =>
       line.left >= bounds.left - 1 && line.right <= bounds.right + 1 &&
       line.top >= bounds.top - 1 && line.bottom <= bounds.bottom + 1)};
   }));
   for (const {label,fits} of captions) {
     assert.ok(fits,`${label} subtitle overflows its button at ${width}px`);
     assert.ok(!seen.has(label),`${label} appeared twice at ${width}px`);
     seen.add(label);
   }
   assert.equal(seen.size,7,'Every licence status is reachable at '+width+'px');
 }
 await page.setViewport(originalViewport);
 await page.click('button[aria-label="Close Licence status choices"]');
 await choose('Licence status','Licensed');
 await fill('Registration number','test123');
 await page.screenshot({path:'/tmp/shared-settings-license.png'});
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[2].body.section,'license');
 assert.equal(writes[2].body.licenseRegistrationNumber,'TEST123');
 await page.click('[aria-label="Close action form"]');await click('Exit');await click('Location');await click('Enter coordinates');await fill('Latitude','-33.9');await fill('Longitude','18.4');await fill('Optional location note','Workshop');await page.screenshot({path:'/tmp/shared-settings-location.png'});await click('Save location');await page.waitForFunction(()=>document.body.textContent.includes('Location saved to the asset'));assert.equal(writes[3].body.latitude,-33.9);assert.equal(writes[3].body.locationText,'Workshop');
 await click('Use device location');await page.waitForFunction(()=>document.body.textContent.includes('-34, 19'));assert.equal(writes[4].body.source,'device');
 await click('Choose on map');await page.waitForFunction(()=>typeof window.mapClick==='function');assert.equal(await page.evaluate(()=>window.mapMarkerOptions.draggable),true);
 assert.ok(await page.evaluate(()=>window.mapPin.html.includes('<span')));
 await click('Satellite');await page.waitForFunction(()=>window.mapLayers.some(url=>url.includes('World_Imagery'))&&window.mapLayers.some(url=>url.includes('World_Boundaries_and_Places')));
 await page.click('[aria-label="Zoom in"]');await page.waitForFunction(()=>window.mapZoom===16);
 await page.click('[aria-label="Zoom out"]');await page.waitForFunction(()=>window.mapZoom===15);
 await click('Map');await page.waitForFunction(()=>window.mapLayers.length===1&&window.mapLayers[0].includes('openstreetmap'));
 await page.evaluate(()=>window.mapClick({latlng:{lat:-32,lng:20}}));
 // Leaflet callbacks update React asynchronously. Wait for the controlled fields
 // before saving, rather than racing the render with a synthetic button click.
 await page.waitForFunction(()=>{
  const fields=[...document.querySelectorAll('[data-location-view="map"] label')];
  const value=label=>fields.find(n=>n.querySelector('span')?.textContent===label)?.querySelector('input')?.value;
  return value('Latitude')==='-32.000000'&&value('Longitude')==='20.000000';
 });
 await click('Save location');
 await page.waitForFunction(()=>document.querySelector('[data-location-view="choice"]')?.textContent.includes('-32, 20'));
 assert.equal(writes.length,6,'Map save creates exactly one additional request');
 assert.equal(writes[5].body.latitude,-32);assert.equal(writes[5].body.longitude,20);assert.equal(writes[5].body.source,'manual');
 await page.click('[aria-label="Close action form"]');canDetails=false;await click('Details');await page.waitForSelector('[data-manage-action=details]');assert.equal(await page.$$eval('[data-manage-action=documents]',n=>n.length),0,'Legacy permission hides Paperwork');await page.click('[data-manage-action=details]');await page.waitForSelector('[data-asset-detail-edit-target=year]');assert.equal(await page.$$eval('[role=tab]',n=>n.length),0,'Legacy year/usage access does not expose paperwork');assert.deepEqual(errors,[]);
 await page.goto('http://127.0.0.1:3043/business/shared-settings-validation',{waitUntil:'networkidle0'});
 await page.setViewport({width:844,height:390});
 await click('Partner balance');
 const balanceField='fieldset[aria-label="Balance"] input';
 const quoteField='fieldset[aria-label="Settlement quote"] input';
 await page.waitForSelector(balanceField);
 await page.waitForSelector(quoteField);
 await fill('Outstanding balance','12500');
 await saveSection();
 await click('Partner balance');
 await page.waitForSelector(quoteField);
 await fill('Settlement quote amount','11500');
 await saveSection();
 assert.equal(writes.length,8);
 assert.deepEqual(writes[6].body.answers,{financeCurrentOutstandingExVat:'12500'});
 assert.deepEqual(writes[7].body.answers,{quote:'11500'});
 await page.waitForFunction(()=>!document.querySelector('[data-finance-slide]'));
 assert.equal(writes.length,8,'Returning to the overview does not duplicate earlier saves');
 await click('Partner balance');
 await page.waitForSelector(quoteField);
 assert.equal(await page.$eval(balanceField,el=>el.value),'12 500');
 assert.equal(await page.$eval(quoteField,el=>el.value),'11 500');
 await click('Exit');
 for (const [choice,key,confirmation] of [['Record security release','released','Confirm release'],['Record settlement','settled','Confirm paid off']]) {
   await click('Partner settlement');
   await click(choice);
   const when='[data-finance-slide] fieldset input[placeholder="DD/MM/YYYY"]';
   await page.waitForSelector(when,{visible:true});
   await page.type(when,'02/12/2026');
   const before=writes.length;
   await page.click('[data-paperwork-save]');
   const button=await page.waitForFunction(label=>[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent===label),{},confirmation);
   assert.equal(writes.length,before,'Settlement and release require confirmation before saving');
   await button.asElement().click();
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
   await page.waitForSelector('[aria-label="Update finance details"]',{hidden:true});
   assert.deepEqual(writes.at(-1).body.answers,{[key]:'2026-12-02'});
   assert.deepEqual(writes.at(-1).body.expected,{[key]:''});
 }
 await page.setViewport({width:1920,height:1080});
 await click('Partner insurance');
 const insurerName='[data-finance-slide] fieldset label input';
 await page.waitForSelector('button[aria-label^="Insurance status"]');
 assert.equal(await page.$(insurerName),null);
 await choose('Insurance status','Insured','Save choice');
 await page.click('[data-paperwork-save]:enabled');
 await page.waitForSelector(insurerName,{visible:true});
 assert.deepEqual(policyWrites,[{insuranceStatus:'Insured'}]);
 await fill('Insurer name','Example insurer');
 await saveSection();
 assert.deepEqual(policyWrites.at(-1),{insuranceInsurerName:'Example insurer'});
 await click('Partner insurance');
 await page.waitForSelector(insurerName);
 assert.equal(await page.$eval(insurerName,el=>el.value),'Example insurer');
 await saveSection();
 assert.equal(policyWrites.length,2,'Reopening a saved section does not duplicate the write');
 await click('Owner finance');
 const pledge='button[aria-label^="Pledged as security? —"]';
 const date='fieldset input[placeholder="DD/MM/YYYY"]';
 await page.waitForSelector(pledge,{visible:true});
 assert.equal(await page.$eval(date,input=>input.value),'');
 await choose('Pledged as security?','Yes','Save choice');
 await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent==='Retry pledge save');
 assert.deepEqual(pledgeWrites,[]);
 await choose('Pledged as security?','Yes','Save choice');
 await choose('What is this asset pledged against?','An overdraft','Save choice');

 await fill('Security holder','Example bank');
 await fill('Facility reference','OD-12');
 const holderSaved=page.waitForResponse(r=>r.url().includes('/owner-paid/paperwork') && r.request().method()==='PUT' && r.ok());
 await Promise.all([holderSaved,page.click('[data-paperwork-save]:enabled')]);
 await page.waitForSelector(date+':enabled',{visible:true});
 assert.deepEqual(pledgeWrites,[{pledged:'Yes'},{securityPurpose:'An overdraft'},{securityHolder:'Example bank',facility:'OD-12'}]);
 // A pledge choice must leave an outstanding settlement edit in the form.
 await page.type(date,'01/12');
 assert.equal(await page.$eval(date,input=>input.value),'01/12');
 await choose('Pledged as security?','Yes','Save choice');
 await page.waitForSelector(pledge+':enabled',{visible:true});
 assert.equal(await page.$eval(date,input=>input.value),'01/12');
 await page.type(date,'/2026');
 await choose('Pledged as security?','No','Save choice');
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Pledged as security? — No"]:enabled'));
 assert.equal(await page.$eval(date,input=>input.value),'01/12/2026');
 assert.deepEqual(pledgeWrites.at(-1),{pledged:'No'});
 await page.reload({waitUntil:'networkidle0'});
 await click('Owner finance');
 await page.waitForSelector(pledge,{visible:true});
 assert.equal(await page.$eval(pledge,button=>button.textContent.trim()),'No');
 assert.equal(await page.$eval(date,input=>input.value),'');
 assert.deepEqual(errors,[]);
 console.log('PASS paperwork sections, canonical dropdowns, scoped writes, manual/device/map location and legacy permission boundary');
 }finally{if(browser)await browser.close();if(server&&server.exitCode===null){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/business/shared-settings-validation'),{recursive:true,force:true});}}
main().catch(e=>{console.error(e);process.exitCode=1});
