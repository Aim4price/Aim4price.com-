/* Populated Asset Register browser checks; all account and asset responses are local fixtures.
 * Run separately from verify-website-canvas.cjs because both own the temporary fixture route.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const output = process.env.CANVAS_OUTPUT_DIR || path.join(root, '.next/directory-sharing-validation');
const user = { id:'canvas-fixture', name:'Canvas Test Owner', email:'canvas@example.invalid', accountType:'owner', accountSubtype:null };
const profile = { userId:user.id,name:user.name,displayName:user.name,email:user.email,accountType:'owner',accountSubtype:'',logoUrl:'',extraPhotoUrls:[],businessName:'Test farm',phone:'',province:'Gauteng',townCity:'Test town',addressLine1:'',addressLine2:'',websiteUrl:'',vatNumber:'',notes:'',marketplaceSellerName:'',marketplacePhone:'',marketplaceEmail:'',marketplaceLocation:'',partnerServices:'',partnerBrandFocus:'',partnerDescription:'',partnerDirectoryStatus:'inactive',partnerLatitude:null,partnerLongitude:null,partnerServiceRadiusKm:null,discoveryParticipationEnabled:false,partnerDirectoryEnabled:false,createdAtIso:null,updatedAtIso:null };
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function check(browser, url) {
  const page=await browser.newPage(); const errors=[]; const requests=[];
  const roleActions = {
    Dealer: ['upload'], Accountant: ['classify','books','dispose','upload','history'],
    Financier: ['confirmStatus','agreement','balance','settle','assetIdentity','serialNumber','viewDocuments','upload','addPhotos','history'], Insurer: ['cover','upload','history'],
    'Licence renewal partner': ['assetIdentity','yearModel','licence','upload','history','serialNumber','addPhotos'],
  };
  let expectedAudience, expectedScope;page.on('pageerror',e=>errors.push(e.message));
  const make=(id,title,value,extra={})=>({id,userId:user.id,registerId:'canvas-register',title,kind:'tractor',value,selectedValueExVat:value,aim4priceValueExVat:value,replacementPriceExVat:500000,selectedMethod:'aim4price',specsJson:{},brandName:'New Holland',modelName:'TT4.90',equipmentFamilyKey:'tractor',equipmentFamilyLabel:'Tractors',yearModel:2022,hours:1276,condition:'good',note:'',serialNumber:'',marketplaceStatus:'draft',photos:[],documents:[],createdAtIso:'2026-09-13T00:00:00Z',updatedAtIso:'2026-09-13T00:00:00Z',...extra});
  const assets=[make('member','2018 Massey Ferguson 4708',194438),make('member2','Farm trailer',15000,{specsJson:{assetFlagged:true}}),make('normal','2022 New Holland TT4.90 4WD Openstation',327133),make('live','Year Unknown Zimmatic 6-Tower + Overhang',459000,{marketplaceStatus:'live',isPublishedToMarketplace:true})];
  let groups=[{id:'umbrella',userId:user.id,registerId:'canvas-register',name:'Asset umbrella',valueMode:'separate',isFlagged:false,members:[{assetId:'member',role:'primary',relationship:'primary',countsTowardTotal:true,sortOrder:0},{assetId:'member2',role:'member',relationship:'works_with',countsTowardTotal:true,sortOrder:1}],createdAtIso:'2026-09-13T00:00:00Z',updatedAtIso:'2026-09-13T00:00:00Z'}];
  await page.evaluateOnNewDocument(()=>{Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth}); localStorage.setItem('aim4price.website-canvas.v2',JSON.stringify({mode:'auto'}));});
  await page.setRequestInterception(true);
  page.on('request',request=>{
    const target=new URL(request.url());
    if(target.pathname.startsWith('/api/')) {
      requests.push(target.pathname);
      if (target.pathname === '/api/partners') {
        assert.equal(target.searchParams.get('scope'), 'internal');
        const roles = {finance: ['Accountant', 'Financier'], insurance: ['Insurer'], dealer: ['Dealer'], licensing: ['Licence renewal partner']};
        const audience = target.searchParams.get('audience');
        if (target.searchParams.get('type') === 'finance') assert.equal(audience,expectedAudience);
        const partners = roles[target.searchParams.get('type')].filter(role=>!audience || role===audience).map(shareAudience => ({
          userId: 'account-' + shareAudience, businessName: 'Test ' + shareAudience, shareAudience,
          partnerType: target.searchParams.get('type'), townCity: 'George', province: 'Western Cape',
          phone: '', email: '', websiteUrl: '', addressLine1: '', services: '', logoUrl: '',
        }));
        return request.respond({status:200, contentType:'application/json', body:JSON.stringify({ok:true, partners})});
      }
      if (target.pathname === '/api/asset-share-links/leads' && request.method() === 'POST') {
        const bytes = request.postData() || Buffer.from((request.postDataEntries() || []).map(e=>e.bytes || '').join(''), 'base64').toString();
        assert.ok(bytes.includes('name="internalRecipientId"\r\n\r\naccount-'+expectedAudience+'\r\n'));
        assert.ok(bytes.includes('"audience":"'+expectedAudience+'"'));
        const details = JSON.parse(bytes.match(/name="details"\r\n\r\n([^\r]+)\r\n/)[1]);
        if (expectedScope === 'register') assert.ok(details.registerName?.trim(), 'Register shares carry their display name');
        else assert.equal(details.registerName, undefined);
        assert.deepEqual(details.roleActions.sort(), [...roleActions[expectedAudience]].sort());
        assert.equal(Object.hasOwn(details, 'documentIds'), false);
        assert.equal(details.downloadReports, true);
        assert.equal(details.permissions.serialNumber, expectedAudience === 'Dealer');
        assert.equal(details.includeGroupFigures, expectedAudience === 'Financier' || expectedAudience === 'Insurer');
        return request.respond({status:200, contentType:'application/json', body:JSON.stringify({share:{token:'fixture-share'}})});
      }
      if(target.pathname==='/api/asset-groups' && request.method()==='PATCH') {const data=JSON.parse(request.postData());groups=groups.map(g=>({...g,isFlagged:data.isFlagged}));}
      const body=target.pathname==='/api/me'?{ok:true,signedIn:true,user}:target.pathname==='/api/account-profile'?{ok:true,profile}:{ok:true,register:{id:'canvas-register',name:'Test farm'},items:assets,assets,groups,registers:[{id:'canvas-register',name:'Test farm'}],notifications:[],listings:[],storages:[],recentEvents:[],recentFuelSlips:[],requests:[],budgets:[],scanPin:{enabled:false,hasPin:false},enabled:false,hasPin:false};
      return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    }
    if(request.resourceType()==='media')return request.abort();return request.continue();
  });
  const click = async text => {
    assert.ok(await page.evaluate(t => { const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t && !b.disabled); if (!button) return false; button.click(); return true; }, text), `Missing button: ${text}`);
  };
  const clickText = async label => {
    const control = await page.waitForFunction(text => [...document.querySelectorAll('button')].find(b =>
      !b.disabled && (b.textContent.trim() === text || b.querySelector('strong')?.textContent === text)), {}, label);
    await control.evaluate(button => button.click());
  };
  async function enableMouseHover() {
    await page.evaluate(() => {
      const pointer = '(hover: hover) and (pointer: fine)';
      if (matchMedia(pointer).matches) return;
      // The headless shell dispatches mouse events but reports no primary pointer.
      for (const sheet of document.styleSheets) {
        if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
        for (const layer of sheet.cssRules) {
          if (layer.name !== 'aim4price-action-hover') continue;
          for (const rule of layer.cssRules) {
            if (rule.media?.mediaText.includes(pointer)) {
              rule.media.mediaText = rule.media.mediaText.replace(' and ' + pointer, '');
            }
          }
        }
      }
    });
  }

  async function assertContainedFeedback(selector) {
    await page.hover(selector);
    await page.waitForFunction(selector => {
      const el = document.querySelector(selector);
      const style = getComputedStyle(el);
      return el.matches(':hover') && style.boxShadow.includes('inset') &&
        style.boxShadow.split(/,(?![^()]*\))/).every(shadow => shadow.includes('inset')) &&
        parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth) <= 0;
    }, {timeout: 4000}, selector).catch(cause => { throw new Error('Clipped hover on ' + selector, {cause}); });

    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await page.focus(selector);
    const focusedInside = await page.$eval(selector, el => {
      const style = getComputedStyle(el);
      return {visible: el.matches(':focus-visible'), width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset)};
    });
    assert.ok(focusedInside.visible && focusedInside.width > 0 && focusedInside.width + focusedInside.offset <= 0,
      'Clipped or missing keyboard focus on ' + selector + ' ' + JSON.stringify(focusedInside));
  }

  async function assertSingleLineOptions(role) {
    await page.evaluate(() => document.fonts.ready);
    const problems = await page.$eval('[data-permission-groups]', grid => {
      const bounds = grid.getBoundingClientRect();
      return [...grid.querySelectorAll('legend, label strong, [data-permission-toolbar] span')].flatMap(title => {
        const range = document.createRange();
        range.selectNodeContents(title);
        const text = range.getBoundingClientRect();
        const card = title.closest('label, fieldset').getBoundingClientRect();
        const outOfBounds = text.left < card.left - 1 || text.right > card.right + 1 ||
          card.left < bounds.left - 1 || card.right > bounds.right + 1;
        return range.getClientRects().length === 1 && !outOfBounds ? [] : [{
          label: title.textContent, lines: range.getClientRects().length, textWidth: text.width, cardWidth: card.width,
          columns: getComputedStyle(grid).gridTemplateColumns, gridWidth: grid.clientWidth,
        }];
      });
    });
    assert.deepEqual(problems, [], role + ' headings and options must fit on one line');
  }
  async function assertDesktopShareHeader(control) {
    const metrics = await page.$eval(control, el => {
      const dialog = el.closest('dialog, [role="dialog"]');
      const header = dialog.firstElementChild;
      const subject = header.querySelector('p');
      return {
        block: parseFloat(getComputedStyle(dialog).paddingTop),
        inline: parseFloat(getComputedStyle(dialog).paddingLeft),
        divider: parseFloat(getComputedStyle(header).paddingBottom),
        title: parseFloat(getComputedStyle(header.querySelector('h2, h3')).fontSize),
        subject: subject ? parseFloat(getComputedStyle(subject).fontSize) : null,
      };
    });
    assert.deepEqual(metrics, {block: 24, inline: 32, divider: 16, title: 32, subject: metrics.subject === null ? null : 16},
      'Sharing steps should use the same desktop type sizes and header padding');
  }
  async function assertChoiceLayout() {
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.$eval('[data-asset-link-dialog]', dialog => {
      const [header, body, footer] = dialog.children;
      const grid = body.querySelector('[data-link-password-choices]') || body.querySelector('[data-access-start]').parentElement;
      const scale = dialog.getBoundingClientRect().width / parseFloat(getComputedStyle(dialog).width);
      const bounds = el => el.getBoundingClientRect();
      const field = body.querySelector('input[autocomplete="new-password"]')?.parentElement;
      const aligned = el => Math.abs(bounds(el).left - bounds(header).left) <= scale &&
        Math.abs(bounds(el).right - bounds(header).right) <= scale;
      const last = field?.parentElement || grid;
      return {
        aligned: [grid, field, footer].filter(Boolean).every(aligned),
        balancedInset: Math.abs((bounds(header).left - bounds(dialog).left) -
          (bounds(dialog).right - bounds(header).right)) <= scale,
        actionAligned: !footer || Math.abs(bounds(footer.querySelector('button:last-child')).right - bounds(grid).right) <= scale,
        scrollbar: getComputedStyle(body).scrollbarWidth,
        gutter: getComputedStyle(body).scrollbarGutter,
        pageGutter: getComputedStyle(document.documentElement).scrollbarGutter,
        horizontalOverflow: body.scrollWidth - body.clientWidth,
        cardHeight: Math.round(bounds(grid.firstElementChild).height / scale),
        footerGap: footer ? Math.round((bounds(footer).top - bounds(last).bottom) / scale) : null,
      };
    });
    assert.ok(layout.aligned, 'Choice cards, input and footer should align with the header');
    assert.ok(layout.balancedInset, 'The dialog should use equal side insets');
    assert.ok(layout.actionAligned, 'The primary action should align with the final card');
    assert.equal(layout.scrollbar, 'none');
    assert.equal(layout.gutter, 'auto');
    assert.equal(layout.pageGutter, 'auto');
    assert.ok(layout.horizontalOverflow <= 1);
    assert.ok(layout.cardHeight >= 88 && layout.cardHeight <= 96, JSON.stringify(layout));
    if (layout.footerGap !== null) assert.equal(layout.footerGap, 16);
  }
  async function assertPermissionSpacing(role) {
    const spacing = await page.$eval('[data-permission-groups]', groups => {
      const dialog = groups.closest('[role="dialog"]');
      const header = dialog.firstElementChild;
      const scale = dialog.getBoundingClientRect().width / parseFloat(getComputedStyle(dialog).width);
      const gap = (above, below) =>
        Math.round((below.getBoundingClientRect().top - above.getBoundingClientRect().bottom) / scale);
      return {
        titleToSubject: gap(header.querySelector('h3'), header.querySelector('p')),
        dividerToBody: groups.previousElementSibling
          ? Math.round(parseFloat(getComputedStyle(groups.parentElement).paddingTop))
          : gap(header, groups.querySelector('legend')),
        selectAllToFooter: gap(groups.querySelector('[data-permission-toolbar] label'), dialog.querySelector('[data-access-footer]')),
      };
    });
    assert.deepEqual(spacing, {titleToSubject: 8, dividerToBody: 16, selectAllToFooter: 16},
      role + ' must use the shared desktop permission spacing');
  }
  const categories = ['Finance & accounting', 'Insurance', 'Dealer or Supplier', 'Licence renewal'];
  const paths = [
    ['Finance & accounting','Financier'], ['Finance & accounting','Accountant'],
    ['Insurance','Insurer'], ['Dealer or Supplier','Dealer'], ['Licence renewal','Licence renewal partner'],
  ];
  const financeCards = '[role="dialog"] button[data-tone="finance"] strong';
  async function assertFinanceChoices() {
    await page.waitForFunction(selector=>document.querySelectorAll(selector).length===2,{},financeCards);
    assert.deepEqual(await page.$$eval(financeCards,nodes=>nodes.map(n=>n.textContent)),['Financier','Accountant']);
  }
  const cardMarkup = () => page.$$eval('[role="dialog"] button[data-tone]', cards => cards.map(card => card.outerHTML));
  for (const width of [1440, 390]) {
    await page.setViewport({width,height:900,deviceScaleFactor:1});
    for (const scope of ['asset','register','group']) {
      expectedScope = scope;
      await page.goto(url+'/directory-sharing-validation',{waitUntil:'networkidle2',timeout:120000});
      await page.waitForSelector('[aria-label="Share Asset umbrella"]');
      if (scope === 'group') await page.click('[aria-label="Share Asset umbrella"]');
      if (scope === 'asset') await page.$eval('#asset-card-normal',card =>
        [...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='Share').click());
      if (scope === 'register') await click('Share');
      if (width === 1440 && scope === 'asset') {
        await assertDesktopShareHeader('[role="dialog"] button[data-tone="link"]');
        await enableMouseHover();
        await assertContainedFeedback('[role="dialog"] button[data-tone="link"]');
      }
      await clickText('Inside Aim4price');
      await page.waitForFunction(()=>document.querySelector('[role="dialog"] h3')?.textContent==='Share inside Aim4price');
      if (width === 1440 && scope === 'asset') await assertDesktopShareHeader('[role="dialog"] button[data-tone="insurance"]');
      const standardCategories = await cardMarkup();
      let standardFinance;
      for (const [category,role] of paths) {
        const actual = await page.$$eval('[role="dialog"] button[data-tone] strong',nodes=>nodes.map(n=>n.textContent));
        assert.deepEqual(actual,categories);
        assert.equal(await page.$eval('[role="dialog"] [data-tone="replacement_quote"] small', el => el.textContent), 'Sold or looks after your asset');
        const finance = category === 'Finance & accounting';
        expectedAudience = role;
        const directoryRequestsBefore = requests.filter(path=>path==='/api/partners').length;
        await clickText(category);
        if (finance) {
          await assertFinanceChoices();
          standardFinance = await cardMarkup();
          assert.equal(requests.filter(path=>path==='/api/partners').length,directoryRequestsBefore);
          await clickText(role);
        }
        await page.waitForFunction(name=>document.querySelector('[aria-label="Available companies"]')?.textContent.includes(name),{},'Test '+role);
        if (finance) {
          const list = await page.$eval('[aria-label="Available companies"]',el=>el.textContent);
          assert.ok(!list.includes(role==='Financier' ? 'Test Accountant' : 'Test Financier'));
        }
        if (width === 1440 && scope === 'asset' && role === 'Dealer') {
          await assertContainedFeedback('[aria-label="Available companies"] button');
        }
        await clickText('Select');
        await clickText('Continue with 1');
        await page.waitForSelector('[aria-label="Choose permissions"]');
        await page.click('[aria-label="Choose permissions"]');
        await page.waitForFunction(name=>document.querySelector('[role="dialog"]')?.textContent.includes(name+' · '),{},'Test '+role);
        const rect=await page.$eval('[role="dialog"]',e=>e.getBoundingClientRect().toJSON());
        assert.ok(rect.left>=-1 && rect.right<=width+1);
        await assertSingleLineOptions(role);
        const checkReceipt = width === 1440
          ? scope === 'asset' || (scope === 'register' && role === 'Dealer')
          : scope === 'asset' && role === 'Financier';
        if (checkReceipt) {
          const consent = 'dialog[open] [data-share-consent]';
          const selectAll = '[data-permission-toolbar] input';
          if (width === 1440) {
            await page.keyboard.press('Tab');
            await page.focus(selectAll);
            assert.ok(await page.$eval(selectAll, el => {
              const ring = getComputedStyle(el.closest('label'));
              return el.matches(':focus-visible') && parseFloat(ring.outlineWidth) > 0 &&
                parseFloat(ring.outlineOffset) + parseFloat(ring.outlineWidth) <= 0;
            }), role + ' select-all focus should fit inside its label');
          }
          await page.click(selectAll);
          if (role === 'Financier' || role === 'Insurer') {
            await page.$$eval('[data-permission-grid] label', labels => {
              const input = labels.find(label => label.textContent.startsWith('Include ')).querySelector('input');
              if (input.checked) throw Error('Select all disclosed group figures');
              input.click();
            });
          }
          await clickText('Continue');
          await page.waitForSelector('dialog[open] textarea');
          await page.type('dialog[open] textarea','Please review the selected assets.');
          await clickText('Continue');
          await page.waitForSelector(consent, {visible:true});
          if (width === 1440) await assertDesktopShareHeader(consent);
          assert.equal(await page.$$eval('dialog[open] input[type="checkbox"]', inputs=>inputs.length), 1);
          assert.equal(await page.$eval('dialog[open] button[type="submit"]', button=>button.disabled), true);
          await page.click(consent);
          await clickText('Share assets');
          const receipt = 'dialog[open]:has([aria-label="Close share confirmation"])';
          await page.waitForSelector(receipt, {visible:true});
          assert.equal(await page.$eval(receipt+' h2', el=>el.textContent), scope==='asset' ? 'Asset shared' : assets.length+' assets shared');
          assert.deepEqual(await page.$$eval(receipt+' dd', rows=>rows.map(el=>el.textContent)), ['Test '+role, role==='Dealer' ? 'Dealer or Supplier' : role]);
          assert.ok(await page.$eval(receipt, el=>el.clientWidth <= 560 && el.scrollWidth === el.clientWidth));
          if (scope === 'asset' && role === 'Financier') {
            await (await page.$(receipt)).screenshot({path:path.join(output, 'share-confirmation-' + width + '.png')});
          }
          if (width === 390) await page.keyboard.press('Escape');
          else await clickText('Done');
          if (scope==='register') await click('Share');
          else await page.$eval('#asset-card-normal',card =>
            [...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='Share').click());
          await clickText('Inside Aim4price');
        } else {
          await page.click('[aria-label="Close Asset link settings"]');
          await page.waitForSelector('[aria-label="Available companies"]');
          await page.click('[aria-label="Back to previous share step"]');
          if (finance) {
            await assertFinanceChoices();
            await page.keyboard.press('Escape');
          }
        }
        await page.waitForSelector('[role="dialog"] button[data-tone]');
      }
      await page.click('[aria-label="Back to share options"]');
      await clickText('Copy link');
      await page.waitForFunction(()=>document.querySelector('[role="dialog"] h3')?.textContent==='Who will receive this link?');
      const directoryRequests = requests.filter(path=>path==='/api/partners').length;
      for (const [category, role] of paths) {
        assert.deepEqual(await cardMarkup(), standardCategories);
        await clickText(category);
        const finance = category === 'Finance & accounting';
        if (finance) {
          await assertFinanceChoices();
          assert.deepEqual(await cardMarkup(), standardFinance);
          await clickText(role);
        }
        await page.waitForSelector('[aria-label="Choose permissions"]');
        if (scope === 'asset' && role === 'Dealer') {
          if (width === 1440) {
            await assertDesktopShareHeader('[data-access-start]');
            await assertContainedFeedback('[aria-label="Close Asset link settings"]');
            await assertContainedFeedback('[aria-label="View only"]');
            await assertContainedFeedback('[data-access-start]');
          }
          await assertChoiceLayout();
          await page.click('[aria-label="View only"]');
          await page.waitForSelector('[data-link-password-choices]');
          if (width === 1440) {
            await assertDesktopShareHeader('[data-link-password-choices] button');
            await assertContainedFeedback('[data-link-password-choices] button:last-child');
            await assertContainedFeedback('[data-access-footer] button:last-child');
          }
          await assertChoiceLayout();
          await clickText('Add a password');
          await page.waitForSelector('input[autocomplete="new-password"]');
          await assertChoiceLayout();
          await clickText('Back');
        } else {
          await page.click('[aria-label="Choose permissions"]');
        }
        const grid = '[data-permission-groups]';
        const selectAll = grid + ' [data-permission-toolbar] input';
        await page.waitForSelector(selectAll);
        assert.equal(await page.$$eval(grid + ' fieldset', groups => groups.length), 4);
        assert.deepEqual(await page.$$eval('[data-access-footer] button', buttons => buttons.map(b => b.textContent)), ['Continue']);
        assert.equal(await page.$(grid + ' button'), null);
        if (width === 1440 && scope === 'asset') {
          await page.setViewport({width:1920,height:870});
          await page.waitForFunction(selector => {
            const body = document.querySelector(selector)?.parentElement;
            return body && body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1;
          }, {}, grid);
          await assertSingleLineOptions(role);
          await assertPermissionSpacing(role);
          if (role === 'Licence renewal partner') {
            const fillsRow = await page.$eval(grid, element => {
              const cards = [...element.querySelectorAll('fieldset')]
                .map(card => card.getBoundingClientRect());
              return cards.length === 4 && cards.every(card => Math.abs(card.top - cards[0].top) <= 1)
                && Math.abs(cards[3].right - element.getBoundingClientRect().right) <= 1;
            });
            assert.ok(fillsRow, 'All four Licence permission groups fill the desktop row');
          }
          await page.screenshot({path:path.join(output, role.replaceAll(' ', '-') + '.png')});
          const dialog = await page.$('[data-asset-link-dialog]');
          for (const dialogWidth of [1100, 768, 390, 320, 300]) {
            await dialog.evaluate((el, px) => el.style.setProperty('width', px + 'px', 'important'), dialogWidth);
            await assertSingleLineOptions(role + ' at dialog width ' + dialogWidth);
          }
          await dialog.evaluate(el => el.style.removeProperty('width'));
          await page.setViewport({width,height:900});
        }
        await assertSingleLineOptions(role);
        await page.click(grid + ' input');
        assert(await page.$eval(selectAll, input => input.indeterminate));
        await page.click(selectAll);
        assert(await page.$$eval(grid + ' label', labels => labels.every(label =>
          label.querySelector('input').checked === !label.textContent.startsWith('Include '))));
        await page.click(selectAll);
        assert(await page.$$eval(grid + ' input', boxes => boxes.every(box => !box.checked)));
        await page.click('[aria-label="Close Asset link settings"]');
        if (finance) {
          await assertFinanceChoices();
          await page.keyboard.press('Escape');
        }
        await page.waitForSelector('[role="dialog"] button[data-tone="insurance"]');
      }
      assert.equal(requests.filter(path=>path==='/api/partners').length, directoryRequests);
      await page.keyboard.press('Escape');
      await page.waitForSelector('[role="dialog"] button[data-tone="link"]');
    }
  }
  assert.ok(!requests.includes('/api/asset-share-links/document-options'));
  assert.deepEqual(errors,[]);
  console.log('PASS matching internal and link recipient cards, all five roles, permissions and Back across asset, group and register sharing at 1440px and 390px');
  await page.close();
}

async function main() {
  await fs.mkdir(output,{recursive:true});
  const external=process.env.CANVAS_TEST_URL;let server,browser;const fixture=path.join(root,'app/directory-sharing-validation');
  try {
    if(!external) {
      await fs.mkdir(fixture);await fs.writeFile(path.join(fixture,'page.tsx'), "'use client';\nimport AssetRegisterClient from '../asset-register/asset-register-client';\nexport default function DirectoryValidation() { return <AssetRegisterClient />; }\n");
      server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3030'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'canvas_validation',PGPASSWORD:'local-validation-only',PGDATABASE:'canvas_validation',BETTER_AUTH_SECRET:'canvas-local-validation-secret-not-for-production'},stdio:['ignore','pipe','pipe']});
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',data=>{if(data.toString().includes('Ready')){clearTimeout(timer);resolve()}});server.stderr.on('data',data=>process.stderr.write(data));server.once('exit',code=>{clearTimeout(timer);reject(Error(`Next exited ${code}`))})});
    }
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true,pipe:true});
    await check(browser,external||'http://127.0.0.1:3030');
  } finally {
    if(browser) await browser.close().catch(() => {});
    if(server) {
      // Remove only the files this runner owns, before stopping Next's worker.
      for(const file of [path.join(fixture,'page.tsx'),path.join(root,'.next/types/app/directory-sharing-validation/page.ts')]) {
        await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error});
      }
      await fs.rmdir(fixture).catch(error=>{if(error.code!=='ENOENT')throw error});
      server.kill();
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});

