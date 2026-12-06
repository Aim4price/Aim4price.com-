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


add('components/leads/SharedAssetExport');
add('components/asset-register/SharedAssetCards');
add('components/SharedAudienceRegister');
add('app/leads/SharedPaperworkCard');
add('components/SharedEnquiryLanding');
add('app/business/BusinessSharedAssets');
add('components/SiteWorkspaceZoom.module.css');
sheets.push(fs.readFileSync(path.join(root,'app/asset-register-view-tuning.css'),'utf8'));
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>window.refreshFixture?.(),push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';


(async()=>{
 const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 try {
 const page=await browser.newPage();await page.setViewport({width:1440,height:1100});
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.addScriptTag({content:runtime+'window.fixtureRoot=ReactDOM.createRoot(document.getElementById("app"));'});
 await page.evaluate(()=>{
  window.sent=[];window.renderedText=[];window.receipts=[];window.dismissals=[];
  const fillText=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(text,...rest){window.renderedText.push(text);return fillText.call(this,text,...rest);};
  window.fetch=async(url,options)=>{if(url==='/api/received-register/messages'){window.dismissals.push({method:options.method,...JSON.parse(options.body)});return new Response(null,{status:204});}if(url==='/api/received-register/read'){window.receipts.push(JSON.parse(options.body));if(window.failNextReceipt){window.failNextReceipt=false;return new Response(null,{status:503});}return new Response(null,{status:204});}if(url.endsWith('/documents'))return Response.json({documents:[{id:'f1',title:'Policy schedule.pdf'}]});if(url.includes('/activity?'))return new Response(null,{status:204});if(url.endsWith('.pdf'))return new Response('%PDF-fixture',{headers:{'Content-Type':'application/pdf'}});const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle=url.includes('red')?'red':'blue';x.fillRect(0,0,400,300);const b=await new Promise(r=>c.toBlob(r));return new Response(b,{headers:{'Content-Type':'image/png'}});};
  Object.defineProperty(navigator,'canShare',{value:()=>true,configurable:true});
  Object.defineProperty(navigator,'share',{value:async data=>window.sent.push(data),configurable:true});
  window.assets=[{title:'Landini Super 110',serialNumber:'RED-17',yearModel:2024,usage:'439 hours',condition:'Good',valueExVat:404600,replacementPriceExVat:700000,publicUrl:null,photoUrls:['https://photo.test/red.png']},{title:'New Holland T6',serialNumber:'BLUE-19',yearModel:2022,usage:'850 hours',condition:'Good',valueExVat:500000,replacementPriceExVat:800000,publicUrl:null,photoUrls:['https://photo.test/blue.png']}];
  window.assets.splice(1,0,{...window.assets[0],title:'No photos',photoUrls:[]});window.assets[0].photoUrls.push('https://photo.test/red2.png');
  window.fixtureRoot.render(React.createElement(require('components/asset-register/AssetExternalShare').default,{shareName:'Farm tractors',assets:window.assets,reportFiles:[{id:'group-report',kind:'report',label:'Fleet report',description:'Group report',fileName:'fleet-report.pdf',url:'https://photo.test/fleet.pdf'}],onAddAim4priceReport:()=>{},onRemoveAim4priceReport:()=>{}}));
 });
 const click=async text=>{await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>(b.textContent.trim()===text||b.querySelector('strong')?.textContent===text)&&!b.disabled),{},text);await page.evaluate(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text).click(),text);};
 await page.waitForSelector('textarea');await page.$eval('textarea',e=>{e.focus();e.setSelectionRange(e.value.length,e.value.length);});await page.keyboard.type('\nPlease quote for these tractors.');
 await page.click('input[type="checkbox"]');await page.waitForFunction(()=>!document.body.textContent.includes('Preparing attachments')&&document.body.textContent.includes('3 photos'));
 assert((await page.$eval('textarea',e=>e.value)).endsWith('Please quote for these tractors.'),'Attachment selection preserves edits');
 await click('WhatsApp');await page.waitForSelector('dialog[open]');await page.click('dialog[open] input[type="checkbox"]');await click('Continue to WhatsApp');
 await page.waitForFunction(()=>window.sent.length===1);
 const result=await page.evaluate(async()=>{
  const data=window.sent[0];const colors=[];const dimensions=[];
  for(const f of data.files.filter(f=>f.type==='image/jpeg')){const b=await createImageBitmap(f);dimensions.push([b.width,b.height]);const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const x=c.getContext('2d');x.drawImage(b,0,0);colors.push([...x.getImageData(320,250,1,1).data]);b.close();}
  return {text:data.text,names:data.files.map(f=>f.name),colors,dimensions,labels:window.renderedText};
 });
 assert.match(result.text,/1\. Landini Super 110/);assert.match(result.text,/2\. No photos/);assert.match(result.text,/3\. New Holland T6/);assert(result.text.endsWith('Please quote for these tractors.'));assert.equal(result.names.length,4);assert.equal(result.names[3],'fleet-report.pdf');
 assert(result.names[0].includes('RED-17')&&result.names[2].includes('BLUE-19'));
 assert(result.colors[0][0]>200&&result.colors[0][2]<30);assert(result.colors[2][2]>200&&result.colors[2][0]<30);
 assert.deepEqual(result.dimensions,[[400,300],[400,300],[400,300]],'Full photos retain their aspect ratio');
 assert.deepEqual(result.labels,['1','1','3'],'Every photo uses its asset number, not its photo position; no details are drawn');
 const card=await page.evaluate(async()=>Array.from(new Uint8Array(await window.sent[0].files[0].arrayBuffer())));fs.writeFileSync('/tmp/asset-share-card.jpg',Buffer.from(card));
 // All five photos from one asset keep the same asset number.
 const pages=await page.evaluate(async()=>{
  window.renderedText=[];const photo=await (await fetch('https://photo.test/red.png')).blob();const files=Array.from({length:5},()=>new File([photo],'original.png',{type:'image/png'}));
  return (await require('lib/asset-share-cards').createAssetShareCards(window.assets[0],files,0)).map(f=>f.name);
 });assert.equal(pages.length,5);assert(pages.every(n=>n.includes('RED-17')));assert.deepEqual(await page.evaluate(()=>window.renderedText),['1','1','1','1','1']);
 await click('Reset message');assert((await page.$eval('textarea',e=>e.value)).includes('Landini Super 110'));
 await page.screenshot({path:'/tmp/editable-outside-share.png'});
 // Both entry points use the same card. Manage starts with the permitted asset actions.
 for (const fromInbox of [true,false]) {
   await page.evaluate(fromInbox=>{
     const item={...window.assets[0],assetId:'test-tractor',serialNumber:'SKB 19',selectedMethod:'aim4price',updatedAtIso:'2026-10-20T12:00:00Z'};
     ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{
       canRemove:fromInbox,initialAssetId:fromInbox ? item.assetId : undefined,
       request:React.createElement('p',null,'Please review this tractor.'),
       roleAccess:{audience:'Owner',canDownload:false,actions:['upload'],showFiles:true},
       guestReturnTo:fromInbox ? undefined : '/asset-share/fixture?open=1',shareToken:'fixture',
       share:{createdAt:'2026-10-01',senderName:'Farm',assets:[item]},
     })));
   },fromInbox);
   const card='#asset-test-tractor [data-shared-register-card]';
   const toggle=card+' button[aria-expanded]';
   await page.waitForSelector(toggle);
   assert.ok(await page.$eval(card,el=>parseFloat(getComputedStyle(el).paddingLeft)<=24),'Shared card starts at its normal content inset');
   assert.equal(await page.$eval(toggle,b=>b.getAttribute('aria-expanded')),'false');
   assert.doesNotMatch(await page.$eval('main',e=>e.innerText),/Enquiry from|Please review|Remove from Shared Assets/);
   const cardText=await page.$eval(card,e=>e.innerText);
   assert.match(cardText,/atASSET value/);
   assert.match(cardText,/Updated 20 Oct 2026/);
   const share=await page.$eval(card,b=>{
     const button=Array.from(b.querySelectorAll('button')).find(b=>b.textContent.trim()==='Share');
     return button ? {disabled:button.disabled} : null;
   });
   assert.deepEqual(share,{disabled:fromInbox});
   if(!fromInbox){
     await click('Share');
     await page.waitForSelector('dialog[open]');
     assert.match(await page.$eval('dialog[open]',e=>e.innerText),/Sign in to share/);
     await page.click('[aria-label="Back to enquiry"]');
   }
   await page.click(toggle);
   await page.waitForFunction(()=>document.querySelector('[data-shared-register-card]').textContent.includes('SKB 19'));
   const addDocument=card+' [data-asset-return-action="add-document"]';
   await page.waitForSelector(addDocument);
   const row=await page.$eval(addDocument,b=>({
     text:b.parentElement.innerText,
     icons:b.parentElement.querySelectorAll('svg').length,
     height:b.getBoundingClientRect().height,
     rounded:parseFloat(getComputedStyle(b).borderRadius)>0,
   }));
   assert.match(row.text,/Documents/);assert.equal(row.icons,2);assert(row.height>=40 && row.rounded);
   if(fromInbox){
     await page.click(card+' [data-tooltip="View documents"]');
     await page.waitForSelector('[role="dialog"] button[aria-label="Preview Policy schedule.pdf"]');
     await page.click('[aria-label="Close Documents"]');
   }else{
     await page.click(addDocument);
     await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Sign in to access asset documents'));
     assert.equal(await page.$('button[aria-label="Preview Policy schedule.pdf"]'),null);
     await page.click('[aria-label="Close action form"]');
   }
   await page.click(toggle);
   await page.click(card+' button[aria-label^="Manage "]');
   await page.waitForSelector('[role="dialog"]');
   const contents=await page.$eval('[role="dialog"]',e=>e.innerText);
   assert.doesNotMatch(contents,/Please review this tractor|Summary|Documents|Add document/);
   assert.doesNotMatch(contents,/Remove from Shared Assets|Back to Shared Assets|Email owner|^Download$/m);
   await page.click('[aria-label="Close lead management"]');
 }
 // The same owner-style workspace surrounds direct links and business inbox members.
 for (const width of [1440,390]) {
   await page.setViewport({width,height:1000});
   const groupName=width===390 ? 'Agricultural machinery and implements for the northern farms' : 'Tractors';
   const primaryTitle=width===390 ? '2024 Landini Super 110 + Front Loader with the full set of front loader accessories fitted' : '2024 Landini Super';
   await page.evaluate(({groupName,primaryTitle}) => {
     const assets = window.assets.slice(0,2).map((a,i) => ({...a,assetId:'machine-'+i,title:i ? 'Loader' : primaryTitle,
       serialNumber:i ? 'CAW 35092' : 'SKB 19',brandName:i ? 'Fiat' : 'Landini',modelName:i ? 'Compact' : 'Super',yearModel:i ? 2020 : 2024}));
     ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{
       key:'group-'+innerWidth,readOwner:'farm',shareToken:'group-fixture',share:{senderName:'Example Farm',umbrellaName:groupName,createdAt:'2026-10-01',assets},
       groups:Object.fromEntries(assets.map((a,i)=>[a.assetId,{key:'group',name:groupName,primary:i===0,counted:i===0,combined:true,position:i}])),
       workspaceMessages:[{unread:true,attention:'issue',id:'1',assetId:'machine-0',assetTitle:assets[0].title,title:'Owner message',text:'Inspect the loader',date:'2026-10-01',author:'Farm'},
         {unread:true,id:'second',assetId:'machine-1',assetTitle:'Loader',title:'Next service',text:'Book it in',date:'2026-10-02',author:'Farm'},
         {unread:true,id:'2',assetId:'unshared',assetTitle:'Unshared',title:'Private',text:'Outside the shared register',date:'2026-10-02',author:'Other'}],
     })));
   },{groupName,primaryTitle});
   const workspace='[data-shared-register-workspace]';
   await page.waitForFunction(()=>window.receipts.at(-1)?.ids.length===0);
   assert.equal(await page.$eval(workspace+' h1',el=>el.textContent),'Example Farm');
   assert.deepEqual(await page.$$eval(workspace+' h1',nodes=>nodes.length),1);
   const headerActions = await page.$$eval(workspace+' header button', buttons => buttons.map(button => ({
     label: button.querySelector('span')?.textContent,
     path: button.querySelector('svg path')?.getAttribute('d'),
     iconHidden: button.querySelector('svg')?.getAttribute('aria-hidden'),
   })));
   assert.deepEqual(headerActions, [
     {label:'Summary',path:'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7',iconHidden:'true'},
     {label:'Filters',path:'M4 5h16M7 12h10M10 19h4',iconHidden:'true'},
   ]);
   assert.equal(await page.$('button[title="Downloads have not been shared"]'),null);
   const group='[data-shared-register-group]';
   await click('Grouped');
   assert.equal(await page.$('[data-shared-register-card]'),null,'Groups start collapsed');
   const groupHeader=await page.$eval(group, el => {
     const card=el.querySelector('section'), summary=card.firstElementChild, header=summary.firstElementChild, identity=header.firstElementChild;
     const actions=[...header.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
     const headingBox=identity.getBoundingClientRect(), cardBox=card.getBoundingClientRect(), footer=summary.lastElementChild;
     return {icon:!!identity.querySelector('svg'), footerIcon:!!footer.firstElementChild.querySelector('svg'), title:identity.querySelector('h2').textContent,
       actionTop:actions[0].top, headingBottom:headingBox.bottom, aligned:actions.every(box=>Math.abs(box.top-actions[0].top)<=1),
       centered:Math.abs(headingBox.top+headingBox.height/2-actions[0].top-actions[0].height/2)<=2,
       fits:card.scrollWidth<=card.clientWidth+1 && cardBox.width>=el.getBoundingClientRect().width-2 && actions.every(box=>box.left>=cardBox.left && box.right<=cardBox.right),
       preview:footer.firstElementChild.innerText.replace(/\s+/g,' '), separate:footer.getBoundingClientRect().top>=header.getBoundingClientRect().bottom-1};
   });
   assert.equal(groupHeader.title,groupName);
   assert.ok(!groupHeader.icon && !groupHeader.footerIcon && groupHeader.aligned && groupHeader.fits && groupHeader.separate,JSON.stringify(groupHeader));
   assert.ok(width===1440 ? groupHeader.centered : groupHeader.actionTop>=groupHeader.headingBottom,JSON.stringify(groupHeader));
   assert.equal(groupHeader.preview,primaryTitle+' +1 more');
   const summary=await page.$eval(group,el=>el.innerText.replace(/\s+/g,' '));
   assert.doesNotMatch(summary,/\b2 (?:grouped )?assets\b|Combined group/);
   assert.match(summary,/Only primary asset counted/);
   assert.match(summary,/1 to check/);
   assert.match(summary,/R 404 600/);
   const layout=await page.$eval(workspace,el=>{
     const view=el.querySelector('[aria-label="Choose Asset Register view"]'), toolbar=el.querySelector('[aria-label="Search shared assets"]').closest('label').parentElement;
     return {beforeSwitch:view.getBoundingClientRect().top-el.querySelector('header').getBoundingClientRect().bottom,
       afterSearch:el.querySelector('[data-shared-register-group]').getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom,
       activeColor:getComputedStyle(view.querySelector('[aria-pressed="true"]')).color};
   });
   assert.ok(layout.beforeSwitch>0 && layout.beforeSwitch<=24 && layout.afterSearch>0 && layout.afterSearch<=24,'Owner spacing at '+width+': '+JSON.stringify(layout));
   assert.notEqual(layout.activeColor,'rgb(255, 255, 255)','Active register view uses the pale owner treatment');
   await page.screenshot({path:'/tmp/aim4price-group-collapsed-'+width+'.png'});
   await page.click(group+' button[aria-label="Show incl. VAT"]');
   assert.match(await page.$eval(group,e=>e.innerText.replace(/\s+/g,' ')),/R 465 290.*Incl\. VAT/);
   await page.click(group+' button[aria-label="Show excl. VAT"]');
   await click('Open');
   const panelSelector=group+' section > [id]';
   async function checkGroupFit() {
     const layout=await page.$eval(panelSelector, panel => {
       const frame=panel.parentElement.getBoundingClientRect();
       return [...panel.querySelectorAll('[data-shared-register-card]')].map(card => {
         const box=card.getBoundingClientRect();
         const actions=[...card.querySelectorAll('button')].filter(button=>button.getClientRects().length);
         return {left:box.left-frame.left,right:frame.right-box.right,top:box.top,bottom:box.bottom,
           fits:actions.every(button=>{
             const action=button.getBoundingClientRect();
             return action.left>=frame.left && action.right<=frame.right;
           })};
       });
     });
     assert.equal(layout.length,2);
     for(const member of layout) {
       assert.ok(member.left>=6 && member.left<=20 && Math.abs(member.left-member.right)<=1 && member.fits,
         'Group member must fit with even gutters at '+width+'px: '+JSON.stringify(member));
     }
     assert.ok(layout[1].top-layout[0].bottom>=6 && layout[1].top-layout[0].bottom<=20);
   }
   await checkGroupFit();
   const memberToggle=panelSelector+' [data-shared-register-card] button[aria-expanded]';
   await page.click(memberToggle);
   assert.equal(await page.$eval(memberToggle,button=>button.getAttribute('aria-expanded')),'true');
   await checkGroupFit();
   await page.click(memberToggle);

   await click('Hide details');assert.equal(await page.$('[data-shared-register-card]'),null);
   await click('Manage');await page.waitForSelector('[role="dialog"]');assert.match(await page.$eval('[role="dialog"]',e=>e.innerText),/Loader/);
   await page.click('[data-modal-close]');
   await page.type('[aria-label="Search shared assets"]','caw35092');
   assert.match(await page.$eval(group,el=>el.innerText),/Loader/);
   assert.doesNotMatch(await page.$eval(group,el=>el.innerText),/\+0 more|1 asset\b/);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});await page.keyboard.press('Backspace');
   await click('Individual');assert.equal(await page.$(group),null);
   await page.type('[aria-label="Search shared assets"]','caw35092');
   assert.deepEqual(await page.$$eval('[data-shared-register-card] h2',ns=>ns.map(n=>n.textContent)),['Loader']);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});
   await page.keyboard.type('fiat compact');
   assert.equal(await page.$$eval('[data-shared-register-card]',n=>n.length),1);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});await page.keyboard.press('Backspace');
   await click('Summary');await page.waitForSelector('[role="dialog"]');assert.match(await page.$eval('[role="dialog"]',el=>el.innerText),/2 assets/);
   await page.click('[data-modal-close]');
   await click('Filters');await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Filter assets'));
   await page.keyboard.press('Escape');
   const messageToggle=workspace+' [aria-label="Choose Asset Register view"] button';
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/2 new updates/);
   const isRed=element=>{const [r,g,b]=getComputedStyle(element).backgroundColor.match(/\d+/g).map(Number);return r>g && r>b;};
   assert.ok(await page.$eval(messageToggle,isRed),'Unread toggle is red on the Assets view');
   await click('Messages & Notes');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),[]);
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),2);
   assert.ok(await page.$eval(messageToggle,isRed),'Unread toggle stays red on the messages view');
   assert.ok(await page.$eval('[data-message-banner][data-unread="true"]',isRed),'Unread card is red');
   assert.equal(await page.$('[data-shared-register-card]'),null);
   assert.doesNotMatch(await page.$eval(workspace,e=>e.textContent),/Outside the shared register/);
   await page.click('[aria-label="Open message: Owner message"]');await page.waitForSelector('[role="dialog"]');
   assert.match(await page.$eval('[role="dialog"]',el=>el.innerText),/Inspect the loader/);
   await page.click('[aria-label="Close message"]');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),['1']);
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/1 new update/);
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),1);
   await page.evaluate(()=>{window.failNextReceipt=true;});
   await page.click('[aria-label="Open message: Next service"]');
   await page.waitForSelector('[role="dialog"] [role="alert"]');
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/1 new update/);
   await click('Try again');
   await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Up to date'),{},messageToggle);
   await page.click('[aria-label="Close message"]');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),['second']);
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/Up to date/);
   assert.equal(await page.$eval(messageToggle,b=>b.dataset.unread),'false');
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),0);
   await click('Assets');await click('Grouped');await click('Open');
   assert.equal(await page.$$eval('[data-shared-register-card]',n=>n.length),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Workspace fits the viewport at '+width+'px');
   if(width>1000) assert.ok(await page.$eval(workspace+' header',el=>{const controls=[...el.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return controls.length===2 && controls.every(r=>r.width>el.clientWidth*.44 && r.top===controls[0].top);}),'Two full-width desktop actions');
   await page.screenshot({path:'/tmp/aim4price-shared-register-'+width+'.png'});
 }
 await page.setViewport({width:1440,height:1100});
 // Keep a large delivery compact on the card and show every authorised asset in the reader.
 await page.evaluate(()=>{
   const names=['Tractor, with loader',...Array.from({length:22},(_,i)=>'Machine '+(i+2))];
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default,{
     key:'message-list',businessName:'Example Farm',readOwner:'farm',assets:[],messages:[
       {id:'share:one',kind:'share',title:'Assets shared',assetTitle:'',author:'Example Farm',date:'2026-12-03',text:'23 assets shared',sharedAssets:names},
     ],
   })));
 });
 await click('Messages & Notes');
 const feed='[aria-label="Shared messages and notes"]';
 assert.match(await page.$eval(feed,el=>el.innerText),/23 assets shared/);
 assert.doesNotMatch(await page.$eval(feed,el=>el.innerText),/Machine 23/);
 await page.screenshot({path:'/tmp/aim4-shared-messages-list.png'});
 await page.click(feed+' button[aria-haspopup="dialog"]');
 assert.equal(await page.$$eval('[role="dialog"] li',els=>els.length),23);
 await page.screenshot({path:'/tmp/aim4-shared-messages-detail.png'});
 assert.equal(await page.$eval('[role="dialog"] li',el=>el.textContent),'Tractor, with loader');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role="dialog"]',{hidden:true});
 assert.ok(await page.$eval(feed+' button',el=>el===document.activeElement));
 const trash=feed+' [data-action="delete"]';
 await page.click(trash);await page.waitForSelector('dialog[open]');
 assert.match(await page.$eval('dialog[open]',el=>el.innerText),/Remove this message/);
 await click('Keep message');
 assert.equal(await page.evaluate(()=>window.dismissals.length),0);
 await page.click(trash);await click('Remove message');
 await page.waitForFunction(()=>document.querySelector('[aria-label="Shared messages and notes"]')?.textContent.includes('No messages'));
 assert.deepEqual(await page.evaluate(()=>window.dismissals),[{method:'DELETE',id:'share:one',owner:'farm'}]);
 assert.match(await page.$eval('[aria-label="Choose Asset Register view"]',el=>el.innerText),/0 updates/);
 // A fresh visit always shows the sender, including visits with an old opened URL.
 for (const [key,width] of [['first-visit',1440],['new-visit',390]]){
   await page.setViewport({width,height:900});
   await page.evaluate(key=>{
     function Opened(){React.useEffect(()=>{window.entryOpens=(window.entryOpens||0)+1;},[]);return React.createElement('section',{'data-opened-fixture':true},'Shared register');}
     ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedEnquiryLanding').default,{
       key,returnTo:'/asset-share/example?open=1',access:'active',
       summary:{senderName:'Skimmelkrans Boerdery',assetCount:5},
       protectedShares:[{token:'protected-example',date:'16 Nov 2026, 09:15'}],
     },React.createElement(Opened))));
   },key);
   assert.equal(await page.$('[data-opened-fixture]'),null);
   assert.equal(await page.evaluate(()=>window.entryOpens||0),key==='first-visit'?0:1);
   assert.equal(await page.$eval('main',el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await page.$eval('h1',el=>el.textContent),'Asset details. Shared with you.');
   assert.equal(await page.$eval('h1 + p',el=>el.textContent),'Shared by Skimmelkrans Boerdery');
   assert.equal(await page.$eval('h1 + p + p',el=>el.textContent),'5 assets shared');
   assert.equal(await page.$$eval('h1 + p + p svg rect',nodes=>nodes.length),4);
   assert.equal(await page.$eval('main button',el=>el.textContent),'Open');
   assert.match(await page.$eval('a[href="/asset-share/protected-example"]',el=>el.innerText),/Open protected share[\s\S]*16 Nov/);
   const layout=await page.evaluate(()=>{
     const copy=document.querySelector('main section').getBoundingClientRect();
     const open=document.querySelector('main button').getBoundingClientRect();
     return {width:open.width,height:open.height,verticalGap:open.top-copy.bottom,horizontalGap:open.left-copy.right,
       centerOffset:Math.abs((open.top+open.height/2)-(copy.top+copy.height/2)),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.equal(layout.overflow,false);
   if(width===390) assert.ok(layout.verticalGap>=24 && layout.height<110);
   else {
     assert.ok(layout.horizontalGap>=80 && layout.centerOffset<1);
     assert.ok(Math.abs(layout.height-layout.width*3/4)<1,'Desktop Open tile follows the 4:3 proportions');
   }
   await page.screenshot({path:'/tmp/aim4-welcome-'+width+'.png'});
   await page.click('main button');await page.waitForSelector('[data-opened-fixture]');
 }
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAssetPasswordGate').default,{
   token:'locked-example',senderName:'Example Farm',assetCount:10,
 }))));
 assert.equal(await page.$eval('h1',el=>el.textContent),'Asset details. Shared with you.');
 assert.equal(await page.$eval('h1 + p',el=>el.textContent),'Shared by Example Farm');
 assert.equal(await page.$eval('h1 + p + p',el=>el.textContent),'10 assets shared');
 assert.equal(await page.$eval('main button',el=>el.textContent),'Open');
 await page.click('main button');
 await page.waitForSelector('dialog[open] input[type=password]');
 await page.keyboard.press('Escape');
 await page.setViewport({width:1440,height:1100});
 // Exercise the register's descendant min-width reset after the badge styles, as in the website bundle.
 const registerReset = await page.addStyleTag({content:'[data-website-canvas] * {min-width:0}'});
 // A viewed register can still have unread updates.
 for (const unread of [1,12,1234,0,null]) {
   await page.evaluate(unread => {
     const row = React.createElement(require('components/leads/SharedInboxRow').default,{
       title:'Shared asset register',sender:'Example Farm',date:'02 Dec 2026',href:'/leads?sender=farm',fullRegister:true,assetCount:2,viewed:true,unread,
     });
     ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement('section', {
       className:require('app/leads/page.module.css').leadsRegisterPanel,
       'data-website-canvas':'',style:{zoom:1.06},
     },row)));
   },unread);
   const badges = await page.$$eval('#app [role="img"][aria-label]', nodes => nodes.map(n => [n.textContent.trim(), n.getAttribute('aria-label')]));
   assert.deepEqual(badges, unread ? [[String(unread), unread+' unread '+(unread===1?'update':'updates')]] : []);
   assert.equal(await page.$eval('#app section[data-new]',row=>getComputedStyle(row).backgroundColor),
     unread ? 'rgb(245, 251, 247)' : 'rgb(255, 255, 255)');
   if (unread) {
     const {width,height,centerOffset,clearance} = await page.$eval('#app [role="img"]', badge => {
       const rect = badge.getBoundingClientRect();
       const range = document.createRange();
       range.selectNodeContents(badge);
       const label = range.getBoundingClientRect();
       return {width:rect.width,height:rect.height,centerOffset:(label.left+label.right-rect.left-rect.right)/2,
         clearance:Math.min(label.left-rect.left,rect.right-label.right)};
     });
     assert.ok(Math.abs(width-height)<1, `Unread badge for ${unread} measures ${width} × ${height} at 106% zoom`);
     assert.ok(Math.abs(centerOffset)<1 && clearance>=3,'Unread count is centered with room on both sides');
   }
   assert.equal(await page.$eval('a',a=>a.getAttribute('href')),'/leads?sender=farm');
 }
 await registerReset.evaluate(node => node.remove());
 // The New tile counts each register once, including an already-opened one with new activity.
 await page.evaluate(() => {
   const shares = [1,2,9,10,23].map((size,index) => ({
     owner:String(index), sender:'Farm '+index, date:'2026-12-02', viewed:index !== 0, unread:0,
     assets:Array.from({length:size},(_,n) => ({id:String(n),title:'Tractor '+n,serial:''})),
   }));
   const unreadCounts = new Promise(resolve => { window.resolveInboxCounts = resolve; });
   ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('app/business/BusinessSharedAssets').default,
     {shares,unreadCounts,notice:''})));
 });
 const tiles = '[aria-label="Shared asset summary"] button';
 const counts = () => page.$$eval(tiles, buttons => buttons.map(b => b.querySelector('strong').textContent));
 const rows = '#received-enquiries article';
 assert.deepEqual(await counts(),['…','…','5']);
 const cardColours = () => page.$$eval(rows+' > section', cards => cards.map(card => getComputedStyle(card).backgroundColor));
 const white='rgb(255, 255, 255)', mint='rgb(245, 251, 247)';
 assert.deepEqual(await cardColours(),[mint,white,white,white,white]);
 assert.deepEqual(await page.$$eval(rows, cards => cards.map(card => {
   const svg = card.querySelector('svg');
   if (svg.querySelectorAll('rect').length === 4) return 'group';
   return svg.querySelector('path').getAttribute('d').startsWith('M5 5') ? 'book' : 'cube';
 })),['cube','group','group','book','book']);
 await page.evaluate(() => window.resolveInboxCounts({0:2,1:1,2:0,3:0,4:0}));
 await page.waitForFunction(selector => document.querySelector(selector+' strong')?.textContent === '2',{},tiles);
 assert.deepEqual(await counts(),['2','3','5']);
 assert.deepEqual(await cardColours(),[mint,mint,white,white,white]);
 await page.click(tiles+':nth-child(1)');
 assert.deepEqual(await page.$$eval(rows+' a',links => links.map(a=>a.getAttribute('href'))),['/business?sender=0','/business?sender=1']);
 await page.click(tiles+':nth-child(2)');
 assert.deepEqual(await page.$$eval(rows+' a',links => links.map(a=>a.getAttribute('href'))),['/business?sender=2','/business?sender=3','/business?sender=4']);
 await page.click(tiles+':nth-child(3)');
 for(const width of [1440,390]) {
   await page.setViewport({width,height:900});
   const fits = await page.$eval(rows, card => {
     const open=card.querySelector('a').getBoundingClientRect();
     const remove=card.querySelector('[data-action="delete"]').getBoundingClientRect();
     const bubble=card.querySelector('[role="img"][aria-label]');
     const badge=bubble.getBoundingClientRect();
     const icon=bubble.parentElement.getBoundingClientRect();
     const box=card.getBoundingClientRect();
     return [open,remove,badge].every(r=>r.left>=box.left && r.right<=box.right+1) &&
       Math.abs(badge.width-badge.height)<1 && badge.left<icon.left && badge.top<icon.top && badge.right>icon.left && badge.bottom>icon.top &&
       Math.abs(open.height-remove.height)<1 && remove.width>=44 && badge.height<open.height;
   });
   assert.ok(fits,'Badge and trash button fit the card at '+width+'px');
   assert.ok(await page.$eval('button[aria-label="Refresh shared assets"]',button=>{
     const input=button.parentElement.parentElement.querySelector('input[type="search"]');
     const rect=button.getBoundingClientRect(), field=input.getBoundingClientRect();
     return field.right<=rect.left && rect.right<=innerWidth && rect.width>=44 &&
       Math.abs(rect.height-rect.width)<1 && button.dataset.tooltip==='Refresh shared assets';
   }),'Round Refresh control fits inside the search field at '+width+'px');
 }
 await page.click(rows+' [data-action="delete"]');
 await page.waitForSelector('dialog[open]');
 await click('Keep register');
 assert.equal(await page.$$eval(rows,cards => cards.length),5);
 await page.setViewport({width:1440,height:1100});
 // Report permissions do not add a generic download control to the shared register.
 await page.evaluate(() => {
   ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default, {
     key:'allowed-report', businessName:'Example Farm', assets:[],
     report:{audience:'Dealer',token:'allowed-report',canDownload:true},
   })));
 });
 assert.deepEqual(await page.$$eval('[data-shared-register-workspace] header button',buttons=>buttons.map(b=>b.innerText.trim())),['Summary','Filters']);
 // A licensing register can contain a historical renewal and an asset shared only for dealer work.
 await page.evaluate(()=>{
   const {default:Card,savedPaperwork}=require('app/leads/SharedPaperworkCard');
   const snapshot={id:'tractor',serialNumber:'VIN-456',photos:['/api/asset-register/uploads/first','/api/asset-register/uploads/second'],specsJson:{licenseStatus:'yes',licenseRenewalDate:'2099-12-17'},licenseRegistrationNumber:'CAW 001 001',value:220400};
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(React.Fragment,null,
     React.createElement(Card,{id:'tractor',title:'John Deere 6135B',details:savedPaperwork({leadType:'license_renewal',assetRegisterItemId:'tractor',assetSnapshot:snapshot,includedSections:{}},'tractor','')}),
     React.createElement(Card,{id:'hilux',title:'Toyota Hilux',unavailable:'Licence details not shared'}))));
 });
 assert.match(await page.$eval('#asset-tractor',card=>card.innerText),/Licensed · CAW 001 001/);
 assert.match(await page.$eval('#asset-tractor',card=>card.innerText),/2099-12-17/);
 assert.match(await page.$eval('#asset-hilux',card=>card.innerText),/Licence details not shared/);
 assert.doesNotMatch(await page.$eval('#app',el=>el.innerText),/220.?400|Excl\. VAT|Manage/);
 await page.click('#asset-tractor button[aria-expanded]');
 assert.equal(await page.$eval('#asset-tractor [data-detail-icon="serial"]',svg=>svg.parentElement.nextElementSibling.textContent),'VIN-456');
 assert.equal(await page.$eval('#asset-tractor img',img=>img.getAttribute('src')),'/api/asset-register/uploads/first');
 await page.$eval('#asset-tractor [aria-label="Show next photo"]',button=>button.click());
 assert.equal(await page.$eval('#asset-tractor img',img=>img.getAttribute('src')),'/api/asset-register/uploads/second');
 assert.equal(await page.$eval('#asset-hilux',e=>e.querySelectorAll('img,button').length),0);
 await page.evaluate(()=>{
   // The browser fixture uses about:blank. Production serves these controls over HTTPS.
   if (!crypto.randomUUID) crypto.randomUUID=()=> '00000000-0000-4000-8000-000000000001';
   const props={ids:['empty','saved'],token:'live-licence',report:{audience:'Licence renewal partner',date:'2026-12-01',rows:[
     {Asset:'Tractor A','Serial / VIN':'Not available',Status:'Not available'},
     {Asset:'Tractor B','Serial / VIN':'VIN-123',Registration:'CAW 123',Status:'Licensed'}]},
     photos:[[],['/api/asset-register/uploads/photo-a','/api/asset-register/uploads/photo-b']],actions:[],canDownload:false,showFiles:false};
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,props)));
 });
 await page.click('#asset-empty button[aria-expanded]');
 await page.waitForSelector('#asset-empty [data-detail-icon="serial"]');
 assert.match(await page.$eval('#asset-empty',e=>e.textContent),/No shared photos/);
 assert.equal(await page.$eval('#asset-empty [data-detail-icon="serial"]',i=>i.parentElement.nextElementSibling.textContent),'Not available');
 await page.$eval('#asset-saved button[aria-controls][aria-expanded]',button=>button.click());
 await page.waitForSelector('#asset-saved [data-detail-icon="registration"]');
 assert.equal(await page.$eval('#asset-saved [data-detail-icon="serial"]',i=>i.parentElement.nextElementSibling.textContent),'VIN-123');
 await page.$eval('#asset-saved [aria-label="Show next photo"]',button=>button.click());
 assert.equal(await page.$eval('#asset-saved img',img=>img.getAttribute('src')),'/api/asset-register/uploads/photo-b');
 // Licence Manage uses the dealer card layout, with only the actions granted on the share.
 async function openLicenceMenu(actions, readOnly=false, guest=false, openMenu=true, website=false) {
   await page.evaluate(({actions,readOnly,guest,website})=>{
     const props={ids:['tractor'],token:'licence-menu',report:{audience:'Licence renewal partner',rows:[{Asset:'John Deere 5075E','Serial / VIN':'Not available',Make:'John Deere',Model:'5075E',Year:2022,Status:'Not available'}],date:'2026-12-01'},
       photos:[[]],actions,canDownload:false,showFiles:false,readOnly,guestReturnTo:guest ? '/asset-share/licence-menu' : undefined};
     const register=React.createElement(require('components/SharedAudienceRegister').default,
       {...props,key:[...actions,readOnly,guest].join('-')});
     const canvas=website && React.createElement(require('components/WebsitePortal').WebsiteCanvasContext.Provider,{value:true},
       React.createElement('div',{className:require('components/SiteWorkspaceZoom.module.css').canvas,'data-website-canvas':'',
         style:{width:1440,zoom:1.06,'--website-dialog-reference-width':'1400px','--website-design-vw':'14.4px'}},
         register,React.createElement('div',{id:'aim4price-website-overlays'})));
     ReactDOM.flushSync(()=>window.fixtureRoot.render(canvas || register));
   },{actions,readOnly,guest,website});
   if (!openMenu) return;
   await page.click('button[aria-label="Manage John Deere 5075E"]');
   await page.waitForSelector('[role="dialog"] [data-manage-actions]');
 }
 const licenceGrid='[role="dialog"] [data-manage-actions]';
 const licenceActions=['licence','history','upload'];
 await page.evaluate(()=>{
   const original=window.fetch;
   window.fetch=async(url,options)=>{
     const path=new URL(url,'https://fixture.test');
     if(!path.pathname.endsWith('/identity')) return original(url,options);
     const scope=path.searchParams.get('scope');
     if(options?.method==='PATCH') window.savedIdentity=JSON.parse(options.body);
     const fields=scope==='yearModel' ? {yearModel:'2022'} : scope==='serialNumber' ? {serialNumber:'VIN-456'} :
       {title:'John Deere 5075E',brand:'John Deere',model:'5075E',serialNumber:'',...(scope!=='assetIdentity' && {yearModel:'2022'})};
     return Response.json({kind:'tractor',family:'Tractors',version:'revision-1',fields});
   };
 });
 const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
 const licenceFont=await page.addStyleTag({content:'@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+') format("woff");font-weight:100 900} :root{--font-heading:Montserrat;--font-body:Montserrat;--font-montserrat:Montserrat}body{font-family:Montserrat}'});
 await page.evaluate(()=>document.fonts.load('600 16px Montserrat'));
 const allLicenceActions=['assetIdentity','yearModel',...licenceActions,'serialNumber','addPhotos'];
 for (const [width,website] of [[1536,true],[320,false],[768,false],[1024,false],[390,false]]) {
   await page.setViewport({width,height:860});
   await openLicenceMenu(allLicenceActions,false,false,true,website);
   const captions=await page.$$eval(licenceGrid+' > button', buttons=>buttons.map(button=>{
     const text=document.createRange();
     text.selectNodeContents(button.querySelector('small'));
     return text.getClientRects().length===1 && text.getBoundingClientRect().right<=button.getBoundingClientRect().right;
   }));
   assert.deepEqual(captions,Array(allLicenceActions.length).fill(true),'All licence captions fit at '+width);
   await page.click(licenceGrid+' [data-manage-action="updateDetails"]');
   const titleInput='[role="dialog"] input[name="title"]';
   await page.waitForSelector(titleInput,{visible:true});
   const geometry=await page.$eval(titleInput,input=>{
     const dialog=input.closest('[role="dialog"]');
     const bounds=dialog.getBoundingClientRect();
     const field=input.getBoundingClientRect();
     return {width:bounds.width,left:bounds.left,right:bounds.right,hit:document.elementFromPoint(field.x+field.width/2,field.y+field.height/2)===input,
       dialogs:[...document.querySelectorAll('[role="dialog"]')].filter(d=>d.getClientRects().length).length};
   });
   assert.ok(geometry.width>Math.min(300,width/2) && geometry.left>=0 && geometry.right<=width+1 && geometry.hit && geometry.dialogs===1,
     'Manage opens one visible and usable identity editor: '+JSON.stringify(geometry));
   await page.click(titleInput);
   await page.keyboard.press('Escape');
   await page.waitForSelector(licenceGrid,{visible:true});
   await page.click(licenceGrid+' [data-manage-action="updateDetails"]');
   await page.waitForSelector(titleInput,{visible:true});
   await page.type(titleInput,' (licence)');
   await click('Next');
   const yearField='[role="dialog"] [data-asset-detail-edit-target="year"] input';
   await page.waitForSelector(yearField,{visible:true});
   assert.deepEqual(await page.$$eval('[role="dialog"] form label',labels=>labels.map(l=>l.innerText)),['Year model']);
   await page.click(yearField,{clickCount:3});await page.keyboard.type('2023');
   await click('Back');
   assert.equal(await page.$eval(titleInput,input=>input.value),'John Deere 5075E (licence)');
   await click('Next');
   assert.equal(await page.$eval(yearField,input=>input.value),'2023');
   await click('Save changes');
   await page.waitForSelector(licenceGrid,{visible:true});
   assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{title:'John Deere 5075E (licence)',yearModel:'2023'}});
   await page.keyboard.press('Escape');
 }
 await licenceFont.evaluate(node=>node.remove());
 await page.setViewport({width:1440,height:1100});
 await openLicenceMenu(['assetIdentity','yearModel','licence'],false,false,false);
 await page.click('#asset-tractor button[aria-expanded]');
 const modelShortcut='#asset-tractor button[aria-label="Edit Model: 5075E"]';
 await page.waitForSelector(modelShortcut);
 await page.focus(modelShortcut);
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement?.name==='model');
 assert.equal(await page.$$eval('[role="dialog"]',nodes=>nodes.filter(n=>n.getClientRects().length).length),1);
 assert.deepEqual(await page.$$eval('[role="dialog"] input',nodes=>nodes.map(n=>n.name)),['title','serialNumber','brand','model']);
 await page.type('[role="dialog"] input[name=model]',' Plus');
 await click('Save changes');
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{model:'5075E Plus'}});
 assert.ok(await page.$('#asset-tractor button[aria-label^="Edit Status"]'));
 await page.click('#asset-tractor button[aria-label^="Edit Year"]');
 const directYear='[role="dialog"] [data-asset-detail-edit-target="year"] input';
 await page.waitForSelector(directYear,{visible:true});
 assert.equal(await page.$eval(directYear,input=>input===document.activeElement),true);
 assert.equal(await page.$$eval('[role="dialog"] form input',inputs=>inputs.length),1);
 assert.equal(await page.$eval('[role="dialog"]',d=>/usage|condition|valuation|price|machine hours/i.test(d.innerText)),false);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('1799');
 assert.equal(await page.$eval(directYear,input=>input.validity.rangeUnderflow),true);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('2025');
 await click('Save changes');
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{yearModel:'2025'}});
 await openLicenceMenu(['yearModel']);
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),['Update year model']);
 await page.click(licenceGrid+' [data-manage-action="yearModel"]');
 await page.waitForSelector(directYear,{visible:true});
 assert.equal(await page.$$eval('[role="dialog"] form input',inputs=>inputs.length),1);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('2021');
 await click('Save changes');
 await page.waitForSelector(licenceGrid,{visible:true});
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{yearModel:'2021'}});
 await page.keyboard.press('Escape');
 await openLicenceMenu(['assetIdentity','yearModel','licence'],true,false,false);
 await page.click('#asset-tractor button[aria-expanded]');
 await page.waitForSelector('#asset-tractor [data-detail-icon="serial"]');
 assert.equal(await page.$('#asset-tractor button[aria-label^="Edit "]'),null);
 await openLicenceMenu(['serialNumber','addPhotos']);
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),['Update serial / VIN','Add photos']);
 await page.click(licenceGrid+' [data-manage-action="addPhotos"]');
 await page.waitForSelector('input[aria-label="Choose asset photos"]');
 await click('Cancel');
 await page.click(licenceGrid+' [data-manage-action="serialNumber"]');
 await page.waitForFunction(()=>document.activeElement?.name==='serialNumber');
 assert.equal(await page.$eval('[role="dialog"] h2',el=>el.textContent),'Update asset');
 assert.deepEqual(await page.$$eval('[role="dialog"] form input',xs=>xs.map(x=>x.name)),['serialNumber']);
 await page.click('input[name="serialNumber"]',{clickCount:3});await page.keyboard.type('VIN-123');
 await click('Save changes');
 await page.waitForSelector(licenceGrid,{visible:true});
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity.patch),{serialNumber:'VIN-123'});
 await page.keyboard.press('Escape');
 await openLicenceMenu(['assetIdentity','serialNumber']);
 await page.click(licenceGrid+' [data-manage-action="serialNumber"]');
 await page.waitForFunction(()=>document.activeElement?.name==='serialNumber');
 assert.deepEqual(await page.$$eval('[role="dialog"] form input',xs=>xs.map(x=>x.name)),['title','serialNumber','brand','model']);
 await click('Cancel');
 await openLicenceMenu(licenceActions);
 assert.equal(await page.$eval('[role="dialog"] header p',p=>p.innerText),'Licence status not available');
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),
   ['Update licence details','View licence history','Upload licence documents']);
 for (const width of [1440,390]) {
   await page.setViewport({width,height:820});
   await page.mouse.move(0,0);
   await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
   const cards=await page.$$eval(licenceGrid+' > button',buttons=>buttons.map(button=>{
     const rect=button.getBoundingClientRect(), caption=button.querySelector('small');
     const text=document.createRange();text.selectNodeContents(caption);
     return {x:rect.x,y:rect.y,width:rect.width,icon:!!button.querySelector('svg'),
       fits:text.getClientRects().length===1 && text.getBoundingClientRect().right<=rect.right};
   }));
   assert.ok(cards.every(c=>c.icon && c.fits),'Icons and single-line descriptions fit at '+width+'px');
   assert.ok(width===1440 ? cards.every(c=>c.y===cards[0].y) : cards.every((c,i)=>c.x===cards[0].x && (!i || c.y>cards[i-1].y)));
 }
 await page.setViewport({width:1440,height:1100});
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   const answers={licenseStatus:'Licensed',licenseRegistrationNumber:'CAW 001'};
   window.fetch=async(url,options)=>{
     if (!String(url).includes('/role-paperwork?')) return originalFetch(url,options);
     if (String(url).endsWith('=history')) return Response.json({history:[]});
     if (options?.method==='PUT') Object.assign(answers,JSON.parse(options.body).answers);
     return Response.json({version:'1',answers});
   };
 });
 const licenceEditor='[role="dialog"][aria-label="Update licence details"]';
 const licenceFields=licenceEditor+' fieldset[aria-label="Licence"]';
 await page.click(licenceGrid+' [data-manage-action="details"]');
 await page.waitForSelector(licenceFields,{visible:true});
 assert.equal(await page.$eval(licenceEditor+' h3',e=>e.textContent),'John Deere 5075E');
 assert.deepEqual(await page.$$eval(licenceFields+' > :not(legend)',els=>els.map(el=>el.firstElementChild.textContent)),
   ['Licence status','Registration number','Licence type','Licence disc expiry date']);
 await page.type(licenceFields+' input[value="CAW 001"]',' 002');
 await page.waitForSelector(licenceEditor+' fieldset[aria-label="Licence notes"]');
 await page.waitForSelector(licenceEditor+' fieldset[aria-label="Choose files"]');
 assert.equal(await page.$$eval(licenceEditor+' button',nodes=>nodes.some(button=>button.textContent.trim()==='Next')),false);
 await page.waitForSelector(licenceFields+' input[value="CAW 001 002"]');
 await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-overview-back]:enabled');
   await page.click('[data-paperwork-overview-back]');
 await page.waitForSelector(licenceGrid,{visible:true});
 await page.click(licenceGrid+' [data-manage-action="details"]');
 await page.waitForSelector(licenceFields+' input[value="CAW 001 002"]');
 await page.click(licenceEditor+' button[data-modal-close]');
 await page.click(licenceGrid+' [data-manage-action="history"]');
 await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] h2')].some(h=>h.textContent==='Paperwork history'));
 await page.click('button[aria-label="Close action form"]');
 await openLicenceMenu(licenceActions,true);
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),['View licence history']);
 await openLicenceMenu(['upload'],false,true);
 assert.equal(await page.$$eval(licenceGrid+' > button',nodes=>nodes.length),1);
 await page.click(licenceGrid+' [data-manage-action="documents"]');
 await page.waitForFunction(()=>document.body.innerText.includes('Sign in to access asset documents'));
 // Finance uses the licence card layout with finance-specific facts and permission-scoped icon tiles.
 await page.evaluate(()=>{
   const row={Asset:'Landini Super 110',Status:'Financed',Financier:'Farm Bank',Agreement:'Not available',Model:'Super 110',Year:2024,Registration:'CAW 001 001',
     'Pledged as security?':'Yes','What does it secure?':'Overdraft','Finance type':'Asset-specific finance','Payment frequency':'Monthly','Term in months':48,
     'Asset valuation excl. VAT':470000,'Replacement price excl. VAT':650000,'Valuation date':'2026-11-02T16:32:57.262Z',Make:'Landini','Serial / VIN':'SKB 17','Outstanding balance excl. VAT':285000,'Balance as at':'2026-11-30',
     'Settlement quote amount':280000,'Settlement quote expiry':'2026-12-15'};
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-menu',ids:['a1'],token:'fixture',report:{audience:'Financier',rows:[row],date:'2026-12-01'},
     photos:[['https://photo.test/red.png','https://photo.test/blue.png']],actions:['agreement','balance','history','serialNumber'],canDownload:true,showFiles:true,
   }));
 });
 await page.waitForFunction(()=>document.querySelector('[data-shared-register-card]')?.textContent.includes('Farm Bank'));
 assert.match(await page.$eval('[data-shared-register-card]',el=>el.innerText),/As at.*2026/);
 const collapsedFinance=await page.$eval('[data-shared-register-card]',el=>el.innerText);
 assert.doesNotMatch(collapsedFinance,/Asset value/);assert.match(collapsedFinance,/470\s?000/);
 assert.match(collapsedFinance,/Outstanding.*285.000/);assert.doesNotMatch(collapsedFinance,/650.000|Replacement price/);
 const metadata = await page.$$eval('[data-shared-register-card] h2 ~ p',els=>els.map(el=>[el.innerText,!!el.querySelector('svg')]));
 assert.deepEqual(metadata[1],['Pledged · Overdraft',false]);
 assert.match(metadata[2][0],/^Outstanding balance · .*285.000/);
 assert.equal(metadata[2][1],false);
 for(const width of [390,1440]) {
   await page.setViewport({width,height:950});
   const price='[data-shared-register-card] [aria-label="Asset value"]';
   for(const basis of ['Excl. VAT','Incl. VAT']) {
     const aligned=await page.$eval(price,(el,basis)=>{
       const amount=el.querySelector('strong');
       const label=[...el.querySelectorAll('span')].find(span=>span.textContent===basis);
       const textBox=node=>{const range=document.createRange();range.selectNodeContents(node);return range.getBoundingClientRect();};
       const bounds=el.closest('[data-shared-register-card]').getBoundingClientRect();
       const digits=textBox(amount),vat=textBox(label),arrow=el.querySelector('button').getBoundingClientRect();
       return Math.abs(digits.right-vat.right)<2 && vat.top>=digits.bottom-2 &&
         digits.left>=bounds.left && arrow.left>=digits.right-1 && arrow.right<=bounds.right+1;
     },basis);
     assert.ok(aligned,'VAT caption aligns under the price at '+width+' px ('+basis+')');
     await page.click(price+' button');
   }
 }
 await page.setViewport({width:1440,height:1100});
 await click('View details');
 await page.waitForSelector('[data-detail-icon="finance"]');
 const assetPanel='section[aria-label="Asset details"]', financePanel='section[aria-label="Finance details"]';
 const positionPanel='section[aria-label="Balance, terms and security"]';
 const docsButton='button[aria-label="View documents for Landini Super 110"]';
 const expandedText=()=>page.$eval('[data-shared-register-card]',el=>el.innerText);
 assert.doesNotMatch(await expandedText(),/Valued on|Valuation date|2 Nov 2026|Current value/);
 assert.match(await expandedText(),/Financed · .*285.000.* outstanding excl. VAT/);
 assert.match(await expandedText(),/Balance as at 30 Nov 2026/);
 assert.deepEqual(await page.$$eval(assetPanel+' > div:first-child > :is(div,button) > span:first-child',els=>els.map(el=>el.innerText)),
   ['Make','Model','Year','Registration','Replacement price']);
 assert.deepEqual(await page.$$eval(financePanel+' > div > :is(div,button) > span:first-child',els=>els.map(el=>el.innerText)),
   ['Finance type','Financier','Agreement']);
 assert.deepEqual(await page.$$eval(positionPanel+' > div > :is(div,button,details) > span:first-child, '+positionPanel+' summary > span:first-child',els=>els.map(el=>el.innerText)),
   ['Outstanding balance','Payment terms','Security']);
 assert.equal(await page.$$eval(assetPanel+' [data-detail-icon="replacement"]',els=>els.length),3);
 assert.match(await page.$eval(positionPanel,el=>el.innerText),/Monthly · 48 months/);
 assert.match(await page.$eval(positionPanel,el=>el.innerText),/285.000.*excl. VAT/);
 assert.ok(await page.$(docsButton));
 assert.ok(await page.$(financePanel+' button[aria-label="Add reference"]'));
 assert.match(await page.$eval(positionPanel,el=>el.innerText),/Pledged for overdraft/i);
 await page.click('button[aria-label="Show next photo"]');
 await page.waitForSelector('[data-finance-photo] img[alt="Landini Super 110 photo 2"]');
 for (const width of [1440,820,390,320]) {
   await page.setViewport({width,height:950});
   const bounds=await page.evaluate(({assetPanel,financePanel,positionPanel,docsButton})=>{
     const rect=sel=>document.querySelector(sel).getBoundingClientRect().toJSON();
     const overflow=[assetPanel,financePanel,positionPanel].flatMap(sel=>[...document.querySelector(sel).querySelectorAll('*')])
       .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>el.tagName+' '+el.textContent.slice(0,38));
     return {photo:rect('[data-finance-photo]'),asset:rect(assetPanel),finance:rect(financePanel),position:rect(positionPanel),
       documents:document.querySelector(docsButton).parentElement.getBoundingClientRect().toJSON(),overflow};
   },{assetPanel,financePanel,positionPanel,docsButton});
   const {photo,asset,finance,position,documents}=bounds;
   assert.deepEqual(bounds.overflow,[],'Expanded rows fit at '+width+' px');
   assert.ok(Math.abs(documents.left-photo.left)<2 && documents.top>=Math.max(finance.bottom,position.bottom)-1);
   if (width===1440) assert.ok(asset.left>photo.right);
   if (width<=390) assert.ok(asset.top>=photo.bottom-1);
   if (asset.left>photo.right) {
     assert.ok(Math.abs(photo.top-asset.top)<2 && Math.abs(photo.bottom-asset.bottom)<2);
     assert.ok(Math.abs(finance.left-photo.left)<2 && Math.abs(finance.right-photo.right)<2);
     assert.ok(Math.abs(position.left-asset.left)<2 && Math.abs(position.right-asset.right)<2);
     assert.ok(Math.abs(position.top-finance.top)<2 && Math.abs(documents.right-position.right)<2);
   } else {
     assert.ok(finance.top>=asset.bottom-1 && position.top>=finance.bottom-1);
   }
 }
 await page.setViewport({width:1440,height:1100});
 assert.doesNotMatch(await expandedText(),/Settlement quote expiry/);
 await page.click(positionPanel+' summary');
 assert.match(await expandedText(),/Settlement quote expiry/);
 await click('Manage');
 await page.waitForSelector(licenceGrid);
 assert.deepEqual(await page.$$eval(licenceGrid+' button strong',els=>els.map(e=>e.textContent).sort()),
   ['Balance or quote','Update agreement','Update serial / VIN','View finance history']);
 assert.equal(await page.$$eval(licenceGrid+' button svg',els=>els.length),4);
 // Empty finance galleries keep the landscape frame and honour photo permissions.
 await page.evaluate(()=>{
   const row={Asset:'Settled tractor',Status:'Paid off','Confirmed settlement date':'2026-10-31',Financier:'Farm Bank',Agreement:'Not available',
     Make:'Landini',Model:'Super 110',Year:2024,Registration:'Not available','Replacement price excl. VAT':'Not available'};
   window.renderEmptyFinance=(readOnly,actions)=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-read-only',ids:['paid'],token:'fixture',report:{audience:'Financier',rows:[row],date:'2026-12-01',photoCategories:{paid:'Tractors'}},
     photos:[[]],actions,readOnly,canDownload:false,showFiles:true,
   }));
   window.renderEmptyFinance(true,['agreement','balance','addPhotos']);
 });
 await page.waitForFunction(()=>document.querySelector('h2')?.textContent==='Settled tractor');
 await click('View details');
 await page.waitForSelector(financePanel);
 assert.match(await expandedText(),/Paid off · 31 Oct 2026/);
 assert.doesNotMatch(await expandedText(),/outstanding|Add reference|Add document/i);
 for (const width of [1440,390]) {
   await page.setViewport({width,height:950});
   const centered=await page.$eval('[data-finance-photo]',el=>{
     const frame=el.getBoundingClientRect();
     const badge=el.querySelector('span').getBoundingClientRect();
     return frame.width>frame.height && Math.abs(badge.left+badge.width/2-frame.left-frame.width/2)<2 &&
       Math.abs(badge.top+badge.height/2-frame.top-frame.height/2)<2;
   });
   assert.ok(centered,'Landscape empty photo frame with centred badge at '+width+'px');
   assert.equal(await page.$eval('[data-finance-photo] span',el=>el.textContent),'No shared photos');
   assert.equal(await page.$('[data-finance-photo] :is(img,button)'),null);
 }
 await page.setViewport({width:1440,height:1100});
 assert.equal(await page.$(financePanel+' button'),null);
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.renderEmptyFinance(false,['upload'])));
 assert.equal(await page.$('[data-finance-photo] button'),null,'Document upload does not grant photo upload');
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.renderEmptyFinance(false,['addPhotos'])));
 await page.waitForSelector('[data-finance-photo] button');
 await page.click('[data-finance-photo] button');
 await page.waitForSelector('input[aria-label="Choose asset photos"]');
 // Each specialist amount or expiry must retain its visible meaning on the collapsed card.
 for (const [audience,label,value] of [
   ['Insurer','Individual sum insured excl. VAT',0],['Financier','Excl. VAT',400],
   ['Accountant','Carrying amount',700],['Licence renewal partner','Expiry','2027-01-31'],
 ]) {
   await page.evaluate(({audience,label,value})=>{
     const row={Asset:'Fixture asset',[label]:value,...(audience==='Financier' ? {Status:'Financed','Asset valuation excl. VAT':value} : {})};
     window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
       key:audience,ids:['a1'],token:'fixture',report:{audience,rows:[row],date:'2026-12-01'},
       photos:[[]],actions:[],canDownload:false,showFiles:false,
     }));
   },{audience,label,value});
   await page.waitForFunction(label=>document.querySelector('[data-shared-register-card]')?.innerText.includes(label),{},label);
   assert.equal(await page.$eval('button[aria-expanded]',b=>b.getAttribute('aria-expanded')),'false');
 }
 await page.evaluate(()=>{
   const rows=[{Asset:'Tractor', 'Carrying amount':500},{Asset:'Loader','Carrying amount':300}];
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'restricted-group',ids:['a','b'],token:'fixture',report:{audience:'Accountant',rows,date:'2026-12-01'},umbrellaName:'Shared equipment',
     groups:{a:{key:'g',name:'Shared equipment',counted:true},b:{key:'g',name:'Shared equipment',counted:true}},
     photos:[[],[]],actions:[],canDownload:false,showFiles:false,
   }));
 });
 await page.waitForSelector('[data-shared-register-group]');
 assert.doesNotMatch(await page.$eval('[data-shared-register-group]',el=>el.innerText),/Combined value|Share(?:$|\n)|R 800/);
 await click('Open');assert.match(await page.$eval('[data-shared-register-card]',el=>el.innerText),/Carrying amount/);
 // The finance group keeps the full authorised value when filtered. Its debt is never added to collateral.
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   const answers={financeStatus:'Financed',sharedFacility:'No',balanceDate:'2026-12-01'};
   window.fetch=async(url,options)=>{
     if (!String(url).endsWith('/role-paperwork?action=balance')) return originalFetch(url,options);
     if (options?.method==='PUT') window.savedFinanceBalance=JSON.parse(options.body).answers;
     return Response.json({version:'1',answers,allowedFields:['financeCurrentOutstandingExVat','balanceDate','quote','quoteExpiry']});
   };
   const assets=[{Asset:'Tractor',Status:'Financed','Asset valuation excl. VAT':410000,'Outstanding balance excl. VAT':'Not available'},
     {Asset:'Loader',Status:'Paid off','Confirmed settlement date':'2026-10-20','Asset valuation excl. VAT':90000},
     {Asset:'Attachment',Status:'Bought outright','Asset valuation excl. VAT':21000}];
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-group',ids:['t','l','a'],token:'fixture',report:{audience:'Financier',rows:assets,date:'2026-12-01'},
     groups:Object.fromEntries(['t','l','a'].map((id,i)=>[id,{key:'g',name:'Equipment',counted:i!==2,primary:i===0}])),
     photos:[[],[],[]],actions:['balance'],canDownload:false,showFiles:false,
   }));
 });
 await page.waitForFunction(()=>document.querySelector('[data-shared-register-group]')?.innerText.includes('Combined value'));
 const groupText=()=>page.$eval('[data-shared-register-group]',el=>el.innerText);
 assert.match(await groupText(),/500\s?000/);
 await page.type('input[type=search]','Tractor');assert.match(await groupText(),/500\s?000/);
 await click('Open');
 const gapButton=await page.waitForSelector('p > button[aria-label="Outstanding balance to confirm. Add outstanding balance"]');
 assert.equal(await gapButton.evaluate(el=>el.textContent),'Outstanding balance to confirm');
 assert.ok(await gapButton.evaluate(el=>{
   const style=getComputedStyle(el),line=getComputedStyle(el.parentElement);
   return style.backgroundColor==='rgba(0, 0, 0, 0)' && style.borderTopWidth==='0px' && style.paddingLeft==='0px' &&
     style.color===line.color && style.fontSize===line.fontSize && style.fontWeight===line.fontWeight;
 }));
 await click('View details');
 const balanceRow=await page.waitForSelector(positionPanel+' button[aria-label="Add outstanding balance"]');
 assert.equal(await balanceRow.$eval('strong',el=>el.innerText),'To confirm');
 assert.equal(await page.$('p > button[aria-label="Outstanding balance to confirm. Add outstanding balance"]'),null);
 await balanceRow.click();
 await page.waitForFunction(()=>[...document.querySelectorAll('[role=dialog]')].some(d=>d.getAttribute('aria-label')==='Update finance details' && d.querySelector('fieldset[aria-label="Balance"]')));
 assert.ok(await page.$('[data-account-asset-modal] [role=dialog] [data-asset-paperwork]'));
 const balanceInput='[data-finance-slide] input[inputmode=decimal]';
 await page.waitForSelector(balanceInput,{visible:true});
 assert.doesNotMatch(await page.$eval('[data-finance-slide]',el=>el.innerText),/Settlement quote amount/);
 await page.type(balanceInput,'125000');
 await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-overview-back]:enabled');
   await page.click('[data-paperwork-overview-back]');
 await page.waitForFunction(()=>window.savedFinanceBalance?.financeCurrentOutstandingExVat==='125000');
 // Accountant cards share the same report and owner controls in the register and link.
 for (const width of [1440,390]) {
   await page.setViewport({width,height:width===390 ? 844 : 1024});
   await page.evaluate(width=>{
     const fixed={Asset:'John Deere 6135B','Accounting treatment':'Fixed asset','Asset class':'Tractors','Still in use?':'Yes',
       'Serial / VIN':'JD6135B-024','Acquisition date':'2023-12-01',Supplier:'Example Agri','Accounting reference':'Not available',
       'Acquisition cost excl. VAT':'800000','Purchase VAT basis':'Excluding VAT','Accumulated depreciation':'240000','Depreciation VAT basis':'Excluding VAT',
       'Depreciation method':'Diminishing balance','Annual rate (%)':'10','Useful life in years':10,
       'Carrying amount':'560000','Carrying amount VAT basis':'Excluding VAT','Book figure date':'2026-11-30'};
     const rows=[fixed,{...fixed,Asset:'Landini','Carrying amount':0,'Fully depreciated?':'Yes'},
       {Asset:'Parts stock','Accounting treatment':'Inventory','Carrying amount':'Not available'},
       {Asset:'Draft tractor','Accounting treatment':'Fixed asset','Carrying amount':'Not available','Draft carrying amount':1200,'Draft carrying amount VAT basis':'Including VAT'},
       {Asset:'Disposed equipment','Accounting treatment':'Expensed','Disposal status':'Disposed','Disposal date':'2026-11-15','Disposal proceeds':0,'Disposal proceeds VAT basis':'No VAT','Disposal reference':'SALE-09'}];
     const ids=['jd','landini','stock','draft','disposed'];
     const answers={supplier:'Example Agri',reference:''};
     const previous=window.fetch;
     const render=(readOnly=false,actions=['classify','books','dispose','history','upload'])=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
       key:'accounting-'+width,ids,token:'accounting',report:{audience:'Accountant',date:'2026-12-04',rows},photos:[['https://photo.test/red.png']],
       actions,readOnly,canDownload:false,showFiles:true,
     }));
     window.fetch=async(url,options)=>{
       if (String(url).endsWith('/role-paperwork?action=classify')) {
         if (options?.method==='PUT') {
           Object.assign(answers,JSON.parse(options.body).answers);
           fixed['Accounting reference']=answers.reference;
         }
         return Response.json({version:answers.reference?'2':'1',answers,allowedFields:['reference','supplier','assetClass','treatment','acquisitionDate','acquisitionCost','vatBasis']});
       }
       if (String(url).endsWith('/role-paperwork?action=books')) return Response.json({version:'1',answers:{treatment:'Inventory'},allowedFields:['bookDate','carrying','carryingVat']});
       return previous(url,options);
     };
     window.refreshFixture=()=>render();
     window.readOnlyAccountant=actions=>render(true,actions);
     render();
   },width);
   const card=id=>'#asset-'+id;
   const body=id=>page.$eval(card(id),el=>el.innerText);
   const open=async id=>{
     await page.click(card(id)+' button[aria-expanded=false]');
     await page.waitForSelector(card(id)+' [aria-label="Acquisition details"]');
   };
   await page.waitForSelector(card('landini'));
   assert.match(await body('landini'),/Fully depreciated · Still in use/);
   assert.match(await body('landini'),/R 0/);
   assert.match(await body('jd'),/560\s?000/);
   assert.match(await body('jd'),/Excl\. VAT · 30 Nov 2026/);
   assert.match(await body('draft'),/Draft carrying amount/);
   assert.match(await body('draft'),/Incl\. VAT/);
   await open('jd');
   const columns=await page.$eval(card('jd'),el=>[...el.querySelectorAll('[aria-label="Acquisition details"],[aria-label="Asset details"]')].map(s=>s.getBoundingClientRect().left));
   assert.equal(Math.abs(columns[0]-columns[1])<2,width===390);
   await page.click(card('jd')+' summary');
   assert.match(await body('jd'),/10%/);
   await page.click('button[aria-label="Add reference"]');
   const purchase='[role=dialog] fieldset[aria-label="Purchase details"]';
   await page.waitForSelector(purchase+' input');
   await page.type(purchase+' label:last-child input','INV-42');
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-overview-back]:enabled');
   await page.click('[data-paperwork-overview-back]');
   await page.waitForSelector('button[aria-label="Edit accounting reference"]');
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Edit accounting reference');
   await page.click('button[aria-label="Edit accounting reference"]');
   await page.waitForSelector(purchase+' input');
   assert.equal(await page.$eval(purchase+' label:last-child input',el=>el.value),'INV-42');
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-overview-back]:enabled');
   await page.click('[data-paperwork-overview-back]');
   await open('stock');
   assert.doesNotMatch(await body('stock'),/Accumulated depreciation|Useful life/);
   await page.click(card('stock')+' button[aria-label="Add book figures"]');
   await page.waitForSelector('[role=dialog] fieldset[aria-label="Book figures"]');
   assert.match(await page.$eval('[role=dialog] fieldset',el=>el.innerText),/Reporting date[\s\S]*Carrying amount/i);
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-overview-back]:enabled');
   await page.click('[data-paperwork-overview-back]');
   await open('disposed');
   await page.click(card('disposed')+' summary');
   assert.match(await body('disposed'),/Not applicable/);
   assert.match(await body('disposed'),/SALE-09/);
   assert.doesNotMatch(await body('disposed'),/Add book figures|Depreciation method/);
   await page.evaluate(()=>window.readOnlyAccountant());
   await page.waitForFunction(()=>!document.querySelector('[aria-label="Add book figures"]'));
   assert.doesNotMatch(await body('disposed'),/Add reference|Add document|Edit book figures/);
   assert.ok(await page.$eval(card('disposed')+' [data-finance-photo]',el=>el.clientHeight<100));
   await page.click(card('disposed')+' button[aria-label^="Manage"]');
   await page.waitForSelector('[role=dialog]');
   assert.match(await page.$eval('[role=dialog]',el=>el.innerText),/View accounting history/);
   assert.doesNotMatch(await page.$eval('[role=dialog]',el=>el.innerText),/Record disposal|Upload accounting|Update acquisition|Update book/);
   await page.keyboard.press('Escape');
   await page.evaluate(()=>window.readOnlyAccountant([]));
   await page.waitForFunction(()=>!document.querySelector('#asset-disposed button[aria-label^="Manage"]'));
   assert.ok(await page.$(card('disposed')+' [aria-label="Acquisition details"]'));
 }
 // A long register message must scroll within its editor while both share actions stay visible.
 await page.setViewport({width: 1440, height: 650});
 await page.evaluate(() => {
   const Share = require('components/leads/SharedAssetExport').default;
   const details = Array.from({length: 23}, (_, i) => `Asset ${i + 1}\nYear: 2022\nCondition: Good`).join('\n\n');
   window.fixtureRoot.render(React.createElement(Share, {title: 'Combined asset register', details, photos: []}));
 });
 await page.waitForSelector('[data-shared-register-card]',{hidden:true});
 await click('Share');
 await page.waitForSelector('textarea');
 const layout = await page.evaluate(() => {
   const message = document.querySelector('textarea');
   const panel = message.closest('section[aria-label="Share outside atASSET"]');
   const body = panel.parentElement;
   const actions = Array.from(panel.querySelectorAll('footer button'));
   const whatsapp = actions.find(button => button.textContent === 'WhatsApp');
   const footer = panel.querySelector('footer').getBoundingClientRect();
   return {
     bodyOverflow: body.scrollHeight - body.clientHeight,
     messageOverflow: message.scrollHeight - message.clientHeight,
     footerBelowAttachments: footer.top >= panel.querySelector('aside').getBoundingClientRect().bottom - 1,
     actionsVisible: actions.length === 2 && actions.every(button => button.getBoundingClientRect().bottom <= innerHeight),
     glyph: getComputedStyle(whatsapp.querySelector('svg')).fill,
     label: getComputedStyle(whatsapp.querySelector('strong')).color,
   };
 });
 assert(layout.bodyOverflow <= 1, 'The share dialog fits the viewport');
 assert(layout.messageOverflow > 0, 'The full message can be read in the editor');
 assert(layout.footerBelowAttachments && layout.actionsVisible, 'Both share actions fit below the attachments');
 assert.equal(layout.glyph, 'rgb(8, 117, 67)');
 assert.notEqual(layout.glyph, layout.label);
 console.log('PASS grouped asset identities, photo-to-asset mapping, multipage identity, editable outbound message, reset and preserved edits');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
