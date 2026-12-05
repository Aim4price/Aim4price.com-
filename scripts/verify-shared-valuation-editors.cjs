/* Result walkthrough browser checks with synthetic assets; no real writes. */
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




const client=fs.readFileSync(path.join(root,'app/valuation/valuation-client.tsx'),'utf8');
const breakdown=client.slice(client.indexOf('  function renderReplacementBreakdown('),client.indexOf('  function renderResultReplacementBreakdown('));
const replacement=client.slice(client.indexOf('  function renderBasicReplacementStep('),client.indexOf('  function renderMotorSubtypeSelection'));
const yearModal=client.slice(client.indexOf('  function renderYearModal('),client.indexOf('  function getUsageLifetimeDefault('));
const lifetime=client.slice(client.indexOf('  function renderLifetimeModal('),client.indexOf('  function renderUsageModal('));
add('lib/replacement-slider');add('app/valuation/page.module.css');add('components/estimate-modal.module.css');
add('app/valuation/ManufacturingYearDialog');
const replacementDialog=client.slice(client.indexOf('              <dialog ref={replacementPriceDialogRef}'),client.indexOf('              </dialog>',client.indexOf('              <dialog ref={replacementPriceDialogRef}'))+'              </dialog>'.length);
const priceFormatter=client.slice(client.indexOf('function formatReplacementPriceInput('),client.indexOf('function normalizeAccountType('));
add('app/valuation/ValuationNumberDialog');
const fixture=`import React,{useState,useRef,useEffect} from 'react';
import {replacementSliderRange} from 'lib/replacement-slider';
import ManufacturingYearDialog from 'app/valuation/ManufacturingYearDialog';
import ValuationNumberDialog, { DialogAlternative, NumberRange } from 'app/valuation/ValuationNumberDialog';
import numberStyles from 'app/valuation/ValuationNumberDialog.module.css';
import styles from 'app/valuation/page.module.css';import modalStyles from 'components/estimate-modal.module.css';
export default function Fixture(){
const [mode,setMode]=useState('lifetime'),[unit,setUnit]=useState('hours'),[usageLifetimeDraft,setUsageLifetimeDraft]=useState('16000');
const [finalLifetimeOpen,setFinalLifetimeOpen]=useState(true),[finalReplacementDraft,setFinalReplacementDraft]=useState('100000');
const [replacementModalVat,setReplacementModalVat]=useState('excl');
const [basicReplacementPrice,setBasicReplacementPrice]=useState('100000'),[basicReplacementVatMode,setBasicReplacementVatMode]=useState('excl');
const [replacementRangeAnchor,setReplacementRangeAnchor]=useState(null);
const [applied,setApplied]=useState(null);
const [year,setYear]=useState('2019'),[yearModelUnknown,setYearModelUnknown]=useState(false);
const CURRENT_YEAR=2026,selectedSector='equipment',getAssetNounLabel=()=> 'equipment',getAssetNounTitle=()=> 'Equipment',setRequiredFeedback=()=>{},message='';
const saveUnknownYear=()=>{setYearModelUnknown(true);setMode('');};
const saveYearFromInput=value=>{setYear(String(value));setYearModelUnknown(false);setMode('');};
const replacementPriceDialogRef=useRef(null),[replacementPanelOpen,setReplacementPanelOpen]=useState(false);
useEffect(()=>{if(mode==='replacement'&&!replacementPriceDialogRef.current?.open)replacementPriceDialogRef.current?.showModal();},[mode]);
const replacementModalError='',setReplacementModalError=()=>{},setVatDisplayMode=()=>{},isGeneric=true;
const calculateGenericWithReplacementPrice=async value=>{setApplied({replacement:value});};
const calculateTractorWithReplacementPrice=async()=>{};

const resultState={kind:'generic'},compactAppMode=false,ownerAppMode=false,dealerStyles={},selectedUsageDisplayUnit=unit;
const getResultUsageMetricType=()=>unit,getUsageLifetimeDefault=()=>unit==='km'?350000:16000;
const ADVANCED_LIFETIME_KM_MIN=1,ADVANCED_LIFETIME_HOURS_MIN=1,ADVANCED_LIFETIME_KM_MAX=2000000,ADVANCED_LIFETIME_HOURS_MAX=50000;
const advancedRecalculateLoading=false,replacementRecalculateLoading=false,advancedError='',setMessage=()=>{},setActiveDetailsModal=setMode,usageNumber=5000,usageAmount='5000',setUsageModalMode=()=>{},setUsageLifetimeOverride=()=>{},saveUsageAnswer=()=>{};
const cancelUsageEdit=()=>setMode(''),getAppliedAdvancedAssumptionsFromState=()=>({}),breakdownAccess=true;
const activeBreakdown={report:{settings:{conditionPercent:80,popularityPercent:90}}};
const applyPrivateEstimateSettings=async settings=>{setApplied(settings);return true;},updateAdvancedAssumptionsAndRecalculate=async()=>false;
const basicEstimateActive=true,basicExtraReplacementPriceExVat=25000,basicReplacementGuide={minExVat:50000,maxExVat:200000,sliderStep:5000,suggestedExVat:100000},selectedFamily={basicCatalogue:{}};
const VAT_RATE=.15,getVatDisplayValue=(value,mode)=>mode==='incl'?value*1.15:value;
const parseMoneyInput=value=>value===null||value===''?null:Number(String(value).replace(/[^0-9.-]/g,''));
const resetResult=()=>{throw Error('Editing the result must not reset it');},money=value=>'R '+Math.round(value).toLocaleString('en-ZA');
const replacementHelpDialogRef=useRef(null),specificationDialogRef=useRef(null),specificationDraft='standard',setSpecificationDraft=()=>{},basicSpecLevel='standard';
const renderSpecificationChoices=()=>null,applyReplacementSpecification=()=>{},renderDetailIcon=()=>null,requiredProps=bad=>({'aria-invalid':bad}),requiredHint=bad=>bad?<small>Required</small>:null;
${priceFormatter}

${breakdown}
${replacement}
${lifetime}
${yearModal}
return <><button onClick={()=>{setUnit('km');setUsageLifetimeDraft('350000');setFinalLifetimeOpen(true);}}>Kilometres</button>
<button onClick={()=>setMode('replacement')}>Replacement</button>
<button onClick={()=>setMode('year')}>Year</button>
{mode==='year'?renderYearModal():null}
{mode==='lifetime'&&finalLifetimeOpen?renderLifetimeModal(true,true):null}
{mode==='replacement'?<>${replacementDialog}</>:null}
{applied?<pre id="applied">{JSON.stringify(applied)}</pre>:null}</>;
}`;
modules.fixture=ts.transpileModule(fixture,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';






(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox'],headless:true});try{
const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.setViewport({width:1366,height:900});
await page.setContent('<style>*{box-sizing:border-box}body{font-family:Arial}'+fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8')+sheets.join('\n')+'</style><div id="app"></div>');
await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:runtime+"ReactDOM.createRoot(document.getElementById('app')).render(React.createElement(require('fixture').default));"});
const keyboard=ts.transpileModule(fs.readFileSync(path.join(root,'public/app-offline/keyboard-navigation.mjs'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
await page.addScriptTag({content:'{const exports={};'+keyboard+';exports.installKeyboardNavigation(document);}'});
const click=async text=>{await page.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t),{},text);await page.$$eval('button',(buttons,t)=>buttons.find(b=>b.textContent.trim()===t).click(),text);};
await page.waitForSelector('#usage-lifetime-title');
await page.addStyleTag({content:fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8')});
assert.equal(await page.$$eval('input[type="text"]',els=>els.length),1);
await page.click('input[type="text"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[type="text"]','40123');
assert.equal(await page.$eval('input[type="text"]',el=>el.value),'40 123');
assert.equal(await page.$eval('input[type="range"]',el=>el.value),'40123');
await click('Use atASSET default');
await click('+ 500');await page.focus('#expected-life-input');await page.keyboard.press('Enter');
await page.waitForSelector('#applied');
let applied=JSON.parse(await page.$eval('#applied',el=>el.textContent));assert.equal(applied.lifetimeUsage,16500);assert.equal(applied.conditionPercent,80);assert.equal(applied.popularityPercent,90);
await click('Kilometres');
await page.click('input[type="text"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[type="text"]','2000001');
assert(await page.$$eval('button',els=>els.find(el=>el.textContent.trim()==='Recalculate estimate').disabled));
assert(await page.$('#lifetime-validation'));
await click('Use atASSET default');await click('+ 10 000');
assert.equal(await page.$('#lifetime-validation'),null);

await page.screenshot({path:'/tmp/shared-lifetime.png'});
await click('Use atASSET default');await click('Recalculate estimate');
applied=JSON.parse(await page.$eval('#applied',el=>el.textContent));assert.equal(applied.lifetimeUsage,350000);
await click('Replacement');await page.waitForSelector('[aria-label="Replacement price VAT basis"]');
const summary = '[aria-label="Replacement price breakdown"]';
const readBreakdown = () => page.$$eval(summary + ' :is(dd, strong)', nodes =>
  nodes.map(node => Number(node.textContent.replace(/[^0-9]/g, ''))));
assert.deepEqual(await readBreakdown(), [100000, 25000, 125000]);
await click('Incl. VAT');
assert.deepEqual(await readBreakdown(), [115000, 28750, 143750]);
await page.$eval('input[inputmode="decimal"]',el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,'230000');el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.deepEqual(await readBreakdown(), [230000, 28750, 258750]);
await click('Excl. VAT');assert.equal(await page.$eval('input[inputmode="decimal"]',el=>Math.round(Number(el.value.replaceAll(' ','')))),200000);
assert.equal(await page.$$eval('input[inputmode="decimal"]',els=>els.length),1,'Only one price input');
await page.focus('input[inputmode="decimal"]');
const oldBounds=await page.$eval('input[type="range"]',el=>[el.min,el.max]);
await page.click('input[inputmode="decimal"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[inputmode="decimal"]','8000123.45');
assert.equal(await page.$eval('input[inputmode="decimal"]',el=>el.value),'8 000 123.45');
assert.deepEqual(await page.$eval('input[type="range"]',el=>[el.min,el.max]),oldBounds,'Scale stays stable while typing');
await page.keyboard.press('Tab');
await page.waitForFunction(()=>Number(document.querySelector('input[type="range"]').max)>8000123.45);
assert.equal(await page.$eval('input[type="range"]',el=>Number(el.value)),8000123.45,'Exact typed price is not snapped');
await click('Incl. VAT');await click('Excl. VAT');
assert(Math.abs(await page.$eval('input[inputmode="decimal"]',el=>Number(el.value.replaceAll(' ','')))-8000123.45)<.01);
await page.click('input[inputmode="decimal"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[inputmode="decimal"]','200000');await page.keyboard.press('Tab');
await page.addStyleTag({content:fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8')});
await page.screenshot({path:'/tmp/shared-replacement.png'});
await page.focus('input[inputmode="decimal"]');await page.keyboard.press('Enter');await page.waitForFunction(()=>Math.abs(JSON.parse(document.querySelector('#applied').textContent).replacement-225000)<.01);
await page.setViewport({width:390,height:844});
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow on mobile');
const editorSelector = 'dialog[open][aria-label="Replacement price"]';
for (const [width, height] of [[1440, 656], [390, 844], [360, 420]]) {
  await page.setViewport({width, height});
  const layout = await page.$eval(editorSelector, editor => ({
    copy: editor.innerText,
    scrollbar: getComputedStyle(editor).scrollbarWidth,
    nestedScroll: [...editor.querySelectorAll('*')].some(el =>
      el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)),
    overflow: editor.scrollHeight - editor.clientHeight
  }));
  assert.doesNotMatch(layout.copy, /What would a comparable new asset cost today|Enter the asset price before extras/);
  assert.equal(layout.scrollbar, 'none');
  assert.equal(layout.nestedScroll, false);
  if (height >= 600) assert(layout.overflow <= 2, `Replacement editor overflows by ${layout.overflow}px at ${width}×${height}`);
  await page.focus(editorSelector + ' [data-modal-close]');
  await page.focus(editorSelector + ' [class*="replacementInputActions"] button:last-child');
  assert(await page.$eval(editorSelector, editor => {
    const button = document.activeElement.getBoundingClientRect(), box = editor.getBoundingClientRect();
    return button.top >= box.top && button.bottom <= box.bottom + 1;
  }), 'Recalculate must be reachable even on a short screen');
}
await page.setViewport({width:390,height:844});
await click('Year');
await page.waitForSelector('input[aria-label="Manufacturing year"]');
assert.equal(await page.$$eval('input[type="text"]',els=>els.length),1);
await page.click('input[aria-label="Manufacturing year"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[aria-label="Manufacturing year"]','2004');
assert.equal(await page.$eval('input[type="range"]',el=>el.value),'2004');
await page.click('button[aria-label="Increase year"]');assert.equal(await page.$eval('input[type="text"]',el=>el.value),'2005');
await page.click('input[type="text"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[type="text"]','2030');
assert(await page.$$eval('button',els=>els.find(el=>el.textContent.trim()==='Continue').disabled));
await page.click('input[type="text"]',{clickCount:3});await page.keyboard.press('Backspace');await page.type('input[type="text"]','2019');
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.setViewport({width:1366,height:900});await page.screenshot({path:'/tmp/shared-year.png'});
await page.focus('input[type="range"]');await page.keyboard.press('Home');
assert.equal(await page.$eval('input[type="text"]',el=>el.value),'1950');
assert(await page.$eval('[aria-label="Decrease year"]',el=>el.disabled));
await page.keyboard.press('End');
assert(await page.$eval('[aria-label="Increase year"]',el=>el.disabled));
await click('Back');await click('Year');
assert.equal(await page.$eval('input[type="text"]',el=>el.value),'2019','Back discards edits');
await page.setViewport({width:844,height:390,isLandscape:true});
await page.click('[aria-label="Decrease year"]');
await page.focus('input[aria-label="Manufacturing year"]');await page.keyboard.press('Enter');
await page.waitForSelector('dialog[open]', {hidden:true});await click('Year');
assert.equal(await page.$eval('input[type="text"]',el=>el.value),'2018','The keyboard Go action commits the selected year in landscape');
await click('I don’t know the year');await click('Year');
assert.equal(await page.$eval('input[type="text"]',el=>el.value),'','An unknown year stays unknown when reopened');
await page.keyboard.press('Escape');await page.waitForSelector('dialog[open]',{hidden:true});
assert.deepEqual(errors,[]);console.log('PASS shared lifetime hours/km, reset, settings retention, replacement VAT and extras');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1});
