/* Isolated browser checks of the real SiteWorkspaceZoom component.
 * No Next server, database, authenticated account, or production traffic.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const compile = file => ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText;
const canvas = compile('lib/website-canvas.ts');
const host = compile('components/SiteWorkspaceZoom.tsx');
const phone = compile('lib/website-phone.ts');
const background = compile('components/AppPatternBackground.tsx');
const output = path.join(root, '.next/mobile-sizing-validation');
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:chromium.args,headless:true});
  try {
    const page = await browser.newPage();
    const cdp=await page.createCDPSession();
    const setViewport=async ({width,height,deviceScaleFactor=1,isMobile=false,hasTouch=false})=>{
      // Direct CDP updates do not reload and discard this isolated fixture.
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:isMobile,screenWidth:width,screenHeight:height,screenOrientation:{type:height>width?'portraitPrimary':'landscapePrimary',angle:height>width?0:90}});
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:hasTouch,maxTouchPoints:1});
    };
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', request => request.respond({status:200,contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}.viewport{width:100%}.canvas{margin-inline:auto}.landscapeGate{position:fixed;inset:0;background:white;z-index:100}header{display:flex;gap:24px}button{padding:12px}</style><div id="app"></div>'}));
    await setViewport({width:1440,height:900,isMobile:false,hasTouch:false});
    await page.goto('https://canvas.test/');
    await page.addStyleTag({content:fs.readFileSync(path.join(root,'components/SiteWorkspaceZoom.module.css'),'utf8').replace(/:global\(([^)]+)\)/g,'$1')});
    let backgroundCss = fs.readFileSync(path.join(root,'components/AppPatternBackground.module.css'),'utf8');
    while (backgroundCss.includes(':global(')) {
      const start = backgroundCss.indexOf(':global(');
      let end = start + 8, depth = 1;
      for (; depth && end < backgroundCss.length; end++) {
        if (backgroundCss[end] === '(') depth++;
        else if (backgroundCss[end] === ')') depth--;
      }
      backgroundCss = backgroundCss.slice(0,start) + backgroundCss.slice(start+8,end-1) + backgroundCss.slice(end);
    }
    await page.addStyleTag({content:backgroundCss});
    await page.addScriptTag({content:fs.readFileSync(path.join(path.dirname(require.resolve('react')),'umd/react.development.js'),'utf8')});
    await page.addScriptTag({content:fs.readFileSync(path.join(path.dirname(require.resolve('react-dom')),'umd/react-dom.development.js'),'utf8')});
    await page.evaluate(({canvas,host,phone,background}) => {
      Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>1440});
      localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
      localStorage.setItem('aim4price.website-canvas.v2',JSON.stringify({mode:'manual',scale:1.5}));
      const React=window.React;
      const modules={};
      const context=React.createContext(false);
      function require(name) {
        if(name==='react')return React;
        if(name==='react-dom')return window.ReactDOM;
        if(name==='next/navigation')return {usePathname:()=> '/'};
        if(name==='next/image')return {default:({priority,...props})=>React.createElement('img',props)};
        if(name==='./WebsitePortal')return {WebsiteCanvasContext:context};
        if(name.endsWith('.module.css'))return {default:new Proxy({},{get:(_,key)=>key})};
        if(name==='../lib/website-canvas'||name==='./website-canvas')return modules.canvas;
        if(name==='../lib/website-phone')return modules.phone;
        if(name==='./AppPatternBackground')return modules.background;
        throw Error('Unexpected module '+name);
      }
      function evaluate(source) {const module={exports:{}};new Function('require','module','exports','React',source)(require,module,module.exports,React);return module.exports;}
      modules.canvas=evaluate(canvas);
      modules.phone=evaluate(phone);
      modules.background=evaluate(background);
      const Host=evaluate(host).default;
      window.mount=()=> {
        window.fixtureRoot=ReactDOM.createRoot(document.getElementById('app'));
        window.fixtureRoot.render(React.createElement(Host,{footer:React.createElement('footer',null,'Footer'),operational:null},
          React.createElement('header',null,React.createElement('a',{'aria-label':'Go to atASSET home',href:'/'},'atASSET'),React.createElement('div',{'data-website-zoom-host':''})),
          React.createElement('main',null,React.createElement('h1',null,'Home'))));
      };
      window.mount();
    },{canvas,host,phone,background});
    const waitScale=async expected=>{try {await page.waitForFunction(value=>Math.abs(Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)-value)<.001,{},expected);} catch(error) {console.error('Scale mismatch',expected,await page.evaluate(()=>({scale:document.querySelector('[data-website-canvas]')?.dataset.websiteScale,width:document.documentElement.clientWidth,coarse:matchMedia('(hover: none) and (pointer: coarse)').matches})),errors);throw error;}};
    await waitScale(1);
    await page.waitForSelector('[data-site-workspace-zoom-controls]');
    // CDP changes the mobile viewport while the browser's outer window stays 1440.
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await waitScale(390/1440);
    await page.waitForSelector('[data-mobile-landscape-entry]');
    assert.equal(await page.$eval('#aim4price-landscape-title', e => e.textContent), 'Turn screen sideways');
    assert.match(await page.$eval('#aim4price-landscape-description', e => e.textContent), /wider view of tables and reports/);
    assert.equal(await page.$eval('[data-website-canvas]',e=>e.inert),true);
    assert.ok(await page.$eval('[data-website-canvas]',e=>e.getBoundingClientRect().width<=390.5));
    await page.screenshot({path:path.join(output,'phone-entry.png')});
    for (const [width, height] of [[280, 360], [320, 480], [360, 568], [390, 844]]) {
      await setViewport({width, height, hasTouch:true});
      await waitScale(width / 1440);
      const fits = await page.$eval('[data-mobile-landscape-entry]', gate => {
        const visible = [...gate.querySelectorAll('h2, p, button, img')].filter(el => el.getClientRects().length);
        return gate.scrollHeight <= gate.clientHeight + 1 && gate.scrollWidth <= gate.clientWidth + 1 &&
          visible.every(el => {
            const r = el.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1 &&
              (el.tagName !== 'BUTTON' || r.height >= 44 && r.width >= 44);
          });
      });
      assert.ok(fits, 'Rotation prompt and both buttons fit ' + width + 'x' + height);
    }
    console.log('PASS desktop-to-touch viewport fits 390px with outerWidth held at 1440');
    await setViewport({width:844,height:390,isMobile:false,hasTouch:true});
    await waitScale(844/1440);
    await page.waitForFunction(()=>!document.querySelector('[data-mobile-landscape-entry]'));
    await page.waitForFunction(()=>!document.querySelector('[data-website-canvas]').inert);
    console.log('PASS rotation dismisses entry and refits landscape');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await page.waitForSelector('[data-mobile-landscape-entry]');
    await page.$$eval('button',els=>els.find(e=>e.textContent==='Continue in portrait').click());
    await page.waitForFunction(()=>!document.querySelector('[data-mobile-landscape-entry]'));
    await waitScale(390/1440);
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
    await new Promise(resolve=>setTimeout(resolve,200));
    assert.ok(Math.abs(await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale))-390/1440)<.001);
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    console.log('PASS pinch magnification preserves canvas scale');
    await page.$eval('[aria-label="Zoom in"]',e=>e.click());
    await waitScale(.28);
    await page.evaluate(()=>{window.fixtureRoot.unmount();window.mount()});
    await waitScale(390/1440);
    await page.waitForSelector('[data-site-workspace-zoom-controls]');
    assert.equal(await page.$('[data-mobile-landscape-entry]'),null);
    await page.$eval('[data-site-workspace-zoom-controls] button:nth-child(2)',e=>e.click());
    await waitScale(390/1440);
    await page.waitForSelector('dialog[open]');
    await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'75');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
    await waitScale(.75);
    await page.screenshot({path:path.join(output,'zoom-slider.png')});
    await page.focus('#website-zoom-slider');
    await page.keyboard.press('ArrowRight');
    await waitScale(.76);
    await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'200');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
    await waitScale(2);
    assert.equal(await page.$eval('#website-zoom-slider',e=>e.max),'200');
    assert.equal(await page.$eval('[aria-label="Zoom in"]',e=>e.disabled),true);
    const backdrop = await page.$eval('[data-website-backdrop]',e=>{
      const rect=e.getBoundingClientRect();
      return {outsideCanvas:!e.closest('[data-website-canvas]'),left:rect.left,top:rect.top,width:rect.width};
    });
    assert.deepEqual(backdrop,{outsideCanvas:true,left:0,top:0,width:390});
    console.log('PASS 200% limit and unscaled viewport backdrop');
    await page.$$eval('dialog button',els=>els.find(e=>e.textContent==='Fit to screen').click());
    await waitScale(390/1440);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('dialog'));
    await page.$eval('[aria-label="Zoom in"]',e=>e.click());
    await waitScale(.28);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await waitScale(390/1440);
    console.log('PASS slider, Fit to screen, Escape, and automatic reset on remount/back-forward restore; portrait bypass retained');
    // Change pointer type with the same viewport to cover media-query change handling.
    await setViewport({width:390,height:844,isMobile:false,hasTouch:false});
    await waitScale(1);
    await setViewport({width:960,height:600,deviceScaleFactor:1.5,isMobile:false,hasTouch:false});
    await waitScale(1);
    console.log('PASS desktop pointer change and browser magnification retain outer-window sizing');
    // Fresh phone entry with actual mobile viewport semantics and device-width metadata.
    await setViewport({width:390,height:844,deviceScaleFactor:3,isMobile:true,hasTouch:true});
    await page.evaluate(()=>{sessionStorage.clear();localStorage.removeItem('aim4price.website-canvas.v2');window.fixtureRoot.unmount();window.mount()});
    await waitScale(390/1440);
    await page.waitForSelector('[data-mobile-landscape-entry]');
    assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),390);
    console.log('PASS fresh mobile entry uses phone layout viewport and shows rotation prompt');
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(844/1440);
    await page.waitForFunction(() => !document.querySelector('[data-mobile-landscape-entry]'));
    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.setAttribute('data-website-overlay', '');
      dialog.style.cssText = 'width:min(54rem,var(--website-dialog-reference-width));max-height:calc(var(--website-visible-height) - 2rem);overflow:auto';
      dialog.innerHTML = '<form method="dialog"><label>Machine hours <input inputmode="numeric"></label><div style="height:850px"></div><button>Continue</button></form>';
      document.querySelector('[data-website-canvas]').append(dialog);
      dialog.showModal();
    });
    const dialogBounds = () => page.$eval('dialog[open]', d => ({width:d.clientWidth, height:d.clientHeight}));
    const beforePinch = await dialogBounds();
    await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor:2});
    await page.waitForFunction(() => visualViewport.scale > 1.9);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const enlarged = await dialogBounds();
    assert.ok(Math.abs(enlarged.width-beforePinch.width)<=1 && Math.abs(enlarged.height-beforePinch.height)<=1,
      'Pinch zoom must magnify the dialog without recomposing its contents');
    await page.focus('dialog input');
    await page.keyboard.type('4000');
    // Model the shorter viewport a soft keyboard leaves in landscape.
    await setViewport({width:844,height:250,isMobile:true,hasTouch:true});
    await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor:2});
    await page.waitForFunction(height => document.querySelector('dialog[open]').clientHeight < height - 50, {}, beforePinch.height);
    assert.equal((await dialogBounds()).width, beforePinch.width);
    await page.$eval('dialog button', b => b.scrollIntoView({block:'nearest',behavior:'instant'}));
    await page.focus('dialog button');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log('PASS landscape dialog retains its dimensions at 200% pinch and its form remains operable');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
