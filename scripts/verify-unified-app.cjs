const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const log = fs.openSync('/tmp/atasset-unified-install-next.log','w');
const origin='http://localhost:3436';
const server=cp.spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3436'],{detached:true,stdio:['ignore',log,log],env:{...process.env,DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:15499/fixture',BETTER_AUTH_SECRET:'local-only-app-install-fixture-never-used-in-production',NEXT_TELEMETRY_DISABLED:'1'}});
(async()=>{
 let browser;
 try{
  const deadline=Date.now()+100000;
  while (!fs.readFileSync('/tmp/atasset-unified-install-next.log','utf8').includes('Ready in')){
    if (server.exitCode!==null || Date.now()>deadline) throw Error('Local server failed to start');
    await new Promise(r=>setTimeout(r,200));
  }
  browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
  const page=await browser.newPage();
  await page.setViewport({width:844,height:390,isMobile:true,hasTouch:true,isLandscape:true});
  const cdp=await page.createCDPSession();
  await page.goto(origin+'/auth',{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForSelector('link[rel="manifest"]');
  const manifest=await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors,[]);
  const identity=JSON.parse(manifest.data);
  assert.equal(identity.name,'atASSET');
  assert.equal(identity.scope,'/');
  assert.equal(identity.start_url,'/');
  for (const item of identity.icons) {
    const dimensions=await page.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();return img.naturalWidth+'x'+img.naturalHeight;},item.src);
    assert.equal(dimensions,item.sizes);
  }
  const reasons=await cdp.send('Page.getInstallabilityErrors');
  console.log(JSON.stringify({manifest:manifest.url,icons:identity.icons.map(x=>x.sizes),installabilityErrors:reasons.installabilityErrors}));
  assert.equal(reasons.installabilityErrors.length,0);
  for (const role of ['dealer','middleman','owner-app','field-manager']) {
    const manifestResponse = await fetch(origin+'/'+role+'/manifest.webmanifest', {redirect:'manual'});
    assert.equal(manifestResponse.status,307);
    assert.equal(new URL(manifestResponse.headers.get('location'), origin).pathname,'/manifest.webmanifest');
    await page.goto(origin+'/'+role+'/login', {waitUntil:'domcontentloaded',timeout:120000});
    assert.equal(new URL(page.url()).pathname, '/auth');
    assert.equal(await page.$('[data-app-shell]'), null);
    assert.equal(await page.$eval('link[rel="manifest"]',e=>new URL(e.href).pathname), '/manifest.webmanifest');
  }
  const post = await fetch(origin+'/owner-app/assets', {method:'POST',redirect:'manual'});
  assert.equal(post.status,410);
  assert.equal(post.headers.get('location'),null);
  console.log('Former role apps use the website login, install identity and permissions boundary.');
 }finally{
  if(browser) await browser.close();
  try{process.kill(-server.pid,'SIGTERM')}catch{}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
