/* Real-component browser regression checks. No database or authenticated account required.
 * The temporary fixture route exists only while this command runs.
 * CANVAS_BROWSER_PATH may select an installed Chromium; CANVAS_BASELINE_URL adds native comparisons.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const output = process.env.CANVAS_OUTPUT_DIR || path.join(root, '.next/canvas-validation');
const widths = [1440, 1920, 1600, 1366, 1280, 1024, 768, 430];
const user = { id:'canvas-fixture', name:'Canvas Test Owner', email:'canvas@example.invalid', accountType:'owner', accountSubtype:null };
const profile = { userId:user.id,name:user.name,displayName:user.name,email:user.email,accountType:'owner',accountSubtype:'',logoUrl:'',extraPhotoUrls:[],businessName:'Test farm',phone:'',province:'Gauteng',townCity:'Test town',addressLine1:'',addressLine2:'',websiteUrl:'',vatNumber:'',notes:'',marketplaceSellerName:'',marketplacePhone:'',marketplaceEmail:'',marketplaceLocation:'',partnerServices:'',partnerBrandFocus:'',partnerDescription:'',partnerDirectoryStatus:'inactive',partnerLatitude:null,partnerLongitude:null,partnerServiceRadiusKm:null,discoveryParticipationEnabled:false,partnerDirectoryEnabled:false,createdAtIso:null,updatedAtIso:null };
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function checkAssetImportLayout(page) {
  const dialog = '[aria-labelledby="add-asset-choice-title"]';
  const footer = dialog + ' footer';
  await page.click(dialog + ' [data-tone="green"]');
  await page.waitForSelector(dialog + ' [data-tone="amber"]');
  await page.click(dialog + ' [data-tone="amber"]');
  await page.waitForSelector(dialog + ' input[type="file"]');
  await page.click(dialog + ' [aria-label="Import source"] button:last-child');
  const paste = dialog + ' textarea';
  await page.waitForSelector(paste);
  async function checkFrame() {
    const frame = await page.$eval(dialog, node => {
      const header = node.querySelector('header').getBoundingClientRect();
      const footer = node.querySelector('footer');
      const body = node.querySelector('[data-parts-import]').parentElement.getBoundingClientRect();
      const bounds = footer.getBoundingClientRect();
      const reachable = [...footer.querySelectorAll('button')].every(button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('button') === button;
      });
      return { fits: header.top >= -1 && bounds.bottom <= innerHeight + 1,
        separate: header.bottom <= body.top + 1 && body.bottom <= bounds.top + 1, reachable };
    });
    assert.deepEqual(frame, {fits:true, separate:true, reachable:true}, 'Import header, scroll area and footer have separate hit targets');
  }
  await checkFrame();
  assert.ok(await page.$eval(paste, input => {
    const hint = document.getElementById(input.getAttribute('aria-describedby'));
    return hint && hint.getBoundingClientRect().bottom <= input.getBoundingClientRect().top + 1;
  }), 'Paste guidance stays with its input');
  await page.type(paste, ['Asset name','Make','Model','Category','Year','Serial / VIN','Usage','Usage unit','Current value'].join('\t'));
  await page.click(footer + ' button:last-child');
  const last = dialog + ' button[aria-label="Match column 9"]';
  await page.waitForSelector(last);
  await checkFrame();
  await page.$eval(last, el => el.scrollIntoView({block:'end', behavior:'instant'}));
  await checkFrame();
  assert.ok(await page.$eval(last, button => {
    const r = button.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === button;
  }), 'The last mapping control can be reached above the footer');
  assert.equal(await page.$eval(footer + ' button:last-child', b => b.textContent), 'Start blank sheet');
  await page.click(footer + ' button:last-child');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  assert.equal(await page.$eval('input[aria-label="Serial / VIN row 1"]', input => input.value), '');
}

async function check(browser, url) {
  const page = await browser.newPage();
  const errors=[]; page.on('pageerror', e=>{errors.push(e.message);console.error('Browser error',page.url(),e.stack)});
  await page.setRequestInterception(true);
  let signedIn=false;
  page.on('request', request=>{
    const target=new URL(request.url());
    if (target.pathname === '/api/asset-register/import') {
      const payload = JSON.parse(request.postData());
      return request.respond({status:200, contentType:'application/json', body:JSON.stringify({
        checks: payload.rows.map(() => ({skip:''})), token:'fixture-preview', metered:false, hosting:''
      })});
    }
    if (target.pathname === '/api/parts-network' && target.searchParams.get('view') === 'inbox') {
      return request.respond({status:200, contentType:'application/json', body:JSON.stringify({
        ok:true, shared:[], invitations:[], enquiries:[]
      })});
    }
    if(target.pathname.startsWith('/api/')) {
      const body = target.pathname==='/api/me' ? {ok:true,signedIn,user:signedIn?user:null} : target.pathname==='/api/account-profile' ? {ok:true,profile} : {ok:true,register:{id:'canvas-register',name:'Test farm',businessName:'Test farm',assetCount:0},items:[],assets:[],groups:[],registers:[{id:'canvas-register',name:'Test farm',businessName:'Test farm',assetCount:0}],notifications:[],listings:[],storages:[],recentEvents:[],recentFuelSlips:[],requests:[],budgets:[],scanPin:{enabled:false,hasPin:false,updatedAtIso:null},enabled:false,hasPin:false};
      return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    }
    // Marketing videos are irrelevant to layout and intentionally not downloaded for CI.
    if(request.resourceType()==='media') return request.abort();
    return request.continue();
  });
  await page.evaluateOnNewDocument(()=>{
    // CDP's setViewport does not change outerWidth. Supply the browser window
    // width explicitly; browser zoom is tested separately with this held fixed.
    Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>Number(sessionStorage.getItem('canvas-test-unzoomed-width'))||innerWidth});
    localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
  });
  const reports=[];
  async function visit(route,width=1440,height=900) {
    await page.setViewport({width,height,deviceScaleFactor:1,isMobile:false,hasTouch:false});
    await page.goto(url+route,{waitUntil:'networkidle2',timeout:120000});
    await page.evaluate(async()=>{await document.fonts.ready;sessionStorage.removeItem('canvas-test-unzoomed-width')});
    await page.waitForSelector('[data-website-canvas]');
    await page.waitForFunction(()=>Boolean(document.querySelector('[data-site-workspace-zoom-controls]')));
    await page.evaluate(()=>{
      [...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Pause animation')?.click();
      window.scrollTo({left:0,top:0,behavior:'instant'});
    });
    await delay(150);
  }
  async function assertHeroFitsViewport() {
    const result = await page.evaluate(() => {
      const canvas = document.querySelector('[data-website-canvas]');
      const hero = canvas?.querySelector('[class*="storyHeroGrid"]');
      if (!hero) return null;
      const scale = Number(canvas.dataset.websiteScale);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return { actual: hero.getBoundingClientRect().height / scale,
        expected: Math.min(900, innerHeight / scale) - 5.75 * rem };
    });
    if (result) assert.ok(Math.abs(result.actual - result.expected) < 2,
      `story hero must fit the visible viewport: ${result.actual} vs ${result.expected}`);
  }
  async function geometry() {
    return page.evaluate(()=>{
      const canvas=document.querySelector('[data-website-canvas]'), scale=Number(canvas.dataset.websiteScale), origin=canvas.getBoundingClientRect();
      const selectors=['header:has(a[aria-label="Go to Aim4price home"]) > div','header nav','header a[aria-label]' ,'h1','[class*="storyHeroGrid"]','[class*="summaryTrack"]','[class*="summaryCard"]','[class*="toolbar"]','footer'];
      const items=[];
      for(const selector of selectors) for(const element of [...canvas.querySelectorAll(selector)].slice(0,12)) {
        const r=element.getBoundingClientRect(),s=getComputedStyle(element);if(!r.width||!r.height)continue;
        items.push({selector,text:element.tagName,className:element.className, rounding:Math.max(2, [...element.querySelectorAll('*')].filter(child=>parseFloat(getComputedStyle(child).borderLeftWidth)>0).length*2), width:r.width/scale,height:r.height/scale,font:parseFloat(s.fontSize),display:s.display});
      }
      const header=canvas.querySelector('header:has(a[aria-label="Go to Aim4price home"])'),nav=header?.querySelector('nav'),actions=header?.firstElementChild?.lastElementChild,plus=header?.querySelector('[aria-label="Zoom in"]');
      const zoomHost=header?.querySelector('[data-website-zoom-host]'),brand=header?.querySelector('a[aria-label="Go to Aim4price home"]');
      const headerFits=!nav||!actions||!plus||(!!zoomHost&&!!brand&&brand.getBoundingClientRect().right<=zoomHost.getBoundingClientRect().left+1&&zoomHost.getBoundingClientRect().right<=nav.getBoundingClientRect().left+1&&nav.getBoundingClientRect().right<=actions.getBoundingClientRect().left+1&&actions.getBoundingClientRect().right<=origin.right+1);
      return {headerFits,scale,width:origin.width/scale,scroll:document.documentElement.scrollWidth,viewport:innerWidth,items};
    });
  }
  // The logo starts the tour; the visible clock uses the same remaining time.
  await visit('/', 1920, 1080);
  await page.click('[data-story-start]');
  await page.waitForFunction(() => document.querySelector('[data-story-step]')?.dataset.storyStep === 'promise');
  // Feature navigation is mounted only after the opening story reaches a card.
  await page.waitForSelector('#home-asset-question-worth', { visible: true });
  await page.evaluate(() => document.querySelector('#home-asset-question-worth').click());
  await page.waitForSelector('[data-feature-countdown]');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await page.waitForFunction(() => document.querySelector('[data-feature-playback]')?.getAttribute('aria-label') === 'Pause card animation');
  await page.waitForFunction(() => parseInt(document.querySelector('[data-feature-countdown] > span')?.textContent) < 10);
  const readSeconds = () => page.$eval('[data-feature-countdown] > span', el => parseInt(el.textContent));
  assert.ok(await readSeconds() < 10, 'Card countdown must decrease while playing');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await delay(150);
  const pausedSeconds = await readSeconds();
  await delay(1100);
  assert.equal(await readSeconds(), pausedSeconds, 'Pause must freeze the remaining time');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await page.waitForFunction(seconds => parseInt(document.querySelector('[data-feature-countdown] > span')?.textContent) < seconds, {}, pausedSeconds);
  assert.ok(await readSeconds() < pausedSeconds, 'Play must resume without resetting the countdown');
  console.log('PASS homepage logo start and card countdown pause/resume');

  // Exercise the real homepage cards as static previews. Capture
  // evidence before asserting so all five designs can be reviewed if one fails.
  const previewIssues = [];
  async function previewGeometry(hostSelector) {
    return page.$eval(hostSelector, host => {
      const bounds = host.getBoundingClientRect();
      const issues = [];
      const inside = (rect, parent) => rect.left >= parent.left - 2 && rect.top >= parent.top - 2 && rect.right <= parent.right + 2 && rect.bottom <= parent.bottom + 2;
      const elements = host.querySelectorAll('h2,h3,p,dt,dd,strong,small,img,[class*="miniFact"],[class*="manageTile"],[class*="reportRow"],[class*="issueCard"],[class*="serviceCard"]');
      for (const element of elements) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(element).visibility === 'hidden') continue;
        const label = element.textContent.trim().slice(0, 70) || element.getAttribute('alt') || element.tagName;
        if (!inside(rect, bounds)) issues.push('Escapes card: ' + label);
        if (element.children.length === 0 && element.scrollWidth > element.clientWidth + 2) issues.push('Clipped text: ' + label);
        const paper = element.closest('[class*="worthReportPaper"]');
        if (paper && !inside(rect, paper.getBoundingClientRect())) issues.push('Escapes report: ' + label);
      }
      const sections = [...host.querySelectorAll('[class*="worthHeading"],[class*="worthValueBlock"],[class*="worthFacts"],[class*="worthBasis"]')];
      for (let index = 1; index < sections.length; index++) {
        if (sections[index - 1].getBoundingClientRect().bottom > sections[index].getBoundingClientRect().top + 1) issues.push('Valuation sections overlap');
      }
      return issues;
    });
  }
  for (const width of [1920, 430]) {
    await visit('/', width, width === 430 ? 760 : 1080);
    await page.evaluate(() => {
      const section = document.querySelector('section[data-story-step]');
      const sticky = section.querySelector('[class*="heroSticky"]');
      const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
      const start = section.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(sticky).top) * scale;
      const travel = Math.min(section.getBoundingClientRect().height - sticky.getBoundingClientRect().height, document.documentElement.scrollHeight - innerHeight - start);
      window.scrollTo({top: section.getBoundingClientRect().top + scrollY + travel * (3.5 / 8) - parseFloat(getComputedStyle(sticky).top) * scale, behavior: 'instant'});
    });
    await page.waitForFunction(() => document.querySelector('section[data-story-step]')?.dataset.storyStep === 'worth');
    // Check rendered visibility too: a changing data attribute can hide a blank viewport.
    const assertStoryPinned = async () => {
      // Scroll synchronization runs on requestAnimationFrame. Wait for its
      // observable result rather than assuming CI renders within 100 ms.
      await page.waitForFunction(() => {
        const stage = document.querySelector('[class*="heroSticky"]');
        const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
        return Math.abs(stage.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top) * scale) < 2;
      }, { timeout: 5000 });
      const geometry = await page.evaluate(() => {
        const stage = document.querySelector('[class*="heroSticky"]');
        const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
        return { top: stage.getBoundingClientRect().top, expected: parseFloat(getComputedStyle(stage).top) * scale };
      });
      assert.ok(Math.abs(geometry.top - geometry.expected) < 2, `story stage left viewport: ${JSON.stringify(geometry)}`);
    };
    await assertStoryPinned();
    // Simulate a browser losing sticky attachment inside the zoomed canvas.
    await page.evaluate(() => {
      document.querySelector('[class*="heroSticky"]').style.position = 'relative';
      window.dispatchEvent(new Event('scroll'));
    });
    await assertStoryPinned();
    await page.evaluate(() => {
      document.querySelector('[class*="heroSticky"]').style.position = '';
      window.dispatchEvent(new Event('scroll'));
    });
    await assertStoryPinned();

    for (const key of ['worth', 'have', 'manage', 'cost', 'attention']) {
      await page.click('#home-asset-question-' + key);
      await page.waitForFunction(key => document.querySelector('#home-asset-preview')?.dataset.activeQuestion === key, {}, key);
      await delay(1100);
      await page.screenshot({path:path.join(output, 'home-card-' + key + '-' + width + '.png')});
      const issues = await previewGeometry('#home-asset-preview');
      previewIssues.push(...issues.map(issue => width + '/' + key + ': ' + issue));
      const scene = await page.evaluate(() => {
        const card = document.querySelector('#home-asset-preview').getBoundingClientRect();
        const layer = document.querySelector('[class*="featureNarrativeLayer"][data-active="true"]');
        const blocks = [...layer.querySelectorAll('h2, [class*="featureNarrativeCopy"]')].map(el => el.getBoundingClientRect());
        const heading = layer.querySelector('h2');
        const range = document.createRange();
        range.selectNodeContents(heading);
        const lines = [...range.getClientRects()].filter(r => r.width > 0);
        const lineTops = new Set(lines.map(r => Math.round(r.top)));
        const right = document.querySelector('[data-card-side]')?.dataset.cardSide === 'right';
        return {
          fits: blocks.every(r => r.left >= -1 && r.right <= innerWidth + 1),
          separate: blocks.every(r => right ? r.right <= card.left + 1 : r.left >= card.right - 1),
          headingLines: lineTops.size,
        };
      });
      assert.ok(scene.fits, `${key}: narrative must fit the viewport`);
      assert.ok(scene.separate, `${key}: card and narrative must not overlap`);
      assert.ok(scene.headingLines <= 2, `${key}: heading should use at most two lines`);

      const narrativeFits = await page.$eval('[class*="featureNarrativeLayer"][data-active="true"]', element => {
        const rect = element.getBoundingClientRect();
        const stage = element.closest('[class*="storyHeroGrid"]').getBoundingClientRect();
        return rect.top >= stage.top - 2 && rect.bottom <= stage.bottom + 2;
      });
      if (!narrativeFits) previewIssues.push(width + '/' + key + ': Feature explanation escapes the stage');
      await page.click('#home-asset-preview');
      await page.keyboard.press('Enter');
      assert.equal(await page.$('[data-home-preview-dialog]'), null, 'Homepage cards must not open enlarged views');
      assert.equal(await page.$('#home-asset-preview [aria-haspopup="dialog"]'), null, 'Homepage cards must have no open control');
      if (key === 'manage') {
        const wrapped = await page.$$eval('#home-asset-preview [class*="manageTile"] strong, #home-asset-preview [class*="manageTile"] small', elements => elements.filter(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const lines = [...range.getClientRects()].filter(rect => rect.width > 0);
          const tile = element.closest('[class*="manageTile"]').getBoundingClientRect();
          return lines.length !== 1 || lines.some(rect => rect.left < tile.left || rect.right > tile.right);
        }).map(element => element.textContent));
        assert.deepEqual(wrapped, [], 'Manage action titles and descriptions must remain complete on one line');
      }
      if (key === 'attention') {
        const heading = await page.$eval('[class*="featureNarrativeLayer"][data-active="true"] h2', element => {
          const textNodes = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
          const lines = textNodes.flatMap(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].filter(rect => rect.width > 0);
          });
          return { text: textNodes.map(node => node.textContent.trim()), count: lines.length,
            fits: lines.every(rect => rect.left >= 0 && rect.right <= document.documentElement.clientWidth + 1) };
        });
        assert.deepEqual(heading.text, ['Keep maintenance', 'on track.']);
        assert.equal(heading.count, 2, 'Maintenance heading must occupy exactly two lines');
        assert.ok(heading.fits, 'Maintenance heading must fit the visible canvas');
      }
    }
    await fs.writeFile(path.join(output, 'home-card-layout-results.json'), JSON.stringify(previewIssues, null, 2));
  }
  assert.deepEqual(previewIssues, [], 'Homepage cards must fit without clipped text or overlapping valuation sections');
  console.log('PASS five static homepage cards and two-line maintenance heading: desktop and narrow viewport');
  for(const [name,route,auth] of (process.env.CANVAS_INTERACTIONS_ONLY?[]:[['home','/',false],['estimate','/valuation',false],['register','/canvas-validation?page=register',true],['marketplace','/canvas-validation?page=marketplace',true],['fuel','/canvas-validation?page=fuel',true],['account','/canvas-validation?page=account',true]])) {
    signedIn=auth;
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>sessionStorage.clear());
    let reference;
    for(const width of widths) {
      await visit(route,width);
      const actual=await geometry();
      if (name === 'home') await assertHeroFitsViewport();
      assert.ok(Math.abs(actual.scale-Math.min(1.2,width/1440))<.012,`${name}/${width}: automatic scale`);
      assert.ok(Math.abs(actual.width-1440)<.1,`${name}/${width}: logical canvas width`);
      assert.ok(actual.headerFits,`${name}/${width}: header controls overlap or escape the canvas`);
      assert.ok(actual.scroll<=width+1,`${name}/${width}: unexpected horizontal overflow ${actual.scroll}`);
      if(!reference) reference=actual.items;
      assert.equal(actual.items.length,reference.length,`${name}/${width}: composition changed`);
      actual.items.forEach((item,i)=>{
        assert.equal(item.display,reference[i].display,`${name}/${width}: display changed`);
        assert.ok(Math.abs(item.width-reference[i].width)<Math.max(item.rounding/actual.scale,reference[i].width*.015),`${name}/${width}: ${item.selector} width ${item.width} vs ${reference[i].width}`);
        // The story hero deliberately fits the visible viewport so its scroll prompt stays visible.
        // Its exact height is checked separately; all other canvas geometry stays fixed.
        if (item.selector !== '[class*="storyHeroGrid"]') assert.ok(Math.abs(item.height-reference[i].height)<2/actual.scale,`${name}/${width}: ${item.selector} height ${item.height} vs ${reference[i].height}`);
        assert.ok(Math.abs(item.font-reference[i].font)<.02,`${name}/${width}: typography changed`);
      });
      await page.screenshot({path:path.join(output,`${name}-${width}.png`)});
      reports.push({name,width,scale:actual.scale,elements:actual.items.length});
    }
    console.log(`PASS ${name}: ${widths.length} widths`);
  }
  // Height controls the visible story hero, without changing other composition.
  await visit('/',1366,768);const tall=await geometry();await page.setViewport({width:1366,height:600});
  // Wait for the visual viewport resize event and React layout effect to settle.
  // A fixed 150ms delay intermittently measured the previous viewport height.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-website-canvas]');
    const hero = canvas?.querySelector('[class*="storyHeroGrid"]');
    if (!hero) return false;
    const scale = Number(canvas.dataset.websiteScale);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Math.abs(hero.getBoundingClientRect().height / scale - (Math.min(900, innerHeight / scale) - 5.75 * rem)) < 2;
  }, { timeout: 5000 });
  const short=await geometry();
  await assertHeroFitsViewport();
  assert.equal(tall.scale,short.scale);
  const withoutHeroHeight = items => items.map(item => item.selector === '[class*="storyHeroGrid"]' ? {...item, height: 0} : item);
  assert.deepEqual(withoutHeroHeight(tall.items),withoutHeroHeight(short.items));
  // Autoplay may have advanced before visit() pauses it. Scrolling is absolute:
  // 68.75% of the eight-stage track selects Manage (index 5); the top selects Brand.
  // Do not use the incidental paused autoplay frame as the return-to-top target.
  await page.evaluate(()=>{const section=document.querySelector('section[data-story-step]'),sticky=section.querySelector('[class*="heroSticky"]'),scale=Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);window.scrollTo({top:section.getBoundingClientRect().top+scrollY+Math.min(section.getBoundingClientRect().height-sticky.getBoundingClientRect().height,document.documentElement.scrollHeight-innerHeight-(section.getBoundingClientRect().top+scrollY-parseFloat(getComputedStyle(sticky).top)*scale))*(5.5/8)-parseFloat(getComputedStyle(sticky).top)*scale,behavior:'instant'})});
  await page.waitForFunction(()=>document.querySelector('section[data-story-step]')?.dataset.storyStep==='manage',{timeout:10000});
  await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));
  await page.waitForFunction(()=>document.querySelector('section[data-story-step]')?.dataset.storyStep==='brand',{timeout:10000});
  console.log('PASS story scroll: Manage at 68.75%, Brand at the top');
  // Header actions, notifications, Manage and the footer use real components.
  signedIn=true;await page.evaluate(()=>sessionStorage.clear());
  // Compare visible panel borders, including the nested white valuation and chooser cards.
  for (const viewport of [1440, 1920, 768]) {
    let reference;
    const panels = [
      ['shared-assets', '[class*="titlePanel"] > div'],
      ['workspace', '[data-workspace-page] > div'],
      ['value-asset', '#valuation-wizard-card'],
      ['cost-choices', '[class*="entryCard"]'],
      ['advert-studio', '[class*="entryCard"]'],
    ];
    for (const [view, selector] of panels) {
      await visit('/canvas-validation?page=' + view, viewport);
      await page.waitForSelector(selector, {visible:true});
      const edges = await page.$eval(selector, panel => {
        const canvas = panel.closest('[data-website-canvas]');
        const scale = Number(canvas.dataset.websiteScale);
        const rect = panel.getBoundingClientRect();
        const origin = canvas.getBoundingClientRect().left;
        return [(rect.left - origin) / scale, (rect.right - origin) / scale];
      });
      if (!reference) reference = edges;
      assert.ok(edges.every((edge, i) => Math.abs(edge - reference[i]) <= 1),
        `${view} panel at ${viewport}px: ${edges} vs Shared Assets ${reference}`);
    }
  }
  await visit('/canvas-validation?page=cost-ledger',1920,870);
  await page.click('button[data-tooltip="Download your cost records."]');
  await page.click('[data-download-option]');
  const costPicker = '[role="dialog"][data-cost-picker]';
  await page.waitForSelector(costPicker);
  for (const width of [1920, 430]) {
    await page.setViewport({width, height:870});
    await page.waitForFunction(selector => {
      const dialog = document.querySelector(selector);
      const bounds = dialog.getBoundingClientRect();
      const scale = Number(dialog.closest('[data-website-canvas]').dataset.websiteScale);
      const grid = dialog.querySelector('[data-category]').parentElement;
      return bounds.width / scale > 1000 && bounds.left >= -1 && bounds.right <= innerWidth + 1
        && dialog.scrollWidth <= dialog.clientWidth + 1 && getComputedStyle(grid).gridTemplateColumns.split(' ').length === 4;
    }, {timeout:5000}, costPicker);
  }
  await page.click(costPicker + ' [data-category="repair"]');
  await page.click(costPicker + ' [data-download-primary]');
  await page.waitForSelector('[aria-label="Report format"]');
  console.log('PASS Cost Ledger download opens the full category grid on the website canvas');
  await visit('/canvas-validation?page=account',768);
  await page.click('[aria-label="Open manage menu"]');await page.waitForSelector('[class*="accountPopover"]');
  assert.ok(await page.$('#header-account-menu a[href="/asset-register"]'));
  assert.equal(await page.$('#header-account-menu a[href="/shared-enquiries"]'), null);
  await page.screenshot({path:path.join(output,'manage-768.png')});await page.click('[aria-label="Open manage menu"]');
  await page.click('[aria-label^="Notifications"]');await page.waitForSelector('[aria-label="Close notifications"]');
  assert.equal(await page.$eval('[aria-label="Close notifications"]',e=>Boolean(e.closest('#aim4price-website-overlays'))),true);
  await page.screenshot({path:path.join(output,'notifications-768.png')});await page.click('[aria-label="Close notifications"]');
  await page.$eval('[aria-label="Open footer"]',e=>e.click());await delay(500);await page.$eval('footer',e=>e.scrollIntoView({block:'end',behavior:'instant'}));await page.screenshot({path:path.join(output,'footer-open-768.png')});const footerOpen=await page.$eval('footer',e=>e.getBoundingClientRect().height);
  await page.$eval('[aria-label="Collapse footer"]',e=>e.click());await delay(500);assert.ok(footerOpen>await page.$eval('footer',e=>e.getBoundingClientRect().height));
  // Initially open portal, anchor geometry, custom account select, manual sizing.
  await visit('/canvas-validation',768);
  await page.waitForSelector('#canvas-test-dropdown');
  async function dropdownGeometry() {
    await page.waitForFunction(()=>document.querySelector('#canvas-test-dropdown')?.style.visibility==='visible');
    return page.evaluate(()=>{
      const anchor=document.querySelector('[aria-controls="canvas-test-dropdown"]').getBoundingClientRect(),menu=document.querySelector('#canvas-test-dropdown'),rect=menu.getBoundingClientRect();
      return {gap:rect.top-anchor.bottom,left:rect.left-anchor.left,width:rect.width-anchor.width,scale:Number(document.querySelector('[data-website-canvas]').dataset.websiteScale),scrollX:window.scrollX,bodyScrollLeft:document.body.scrollLeft,inRoot:!!menu.closest('#aim4price-website-overlays')};
    });
  }
  for(let i=0;i<3;i++) {const g=await dropdownGeometry();assert.ok(g.inRoot);assert.ok(Math.abs(g.left)<1);assert.ok(Math.abs(g.width)<1);assert.ok(Math.abs(g.gap-8*g.scale)<1);await page.click('[aria-label="Zoom in"]');await page.click('[aria-label="Close page size"]');await page.evaluate(()=>window.scrollTo({left:0,top:0,behavior:'instant'}));await delay(150);}
  await page.reload({waitUntil:'networkidle2'});
  // A fresh visit drops the manual override and fits the current screen.
  // The reserved scrollbar gutter reduces the usable canvas width below outerWidth.
  // Check Auto against the actual page box, rather than assuming all 768 pixels are available.
  await page.waitForFunction(()=>document.querySelector('[data-site-workspace-zoom-controls]')?.getAttribute('data-zoom-preference')==='auto' && Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===document.documentElement.getBoundingClientRect().width/1440,{timeout:15000});
  const resetGeometry=await page.evaluate(()=>({scale:Number(document.querySelector('[data-website-canvas]').dataset.websiteScale),width:document.documentElement.getBoundingClientRect().width}));
  assert.equal(resetGeometry.scale,resetGeometry.width/1440);
  await page.click('[aria-controls="canvas-test-dropdown"]');
  await page.click('[aria-haspopup="listbox"]:not([aria-controls="canvas-test-dropdown"])');
  await page.waitForSelector('[role="option"]');await page.$$eval('[role="option"]',els=>els.find(e=>e.textContent.includes('Second option')).click());
  assert.ok(await page.$eval('[aria-haspopup="listbox"]:not([aria-controls="canvas-test-dropdown"])',e=>e.textContent.includes('Second option')));
  await page.click('[data-site-workspace-zoom-controls] button:nth-child(2)');
  assert.equal(await page.$eval('[data-site-workspace-zoom-controls]',e=>e.dataset.zoomPreference),'auto');
  // A real Asset Register dialog stays scaled and reachable at both extremes.
  await visit('/canvas-validation?page=register',430,600);
  const firstChoice = 'button[data-entry="one"]';
  async function openAssetChoice(entry) {
    if (entry) {
      await page.click('button[data-entry="' + entry + '"]');
    } else {
      await page.$eval('button[data-tooltip="Add assets to your register."]', button => button.click());
    }
    const destination = '[role="dialog"]';
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="dialog"]')).some(dialog=>dialog.textContent.includes('Choose asset register')));
    const registers = `${destination} [aria-label="Available asset registers"]`;
    await page.waitForSelector(registers);
    assert.ok(await page.$(`${destination} input[aria-label="Search asset registers"]`));
    assert.ok(await page.$$eval(`${destination} button`, elements=>elements.some(element=>element.textContent.includes('Add Register'))));
    assert.equal(await page.$$eval(`${destination} button`, elements=>elements.find(element=>element.textContent.trim()==='Continue')?.disabled),true,'Continue stays disabled until a register is selected');
    await page.$$eval(`${registers} button`, elements=>{
      const register=elements.find(element=>element.textContent.includes('Test farm'));
      if(!register) throw new Error('Fixture Asset Register is missing from destination cards');
      register.click();
    });
    assert.equal(await page.$('[aria-labelledby="add-asset-choice-title"]'),null,'Selecting a register waits for confirmation');
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="dialog"] button')).some(button=>button.textContent.trim()==='Continue'&&!button.disabled));
    assert.ok(await page.$eval(`${registers} button[aria-pressed="true"]`,element=>element.textContent.includes('Test farm')),'The chosen register is visibly selected');
    await page.$$eval(`${destination} button`,elements=>elements.find(element=>element.textContent.trim()==='Continue').click());
    await page.waitForSelector('[aria-labelledby="add-asset-choice-title"]');
    assert.equal(await page.$(registers),null,'Continuing with the selected register closes the picker and opens Add Asset options');
  }
  await page.waitForSelector(firstChoice, {visible:true});
  assert.equal(await page.$eval(firstChoice, button => button.closest('section')?.querySelector('h2')?.textContent), 'Start here');
  await page.focus(firstChoice);
  await page.keyboard.press('Enter');
  const registerSearch = '[role="dialog"] input[aria-label="Search asset registers"]';
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, registerSearch);
  await page.keyboard.press('Escape');
  await page.waitForSelector(registerSearch, {hidden:true});
  assert.ok(await page.$eval(firstChoice, button => document.activeElement === button), 'Closing the picker returns focus to the onboarding choice');
  for (const [entry, title] of [['one','Add 1 asset'], ['edit','Add in a sheet'], ['file','Import assets']]) {
    await openAssetChoice(entry);
    assert.equal(await page.$eval('#add-asset-choice-title', el => el.textContent), title);
    await page.click('[aria-label="Close add asset options"]');
  }
  await openAssetChoice();
  assert.equal(await page.$eval('#add-asset-choice-title', el => el.textContent), 'Add assets');
  assert.equal(await page.$eval('[aria-labelledby="add-asset-choice-title"]',e=>Boolean(e.closest('[data-website-canvas]'))),true);
  const autoModalWidth=await page.$eval('[aria-labelledby="add-asset-choice-title"]',e=>parseFloat(getComputedStyle(e).width));
  await page.screenshot({path:path.join(output,'register-modal-auto-430.png')});
  // Long import mappings must scroll independently of their footer.
  await page.setViewport({width:1745,height:776});
  await checkAssetImportLayout(page);
  await page.click('[aria-label="Close add asset options"]');
  // A forty-row sheet adds pagination at the short desktop height where it used to overlap Back.
  await openAssetChoice();
  const assetDialog = '[aria-labelledby="add-asset-choice-title"]';
  await page.click(assetDialog + ' [data-tone="green"]');
  await page.waitForFunction(() => document.querySelector('#add-asset-choice-title')?.textContent === 'Add multiple assets');
  await page.click(assetDialog + ' [data-tone="green"]');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Asset name row 1');
  assert.ok(await page.$eval(assetDialog + ' footer button[class*="primary"]', b => b.disabled));
  assert.match(await page.$eval(assetDialog + ' [role="status"]', node => node.textContent), /paste rows from Excel/);
  assert.ok(await page.$eval(assetDialog + ' [data-sheet-scroll]', grid => {
    const name = grid.querySelector('thead [data-name-column]');
    const left = name.getBoundingClientRect().left;
    grid.scrollLeft = 450;
    const pinned = grid.scrollLeft > 300 && Math.abs(name.getBoundingClientRect().left - left) < 2;
    grid.scrollLeft = 0;
    return pinned;
  }), 'Asset name stays visible while scrolling across the default sheet');
  await page.$eval('input[aria-label="Asset name row 1"]', input => {
    const data = new DataTransfer();
    data.setData('text/plain', Array.from({length:40}, (_, i) => 'Pump ' + (i + 1)).join('\n'));
    input.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
  });
  const defaults = await page.$$eval(assetDialog + ' tr[data-row="0"] input[data-field]', cells => cells.map(c => c.dataset.field));
  assert.deepEqual(defaults, ['title','category','make','model','year','serial','condition','usage','unit','value','replacement']);
  const pager = assetDialog + ' footer nav[aria-label="Sheet pages"]';
  await page.waitForSelector(pager);
  const selectAllRows = assetDialog + ' input[aria-label="Select all rows"]';
  const editRow = assetDialog + ' button[aria-label="Edit row 1"]';
  await page.click(assetDialog + ' label:has(input[aria-label="Select row 1"])');
  assert.ok(await page.$eval(selectAllRows, input => input.indeterminate));
  await page.click(editRow);
  await page.waitForSelector('dialog[open] #asset-sheet-tool-title');
  assert.equal(await page.$eval('#asset-sheet-tool-title', el => el.textContent), 'Edit row 1');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[open] #asset-sheet-tool-title', {hidden: true});
  assert.ok(await page.$eval(editRow, button => document.activeElement === button));
  assert.equal(await page.$eval(assetDialog + ' [role="status"]', el => el.textContent), '1 selected');
  await page.focus(selectAllRows);
  await page.keyboard.press('Space');
  assert.equal(await page.$eval(assetDialog + ' [role="status"]', el => el.textContent), '40 selected');
  await page.keyboard.press('Space');
  assert.ok(await page.$eval(selectAllRows, input => !input.checked && !input.indeterminate));
  for (const [button, firstRow] of [['Next', 21], ['Previous', 1]]) {
    const footer = await page.$eval(assetDialog + ' footer', element => {
      const buttons = Array.from(element.querySelectorAll('button'));
      const overlap = buttons.some((a, i) => buttons.slice(i + 1).some(b => {
        const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        return Math.min(x.right, y.right) > Math.max(x.left, y.left) && Math.min(x.bottom, y.bottom) > Math.max(x.top, y.top);
      }));
      return {overlap, reachable: buttons.filter(b => !b.disabled).every(b => {
        const r = b.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === b;
      }), labels: buttons.map(b => b.textContent.trim())};
    });
    assert.deepEqual(footer.labels, ['Previous','Next','Review 40 assets']);
    assert.ok(footer.reachable && !footer.overlap, 'Every sheet footer action has its own hit target');
    await page.click(pager + (button === 'Next' ? ' button:last-child' : ' button:first-child'));
    await page.waitForSelector(`input[aria-label="Asset name row ${firstRow}"]`);
  }
  // The widest name and the invalid year are outside the first page of this sheet.
  const nameGrip = assetDialog + ' [aria-label="Resize Asset name column"]';
  await page.click(pager + ' button:last-child');
  await page.waitForSelector('input[aria-label="Asset name row 40"]');
  await page.type('input[aria-label="Asset name row 40"]', ' with high-pressure irrigation pump and control panel'.repeat(3));
  await page.type('input[aria-label="Year row 39"]', 'bad');
  await page.click(pager + ' button:first-child');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  await page.click(nameGrip, {clickCount: 2});
  const fittedWidth = await page.$eval(nameGrip, e => Number(e.getAttribute('aria-valuenow')));
  assert.ok(fittedWidth > 640, 'Fit includes the long name on the second page');
  await page.focus(nameGrip);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.$eval(nameGrip, e => Number(e.getAttribute('aria-valuenow'))), fittedWidth + 12);
  await page.click(assetDialog + ' footer button[class*="primary"]');
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="Year row 39"]');
    if (!input || document.activeElement !== input) return false;
    const r = input.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === input;
  });
  await page.setViewport({width:430,height:600});
  async function openSheetTool(label) {
    await page.$$eval(assetDialog + ' [aria-label="Sheet tools"] button', (buttons, name) =>
      buttons.find(b => b.textContent.trim() === name).click(), label);
    await page.waitForSelector('dialog[open]');
  }
  async function openColumnAction(label) {
    await openSheetTool('Columns');
    await page.$$eval('dialog[open] button', (buttons, name) =>
      buttons.find(b => b.textContent.trim() === name).click(), label);
  }
  await openColumnAction('Reorder columns');
  assert.equal(await page.$$eval('dialog[open] [aria-label="Move Brand left"]', buttons => buttons.length), 1);
  await page.click('button[aria-label="Move Brand left"]');
  await page.click('dialog[open] footer button:last-child');
  assert.deepEqual(await page.$$eval('tr[data-row="38"] input[data-field]', cells => cells.slice(0,3).map(c => c.dataset.field)), ['title','make','category']);
  await openColumnAction('Add column');
  await page.waitForSelector('dialog[open] [data-detail="note"]');
  await page.click('dialog[open] [data-detail="note"]');
  await page.click('dialog[open] footer button:last-child');
  await page.type('input[aria-label="Replacement price row 39"]', '115000');
  const vat = assetDialog + ' [aria-label="VAT on sheet values"]';
  assert.equal(await page.$(vat + ' button[aria-pressed="true"]'), null);
  await page.click(vat + ' [data-vat-field="all"] button:last-child');
  await page.type('input[aria-label="Current value row 39"]', '50000');
  await page.click(vat + ' button[class*="vatMode"]');
  await page.click(vat + ' [data-vat-field="value"] button:first-child');
  await openColumnAction('Add column');
  await page.click('dialog[open] [data-detail="custom"]');
  await page.type('dialog[open] [aria-label="Custom field name"]', 'Insurance reference');
  await page.click('dialog[open] footer button:last-child');
  const customCell = 'input[aria-label="Insurance reference row 39"]';
  await page.waitForSelector(customCell);
  await page.type(customCell, '000129');
  async function toggleReference() {
    await openSheetTool('Columns');
    const field = 'dialog[open] input[aria-label="Insurance reference"]';
    const next = 'dialog[open] [aria-label="Column pages"] button:last-child';
    while (!await page.$(field)) {
      assert.ok(await page.$eval(next, button => !button.disabled), 'Custom column is available in Manage columns');
      await page.click(next);
    }
    await page.click(field);
  }
  await toggleReference();
  await page.click('dialog[open] footer button:last-child');
  assert.equal(await page.$(customCell), null);
  await toggleReference();
  await page.click('dialog[open] footer button:last-child');
  assert.equal(await page.$eval(customCell, cell => cell.value), '000129');
  const badYear = 'input[aria-label="Year row 39"]';
  await page.focus(badYear);
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.click(assetDialog + ' footer button[class*="primary"]');
  await page.waitForSelector('[aria-label="Assets to add"]');
  await page.click('[aria-label="Review pages"] button:last-child');
  const reviewed = await page.$eval('[aria-label="Assets to add"] tbody tr:nth-child(19)', tr => tr.textContent.replace(/[^a-zA-Z0-9]/g,''));
  assert.match(reviewed, /50000excludingVAT/);
  assert.match(reviewed, /115000includingVATR100000excludingVATtosave/);
  await page.click('[aria-label="Close add asset options"]');
  // Set the intended 150% scenario directly; repeated steps depend on the
  // current automatic scale and no longer stop at the former 150% maximum.
  await page.$eval('[aria-label="Zoom in"]',e=>e.click());
  await page.waitForSelector('#website-zoom-slider', {visible:true});
  await page.$eval('#website-zoom-slider',e=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'150');
    e.dispatchEvent(new Event('input',{bubbles:true}));
    e.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]').dataset.websiteScale)===1.5);
  await page.$eval('[aria-label="Close page size"]',e=>e.click());
  await openAssetChoice();
  const safety=await page.$eval('[aria-labelledby="add-asset-choice-title"]',dialog=>{
    const overlay=dialog.closest('[data-website-overlay]'),r=dialog.getBoundingClientRect();
    overlay.scrollTo({left:overlay.scrollWidth,top:overlay.scrollHeight,behavior:'instant'});
    const backdrop=overlay.querySelector(':scope > [data-website-overlay]:empty').getBoundingClientRect();
    return {backdropLeft:backdrop.left,backdropRight:backdrop.right,viewportWidth:document.documentElement.getBoundingClientRect().width,logicalWidth:parseFloat(getComputedStyle(dialog).width),top:r.top,left:r.left,scrollable:overlay.scrollWidth>=overlay.clientWidth,bodyOwnsScroll:document.body.scrollLeft>0};
  });
  assert.ok(safety.top>=-1 && safety.left>=-1,'enlarged dialog starts in reachable scroll space');
  assert.ok(Math.abs(safety.logicalWidth-autoModalWidth)<.1,'manual sizing preserves the canonical modal width');
  assert.ok(Math.abs(safety.backdropLeft)<1 && safety.backdropRight>=safety.viewportWidth-1,'backdrop covers the viewport while the modal scrolls');
  assert.ok(safety.scrollable);assert.equal(safety.bodyOwnsScroll,false);
  await page.screenshot({path:path.join(output,'register-modal-manual-430.png')});
  await page.$eval('[aria-label="Close add asset options"]',e=>e.click());
  await page.$eval('[data-site-workspace-zoom-controls] button:nth-child(2)',e=>e.click());
  await visit('/canvas-validation',768);
  // Browser zoom changes CSS viewport width while unzoomed outerWidth is stable.
  const before=await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale));
  await page.evaluate(()=>sessionStorage.setItem('canvas-test-unzoomed-width',String(innerWidth)));
  await page.setViewport({width:512,height:600,deviceScaleFactor:1.5});await delay(150);
  assert.equal(await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale)),before);
  console.log('PASS height, portals, anchored menus, manual sizing/fresh-visit Auto, footer, Manage, notifications, browser-zoom geometry');
  // Website surfaces must reach the screen edges without widening their content.
  for (const requestedScale of [.91, .5]) {
    await page.setViewport({width:1920,height:1080,deviceScaleFactor:1});
    await page.goto(url+'/valuation',{waitUntil:'networkidle2',timeout:120000});
    // Network idle can precede hydration of the page-size controls.
    await page.waitForSelector('[aria-label="Zoom in"]', {visible:true});
    await page.click('[aria-label="Zoom in"]');
    await page.waitForSelector('#website-zoom-slider', {visible:true});
    await page.$eval('#website-zoom-slider',(e,scale)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,String(scale*100));e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},requestedScale);
    await page.click('[aria-label="Close page size"]');
    await page.waitForFunction(scale=>Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===scale,{},requestedScale);
    const surfaces=await page.evaluate(()=>{
      const header=document.querySelector('header:has(a[aria-label="Go to Aim4price home"])');
      const rect=header.getBoundingClientRect(),style=getComputedStyle(header.closest('main'));
      return {left:rect.left,right:rect.right,viewport:document.documentElement.getBoundingClientRect().width,image:style.backgroundImage,color:style.backgroundColor};
    });
    assert.ok(Math.abs(surfaces.left)<2&&Math.abs(surfaces.right-surfaces.viewport)<2,`header reaches both viewport edges: ${JSON.stringify(surfaces)}`);
    assert.equal(surfaces.image,'none','Estimate uses shared pattern');
    assert.equal(surfaces.color,'rgba(0, 0, 0, 0)');
    await page.$eval('[aria-label="Open footer"]',e=>e.click());await delay(850);
    const footerSurfaces=await page.$$eval('footer [class*="footerPanel"],footer [class*="footerDock"]',elements=>elements.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,viewport:document.documentElement.getBoundingClientRect().width}}));
    assert.equal(footerSurfaces.length,2);
    for(const surface of footerSurfaces)assert.ok(Math.abs(surface.left)<2&&Math.abs(surface.right-surface.viewport)<2,`footer panel and dock reach both viewport edges: ${JSON.stringify(surface)}`);
    await page.$eval('footer',e=>e.scrollIntoView({block:'end',behavior:'instant'}));
    await page.screenshot({path:path.join(output,`footer-full-width-${requestedScale}.png`)});
  }
  console.log('PASS Estimate shared background and full-width header/footer at 91% and 50%');
  // Native apps keep their own mobile viewport, DOM host and shared styles.
  for(const route of ['/owner-app/login','/dealer/login','/field-manager/login']) {
    const snapshots=[];
    for(const base of [url,...(process.env.CANVAS_BASELINE_URL?[process.env.CANVAS_BASELINE_URL]:[])]) {
      await page.setViewport({width:430,height:900,isMobile:true,hasTouch:true,deviceScaleFactor:1});
      await page.goto(base+route,{waitUntil:'networkidle2',timeout:120000});await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.$('[data-website-canvas]'),null,`${route} excluded`);
      assert.equal(await page.$('#aim4price-website-overlays'),null,`${route} native portal host`);
      snapshots.push(await page.evaluate(()=>({viewport:document.querySelector('meta[name="viewport"]').content,cssVariable:getComputedStyle(document.body).getPropertyValue('--website-design-width'),items:[...document.querySelectorAll('h1,input,button')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,text:e.textContent,width:r.width,height:r.height,x:r.x,y:r.y,font:s.fontSize}})})));
      await page.screenshot({path:path.join(output,`${route.split('/')[1]}-${base===url?'current':'baseline'}.png`)});
    }
    assert.equal(snapshots[0].cssVariable,'');assert.match(snapshots[0].viewport,/width=device-width/);
    if(snapshots.length===2) assert.deepEqual(snapshots[0],snapshots[1],`${route}: native geometry differs from baseline`);
    console.log(`PASS ${route}: native mobile${snapshots.length===2?' baseline parity':''}`);
  }
  assert.deepEqual(errors,[],'browser runtime errors');
  if(reports.length) await fs.writeFile(path.join(output,'results.json'),JSON.stringify(reports,null,2));
  await page.close();
}
async function main() {
  await fs.mkdir(output,{recursive:true});
  const external=process.env.CANVAS_TEST_URL;let server,browser;const fixture=path.join(root,'app/canvas-validation');
  try {
    if(!external) {
      await fs.mkdir(fixture);await fs.copyFile(path.join(root,'tests/fixtures/website-canvas-page.tsx'),path.join(fixture,'page.tsx'));
      server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3030'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'canvas_validation',PGPASSWORD:'local-validation-only',PGDATABASE:'canvas_validation',BETTER_AUTH_SECRET:'canvas-local-validation-secret-not-for-production'},stdio:['ignore','pipe','pipe']});
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',data=>{if(data.toString().includes('Ready')){clearTimeout(timer);resolve()}});server.stderr.on('data',data=>process.stderr.write(data));server.once('exit',code=>{clearTimeout(timer);reject(Error(`Next exited ${code}`))})});
    }
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:process.env.CANVAS_BROWSER_PATH?['--no-sandbox','--disable-dev-shm-usage']:chromium.args,headless:true,pipe:!process.env.CANVAS_BROWSER_PATH});
    await check(browser,external||'http://127.0.0.1:3030');
  } finally {
    if(browser) await browser.close();
    if(server) {
      // Remove only the files this runner owns, before stopping Next's worker.
      for(const file of [path.join(fixture,'page.tsx'),path.join(root,'.next/types/app/canvas-validation/page.ts')]) {
        await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error});
      }
      await fs.rmdir(fixture).catch(error=>{if(error.code!=='ENOENT')throw error});
      server.kill();
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
