/* Real Discovery client, synthetic read-only APIs; no deployment credentials needed. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={
 'components/useWebsiteStyles':'exports.useWebsiteStyles=(native,website)=>window.compact?native:website;',
 'components/WebsitePortal':'exports.createPortal=(children)=>ReactDOM.createPortal(children,document.getElementById("aim4price-website-overlays"));',
 'components/DropdownOverlay':'exports.default=()=>null;',
 'components/WorkspacePrimitives':'exports.workspaceStyles={};exports.WorkspaceTitlePanel=({title,children})=>React.createElement("header",null,React.createElement("h1",null,title),children);',

};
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
 return map;
}
function add(file){
 if(Object.hasOwn(modules,file))return;
 if(file.endsWith('.css')){cssModule(file);return;}
 if(stubs[file]){modules[file]=stubs[file];return;}
 const filename=['.tsx','.ts',''].map(ext=>path.join(root,file+ext)).find(fs.existsSync);
 if(!filename)throw Error('Missing module '+file);
 modules[file]='';
 const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 modules[file]=code.replace(/require\(["']([^"']+)["']\)/g,(match,name)=>{
  if(!name.startsWith('.'))return match;
  const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),name));add(resolved);
  return 'require('+JSON.stringify(resolved)+')';
 });
}
const entry='app/asset-discovery/asset-discovery-client';add(entry);
const canvasStyles=cssModule('components/SiteWorkspaceZoom.module.css');
const fontCSS="@font-face{font-family:DiscoveryFixture;src:url(data:font/woff;base64,"+fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64')+") format('woff');font-weight:100 900;} :root{--font-body:DiscoveryFixture;--font-heading:DiscoveryFixture} body{font-family:DiscoveryFixture,Arial,sans-serif!important}";
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const appCode='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="react-dom")return ReactDOM;if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}'+
 'const Component=require('+JSON.stringify(entry)+').default;ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(Component,{dealerAppMode:window.compact&&!window.ownerApp,ownerAppMode:window.ownerApp}));';
const asset={id:'fixture-1',type:'Bakkies / LDVs',brand:'Toyota',model:'Hilux',year:'2023',usage:'140 676 km',condition:'Good',province:'Western Cape',renewalWindow:'',renewalTiming:null,enquiryId:null,enquiryStatus:null,requestAgainAtIso:null,approvedAtIso:null};
const evidence=path.join(root,'.next/discovery-focus-validation');
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let accountType='dealer', participationEnabled=true;
  let pagedResults = false;
  const access = () => ({
    accountType, canBrowse: accountType !== 'owner' || participationEnabled, canContact: true,
    participationEnabled, reason: participationEnabled ? 'allowed' : 'participation_disabled',
  });
  let approved=false,fail=false,requested=false,denied=false,failedPhoto=false;
  const state = () => approved ? 'approved' : denied ? 'temporarily_denied' : requested ? 'pending' : null;
  await page.setRequestInterception(true);
  page.on('request',request=>{
   const url=request.url(),respond=body=>request.respond({contentType:'application/json',body:JSON.stringify(body)});
   if(url.includes('/recently-advertised'))return respond({ok:true,canContactAdvertisers:true,adverts:[{...asset,id:'advert-1',title:'Toyota Hilux',area:'George, Western Cape',advertiserName:'Test advertiser',advertiserType:'business',status:'available',statusLabel:'Available',publishedAtIso:'2026-10-18T00:00:00Z',priceExVat:275000,imageUrl:'',imageUrls:[],marketplaceHref:null,contactEligible:false,description:'Saved advert details'}]});
   if(url.endsWith('/api/asset-discovery/participation') && request.method()==='PATCH'){
    participationEnabled=JSON.parse(request.postData()).enabled;
    return respond({ok:true,access:access()});
   }
   if(url.endsWith('/api/asset-discovery') && request.method()==='POST'){
    requested=true;return respond({ok:true,enquiry:{id:'enquiry-1',status:'pending'}});
   }
   if(url.includes('/enquiries/') && request.method()==='DELETE'){
    requested=false;return respond({ok:true});
   }
   if (pagedResults && new URL(url).pathname === '/api/asset-discovery') {
    const params = new URL(url).searchParams;
    const page = Number(params.get('page')), pageSize = Number(params.get('pageSize'));
    const totalItems = 65, offset = (page - 1) * pageSize;
    const listings = Array.from({ length: Math.min(pageSize, totalItems - offset) }, (_, i) => ({
     ...asset, id: String(offset + i + 1), model: 'Hilux ' + (offset + i + 1), year: i ? '2023' : 'Unknown',
    }));
    return respond({ok: true, access: access(), assets: listings,
     pagination: {page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize), rangeStart: offset + 1, rangeEnd: offset + listings.length}});
   }
   if(url.includes('/api/asset-discovery')&&!url.includes('/assets/'))return respond({ok:true,access:access(),assets:[{...asset,approvedAtIso:approved?'2026-12-01T12:00:00Z':null,enquiryId:state()?'enquiry-1':null,enquiryStatus:state(),requestAgainAtIso:denied?'2099-01-01T12:00:00Z':null}],pagination:{page:1,pageSize:10,totalItems:1,totalPages:1,rangeStart:1,rangeEnd:1},summary:{totalAssets:1,typeCount:1,provinceCount:1}});
   if(url.includes('/assets/'))return fail?request.respond({status:500,contentType:'application/json',body:'{"ok":false,"error":"Fixture details unavailable"}'}):respond({ok:true,details:{asset,enquiryStatus:state(),enquiryId:state()?'enquiry-1':null,photosUnlocked:approved,contactUnlocked:approved,photoUrls:approved?[...(failedPhoto?['https://discovery.test/unavailable.jpg']:[]),'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="green"/></svg>']:[],ownerContact:approved?{businessName:'Test equipment owner',phone:'0123456789',email:'owner@example.test',location:'George, Western Cape'}:null,accessSource:approved?'approved_enquiry':null}});
   if(url.startsWith('data:'))return request.continue();
   if(url==='https://discovery.test/')return request.respond({contentType:'text/html',body:'<html><body></body></html>'});
   return request.abort();
  });
  async function open(width,compact=false,zoom=1){
   await page.setViewport({width,height:900});await page.goto('https://discovery.test/');
   const host = '<div id="app"></div><div id="aim4price-website-overlays"></div>';
   const layout = compact ? host : `<div data-website-canvas class="${canvasStyles.canvas}" style="zoom:${zoom}">${host}</div>`;
   await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;background:#eef5f0}#app{padding:24px}button{font:inherit}'+fontCSS+fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8')+sheets.join('\n')+'</style>'+layout);
   await page.evaluate((compact,ownerApp)=>{window.compact=compact;window.ownerApp=ownerApp;},compact,compact&&accountType==='owner');
   await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:appCode});
   await page.waitForSelector(access().canBrowse ? '[data-discovery-card] button[aria-expanded]' : '#discovery-opt-in-title');
  }
  pagedResults = true;
  const pager = 'nav[aria-label="Asset Discovery pagination"]';
  for (const [width, compact] of [[1440, false], [320, true]]) {
   await open(width, compact);
   const cards = 'section[aria-label="Asset Discovery assets"] article[data-discovery-card]';
   assert.equal(await page.$('section[aria-label="Asset Discovery assets"] table'), null);
   assert.equal(await page.$$eval(cards, elements => elements.length), 10);
   const control = label => pager + ' button[aria-label="' + label + '"]';
   const activeColour = 'rgb(20, 102, 77)';
   for (const label of ['Page 1', 'Show 10 per page']) {
    assert.equal(await page.$eval(control(label), el => getComputedStyle(el).backgroundColor), activeColour);
   }
   assert.equal(await page.$eval(control('Previous page'), el => el.disabled), true);
   await page.click(control('Page 7'));
   await page.waitForSelector(control('Page 7') + '[aria-current="page"]');
   assert.equal(await page.$eval(control('Next page'), el => el.disabled), true);
   assert.equal(await page.$eval(cards + ' :is(h2,h3)', el => el.textContent), 'Toyota Hilux 61');
   await page.click(control('Previous page'));
   await page.waitForSelector(control('Page 6') + '[aria-current="page"]');
   await page.click(control('Next page'));
   await page.waitForSelector(control('Page 7') + '[aria-current="page"]');
   for (const size of [25, 50, 10]) {
    await page.click(control('Show ' + size + ' per page'));
    await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count, {}, cards, size);
    assert.equal(await page.$eval(control('Page 1'), el => el.getAttribute('aria-current')), 'page');
    await page.waitForFunction((selector, colour) => {
     const button = document.querySelector(selector);
     return button?.getAttribute('aria-pressed') === 'true' && getComputedStyle(button).backgroundColor === colour;
    }, {}, control('Show ' + size + ' per page'), activeColour);
   }
   console.log('PASS Discovery cards and button pagination at ' + width);
  }
  pagedResults = false;
  for (const [width, compact] of [[1920,false],[1440,false],[390,true]]) {
    accountType='owner';
    participationEnabled=false;
    await open(width,compact,width===1920 ? 1.325 : 1);
    const panel=await page.$('section[aria-labelledby="discovery-opt-in-title"]');
    assert.match(await panel.$eval('p strong',el=>el.innerText),/Your eligible assets will also be shared/);
    const box=await panel.boundingBox();
    assert(box.x>=0 && box.x+box.width<=width+1, 'Opt-in card fits viewport');
    if (!compact) {
      const header=await page.$('[aria-label="Discovery participation required"] > section:first-child');
      const headerBox=await header.boundingBox();
      assert(Math.abs(box.x-headerBox.x)<1 && Math.abs(box.x+box.width-headerBox.x-headerBox.width)<1,
        'Opt-in card aligns with both edges of the Discover Assets header at '+width);
    }
    const toggle=await panel.$('[aria-controls="discovery-participation-exclusions"]');
    const exclusions='#discovery-participation-exclusions';
    assert.equal(await page.$eval(exclusions,el=>el.hidden),true);
    await page.screenshot({path:path.join(evidence,'owner-opt-in-'+width+'.png')});
    await toggle.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector(exclusions,{visible:true});
    assert.equal(await page.$$eval(exclusions+' li',items=>items.length),4);
    await toggle.click();
    assert.equal(await toggle.evaluate(el=>el.getAttribute('aria-expanded')),'false');
    assert.equal(participationEnabled,false);
    const enable=await panel.$('button:not([aria-controls])');
    assert.equal(await enable.evaluate(el=>el.innerText),'Turn on Discovery');
    await enable.click();
    await page.waitForSelector('[data-discovery-card] button[aria-expanded]');
    assert.equal(participationEnabled,true);
    participationEnabled=false;
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await page.waitForSelector('#discovery-opt-in-title');
    console.log('PASS owner opt-in, exclusions and browsing at '+width);
  }
  participationEnabled=true;
  const settingsLink = 'a[href="/account#discovery-settings-from-discovery"]';
  for (const role of ['owner', 'dealer']) {
   accountType = role;
   await open(1440, false);
   assert.equal(await page.$eval(settingsLink, link => link.textContent.trim()), 'Settings');
  }
  async function accessMessageLines() {
   await page.evaluate(() => document.fonts.ready.then(() => true));
   return page.$eval('[role="dialog"] [aria-label="Owner access"] p', paragraph => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
   });
  }
  const requestPanelWidths = new Map();
  for(const [width,compact] of [[1920,false],[1440,false],[768,false],[390,true],[320,true]]){
   approved=false;fail=false;await open(width,compact,width===1920 ? 1.325 : 1);
   if(compact) assert.equal(await page.$(settingsLink), null);
   if(compact) await page.screenshot({path:path.join(evidence,'browse-'+width+'.png')});
   const trigger='button[aria-label="Open Toyota Hilux details"]';
   await page.click('[data-discovery-card] h2, [data-discovery-card] h3');
   const dialog = '#discovery-details-fixture-1';
   await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('Request the owner’s approval to view photos and contact details.'), {}, dialog);
   if(!compact) assert.equal(await accessMessageLines(),1,'Approval message fits on one line at '+width);
   const summary = await page.$eval(dialog, panel => {
    const header = panel.querySelector('header');
    const title = header.querySelector('h2').getBoundingClientRect();
    const labels = [...header.querySelectorAll('dt')];
    const firstFact = labels[0].getBoundingClientRect();
    const close = header.querySelector('button[data-modal-close]');
    return { width: panel.clientWidth, facts: labels.map(label => label.textContent.trim()),
     besideTitle: firstFact.left >= title.right && firstFact.top < title.bottom,
     closeText: close.textContent.trim(), closeWidth: close.getBoundingClientRect().width };
   });
   assert.deepEqual(summary.facts, ['Year', 'Usage', 'Condition']);
   assert.ok(summary.closeText === '×' && summary.closeWidth >= 44);
   if (width >= 1440) assert.ok(summary.besideTitle && summary.width >= 1100);
   requestPanelWidths.set(width, summary.width);
   assert.equal(await page.$$eval('[role="dialog"]', nodes => nodes.length), 1);
   assert.equal(await page.$eval(dialog, e => e.closest('[data-discovery-card]')), null);
   assert(await page.$eval('#app', e => e.inert));
   assert(await page.$eval(dialog, e => {
     const r = e.getBoundingClientRect();
     return Math.abs(r.left - (innerWidth - r.right)) < 2 && r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth;
   }), 'Detail dialog fits and is centered');
   assert.equal(await page.$(dialog + ' img'), null);
   assert.equal(await page.$(dialog + ' a[href^="tel:"]'), null);
   const scroll = await page.evaluate(() => window.scrollY);
   await page.screenshot({path:path.join(evidence,'discovery-'+width+'.png')});
   await page.click('button[aria-label="Close asset details"]');
   assert.equal(await page.$(dialog), null);
   assert.equal(await page.$eval(trigger, e => e === document.activeElement), true);
   assert.equal(await page.evaluate(() => window.scrollY), scroll);
   assert.equal((await page.$$('[inert]')).length, 0);
   console.log('PASS centered Discovery dialog, locked media and focus restoration at '+width);
  }
  const details = '#discovery-details-fixture-1';
  const openHilux = 'button[aria-label="Open Toyota Hilux details"]';
  await open(1440);
  await page.click(openHilux);
  async function clickAction(label) {
   await page.waitForFunction((selector,text) => [...document.querySelectorAll(selector+' button')].some(button => button.textContent.trim()===text && !button.disabled), {}, details, label);
   await page.evaluate((selector,text) => [...document.querySelectorAll(selector+' button')].find(button => button.textContent.trim()===text).click(), details, label);
  }
  await clickAction('Request access');
  await page.waitForFunction(() => document.querySelector('[data-discovery-card]').textContent.includes('Awaiting approval'));
  assert.equal(await accessMessageLines(),1,'Pending message fits beside the retract button');
  await clickAction('Retract request');
  await page.waitForFunction(() => document.querySelector('[data-discovery-card]').textContent.includes('Approval required'));
  await page.keyboard.press('Escape');
  denied = true;
  for (const [width, compact, zoom] of [[1920, false, 1.325], [1440, false, 1], [320, true, 1]]) {
   await open(width, compact, zoom);
   await page.click(openHilux);
   await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('2099'), {}, details);
   const layout = await page.$eval(details, dialog => {
    const facts = [...dialog.querySelectorAll('dt')].map(node => node.getBoundingClientRect().top);
    const bounds = dialog.getBoundingClientRect();
    return {
     width: dialog.clientWidth,
     horizontalFacts: facts.length === 3 && facts.every(top => Math.abs(top - facts[0]) < 2),
     fits: bounds.left >= 0 && bounds.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth,
     heading: dialog.querySelector('[aria-label="Owner access"] h3')?.textContent,
     privateData: Boolean(dialog.querySelector('img, a[href^="tel:"], a[href^="mailto:"]')),
     canRequest: [...dialog.querySelectorAll('button')].some(button => button.textContent === 'Request access'),
    };
   });
   assert.ok(layout.fits && !layout.privateData && !layout.canRequest);
   assert.equal(layout.width, requestPanelWidths.get(width), 'Request and declined dialogs use the same width');
   assert.equal(layout.heading, 'Access declined');
   if (!compact) assert.ok(layout.width >= 700 && layout.horizontalFacts, 'Declined asset uses the desktop layout on the website canvas');
   await page.screenshot({path:path.join(evidence,'declined-discovery-'+width+'.png')});
   await page.keyboard.press('Escape');
  }
  denied=false;
  approved=true;await open(390,true);await page.click('button[aria-label="Open Toyota Hilux details"]');await page.waitForSelector('button[aria-label="Open Toyota Hilux photo 1"]');await page.click('button[aria-label="Open Toyota Hilux photo 1"]');await page.waitForSelector('button[aria-label="Close asset photos"]');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));assert.ok(await page.$('#discovery-details-fixture-1'));await page.click('button[aria-label="Close asset details"]');
  approved=true;await open(1440);await page.click('button[aria-label="Open Toyota Hilux details"]');
  await page.waitForSelector('button[aria-label="Open Toyota Hilux photo 1"]');
  await page.click('button[aria-label="Open Toyota Hilux photo 1"]');await page.waitForSelector('button[aria-label="Close asset photos"]');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));
  assert.ok(await page.$('#discovery-details-fixture-1'),'closing photos keeps asset details open');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('#discovery-details-fixture-1'),null);
  // The approved detail view must fit the normal desktop canvas and narrow app widths.
  failedPhoto=true;
  for (const width of [1440, 390, 320]) {
   await open(width, width < 700);
   if (width === 1440) await page.setViewport({width,height:650});
   await page.click(openHilux);
   await page.waitForFunction(selector => document.querySelector(selector)?.innerText.includes('Photo unavailable'), {}, details);
   const measurement=await page.$eval(details, dialog => {
    const body=dialog.querySelector('header + div');
    const facts=[...dialog.querySelectorAll('header dt')].map(label=>label.getBoundingClientRect());
    return {fitsWidth:body.scrollWidth<=body.clientWidth, fitsHeight:body.scrollHeight<=body.clientHeight+1,
     aligned:facts.length === 3 && facts.every(label=>Math.abs(label.top-facts[0].top)<2)};
   });
   assert.ok(measurement.fitsWidth, 'No horizontal overflow at '+width);
   if(width===1440) assert.ok(measurement.fitsHeight && measurement.aligned, 'Facts align and desktop content fits at 650px height');
   assert.ok(await page.$(details+' a[href^="tel:"]'));
   assert.ok(await page.$(details+' a[href^="mailto:"]'));
   assert.ok(await page.$(details+' a[href*="wa.me"]'));
   await page.screenshot({path:path.join(evidence,'approved-discovery-'+width+'.png')});
   await page.click(details+' button[aria-label="Next photo"]');
   await page.waitForSelector(details+' button[aria-label="Open Toyota Hilux photo 2"]:not([disabled])');
   await page.keyboard.press('Escape');
  }
  failedPhoto=false;
  await open(390,true);await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText==='Recent adverts').click());await page.waitForSelector('button[aria-label="Open Toyota Hilux advert details"]');await page.click('button[aria-label="Open Toyota Hilux advert details"]');await page.waitForSelector('#recent-advert-advert-1');await page.screenshot({path:path.join(evidence,'recent-advert-390.png')});await page.click('button[aria-label="Close asset details"]');assert.equal(await page.$('#recent-advert-advert-1'),null);
  fail=true;await open(1440);await page.click('button[aria-label="Open Toyota Hilux details"]');
  await page.waitForFunction(()=>document.querySelector('#discovery-details-fixture-1')?.textContent.includes('Fixture details unavailable'));
  await page.click('button[aria-label="Close asset details"]');assert.equal(await page.$('#discovery-details-fixture-1'),null);
  fail=false;approved=true;asset.brand='New Holland';asset.model='TT4.90 4WD Openstation';
  await open(390,true);await page.setViewport({width:390,height:700});
  await page.click('[data-discovery-card] button[aria-expanded]');
  await page.waitForSelector('[aria-label="Owner contact"]');
  assert(await page.$(details + ' a[href^="https://wa.me/"]'));
  assert(await page.$(details + ' a[href^="tel:"]'));
  assert(await page.$(details + ' a[href^="mailto:"]'));
  assert(await page.$eval('[role="dialog"]',e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&e.scrollWidth<=e.clientWidth;}),'Long title fits on a short phone');
  await page.screenshot({path:path.join(evidence,'long-title-390.png')});
  await page.$eval('#discovery-details-fixture-1 [class*="scroll"]',e=>e.scrollTop=e.scrollHeight);
  await page.screenshot({path:path.join(evidence,'contact-390.png')});
  await page.click('button[aria-label="Close asset details"]');
  assert.deepEqual(errors,[]);console.log('PASS nested photos, Escape and dismissible failed details');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
