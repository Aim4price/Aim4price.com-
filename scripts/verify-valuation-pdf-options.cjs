/* Exercise the PDF dialog and photo handoff with a synthetic estimate. */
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





add('components/ValuationPdfOptions');
add('app/valuation/EstimateReportPhotos');
const fixture = `
import React, { useState } from 'react';
import Options from 'components/ValuationPdfOptions';
import Photos from 'app/valuation/EstimateReportPhotos';

export default function Fixture() {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState(null);
  const [stale, setStale] = useState(false);
  const [breakdown, setBreakdown] = useState(true);

  function download(includeMarketValue) {
    const form = document.createElement('form');
    form.action = '/api/valuation/report';
    const input = document.createElement('input');
    input.name = 'payload';
    input.value = JSON.stringify({ includeMarketValue, includeBreakdown: breakdown });
    form.append(input);
    form.submit();
    setOpen(false);
  }

  return <>
    <Photos />
    <button data-result-action="download-pdf" id="reopen" onClick={() => setOpen(true)}>Open</button>
    <button id="stale" onClick={() => { setValue(null); setStale(true); }}>Stale</button>
    {open && <Options idealValue="R 4 829 625" replacementValue="R 13 250 000" marketValue={value}
      stale={stale} busy={false} error="" includeBreakdown={breakdown} breakdownBusy={false}
      onBreakdownChange={setBreakdown} onClose={() => setOpen(false)}
      onCalculate={() => setValue('R 160 000')} onDownload={download} />}
  </>;
}`;
modules.fixture=ts.transpileModule(fixture,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';







(async () => {
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: ['--no-sandbox'], headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewport({ width: 1366, height: 768 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.url().startsWith('blob:')) return request.continue();
      return request.respond({ status: 200, contentType: 'text/html', body: '<!doctype html><div id="app"></div>' });
    });
    await page.goto('https://fixture.test');
    const font = fs.readFileSync(path.join(root, 'public/fonts/montserrat-latin.woff')).toString('base64');
    await page.addStyleTag({ content: `@font-face{font-family:Montserrat;src:url(data:font/woff;base64,${font}) format('woff');font-weight:100 900;}*{box-sizing:border-box}body{font-family:Montserrat,sans-serif}` + sheets.join('\n') });
    await page.addScriptTag({ content: react });
    await page.addScriptTag({ content: reactDOM });
    await page.evaluate(() => {
      HTMLFormElement.prototype.submit = function () {
        window.report = JSON.parse(this.elements.namedItem('payload').value);
      };
    });
    await page.addScriptTag({ content: runtime + "ReactDOM.createRoot(document.getElementById('app')).render(React.createElement(require('fixture').default));" });

    const breakdown = '[role="switch"][aria-label="Include valuation breakdown"]';
    const market = '[role="switch"][aria-label="Include Realistic Market Value"]';
    const photoInput = '[data-report-photo-slot] input[type=file]';
    const checked = selector => page.$eval(selector, el => el.getAttribute('aria-checked'));
    async function download() {
      await page.evaluate(() => { window.report = null; });
      await page.click('footer button:last-child');
      await page.waitForFunction(() => window.report !== null);
      return page.evaluate(() => window.report);
    }
    async function assertFit() {
      await page.evaluate(() => document.fonts.ready.then(() => new Promise(requestAnimationFrame)));
      const size = await page.$eval('dialog[open]', dialog => {
        const footer = dialog.querySelector('footer').getBoundingClientRect();
        return {
          width: dialog.clientWidth, contentWidth: dialog.scrollWidth,
          height: dialog.clientHeight, contentHeight: dialog.scrollHeight,
          footerBottom: footer.bottom, footerLeft: footer.left, footerRight: footer.right,
          viewportHeight: innerHeight, viewportWidth: innerWidth,
        };
      });
      assert(size.contentHeight <= size.height + 1 && size.contentWidth <= size.width + 1
        && size.footerBottom <= size.viewportHeight + 1 && size.footerLeft >= 0 && size.footerRight <= size.viewportWidth + 1,
        'Report controls exceed the viewport: ' + JSON.stringify(size));
    }

    await page.waitForSelector(photoInput);
    assert.equal(await checked(breakdown), 'true');
    assert.equal(await page.$(market), null);
    await assertFit();
    assert.deepEqual(await download(), { includeMarketValue: false, includeBreakdown: true });
    await page.click('#reopen');
    await page.click(breakdown);
    await page.click('[aria-label="Calculate market value"]');
    assert.equal(await checked(market), 'true');
    await page.click(market);

    await page.$eval(photoInput, input => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), char => char.charCodeAt(0));
      const transfer = new DataTransfer();
      for (let index = 1; index <= 4; index++) transfer.items.add(new File([bytes], 'photo' + index + '.png', { type: 'image/png' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForSelector('[alt="Report photo 4"]');
    for (const [width, height] of [[1280, 720], [390, 844], [320, 667]]) {
      await page.setViewport({ width, height });
      await assertFit();
    }
    await page.setViewport({ width: 1366, height: 768 });
    await page.evaluate(() => { document.documentElement.style.zoom = '1.06'; document.documentElement.style.setProperty('--website-visible-height', (innerHeight / 1.06) + 'px'); document.documentElement.style.setProperty('--website-visible-width', (innerWidth / 1.06) + 'px'); });
    await assertFit();
    const report = await download();
    assert.equal(report.includeBreakdown, false);
    assert.equal(report.includeMarketValue, false);
    assert.equal(report.reportPhotos.length, 4);
    assert(report.reportPhotos.every(photo => photo.startsWith('data:image/jpeg;')));

    await page.click('#reopen');
    assert.equal(await checked(market), 'false');
    await page.click('[aria-label="Remove report photo 2"]');
    assert.equal((await page.$$('[alt^="Report photo"]')).length, 3);
    await page.$$eval('[data-estimate-report-photos] button', buttons => buttons.find(button => button.textContent === 'Clear photos').click());
    await page.click('footer button:first-child');
    assert.equal(await page.$('dialog[open]'), null);
    await page.click('#stale');
    await page.click('#reopen');
    await page.click('[aria-label="Update market value"]');
    await page.click(market);
    assert.deepEqual(await download(), { includeMarketValue: true, includeBreakdown: false });
    await page.click('#reopen');
    await page.keyboard.press('Escape');
    assert.equal(await page.$('dialog[open]'), null);
    assert.deepEqual(errors, []);
    console.log('PASS PDF choices, market assessment, four-photo submission and responsive layout');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
