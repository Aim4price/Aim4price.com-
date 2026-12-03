/* Render the actual Asset Register disposal JSX with local state; no API mutations. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/AppHeader':'module.exports=()=>null;'};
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


add('app/asset-register/page.module.css');
add('app/account/page.module.css');
add('components/MarketplaceOutcomeModal.module.css');
add('components/asset-register/AssetDisposal.module.css');
add('components/DateInput');
add('components/VatPriceInput');
add('components/asset-register/DisposalIcon');
add('components/asset-register/AssetFlowProgress');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';




const client=fs.readFileSync(path.join(root,'app/asset-register/asset-register-client.tsx'),'utf8');
const modalStart=client.indexOf('{disposalCandidateAsset ? (');
assert(modalStart>=0,'Asset disposal modal must exist');
const start=client.indexOf('<section ',modalStart);
const formEnd=client.indexOf('</form>',start);
assert(start>=modalStart && formEnd>start,'Asset disposal section and form must exist');
const end=formEnd+7;
const jsx=client.slice(start,end)+'</section>';
const introStart=client.indexOf('{deleteCandidateAsset ? (');
const intro=client.slice(client.indexOf('<div',introStart),client.indexOf(') : null}',introStart)).trim();
const freshDraft=client.slice(client.indexOf('function createDisposalDraft()'),client.indexOf('const DISPOSAL_WIZARD_STEPS'));
const helpers=client.slice(client.indexOf('const DISPOSAL_WIZARD_STEPS'),client.indexOf('type PartnerDirectoryEntry'));
const next=client.slice(client.indexOf('  function handleDisposalWizardNext()'),client.indexOf('  async function copyAssetTransferDetails()'));
const source=`
const disposalStyles=require('components/MarketplaceOutcomeModal.module.css'),disposalLayout=require('components/asset-register/AssetDisposal.module.css');
const DateInput=require('components/DateInput').default;
const VatPriceInput=require('components/VatPriceInput').default;
const DisposalIcon=require('components/asset-register/DisposalIcon').default;
const AssetFlowProgress=require('components/asset-register/AssetFlowProgress').default;
${helpers}
const styles=require('app/asset-register/page.module.css'),accountStyles=require('app/account/page.module.css');
const lifecycleToday=()=>'2026-10-26';
${freshDraft}
function Fixture({reason}){
 const [showIntro,setShowIntro]=React.useState(!reason);
 const [disposalWizardStep,setDisposalWizardStep]=React.useState(reason ? 4 : 1);
 const [disposalInformationView,setDisposalInformationView]=React.useState('summary');
 const [disposalDraft,setDisposalDraft]=React.useState(()=>reason ? {...createDisposalDraft(),reason,disposalAmountExVat:'5000',aim4priceOutcomeInfluence:'yes'} : createDisposalDraft());
 window.disposalDraft=disposalDraft;
 const disposalBodyRef=React.useRef(null),disposalCandidateAsset={id:'fixture',title:'1-Cube Dam Scoop #2'},busyDeleteId=null;
 const setNotice=()=>{},setDisposalCandidateAsset=()=>{};
 function handleConfirmDisposal(event){event.preventDefault();window.saved={...disposalDraft};}
 ${next}
 const deleteCandidateAsset=disposalCandidateAsset,handleConfirmDeleteAsset=()=>setShowIntro(false),closeDeleteConfirmDialog=()=>{},buildAssetMeta=()=>'2022 · Good',money=()=>'R 50 000';
 if(showIntro)return <main className={styles.page}>${intro}</main>;
 return <div className={disposalStyles.backdrop}>${jsx}</div>;
}
const root=ReactDOM.createRoot(document.getElementById('app'));window.renderFixture=reason=>{window.saved=null;root.render(<Fixture key={Math.random()} reason={reason}/>);};`;
const fixture=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'],pipe:true,headless:true});
 try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const theme=fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8');
 const scrollbars=fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8');
 const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
 await page.setContent('<style>@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+');font-weight:100 900}'+theme+scrollbars+'*{box-sizing:border-box}body{margin:0;font-family:Arial}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:runtime+fixture});
 assert.deepEqual(errors,[],'Fixture must initialise without browser errors');
 assert.equal(await page.evaluate(()=>typeof window.renderFixture),'function','Fixture renderer must be installed');
 async function click(text){await page.$$eval('button',(buttons,text)=>{const b=buttons.find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text);if(!b||b.disabled)throw Error('Unavailable '+text);b.click();},text);}
 async function checkProgress(step) {
   const bar = await page.$eval('header [role="progressbar"]', el => {
     const segments = [...el.children];
     const first = segments[0].getBoundingClientRect();
     return {
       step: Number(el.getAttribute('aria-valuenow')),
       label: el.getAttribute('aria-valuetext'),
       current: segments.findIndex(s => s.hasAttribute('data-current')) + 1,
       reviewed: segments.map(s => s.hasAttribute('data-reviewed')),
       slimRow: segments.every(s => {
         const rect = s.getBoundingClientRect();
         return rect.top === first.top && rect.height > 0 && rect.height <= 8 && Math.abs(rect.width - first.width) < 1;
       }),
     };
   });
   const labels = ['Outcome', 'Details', 'Aim4price impact', 'Information'];
   assert.deepEqual(bar, { step, label: labels[step - 1] + ', section ' + step + ' of 4', current: step,
     reviewed: labels.map((_, i) => i < step - 1), slimRow: true });
 }
 for(const [width,height,themeName] of [[1440,660,'light'],[390,667,'light'],[1280,720,'dark']]){
   await page.setViewport({width,height});
   await page.evaluate(t=>{document.documentElement.dataset.appTheme=t;window.renderFixture('');},themeName);
   await page.waitForSelector('[role="alertdialog"]');
   const launch=await page.$eval('[role="alertdialog"] > :last-child button:last-child span',s=>{const cs=getComputedStyle(s.closest('button'));return [cs.backgroundColor,cs.backgroundImage,s.textContent];});
   assert.deepEqual(launch,['rgb(170, 48, 56)','none','Choose outcome']);
   await click('Choose outcome');
   const reasons='[aria-label="Reason for removing asset"] button';
   await page.waitForSelector(reasons);
   await checkProgress(1);
   const neutral=themeName==='light'?'rgb(255, 255, 255)':'rgb(32, 56, 47)';
   const initial=await page.$$eval(reasons,bs=>bs.map(b=>[b.getAttribute('aria-pressed'),getComputedStyle(b).backgroundColor,getComputedStyle(b).backgroundImage]));
   assert(initial.every(([pressed,bg,image])=>pressed==='false' && bg===neutral && image==='none'));
   await page.hover(reasons);
   assert.equal(await page.$eval(reasons,b=>getComputedStyle(b).backgroundColor),neutral);
   const selected = themeName === 'light' ? 'rgb(225, 239, 234)' : 'rgb(41, 67, 56)';
   async function checkChoiceColors(selector) {
     await page.waitForFunction((selector, selected, neutral) => {
       const buttons = [...document.querySelectorAll(selector)];
       return buttons.some(b => b.getAttribute('aria-pressed') === 'true') && buttons.every(b =>
         getComputedStyle(b).backgroundColor === (b.getAttribute('aria-pressed') === 'true' ? selected : neutral));
     }, {timeout: 3000}, selector, selected, neutral);
   }
   await click('Sold');
   await checkChoiceColors(reasons);
   await click('Traded in');
   await checkChoiceColors(reasons);
   assert.equal(await page.$$eval(reasons+'[aria-pressed="true"]',bs=>bs.map(b=>b.textContent).join('')),'Traded in');
   await click('Next');await page.waitForSelector('#asset-disposal-amount');
   await checkProgress(2);
   const geometry=await page.evaluate(()=>{
     const input=document.querySelector('#asset-disposal-amount'),note=document.querySelector('[data-asset-outcome-dialog] textarea');
     const body=note.closest('section').parentElement, date=body.querySelector('input');
     return {bar:getComputedStyle(body).scrollbarWidth, inputFont:getComputedStyle(input).fontFamily,
       sideBySide:input.getBoundingClientRect().left>date.getBoundingClientRect().right-1,
       fits:body.scrollHeight<=body.clientHeight+1,barNote:getComputedStyle(note).scrollbarWidth};
   });
   assert.equal(geometry.bar,'none');assert.equal(geometry.barNote,'none');assert.match(geometry.inputFont,/Montserrat/);
   assert.equal(geometry.sideBySide,width>720);
   if(width>720)assert(geometry.fits,'Details should fit the desktop dialog');
   assert.equal(await page.$$eval('[aria-label="Amount VAT basis"] [aria-pressed="true"]',bs=>bs.length),0);
   await page.click('[aria-label="Open calendar"]');await page.waitForSelector('dialog[open]');
   assert.equal(await page.$eval('dialog[open]',b=>getComputedStyle(b).scrollbarWidth),'none');
   await page.keyboard.press('Escape');
   await click('Next');
   await checkProgress(3);
   await click('Back');
   await checkProgress(2);
   await click('Next');
   const answers='[aria-label^="Did Aim4price help"] button';
   assert.equal(await page.$$eval(answers+'[aria-pressed="true"]',bs=>bs.length),0);
   await click('No');
   await checkChoiceColors(answers);
   await click('Next');
   await checkProgress(4);
   await click('Next');
   await checkProgress(4);
   assert.equal(await page.$$eval('[aria-label^="Choose what happens"] button[aria-pressed="true"]',bs=>bs.length),0);
   assert.equal(await page.$eval('[aria-label^="Choose what happens"] button',b=>getComputedStyle(b).backgroundColor),neutral);
 }
 await page.evaluate(()=>{document.documentElement.dataset.appTheme='light';});
 for(const width of [1440,390]){
 await page.setViewport({width,height:900});
 for(const reason of ['sold','traded_in','scrapped','written_off','other']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector('#asset-disposal-information-title');
 await click('Back');await click('Back');await page.waitForSelector('#asset-disposal-amount');
 assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'5 000');
 await click('Incl');assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'5 750');
 await page.focus('#asset-disposal-amount');await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type('115.23');
 assert(Math.abs(Number(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat))-100.2)<0.000001);
 for(let i=0;i<3;i++){await click('Excl');assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'100.2');await click('Incl');assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'115.23');}
 assert(Math.abs(Number(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat))-100.2)<0.000001,'Toggling must not change the saved basis');
 assert(await page.$eval('#asset-disposal-amount',el=>el.getAttribute('aria-label').includes('including VAT')));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'VAT controls must fit mobile');
 await page.screenshot({path:'/tmp/disposal-vat-'+reason+'-'+width+'.png'});
 await click('Next');await click('Next');
 assert.match(await page.$$eval('dl > div',rows=>rows.find(row=>row.querySelector('dt')?.textContent==='Amount (excl. VAT)').querySelector('dd').textContent),/^R 100[.,]20$/,'Review must show a rounded amount and explicit VAT basis');
 await click('Back');await click('Back');
 assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'115.23','Back navigation preserves amount and VAT basis');
 await page.focus('#asset-disposal-amount');await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.press('Backspace');
 await click('Excl');assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'');assert.equal(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat),'');
 }
 for(const reason of ['sold','traded_in']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector('#asset-disposal-information-title');
 assert.equal(await page.$('#asset-register-transfer-title'),null);await click('Next');await page.waitForSelector('#asset-register-transfer-title');
 assert.equal(await page.$('#asset-disposal-information-title'),null);await checkProgress(4);assert.equal(await page.evaluate(()=>window.saved),null);
 const save=reason==='sold'?'Save sale':'Save trade-in';assert(await page.$$eval('button',(bs,text)=>bs.find(b=>b.textContent===text).disabled,save));
 const archive=reason==='sold'?'Archive after sale':'Archive after trade-in';await click(archive);
 await click('Back');await page.waitForSelector('#asset-disposal-information-title');await click('Next');await page.waitForSelector('#asset-register-transfer-title');
 assert(await page.$$eval('button',(bs,text)=>bs.find(b=>b.querySelector('strong')?.textContent===text).getAttribute('aria-pressed')==='true',archive));
 await page.screenshot({path:'/tmp/disposal-destination-'+reason+'-'+width+'.png'});
 const gap=await page.evaluate(()=>{const section=document.querySelector('#asset-register-transfer-title').closest('section');return document.querySelector('footer').getBoundingClientRect().top-section.getBoundingClientRect().bottom;});assert(gap>=16,'Bottom gap '+gap);
 await click(save);assert.equal(await page.evaluate(()=>window.saved.transferAction),'archive');
 await click(reason==='sold'?'Send to buyer':'Send to dealer or supplier inventory');assert(await page.evaluate(()=>document.body.textContent.includes('Private invoices, finance, insurance and account access stay')));
 await click(save+' & create code');assert.equal(await page.evaluate(()=>window.saved.transferAction),'claim_code');
 }
 for(const reason of ['scrapped','written_off','mistake_duplicate','other']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector('#asset-disposal-information-title');
 assert.equal(await page.$('#asset-register-transfer-title'),null);await click(reason==='mistake_duplicate'?'Delete duplicate':'Save disposal');assert.equal(await page.evaluate(()=>window.saved.reason),reason);
 }
 }
 assert.deepEqual(errors,[]);console.log('PASS VAT conversion, repeated toggles, blank amounts and back navigation; separate Information screens, four stages, preserved choices, save gating, non-transfer outcomes and desktop/mobile footer spacing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
