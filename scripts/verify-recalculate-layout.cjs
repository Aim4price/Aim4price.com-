/* Real register wizard, synthetic requests: viewport fit, VAT, Back and explicit-save behavior. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/recalculate-validation');
const output = process.env.REPORT_OUTPUT_DIR || path.join(root, '.next/recalculate-validation');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const assets = Array.from({ length: 25 }, (_, i) => ({
  id: String(i + 1), userId: 'test', registerId: null, title: `Vehicle ${String(i + 1).padStart(2, '0')}`,
  meta: 'Year Model: 2023 · Usage: 115 739 km · Condition: Good',
  serialNumber: `SKB ${i + 1}`, categoryLabel: 'Bakkies / LDVs',
  selectedMethod: 'aim4price', valuationRunId: 1, yearModel: 2023, usage: 115739, hours: 115739,
  usageMetric: 'km', usageReading: 115739, condition: 'Good', value: 300000,
  selectedValueExVat: 300000, replacementPriceExVat: 500000,
  kind: 'vehicle', specsJson: { basic_recovery: true, maxLifetimeUsage: 350000 }, brandName: 'Toyota', modelName: 'Hilux',
  assetTypeLabel: 'Bakkies / LDVs', equipmentFamilyKey: '', equipmentFamilyLabel: '',
  fuelType: 'diesel', canReceiveFuel: true, isActive: true, workUseExcluded: false,
  lastKnownLat:-33.96,lastKnownLng:22.46,lastKnownLocationText:'George',photos: [], documents: [], maintenanceStatuses: [], publicAssetCode: '', plateLabel: '',
  note: '', createdAtIso: '2026-09-01T00:00:00Z', updatedAtIso: '2026-09-01T00:00:00Z',
}));

async function click(page, text) {
 await page.waitForFunction(text => {
   const roots=[...document.querySelectorAll('[role="dialog"], [data-download-dialog="true"]')].filter(e=>e.getBoundingClientRect().width);
   return [...(roots.at(-1)||document).querySelectorAll('button')].some(e=>e.textContent.trim().startsWith(text)&&!e.disabled&&Object.keys(e).some(key=>key.startsWith('__reactProps$')));
 }, {timeout:15000}, text);
 await page.evaluate(text => {
   const roots = [...document.querySelectorAll('[role="dialog"], [data-download-dialog="true"]')].filter(e=>e.getBoundingClientRect().width);
   const root = roots.at(-1) || document;
   const button = [...root.querySelectorAll('button')].find(e=>e.textContent.trim().startsWith(text));
   if(!button) throw new Error(`Missing button ${text}`);
   button.click();
 }, text);
 await delay(250);
}
(async () => {
  let server, browser, fixtureCreated = false;
  try {
    await fs.mkdir(fixture); // Refuse to overwrite an existing route.
    fixtureCreated = true;
    await fs.writeFile(path.join(fixture, 'page.tsx'), "import Register from '../asset-register/asset-register-client'; export default function Page(){return <Register/>}");
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '3038'], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Next.js startup timed out')), 60000);
      server.stdout.on('data', data => { if (data.toString().includes('Ready in')) { clearTimeout(timer); resolve(); } });
      server.stderr.on('data', () => {});
      server.once('error', reject);
      server.once('exit', code => reject(new Error(`Next.js exited: ${code}`)));
    });
    await fs.mkdir(output, { recursive: true });
    browser = await puppeteer.launch({
      executablePath: process.env.REPORT_BROWSER_PATH || await chromium.executablePath(),
      args: chromium.args.filter(arg => !['--single-process', '--hide-scrollbars'].includes(arg)),
      ignoreDefaultArgs: ['--hide-scrollbars'], headless: true, pipe: true,
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const writes = [];
    let mode = 'km', failPreview = false, warning = null;
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        const asset = assets[0];
        if (url.pathname === '/api/asset-register/revalue') {
          const data = JSON.parse(request.postData());
          writes.push(data);
          const replacement = data.replacementPriceExVat ?? asset.replacementPriceExVat;
          const newValue = Math.round(asset.value * replacement / asset.replacementPriceExVat);
          return request.respond({status: failPreview ? 422 : 200, contentType:'application/json',body:JSON.stringify(failPreview ? {error:'The asset could not be recalculated. Please check the replacement price.'} : {
            ok:true,item:{...asset,value:newValue},oldValueExVat:asset.value,newValueExVat:newValue,replacementPriceExVat:replacement,warning,
          })});
        }
        if (request.method() !== 'GET') writes.push({unexpected:url.pathname});
        const register={id:'farm',businessName:'Farm equipment',assetCount:assets.length,totalValue:7500000};
        return request.respond({status:200,contentType:'application/json',body:JSON.stringify({
          asset,ok:true,signedIn:true,user:{id:'test',accountType:'owner'},profile:{userId:'test',accountType:'owner',name:'Test owner'},
          items:assets,assets,groups:[],register,registers:[register],
        })});
      }
      if(request.resourceType()==='media') return request.abort();
      return request.continue();
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window,'outerWidth',{get:()=>innerWidth});
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
    });
    const dialog='[role="dialog"][aria-labelledby="pricing-preview-title"]';
    const editor = '[role="dialog"]:has(#replacement-price-input)';
    const visibleDialog = `:is(${dialog}, ${editor})`;
    async function fill(value) {
      await page.$eval(visibleDialog+' input',(input,value)=>{
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
        input.dispatchEvent(new Event('input',{bubbles:true}));
      },value);
    }
    async function fit(stage,width) {
      await delay(150);
      const geometry=await page.$eval(visibleDialog,dialog=>{
        const box=dialog.getBoundingClientRect();
        const body=dialog.querySelector('[aria-label="Recalculate value"]') || dialog.querySelector('[data-value-view]').parentElement;
        const header=dialog.firstElementChild.getBoundingClientRect();
        const heading=body.querySelector('h4')?.getBoundingClientRect();
        const footer=dialog.lastElementChild.getBoundingClientRect();
        return {top:box.top,bottom:box.bottom,height:innerHeight,horizontal:dialog.scrollWidth-dialog.clientWidth,overflow:body.scrollHeight-body.clientHeight,
          headingVisible:!heading||heading.top>=header.bottom,footerVisible:footer.bottom<=innerHeight,scrollTop:body.scrollTop,
          documentOverflow:getComputedStyle(document.documentElement).overflowY};
      });
      await page.screenshot({path:path.join(output,`${stage}-${mode}-${width}.png`)});
      console.log(stage,mode,width,JSON.stringify(geometry));
      assert(geometry.overflow<=2&&geometry.horizontal<=2&&geometry.top>=-2&&geometry.bottom<=geometry.height+2,stage+' fits '+JSON.stringify(geometry));
      assert(geometry.headingVisible&&geometry.footerVisible&&geometry.scrollTop<=2,stage+' keeps headings and actions visible '+JSON.stringify(geometry));
      assert.equal(geometry.documentOverflow,'hidden','No page scrollbar behind dialog');
    }
    async function checkVatAlignment() {
      const edges = await page.$eval(dialog, modal => {
        const vat = modal.querySelector('[aria-label="Value display VAT"]').getBoundingClientRect();
        const close = modal.querySelector('[data-modal-close]').getBoundingClientRect();
        return {top: vat.top - close.top, bottom: vat.bottom - close.bottom, gap: close.left - vat.right};
      });
      assert(Math.abs(edges.top) <= 1 && Math.abs(edges.bottom) <= 1 && edges.gap > 0,
        'VAT toggle and close button share a row and both edges: ' + JSON.stringify(edges));
    }
    async function advancePreview() {
      if (mode==='km') {await fill('350000');await click(page,'Preview valuation');}
      await page.waitForFunction(()=>document.querySelector('[aria-labelledby="pricing-preview-title"]')?.querySelector('section h4')?.textContent === 'Recalculated value');
    }
    async function open(width,metric) {
      mode=metric;
      const examples = {
        hours: {title:'2022 John Deere 6135B',yearModel:2022,kind:'tractor',reading:2800,lifetime:14000},
        km: {title:'2023 Toyota Hilux',yearModel:2023,kind:'vehicle',reading:115739,lifetime:350000},
        percentage: {title:'2006 Yamaha Kodiak',yearModel:2006,kind:'vehicle',reading:50,lifetime:350000},
      };
      const {title,yearModel,kind,reading,lifetime} = examples[metric];
      const percent = metric === 'percentage';
      assets[0]={...assets[0],title,yearModel,kind,condition:percent?'fair':'good',usageMetric:metric,usageReading:reading,
        lifeWorkedPercent:percent?reading:null,hours:percent?null:reading,usage:reading,maxLifetimeHours:lifetime,
        specsJson:{basic_recovery:true,usageTypeConfirmed:true,usageMetric:metric,lifeWorkedPercent:percent?reading:null,maxLifetimeUsage:lifetime}};
      await page.setViewport({width,height:width===1536?696:width===1366?768:width===1920?870:900,deviceScaleFactor:width===1536?1.25:1});
      await page.goto('http://localhost:3038/recalculate-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
      await page.waitForSelector('#asset-card-1 [data-tooltip="Manage asset"]');
      if(width===1920||width===1536) {
        await page.click('[aria-label="Zoom in"]');await page.waitForSelector('#website-zoom-slider',{visible:true});
        await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'106');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
        await page.click('[aria-label="Close page size"]');
        await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===1.06);
      }
      await page.$eval('#asset-card-1 [data-tooltip="Manage asset"]',e=>e.click());
      await click(page,'Manage pricing');await click(page,'Recalculate value');await page.waitForSelector(dialog);
    }
    await open(1536,'hours');
    await click(page,'Use this price');
    await fit('lifetime',1536);
    const lifetime = '#revalue-lifetime-input';
    assert.equal(await page.$eval(lifetime,input=>input.labels[0].textContent),'Expected total lifetime');
    assert.equal(await page.$eval(lifetime,input=>input.value.replace(/\s/g,' ')),'14 000');
    assert.equal(await page.$eval('#revalue-lifetime-unit',el=>el.textContent),'hours');
    assert.equal(await page.$eval('#revalue-lifetime-help',el=>el.textContent),'Include the hours this tractor has already worked.');
    assert.equal(await page.$(dialog+' [aria-label="Value display VAT"]'),null);
    const beforeLifetime = writes.length;
    await fill('');await click(page,'Preview valuation');
    await page.waitForSelector(lifetime+'[aria-invalid="true"]');
    assert.equal(writes.length,beforeLifetime,'An empty lifetime cannot preview');
    await fill('14500');await page.focus(lifetime);await page.keyboard.press('Enter');
    await page.waitForSelector(dialog+' section dl');
    assert.equal(writes.at(-1).previewOnly,true);
    assert.equal(writes.at(-1).advancedAssumptions.maxLifetimeUsage,14500);
    await click(page,'Back');
    assert.equal(await page.$eval(lifetime,input=>input.value.replace(/\s/g,' ')),'14 500');
    await page.click('[aria-label="Close value preview"]');
    for (const width of (process.env.RECALCULATE_WIDTHS || '1920,1536,1366,430').split(',').map(Number)) {
      for (const metric of ['percentage','km']) {
        await open(width,metric);await fit('saved-price',width);
        await checkVatAlignment();
        if (width === 430 && metric === 'percentage') {
          // The website canvas can scale a desktop layout down on phones. Also exercise a narrow dialog itself.
          await page.$eval(dialog, modal => modal.style.width = '22rem');
          await checkVatAlignment();
          await page.$eval(dialog, modal => modal.style.removeProperty('width'));
        }
        const savedRow = dialog+' button[aria-label="Edit saved replacement price"]';
        const vatGroup = dialog+' > div:first-child [aria-label="Value display VAT"]';
        assert.equal(await page.$$eval(dialog+' dl dt',nodes=>nodes.map(n=>n.textContent).join(', ')), 'Usage, Condition');
        const facts = await page.$$eval(dialog+' dl dd', nodes => nodes.map(node => node.textContent.replace(/[\s,]/g, '')));
        assert.deepEqual(facts, metric === 'percentage' ? ['50%', 'Fair'] : ['115739km', 'Good']);
        const requestsBeforeVat = writes.length;
        for (const [basis, amount] of [['Incl. VAT','R 575 000'], ['Excl. VAT','R 500 000']]) {
          await click(page,basis);
          assert.equal(await page.$eval(vatGroup+' [aria-pressed="true"]',button=>button.textContent),basis);
          assert.equal(await page.$eval(savedRow,button=>button.previousElementSibling.textContent.replace(/\s/g,' ')),amount);
        }
        assert.equal(writes.length,requestsBeforeVat,'Switching display VAT is read-only');
        await click(page,'Use this price');
        if(mode==='km') {
          await fit('lifetime',width);
          assert.equal(await page.$eval('#revalue-lifetime-unit',el=>el.textContent),'km');
          assert.equal(await page.$eval('#revalue-lifetime-help',el=>el.textContent),'Include the kilometres already travelled.');
        }
        await advancePreview();await fit('saved-preview',width);
        await checkVatAlignment();
        assert.equal(await page.$eval(dialog+' section h4 + strong',n=>n.textContent.replace(/\s/g,' ')), 'R 300 000');
        assert.equal(await page.$eval(dialog+' section p',n=>n.textContent), 'Same as the current value.');
        const summaryLabels = await page.$$eval(dialog+' section dt',nodes=>nodes.map(n=>n.textContent));
        assert.deepEqual(summaryLabels, mode === 'km' ? ['Saved replacement price','Expected lifetime'] : ['Saved replacement price']);
        assert.equal(await page.$eval(dialog+' > div:last-child > button:last-child',b=>b.textContent),'Save valuation');
        assert.equal(await page.$eval(dialog+' > div:first-child p:last-child',n=>n.textContent.replace(/[\s,](?=\d{3}\b)/g,' ')), mode==='km' ? '115 739 km · Good condition' : '50% · Fair condition');
        await click(page,'Back');if(mode==='km')await click(page,'Back');
        await click(page,'Edit');await fit('enter-price',width);
        assert.equal(await page.$eval(editor+' h2',e=>e.textContent),'Change replacement price');
        assert.equal(await page.$eval('#replacement-price-input',e=>e.value),'500 000','Edit starts at the saved replacement price');
        await fill('');assert(await page.$eval(editor+' footer',footer=>[...footer.querySelectorAll('button')].find(b=>b.textContent==='Preview change').disabled));
        await fill('500000');await click(page,'Preview change');await page.waitForSelector(editor+' textarea[aria-invalid="true"]');await fit('validation-error',width);
        await page.type(editor+' textarea','Updated dealer quote');
        await page.click(editor+' button[aria-label="Replacement price VAT"]');
        const vatOption = await page.waitForSelector('[role="listbox"][aria-label="Replacement price VAT"] [role="option"]:nth-child(2)', {visible:true});
        await vatOption.click();
        await fill('690000');await click(page,'Preview change');await fit('replacement-choice',width);
        await click(page,'Use for this calculation only');await advancePreview();await fit('custom-preview',width);
        assert.equal(writes.at(-1).replacementPriceExVat,600000,'Incl. VAT input is converted once');
        assert.equal(writes.at(-1).previewOnly,true,'Choosing an option only previews');
        const requestsBeforeSwitch = writes.length;
        assert.equal(await page.$eval(dialog+' section p',n=>n.textContent.replace(/\s/g,' ')), 'R 69 000 higher than the current value.');
        assert.equal(await page.$eval(dialog+' section dt',n=>n.textContent),'Replacement price for this calculation only');
        await click(page,'Excl. VAT');
        assert.equal(await page.$eval(dialog+' section p',n=>n.textContent.replace(/\s/g,' ')), 'R 60 000 higher than the current value.');
        assert.equal(writes.length,requestsBeforeSwitch);
        assert(await page.$eval(dialog,e=>e.textContent.replace(/[ ,\u00a0]/g,'').includes('360000')),'Preview display converts VAT without another request');
        await click(page,'Back');if(mode==='km')await click(page,'Back');await click(page,'Back');
        assert.equal(await page.$eval(visibleDialog+' input',e=>e.value.replace(/\D/g,'')),'600000','Back preserves canonical replacement price');
        assert.equal(await page.$eval(editor+' textarea',e=>e.value),'Updated dealer quote');
        await click(page,'Preview change');await click(page,'Save with the new value');await advancePreview();await fit('save-both-preview',width);
        assert.equal(writes.filter(w=>!w.previewOnly).length,0,'Navigation never saves a value');
        await page.click('[aria-label="Close value preview"]');
      }
    }
    await open(1366,'km');
    const requestsBeforeCancel = writes.length;
    await click(page,'Keep current value');
    await page.waitForFunction(()=>!document.querySelector('[aria-labelledby="pricing-preview-title"]'));
    assert.equal(writes.length,requestsBeforeCancel,'Keeping the current value closes without a request');
    // The longest summary plus a server warning still fits at the user’s zoom.
    warning='This estimate uses the replacement price and lifetime supplied. Review these details before saving.';
    await open(1536,'km');await click(page,'Edit');await fill('400000');await page.type(editor+' textarea','Updated dealer quote');await click(page,'Preview change');await click(page,'Save with the new value');await advancePreview();await fit('warning-preview',1536);
    assert.equal(await page.$eval(dialog+' section dt',n=>n.textContent),'Replacement price to save');
    assert.equal(await page.$eval(dialog+' section p',n=>n.textContent.replace(/\s/g,' ')), 'R 60 000 lower than the current value.');
    assert(await page.$eval(dialog,(modal,warning)=>modal.textContent.includes(warning),warning));
    await click(page,'Save valuation and price');
    await page.waitForFunction(()=>!document.querySelector('[aria-labelledby="pricing-preview-title"]'));
    assert.deepEqual(writes.at(-1),{assetId:'1',selectedMethod:'aim4price',replacementPriceExVat:400000,saveReplacementPrice:true,reason:'Updated dealer quote',advancedAssumptions:{maxLifetimeUsage:350000}},'Explicit save keeps the existing persistence payload');
    warning=null;
    assets[0].replacementPriceExVat=null;
    await open(1366,'percentage');await click(page,'Edit');
    assert.equal(await page.$eval('#replacement-price-input',e=>e.value),'');
    await page.waitForSelector(editor);
    await click(page,'Back');await page.waitForSelector(dialog);
    assert.equal(await page.$eval(dialog,el=>[...el.querySelectorAll('button')].find(b=>b.textContent==='Use this price').disabled),true);
    assets[0].replacementPriceExVat=500000;failPreview=true;
    await open(1536,'percentage');await click(page,'Use this price');await page.waitForFunction(()=>document.body.textContent.includes('Could not calculate preview'));await fit('server-error',1536);
    assert.equal(await page.$eval(dialog+' > div:last-child > button:last-child',e=>e.disabled),true,'Failed preview cannot be saved');
    assert.deepEqual(errors,[]);
    console.log('PASS: saved/custom price, VAT, lifetime, validation, preview, warning, Back, explicit save and error paths. Viewports:', process.env.RECALCULATE_WIDTHS || '1920,1536,1366,430', '(106% page size and 125% browser size included).');
  } finally {
    if(browser)await browser.close();
    if(server&&server.exitCode===null){const stopped=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await stopped;}
    if(fixtureCreated)await fs.rm(fixture,{recursive:true,force:true});
    await fs.rm(path.join(root,'.next/types/app/recalculate-validation'),{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
