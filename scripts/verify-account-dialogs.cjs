/* Render real account components against isolated fixture APIs. Never signs into production. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium');
const data=require('../tests/fixtures/account-dialog-data.json');
// Exercise history with a real completion and an unresolved problem.
data.asset.completedMaintenanceRecords=[{...data.asset.nextMaintenance,id:'history-completed',title:'Completed service fixture',status:'done',computedStatusLabel:'Done',completedAtIso:'2026-10-23T10:00:00Z',completedNotes:'Mechanic: Gerald',completedBy:'Gerald'}];
data.asset.loggedProblems=[{id:'history-problem',summary:'Oil leak fixture',note:'Inspect the seal',createdAtIso:'2026-10-24T10:00:00Z',notedAtIso:null,operatorName:'Owner'}];
const root=path.resolve(__dirname,'..');
async function main(){
  const routes=['app/account-dialog-validation','app/owner-app/account-dialog-validation'];
  const output=path.join(root,'.next/account-dialog-validation');
  let server,browser;
  try {
    const source=await fs.readFile(path.join(root,'tests/fixtures/account-dialog-page.tsx'),'utf8');
    for(const route of routes){await fs.mkdir(path.join(root,route));await fs.writeFile(path.join(root,route,'page.tsx'),route.includes('owner-app')?source.replaceAll("'../../", "'../../../"):source);}
    server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3036'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'local-fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'local-account-dialog-fixture-secret'},stdio:['ignore','pipe','pipe']});
    await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(t);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(t);reject(Error('Next exited '+code));});});
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
    const page=await browser.newPage(),errors=[],mutations=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setRequestInterception(true);
    let groupOpens = 0;
    page.on('request',r=>{
      const u=new URL(r.url());
      if(!u.pathname.startsWith('/api/'))return r.continue();
      // The native shell renews its session on mount. Stub that lifecycle call
      // separately; every business-data mutation must still fail this check.
      if(u.pathname==='/api/owner-app/session')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});
      if(u.pathname==='/api/asset-leads/member-0' && r.method()==='PATCH' && r.postData()==='{"groupOpened":true}'){
        groupOpens++;
        return r.respond({status:200,contentType:'application/json',body:'{"ok":true}'});
      }
      if(!['GET','HEAD'].includes(r.method()))mutations.push({path:u.pathname,method:r.method()});
      // Leads mounts the private Parts inbox alongside asset leads. Keep its
      // response shape realistic so this read-only dialog fixture can render.
      if(u.pathname==='/api/parts-network' && r.method()==='GET')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({invitations:[],enquiries:[],shared:[]})});
      const body=u.pathname.startsWith('/api/dealer-cost-proposals/')?{ok:true,action:'store',invoice:data.invoice}:{ok:true,asset:data.asset,assets:[data.asset],items:[],notifications:[],permissions:data.asset.permissions};
      return r.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.evaluateOnNewDocument(()=>{
      // Match the canonical canvas test: CDP changes innerWidth but not outerWidth.
      Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
    });
    async function clickText(text){await page.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t||b.querySelector('strong')?.textContent===t),{},text);await page.evaluate(t=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t||b.querySelector('strong')?.textContent===t).click(),text);}
    async function capture(name,closeSelector){
      await page.waitForSelector(closeSelector);
      await page.evaluate(()=>document.fonts.ready);
      const geometry=await page.$eval(closeSelector,button=>{
        const r=button.getBoundingClientRect(),s=getComputedStyle(button);
        const dialog=button.closest('[role="dialog"],[role="alertdialog"]');
        const surface=dialog?.matches('[data-website-overlay]')?dialog.firstElementChild:dialog;
        return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,vw:innerWidth,vh:innerHeight,radius:parseFloat(s.borderRadius),size:parseFloat(s.width),overflow:surface?surface.scrollWidth-surface.clientWidth:0};
      });
      await page.screenshot({path:path.join(output,name+'.png'),fullPage:false});
      assert.ok(geometry.x>=-1&&geometry.y>=-1&&geometry.right<=geometry.vw+1&&geometry.bottom<=geometry.vh+1,`${name}: close button reachable ${JSON.stringify(geometry)}`);
      assert.ok(geometry.radius<geometry.size/2,`${name}: owner-style square close button`);
      assert.ok(geometry.overflow<=2,`${name}: horizontal dialog overflow ${geometry.overflow}`);
    }
    for(const [route,width,height] of [['/account-dialog-validation',1440,900],['/owner-app/account-dialog-validation',430,740],['/owner-app/account-dialog-validation',768,700]]){
      await page.setViewport({width,height});
      async function visit(view){await page.goto('http://127.0.0.1:3036'+route+'?view='+view,{waitUntil:'networkidle0',timeout:120000});}
      await visit('cost');await page.waitForFunction(()=>document.body.textContent.includes('Example maintenance supplier'));
      await capture(`cost-${width}`,'[role="dialog"] button[aria-label="Close dealer or supplier cost decision"]');
      await page.click('[role="dialog"] button[aria-label="Close dealer or supplier cost decision"]');await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));
      await visit('correction');await clickText('Update serial number');await capture(`correction-${width}`,'[aria-label="Close correction form"]');
      await visit('schedule');await clickText('Service');await capture(`schedule-trigger-${width}`,'[aria-label="Close maintenance trigger selection"]');
      await clickText('Specific date');await capture(`schedule-form-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Next');
      await page.waitForSelector('input[aria-label="Reminder amount"]');
      await page.click('button[aria-label="Reminder unit"]');
      await page.waitForSelector('[role="option"]');
      await page.click('[role="option"]:nth-child(2)');
      assert.equal(await page.$eval('button[aria-label="Reminder unit"]',el=>el.textContent.trim()),'weeks');
      await page.$eval('input[aria-label="Reminder amount"]',el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,'-1');el.dispatchEvent(new Event('input',{bubbles:true}));});
      await clickText('Next');
      assert.ok(await page.$('input[aria-label="Reminder amount"]'),'Invalid reminder cannot advance');
      await page.$eval('input[aria-label="Reminder amount"]',el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,'7');el.dispatchEvent(new Event('input',{bubbles:true}));});
      await clickText('Next');await clickText('Repeat');
      await page.waitForSelector('input[aria-label="Repeat interval"]');
      await capture(`schedule-repeat-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Next');await page.waitForSelector('textarea[aria-label="Notes"]');
      await capture(`schedule-notes-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Back');assert.ok(await page.$('input[aria-label="Repeat interval"]'),'Back preserves repeat settings');
      await clickText('Cancel');await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));
      await visit('schedule');await clickText('Checkup');await clickText('Usage');
      await page.waitForSelector('input[aria-label="Due usage"]');
      await capture(`schedule-usage-${width}`,'[aria-label="Close maintenance form"]');
      await page.keyboard.press('Escape');await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));

      await visit('tracker-app');await page.waitForSelector('button[aria-label^="Manage 2023"]');await page.click('button[aria-label^="Manage 2023"]');
      await capture(`tracker-manage-${width}`,'[aria-label="Close tracking management"]');
      await page.click('[aria-label="Close tracking management"]');
      await page.click('[aria-label="View maintenance history"]');
      await capture(`tracker-history-${width}`,'[aria-label="Close maintenance history"]');
      assert.equal(await page.$eval('#maintenance-history-title',n=>n.textContent),'Asset history');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Completed service fixture')),'History records appear immediately');
      await page.evaluate(()=>[...document.querySelectorAll('summary')].find(n=>n.textContent.includes('Completed service fixture')).click());
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Mechanic: Gerald')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed by Gerald')),'Do not repeat mechanic attribution');
      await page.type('[aria-label^="Search maintenance history"]','no-such-record');
      await page.waitForFunction(()=>document.body.textContent.includes('No matching records'));
      await clickText('Reset filters');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Completed service fixture')));
      await clickText('Problems & notes');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Oil leak fixture')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed service fixture')));
      await clickText('All');
      await page.select('[aria-label="History date range"]','custom');
      await page.waitForSelector('[aria-label^="Maintenance history from date"]');
      await page.select('[aria-label="History date range"]','all');
      await page.click('[aria-label="Close maintenance history"]');
      await page.waitForSelector('[class*="openProblemsButton"]');
      await page.click('[class*="openProblemsButton"]');
      await page.waitForSelector('#maintenance-history-title');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Open problems')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed service fixture')));
      await page.click('[aria-label="Close maintenance history"]');
      const savedProblems=data.asset.loggedProblems;
      data.asset.loggedProblems=[];
      await page.click('[aria-label="View maintenance history"]');
      await page.waitForSelector('#maintenance-history-title');
      await clickText('Problems & notes');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('No problems or notes yet')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('No matching records')));
      await capture(`tracker-history-empty-${width}`,'[aria-label="Close maintenance history"]');
      data.asset.loggedProblems=savedProblems;
      await visit('showroom');await clickText('Manage advert');
      await capture(`showroom-${width}`,'[aria-label="Close advert manager"]');
      console.log(`PASS real account dialogs at ${width}x${height}`);
    }
    // Cover the website card as well as native app modals. The three actions,
    // long asset title and recurring schedule reproduce the reported layout pressure.
    for (const [width,native] of [[1920,false],[1440,false],[1024,false],[768,false],[430,false],[768,true],[430,true]]) {
      await page.setViewport({width,height:1080});
      await page.goto('http://127.0.0.1:3036'+(native?'/owner-app':'')+'/account-dialog-validation?view='+(native?'tracker-app':'tracker'),{waitUntil:'networkidle0',timeout:120000});
      await page.waitForSelector('button[aria-label^="Manage 2023"]');
      await page.evaluate(()=>document.fonts.ready);
      const result=await page.evaluate(()=>{
        const card=document.querySelector('[class*="trackerExpandedCard"]');
        const header=card.querySelector('[class*="trackerExpandedHeader"]');
        const bounds=card.getBoundingClientRect();
        const targets=[header,...header.querySelectorAll('button,[class*="trackerStatusValue"]'),...card.querySelectorAll('[class*="assetDetailRow"]')];
        const clipped=targets.filter(el=>{const r=el.getBoundingClientRect();return r.left<bounds.left-2||r.right>bounds.right+2||el.scrollWidth>el.clientWidth+2;}).map(el=>el.textContent.trim());
        const cutValues=[...card.querySelectorAll('[class*="assetDetailRow"] > strong')].filter(el=>el.scrollHeight>el.clientHeight+2).map(el=>el.textContent);
        const actionRects=[...header.querySelectorAll('button')].map(el=>el.getBoundingClientRect());
        const overlaps=actionRects.some((r,i)=>actionRects.slice(i+1).some(s=>r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top));
        card.scrollIntoView({block:'start'});
        return {clipped,cutValues,overlaps,actions:actionRects.length,compactActions:actionRects.every(r=>r.height<=96),viewportFits:bounds.left>=-2&&bounds.right<=innerWidth+2};
      });
      await page.screenshot({path:path.join(output,`tracking-card-${native?'app':'website'}-${width}.png`),fullPage:false});
      assert.equal(result.viewportFits,true,`Tracking card must fit viewport at ${width}`);
      assert.deepEqual(result.clipped,[],`Tracking card overflow at ${width}`);
      assert.deepEqual(result.cutValues,[],`Tracking detail values clipped at ${width}`);
      assert.equal(result.overlaps,false,`Tracking actions overlap at ${width}`);
      assert.equal(result.compactActions,true,`Tracking actions must remain compact at ${width}`);
      assert.equal(result.actions,3,'Service, History and Manage must all be tested');
      console.log(`PASS expanded ${native?'app':'website'} tracking card at ${width}px`);
    }
    // Regression for desktop Leads nested inside a narrower outer card.
    for (const width of [1920,1440,1024,768,430]) {
      await page.setViewport({width,height:1080});
      await page.goto('http://127.0.0.1:3036/account-dialog-validation?view=leads',{waitUntil:'networkidle0',timeout:120000});
      const summary = await page.$eval('[aria-label="Shared asset summary"]', section =>
        [...section.querySelectorAll('button')].map(button => ({
          title: button.querySelector('[class*="heroSummaryTitle"]').textContent,
          count: Number(button.querySelector('strong').textContent),
        })));
      assert.deepEqual(summary.map(item => item.title), ['New', 'Viewed', 'All shared']);
      assert.deepEqual(summary.map(item => item.count), [0, 2, 2]);
      assert.equal(await page.$('[class*="leadResultSummary"]'), null, 'Shared Assets should list cards directly below the toolbar');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Mark handled')), false);
      await page.$eval('[aria-label="Shared asset summary"] button:nth-child(2)', button => button.click());
      await page.waitForFunction(() => document.querySelector('[aria-label="Shared asset summary"] button:nth-child(2)')?.getAttribute('aria-pressed') === 'true');
      assert.equal(await page.$$eval('[class*="leadStack"] a[href^="/leads?"]', cards => cards.length), summary[1].count);
      await page.$eval('[aria-label="Shared asset summary"] button:nth-child(3)', button => button.click());
      const openLink = 'a[href="/leads?asset=fixture-lead"]';
      assert.equal(await page.$eval(openLink, link => link.textContent.trim()), 'Open');
      // Direct the verified destination to the isolated detail fixture in the new tab.
      const inboxUrl = page.url();
      const detailUrl = inboxUrl.replace('view=leads', 'view=lead-detail');
      await page.$eval(openLink, (link, url) => { link.href = url; }, detailUrl);
      const [target] = await Promise.all([
        browser.waitForTarget(target => target.url() === detailUrl && target.opener() === page.target()),
        page.click('a[href="' + detailUrl + '"]'),
      ]);
      const detailTab = await target.page();
      assert.equal(await detailTab.evaluate(() => window.opener === null), true);
      assert.equal(page.url(), inboxUrl);
      await detailTab.close();
      await page.goto(detailUrl, {waitUntil:'networkidle0'});
      await page.waitForSelector('[data-shared-register-card]');
      const extraActions = await page.$$eval('main a, main button', controls => controls
        .map(control => control.textContent.trim())
        .filter(label => label === 'Back to Shared Assets' || label === 'Remove'));
      assert.deepEqual(extraActions, [], 'Standalone asset details start with the asset card');
      assert.equal(await page.$eval('[aria-controls^="lead-details-"]',button=>button.getAttribute('aria-expanded')),'false','Lead details start collapsed');
      assert.equal(await page.$eval('[id^="lead-details-"]',panel=>panel.hidden),true);
      await clickText('View details');
      await page.waitForFunction(()=>document.querySelector('[aria-controls^="lead-details-"]')?.getAttribute('aria-expanded')==='true');
      assert.equal(await page.$eval('[id^="lead-details-"]',panel=>panel.hidden),false);
      await page.evaluate(()=>document.fonts.ready);
      const result=await page.evaluate(()=>{
        const card=document.querySelector('[data-shared-register-card]');
        const outer=card.closest('article').getBoundingClientRect();
        const bounds=card.getBoundingClientRect();
        const targets=[card.querySelector('[class*="assetTitleBlock"]'),...card.querySelectorAll('[class*="registerActions"] > button, [class*="assetDetailRow"]')];
        const clipped=targets.filter(el=>{const r=el.getBoundingClientRect();return r.left<bounds.left-2||r.right>bounds.right+2||el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2;}).map(el=>el.textContent.trim());
        // Register prices use a tight line height. Measure the rendered text
        // against the card and any clipping ancestors, including in canvas zoom.
        const amount=card.querySelector('[class*="leadValueBlock"] strong');
        const range=document.createRange();
        range.selectNodeContents(amount);
        const textBounds=range.getBoundingClientRect();
        for(let node=amount;node;node=node.parentElement){
          const box=node.getBoundingClientRect(), style=getComputedStyle(node);
          const checkX=node===card || style.overflowX!=='visible';
          const checkY=node===card || style.overflowY!=='visible';
          if((checkX && (textBounds.left<box.left-2 || textBounds.right>box.right+2)) ||
             (checkY && (textBounds.top<box.top-2 || textBounds.bottom>box.bottom+2))){
            clipped.push(amount.textContent.trim());
            break;
          }
          if(node===card) break;
        }
        const buttons=[...card.querySelectorAll('[class*="registerActions"] > button')];
        const rects=buttons.map(el=>el.getBoundingClientRect());
        const overlaps=rects.some((r,i)=>rects.slice(i+1).some(s=>r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top));
        card.scrollIntoView({block:'start'});
        return {clipped,overlaps,actions:buttons.map(button=>button.textContent.trim()),contained:bounds.left>=outer.left-2&&bounds.right<=outer.right+2};
      });
      await page.screenshot({path:path.join(output,`lead-card-website-${width}.png`),fullPage:false});
      assert.deepEqual(result.clipped,[],`Lead content clipped at ${width}`);
      assert.equal(result.overlaps,false,`Lead actions overlap at ${width}`);
      assert.equal(result.contained,true,`Lead card exceeds its outer card at ${width}`);
      assert.deepEqual(result.actions,['Share','Hide details','Manage'],'Share, Hide details and Manage must all fit');
      await clickText('Hide details');
      await page.waitForFunction(()=>document.querySelector('[aria-controls^="lead-details-"]')?.getAttribute('aria-expanded')==='false');
      await page.click('[data-shared-register-card] [aria-label="Manage lead"]');
      await page.waitForSelector('[data-manage-action="sendNote"]');
      await page.click('[data-manage-action="sendNote"]');
      await page.waitForSelector('#lead-note-title');
      assert.equal(await page.$eval('#lead-note-title',node=>node.textContent.trim()),'Send note');
      await page.keyboard.press('Escape');
      const previousOpens = groupOpens;
      await page.goto(inboxUrl.replace('view=leads','view=lead-group'), {waitUntil:'networkidle0'});
      assert.equal(groupOpens, previousOpens + 1, 'Opening the group records one share receipt');
      await page.waitForSelector('[data-shared-register-group]');
      assert.equal(await page.$('[data-shared-register-card]'),null);
      await page.click('[data-shared-register-group] button[aria-expanded="false"]');
      await page.waitForSelector('[data-shared-register-card]');
      assert.equal(await page.$$eval('[data-shared-register-card]', cards=>cards.length),9);
      assert.equal(await page.$$eval('[data-shared-register-card] a[target="_blank"]',links=>links.filter(a=>a.textContent.trim()==='Open').length),0);
      await page.$eval('[aria-controls="lead-details-member-4"]',button=>button.click());
      assert.equal(await page.$eval('#lead-details-member-4',panel=>panel.hidden),false);
      assert.equal(await page.$eval('#lead-details-member-0',panel=>panel.hidden),true);
      console.log(`PASS dealer details toggle and Manage Send note at ${width}px`);
    }
    assert.deepEqual(errors,[],'Browser runtime errors');
    assert.deepEqual(mutations,[],'Read-only fixture review must not submit mutations');
  } finally {
    if(browser)await browser.close();
    for(const route of routes){await fs.rm(path.join(root,route),{recursive:true,force:true});await fs.rm(path.join(root,'.next/types',route),{recursive:true,force:true});}
    if(server)server.kill();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
