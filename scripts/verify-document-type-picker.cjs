/* Local document fixtures only; exercise draft preservation and chooser focus. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/document-type-validation');
async function main() {
 let server, browser;
 try {
  await fs.mkdir(fixture, {recursive:true});
  await fs.writeFile(path.join(fixture,'page.tsx'), "import DocumentsClient from '../documents/documents-client';\nexport default function Page({searchParams}:{searchParams?:{business?:string}}){return <DocumentsClient businessVault={searchParams?.business === '1'} />;}\n");
  await fs.mkdir(path.join(fixture, 'asset'), {recursive:true});
  await fs.writeFile(path.join(fixture, 'asset/page.tsx'), `'use client';
import {useState} from 'react';
import {AssetDocumentUploadFlow} from '../../documents/documents-client';
export default function Page(){
 const [open,setOpen]=useState(true),[saved,setSaved]=useState(0),[files,setFiles]=useState<File[]>([]);
 const [staging,setStaging]=useState(false),[staged,setStaged]=useState('');
 return <>
  <button onClick={()=>{setFiles([]);setOpen(true);}}>Add document</button>
  {!open&&<input aria-label="Attach policy" type="file" onChange={e=>{setFiles(Array.from(e.currentTarget.files||[]));setOpen(true);}}/>}
  {!open&&<input type="file" aria-label="Attach to new asset" onChange={e=>{setStaging(true);setFiles(Array.from(e.currentTarget.files||[]));setOpen(true);}}/>}
  <output data-staged>{staged}</output>
  <p data-saved>{saved} saved</p>
  {open&&<AssetDocumentUploadFlow assetId={staging?'':'asset-fixture'} assetTitle="2022 New Holland TT4.90" initialFiles={files.length?files:undefined}
   onClose={()=>setOpen(false)} onStage={staging ? entries=>{setStaged(JSON.stringify(entries.map(entry=>({name:entry.file.name,title:entry.title,type:entry.documentType}))));setOpen(false);} : undefined}
   onUploaded={(_,outcome)=>{setSaved(outcome.totalUploaded);if(outcome.complete)setOpen(false);}}/>}
 </>;
}`);
  await fs.mkdir(path.join(fixture,'shared'),{recursive:true});
  await fs.writeFile(path.join(fixture,'shared/page.tsx'), `import SharedAssetDocuments from '../../../components/leads/SharedAssetDocuments';
export default function Page({searchParams}:{searchParams?:{readOnly?:string}}){return <SharedAssetDocuments title="Shared tractor" assetId="fixture-tractor" endpoint="/api/asset-share-links/fixture/assets/fixture-tractor/documents" audience="Insurer" canAdd={!searchParams?.readOnly} canView/>;}`);
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3049'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGUSER:'fixture',PGPASSWORD:'fixture',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'document-picker-fixture-only'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timer);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));});
  browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-gpu'],pipe:true,headless:true});
  const page=await browser.newPage(), errors=[], uploads=[];
  let failNextUpload=false;
  let sharedPreviews=0;
  const edits=[];
  let legacyDocument=false;
  const assets=Array.from({length:23},(_,i)=>({
    id:'tractor-'+(i+1), title:i===12 ? '2022 New Holland TT4.90 4WD Openstation with front loader and pallet forks' : 'Tractor '+(i+1), serialNumber:'SN-'+(i+1),
    meta:'Year Model: 2022 · Usage: 3 200 hours · Condition: Good',
    categoryLabel:'Agricultural',methodLabel:'Basic valuation'
  }));
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1440,height:900});
  await page.evaluateOnNewDocument(()=>localStorage.setItem('aim4price.website-canvas.v2.intro','seen'));
  await page.setRequestInterception(true);
  page.on('request',async r=>{
   const u=new URL(r.url());if(!u.pathname.startsWith('/api/'))return r.continue();
   const user={id:'fixture',name:'Test Owner',email:'test@example.invalid',accountType:'owner'};
   const doc={id:'fixture',title:'Saved title',category:'insurance',documentType:legacyDocument ? null : 'insurance-policy',notes:'Keep these notes',expiryDate:'2027-01-30',fileName:'policy.pdf',contentType:'application/pdf',byteSize:100,assetLinks:[assets[0]],createdAtIso:'2026-10-01',updatedAtIso:'2026-10-01',deletedAtIso:null};
   if(u.pathname==='/api/documents/client-assets')return r.respond({contentType:'application/json',body:JSON.stringify({assets:[{id:'client-tractor',client:'Client Farm',title:'Tractor X',endpoint:'/api/asset-leads/fixture/documents'}]})});
   if(u.pathname==='/api/asset-share-links/fixture/assets/fixture-tractor/documents'){
    if(r.method()==='GET'&&u.searchParams.get('id')==='new'){
      sharedPreviews++;
      return r.respond({contentType:'text/plain',headers:{'content-disposition':'inline; filename="policy.txt"'},body:'Confirmed shared policy'});
    }
    if(r.method()==='POST'){
      const data=await r.fetchPostData();
      assert.match(data,/insurance-policy/);assert.match(data,/fixture-tractor/);
      uploads.push(data);
      return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,document:{id:'new'}})});
    }
    return r.respond({contentType:'application/json',body:JSON.stringify({documents:uploads.length?[{id:'new',title:'Policy',fileName:'policy.txt',documentType:'insurance-policy'}]:[]})});
   }
   if(u.pathname==='/api/asset-leads/fixture/documents'){
    assert.equal(r.method(),'POST');
    assert.match(await r.fetchPostData(),/client-tractor/);
    return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   if(u.pathname==='/api/documents'&&r.method()==='POST') {
    uploads.push(await r.fetchPostData());
    if(failNextUpload){failNextUpload=false;return r.respond({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fixture upload failure'})});}
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   if(u.pathname==='/api/documents/fixture' && r.method()==='PATCH') {
    edits.push(JSON.parse(r.postData()));
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   const data=u.pathname==='/api/me'?{ok:true,signedIn:true,user}:u.pathname==='/api/documents'?{ok:true,documents:[doc,{...doc,id:"second",title:"Second policy",expiryDate:null},{...doc,id:"standalone",category:"other",documentType:"other",title:"Standalone",assetLinks:[],expiryDate:new Date().toISOString().slice(0,10)}],assets,summary:{totalDocuments:3,expiringSoon:1,linkedDocuments:2,storageBytes:300}}:{ok:true,items:[],notifications:[],profile:{...user,userId:user.id,displayName:user.name,extraPhotoUrls:[]}};
   r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  async function click(text){await page.$$eval('button',(buttons,text)=>{const b=buttons.find(b=>b.textContent.trim()===text || (b.closest('[data-document-types]') && b.querySelector('strong')?.textContent===text) || b.getAttribute("aria-label")===text);if(!b)throw Error('Missing '+text);b.click();},text);}
  await page.goto('http://127.0.0.1:3049/document-type-validation',{waitUntil:'networkidle0',timeout:120000});
  const row = '[data-asset-choice-row]';
  const search = '[aria-label="Search assets"]';
  async function openPolicyGroup() {
    const group=await page.waitForSelector('details:has([aria-label="Open Saved title"]) > summary');
    await group.click();
    await click('Open Saved title');
  }
  const single = await page.waitForSelector('[aria-label="Open Standalone"]');
  assert.equal(await single.evaluate(el=>el.closest('details')===null),true);
  const attentionCard='article[data-expiry-attention]';
  const attentionColor=await single.evaluate(button=>getComputedStyle(button.closest('article')).backgroundColor);
  assert.equal(attentionColor,'rgb(255, 240, 238)');
  assert.equal(await page.$eval('#document-vault-summary '+attentionCard,card=>getComputedStyle(card).backgroundColor),attentionColor);
  assert.equal(await page.$eval('[aria-label="Open Second policy"]',button=>button.closest('article').hasAttribute('data-expiry-attention')),false);
  await click('Open Standalone');
  assert.match(await page.$eval('#document-details-standalone',el=>el.innerText),/Expires today/);
  await click('Close Standalone');
  await click('Filter');await click('General document');await click('Other');
  await page.waitForSelector('[aria-label="Open Standalone"]');
  assert.equal(await page.$('[aria-label="Open Saved title"]'),null);
  await page.click('button[aria-haspopup="dialog"][data-tooltip^="Filter by"]');
  await click('Turn filter off');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.ok(await page.$('[aria-label="Open Saved title"]'));
  assert.ok(await page.$('[aria-label="Open Standalone"]'));
  await click('Filter');await click('Related to an asset');await page.waitForSelector(row);
  assert.equal(await page.$eval('[data-asset-choice-action="primary"]', button => button.disabled), true);
  assert.deepEqual(await page.$$eval(row+' [data-asset-choice-secondary] > span', lines =>
    [...new Set(lines.map(line => getComputedStyle(line).fontWeight))]
  ), ['400']);
  await page.type(search,'SN-23');
  await click('Select all shown (1)');
  assert.equal(await page.$eval(row+' [data-asset-choice-value]', el=>el.textContent.trim()),'✓Selected');
  await click('Unselect shown (1)');
  await click('Clear');
  assert.equal(await page.$$eval(row, els=>els.length),assets.length);
  await page.click(row);await click('Next');await click('Insurance');await click('Policy');
  await page.waitForSelector('[aria-label="Open Saved title"]');
  assert.equal(await page.$('[aria-label="Open Standalone"]'),null);
  await click('Clear filter');
  await openPolicyGroup();
  const groupHeader = await page.$('details > summary');
  await groupHeader.focus();
  await page.keyboard.press('Enter');
  assert.equal(await groupHeader.evaluate(el=>el.parentElement.open),false);
  await page.keyboard.press('Enter');
  assert.equal(await groupHeader.evaluate(el=>el.parentElement.open),true);
  const facts = await page.$eval('#document-details-fixture',panel=>panel.innerText);
  assert.match(facts,/Date added[\s\S]*Expiry date[\s\S]*2027/);
  await click('Close Saved title');
  assert.equal(await page.$eval('#document-details-fixture',el=>el.hidden),true);
  await click('Open Saved title');
  await click('Edit');await click('Next');await page.waitForSelector('textarea');
  assert.match(await page.$eval('[role=dialog] header',el=>el.textContent),/Tractor 1/);
  await click('Change document type, currently Insurance policy');await click('Back');await page.waitForSelector('textarea');
  await click('Back');await click('Change asset');await page.waitForSelector(row);
  assert.equal(await page.$eval(row+' input',el=>el.checked),true);
  for(const [width,height] of [[1440,900],[1920,870],[1366,650],[390,844]]) {
    await page.setViewport({width,height});
    assert.equal(await page.$$eval(row,els=>els.length),assets.length);
    assert.equal(await page.$('[aria-label="Asset pages"]'),null);
    assert(await page.$eval('[data-asset-choice-list]',el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0;}));
  }
  await page.setViewport({width:1440,height:900});
  await page.type(search,'SN-23');await page.click(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  assert.equal(await page.$$eval('[role=dialog]',nodes=>nodes.length),1);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Search document types"]')===document.activeElement);
  async function checkTypeLabelFit() {
   assert(await page.$$eval('[data-document-types] button',buttons=>buttons.every(button=>button.querySelector('small')?.textContent.trim())));
   const clipped=await page.$$eval('[data-document-types] strong, [data-document-types] small',labels=>labels.filter(label=>
    label.scrollWidth > label.clientWidth+1 || label.offsetHeight > parseFloat(getComputedStyle(label).lineHeight)+1
   ).map(label=>label.textContent));
   assert.deepEqual(clipped,[]);
  }
  assert.equal(await page.$$eval('[data-download-footer] button',bs=>bs.map(b=>b.textContent).join()),'Back');
  await checkTypeLabelFit();
  await click('Licensing');
  assert.deepEqual(await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent)),
   ['Licence disc','NaTIS registration','Deregistration','Licence renewal','Roadworthy / CoF','Operating permit']);
  for (const width of [1440,1920,390]) {
   await page.setViewport({width,height:900});
   await checkTypeLabelFit();
  }
  await page.setViewport({width:1440,height:900});
  await click('Back');
  await click('Insurance');
  assert.deepEqual(await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent)),['Policy','Schedule','Claim']);
  await click('Back');
  assert.equal(await page.$$eval('[data-document-types] strong',ls=>ls.some(l=>l.textContent==='Company registration')),false);
  await page.keyboard.press('Escape');await page.waitForSelector(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  await page.type('[aria-label="Search document types"]','licence');await click('Licence disc');
  await page.waitForSelector('[data-upload-slide="details"]');
  assert.equal(await page.$('input[type=file]'),null);
  await page.waitForSelector('textarea');
  assert.equal(await page.$eval('textarea',el=>el.value),'Keep these notes');
  assert.equal(await page.$eval('input[maxlength="180"]',el=>el.value),'Saved title');
  assert(await page.$('#document-expiry-date'));
  for(const [width,height] of [[1440,900],[1920,870],[1366,650],[390,844]]) {
    await page.setViewport({width,height});
    await fits('[data-upload-slide="details"] [class*="modalScroll"]');
  }
  await page.setViewport({width:1440,height:900});
  await click('Back');await click('Next');
  assert.equal(edits.length,0);
  await click('Save changes');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.deepEqual(edits[0].assetIds.sort(),['tractor-1','tractor-23']);
  assert.equal(edits[0].documentType,'licence-disc');
  assert.equal(edits[0].expiryDate,'2027-01-30');
  await click('Edit');await click('Change to general document');await click('Company registration');
  await click('Save changes');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.deepEqual(edits[1].assetIds,[]);
  legacyDocument=true;
  await page.reload({waitUntil:'networkidle0'});
  await openPolicyGroup();
  await click('Edit');await click('Change to general document');await click('Keep unclassified');
  await click('Save changes');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(edits[2].documentType,'');
  legacyDocument=false;
  async function fits(selector) {
    const geometry=await page.$eval(selector,el=>[el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth]);
    assert(geometry.every(delta=>delta<=1),selector+' overflows: '+geometry);
  }
  async function checkTypeBackSize() {
   const dimensions=await page.$eval('[data-download-footer] button', back=>{
    return {width:back.offsetWidth,height:back.offsetHeight,footerWidth:back.parentElement.offsetWidth};
   });
   assert(dimensions.width >= 64 && dimensions.width <= 210 && dimensions.width < dimensions.footerWidth * 0.75,
    'Back has the standard action width: '+JSON.stringify(dimensions));
   assert(dimensions.height >= 36 && dimensions.height <= 80, 'Back fits one row: '+JSON.stringify(dimensions));
  }
  async function chooseInsurance() {
   await page.waitForSelector('#document-type-title');
   await page.type('[aria-label="Search document types"]','insurance');
   await click('Insurance policy');
   await page.waitForSelector('input[type=file]');
  }
  await page.setViewport({width:1920,height:870});
  await page.click('[aria-label="Zoom in"]');
  await page.waitForSelector('#website-zoom-slider');
  await page.$eval('#website-zoom-slider',el=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'106');
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]').dataset.websiteScale)===1.06);
  await page.click('[aria-label="Close page size"]');
  await click('Upload documents');await click('Related to an asset');await page.waitForSelector(search);
  await page.type(search,'SN-23');await page.click(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  const headerAsset = () => page.$eval('[role=dialog] header p', el => el.textContent);
  assert.equal(await headerAsset(),'Tractor 23');
  await fits('[data-download-dialog]');await checkTypeLabelFit();await click('Insurance');await click('Policy');await page.waitForSelector('input[type=file]');
  await fs.writeFile('/tmp/document-picker-fixture.txt','Local test document');
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await page.waitForSelector('[data-upload-slide="details"]');
  assert.equal(await headerAsset(),'Tractor 23');
  async function checkExpiryAlignment() {
    const boxes = await page.$eval('[data-upload-slide="details"]', form => {
      const title = form.querySelector('input[maxlength="180"]').getBoundingClientRect();
      const toggle = form.querySelector('input[type="checkbox"]').closest('label').getBoundingClientRect();
      return ['width','height','top'].map(key => Math.abs(title[key] - toggle[key]));
    });
    assert(boxes.every(delta => delta <= 1), 'Title and expiry alignment: '+boxes);
  }
  await checkExpiryAlignment();
  await page.click('[aria-controls="document-expiry-date"]');
  await page.waitForSelector('#document-expiry-date');
  await checkExpiryAlignment();
  await fits('[data-upload-slide="details"] [class*="modalScroll"]');
  await fits('[data-upload-slide="details"] textarea');
  await click('Upload document');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(uploads.length,1);assert.match(uploads[0],/tractor-23/);
  await click('Upload documents');await click('Related to an asset');await page.waitForSelector(row);
  await page.click(row);await click('Back');await click('General document');
  await page.waitForSelector('#document-type-title');
  assert.equal(await page.$('[data-download-header] p'),null);
  const generalTypes=await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent));
  await fits('[data-download-dialog]');await checkTypeLabelFit();
  assert.equal(generalTypes.length,12);
  assert(generalTypes.includes('Operating permit') && generalTypes.includes('Company registration') && !generalTypes.includes('Licence disc'));
  await click('Back');await click('General document');
  await chooseInsurance();
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await click('Upload document');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(uploads.length,2);assert.match(uploads[1],/name="assetIds"\r\n\r\n\[\]/);
  // Asset cards use this same wizard, with a fixed link and no vault page underneath.
  for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
   uploads.length=0;failNextUpload=true;
   await page.setViewport(viewport);
   await page.goto('http://127.0.0.1:3049/document-type-validation/asset',{waitUntil:'networkidle0',timeout:120000});
   await page.waitForSelector('#linked-asset-heading');
   assert.match(await page.$eval('#linked-asset-heading',e=>e.textContent),/2022 New Holland/);
   await click('Next');await chooseInsurance();
   await click('Next');await page.waitForFunction(()=>document.body.textContent.includes('Select at least one document'));
   await fs.writeFile('/tmp/document-picker-second.txt','Second local document');
   await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt','/tmp/document-picker-second.txt');
   await click('Next file');await click('Previous file');
   await click('Next');await page.waitForSelector('[data-upload-slide="details"]');
   await click('Back');await page.waitForSelector('input[type=file]');
   await click('Next');await click('Upload 2 documents');
   await page.waitForFunction(()=>document.body.textContent.includes('1 file remains'));
   assert.equal(uploads.length,2);assert.equal(await page.$eval('[data-saved]',e=>e.textContent),'1 saved');
   await click('Upload document');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   assert.equal(await page.$eval('[data-saved]',e=>e.textContent),'2 saved');assert.equal(uploads.length,3);
   for(const body of uploads){assert.match(body,/asset-fixture/);assert.match(body,/name="assetIds"/);assert.match(body,/insurance-policy/);}
   // Only the failed file is retried, and its request ID remains stable.
   assert.match(uploads[2],/filename="document-picker-fixture.txt"/);
   const requestId=body=>body.match(/name="requestId"\r\n\r\n([^\r]+)/)?.[1];
   assert(requestId(uploads[0]));assert.equal(requestId(uploads[0]),requestId(uploads[2]));
   await click('Add document');await page.waitForSelector('#linked-asset-heading');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));

   // A file selected in an asset editor starts at classification. The picker must
   // preserve the original file and fixed asset without writing until confirmation.
   const seededFile='/tmp/document-picker-fixture.txt';
   const openSeeded=async()=>{
    await (await page.waitForSelector('input[aria-label="Attach policy"]')).uploadFile(seededFile);
    await page.waitForSelector('#document-type-title');
    await checkTypeBackSize();
    assert.equal(uploads.length,3);
   };
   await openSeeded();
   await page.click('[aria-label="Preview document-picker-fixture.txt"]');
   await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='Local test document');
   await page.keyboard.press('Escape');
   await page.waitForSelector('#document-type-title',{visible:true});
   await click('Back');
   await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   await openSeeded();
   await click('Insurance');await click('Policy');
   await page.waitForSelector('[data-upload-slide="details"]');
   const previewButton='button[aria-label="Preview document-picker-fixture.txt"]';
   await page.waitForSelector(previewButton);
   const reviewGap = await page.$eval(previewButton, button => {
    const file = button.parentElement;
    const title = file.nextElementSibling.querySelector('label');
    const scale = file.getBoundingClientRect().width / file.offsetWidth;
    return (title.getBoundingClientRect().top - file.getBoundingClientRect().bottom) / scale;
   });
   assert.ok(reviewGap >= 12, 'Leave space between the file preview and its details');
   await page.click('[data-upload-slide="details"] input[type="checkbox"]');
   await page.waitForSelector('#document-expiry-date');
   await fits('[role="dialog"][aria-labelledby="document-modal-title"]');
   await page.click(previewButton);
   await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='Local test document');
   await fits('dialog[open]');
   await page.keyboard.press('Escape');
   await page.waitForSelector(previewButton,{visible:true});
   await fits('[data-upload-slide="details"] [class*="modalScroll"]');
   await click('Back');await page.waitForSelector('#document-type-title');
   await page.type('[aria-label="Search document types"]','licence');await click('Licence disc');
   await page.waitForSelector('[data-upload-slide="details"]');
   assert.equal(uploads.length,3);
   await click('Upload document');
   await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   assert.equal(uploads.length,4);
   assert.match(uploads[3],/name="assetIds"\r\n\r\n\["asset-fixture"\]/);
   assert.match(uploads[3],/name="documentType"\r\n\r\nlicence-disc/);
   assert.match(uploads[3],/filename="document-picker-fixture.txt"/);
   await (await page.waitForSelector('input[aria-label="Attach to new asset"]')).uploadFile(seededFile);
   await page.waitForSelector('#document-type-title');
   await click('Insurance');await click('Policy');
   await page.waitForSelector('[data-upload-slide="details"]');
   await page.$eval('[data-upload-slide="details"] button[type="submit"]',button=>button.click());
   await page.waitForFunction(()=>document.querySelector('[data-staged]').textContent.includes('insurance-policy'));
   const staged=await page.$eval('[data-staged]',el=>JSON.parse(el.textContent));
   assert.equal(staged[0].name,'document-picker-fixture.txt');
   assert.equal(staged[0].type,'insurance-policy');
   assert.equal(uploads.length,4, 'New asset retains its classified file until it has an asset ID');
  }
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   uploads.length=0;
   await page.setViewport(viewport);
   await page.goto('http://127.0.0.1:3049/document-type-validation/shared',{waitUntil:'networkidle0'});
   const rowButton='[data-asset-return-action="add-document"]';
   await page.waitForSelector(rowButton);await page.click(rowButton);
   await page.waitForSelector('#linked-asset-heading');
   assert.match(await page.$eval('#linked-asset-heading',e=>e.textContent),/Shared tractor/);
   await click('Next');await page.waitForSelector('#document-type-title');
   assert.doesNotMatch(await page.$eval('[data-document-types]',e=>e.innerText),/Finance agreement|Accounting|Licence disc/);
   await chooseInsurance();
   await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
   await click('Next');await click('Upload document');
   await page.waitForFunction(()=>document.querySelector('[data-tooltip="View documents"]')?.textContent.includes('1'));
   assert.equal(uploads.length,1);
   await page.click('[data-tooltip="View documents"]');
   const readsBeforeOpen=sharedPreviews;
   const savedPreview=await page.waitForSelector('[aria-label="Preview policy.txt"]');
   await savedPreview.click();
   await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='Confirmed shared policy');
   assert.equal(sharedPreviews,readsBeforeOpen+1);
   await page.click('[aria-label="Close document preview"]');
   await page.waitForSelector('[aria-label="Preview policy.txt"]',{visible:true});
  }
  await page.goto('http://127.0.0.1:3049/document-type-validation/shared?readOnly=1',{waitUntil:'networkidle0'});
  assert.equal(await page.$('[data-asset-return-action="add-document"]'),null);
  assert.deepEqual(errors,[]);
  await page.goto('http://127.0.0.1:3049/document-type-validation?business=1',{waitUntil:'networkidle0'});
  await click('Upload documents');await click('My business');await page.waitForSelector('[data-upload-slide="scope"]');
  await click('Back');await click('Client asset');await page.waitForSelector(row);await page.click(row);
  await page.waitForSelector('#document-type-title');
  assert.match(await page.$eval('[role=dialog] header',el=>el.innerText),/Client Farm · Tractor X/);
  await click('Insurance');await click('Policy');await page.waitForSelector('input[type=file]');
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await page.waitForSelector('textarea');
  await click('Upload document');await page.waitForFunction(()=>document.body.textContent.includes('Saved to Client Farm · Tractor X.'));
  console.log('PASS scrollable document asset list, search, bulk selection, edit and upload, fixed links, partial retry, and desktop/mobile fit');
 } finally {if(browser)await browser.close();if(server&&server.exitCode===null&&server.signalCode===null){const exited=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await exited;}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/document-type-validation'),{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
