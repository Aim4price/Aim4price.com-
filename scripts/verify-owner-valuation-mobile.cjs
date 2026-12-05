/* Owner valuation browser regression: real component/CSS, synthetic API fixtures; no live writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const appMode=process.env.APP_MODE||'owner',appRoot=appMode==='owner'?'/owner-app':'/'+appMode;
const extended=process.env.DETAILS_EXTENDED==='1';
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'lib/marketplace-ad-renderer':'exports.createMarketplaceAdJpeg=async()=>({blob:new Blob(["jpeg fixture"])});exports.downloadMarketplaceAd=()=>{window.fixtureDownloads=(window.fixtureDownloads||0)+1;};exports.marketplaceAdFilename=()=>"advert.jpg";','components/AppHeader':'module.exports=()=>null;', 'components/ListingAlertSettings':'module.exports=()=>null;', 'components/useWebsiteStyles':'exports.useWebsiteStyles=(native)=>native;', 'components/DateInput':'module.exports=()=>null;', 'lib/use-dealer-app-root':'exports.useDealerAppRoot=()=>'+JSON.stringify(appMode==='middleman'?'/middleman':'/dealer')+';'};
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



add('components/app-flow.module.css');add('app/valuation/valuation-client');add('app/owner-app/owner-app.module.css');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="react-dom")return ReactDOM;if(name==="next/dynamic")return ()=>()=>null;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({back(){},push(href){window.__lastNavigation=href;},replace(){}}),usePathname:()=>'+JSON.stringify(appRoot+'/valuation')+'};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';

(async()=>{const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});try{
const page=await browser.newPage();const errors=[];const saves=[],listings=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:Number(process.env.VIEWPORT_WIDTH||393),height:Number(process.env.VIEWPORT_HEIGHT||852)});
await page.setRequestInterception(true);page.on('request',r=>{let data={ok:true};const u=r.url();if (/^(data|blob):/.test(u)) return r.continue();
if(new URL(u).pathname==='/api/asset-register/uploads' && r.method()==='POST')
  data={ok:true,uploads:Array.from({length:4},(_,i)=>({url:'/uploads/advert-'+i+'.jpg'}))};
if(new URL(u).pathname==='/api/marketplace' && r.method()==='POST'){
  const listing=JSON.parse(r.postData());listings.push(listing);
  data={ok:true,listing:{...listing,id:'listing-preview',title:'Fixture baler',imageUrls:[],usageUnit:'percent',publishedAtIso:'2026-01-01',location:'Test area'}};
}if(u.includes('/api/asset-registers'))data={ok:true,registers:Array.from({length:12},(_,i)=>({id:'register-'+i,businessName:'Farm register '+i,isSelected:i===0}))};if(u.includes('/api/valuation-runs')){saves.push(JSON.parse(r.postData()));data=saves.length===1?{ok:false,error:'Save failed. Please try again.'}:{ok:true,assetId:'saved-test-asset'};}if(u.includes('/api/me'))data={ok:true,signedIn:true,user:{accountType:appMode==='owner'?'owner':'dealer'}};if(u.includes('/api/equipment-families'))data={ok:true,families:[{id:1,sectorId:1,sectorKey:'agricultural',sectorLabel:'Agricultural',familyKey:'round_baler',familyLabel:'Round Baler',isPropelled:false,usageMetricType:'percent',valuationMode:'percent_used',catalogMode:'generic_specs',sortOrder:1,isActive:true}]};if(extended&&u.includes('/api/equipment-families'))Object.assign(data.families[0],{familyKey:'small_field_tractor',familyLabel:'Small Field Tractor',isPropelled:true,usageMetricType:'hours',valuationMode:'hours'});if(u.includes('/api/equipment-families')){const base=data.families[0];data.families.push(...Array.from({length:18},(_,i)=>({...base,id:i+2,familyKey:'fixture_'+i,familyLabel:'Feed equipment type '+(i+1)})));}if(u.includes('/api/generic-valuations')){const input=JSON.parse(r.postData()||'{}');const calc={replacementPriceBasis:'user',replacementPriceExVat:485000,aim4priceValueExVat:293250,valuationMidExVat:293250,marketabilityFactor:1,lifeWorkedPercent:50,lifeRemainingPercent:50};data={ok:true,result:{...input,sector:{id:1,key:'agricultural',label:'Agricultural'},family:{id:1,key:'round_baler',label:'Round Baler',usageMetricType:'percent',valuationMode:'percent_used',isPropelled:false,catalogMode:'generic_specs'},brand:{id:1,slug:'krone',name:'Krone'},replacementPriceBasis:'user',userReplacementCalculation:calc,selectedCalculation:calc,aim4priceValueExVat:293250,marketSources:[],notes:[],confidenceLabel:'Medium',confidenceScore:60}};}
if (u.includes('/api/generic-valuations')) {
  data.result.breakdowns = { user: { token: 'fixture-breakdown', report: {
    rows: [
      { label: 'Starting replacement price', percent: null, change: 0, value: 485000 },
      { label: 'Depreciation', percent: -40, change: -194000, value: 291000 },
      { label: 'Fitted extra', percent: null, change: 2250, value: 293250 },
    ],
    notes: ['Front loader: R 4500.00 replacement x 50.0000% retained = R 2250.00.'],
    total: 293250,
  } } };
}
if(u.includes('/api/saleability/quote'))data={quote:{priceExVat:260000,resultLabel:'Realistic Market Value',modelVersion:'2',ease:{score:74,version:'2',provisional:false}}};r.respond({contentType:'application/json',body:JSON.stringify(data)});});
await page.goto('https://preview.test');await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial;background:#eef5f0}'+fs.readFileSync(path.join(root,'app/modal-close.css'),'utf8')+sheets.join('\n')+'</style><div id="app"></div>');await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:runtime+'const C=require("app/valuation/valuation-client").default;const owner='+JSON.stringify(appMode==='owner')+';const css=require(owner?"app/owner-app/owner-app.module.css":"app/dealer/dealer.module.css");ReactDOM.createRoot(document.getElementById("app")).render(React.createElement("div",{className:(owner?css.appShell:css.dealerLayout)+" "+require("components/app-flow.module.css").surface},React.createElement("div",{className:css.module+" "+(owner?"":css.compactWorkspace)},React.createElement(C,'+JSON.stringify(appMode==='owner'?{ownerAppMode:true}:{dealerAppMode:true})+'))));'});

// Compare the real text styles after each editor mounts, including compact shell overrides.
const readSubheaders = selector => page.$$eval(selector, elements => elements.map(element => {
  const style = getComputedStyle(element);
  return [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing, style.color];
}));
let referenceSubheader;
const checkSubheaders = async selector => {
  const styles = await readSubheaders(selector);
  assert(styles.length > 0, 'Missing subheader at ' + selector);
  for (const style of styles) assert.deepEqual(style, referenceSubheader, selector);
};
const shot=async name=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' must not overflow horizontally');if(['sector','modes','family'].includes(name)){assert(await page.$eval('[data-valuation-action="back"]',e=>getComputedStyle(e.parentElement).display==='none'),'Entry screens use the permanent Back control');if(name==='sector'&&Number(process.env.VIEWPORT_WIDTH||393)<=640)assert(await page.$$eval('[aria-label^="Choose "]',els=>els.length===4&&els.every(e=>{const h=e.getBoundingClientRect().height;return h>=80&&h<=112;})),'Sector cards keep compact touch-friendly heights');if(Number(process.env.VIEWPORT_WIDTH||393)<=640)assert(await page.$eval('#valuation-wizard-card',e=>e.getBoundingClientRect().bottom<=innerHeight-8),'Entry content should fit the phone viewport');}if(name.startsWith('tour-') && Number(process.env.VIEWPORT_WIDTH||393)<=640) {
  await page.waitForFunction(()=>!document.querySelector('dialog[open]').getAnimations({subtree:true}).some(a=>a.playState==='running'));
  assert(await page.evaluate(step=>{
    const target=document.querySelector('[data-value-tour="'+step.replace('tour-','').replace('market','saleability')+'"]');
    const focus=target.querySelector('[data-value-tour-focus]')||target;
    const spot=document.querySelector('dialog [aria-hidden="true"]');
    const panel=document.querySelector('#value-tour-title').parentElement.getBoundingClientRect();
    if(!spot)return false;
    const r=focus.getBoundingClientRect(),s=spot.getBoundingClientRect();
    return s.top<=r.top+1 && s.bottom>=r.bottom-1 && s.left<=r.left+1 && s.right>=r.right-1 && (panel.top>=s.bottom-1 || panel.bottom<=s.top+1);
  },name),name+' must highlight the whole target without covering it');
}
if (['year', 'usage', 'lifetime', 'popularity', 'extras'].includes(name)) {
  assert(await page.$eval('header:has(> [data-kind])', header => {
    const icon = header.querySelector('[data-kind]').getBoundingClientRect();
    const title = header.querySelector('h3').getBoundingClientRect();
    const hint = header.querySelector('p').getBoundingClientRect();
    const close = header.querySelector('[data-modal-close]').getBoundingClientRect();
    return icon.width > 0 && icon.right <= title.left && Math.abs(title.left - hint.left) < 1
      && hint.top >= title.bottom - 1 && close.left >= title.right - 1;
  }), name + ' title and subheader must be stacked beside the icon');
}
await page.screenshot({path:'/tmp/value-real-'+appMode+'-'+(process.env.VIEWPORT_WIDTH||393)+'-'+name+'.png',fullPage:false});console.log('PASS screen',name);};
const click=async label=>{await page.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>!b.disabled&&b.getClientRects().length&&(b.innerText.trim()===t||b.getAttribute('aria-label')===t)),{},label);await page.evaluate(t=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&(b.innerText.trim()===t||b.getAttribute('aria-label')===t)).click(),label);};
await shot('sector');
assert.equal(await page.$$eval('nav [aria-label="Back"] svg', icons => icons.length), 0);
await click('Choose Agricultural');await shot('modes');await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Basic')).click());await shot('family');if(process.env.ENTRY_ONLY==='1'){assert.deepEqual(errors,[]);console.log('PASS opening valuation screens');return;}await page.type('input[placeholder="e.g. tractor, baler, spreader"]',extended?'Tractor':'Round');await click(extended?'Small Field Tractor':'Round Baler');await shot('brand');
assert.equal(await page.$eval('input[placeholder="Enter the manufacturer"]', input => getComputedStyle(input).cursor), 'text');
[referenceSubheader] = await readSubheaders('[class*="basicIdentityIntro"]');
assert(referenceSubheader && referenceSubheader[2] === '600', 'Use the step subtitle as the reference');
await page.type('input[placeholder="Enter the manufacturer"]','Krone');await page.type('input[placeholder="Model name or number"]','Fortima 1250MC');await click('Continue');await page.waitForFunction(()=>document.body.innerText.includes('Specification level'));await shot('level');
await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Standard')).click());await click('Continue');await shot('specs');
await checkSubheaders('[class*="specStepContent"] small');
await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Choose year')).click());await shot('year');await click('Continue');
await page.click('#valuation-usage-step');await shot('usage');
if(extended)await page.type('#usage-meter-input','4000');
await click('Continue');
if(extended){await page.waitForSelector('#usage-lifetime-title');await shot('lifetime');await click('Continue');}
await page.click('#valuation-condition-step');await checkSubheaders('[class*="conditionRouteCopy"] small');
await click('Use Basic condition');await shot('condition');
await checkSubheaders('[class*="conditionChoiceCopy"] small');await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Good')).click());await click('Continue');
if(extended){
 await page.click('#valuation-condition-step');await click('Use Advanced condition');
 for(let i=0;i<5;i++){
  await page.waitForFunction(()=>document.querySelector('[class*="advancedQuestionHeading"]'));
  await shot('advanced-'+i);
  const heading=await page.$eval('[class*="advancedQuestionHeading"]',e=>e.textContent);
  await page.evaluate(()=>document.querySelector('button[class*="dealerAssessmentOption"]').click());
  if(i<4)await page.waitForFunction(old=>document.querySelector('[class*="advancedQuestionHeading"]')?.textContent!==old,{},heading);
 }
 await click('Continue');
}
const demandDialog='dialog[aria-labelledby="buyer-demand-title"]';
const demandOptions=demandDialog+' input[type="radio"]';
const chooseDemand=async rating=>page.click(demandDialog+' label:has(input[value="'+rating+'"])');
await page.click('#valuation-popularity-step');
await page.waitForSelector(demandDialog+'[open]');
await checkSubheaders('#buyer-demand-title-hint');
assert.deepEqual(await page.$$eval(demandOptions,rs=>rs.map(r=>r.getAttribute('aria-label'))),['1 of 5, Very low','2 of 5, Low','3 of 5, Average','4 of 5, High','5 of 5, Very high']);
assert.equal(await page.$(demandOptions+':checked'),null);
assert(await page.$eval(demandDialog+' footer button:last-child',b=>b.disabled && b.textContent.trim()==='Continue' && !b.querySelector('svg')));
await chooseDemand(3);await page.keyboard.press('ArrowRight');
assert.equal(await page.$eval(demandOptions+':checked',r=>r.value),'4');
await shot('popularity');await page.click(demandDialog+' footer button:last-child');
await page.waitForFunction(()=>document.querySelector('#valuation-popularity-step').innerText.includes('4 / 5 · High'));
await page.click('#valuation-popularity-step');await page.waitForSelector(demandOptions+':checked');
assert.equal(await page.$eval(demandOptions+':checked',r=>r.value),'4');
await chooseDemand(1);await page.keyboard.press('Escape');
await page.waitForSelector(demandDialog,{hidden:true});
assert((await page.$eval('#valuation-popularity-step',b=>b.innerText)).includes('4 / 5 · High'));
await page.click('#valuation-extras-step');await click('Choose fitted extras');await shot('extras');
await checkSubheaders('[class*="detailsModalText"], [class*="basicExtrasGrid"] [class*="choiceCardNote"]');
await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Other extra')).click());await shot('extras-fields');
await page.type('input[placeholder="e.g. Weight set"]','Weight set');await page.type('input[placeholder="e.g. 25 000"]','25000');await click('Continue');await shot('details-ready');await click('Continue');await shot('replacement');
const priceLayout = await page.evaluate(() => {
  const editor = document.querySelector('[aria-label="Asset price"]').getBoundingClientRect();
  const summary = document.querySelector('[aria-label="Replacement price breakdown"]').getBoundingClientRect();
  return {fits: summary.right <= innerWidth + 1, stacked: summary.top >= editor.bottom,
    sideBySide: summary.left >= editor.right && Math.abs(summary.top - editor.top) < 1};
});
assert(priceLayout.fits);
if (Number(process.env.VIEWPORT_WIDTH || 393) <= 430) assert(priceLayout.stacked, 'Breakdown follows price controls on phones');
if (Number(process.env.VIEWPORT_WIDTH || 393) >= 1280) assert(priceLayout.sideBySide, 'Desktop shows the breakdown beside the price');

await page.type('input[placeholder="Enter price"]','460000');await click('Get my estimate');await shot('confirmation');if(process.env.DETAILS_ONLY==='1'){assert.deepEqual(errors,[]);console.log('PASS all valuation detail screens');return;}await click('I understand, get my estimate');await page.waitForSelector('dialog[open]');await shot('tour-value');await click('Next');await shot('tour-replacement');await click('Next');await shot('tour-market');await click('Done');await shot('result');
const breakdown = '[aria-label="Estimate calculation"]';
for (const included of [false, true, false]) {
  await click(included ? 'VAT included' : 'VAT excluded');
  const report = await page.$eval(breakdown, section => ({
    caption: section.querySelector('caption').textContent,
    rows: [...section.querySelectorAll('tbody tr')].map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent)),
    total: section.querySelector('tfoot tr').textContent,
    note: section.querySelector('ul li').textContent,
  }));
  const expected = await page.evaluate(included => {
    const format = new Intl.NumberFormat('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return Object.fromEntries([485000, 194000, 291000, 2250, 293250, 4500].map(value =>
      [value, 'R ' + format.format(included ? value * 1.15 : value)]));
  }, included);
  assert.match(report.caption, included ? /include VAT/ : /exclude VAT/);
  assert.deepEqual(report.rows, [
    ['N/A', 'N/A', expected[485000]], ['-40%', '−' + expected[194000], expected[291000]],
    ['N/A', '+' + expected[2250], expected[293250]],
  ]);
  assert.equal(report.total, 'Final estimate (' + (included ? 'incl.' : 'excl.') + ' VAT)' + expected[293250]);
  assert.equal(report.note, 'Front loader: ' + expected[4500] + ' replacement x 50.0000% retained = ' + expected[2250] + '.');
}
if (appMode === 'owner') {
  const icons = await page.$$eval('[class*="resultFinalActionsButtons"] button > [data-kind], [class*="priceComparisonCard"] [class*="resultReplacementHeading"] > [data-kind]', elements =>
    elements.map(icon => {
      const tile = icon.getBoundingClientRect(), text = icon.nextElementSibling.getBoundingClientRect();
      return { kind: icon.dataset.kind, gap: text.left - tile.right, top: tile.top - text.top, bottom: tile.bottom - text.bottom,
        width: tile.width, glyph: icon.querySelector('svg').getBoundingClientRect().width };
    }));
  assert.deepEqual(icons.map(icon => icon.kind), ['save', 'pdf', 'advert', 'replacement', 'market']);
  for (const icon of icons) {
    assert(Math.abs(icon.top) < 2 && Math.abs(icon.bottom) < 2 && icon.gap >= 8 && icon.width >= 44 && icon.glyph > 23,
      'Icon tile should align with its title and subheader: ' + JSON.stringify(icon));
  }
}
await page.$eval('[data-value-tour="replacement"] > button',button=>button.click());await shot('replacement-edit');await click('Cancel');
assert(await page.$$eval('[class*=resultPriceParts] dd',els=>els.length===3&&els.every(e=>e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().height<35)),'Replacement amounts stay on one line');
if(appMode==='middleman') { assert(!(await page.evaluate(()=>document.body.innerText)).includes('Save to Asset Register'),'Middleman has no register action'); assert(await page.$eval('[data-result-action="create-ad"]',e=>!e.disabled),'Middleman can create an advert without a register'); }if(appMode==='owner'){await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Save to My Assets')).click());await shot('save-review');await checkSubheaders('#final-save-description');
assert(await page.$eval('[data-save-review-body]',body=>body.scrollHeight<=body.clientHeight+2 && Boolean(body.firstElementChild.querySelector('#final-save-register-trigger'))),'Register comes first and the review body has no internal scrollbar');
assert(await page.$eval('[aria-label="Market value option"]', row =>
  row.querySelector('svg').getBoundingClientRect().right <= row.querySelector('strong').getBoundingClientRect().left
), 'Market value icon fits beside its label in the register review');
await shot('save-destination');
await page.click('#final-save-register-trigger');await page.waitForSelector('input[aria-label="Search asset registers"]');await shot('register-picker');
assert.equal(await page.$$eval('[aria-label="Available asset registers"] button',els=>els.length),4);
assert(await page.$eval('[aria-label="Available asset registers"]',list=>list.scrollHeight<=list.clientHeight+2),'Register results fit on each page');
await page.click('[aria-label="Register pages"] button:last-child');
assert(await page.$eval('[aria-label="Register pages"]',el=>el.textContent.includes('Page 2 of 3')));
await page.type('input[aria-label="Search asset registers"]','Farm register 11');
await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Farm register 11')).click());await click('Continue');
await page.waitForSelector('#final-save-register-name',{visible:true});
assert.equal(await page.$eval('#final-save-register-name',e=>e.textContent),'Farm register 11');
await click('Save asset');await page.waitForFunction(()=>document.body.innerText.includes('Save failed. Please try again.'));
assert.equal(saves[0].registerId,'register-11');await shot('save-error');
await click('Save asset');await page.waitForFunction(()=>window.__lastNavigation==='/owner-app/assets/saved-test-asset');assert.equal(saves[1].registerId,'register-11');
await click('Close final save step');
const downloadPdf = '[data-result-action="download-pdf"]';
// Bring the action below the fixed phone navigation after dismissing the save dialog.
await page.$eval(downloadPdf, button => button.scrollIntoView({block: 'center', behavior: 'instant'}));
await page.click(downloadPdf);
await page.waitForSelector('dialog[open][aria-labelledby="pdf-options-title"]');
await page.waitForSelector('[data-estimate-report-photos] button');
await shot('pdf-options');await checkSubheaders('#pdf-options-description');
assert(await page.$eval('[aria-label="Market value report option"]', row => {
  const icon = row.querySelector('svg').getBoundingClientRect();
  return icon.right <= row.querySelector('strong').getBoundingClientRect().left;
}), 'Market value icon must fit beside its label');
assert(await page.$eval('[aria-labelledby="pdf-options-title"] footer button', button => button.getBoundingClientRect().width >= 90), 'PDF Back button must stay easy to tap');
await click('Close PDF options');
await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Save to My Assets')).click());
await click('Add market value');}else{await click('Calculate Realistic Market Value');}await shot('market-route');
const choice=async text=>{await page.waitForFunction(t=>[...document.querySelectorAll('[aria-labelledby="saleability-title"] button')].some(b=>b.innerText.includes(t)),{},text);await page.evaluate(t=>[...document.querySelectorAll('[aria-labelledby="saleability-title"] button')].find(b=>b.innerText.includes(t)).click(),text);};await choice('Sell directly');await shot('market-time');await choice('Within 30 days');await shot('market-location');await choice('South Africa');await shot('market-demand');await choice('Normal');await shot('market-supply');await choice('A few');await page.waitForFunction(()=>document.body.innerText.includes('260,000'));await shot('market-result');
if(appMode==='owner') {
 await click('Done');await click('Close final save step');await page.click('[data-result-action="create-ad"]');await page.waitForSelector('#advert-title');
 const form='form[data-marketplace-advert]';
 const next=()=>page.click(form+' button[type="submit"]');
 const count=saves.length;
 const price='#advert-asking-price';
 const basis=mode=>page.click(form+' [aria-label="Asking price VAT basis"] button:'+ (mode==='incl'?'last-child':'first-child'));
 const readPrice=()=>page.$eval(price,e=>Number(e.value.replace(/\s/g,'')));
 await basis('incl');
 await page.click(price,{clickCount:3}); await page.keyboard.press('Backspace');
 await next();assert.match(await page.$eval(form+' [role=alert]',e=>e.textContent),/greater than zero/);
 await page.type(price,'115000');
 await basis('excl');assert.equal(await readPrice(),100000);
 await basis('incl');assert.equal(await readPrice(),115000);
 assert.equal(await page.$(form+' [role=alert]'),null);
 await page.click(form+' [role=switch]');await shot('advert-details');
 await next();await page.waitForFunction(()=>document.querySelector('#advert-title').textContent==='Advert photos');
 await page.$eval(form+' [data-valuation-footer] button',b=>b.click());
 assert.equal(await readPrice(),115000);
 await next();
 await page.$eval(form+' input[type=file]',async input=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const transfer=new DataTransfer();
   for(let i=1;i<=5;i++)transfer.items.add(new File([blob],'asset-'+i+'.png',{type:'image/png'}));
   input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await page.waitForSelector(form+' [data-cover=true] img');
 const coverFile=()=>page.$eval(form+' [data-cover=true] img',e=>e.alt);
 assert.equal(await coverFile(),'asset-1.png');
 await page.click(form+' [aria-label="Move photo later"]');assert.equal(await coverFile(),'asset-2.png');
 await click('Next photos');
 await page.click(form+' [aria-label="Remove photo"]');assert.equal(await coverFile(),'asset-2.png');
 await shot('advert-photos');
 await next();await page.waitForFunction(()=>document.querySelector('#advert-title').textContent==='Review and publish');
 const review=await page.$eval(form,e=>e.innerText.replace(/[\s,]+/g,' '));
 assert.match(review,/4 photos · Price rating hidden/);
 assert.match(review.replace(/ /g,''),/115000Incl\.VAT/);
 assert.equal(saves.length,count,'Reviewing the advert does not create an asset');
 await click('Edit seller details');await page.waitForSelector('input[name=sellerName]');
 assert.equal(await page.$('textarea[name=marketplaceNotes]'), null);
 await page.$eval(form+' [data-valuation-footer] button',b=>b.click());
 assert(await page.$eval(form,e=>e.scrollHeight<=e.clientHeight+2),'The advert form has no internal scroll area');
 await shot('advert-review');await checkSubheaders('#advert-help');
 assert(await page.$eval(form+' [class$="_value"] strong', amount => {
   return amount.getBoundingClientRect().height <= parseFloat(getComputedStyle(amount).lineHeight) + 1;
 }), 'The asking price fits on one line in the review');
 await click('Edit seller details');
 await page.type('input[name=sellerName]','Fixture seller');await page.type('input[name=sellerPhone]','0123456789');
 await next();await page.waitForFunction(()=>document.querySelector('#advert-title').textContent==='Review and publish');
 await next();await page.waitForSelector('#advert-download-title');
 assert.equal(listings[0].askingPriceExVat,100000);assert.equal(listings[0].showDealRating,false);assert.equal(listings[0].photos.length,4);
 assert.equal(Object.hasOwn(listings[0], 'marketplaceNotes'), false);
 assert.equal(listings.length,1);assert.equal(listings[0].assetId,'saved-test-asset');
 assert.equal(await page.$eval('a[href*="listing-preview"]',a=>a.textContent.trim()),'View listing');
 await click('Download JPEG');assert.equal(await page.evaluate(()=>window.fixtureDownloads),2);
 assert.equal(listings.length,1,'Downloading again does not publish another listing');
}
assert.deepEqual(errors,[]);console.log('PASS complete '+appMode+' valuation flow');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
