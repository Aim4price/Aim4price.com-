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
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';


(async()=>{
 const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 try {
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.addScriptTag({content:runtime+'window.fixtureRoot=ReactDOM.createRoot(document.getElementById("app"));'});
 await page.evaluate(()=>{
  window.nativeFetch=window.fetch.bind(window);window.requests=[];window.encodes=0;const encode=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(...args){window.encodes++;return encode.apply(this,args);};
  const photo=document.createElement('canvas');photo.width=40;photo.height=40;photo.getContext('2d').fillRect(0,0,40,40);
  window.fetch=async(url,options)=>{window.requests.push({url,options});const blob=await new Promise(resolve=>photo.toBlob(resolve,'image/png'));return new Response(blob,{headers:{'Content-Type':'image/png'}});};
  window.fixtureRoot.render(React.createElement(require('components/leads/SharedAssetExport').default,{title:'2024 Landini Super 110',asset:{serialNumber:'SKB 17',yearModel:2024,usage:'439 hours',condition:'Good',replacementPriceExVat:700000,valueExVat:404600},photos:['https://files.example/photo.png'],attachments:[{name:'Shared valuation.pdf',url:'https://files.example/report.pdf'}]}));
 });
 const click=async text=>{await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>!b.disabled&&(b.textContent.trim()===text||b.querySelector("strong")?.textContent===text)),{},text);await page.evaluate(text=>[...document.querySelectorAll('button')].find(b=>(b.textContent.trim()===text||b.querySelector("strong")?.textContent===text)).click(),text);};
 await click('Share');await page.waitForSelector('[aria-label="Share outside Aim4price"]');
 assert.equal(await page.$eval('[role="dialog"] h3',n=>n.textContent),'Share outside Aim4price');
 assert.equal(await page.evaluate(()=>window.requests.length),0,'Opening shares no files');
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Prepare selected files')),false);
 const message=await page.$eval('[aria-label="External asset details message"]',n=>n.value);
 assert(message.includes('SKB 17')&&message.includes('R 404 600'));
 await page.screenshot({path:'/tmp/shared-outside-modal.png'});
 await page.click('input[type="checkbox"]');await page.waitForFunction(()=>document.body.textContent.includes('1 photo')&&!document.body.textContent.includes('Preparing attachments'));
 await click('Add report');await page.waitForSelector('[data-download-dialog]');
 await page.click('[data-download-grid] button');await page.waitForSelector('[data-download-dialog]',{hidden:true});
 await page.waitForFunction(()=>document.body.textContent.includes('1 photo and 1 Aim4price report'));
 await page.click('[aria-label="Remove Shared valuation.pdf"]');
 await click('Add report');await page.waitForSelector('[data-download-dialog]');await page.keyboard.press('Escape');await page.waitForSelector('[data-download-dialog]',{hidden:true});
 assert(await page.$('[aria-label="Share outside Aim4price"]'),'Report cancel returns to outside sharing');
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(button=>button.textContent.trim()==='Email'&&!button.disabled));
 await click('Email');await page.waitForSelector('dialog[open]');
 assert(await page.$eval('dialog[open]',n=>n.textContent.includes('Share via Email')));
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog')); 
 await page.evaluate(()=>{
  window.shareCalls=[];
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
  Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.shareCalls.push(data);throw new DOMException('Permission denied','NotAllowedError');}});
 });
 const encodes=await page.evaluate(()=>window.encodes);
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='WhatsApp'&&!b.disabled));
 await click('WhatsApp');await page.waitForSelector('dialog[open]');
 assert.equal(await page.$$eval('dialog a[download]',nodes=>nodes.length),0,'Downloads require consent');
 await page.click('[data-share-consent]');
 await page.waitForSelector('dialog a[download]');
 assert.equal(await page.$$eval('dialog a[download]',nodes=>nodes.length),1,'Single photo is downloadable before native sharing');
 await click('Continue to WhatsApp');
 await page.waitForFunction(()=>document.querySelector('dialog[open]')?.textContent.includes('Attachment sharing was blocked.'));
 assert.equal(await page.$$eval('dialog a[download]',nodes=>nodes.length),1,'Blocked sharing retains the prepared photo download');
 const downloaded=await page.$eval('dialog a[download]',async link=>{const blob=await (await window.nativeFetch(link.href)).blob();return {name:link.download,type:blob.type,size:blob.size};});
 assert(downloaded.name.endsWith('.jpg')||downloaded.name.endsWith('.png'));
 assert(downloaded.type.startsWith('image/')&&downloaded.size>0,'Download contains actual image bytes');
 assert(await page.$('[aria-label="Share outside Aim4price"]'),'Share surface remains open after rejection');
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Share files only')),false);
 const edited=await page.$eval('[aria-label="External asset details message"]',n=>n.value);
 assert.equal(await page.$$eval('dialog a[href^="https://wa.me/"]',links=>links.length),1,'Manual attachment route opens WhatsApp with the message');
 assert(await page.$eval('dialog',node=>node.textContent.includes('Downloaded files are not attached automatically.')),'Manual attachment requirement is explicit');
 await page.click('[data-share-consent]');
 assert.equal(await page.$$eval('dialog a[download]',nodes=>nodes.length),0,'Revoking consent hides downloads');
 await page.click('[data-share-consent]');
 await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.shareCalls.push(data);}}));
 await click('Retry sharing with WhatsApp');await page.waitForSelector('dialog[open]',{hidden:true});
 assert.equal(await page.evaluate(()=>window.shareCalls.at(-1).files.length),1);
 assert.equal(await page.evaluate(()=>window.shareCalls.at(-1).text),edited,'Native sharing retains the edited message');
 assert.equal(await page.evaluate(()=>window.encodes),encodes,'Retry reuses prepared photos');
 await page.evaluate(()=>{
  Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
  Object.defineProperty(navigator,'canShare',{configurable:true,value:undefined});
 });
 await click('Email');await page.waitForSelector('dialog[open]');
 await page.click('[data-share-consent]');await click('Continue to Email');
 await page.waitForFunction(()=>document.querySelector('dialog')?.textContent.includes('Direct file sharing is unavailable'));
 assert.equal(await page.$$eval('dialog a[download]',nodes=>nodes.length),1,'Browsers without native sharing can download the photo');
 assert.equal(await page.$$eval('dialog a[href^="mailto:"]',nodes=>nodes.length),1,'Email offers an explicit manual attachment draft');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog'));
 await page.setViewport({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Mobile has no horizontal overflow');
 await page.screenshot({path:'/tmp/shared-outside-mobile.png'});
 await page.click('[aria-label="Close outside sharing"]');await page.waitForSelector('[role="dialog"]',{hidden:true});
 await page.evaluate(()=>{
  window.creditWrites=[];
  window.fetch=async(_,options)=>{
   const body=JSON.parse(options.body);window.creditWrites.push(body);
   return Response.json(window.blocked?{code:'BUSINESS_CREDIT_LIMIT'}:{ok:true},{status:window.blocked?402:200});
  };
  if(!crypto.randomUUID)crypto.randomUUID=()=> '10000000-0000-4000-8000-000000000001';
  ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/leads/SharedAssetExport').default,{key:'credit-fixture',title:'Business asset',photos:[],creditTarget:{token:'t'.repeat(43),assetKey:'asset'}})));
  window.blocked=true;
 });
 await click('Share');await page.waitForSelector('dialog[open] a[href="/account#business-credits"]');
 await click('Continue viewing');await page.waitForSelector('dialog[open]',{hidden:true});
 await page.evaluate(()=>{window.blocked=false;window.open=()=>null;});
 await click('Share');await page.waitForSelector('[aria-label="Share outside Aim4price"]');
 await page.click('[aria-label="Close outside sharing"]');
 await page.waitForFunction(()=>window.creditWrites.at(-1).phase==='cancel');
 await click('Share');await click('WhatsApp');await page.click('[data-share-consent]');
 await click('Continue to WhatsApp');await click('Confirm I shared it');
 await page.waitForFunction(()=>window.creditWrites.at(-1).phase==='complete');
 const writes=await page.evaluate(()=>window.creditWrites);
 assert.deepEqual(writes.map(w=>w.phase),['reserve','reserve','cancel','reserve','complete']);
 assert.equal(writes[3].requestId,writes[4].requestId);
 // The licence umbrella acts on its full shared membership, even with a search active.
 await page.evaluate(()=>{
  const group={key:'tractors',name:'Tractors'};
  const assets=['Landini','McCormick','Ford'].map((title,index)=>({
    id:String(index),title,group,licenceExportToken:index<2?'shared-'+index:undefined,
    card:React.createElement('div',null,title),
  }));
  window.groupRequests=[];
  window.fetch=async(url,options)=>{
    if(url!=='/api/received-register/licence-group')return Response.json({ok:true});
    const body=JSON.parse(options.body);
    window.groupRequests.push(body);
    if(body.action==='pdf')return new Response('%PDF-group',{headers:{'Content-Type':'application/pdf'}});
    if(body.action==='check')return new Response(null,{status:204});
    return Response.json({name:group.name,version:'v1',entries:body.members.map(({id})=>({
      row:{Asset:assets[Number(id)].title,Registration:'CA '+id},photos:[],
    }))});
  };
  window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default,
    {businessName:'Example farm',licensing:true,assets}));
 });
 await page.type('input[type="search"]','Landini');
 await click('Share group');
 await page.waitForSelector('textarea[aria-label="External asset details message"]');
 const groupMessage=await page.$eval('textarea',e=>e.value);
 assert(groupMessage.includes('Landini') && groupMessage.includes('McCormick') && !groupMessage.includes('Ford'));
 assert(await page.$eval('[role="dialog"]',e=>e.textContent.includes('2 of 3 assets have download permission.')));
 await click('Add report');
 await click('Group licence report');
 await page.waitForFunction(()=>window.groupRequests.some(r=>r.action==='pdf'&&r.version==='v1'));
 await click('Email');
 await page.waitForSelector('dialog[open] [data-share-consent]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('dialog'));
 await click('WhatsApp');
 await page.waitForSelector('dialog[open] [data-share-consent]');
 await page.click('[aria-label="Close sharing disclosure"]');
 await page.waitForFunction(()=>!document.querySelector('dialog'));
 await page.click('[aria-label="Close outside sharing"]');
 await click('Manage');
 await page.waitForSelector('[role="dialog"]');
 assert.deepEqual(await page.$$eval('[role="dialog"] button',buttons=>buttons.map(b=>b.querySelector('strong')?.textContent||b.getAttribute('aria-label'))),
   ['Close group manager','Download group report']);
 for (const width of [1440,390,320]) {
   await page.setViewport({width,height:900});
   const layout=await page.$eval('[role="dialog"]',dialog=>{
     const header=dialog.querySelector('header').getBoundingClientRect();
     const report=dialog.querySelector('[data-download-option]');
     const card=report.getBoundingClientRect(), grid=report.parentElement.getBoundingClientRect();
     const bounds=dialog.getBoundingClientRect();
     return {
       width:bounds.width, left:bounds.left, right:bounds.right, headerLeft:header.left, cardLeft:card.left, cardWidth:card.width, gridWidth:grid.width,
       fits:dialog.scrollWidth<=dialog.clientWidth && report.scrollWidth<=report.clientWidth,
       aligned:Math.abs(header.left-card.left)<=2 && Math.abs(card.width-grid.width)<=2,
       hasIcon:!!report.querySelector('[aria-hidden="true"] svg'),
     };
   });
   assert(layout.fits && layout.aligned && layout.hasIcon,JSON.stringify({width,...layout}));
   assert(layout.left>=0 && layout.right<=width);
   if (width===1440) assert(layout.width>=900,'Use the wider owner group menu');
 }
 await click('Download group report');
 await page.waitForFunction(()=>window.groupRequests.at(-1).action==='pdf' && !window.groupRequests.at(-1).version);
 const groupRequests=await page.evaluate(()=>window.groupRequests);
 for(const request of groupRequests)assert.deepEqual(request.members,[{id:'0',token:'shared-0'},{id:'1',token:'shared-1'}]);
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role="dialog"]',{hidden:true});
 assert.deepEqual(errors,[]);
 console.log('PASS direct outside-share modal, original asset copy, photo toggle, permitted report selection, return flow, consent and mobile layout');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
