/* Exercise the real register dialogs, including tracking at the user’s 106% page size. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const {siteContext} = require('../tests/helpers/load-ts.cjs')('lib/asset-site.ts');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/compact-details-validation');
const output = process.env.REPORT_OUTPUT_DIR || path.join(root, '.next/compact-details-validation');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const assets = Array.from({ length: 25 }, (_, i) => ({
  id: String(i + 1), userId: 'test', registerId: null, title: `Vehicle ${String(i + 1).padStart(2, '0')}`,
  meta: 'Year Model: 2023 · Usage: 115 739 km · Condition: Good',
  serialNumber: `SKB ${i + 1}`, categoryLabel: 'Bakkies / LDVs',
  selectedMethod: 'basic', yearModel: 2023, usage: 115739, hours: 115739,
  usageMetric: 'km', usageReading: 115739, condition: 'Good', value: 300000,
  selectedValueExVat: 300000, replacementPriceExVat: 500000,
  kind: 'vehicle', specsJson: {}, brandName: 'Toyota', modelName: 'Hilux',
  assetTypeLabel: 'Bakkies / LDVs', equipmentFamilyKey: '', equipmentFamilyLabel: '',
  fuelType: 'diesel', canReceiveFuel: true, isActive: true, workUseExcluded: false,
  lastKnownLat:-33.96,lastKnownLng:22.46,lastKnownLocationText:'George',photos: [], documents: [], maintenanceStatuses: [], publicAssetCode: '', plateLabel: '',
  isLicensed: true, licenseRegistrationNumber: 'CAW 35092',
  note: '', createdAtIso: '2026-09-01T00:00:00Z', updatedAtIso: '2026-09-01T00:00:00Z',
}));

async function readActionLayout(page, dialog, choices) {
  const selector = dialog + ' ' + choices;
  await page.waitForSelector(selector, {visible: true});
  const rows = await page.$$eval(selector, elements => elements.map(button => {
    const icon = button.querySelector(':scope > svg');
    const title = button.querySelector(':scope > span > strong');
    const description = button.querySelector(':scope > span > small');
    const font = node => {
      const s = getComputedStyle(node);
      return [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight];
    };
    const s = getComputedStyle(button);
    return {
      label: title.textContent,
      font: [font(title), font(description)],
      dimensions: [s.paddingLeft, s.columnGap, s.minHeight, getComputedStyle(icon).width, getComputedStyle(icon).height, getComputedStyle(icon).paddingLeft],
      offset: (title.getBoundingClientRect().left - button.getBoundingClientRect().left) * button.offsetWidth / button.getBoundingClientRect().width,
      fits: [button, title, description].every(node => node.scrollWidth <= node.clientWidth + 1),
    };
  }));
  return rows;
}

async function checkUpdateMenuText(page, width, choices = '[data-asset-update-section]', expectedColumns = 2) {
  const layout = await page.$eval('[role="dialog"][aria-label="Update asset"]', (dialog, choices) => {
    const buttons = [...dialog.querySelectorAll(choices)];
    const labels = buttons.flatMap(button => [...button.querySelectorAll('strong, small')]);
    const singleLine = label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const rects = [...range.getClientRects()].filter(rect => rect.width > 0);
      const bounds = label.getBoundingClientRect();
      return rects.length === 1 && rects[0].right <= bounds.right + 1;
    };
    return {
      widthRem: parseFloat(getComputedStyle(dialog).width) / parseFloat(getComputedStyle(document.documentElement).fontSize),
      columns: getComputedStyle(buttons[0].parentElement).gridTemplateColumns.split(' ').length,
      rows: new Set(buttons.map(button => button.offsetTop)).size,
      choices: buttons.length,
      wrapped: labels.filter(label => !singleLine(label)).map(label => label.textContent),
      overflow: dialog.scrollWidth - dialog.clientWidth,
    };
  }, choices);
  assert.deepEqual(layout.wrapped, [], width + 'px Update asset titles and captions fit on one line');
  assert.ok(layout.overflow <= 1, width + 'px Update asset fits horizontally');
  if (width === 1920) {
    assert.ok(layout.widthRem > 72, 'Update menu is wider than the 72rem editor');
    assert.equal(layout.columns, expectedColumns, 'Menu column count at 106%');
    assert.equal(layout.rows, Math.ceil(layout.choices / expectedColumns), 'Menu row count at 106%');
  }
}

const paperworkProgress = '[role="progressbar"][aria-label="Paperwork progress"]';
const detailsProgress = '[role="progressbar"][aria-label="Asset details progress"]';

async function checkProgress(page, current, reviewed, count = 5, selector = detailsProgress) {
  const state = await page.$eval(selector, element => {
    const lines = [...element.children];
    const widths = lines.map(line => line.getBoundingClientRect().width);
    return {
      position: Number(element.getAttribute('aria-valuenow')),
      count: lines.length,
      current: lines.flatMap((line, index) => line.hasAttribute('data-current') ? [index] : []),
      reviewed: lines.flatMap((line, index) => line.hasAttribute('data-reviewed') ? [index] : []),
      fits: Math.min(...widths) > 0 && Math.max(...widths) - Math.min(...widths) < 1
        && element.scrollWidth <= element.clientWidth + 1,
      text: element.textContent.trim(),
    };
  });
  assert.deepEqual(state, {position: current + 1, count, current: [current], reviewed, fits: true, text: ''});
}

async function openSectionTile(page, topic, section='finance') {
  const board = '[data-'+section+'-overview]';
  const tile = '[data-'+section+'-section="'+topic+'"]';
  await page.waitForSelector(board);
  await page.waitForSelector(tile+':enabled');
  await page.click(tile);
}

async function returnToOverview(page, section='finance') {
  const overview='[data-'+section+'-overview]';
  await page.waitForFunction(board=>document.querySelector(board) || document.querySelector('[data-paperwork-save]:enabled'),{},overview);
  if (!await page.$(overview)) await page.click('[data-paperwork-save]:enabled');
  await page.waitForSelector(overview);
  assert.equal(await page.$('[data-paperwork-overview-back]'),null);

}

async function checkRegisterActionDialogs(page, width) {
  const manage = '[aria-labelledby="asset-manage-title"]';
  const rows = await readActionLayout(page, manage, '[data-manage-actions] > :is(button,a)');
  for (const [action, title, choices, close] of [
    ['suggestValue', 'asset-pricing-title', '[data-manage-action]', 'Close pricing options'],
    ['addMaintenance', 'owner-command-choice-title', '[data-manage-action]', 'Close maintenance choices'],
    ['reports', 'asset-report-title', '[data-download-option]', 'Close report options'],
  ]) {
    await page.$eval(manage + ' [data-manage-action="' + action + '"]', e => e.click());
    rows.push(...await readActionLayout(page, '[aria-labelledby="' + title + '"]', choices));
    await page.$eval('[aria-label="' + close + '"]', e => e.click());
  }
  await page.$eval(manage + ' [data-manage-action="details"]',e=>e.click());
  rows.push(...await readActionLayout(page, '[role="dialog"][aria-label="Update asset"]', '[data-asset-update-section]'));
  await page.$eval('[data-asset-update-section="3"]', button => button.click());
  await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some(status =>
    status.textContent.includes('Opening paperwork') && status.querySelector('i')?.getBoundingClientRect().width > 0));
  const paperworkChoices = '[data-asset-paperwork] [data-manage-action]';
  const paperwork = await readActionLayout(page, '[role="dialog"][aria-label="Update asset"]', paperworkChoices);
  assert.deepEqual(paperwork.map(row => row.label), ['Finance', 'Insurance', 'Licence', 'Accounting']);
  assert.equal(await page.$eval(paperworkChoices + '[data-manage-action="license"] small', node => node.textContent), 'Licensed · CAW 35092');
  await checkUpdateMenuText(page, width, paperworkChoices, 2);
  rows.push(...paperwork);
  let referenceType;
  async function checkPaperworkLabels() {
    const labels = await page.$$eval('[data-asset-paperwork] fieldset > :is(label, div) > :is(span, label[for]):first-child', elements =>
      elements.filter(el => el.getBoundingClientRect().width).map(el => {
        const css = getComputedStyle(el);
        return {text: el.textContent.trim(), type: [css.fontFamily, css.fontSize, css.fontStyle, css.fontWeight,
          css.lineHeight, css.letterSpacing, css.textTransform, css.color]};
      }));
    for (const label of labels) {
      referenceType ??= label.type;
      assert.deepEqual(label.type, referenceType, width + 'px paperwork label: ' + label.text);
    }
    return labels.map(label => label.text);
  }
  const colours = new Map();
  async function checkPaperworkCards(selector) {
    const cards = await page.$$eval(selector, buttons => buttons.map(button => {
      const caption = button.querySelector('small');
      const css = getComputedStyle(button);
      const text = getComputedStyle(caption);
      const grid = getComputedStyle(button.parentElement);
      return { label: button.textContent, state: button.dataset.state, fill: [css.backgroundColor, css.backgroundImage],
        columns: grid.gridTemplateColumns.split(' ').length, height: button.offsetHeight,
        minimum: 5.75 * parseFloat(getComputedStyle(document.documentElement).fontSize),
        singleLine: text.whiteSpace === 'nowrap' && caption.offsetHeight <= parseFloat(text.lineHeight) + 1,
        clipped: caption.scrollWidth > caption.clientWidth + 1,
        fullCaption: (caption.title || button.title) === caption.textContent,
        colour: text.color, foreground: css.color };
    }));
    assert.ok(cards.length > 0);
    for (const card of cards) {
      const context = width + 'px ' + card.label;
      assert.ok(card.height + 1 >= card.minimum, context + ' uses the larger button');
      assert.ok(card.columns <= (width === 430 ? 1 : 2), context + ' has room for its caption');
      assert.ok(card.singleLine, context + ' keeps a single caption line');
      assert.equal(card.colour, card.foreground, context + ' has full contrast');
      if (card.clipped) assert.ok(card.fullCaption, context + ' offers the full caption');
      if (width === 1920) assert.equal(card.clipped, false, context + ' fits on desktop');
      if (colours.has(card.state)) assert.deepEqual(card.fill, colours.get(card.state), context + ' matches its state');
      else colours.set(card.state, card.fill);
    }
  }
  const overviews = [];
  const cardGeometry = el => {
    const dialog = el.closest('[role="dialog"]').getBoundingClientRect();
    const badge = el.querySelector(':scope > span:first-child');
    const style = getComputedStyle(badge);
    return {width: dialog.width, badge: [style.width, style.height, style.borderWidth, style.borderRadius],
      fits: dialog.left >= -1 && dialog.right <= innerWidth + 1};
  };
  for (const section of ['finance', 'insurance', 'license', 'accounting']) {
    assert.equal(await page.$(paperworkProgress), null, 'Paperwork menu has no progress stripes');
    await page.click(`[data-asset-paperwork] [data-manage-action="${section}"]`);
    const tiles = `[data-${section === 'license' ? 'licence' : section}-overview] button[data-state]`;
    await page.waitForSelector(tiles, {visible: true});
    const overviewNav = tiles.split(' button')[0] + ' nav';
    assert.equal(await page.$(overviewNav),null);
    await checkPaperworkCards(tiles);
    await checkPaperworkScroll(page,'[role="dialog"][aria-label="Update asset"]');
    overviews.push(await page.$eval(tiles, cardGeometry));
    const captions = await page.$$eval(tiles + ' small', elements => elements.map(el => {
      const style = getComputedStyle(el);
      return {
        font: [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight],
        color: style.color, stateColor: getComputedStyle(el.closest('button')).color, opacity: style.opacity,
      };
    }));
    for (const caption of captions) {
      const context = width + 'px ' + section + ' section caption';
      assert.deepEqual(caption.font, paperwork[0].font[1], context + ' matches the Paperwork chooser');
      assert.equal(caption.color, caption.stateColor, context + ' uses the card foreground');
      assert.equal(caption.opacity, '1', context + ' is fully opaque');
    }
    if (section === 'accounting') {
      await openSectionTile(page,'Accounting treatment',section);
      const options='[role=group][aria-label="How is this recorded in your books?"]';
      await page.waitForSelector(options,{visible:true});
      await checkPaperworkCards(options+' button[data-state]');
      const chooser = await page.$eval(options + ' button', cardGeometry);
      for (const overview of overviews) {
        assert.deepEqual(overview.badge, chooser.badge, width + 'px paperwork icons match the accounting chooser');
        assert.ok(overview.fits, width + 'px paperwork dialog fits the viewport');
        if (width === 1920) assert.ok(Math.abs(overview.width - chooser.width) <= 2, 'Paperwork uses the accounting chooser width');
      }
      assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
      await click(page,'Back');
      assert.equal(await page.$(paperworkProgress),null);
      for (const topic of ['Acquisition details','Notes','Documents']) {
        await openSectionTile(page,topic,section);
        await page.waitForSelector('fieldset[aria-label="'+topic+'"]');
        await checkPaperworkLabels();
        await returnToOverview(page,section);
      }
      await click(page,'Done');
      await page.waitForSelector(paperworkChoices);
      continue;
    }
    if (section === 'finance' || section === 'insurance') {
      const status = section==='finance' ? 'Finance status' : 'Insurance status';
      await openSectionTile(page,status,section);
      await page.waitForSelector('[role=group][aria-label="'+status+'"]');
      await checkPaperworkCards('[role=group][aria-label="'+status+'"] button[data-state]');
      await click(page,'Back');
      assert.equal(await page.$(paperworkProgress),null);
      if (section==='insurance') {
        await openSectionTile(page,'Usual location',section);
        assert.ok((await checkPaperworkLabels()).includes('Where is it usually parked?'));
        await returnToOverview(page,section);
        await openSectionTile(page,'Policy details',section);
        assert.ok((await checkPaperworkLabels()).includes('Insurer name'));
        await returnToOverview(page,section);
        await openSectionTile(page,'Documents',section);
        assert.equal(await page.$eval('[data-asset-paperwork] fieldset button',el=>el.textContent),'Browse files');
        await returnToOverview(page,section);
      }
      await click(page,'Done');
      await page.waitForSelector(paperworkChoices);
      continue;
    }
    await openSectionTile(page,'Licence status','licence');
    const options = '[role=group][aria-label="Licence status"]';
    await page.waitForSelector(options);
    await checkPaperworkCards(options+' button[data-state]');
    assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
    assert.ok(await page.$$eval(options+' button',buttons=>buttons.every(el=>el.querySelector('small')?.textContent)));
    await click(page,'Back');
    for (const topic of ['Licence details','Notes','Documents']) {
      await openSectionTile(page,topic,'licence');
      await page.waitForSelector('fieldset[aria-label="'+topic+'"]');
      await checkPaperworkLabels();
      if (topic==='Documents') assert.equal(await page.$eval('fieldset[aria-label="Documents"] button',el=>el.textContent),'Browse files');
      await returnToOverview(page,'licence');
    }
    await click(page,'Done');
    await page.waitForSelector(paperworkChoices, {visible:true});
  }
  assert.equal(new Set(Array.from(colours.values(), fill=>JSON.stringify(fill))).size,colours.size,'Each paperwork state has a distinct fill');
  await page.click('[aria-label="Back to update asset menu"]');
  await page.waitForSelector('[data-asset-update-section="2"]');
  const reference = rows.find(row => row.label === 'Manage values');
  for (const row of rows) {
    const message = width + 'px, ' + row.label;
    assert.deepEqual(row.font, reference.font, message + ' type');
    assert.deepEqual(row.dimensions, reference.dimensions, message + ' geometry');
    assert.ok(Math.abs(row.offset - reference.offset) <= 2, message + ' text alignment ' + row.offset + ' vs ' + reference.offset);
    assert.ok(row.fits, message + ' text fits');
  }
  console.log('PASS six register action dialogs at ' + width + 'px');
}

async function checkChangeFooter(page, label) {
  const footer = 'section[role="dialog"] footer:has([data-step-action="primary"])';
  await page.waitForSelector(footer + ' [data-step-action="back"]', {visible: true});
  const buttons = await page.$$eval(footer + ' button', elements => elements.map(el => {
    const rect = el.getBoundingClientRect();
    return {text: el.textContent.trim(), x: rect.x, y: rect.y, right: rect.right, width: rect.width, height: rect.height};
  }));
  assert.deepEqual(buttons.map(b => b.text), ['Back', label]);
  const [back, primary] = buttons;
  assert.ok(Math.abs(back.width - primary.width) <= 1 && Math.abs(back.height - primary.height) <= 1);
  assert.ok(Math.abs(back.y - primary.y) <= 1 && primary.x > back.right && primary.x - back.right < primary.width / 3);
}

async function checkPaperworkScroll(page, selector) {
  const result = await page.$eval(selector, dialog => {
    const box = dialog.getBoundingClientRect();
    const body = dialog.querySelector('[data-asset-choice-list], [class*="pagedBody"]');
    if (!body) return 'Missing scrolling content';
    if (box.top < -2 || box.bottom > innerHeight+2 || box.left < -2 || box.right > innerWidth+2) return 'Dialog outside viewport';
    if (body.scrollWidth > body.clientWidth+2) return 'Horizontal overflow';
    const footer = dialog.lastElementChild;
    const before = footer.getBoundingClientRect().top;
    const limit = body.scrollHeight-body.clientHeight;
    if (limit>2) {
      if (!['scroll','auto'].includes(getComputedStyle(body).overflowY)) return 'Content cannot scroll';
      if (parseFloat(getComputedStyle(body,'::-webkit-scrollbar').width)<16) return 'Scrollbar is too thin';
      body.scrollTop = limit;
      const reached = Math.abs(body.scrollTop-limit)<2;
      body.scrollTop = 0;
      if (!reached || Math.abs(footer.getBoundingClientRect().top-before)>1) return 'Cannot scroll independently to last item';
    }
    return null;
  });
  assert.equal(result,null,selector);
}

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
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '3036'], {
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
    let combined = false;
    let empty = false;
    const registers = [
      {id:'farm',businessName:'Farm equipment',assetCount:25,totalValue:7500000},
      {id:'transport',businessName:'Transport',assetCount:8,totalValue:1200000},
    ];
    const mutations = [];
    const financeWrites = [];
    const financeAnswers = {};
    let insuranceAnswers = {insuranceStatus:'Insured',...siteContext(assets[0],'')};
    let insuranceVersion = '';
    let licenceAnswers = {licenseStatus:'Licensed',licenseRegistrationNumber:assets[0].licenseRegistrationNumber};
    let licenceVersion = '';
    let rejectAccountingSave=false;
    let rejectCoverSave=false;
    let facilityFixture={members:['1','2'],version:'test',balance:'0',day:''};
    const bookHistory = new Map();
    let accountingAnswers = {available:'2026-12-01',treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',disposition:'Held'};
    const {buildFinanceSpecsUpdate} = require('../tests/helpers/load-ts.cjs')('lib/shared-asset-status-input.ts');
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        if(request.method() !== 'GET') mutations.push(request.method()+' '+url.pathname);
        if (request.method() === 'PATCH' && url.pathname === '/api/asset-register/status') {
          const patch = JSON.parse(request.postData());
          financeWrites.push(patch);
          if (patch.facility) {
            if (patch.facility.version!==facilityFixture.version) return request.respond({status:409,body:'{"error":"Facility version changed"}'});
            facilityFixture={...patch.facility,version:facilityFixture.version+'-next'};
          }
          Object.assign(assets[0].specsJson, buildFinanceSpecsUpdate(patch, patch.financeStatus));
          return request.respond({contentType:'application/json',body:JSON.stringify({ok:true,item:assets[0]})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/status') {
          return request.respond({contentType:'application/json',body:JSON.stringify(facilityFixture)});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'accounting') {
          const patch = JSON.parse(request.postData()).answers;
          if (rejectAccountingSave) {
            rejectAccountingSave=false;
            return request.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Unable to save this note. Try again.'})});
          }
          if (patch.treatment && patch.treatment !== accountingAnswers.treatment) accountingAnswers.depreciates='';
          Object.assign(accountingAnswers,patch);
          if (patch.bookDate && patch.carrying) bookHistory.set(patch.bookDate,
            Object.fromEntries(['bookDate','carrying','accumulated','carryingVat','accumulatedVat'].map(key=>[key,patch[key]])));
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:accountingAnswers,version:'updated'})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'license') {
          Object.assign(licenceAnswers,JSON.parse(request.postData()).answers);
          licenceVersion=String(Number(licenceVersion)+1);
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:licenceAnswers,version:licenceVersion})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'insurance') {
          const patch=JSON.parse(request.postData()).answers;
          if (rejectCoverSave && patch.coverTerms) {
            rejectCoverSave=false;
            return request.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Could not save cover terms.'})});
          }
          Object.assign(insuranceAnswers,patch);
          if (patch.insuranceStatus) assets[0].specsJson.insuranceStatus=patch.insuranceStatus;
          insuranceVersion = String(Number(insuranceVersion)+1);
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:insuranceAnswers,version:insuranceVersion})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'finance') {
          const patch = JSON.parse(request.postData()).answers;
          Object.assign(financeAnswers,patch);
          if (patch.released) financeAnswers.pledged = 'No';
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:financeAnswers,version:'updated'})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/1/paperwork') {
          if (url.searchParams.has('bookDate')) return request.respond({contentType:'application/json',
            body:JSON.stringify({figures:bookHistory.get(url.searchParams.get('bookDate')) || null})});
          const answers = {license:licenceAnswers, insurance: insuranceAnswers,
            accounting: accountingAnswers, finance: financeAnswers}[url.searchParams.get('section')];
          return request.respond({contentType: 'application/json', body: JSON.stringify({answers, version:url.searchParams.get('section')==='insurance' ? insuranceVersion : url.searchParams.get('section')==='license' ? licenceVersion : 'test'})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/1/usual-site') {
          return request.respond({contentType:'application/json',body:JSON.stringify(siteContext(assets[0],''))});
        }
        if (url.pathname.endsWith('/tracking') && url.searchParams.get('view') === 'movement') {
          return request.respond({status:200,contentType:'application/json',body:JSON.stringify({confirmed:true,fixedLocation:false,hasTracker:false})});
        }
        const body = url.pathname.endsWith('/tracking') ? (request.method()==='POST' ? {code:'ABCD-EF01-2345-6789',expiresInMinutes:15} : {device:null,assetTitle:assets[0].title}) : {asset:assets[0],ok:true,signedIn:true,user:{id:'test',accountType:'owner'},
          profile:{userId:'test',accountType:'owner',name:'Test owner'},
          items:empty?[]:assets,assets:empty?[]:assets,groups:[],
          register:empty?null:combined?{id:'__combined_asset_registers__',businessName:'Combined'}:registers[0],
          registers:empty?[]:registers};
        return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
      }
      if(request.resourceType()==='media') return request.abort();
      return request.continue();
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window,'outerWidth',{get:()=>innerWidth});
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
    });
    for(const {width,kind} of [{width:1920,kind:'vehicle'},{width:1536,kind:'vehicle'},{width:1366,kind:'vehicle'},{width:430,kind:'vehicle'},{width:1366,kind:'manual'},{width:1366,kind:'property'},{width:1366,kind:'stock'}]) {
      assets[0].kind=kind;
      assets[0].equipmentFamilyLabel = kind === 'manual' ? 'Tractors' : '';
      assets[0].specsJson = kind === 'stock' ? {stockAssetSubtype:'parts_spares'} : kind === 'property' ? {propertyAssetSubtype:'building_structure',propertySize:'450 m²'} : {};
      if (width === 1920) {
        assets[0].photos = Array.from({length: 7}, (_, index) => '/brand/home-asset-hilux.webp?photo=' + (index + 1));
        assets[0].documents = Array.from({length: 5}, (_, i) => ({
          id: 'manual-' + i, url: '/manual-' + i + '.pdf', fileName: 'Manual ' + (i + 1) + '.pdf',
        }));
      }
      const sections=['identity','classification','condition','values','notes'];
      await page.setViewport({width,height:width===1536?696:width===1366?768:width===1920?870:900,deviceScaleFactor:width===1536?1.25:1});
      await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
      await page.waitForSelector('#asset-card-1 [data-tooltip="Manage asset"]');
      if(width===1920||width===1536) {
        await page.click('[aria-label="Zoom in"]');
        await page.waitForSelector('#website-zoom-slider',{visible:true});
        await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'106');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
        await page.click('[aria-label="Close page size"]');
        await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===1.06);
      }
      if (width === 1920) {
        const card = '#asset-card-1';
        const photoStage = card + ' [aria-label="Open photo viewer"]';
        await page.click(card + ' [aria-label="Open Asset"]');
        await page.$eval('[data-asset-return-action="detail-year"]', button => button.click());
        await page.waitForSelector('[data-details-page="condition"]');
        await checkProgress(page, 2, []);
        await page.click('[aria-label="Close asset form"]');
        await page.click(photoStage);
        await page.click('[role="dialog"] [aria-label="Show previous photo"]');
        await click(page, 'Edit photos');
        await page.waitForSelector('[data-asset-media]');
        assert.equal(await page.$eval('[data-asset-media] li:focus img', img => img.getAttribute('src')), assets[0].photos[6]);
        assert.equal(await page.$$eval('[aria-label="Asset photos"] li', items => items.length), 6);
        assert.match(await page.$eval('[aria-label="Photos pages"]', el => el.textContent), /2–7 of 7/);
        assert.equal(await page.$('[data-asset-update-section], [data-details-page]'), null);
        await page.screenshot({path: path.join(output, 'edit-seventh-photo.png')});
        const photoBack = '[aria-label="Back to previous photos"]';
        const photoNext = '[aria-label="Next photos"]';
        assert.equal(await page.$eval(photoNext, button => button.disabled), true);
        await page.focus(photoBack);
        await page.keyboard.press('Enter');
        await page.waitForSelector(photoBack + ':disabled');
        assert.equal(await page.$eval('[aria-label="Photos pages"] [role="status"]', el => el.textContent), 'Showing 1–6 of 7');
        await page.click(photoNext);
        await page.waitForSelector(photoNext + ':disabled');
        assert.equal(await page.$eval('[aria-label="Asset photos"] li:last-child img', img => img.getAttribute('src')), assets[0].photos[6]);
        await click(page, 'Documents');
        await page.click('[aria-label="Next documents"]');
        await page.waitForSelector('[aria-label="Next documents"]:disabled');
        assert.equal(await page.$$eval('[aria-label="Asset documents"] li', rows => rows.length), 1);
        await page.click('[aria-label="Back to previous documents"]');
        await page.waitForSelector('[aria-label="Back to previous documents"]:disabled');
        assert.equal(await page.$$eval('[aria-label="Asset documents"] li', rows => rows.length), 4);
        await click(page, 'Done');
        await page.waitForFunction(selector => document.activeElement === document.querySelector(selector), {}, photoStage);
        assert.equal(await page.$('[role="dialog"]'), null);
      }
      await page.$eval('#asset-card-1 [data-tooltip="Manage asset"]',e=>e.click());
      await page.waitForSelector('[data-manage-action="details"]');
      const [manageChoice] = await readActionLayout(page, '[aria-labelledby="asset-manage-title"]', '[data-manage-action="details"]');
      if (width === 1920 || width === 430) await checkRegisterActionDialogs(page, width);
      else await page.$eval('[data-manage-action="details"]',e=>e.click());
      await page.waitForSelector('[data-asset-update-section="2"]');
      await checkUpdateMenuText(page, width);
      assert.equal(await page.$(detailsProgress), null);
      assert.deepEqual(await page.$$eval('[data-asset-update-section] strong', labels => labels.map(el => el.textContent)),
        ['Asset details', 'Paperwork', 'Documents & photos', 'Advanced settings']);
      await page.$eval('[data-asset-update-section="2"]',e=>e.click());
      const classification = '[data-asset-classification]';
      const changeType = classification + ' button';
      await page.waitForSelector(changeType, {visible:true});
      assert.equal(await page.$eval(changeType, button => button.textContent.trim()), 'Change type');
      const labels = await page.$$eval(classification + ' dt', terms => terms.map(term => term.textContent));
      assert.deepEqual(labels, kind === 'manual' ? ['Asset type', 'Family'] : ['Asset type']);
      if (kind === 'manual') assert.equal(await page.$eval(classification + ' dl > div:last-child dd', item => item.textContent), 'Tractors');
      await page.click(changeType);
      await page.waitForSelector('#change-method-title');
      assert.equal(await page.$('[data-details-page]'), null);
      assert.match(await page.$eval('[href*="conversion=change-asset-type"]', link => link.href), /convertAssetId=1/);
      await click(page, 'Back');
      await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, changeType);
      // The browser-zoom case targets the tracking dialog; Details retains its existing viewport matrix.
      if(width!==1536) {
      for(const section of sections) {
        await page.waitForSelector(`[data-details-page="${section}"]`);
        const index = sections.indexOf(section);
        await checkProgress(page, index, sections.slice(0, index).map((_, i) => i));
        assert.equal(Boolean(await page.$(classification)), section === 'identity', 'Classification on ' + section);
        if (section === 'classification' && width === 1920) {
          await page.click('[data-details-section="classification"] button[aria-label^="How is it used?"]');
          await page.waitForSelector('button[aria-pressed][title="Business"]', {visible:true});
          await page.keyboard.press('Escape');
          await page.waitForSelector('button[aria-pressed][title="Business"]', {hidden:true});
        }
        if (section === 'classification' && kind === 'property') {
          const fields = '[data-details-page="classification"] [data-asset-kind="property"]';
          const buttons = await page.$$eval(fields + ' button', nodes => nodes.map(node => node.getAttribute('aria-label')));
          assert.equal(buttons.length, 3, 'Only the property type, use and interest choices are shown');
          assert.ok(buttons.some(label => label?.startsWith('What kind of property')));
          assert.ok(buttons.some(label => label?.startsWith('How is it used')));
          assert.ok(buttons.some(label => label?.startsWith('What is your interest')));
        }
        if(section === 'condition' && kind === 'property') {
          await page.click('[aria-label="Hectares"]');
          assert.equal(await page.$eval('input[name="propertySize"]', input=>input.value),'0.045 ha');
          await page.click('[aria-label="Square metres"]');
          assert.equal(await page.$eval('input[name="propertySize"]', input=>input.value),'450 m²');
          await page.click('[data-details-section="condition"] [data-asset-detail-edit-target="condition"] button');
          await page.waitForSelector('button[title="Poor"]',{visible:true});
          await page.keyboard.press('Escape');
        }
        if(section === 'condition' && kind === 'stock') {
          await page.click('[data-details-section="condition"] [data-asset-detail-edit-target="condition"] button');
          await page.waitForSelector('button[title="New"]',{visible:true});
          await page.keyboard.press('Escape');
        }
        const fits=await page.$eval('[role="dialog"][aria-label="Update asset"]',dialog=>{
          const r=dialog.getBoundingClientRect();
          const scrollers=[dialog,...dialog.querySelectorAll('div')].filter(e=>e.getBoundingClientRect().width&&['auto','scroll'].includes(getComputedStyle(e).overflowY));
          return {bottom:r.bottom,height:innerHeight,horizontal:dialog.scrollWidth-dialog.clientWidth,overflow:Math.max(0,...scrollers.map(e=>e.scrollHeight-e.clientHeight))};
        });
        await page.screenshot({path:path.join(output,section+'-'+kind+'-'+width+'.png')});
        assert(fits.horizontal<=2 && fits.overflow<=2 && fits.bottom<=fits.height+2,'Details fit '+section+' '+width+' '+JSON.stringify(fits));
        assert.equal(await page.$eval('html',e=>getComputedStyle(e).overflowY),'hidden','No page scrollbar behind the modal');
        if(section!=='notes')await click(page,'Next');
      }
      for (const section of sections.slice(0, -1).reverse()) {
        await click(page, 'Back');
        await page.waitForSelector(`[data-details-page="${section}"]`);
        await checkProgress(page, sections.indexOf(section), [0, 1, 2, 3]);
      }
      }
      assert.equal(await page.$eval('[data-details-section="identity"] input',e=>e.value),'Vehicle 01');
      assert.equal(await page.$('[data-details-page] [data-asset-update-section="advanced"], [aria-label="Advanced asset settings"]'), null);
      await page.click('[aria-label="Back to update asset menu"]');
      const advanced = '[data-asset-update-section="advanced"]';
      await page.click(advanced);
      await page.waitForSelector('#asset-settings-title');
      assert.equal(await page.$('[role="dialog"][aria-label="Update asset"]'), null);
      await page.keyboard.press('Escape');
      await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, advanced);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-settings-action="location"]');
      const settings = await readActionLayout(page, '[aria-labelledby="asset-settings-title"]', '[data-settings-action]');
      for (const card of settings) {
        assert.ok(card.fits, 'Advanced settings text overflows on ' + card.label);
        assert.deepEqual(card.dimensions, manageChoice.dimensions, 'Advanced settings uses Manage card sizing');
      }
      assert.deepEqual(await page.$$eval('[data-settings-action] :is(strong, small)', labels => labels.filter(label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getClientRects().length !== 1;
      }).map(label => label.textContent)), [], 'Advanced settings labels fit on one line');
      if (kind === 'stock') {
        await page.click('[data-settings-action="type"]');
        await page.waitForSelector('#change-method-title');
        assert.match(await page.$eval('[href*="conversion=change-asset-type"]', el => el.href), /convertAssetId=1/);
        await click(page, 'Manual Value');
        const group = '[role="group"][aria-label="Choose asset category"]';
        await page.waitForSelector(group);
        assert.equal(await page.$$eval(group + ' button', buttons => buttons.length), 9);
        assert.equal(await page.$eval(group + ' [aria-pressed="true"]', button => button.title), 'Stock');
        await page.click(group + ' [title="Livestock"]');
        assert.equal(await page.$eval(group + ' [aria-pressed="true"]', button => button.title), 'Livestock');
        await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector + ' [aria-pressed="true"]')).backgroundColor === 'rgb(24, 94, 71)', {}, group);
        await checkChangeFooter(page, 'Next');
        await click(page, 'Next');
        await checkChangeFooter(page, 'Save changes');
        await click(page, 'Back');
        await page.waitForSelector(group);
        await click(page, 'Back');
        await page.waitForSelector('#change-method-title');
        await click(page, 'Back');
        await page.waitForSelector('[data-settings-action="location"]');
      }
      await page.click('[data-settings-action="location"]');
      if (kind === 'property') {
        await page.waitForSelector('[data-location-action="position"]');
        assert.equal(await page.$('[data-location-action="tracking"], [aria-label="Change asset movement"]'), null);
        continue;
      }
      await click(page,'Set up tracking');
      await page.waitForSelector('[data-tracking-options="choice"]');
      const backs=await page.$$eval('[aria-labelledby="asset-settings-title"] button',els=>els.filter(e=>e.getBoundingClientRect().width&&/^Back/.test(e.textContent.trim())).length);
      assert.equal(backs,1,'One back action in the register tracking chooser');
      await page.screenshot({path:path.join(output,'tracking-'+width+'.png')});
      if(kind==='vehicle') {
        async function checkTracking(stage) {
          await delay(600); // Also catch unintended smooth scrolling after code creation.
          const geometry=await page.evaluate(()=>{
            const dialog=[...document.querySelectorAll('[role="dialog"]')].filter(e=>e.getBoundingClientRect().width).at(-1);
            const box=dialog.getBoundingClientRect(), header=dialog.firstElementChild.getBoundingClientRect();
            const step=dialog.querySelector('[data-tracker-step]');
            const scrollers=[dialog,...dialog.querySelectorAll('div')].filter(e=>e.getBoundingClientRect().width&&['auto','scroll'].includes(getComputedStyle(e).overflowY));
            return {top:box.top,bottom:box.bottom,height:innerHeight,horizontal:dialog.scrollWidth-dialog.clientWidth,overflow:Math.max(0,...scrollers.map(e=>e.scrollHeight-e.clientHeight)),scrollTop:Math.max(0,...scrollers.map(e=>e.scrollTop)),headingVisible:!step||step.getBoundingClientRect().top>=header.bottom};
          });
          await page.screenshot({path:path.join(output,stage+'-'+width+'.png')});
          assert(geometry.overflow<=2&&geometry.horizontal<=2&&geometry.top>=-2&&geometry.bottom<=geometry.height+2,stage+' fits '+JSON.stringify(geometry));
          assert(geometry.headingVisible&&geometry.scrollTop<=2,stage+' keeps its heading visible '+JSON.stringify(geometry));
        }
        await click(page,'Use a tracking phone');await checkTracking('prepare');
        await click(page,'Next');await checkTracking('install');
        await click(page,'Share app link');await page.waitForSelector('[data-tracker-install]');await checkTracking('share-install');
        await page.click('[aria-label="Close Install Tracker"]');await checkTracking('install-return');
        await click(page,'Next');await checkTracking('connect');
        await click(page,'Create pairing code');await page.waitForSelector('[data-tracker-pairing]');await checkTracking('pairing');
        assert.equal(await page.$eval('[data-tracker-pairing]',e=>e===document.activeElement),true,'Pairing card receives focus without scrolling');
        await click(page,'Back');await checkTracking('pairing-back');await click(page,'Next');await checkTracking('pairing-return');
      }
    }
    // A short viewport must page a large facility without losing selected members.
    assets[0].specsJson = {financeStatus:'yes', financeType:'bulk_group'};
    assets[0].isFinanced = true;
    await page.setViewport({width:1366,height:640});
    await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
    await page.waitForSelector('#asset-card-1 [data-tooltip="Manage asset"]');
    await page.$eval('#asset-card-1 [data-tooltip="Manage asset"]',e=>e.click());
    await page.waitForSelector('[data-manage-action="details"]');
    await page.$eval('[data-manage-action="details"]',e=>e.click());
    await page.$eval('[data-asset-update-section="3"]',e=>e.click());
    await page.waitForSelector('[data-asset-paperwork] [data-manage-action="finance"]', {visible: true});
    await page.click('[data-asset-paperwork] [data-manage-action="finance"]');
    const financeDialog = '[role="dialog"][aria-label="Update asset"]';
    await openSectionTile(page,'Shared facility');
    await checkPaperworkScroll(page,financeDialog);
    await page.waitForSelector('[data-finance-slide] button:not(:disabled) > strong');
    await page.$eval('[data-finance-slide] button > strong',e=>e.click());
    const groupDialog = '[aria-labelledby="bulk-finance-assets-title"]';
    await page.waitForSelector(groupDialog+' [data-asset-choice-row]');
    assert.equal(await page.$(groupDialog+' nav'),null);
    await checkPaperworkScroll(page,groupDialog);
    const choices = await page.$$eval(groupDialog+' [data-asset-choice-copy] strong',nodes=>nodes.map(n=>n.textContent));
    assert.equal(new Set(choices).size,assets.length);
    await click(page,'Select all');
    await click(page,'Done');
    assert.match(await page.$eval('[data-finance-slide]',e=>e.textContent),/25 selected/);
    await returnToOverview(page);
    await checkPaperworkScroll(page,financeDialog);
    await openSectionTile(page,'Shared facility');
    assert.match(await page.$eval('[data-finance-slide]',e=>e.textContent),/25 selected/);
    assert.deepEqual(mutations,[...Array(4).fill('POST /api/asset-register/1/tracking'),'PATCH /api/asset-register/status'],'Only tracking pairing and the explicit facility save mutate data');
    assert.equal(facilityFixture.members.length,25);
    assets[0].kind = 'tractor';
    assets[0].specsJson = {financeStatus:'yes', financeType:'asset_specific',financeCurrentOutstandingExVat:12345.67,
      licenseStatus:'yes',licenseRenewalDate:'2001-11-30'};
    await page.setViewport({width:1920,height:1080});
    async function openPaperwork(section) {
      await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
      for (const selector of ['#asset-card-1 [data-tooltip="Manage asset"]','[data-manage-action="details"]',
        '[data-asset-update-section="3"]','[data-asset-paperwork] [data-manage-action="'+section+'"]']) {
        await page.waitForSelector(selector,{visible:true});
        await page.$eval(selector,button=>button.click());
      }
      await page.waitForSelector('[data-'+(section==='license'?'licence':section)+'-overview]',{visible:true});
    }
    async function checkPaperworkDatePicker(scope) {
      const field=scope+' [data-paperwork-date]';
      const calendar='dialog[data-paperwork-date][open]';
      const original=page.viewport();
      for (const viewport of [{width:1920,height:1080},{width:390,height:844}]) {
        await page.setViewport(viewport);
        await page.waitForSelector(field+' > input[type=text]',{visible:true});
        const height=await page.$eval(field+' > input[type=text]',el=>parseFloat(getComputedStyle(el).height)/parseFloat(getComputedStyle(document.documentElement).fontSize));
        assert.ok(height>=3.74,scope+' date field height in rem: '+height);
        await page.click(field+' button[aria-label="Open calendar"]');
        await page.waitForSelector(calendar,{visible:true});
        assert.ok(await page.$eval(calendar,el=>{
          const box=el.getBoundingClientRect();
          return box.left>=-1 && box.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1;
        }),scope+' calendar fits at '+viewport.width+'px');
        await page.click(calendar+' [aria-label="Close calendar"]');
        await page.waitForSelector(calendar,{hidden:true});
      }
      await page.setViewport(original);
    }
    async function financeInput(label) {
      const field=await page.waitForFunction(text=>Array.from(document.querySelectorAll('[data-finance-slide] label'))
        .find(node=>node.textContent.trim().startsWith(text) && node.control?.matches('input'))?.control,{},label);
      return field.asElement();
    }
    await openPaperwork('accounting');
    const accountingFields = '[data-asset-paperwork] fieldset';
    const expectAccountingStep = title=>page.waitForSelector(accountingFields+'[aria-label="'+title+'"]');
    const openAccounting = topic=>openSectionTile(page,topic,'accounting');
    const accountingOverview = ()=>returnToOverview(page,'accounting');
    const accountingTiles = ()=>page.$$eval('[data-accounting-section]',buttons=>buttons.map(el=>el.dataset.accountingSection));
    await openAccounting('Value in your accounts');
    await expectAccountingStep('Value in your accounts');
    const accountValueHelp = 'Choose a reporting date to estimate the figures';
    assert.ok((await page.$eval('[data-asset-paperwork]',el=>el.textContent)).includes(accountValueHelp));
    await page.click('button[aria-label^="Carrying amount VAT"]');
    const vatOptions = '[role=group][aria-label="Carrying amount VAT"] button';
    await page.waitForSelector(vatOptions);
    assert.deepEqual(await page.$$eval(vatOptions,nodes=>nodes.map(n=>n.querySelector('strong').textContent)),
      ['Excluding VAT','Including VAT','No VAT','Unknown']);
    assert.ok(await page.$$eval(vatOptions,nodes=>nodes.every(n=>n.querySelector('small')?.textContent)));
    await click(page,'No VAT'); await click(page,'Save basis');
    await page.type(accountingFields+' input[inputmode=decimal]','0');
    await accountingOverview();
    assert.equal(await page.$eval('[data-accounting-section="Value in your accounts"]',el=>el.dataset.state),'partial');
    await openAccounting('Acquisition details');
    await expectAccountingStep('Acquisition details');
    await checkPaperworkDatePicker(accountingFields);
    assert.ok(await page.$eval(accountingFields,el=>{
      const date=el.querySelector('[data-paperwork-date] input');
      const cost=el.querySelector('input[inputmode=decimal]').parentElement;
      return Math.abs(date.getBoundingClientRect().height-cost.getBoundingClientRect().height)<=1;
    }),'Acquisition date and cost controls have equal heights');
    assert.equal(accountingAnswers.carrying,'0');
    assert.equal(accountingAnswers.carryingVat,'No VAT');
    assert.equal(await page.$$eval(accountingFields+' > *',els=>els.length),4);
    await click(page,'Attach a purchase document');
    await expectAccountingStep('Documents');
    await page.click('[data-paperwork-save]');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Depreciation terms');
    await expectAccountingStep('Straight-line details');
    await page.type(accountingFields+' input[placeholder="e.g. 8"]','8');
    await page.type(accountingFields+' input[placeholder="Enter amount"]','0');
    await accountingOverview();
    assert.match(await page.$eval('[data-accounting-section="Depreciation terms"]',el=>el.textContent),/Useful life · 8 years/);
    await openAccounting('Depreciation terms');
    assert.equal(await page.$eval(accountingFields+' input[placeholder="Enter amount"]',el=>el.value),'0');
    await accountingOverview();
    await openAccounting('Depreciation setup');
    await expectAccountingStep('Depreciation setup');
    const startDate = accountingFields+' input[aria-label="Depreciation start date"]';
    assert.equal(await page.$eval(startDate,input=>input.value),'');
    await click(page,'Use ready-for-use date');
    assert.equal(await page.$eval(startDate,input=>input.value),'01/12/2026');
    await page.click('button[aria-label^="Depreciation method"]');
    const methods = '[role=group][aria-label="Depreciation method"] button';
    await page.waitForSelector(methods);
    assert.ok(await page.$$eval(methods,nodes=>nodes.length===5 && nodes.every(node=>{
      const caption = node.querySelector('small');
      return caption?.textContent && caption.scrollWidth <= caption.clientWidth + 1;
    })));
    await click(page,'Units of production'); await click(page,'Save method');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Depreciation terms');
    await expectAccountingStep('Units of production details');
    const terms = await page.$eval(accountingFields+'[aria-label="Units of production details"]',el=>el.textContent);
    assert.match(terms,/Expected lifetime units/i);
    assert.match(terms,/Unit of measure/i);
    assert.doesNotMatch(terms,/Useful life in years/i);
    await accountingOverview();
    assert.equal(accountingAnswers.start,accountingAnswers.available);
    await openAccounting('Notes');
    await page.type(accountingFields+' textarea','Reviewed');
    rejectAccountingSave=true;
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent.includes('Unable to save'));
    assert.equal(await page.$('[data-accounting-overview]'),null);
    assert.equal(await page.$eval(accountingFields+' textarea',el=>el.value),'Reviewed');
    await page.click('[data-paperwork-save]');
    await page.waitForSelector('[data-accounting-overview]');
    assert.match(await page.$eval('[data-accounting-section="Notes"]',el=>el.textContent),/Reviewed/);
    assert.equal(accountingAnswers.note,'Reviewed');
    await openAccounting('Notes');
    await page.focus(accountingFields+' textarea');
    await page.keyboard.press('End');
    await page.keyboard.type(' with accountant');
    await accountingOverview();
    assert.equal(accountingAnswers.note,'Reviewed with accountant');
    await openAccounting('Documents'); await expectAccountingStep('Documents');
    assert.equal(await page.$(accountingFields+' textarea'),null);
    await accountingOverview();
    await openPaperwork('accounting');
    await openAccounting('Notes');
    assert.equal(await page.$eval(accountingFields+' textarea',el=>el.value),'Reviewed with accountant');
    await accountingOverview();
    await openAccounting('Value in your accounts');
    assert.equal(await page.$eval(accountingFields+' input[inputmode=decimal]',el=>el.value),'0');

    accountingAnswers={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',start:'2024-01-01',
      life:'5',residual:'10000',residualVat:'No VAT',acquisitionCost:'110000',vatBasis:'No VAT'};
    await openPaperwork('accounting');
    await openAccounting('Value in your accounts');
    const bookDateInput=accountingFields+' input[aria-label="Reporting date"]';
    async function fillValue(selector,text) {
      await page.$eval(selector,el=>{el.focus();el.select();});
      await page.keyboard.type(text);
    }
    const amounts=accountingFields+' input[inputmode="decimal"]';
    async function chooseBookDate(day,carrying) {
      await fillValue(bookDateInput,day);
      await page.waitForFunction((selector,value)=>document.querySelector(selector)?.value===value &&
        !document.querySelector('[data-paperwork-save]').disabled,{},amounts,carrying);
    }
    await chooseBookDate('31/12/2024','90 000.00');
    assert.match(await page.$eval('[data-book-estimate]',el=>el.innerText),/Accumulated depreciation R 20/);
    assert.equal(bookHistory.size,0);
    await fillValue(amounts,'89800');
    const depreciationInput=await page.$$(amounts);
    await depreciationInput[1].evaluate(el=>{el.focus();el.select();});
    await page.keyboard.type('20200');
    await accountingOverview();
    assert.equal(bookHistory.get('2024-12-31').carrying,'89800');
    await openAccounting('Value in your accounts');
    await chooseBookDate('31/12/2025','70 000.00');
    assert.equal(bookHistory.size,1);
    await accountingOverview();
    await openAccounting('Value in your accounts');
    await chooseBookDate('31/12/2024','89 800');
    assert.match(await page.$eval('[data-book-estimate]',el=>el.innerText),/recorded figures/);
    assert.equal(bookHistory.get('2025-12-31').carrying,'70000.00');
    assert.equal(bookHistory.get('2024-12-31').accumulated,'20200');
    console.log('PASS editable straight-line estimates, explicit confirmation and earlier recorded values');

    const tractorBooks={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',start:'2025-01-01',
      life:'5',residual:'100000',residualVat:'Excluding VAT',acquisitionCost:'750000',vatBasis:'Excluding VAT'};
    const readAmounts=()=>page.$$eval(amounts,inputs=>inputs.map(input=>input.value));
    async function openBookFixture(figures) {
      accountingAnswers={...tractorBooks,...figures};
      await openPaperwork('accounting');
      await openAccounting('Value in your accounts');
      await page.waitForSelector('[data-book-estimate]');
    }
    // A saved VAT choice on its own is an incomplete draft, even on a previously selected date.
    await openBookFixture({bookDate:'2026-12-01',bookDraft:'Yes',carrying:'',accumulated:'',accumulatedVat:'Excluding VAT'});
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    assert.deepEqual(await page.$$eval(accountingFields+' button[aria-label*=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','Excl. VAT']);
    assert.equal(accountingAnswers.carrying,'');
    assert.equal(accountingAnswers.accumulated,'');
    await page.$eval(amounts,el=>{el.focus();el.select();});
    await page.keyboard.press('Backspace');
    await page.waitForFunction(()=>document.querySelector('[data-paperwork-save]').disabled);
    await fillValue(amounts,'500684.93');
    await accountingOverview();
    assert.equal(accountingAnswers.carrying,'500684.93');
    assert.equal(accountingAnswers.accumulated,'249315.07');
    assert.equal(accountingAnswers.carryingVat,'Excluding VAT');
    await openBookFixture({accumulated:'0',accumulatedVat:'No VAT',carryingVat:'Including VAT'});
    await chooseBookDate('31/12/2026','490 000.00');
    assert.deepEqual(await readAmounts(),['490 000.00','0']);
    assert.deepEqual(await page.$$eval(accountingFields+' button[aria-label*=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','No VAT']);
    await openBookFixture({bookDate:'2026-12-01',carrying:'0',carryingVat:'No VAT',bookDraft:'No',accumulated:''});
    assert.deepEqual(await readAmounts(),['0','']);
    assert.match(await page.$eval('[data-book-estimate]',el=>el.textContent),/recorded figures/);
    console.log('PASS VAT-only drafts prefill both editable book figures and preserve manual zeroes and confirmed records');

    await click(page,'Agree');
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    assert.deepEqual(await page.$$eval(accountingFields+' button[aria-label*=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','Excl. VAT']);
    assert.equal(accountingAnswers.carrying,'0','Agree only updates the form until confirmed');
    assert.equal(await page.$eval('[data-book-estimate] button',el=>el.textContent),'Agreed');
    await fillValue(amounts,'510000');
    assert.equal(await page.$eval('[data-book-estimate] button',el=>el.disabled),false);
    await click(page,'Agree');
    await accountingOverview();
    assert.equal(accountingAnswers.carrying,'500684.93');
    assert.equal(accountingAnswers.accumulated,'249315.07');
    await openAccounting('Value in your accounts');
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    console.log('PASS agreeing applies both figures and VAT bases, permits further edits, and saves on confirmation');

    accountingAnswers={};
    await openPaperwork('accounting');
    assert.deepEqual(await accountingTiles(),['Accounting treatment']);
    async function treatment(label) {
      await openAccounting('Accounting treatment');
      const options='[role=group][aria-label="How is this recorded in your books?"]';
      await page.waitForSelector(options);
      assert.ok(await page.$$eval(options+' button',els=>els.every(el=>el.querySelector('small')?.textContent.trim())));
      await page.click(options+' button[title="'+label+'"]');
      await click(page,'Save choice');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'accounting');
    }
    await treatment('Ask my accountant');
    assert.equal(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.dataset.state),'deferred');
    await openAccounting('Accounting treatment');
    const treatmentOptions='[role=group][aria-label="How is this recorded in your books?"]';
    await page.click(treatmentOptions+' button[title="Other"]');
    await click(page,'Enter manually');
    const customTreatment='input[maxlength="80"]';
    await page.waitForSelector(customTreatment,{visible:true});
    await page.type(customTreatment,'Custom classification');
    await click(page,'Save treatment');
    await page.waitForSelector(customTreatment,{hidden:true});
    assert.match(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.textContent),/Custom classification/);
    await treatment('Inventory');
    assert.ok((await accountingTiles()).includes('Value in your accounts'));
    assert.ok(!(await accountingTiles()).includes('Depreciation setup'));
    await treatment('Expensed');
    assert.ok(!(await accountingTiles()).includes('Value in your accounts'));
    await treatment('Fixed asset');
    assert.equal(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.dataset.state),'complete');
    assert.ok(!(await accountingTiles()).includes('Depreciation terms'));
    await openAccounting('Depreciation setup');
    const chooseAccountingAnswer=async (label,answer)=>{
      await page.click('button[aria-label^="'+label+' —"]');
      const group='[role=group][aria-label="'+label+'"]';
      assert.ok(await page.$eval(group,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
      await page.click(group+' button[title="'+answer+'"]');
      await click(page,'Save choice');
    };
    await chooseAccountingAnswer('Depreciation status','Fully depreciated');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Asset status');
    await chooseAccountingAnswer('Still in use?','Yes');
    await accountingOverview();
    assert.equal(accountingAnswers.fullyDepreciated,'Yes');
    assert.equal(accountingAnswers.inUse,'Yes');
    await openAccounting('Depreciation setup');
    await chooseAccountingAnswer('Depreciation status','Being depreciated');
    await expectAccountingStep('Depreciation setup');
    await accountingOverview();
    await openAccounting('Asset status');
    await chooseAccountingAnswer('Disposal status','Disposed');
    await accountingOverview();
    assert.ok((await accountingTiles()).includes('Depreciation setup'));
    assert.ok((await accountingTiles()).includes('Disposal details'));
    await openAccounting('Disposal details');
    await expectAccountingStep('Disposal details');
    console.log('PASS accounting treatment, status-dependent sections, separate notes/documents, date shortcut, zero amounts and VAT choices');
    licenceAnswers.licenseRenewalDate=assets[0].specsJson.licenseRenewalDate;
    await openPaperwork('license');
    assert.match(await page.$eval('[data-asset-paperwork]',section=>section.textContent),/Disc expired 30 Nov 2001/);
    const licenceTileNames=()=>page.$$eval('[data-licence-section]',els=>els.map(el=>el.dataset.licenceSection));
    assert.equal(await page.$eval('[data-licence-section="Licence status"]',el=>el.dataset.state),'partial');
    licenceAnswers={licenseStatus:'Unknown'};
    await openPaperwork('license');
    assert.deepEqual(await licenceTileNames(),['Licence status']);
    async function chooseLicence(label) {
      await openSectionTile(page,'Licence status','licence');
      const options='[role=group][aria-label="Licence status"] button';
      await page.waitForSelector(options+'[title="'+label+'"]');
      await page.click(options+'[title="'+label+'"]');
      await click(page,'Save status');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'licence');
    }
    await chooseLicence('Unknown');
    await openPaperwork('license');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    await openSectionTile(page,'Notes','licence');
    await page.type('fieldset[aria-label="Notes"] textarea','Awaiting owner confirmation');
    await returnToOverview(page,'licence');
    await chooseLicence('Unlicensed');
    assert.deepEqual(await licenceTileNames(),['Licence status','Licence details','First application','Notes','Documents']);
    await openSectionTile(page,'First application','licence');
    const appChoice='First licence application underway?';
    await page.click('button[aria-label^="'+appChoice+' —"]');
    await page.click('[role=group][aria-label="'+appChoice+'"] button[title="Yes"]');
    await click(page,'Save choice');
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Application reference/i);
    await returnToOverview(page,'licence');
    assert.equal(licenceAnswers.firstApplication,'Yes');
    await chooseLicence('Deregistration pending');
    assert.ok(!(await licenceTileNames()).includes('First application'));
    await openSectionTile(page,'Deregistration','licence');
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Deregistration submitted/i);
    assert.doesNotMatch(await page.$eval('fieldset',el=>el.innerText),/Confirmed deregistration date/i);
    await returnToOverview(page,'licence');
    await chooseLicence('Deregistered');
    await openSectionTile(page,'Deregistration','licence');
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Confirmed deregistration date/i);
    await returnToOverview(page,'licence');
    await chooseLicence('Expired');
    await openSectionTile(page,'Licence details','licence');
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Licence disc expiry date/i);
    await checkPaperworkDatePicker('fieldset[aria-label="Licence details"]');
    await returnToOverview(page,'licence');
    await chooseLicence('Not applicable');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    assert.equal(await page.$eval('[data-licence-section="Notes"] small',el=>el.textContent),'Awaiting owner confirmation');
    console.log('PASS licence status, disc expiry, application, deregistration, notes, documents and reopen');
    await openPaperwork('finance');
    await openSectionTile(page,'Agreement details');
    const balance=await financeInput('Outstanding balance');
    assert.equal(await balance.evaluate(input=>input.value),'12 345.67');
    // A lender updates the balance after the owner has opened this form.
    assets[0].specsJson.financeCurrentOutstandingExVat=12654.32;
    const response=()=>page.waitForResponse(r=>r.url().endsWith('/api/asset-register/status') && r.request().method()==='PATCH');
    const lender=await financeInput('Financier');
    await lender.type('Example bank');
    await Promise.all([response(),page.click('[data-paperwork-save]')]);
    assert.ok(!Object.hasOwn(financeWrites.at(-1),'financeCurrentOutstandingExVat'));
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12654.32);
    await openSectionTile(page,'Agreement details');
    await page.waitForFunction(()=>document.querySelector('[data-finance-slide] input[inputmode="decimal"]')?.value==='12 654.32');
    const editedBalance=await financeInput('Outstanding balance');
    await editedBalance.click({clickCount:3});
    await editedBalance.type('12345,67');
    await Promise.all([response(),page.click('[data-paperwork-save]')]);
    assert.equal(financeWrites.at(-1).financeCurrentOutstandingExVat,12345.67);
    await openPaperwork('finance');
    await openSectionTile(page,'Agreement details');
    assert.equal(await (await financeInput('Outstanding balance')).evaluate(input=>input.value),'12 345.67');
    console.log('PASS owner finance balance round trip, concurrent lender update and licence expiry notice');
    Object.assign(financeAnswers,{pledged:'Yes',securityPurpose:'An overdraft',securityAmountBasis:'No separate amount stated',
      showPaymentTerms:'Yes',showSettlementQuote:'Yes',paymentFrequency:'Seasonal',scheduledInstalment:'4500'});
    const financeSlide = '[data-finance-slide] fieldset';
    const topics = ['Agreement details','Security','Payment terms','Settlement quote','Notes','Documents'];
    const visitedFinance = new Set();
    for (const width of [1920,390]) {
      await page.setViewport({width,height:width===1920 ? 1080 : 844});
      await openPaperwork('finance');
      await checkPaperworkScroll(page,financeDialog);
      if (width===1920) {
        assert.deepEqual(await page.$$eval('[data-finance-section]',els=>els.map(el=>el.dataset.financeSection)),['Finance status',...topics]);
        assert.equal(await page.$eval('[data-finance-section="Security"]',el=>el.dataset.state),'complete');
        assert.match(await page.$eval('[data-finance-section="Agreement details"]',el=>el.textContent),/Add the statement date/);
      }
      for (const topic of topics) {
        await openSectionTile(page,topic);
        await page.waitForSelector(financeSlide);
        await checkPaperworkScroll(page,financeDialog);
        for (const trigger of await page.$$(financeSlide+' button[aria-haspopup="dialog"]')) {
          const label = await trigger.evaluate(el=>el.getAttribute('aria-label')?.split(' —')[0]);
          if (!label || label==='Open calendar' || visitedFinance.has(label) || width!==1920) continue;
          await trigger.click();
          const options = '[role=dialog] [role=group][aria-label="'+label+'"] button';
          await page.waitForSelector(options,{visible:true});
          assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent.trim())),label+' option captions');
          assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p')?.textContent.trim()),label+' dialog subheader');
          await page.$eval(options,el=>Array.from(el.closest('[role=dialog]').querySelectorAll('button')).find(b=>b.textContent.trim()==='Back').click());
          await page.waitForSelector(options,{hidden:true});
          visitedFinance.add(label);
        }
        await returnToOverview(page);
      }
    }
    for (const label of ['What does this agreement cover?','Pledged as security?',
      'What is this asset pledged against?','Amount secured by this asset','Payment frequency','Outstanding balance VAT']) assert.ok(visitedFinance.has(label),label);
    console.log('PASS finance section navigation, mobile layout, separate notes and documents, and option captions');
    await page.setViewport({width:1920,height:1080});
    await openPaperwork('finance');
    await openSectionTile(page,'Security');
    const releaseDialog = '[role=dialog]:has(> header h2)';
    await click(page,'Record security release');
    await click(page,'Cancel');
    assert.equal(financeAnswers.pledged,'Yes');
    assert.equal(financeAnswers.released,undefined);
    await click(page,'Record security release');
    await page.type(releaseDialog+' input[placeholder="DD/MM/YYYY"]','02/12/2026');
    await click(page,'Confirm release');
    await openSectionTile(page,'Security');
    await page.waitForFunction(()=>document.querySelector('[data-finance-slide] fieldset')?.textContent.includes('Security release date'));
    assert.equal(financeAnswers.pledged,'No');
    assert.equal(financeAnswers.released,'2026-12-02');
    assert.equal(assets[0].specsJson.financeStatus,'yes');
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12345.67);
    console.log('PASS cancelling and confirming a collateral release independently of settlement');
    // A fresh record starts with status and only reveals the applicable topics after saving.
    assets[0].specsJson = {};
    delete assets[0].isFinanced;
    for (const key of Object.keys(financeAnswers)) delete financeAnswers[key];
    await openPaperwork('finance');
    assert.deepEqual(await page.$$eval('[data-finance-section]',els=>els.map(el=>el.dataset.financeSection)),['Finance status']);
    await openSectionTile(page,'Finance status');
    await page.click('[role=group][aria-label="Finance status"] button[title="Financed"]');
    await click(page,'Save status');
    await returnToOverview(page);
    await page.waitForSelector('[data-finance-section="Finance status"][data-state="complete"]');
    await openSectionTile(page,'Agreement details');
    assert.equal(await page.$('button[aria-label^="Outstanding balance VAT"]'),null);
    await page.click('button[aria-label^="What does this agreement cover?"]');
    await click(page,'This asset only');
    await click(page,'Save type');
    await returnToOverview(page);
    await openSectionTile(page,'Payment terms');
    await returnToOverview(page);
    await openSectionTile(page,'Settlement quote');
    await checkPaperworkDatePicker('[data-finance-slide]');
    await returnToOverview(page);
    await openPaperwork('finance');
    await page.waitForSelector('[data-finance-section="Payment terms"]');
    await openSectionTile(page,'Agreement details');
    await page.click('button[aria-label^="What does this agreement cover?"]');
    await click(page,'Several assets');
    await click(page,'Save type');
    await returnToOverview(page);
    await openSectionTile(page,'Shared facility');
    const facilityBalance=await financeInput('Facility balance');
    await facilityBalance.click({clickCount:3});
    await facilityBalance.type('9500');
    await returnToOverview(page);
    assert.equal(facilityFixture.balance,'9500','Facility is persisted before Done');
    await openPaperwork('finance');
    await openSectionTile(page,'Shared facility');
    assert.equal(await (await financeInput('Facility balance')).evaluate(input=>input.value),'9 500');
    console.log('PASS progressive finance sections and persistence on reopening');
    insuranceAnswers = {insuranceStatus:'Not insured',coverProfile:'tractor',...siteContext(assets[0],'')};
    await openPaperwork('insurance');
    const tileNames=()=>page.$$eval('[data-insurance-section]',els=>els.map(el=>el.dataset.insuranceSection));
    assert.deepEqual(await tileNames(),['Insurance status'],'An unconfirmed database default is not a recorded answer');
    async function insuranceStatus(choice) {
      await openSectionTile(page,'Insurance status','insurance');
      const options='[role=group][aria-label="Insurance status"] button';
      assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent)));
      await page.click(options+'[title="'+choice+'"]');
      await click(page,'Save status');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'insurance');
    }
    const chooseListing=async choice=>{
      await openSectionTile(page,'Policy schedule','insurance');
      await page.click('button[aria-label^="How is it listed? —"]');
      const options='[role=group][aria-label="How is it listed?"] button';
      assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent)));
      await page.click(options+'[title="'+choice+'"]');
      await click(page,'Save choice');
      await returnToOverview(page,'insurance');
    };
    await insuranceStatus('Not insured');
    await openPaperwork('insurance');
    assert.equal(await page.$eval('[data-insurance-section="Insurance status"]',el=>el.dataset.state),'complete');
    assert.deepEqual(await tileNames(),['Insurance status','Notes','Documents']);
    await openSectionTile(page,'Notes','insurance');
    await page.type('[aria-label="Notes"] textarea','Review at renewal');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.insuranceNote,'Review at renewal');
    await insuranceStatus('Insured');
    assert.ok((await tileNames()).includes('Policy schedule'));
    await openSectionTile(page,'Policy details','insurance');
    await checkPaperworkDatePicker('fieldset[aria-label="Policy details"]');
    await returnToOverview(page,'insurance');
    await chooseListing('Individually');
    assert.ok((await tileNames()).includes('Sum insured'));
    assert.ok(!(await tileNames()).includes('Group cover'));
    await openSectionTile(page,'Sum insured','insurance');
    await page.type('[aria-label="Sum insured"] input[inputmode=decimal]','0');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.scheduledAmount,'0');
    await chooseListing('Under a group');
    assert.ok((await tileNames()).includes('Group cover'));
    assert.ok(!(await tileNames()).includes('Sum insured'));
    await openSectionTile(page,'Group cover','insurance');
    await (await financeInput('Group reference')).type('Fleet A');
    await page.waitForSelector('fieldset[aria-label="Group limit"]');
    await returnToOverview(page,'insurance');
    await chooseListing('Individually');
    await openSectionTile(page,'Policy schedule','insurance');
    await page.click('button[aria-label^="Policy sections and covers —"]');
    const coverOptions='[role=group][aria-label="Policy sections and covers"] button';
    assert.ok(await page.$$eval(coverOptions,els=>els.every(el=>el.querySelector('small')?.textContent)));
    await page.click(coverOptions+'[title="Agricultural motor"]');
    await click(page,'Save cover');
    async function chooseAgriculturalDetail(label, choice) {
      await page.click('button[aria-label^="'+label+' —"]');
      await page.click('[role=group][aria-label="'+label+'"] button[title="'+choice+'"]');
    }
    const level='Agricultural motor cover level', basis='Agricultural motor limit basis';
    await chooseAgriculturalDetail(level,'Comprehensive');
    await chooseAgriculturalDetail(basis,'First loss');
    await returnToOverview(page,'insurance');
    assert.equal(await page.$eval('[data-insurance-section="Terms and limits"]',el=>el.dataset.state),'partial');
    await openSectionTile(page,'Terms and limits','insurance');
    const limitDialog='[role=dialog]:has(> footer button[type=submit][form])';
    async function saveCoverToOverview() {
      await page.click('[data-cover-terms-save]');
      await page.waitForSelector('[data-insurance-overview]');
    }
    const amountInput=limitDialog+' input[name="limit"]';
    const percentInput=limitDialog+' input[name="percent"]';
    await page.waitForSelector(amountInput,{visible:true});
    assert.equal(await page.$(percentInput),null);
    for (const width of [1920,390]) {
      await page.setViewport({width,height:width===1920 ? 1080 : 844});
      await page.waitForFunction((selector,width)=>{
        const dialog=document.querySelector(selector);
        const footer=dialog?.querySelector('footer');
        const apply=footer?.querySelector('button[type=submit]');
        if (!apply) return false;
        const rect=apply.getBoundingClientRect();
        return dialog.scrollWidth<=dialog.clientWidth+1 && rect.left>=0 && rect.right<=innerWidth+1 &&
          (width<500 || rect.width<footer.getBoundingClientRect().width/3);
      },{},limitDialog,width);
      assert.ok(await page.$eval(amountInput,el=>parseFloat(getComputedStyle(el).borderRadius)>0));
      await page.screenshot({path:path.join(output,'agricultural-motor-terms-'+width+'.png')});
    }
    await click(page,'Use a percentage instead');
    assert.equal(await page.$(amountInput),null);
    await page.type(percentInput,'101');
    await page.click('[data-cover-terms-save]');
    assert.equal(await page.$eval(percentInput,el=>el.getAttribute('aria-invalid')),'true');
    await page.click(percentInput,{clickCount:3});
    await page.keyboard.press('Backspace');
    await page.type(percentInput,'12,5');
    rejectCoverSave=true;
    await page.click('[data-cover-terms-save]');
    await page.waitForSelector(limitDialog+' [role=alert]');
    assert.equal(await page.$('[data-insurance-overview]'),null);
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'First loss',percent:'12.5'}]);
    await page.setViewport({width:1920,height:1080});
    await openSectionTile(page,'Policy schedule','insurance');
    await click(page,'12.5%');
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    assert.equal(await page.$(amountInput),null);
    await click(page,'Add a rand amount too');
    await page.type(amountInput,'50000');
    await saveCoverToOverview();
    assert.equal(insuranceAnswers.cover,'Agricultural motor');
    assert.equal(insuranceAnswers.agriculturalMotorLevel,'Comprehensive');
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'First loss',percent:'12.5',limit:'50000'}]);
    await openPaperwork('insurance');
    await openSectionTile(page,'Policy schedule','insurance');
    await page.waitForSelector('button[aria-label="'+basis+' — First loss"]');
    await click(page,'R 50');
    assert.equal(await page.$eval(amountInput,el=>el.value),'50 000');
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    await page.click(limitDialog+' details:has(input[name="declared"]) summary');
    await page.type(limitDialog+' input[name="declared"]','75000');
    await page.click(limitDialog+' [data-modal-close]');
    await chooseAgriculturalDetail(basis,'Full value');
    await click(page,'Keep existing limit');
    await click(page,'R 50');
    await page.click(limitDialog+' details:has(input[name="declared"]) summary');
    await page.type(limitDialog+' input[name="declared"]','60000');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'Full value',percent:'12.5',limit:'50000',declared:'60000'}]);
    await openPaperwork('insurance');
    await openSectionTile(page,'Policy schedule','insurance');
    await chooseAgriculturalDetail(basis,'First loss');
    await click(page,'Clear existing limit');
    await chooseAgriculturalDetail(level,'Third party only');
    assert.equal(await page.$('button[aria-label^="Agricultural motor limit basis"]'),null);
    await returnToOverview(page,'insurance');
    assert.ok(!(await tileNames()).includes('Sum insured'),'Liability-only cover omits asset value');
    await openSectionTile(page,'Terms and limits','insurance');
    await financeInput('Liability limit');
    await click(page,'Edit Agricultural motor terms');
    const termDialog='[role=dialog]:has(> footer button[type=submit][form])';
    await page.waitForSelector(termDialog+' summary');
    assert.deepEqual(await page.$$eval(termDialog+' summary strong',nodes=>nodes.map(el=>el.textContent)),
      ['Where and when the limit applies','Wording and excess','Schedule dates']);
    assert.equal(await page.$(termDialog+' input[name="declared"]'),null);
    await page.click(termDialog+' details:has(textarea[name="wording"]) summary');
    await page.type(termDialog+' textarea[name="wording"]','Test wording');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',wording:'Test wording'}]);
    await openPaperwork('insurance');
    assert.equal(await page.$eval('[data-insurance-section="Notes"] small',el=>el.textContent),'Review at renewal');
    await insuranceStatus('Unknown');
    assert.equal(await page.$eval('[data-insurance-section="Insurance status"]',el=>el.dataset.state),'deferred');
    await insuranceStatus('Not applicable');
    assert.deepEqual(await tileNames(),['Insurance status','Notes','Documents']);
    console.log('PASS owner insurance sections, explicit status, notes, documents, group and individual listing, zero and liability-only cover');
    assert.deepEqual(errors,[]);
    console.log('PASS details pages, visible controls, no scrolling at 1920/1366/430, back navigation, 106% tracking setup including 125% browser sizing, visible pairing headings, app sharing, back navigation and no accidental mutations');
  } finally {
    if(browser)await browser.close();
    if(server&&server.exitCode===null){const stopped=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await stopped;}
    if(fixtureCreated)await fs.rm(fixture,{recursive:true,force:true});
    await fs.rm(path.join(root,'.next/types/app/compact-details-validation'),{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
