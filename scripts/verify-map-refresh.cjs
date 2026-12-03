/* Real map/editor components, fixture APIs and a deterministic Leaflet adapter. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/map-refresh-validation');
async function main() {
 let server, browser;
 try {
  await fs.mkdir(fixture);
  await fs.writeFile(path.join(fixture, 'page.tsx'), "import Map from '../asset-map/asset-map-client'; export default Map;");
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next','dev','-p','3045'], {cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'fixture-map-validation'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(timeout);reject(Error('Next exited '+code));});});
  browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});
  const page=await browser.newPage(), errors=[];let requests=0, fail=false, held=null, hold=false;
  const asset={id:'map-fixture',registerId:'register-fixture',registerName:'Fixture farm',registerLabel:'Fixture farm',title:'2019 Toyota Hilux',kind:'vehicle',assetTypeLabel:'Vehicles',plateLabel:'',publicAssetCode:'MAP-001',qrStatus:'active',condition:'fair',financeStatus:'unknown',insuranceStatus:'unknown',licenseStatus:'unknown',licenseRegistrationNumber:'',value:10000,selectedMethod:'manual',replacementPriceExVat:null,hours:0,lifeWorkedPercent:null,usageMetric:'km',usageDisplay:'0 km',fuelPercent:null,serialNumber:'',brandName:'Toyota',modelName:'Hilux',typedModelName:'',yearModel:2019,lastScannedAtIso:null,lastKnownLat:-34.02,lastKnownLng:22.38,lastKnownLocationText:'Farm',updatedAtIso:'2026-11-15T10:00:00Z',photos:["/brand/home-asset-hilux.webp","/brand/home-asset-hilux-thumb-side.webp"]};
  const land={...asset,id:'farm-land',publicAssetCode:'MAP-003',kind:'property',title:'Farm land',fixedLocation:true,hasSavedPins:true,hasPastRoutes:true,brandName:'',modelName:'',lastKnownLng:22.44,photos:[]};
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  const response=()=>({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{ok:false,error:'Fixture refresh failed'}:{ok:true,assets:[{...asset,lastKnownLat:-34.02-requests/1000},{...asset,id:"pump",publicAssetCode:"MAP-002",title:"Pump station",fixedLocation:true,lastKnownLng:22.41,brandName:"",modelName:"",photos:[]},land],registerFilters:[]})});
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/api/asset-map'){requests++;if(hold){held=r;return;}return r.respond(response());}if(u.pathname.endsWith('/tracking') && u.searchParams.get('view')==='movement')
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({fixedLocation:u.pathname.includes('/pump/'),confirmed:true,hasTracker:false})});
  if(u.pathname.startsWith('/api/'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[],user:null})});if(u.hostname!=='127.0.0.1')return r.abort();return r.continue();});
  await page.evaluateOnNewDocument(()=>{
   Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});localStorage.setItem('aim4price.website-canvas.v2.intro','seen');window.tileRedraws=0;
   const layers=new Set();
   window.L={control:{zoom:options=>({addTo(){const controls=document.createElement('div');controls.className='leaflet-bar leaflet-control-zoom';controls.style.cssText='position:absolute;left:.88rem;'+(options.position==='bottomleft'?'bottom':'top')+':.88rem';controls.innerHTML=`<a class="leaflet-control-zoom-in" title="Zoom in" aria-label="Zoom in" href="#">${options.zoomInText}</a><a class="leaflet-control-zoom-out" title="Zoom out" aria-label="Zoom out" href="#">${options.zoomOutText}</a>`;window.fixtureMapElement.append(controls);}})},divIcon:o=>o,layerGroup:()=>({addTo(){return this;},clearLayers(){window.fixtureMapElement.querySelectorAll("[data-test-marker]").forEach(el=>el.remove());}}),
    map:element=>(window.fixtureMapElement=element,{setView(){return this;},on(){return this;},off(){return this;},fitBounds(){},getZoom:()=>13,getSize:()=>({y:700}),project:p=>({add:()=>p}),unproject:p=>p,panTo(){},hasLayer:l=>layers.has(l),removeLayer:l=>layers.delete(l),invalidateSize(){},remove(){}}),
    tileLayer:()=>({addTo(){layers.add(this);return this;},on(){return this;},off(){return this;},redraw(){window.tileRedraws++;}}),
    marker:(point, options)=>{
      const pin=document.createElement('button');
      pin.dataset.testMarker=options.title;
      pin.style.cssText='position:absolute;left:50%;top:50%';
      return {
        addTo(){window.fixtureMapElement.append(pin);return this;},
        on(event, handler){pin.addEventListener(event,handler);return this;},
        bindTooltip(content, settings){if(settings.permanent) pin.append(content);return this;},
        getLatLng:()=>point
      };
    }};
  });
  async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text),{},text);await page.$$eval('button',(buttons,text)=>buttons.find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text).click(),text);}
  await page.setViewport({width:1440,height:1000});
  await page.goto('http://127.0.0.1:3045/map-refresh-validation?assetId=map-fixture',{waitUntil:'networkidle0',timeout:120000});
  if(errors.length) throw Error(errors.join('; '));
  await page.waitForSelector('[data-tooltip="Reload the latest asset locations and map tiles."]');
  const refresh='[data-tooltip="Reload the latest asset locations and map tiles."]';
  const pane='article[class*=selectedAssetCard]';
  const closePane='button[aria-label="Close selected asset card"]';
  const geometry=()=>page.$eval(pane,card=>{
    const shell=document.querySelector('[class*=assetMapShell]');
    const a=card.getBoundingClientRect(), b=shell.getBoundingClientRect();
    const photo=card.querySelector('[class*=selectedPhotoFrame]').getBoundingClientRect();
    return {separate:a.right<=b.left,aligned:Math.abs(a.top-b.top)<2 && Math.abs(a.bottom-b.bottom)<2,
      cardOverflow:card.scrollWidth>card.clientWidth+1, photoFullWidth:photo.width/a.width>.95,
      fits:card.scrollHeight<=card.clientHeight+1};
  });
  await page.waitForSelector(pane);
  for(const [width,height] of [[1440,1000],[390,844]]){
    await page.setViewport({width,height});
    await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] img')?.naturalWidth>0);
    const layout=await geometry();
    assert(layout.separate && layout.aligned && layout.photoFullWidth && !layout.cardOverflow && layout.fits,'Photo and controls fit beside map at '+width+': '+JSON.stringify(layout));
  }
  await page.screenshot({path:'/tmp/map-pane-phone.png'});
  await page.setViewport({width:1440,height:1000});
  await page.click('[aria-label="Show next photo"]');
  assert.equal(await page.$eval('[aria-label="Show photo 2"]',e=>e.getAttribute('aria-pressed')),'true');
  await page.click('[aria-label="Show photo 1"]');
  await page.click('[aria-label^="Open photos of"]');
  await page.waitForSelector('[role="dialog"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.click(closePane);
  await page.waitForSelector(pane,{hidden:true});
  await page.waitForFunction(()=>document.activeElement?.textContent.includes('Toyota Hilux'));
  await page.click('[aria-label="Close asset list"]');
  await page.$eval('[data-test-marker="Pump station"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard]')?.textContent.includes('Fixed location'));
  assert(await page.$eval(pane,e=>e.textContent.includes('No photo yet') && !!e.querySelector('a[href*="maps"]')));
  await click('Edit pin');
  await page.waitForSelector('[aria-label="Change asset movement"]');
  assert.match(await page.$eval('[aria-label="Change asset movement"]',button=>button.closest('p').textContent), /Pump station.*Fixed location/);
  assert.equal(await page.$('[data-location-action="tracking"]'),null);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.$eval('[data-test-marker="Farm land"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] h2')?.textContent==='Farm land');
  assert(!await page.$eval(pane,card=>card.textContent.includes('Tracking')));
  for(const [width,height] of [[1920,1080],[1024,768],[390,844]]){
    await page.setViewport({width,height});
    const fits=await page.$eval(pane,card=>{
      const actions=card.querySelector('[class*=primaryRow]');
      const bounds=actions.getBoundingClientRect();
      return [...actions.children].every(button=>{
        const box=button.getBoundingClientRect();
        if(box.left<bounds.left-1 || box.right>bounds.right+1 || button.scrollWidth>button.clientWidth+1) return false;
        if(button.dataset.tooltip==='More') return true;
        const walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
          if(!walker.currentNode.textContent.trim()) continue;
          const range=document.createRange();
          range.selectNodeContents(walker.currentNode);
          const lines=[...range.getClientRects()].filter(rect=>rect.width>0);
          if(lines.length!==1 || lines[0].right>box.right+1) return false;
        }
        return true;
      });
    });
    assert(fits,'Card actions have single-line labels and stay inside the panel at '+width);
  }
  await page.setViewport({width:1440,height:1000});
  await click('Edit pin');
  await page.waitForSelector('[data-location-view="choice"]');
  assert.equal(await page.$('[aria-label="Change asset movement"], [data-location-action="tracking"]'),null);
  await click('Edit fixed location');
  assert(await page.$('[data-location-action="manual"]'),'Land can still be pinned manually');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await click('More');
  await click('Location history');
  await page.waitForSelector('[data-location-history]');
  assert(!await page.$eval('[data-location-history]',history=>[...history.querySelectorAll('button')].some(b=>/movement|route/i.test(b.textContent))));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.$eval('[data-test-marker="2019 Toyota Hilux"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] h2')?.textContent==='2019 Toyota Hilux');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[aria-label="Open asset list"]',{visible:true});
  await page.click('[aria-label="Open asset list"]');
  await click('2019 Toyota Hilux');
  for(const action of ['History','Tracking']){
    await click(action);
    await page.waitForSelector('[role="dialog"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[role="dialog"]',{hidden:true});
  }
  for(const name of ['Zoom in','Zoom out']) {
    const selector=`.leaflet-control-zoom a[aria-label="${name}"]`;
    assert.equal(await page.$eval(selector,e=>e.hasAttribute('title')),false,'Remove competing native tooltip');
    await page.hover(selector);await page.waitForSelector('[role="tooltip"]',{visible:true});
    const icon=await page.$eval(selector,e=>{const svg=e.querySelector('svg'),path=svg?.querySelector('path');if(!svg||!path)return null;const rect=svg.getBoundingClientRect(),style=getComputedStyle(svg);return {width:rect.width,height:rect.height,display:style.display,visibility:style.visibility,stroke:style.stroke,path:path.getAttribute('d'),tooltipLayer:document.documentElement.dataset.hoverLabels};});
    assert(icon && icon.width>10 && icon.height>10 && icon.display!=='none' && icon.visibility==='visible' && icon.stroke!=='none','Zoom symbol stays visible with shared hover labels');
    assert.equal(icon.tooltipLayer,'true');
    assert.equal(icon.path,name==='Zoom in'?'M5 12h14M12 5v14':'M5 12h14','Correct plus/minus symbol');
    assert.equal(await page.$eval('[role="tooltip"]',e=>e.textContent),name);
    assert.equal(await page.$eval('[role="tooltip"]',e=>Boolean(e.closest('[data-website-canvas]'))),false,'Tooltip escapes the map and canvas stacking contexts');
    assert.equal(await page.$eval('[role="tooltip"]',e=>getComputedStyle(e).zIndex),'2147483647');
    await page.screenshot({path:`/tmp/map-${name.replace(' ','-')}-tooltip.png`});
  }
  await page.mouse.move(1,1);
  await page.type('input[placeholder="Search name, serial or registration"]','Toyota');
  hold=true;await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[aria-busy="true"]'));
  const count=requests;await page.click(refresh);assert.equal(requests,count,'Busy control cannot duplicate a request');
  // A second click stays disabled while a manual request is pending.
  assert(held,'Manual refresh requested fresh data');hold=false;await held.respond(response());held=null;
  await page.waitForFunction(()=>document.querySelector('[role="status"]')?.textContent==='Map refreshed.');
  assert.equal(await page.$eval('input[placeholder="Search name, serial or registration"]',e=>e.value),'Toyota');
  assert.equal(await page.$eval('article[class*=selectedAssetCard] h2', e=>e.textContent),'2019 Toyota Hilux','Refresh retains the selected asset');
  assert.equal(await page.evaluate(()=>window.tileRedraws),3,'Refresh redraws the map layers');
  fail=true;await page.click(refresh);await page.waitForFunction(()=>document.body.textContent.includes('Fixture refresh failed'));assert.equal(await page.$eval(refresh,e=>e.disabled),false,'Failure allows retry');
  fail=false;await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[role="status"]')?.textContent==='Map refreshed.');
  for (const [metric, text] of [['percentage','42,5%'],['km','Usage unknown'],['not_applicable','']]) {
    asset.usageMetric=metric;asset.usageDisplay=text;
    await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[role="status"]')?.textContent==='Map refreshed.');
    const shown=await page.$eval('article[class*=selectedAssetCard]',e=>e.textContent);
    if(text && text !== 'Usage unknown') assert(shown.includes(text));
    else assert.equal(await page.$$eval('article[class*=selectedAssetCard] dt',nodes=>nodes.filter(n=>n.textContent==="Usage").length),0,'Missing or inapplicable usage has no badge');
    assert(!shown.includes('0 km'),'Stale meter is not shown');
  }
  asset.usageMetric='km';asset.usageDisplay='120 572 km';
  await page.evaluate(()=>window.dispatchEvent(new Event('aim4price:asset-register-updated')));
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard]')?.textContent.includes('120 572 km'));
  await page.screenshot({path:'/tmp/map-refresh-desktop.png'});
  await click('More');await click('Update location');await page.waitForSelector('[data-location-view="choice"]');
  const metrics=await page.evaluate(()=>{const editor=document.querySelector('[data-location-view]'),dialog=editor.closest('[role="dialog"]');return {width:parseFloat(getComputedStyle(dialog).width),weight:getComputedStyle(editor.querySelector('[data-location-action] strong')).fontWeight,overflow:editor.scrollWidth>editor.clientWidth+1};});
  assert(metrics.width>=950,'Location chooser has the umbrella-style 60rem layout');assert.equal(metrics.weight,'800');assert.equal(metrics.overflow,false);
  await page.screenshot({path:'/tmp/map-location-choices.png'});
  await click('Update current location');
  await page.waitForSelector('[data-location-view="methods"]');
  await click('Enter coordinates');assert.equal(await page.$eval('[data-location-view] input',e=>getComputedStyle(e).fontWeight),'500');await page.screenshot({path:'/tmp/map-location-coordinates.png'});
  await page.setViewport({width:390,height:844});await page.screenshot({path:'/tmp/map-location-phone.png'});
  assert(await page.$eval('[role="dialog"]',e=>e.scrollWidth<=e.clientWidth+1),'No dialog horizontal overflow on phone');
  assert.deepEqual(errors,[]);console.log('PASS map pane layout, gallery, pin and list selection, History, Tracking, refresh request, duplicate guard, register update invalidation, usage modes, failure/retry, retained search, tile redraw and location typography/layout');
 } finally {
  if(browser)await browser.close();if(server&&server.exitCode===null){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}
  await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/map-refresh-validation'),{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
