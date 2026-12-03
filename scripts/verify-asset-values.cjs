/* Shared-link/Leads dialog checks with synthetic data; no real writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/DateInput':'module.exports=()=>null;'};
function cssModule(file){
 const prefix='c'+cssIndex+++'_',map={},sheet=postcss.parse(fs.readFileSync(path.join(root,file),'utf8'));
 sheet.walkRules(rule=>{
  const globals=[];let selector=rule.selector;
  while(selector.includes(':global(')){
   const start=selector.indexOf(':global(');let end=start+8,depth=1;
   for(;depth&&end<selector.length;end++){if(selector[end]==='(')depth++;else if(selector[end]===')')depth--;}
   const token='GLOBALTOKEN'+globals.length;
   globals.push(selector.slice(start+8,end-1));selector=selector.slice(0,start)+token+selector.slice(end);
  }
  selector=selector.replace(/\.([a-zA-Z_][\w-]*)/g,(_,name)=>{map[name]=prefix+name;return '.'+prefix+name;});
  globals.forEach((value,index)=>{selector=selector.replace('GLOBALTOKEN'+index,value);});
  rule.selector=selector;
 });
 sheets.push(sheet.toString());modules[file]='module.exports='+JSON.stringify(map);
}
function add(file){
 if(Object.hasOwn(modules,file))return;
 if(file.endsWith('.css')){cssModule(file);return;}
 if(stubs[file]){modules[file]=stubs[file];return;}
 const filename=['.tsx','.ts','.json',''].map(ext=>path.join(root,file+ext)).find(fs.existsSync);
 if(!filename)throw Error('Missing module '+file);
 if(filename.endsWith('.json')){modules[file]='module.exports='+fs.readFileSync(filename,'utf8');return;}
 modules[file]='';
 const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 modules[file]=code.replace(/require\(["']([^"']+)["']\)/g,(match,name)=>{
  if(!name.startsWith('.'))return match;
  const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),name));add(resolved);
  return 'require('+JSON.stringify(resolved)+')';
 });
}


add('components/asset-register/AssetValueDialog');
add('components/MaintenanceReminderDialog');
add('components/AssetConditionPicker');
add('components/leads/LeadActionDialog');
add('components/asset-register/ExternalLeadActions');
add('components/leads/LeadManageDialog');
add('components/business-network/BusinessListingInvite');
add('components/SharedEnquiryLanding');
add('app/business/join/business-signup');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';


(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true,ignoreDefaultArgs:['--hide-scrollbars']});
 try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',request=>request.respond({status:200,contentType:'text/html',body:'<html></html>'}));await page.goto('https://aim4price.example/asset-register');
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;background:#dce7e0;font-family:Arial;--modal-backdrop-color:rgba(12,24,35,.42)}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:runtime+'window.root=ReactDOM.createRoot(document.getElementById("app"));window.renderValue=(suggest=false)=>window.root.render(React.createElement(require("components/asset-register/AssetValueDialog").default,{key:String(suggest)+String(window.renderCount=(window.renderCount||0)+1),suggest,endpoint:"/api/fixture/value",assetTitle:"2023 Tractor",onClose:()=>{window.valueClosed=(window.valueClosed||0)+1}}));'});
 await page.evaluate(()=>{
 if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());window.writes=[];window.data={asset:{id:'asset',title:'2023 Tractor',value:700000,replacementPrice:1000000,revision:'v1',manual:false},requests:[{id:'proposal',amount:800000,reason:'Inspected equipment',actor_name:'Example Dealer',status:'pending',submitted_value:700000}],history:[]};
 window.fetch=async(url,options)=>{if(!options?.method)return {ok:true,json:async()=>({...window.data,value:window.data.asset.value,manual:window.data.asset.manual,revision:window.data.asset.revision})};const b=JSON.parse(options.body);window.writes.push(b);if(b.action==='previewReset')return {ok:true,json:async()=>({revision:window.data.asset.revision,currentValue:window.data.asset.value,recalculatedValue:700000})};if(b.action==='resetAim4price'){window.data.asset.value=700000;window.data.asset.baseline=null;}if(b.action==='restoreManual')window.data.asset.value=600000;if(b.action==='suggest'&&window.data.asset.manual){window.data.asset.value=b.amount;return {ok:true,json:async()=>({ok:true,direct:true})};}if(b.action==='previewReplacement')return {ok:true,json:async()=>({revision:'v1',currentValue:window.data.asset.value,recalculatedValue:960000})};if(b.action==='replacement'){window.data.asset.replacementPrice=b.replacementPrice;if(b.mode==='recalculate')window.data.asset.value=b.expectedValue;}if(b.action==='approve'){window.data.asset.value=800000;window.data.requests[0].status='approved';}if(b.action==='override')window.data.asset.value=b.amount;return {ok:true,json:async()=>({ok:true})};};window.renderValue();
 });
 // Edit buttons have distinct accessible names. Other action cards include a heading.
 async function click(text){
  await page.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>!b.disabled&&(b.getAttribute('aria-label')===t||(b.querySelector('strong')?.textContent??b.textContent).trim()===t)),{},text);
  await page.$$eval('button',(nodes,t)=>{
   const matches=nodes.filter(b=>!b.disabled&&(b.getAttribute('aria-label')===t||(b.querySelector('strong')?.textContent??b.textContent).trim()===t));
   if(matches.length!==1)throw new Error(`Expected one enabled button for "${t}", found ${matches.length}`);
   matches[0].click();
  },text);
 }
 async function chooseVat(label, value) {
  await page.click(`button[role="combobox"][aria-label="${label}"]`);
  const list = `[role="listbox"][aria-label="${label}"]`;
  await page.waitForSelector(list, {visible:true});
  const option = await page.waitForSelector(list + ` [role="option"]:nth-child(${value === 'Including VAT' ? 2 : 1})`);
  assert.equal(await option.$eval('span', span => span.textContent), value === 'Including VAT' ? 'Incl. VAT' : 'Excl. VAT');
  await option.click();
  await page.waitForSelector(list, {hidden:true});
 }
 async function fill(selector,value){await page.waitForSelector(selector);await page.$eval(selector,(n,v)=>{Object.getOwnPropertyDescriptor(n.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(n,v);n.dispatchEvent(new Event('input',{bubbles:true}));},value);}
 await click('Review suggestion');await page.waitForSelector('textarea');assert(await page.evaluate(()=>document.body.textContent.includes('Example Dealer')));await fill('textarea','Accept inspected value');await page.screenshot({path:'/tmp/value-approval.png'});await click('Approve value');await page.waitForFunction(()=>document.body.textContent.includes('Saved.'));assert.equal(await page.evaluate(()=>window.writes[0].proposalId),'proposal');
 await click('Incl. VAT');
 assert.equal(await page.$eval('button[aria-label="Edit current value"]',b=>b.previousElementSibling.textContent),'R 920 000');
 assert.equal(await page.$eval('button[aria-label="Edit replacement price"]',b=>b.previousElementSibling.textContent),'R 1 150 000');
 await click('Excl. VAT');
 assert.equal(await page.$eval('button[aria-label="Edit current value"]',b=>b.previousElementSibling.textContent),'R 800 000');
 await click('Refresh values');
 await click('Edit current value');
 assert(await page.$eval('[role="dialog"] > footer',footer=>[...footer.querySelectorAll('button')].some(b=>b.textContent==='Back')),'Back stays in the bottom action bar');
 await chooseVat('Current value VAT','Including VAT');assert.equal(await page.$eval('#current-value-input',n=>n.value),'','VAT toggle preserves an empty amount');
 await chooseVat('Current value VAT','Excluding VAT');await fill('#current-value-input','750000.25');
 for(let i=0;i<3;i++){await chooseVat('Current value VAT','Including VAT');await chooseVat('Current value VAT','Excluding VAT');}
 assert.equal(await page.$eval('#current-value-input',n=>n.value),'750 000.25','Repeated VAT switches preserve the canonical amount');
 await chooseVat('Current value VAT','Including VAT');await fill('#current-value-input','');await fill('#current-value-input','862500');await fill('textarea','Owner inspection');
 const writesBeforeBack=await page.evaluate(()=>window.writes.length);
 await click('Back');await click('Edit current value');
 assert.equal(await page.$eval('#current-value-input',n=>n.value),'862 500','Back preserves the displayed draft');
 assert.equal(await page.$eval('textarea',n=>n.value),'Owner inspection','Back preserves the reason');
 assert.equal(await page.evaluate(()=>window.writes.length),writesBeforeBack,'Navigation and VAT switches do not save');
 await click('Confirm value change');await page.waitForFunction(()=>window.data.asset.value===750000);
 assert.equal(await page.evaluate(()=>window.writes.at(-1).amount),750000,'VAT-inclusive current value saves excluding VAT');

 await click('Edit replacement price');
 await click('Preview change');
 await page.waitForSelector('textarea[aria-invalid="true"]');
 assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('textarea')),true);
 assert.equal(await page.evaluate(()=>window.writes.filter(w=>w.action==='previewReplacement').length),0);
 await chooseVat('Replacement price VAT','Including VAT');
 await page.waitForFunction(()=>document.querySelector('#replacement-price-input')?.value==='1 150 000');
 await fill('#replacement-price-input','1380000');
 await chooseVat('Replacement price VAT','Excluding VAT');
 await page.waitForFunction(()=>document.querySelector('#replacement-price-input')?.value==='1 200 000');
 await chooseVat('Replacement price VAT','Including VAT');
 await page.waitForFunction(()=>document.querySelector('#replacement-price-input')?.value==='1 380 000');
await fill('textarea','Updated replacement quotation');await click('Preview change');await page.waitForFunction(()=>document.body.textContent.includes('1 104 000'));await page.waitForFunction(()=>document.querySelector('h2')?.textContent.includes('Review replacement change'));
 assert.equal(await page.$('textarea'),null);
 await click('Back');
 await page.waitForSelector('#replacement-price-input');
 assert.equal(await page.$eval('#replacement-price-input',n=>n.value),'1 380 000');
 assert.equal(await page.$eval('textarea',n=>n.value),'Updated replacement quotation');
 assert.equal(await page.$eval('textarea',n=>n.getAttribute('aria-invalid')),'false');
 await click('Preview change');
 await page.waitForFunction(()=>document.querySelector('h2')?.textContent.includes('Review replacement change'));
 await page.setViewport({width:1366,height:768});
 assert.equal(await page.$eval('[role="dialog"] > div',n=>n.scrollHeight>n.clientHeight+1),false,'Review fits without scrolling on desktop');
 await page.screenshot({path:'/tmp/value-replacement.png'});
 await page.setViewport({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert(await page.$eval('[role="dialog"] > footer',n=>n.getBoundingClientRect().bottom<=innerHeight));
 await page.setViewport({width:1366,height:768});
 await page.click('[aria-label="Close action form"]');
 assert.equal(await page.evaluate(()=>window.valueClosed),1,'Top X closes directly from review');
 assert.equal(await page.evaluate(()=>window.writes.find(w=>w.action==='previewReplacement').replacementPrice),1200000);await click('Keep current value');await page.waitForFunction(()=>window.writes.some(w=>w.mode==='keep'));assert.equal(await page.evaluate(()=>window.writes.find(w=>w.mode==='keep').replacementPrice),1200000);
 await page.waitForFunction(()=>document.querySelector('h2')?.textContent.includes('Replacement price updated'));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Last approved starting value')||document.body.textContent.includes('No current-value suggestions')),false);
 assert.equal(await page.$eval('[role="dialog"] > div',n=>n.scrollHeight>n.clientHeight+1),false,'Completion fits without scrolling');
 await page.screenshot({path:'/tmp/value-replacement-complete.png'});
 await click('Done');assert.equal(await page.evaluate(()=>window.valueClosed),2);
 await page.setViewport({width:1440,height:1000});
 await page.evaluate(()=>window.renderValue(true));await fill('#suggested-value-input','850000');await fill('textarea','Professional inspection');await page.screenshot({path:'/tmp/value-suggestion-polished.png'});await click('Send suggestion');await page.waitForFunction(()=>document.body.textContent.includes('Suggestion sent.'));assert.equal(await page.evaluate(()=>window.writes.at(-1).action),'suggest');assert.equal(await page.evaluate(()=>window.data.asset.value),750000,'Suggestion does not mutate the live asset');
 await page.evaluate(()=>{
  const previous=window.fetch;window.scopeOwner=false;
  window.fetch=async(url,options)=>String(url).endsWith('/details')?{ok:true,json:async()=>({asset:{id:'asset',replacementPriceExVat:1000000},permissions:{owner:window.scopeOwner,replacementPrice:true,suggestValue:true}})}:String(url).endsWith('/corrections')?{ok:true,json:async()=>{window.writes.push(JSON.parse(options.body));return {correction:{status:'pending'}};}}:previous(url,options);
  window.renderSharedValue=(owner,field)=>{window.scopeOwner=owner;window.root.render(React.createElement(require('components/leads/SharedAssetValueDialog').default,{key:String(owner)+field,endpoint:'/api/asset-share-links/token/assets/asset',assetTitle:'2023 Tractor',field,onClose:()=>{}}));};
  window.renderSharedValue(false,'replacement');
 });
 await page.waitForFunction(()=>document.body.textContent.includes('Suggest replacement price'));
 await fill('#suggested-value-input','1150000');await fill('textarea','New supplier quotation');
 await click('Send suggestion');await page.waitForFunction(()=>document.body.textContent.includes('Sent to the owner for approval.'));
 assert.equal(await page.evaluate(()=>window.writes.at(-1).reason),'New supplier quotation');
 assert.equal(await page.evaluate(()=>window.data.asset.value),750000,'Replacement suggestion does not mutate current value');
 await page.evaluate(()=>window.renderSharedValue(true,'replacement'));
 await page.waitForFunction(()=>document.body.textContent.includes('Change replacement price'));
 await page.waitForFunction(()=>document.querySelector('#replacement-price-input')?.value==='1 200 000');
 assert.equal(await page.$$eval('button',nodes=>nodes.filter(n=>n.textContent==='Send suggestion').length),0,'Owner opens confirmed replacement flow');
 await page.evaluate(()=>window.renderSharedValue(true,'current'));
 await page.waitForFunction(()=>document.body.textContent.includes('Change current value'));
 assert(await page.evaluate(()=>[...document.querySelectorAll('button')].some(n=>n.textContent==='Confirm value change')));
 await page.evaluate(()=>{window.data.asset.manual=true;window.renderValue(true);});
 await page.waitForFunction(()=>document.body.textContent.includes('Update manual value'));
 await fill('#suggested-value-input','620000');await fill('textarea','Manual assessment');await click('Confirm update');
 await page.waitForFunction(()=>document.body.textContent.includes('Manual value updated.'));
 assert.equal(await page.evaluate(()=>window.writes.at(-1).confirmed),true);
 assert.equal(await page.evaluate(()=>window.writes.at(-1).revision),'v1');
 await page.evaluate(()=>{window.data.history=[{id:'previous',action:'Value manual update',actor_name:'Workshop',created_at:'2026-10-04',before_data:{amount:600000,replacementPrice:1000000},after_data:{amount:620000,reason:'Manual assessment'}}];window.renderValue();});
 await click('View history');await click('Restore previous manual value');await fill('textarea','Correct mistaken estimate');await click('Confirm restoration');
 await page.waitForFunction(()=>window.writes.at(-1).action==='restoreManual');assert.equal(await page.evaluate(()=>window.writes.at(-1).historyId),'previous');
 await page.evaluate(()=>{window.data.asset.manual=false;window.data.asset.baseline={amount:600000,actorName:'Owner',date:'2026-10-04',reason:'Approved'};window.renderValue();});
 await click('Return to Aim4price value');await fill('textarea','Use current Aim4price calculation');await click('Preview today’s value');await page.waitForFunction(()=>document.body.textContent.includes('Confirm return to Aim4price'));
 await page.screenshot({path:'/tmp/history-reset-preview.png'});await click('Confirm return to Aim4price');await page.waitForFunction(()=>window.writes.at(-1).action==='resetAim4price');assert.equal(await page.evaluate(()=>window.writes.at(-1).expectedValue),700000);
 await page.evaluate(()=>{
 window.historyItem={id:'event',category:'details',action:'Asset updated',actorName:'Example Workshop',source:'Leads',createdAt:'2026-10-04T10:00:00Z',before:{title:'Old tractor',year_model:2022,value:251100},after:{title:'2023 Tractor',year_model:2023,value:247050},recordId:'asset',recordTable:'asset_register_items',restorable:true,href:'/asset-register?assetId=asset'};
 window.fetch=async(url,options)=>{if(String(url).includes('format=pdf')){window.historyPdfUrl=String(url);return new Response('%PDF-test',{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="history.pdf"'}});}if(options?.method==='POST'){window.writes.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true})};}return {ok:true,json:async()=>({items:[window.historyItem,...Array.from({length:12},(_,i)=>({...window.historyItem,id:`older-${i}`,action:`Maintenance updated ${i+1}`,actorName:'Owner',category:'maintenance',restorable:false}))].filter(item=>!new URL(url,'https://example.test').searchParams.has('category')||item.category===new URL(url,'https://example.test').searchParams.get('category')),nextBefore:null})};};
 window.root.render(React.createElement(require('components/asset-register/AssetHistoryDialog').default,{endpoint:'/api/asset-register/asset',assetTitle:'2023 Tractor',assetSubtitle:'Year Model: 2023 • Usage: 1 300 hours • Condition: Good',onClose:()=>{}}));
 });
 await page.waitForSelector('details');
 await page.click('[aria-label="History category"] button:nth-child(5)');
 await page.waitForFunction(()=>document.body.textContent.includes('No recorded activity'));
 assert.equal(await page.$eval('[aria-label="History category"] button:nth-child(5)',node=>node.getAttribute('aria-pressed')),'true');
 await page.click('[aria-label="History category"] button:first-child');await page.waitForSelector('details');
 assert.equal(await page.$$eval('details[open]',nodes=>nodes.length),0);
 // The modal body owns scrolling; expanded history must not create a nested scroller.
 assert.equal(await page.$eval('[aria-label="History entries"]',node=>{
  const body=node.closest('[role="dialog"]')?.querySelector(':scope > div');
  return !!body && body.scrollHeight>body.clientHeight && ['auto','scroll'].includes(getComputedStyle(body).overflowY);
 }),true);
 assert.equal(await page.$eval('[aria-label="History entries"]',node=>getComputedStyle(node).overflowY),'visible');
 assert.equal(await page.$eval('[role="dialog"] > footer',node=>{
  const rect=node.getBoundingClientRect();
  return rect.top>=0 && rect.bottom<=window.innerHeight;
 }),true);
 await page.screenshot({path:'/tmp/asset-history-list.png'});
 await page.click('details:nth-of-type(1) summary');await page.click('details:nth-of-type(2) summary');
 assert.equal(await page.$$eval('details[open]',nodes=>nodes.length),1);
 assert.equal(await page.$eval('details:nth-of-type(2)',node=>node.open),true);
 await fill('input[type="search"]','Example Workshop');
 assert.equal(await page.$$eval('details',nodes=>nodes.length),1);
 await click('Download PDF');await page.waitForFunction(()=>window.historyPdfUrl);assert.ok((await page.evaluate(()=>window.historyPdfUrl)).includes('search=example+workshop'));
 await page.click('details summary');assert.equal(await page.$$eval('details[open]',nodes=>nodes.length),1);
 await page.click('details summary');assert.equal(await page.$$eval('details[open]',nodes=>nodes.length),0);
 await fill('input[type="search"]','no such event');assert.equal(await page.$$eval('details',nodes=>nodes.length),0);
 await fill('input[type="search"]','2022');assert.equal(await page.$$eval('details',nodes=>nodes.length),13);
 await fill('input[type="search"]','Example Workshop');await page.click('details summary');
 assert.equal(await page.$$eval('details[open] a',nodes=>nodes.length),0);

 // History remains wide on desktop and readable without arrows on native phones.
 for(const width of [1440,768,390,320]){
  await page.setViewport({width,height:1000});
  const geometry=await page.$eval('[role="dialog"]',dialog=>({width:dialog.getBoundingClientRect().width,overflow:dialog.scrollWidth-dialog.clientWidth,arrows:dialog.textContent.includes('→'),clipped:[...dialog.querySelectorAll('dl dd')].some(node=>node.scrollWidth>node.clientWidth+2)}));
  assert(geometry.width<=width,`History fits ${width}px viewport`);
  if(width===1440)assert(geometry.width>=1000,'History uses the wider desktop surface');
  assert(geometry.overflow<=2&&!geometry.clipped,`History values fit at ${width}px`);
  assert.equal(geometry.arrows,false);
  assert.equal(await page.$$eval('details[open] dd small',nodes=>nodes.map(node=>node.textContent).join(',')),'Before,After,Before,After,Before,After');
  assert.equal(await page.$eval('details[open]',node=>node.textContent.includes('R 251 100 · excl. VAT')&&node.textContent.includes('R 247 050 · excl. VAT')),true);
 }
 await page.setViewport({width:1440,height:1000});
 await page.screenshot({path:'/tmp/asset-history-expanded.png'});
 const writesBeforeRetract=await page.evaluate(()=>window.writes.length);
 await click('Retract');await click('Cancel');assert.equal(await page.evaluate(()=>window.writes.length),writesBeforeRetract,'Cancel never writes');
 await click('Retract');await page.screenshot({path:'/tmp/asset-history-review.png'});
 await page.evaluate(()=>{window.successfulHistoryFetch=window.fetch;window.fetch=async(url,options)=>options?.method==='POST'?{ok:false,json:async()=>({error:'Newer changes exist. Open Update asset to review them.'})}:window.successfulHistoryFetch(url,options);});
 await click('Retract');await page.waitForFunction(()=>document.querySelector('[role="alert"]')?.textContent.includes('Newer changes'));
 assert.equal(await page.$eval('[role="dialog"]',d=>d.textContent.includes('Retract this change?')),true);
 await page.evaluate(()=>{window.fetch=window.successfulHistoryFetch;});
 await click('Retract');await page.waitForFunction(()=>document.body.textContent.includes('Change retracted.'));
 assert.deepEqual(await page.evaluate(()=>window.writes.at(-1)),{eventId:'event',confirmed:true});
 await page.evaluate(()=>{window.historyItem={...window.historyItem,category:'values',action:'Value overridden',before:{value:327133},after:{value:300000,reason:'Might be a bit too high for market conditions.'},restorable:false,valueRestorable:true};window.fetch=async(url,options)=>{const body=options?.body?JSON.parse(options.body):null;if(body){window.writes.push(body);return {ok:true,json:async()=>body.action==='previewValueRestore'?{currentValue:300000,previousValue:327133,manual:false,revision:'restore-v1'}:{ok:true}};}return {ok:true,json:async()=>({items:[window.historyItem],nextBefore:null})};};window.root.render(React.createElement(require('components/asset-register/AssetHistoryDialog').default,{key:'value-restore',endpoint:'/api/asset-register/asset',assetTitle:'2022 New Holland TT4.90 4WD Openstation',assetSubtitle:'Year Model: 2022 • Usage: 1 300 hours • Condition: Good',onClose:()=>{}}));});
 await page.waitForFunction(()=>document.body.textContent.includes('Value overridden'));await page.click('details summary');await page.screenshot({path:'/tmp/history-value-spacing.png'});assert.equal(await page.$eval('[role="dialog"]',d=>d.scrollWidth>d.clientWidth+1),false);await click('Restore');await page.waitForFunction(()=>document.body.textContent.includes('Restore previous value?'));
 assert.equal(await page.$eval('[role="dialog"]',d=>d.textContent.includes('Review values')),false);await page.screenshot({path:'/tmp/simple-value-restore.png'});await click('Cancel');await click('Restore');await page.waitForFunction(()=>document.body.textContent.includes('Restore previous value?'));await click('Restore');await page.waitForFunction(()=>document.body.textContent.includes('Previous value restored.'));assert.equal(await page.evaluate(()=>window.writes.filter(w=>w.action==='restoreValue').at(-1).expectedValue),327133);

 assert.equal(await page.evaluate(()=>window.writes.at(-1).eventId),'event');
 // Central management corrections preview effects, require a reason and restore the same item.
 for(const [action,restoreAction,category] of [['Retract cost','Restore item','costs'],['Retract fuel entry','Restore item','fuel'],['Undo completion','Restore completion','maintenance'],['Retract schedule','Restore schedule','maintenance']]){
  await page.evaluate(({action,restoreAction,category})=>{
   window.recordRetracted=false;window.recordWrites=[];
   window.fetch=async(url,options)=>{const body=options?.body?JSON.parse(options.body):null;
    if(body?.action==='previewRecordCorrection')return {ok:true,json:async()=>({title:window.recordRetracted?restoreAction:action,effect:'Linked totals and records are corrected together. History is retained.',details:{supplier_name:'Example Workshop',total_inc_vat:1150},revision:window.recordRetracted?'restore-v1':'retract-v1',restoring:window.recordRetracted})};
    if(body){window.recordWrites.push(body);window.recordRetracted=!window.recordRetracted;return {ok:true,json:async()=>({ok:true})};}
    return {ok:true,json:async()=>({items:[{id:'event',category,action:'Recorded item',actorName:'Owner',source:'Owner',createdAt:'2026-10-04T10:00:00Z',before:{},after:{total_inc_vat:1150},recordId:'record',recordTable:'asset_invoices',restorable:false,recordAction:window.recordRetracted?restoreAction:action,recordState:window.recordRetracted?'Retracted':undefined}],nextBefore:null})};
   };
   window.root.render(React.createElement(require('components/asset-register/AssetHistoryDialog').default,{key:action,endpoint:'/api/asset-register/asset',assetTitle:'2023 Tractor',onClose:()=>{}}));
  },{action,restoreAction,category});
  await page.waitForSelector('details');await page.click('details summary');await click(action);await page.waitForSelector('textarea');
  assert.equal(await page.$$eval('button',(nodes,text)=>nodes.find(n=>n.textContent===text).disabled,action),true);
  await click('Cancel');assert.equal(await page.evaluate(()=>window.recordWrites.length),0);
  await click(action);await page.waitForSelector('textarea');await fill('textarea','Duplicate entry');
  for(const width of [1440,390,320]){await page.setViewport({width,height:1000});assert.equal(await page.$eval('[role="dialog"]',d=>d.scrollWidth<=d.clientWidth+2),true);}
  await page.screenshot({path:'/tmp/history-record-correction-mobile.png'});await page.setViewport({width:1440,height:1000});
  await click(action);await page.waitForFunction(()=>document.body.textContent.includes('Correction saved.'));
  assert.deepEqual(await page.evaluate(()=>window.recordWrites[0]),{eventId:'event',confirmed:true,action:'correctRecord',revision:'retract-v1',reason:'Duplicate entry'});
  if(!await page.$('details[open]'))await page.click('details summary');await click(restoreAction);await page.waitForSelector('textarea');await fill('textarea','Restore original entry');await click(restoreAction);
  await page.waitForFunction(()=>document.body.textContent.includes('Item restored.'));assert.equal(await page.evaluate(()=>window.recordWrites.length),2);assert.equal(await page.evaluate(()=>window.recordWrites[1].revision),'restore-v1');
 }
 await page.evaluate(()=>{
  window.data.requests=[{id:'proposal',amount:800000,reason:'Inspected equipment',actor_name:'Example Dealer',status:'pending',submitted_value:700000}];
  window.fetch=async()=>({ok:true,json:async()=>structuredClone(window.data)});
  window.root.render(React.createElement(require('components/asset-register/AssetValueDialog').default,{key:'deep-review',endpoint:'/api/fixture/value',initialRequestId:'proposal',assetTitle:'2023 Tractor',onClose:()=>{}}));
 });
 await page.waitForFunction(()=>document.body.textContent.includes('Approve value'));
 await page.evaluate(()=>{window.data.requests[0].status='approved';window.data.requests[0].decided_by_name='Owner';window.data.requests[0].decided_at='2026-10-05T10:00:00Z';window.dispatchEvent(new Event('focus'));});
 await page.waitForFunction(()=>document.body.textContent.includes('Already approved by Owner'));
 assert.equal(await page.$$eval('button',nodes=>nodes.some(n=>n.textContent==='Approve value')),false);
 await page.screenshot({path:'/tmp/value-already-addressed.png'});
 await page.evaluate(()=>{
  window.reminder={record:{id:'maintenance',assetId:'asset',assetTitle:'2023 Tractor',assetKind:'tractor',assetMeta:'Year Model: 2023 • Usage: 1 300 hours • Condition: Good',maintenanceType:'service',title:'Oil service',status:'upcoming',triggerType:'usage',dueUsage:1500,currentUsage:1300,usageMetric:'hours',computedStatusLabel:'Due soon'},scheduledBy:'Example Workshop',canComplete:true};
  window.fetch=async url=>({ok:true,json:async()=>String(url).includes('checklist')?{items:[]}:structuredClone(window.reminder)});
  window.root.render(React.createElement(require('components/MaintenanceReminderDialog').default,{id:'maintenance'}));
 });
 await page.waitForFunction(()=>document.body.textContent.includes('Scheduled by Example Workshop'));
 assert(await page.$$eval('button',nodes=>nodes.some(n=>n.textContent==='Complete service')), 'upcoming maintenance must offer completion');
 await page.screenshot({path:'/tmp/maintenance-reminder.png'});
 await click('Complete service');await page.waitForSelector('input');
 await page.evaluate(()=>{window.reminder.record.status='done';window.reminder.record.completedBy='Example Workshop';window.dispatchEvent(new Event('focus'));});
 await page.waitForFunction(()=>document.body.textContent.includes('Already completed'));
 assert.equal(await page.$$eval('button',nodes=>nodes.some(n=>n.textContent==='Complete service')),false);
 await page.screenshot({path:'/tmp/maintenance-already-completed.png'});
 assert.deepEqual(errors,[]);console.log('PASS value approval, manual edits, reset preview, history restoration, and shared value flows');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
