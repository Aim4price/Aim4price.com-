/* Desktop user access with synthetic data; no invitations are sent. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const cssMaps={};
const stubs={'components/WebsitePortal':'exports.createPortal=(children,target)=>require("react-dom").createPortal(children,target);','components/SwitchAccountButton':'module.exports=()=>null;', // The real register, edits and header are exercised by verify-desktop-register.cjs.
 'app/asset-register/asset-register-client':'module.exports=({desktopAccess:d})=>require("react").createElement("div",null,...d.data.assets.map(a=>require("react").createElement("article",{key:a.id},require("react").createElement("h2",null,a.title),...["maintenance","documents"].map(section=>require("react").createElement("button",{key:section,onClick:()=>d.onManage(a.id,section)},section=== "maintenance"?"Maintenance":"Documents")))));' , 'components/AppHeader':'module.exports=()=>null;'};
function cssModule(file){
 if(cssMaps[file])return cssMaps[file];
 const prefix='c'+cssIndex+++'_',map={},sheet=postcss.parse(fs.readFileSync(path.join(root,file),'utf8'));
 cssMaps[file]=map;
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
 sheet.walkDecls('composes',decl=>{
  const match=decl.value.match(/^([\w ]+) from ['"](.+)['"]$/);
  assert(match,'Unsupported CSS composition: '+decl.value);
  const dependency=path.posix.normalize(path.posix.join(path.posix.dirname(file),match[2]));
  const composed=cssModule(dependency);
  const key=decl.parent.selector.slice(prefix.length+1);
  assert(map[key],'Missing composed class');
  for(const name of match[1].split(' ')){assert(composed[name],'Missing composed class '+name);map[key]+=' '+composed[name];}
  decl.remove();
 });
 sheets.push(sheet.toString());modules[file]='module.exports='+JSON.stringify(map);
 return map;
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


// The fixture runs in an opaque origin. Supply the real QR matrix for its canonical public link.
const installUrl = 'https://www.atasset.co.za/install';
const matrix = require('qrcode').create(installUrl, { errorCorrectionLevel: 'M' }).modules;
modules.qrcode = `exports.create = value => {
  if (value !== ${JSON.stringify(installUrl)}) throw Error('Unexpected install QR destination');
  const data = ${JSON.stringify(Array.from(matrix.data))};
  return { modules: { size: ${matrix.size}, get: (row, col) => data[row * ${matrix.size} + col] } };
};`;
add('app/install/page');
add('app/account/team-access/team-access-client');
add('app/team/team-workspace-client');
add('components/team/TeamLogin');
add('lib/web-app-install');
add('app/team/access/my-access-client');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return (loader,options={})=>{const Lazy=React.lazy(()=>loader().then(m=>({default:m.default||m})));return props=>React.createElement(React.Suspense,{fallback:options.loading?React.createElement(options.loading):null},React.createElement(Lazy,props));};if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';



(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'],headless:true});
 fs.mkdirSync('.next/team-access-validation',{recursive:true});
 try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let acceptDiscard=true;page.on('dialog',d=>acceptDiscard?d.accept():d.dismiss());
 async function mount(mode,width=1440){
  await page.goto('about:blank');
  await page.setViewport({width,height:1000});
  await page.setContent('<style>:root{--website-design-vw:1vw;--website-design-vh:1vh;--shell-width:94%;--text-strong:#173a30}*{box-sizing:border-box}body{margin:0;font-family:Arial;background:#f4f8f6}button,input{font:inherit}'+sheets.join('\n')+'</style><div id="app"></div>');
  await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
  await page.addScriptTag({content:runtime+`;
    eval(require('lib/web-app-install').WEB_APP_INSTALL_SCRIPT);
    const permissions={viewClientWork:${mode==='client-member'},manageClientEnquiries:${mode==='client-member'},viewValues:false,editDetails:true,updateUsage:true,viewMaintenance:true,completeMaintenance:true,uploadDocuments:true,viewPhotos:false,uploadPhotos:false,exportAssets:true};
    const asset={id:'asset-a',registerId:'register-a',registerName:'Skimmelkrans Boerdery',title:'Landini Super 110',brand:'Landini',model:'Super 110',year:2024,serial:'VIN123',registration:'ABC123',condition:'good',usage:2741,usageMetric:'hours',photoCount:0};
    window.requests=[];window.revoked=false;window.showValues=false;
    window.fetch=async(url,init={})=>{window.requests.push({url:String(url),method:init.method||'GET',body:init.body});let response;
      if(url==='/api/team-access'&&init.method==='POST'){window.saved=JSON.parse(init.body);if(window.saved.action==='save'&&window.saved.id){const {password,action,...savedMember}=window.saved;window.savedMember={...savedMember,version:savedMember.version+1};}if(window.saved.action==='remove')window.removed=true;response={ok:true};}
      else if(url==='/api/team-access')response={clientWork:[{id:'lead:11111111-1111-4111-8111-111111111111',title:'Client tractor',client:'Client A'}],businessId:'owner-a',groups:[{id:'umbrella-a',name:'Workshop fleet',memberAssetIds:['asset-a'],memberCount:1}],members:window.removed?[]:[{id:'member-a',ownerId:'owner-a',email:'existing@example.com',displayName:'Existing user',status:'active',scope:'all',registerIds:[],assetIds:[],documentIds:[],permissions,expiresAt:null,version:1,...window.savedMember}],registers:[{id:'register-a',name:'Skimmelkrans Boerdery'}],assets:[{id:'asset-a',registerId:'register-a',title:'Landini Super 110',kind:'tractor',yearModel:2020,usage:1234,usageMetric:'hours',serialNumber:'LANDINI-110'}],documents:[{id:'document-a',title:'Operator manual',assetIds:['asset-a']}],activity:[]};
      else if(url==='/api/team-workspaces')response={workspaces:[{id:'membership-a',name:'Skimmelkrans Boerdery',logoUrl:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Crect width=%2240%22 height=%2240%22 fill=%22green%22/%3E%3C/svg%3E',accountType:'owner',displayName:'Workshop staff',available:true,status:'active',scope:'selected',registerCount:1,assetCount:0,documentCount:1,permissions,expiresAt:null}]};
      else if(window.revoked)return {ok:false,json:async()=>({error:'Team access has been revoked.'})};
      else if(String(url).endsWith('/client-work'))response={items:[{id:'lead:11111111-1111-4111-8111-111111111111',title:'Client tractor',client:'Client A',status:'sent',kind:'enquiry',canRespond:true,assets:[]}]};
      else if(String(url).endsWith('/documents'))response={documents:[{id:'document-a',title:'Operator manual',fileName:'manual.pdf',assetIds:['asset-a']}]};
      else if(String(url).includes('/maintenance'))response={records:[{id:'maintenance-a',title:'Engine service',type:'service',status:'upcoming',statusLabel:'Upcoming',notes:'Change oil',dueDate:'2026-11-01'}]};
      else if(init.method==='PATCH'){window.updated=JSON.parse(init.body);response={ok:true};}
      else response={name:'Skimmelkrans Boerdery',permissions:{...permissions,viewValues:window.showValues},assets:[window.showValues?{...asset,values:{current:987654,replacement:1234567,insured:999999}}:asset],version:window.showValues?2:1};
      return {ok:true,json:async()=>response};
    };
    ReactDOM.createRoot(document.getElementById('app')).render(React.createElement(require('${mode.startsWith('access')?'app/team/access/my-access-client':mode==='login'?'components/team/TeamLogin':mode==='install'?'app/install/page':['owner','dealer','business'].includes(mode)?'app/account/team-access/team-access-client':'app/team/team-workspace-client'}').default,{accountKind:${JSON.stringify(mode==='dealer'?'dealer':mode==='business'?'business':'owner')},email:'staff@example.com',name:'Workshop staff',managed:${mode==='access-managed'},managementAccount:${mode==='member-management'},initialWorkspace:${JSON.stringify(mode==='member-direct'?'membership-a':'')},business:'owner-a'}));`});
 }
 async function click(text){await page.waitForFunction(t=>Array.from(document.querySelectorAll('button')).some(b=>!b.disabled&&(b.textContent.trim()===t||b.getAttribute('aria-label')===t||b.querySelector('strong')?.textContent.trim()===t)),{},text);await page.evaluate(t=>Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&(b.textContent.trim()===t||b.getAttribute('aria-label')===t||b.querySelector('strong')?.textContent.trim()===t)).click(),text);}
 async function fillLabel(label,value){await page.evaluate((label)=>{const node=Array.from(document.querySelectorAll('label')).find(l=>l.childNodes[0]?.textContent.trim()===label);node.querySelector('input,textarea').setAttribute('data-fill','true');},label);await page.locator('[data-fill=true]').fill(value);await page.$eval('[data-fill=true]',e=>e.removeAttribute('data-fill'));}
 async function assertFits(){assert(await page.$eval('[role=dialog]',el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;}),'Dialog bounds');}
 await mount('login');await fillLabel('Username','staff@farm');await fillLabel('Password','Initial-password-123');await page.evaluate(()=>{window.fetch=async(url,init)=>{window.loginRequest=JSON.parse(init.body);return {ok:false,json:async()=>({error:'Incorrect username or password.'})}}});await click('Sign in');await page.waitForFunction(()=>document.body.textContent.includes('Incorrect username or password.'));assert.deepEqual(await page.evaluate(()=>window.loginRequest),{username:'staff@farm',password:'Initial-password-123',business:'owner-a'});
 await mount('install', 390);
 await page.evaluate(() => Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android Chrome' }));
 await click('Install atASSET');
 await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent.includes('In Chrome'));
 assert.equal(await page.$eval('a', a => a.getAttribute('href')), '/auth#login');
 assert.deepEqual(await page.evaluate(() => window.requests), []);

 await mount('owner');
 await page.evaluate(() => {
   Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
   Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone Safari' });
 });
 await click('Install on this device');
 await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent.includes('Add to Home Screen'));
 await page.evaluate(() => {
   const prompt = new Event('beforeinstallprompt', { cancelable: true });
   prompt.prompt = async () => { window.prompted = (window.prompted || 0) + 1; };
   prompt.userChoice = Promise.resolve({ outcome: 'dismissed' });
   window.dispatchEvent(prompt);
   if (!prompt.defaultPrevented) throw Error('Install prompt was lost');
 });
 await click('Install on this device');
 await page.waitForFunction(() => window.prompted === 1 && !window.atAssetInstallPrompt);
 await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
 await page.waitForFunction(() => ![...document.querySelectorAll('button')].some(b => b.textContent === 'Install on this device'));
 await click('Share app link');
 const share = await page.$('[role=dialog]');
 const messageBody = await share.$eval('a[href^="https://wa.me/"]', a => new URL(a.href).searchParams.get('text'));
 assert.equal(new URL(await share.$eval('a[href^="mailto:"]', a => a.href)).searchParams.get('body'), messageBody);
 assert.deepEqual(messageBody.match(/https?:\/\/\S+/g), [installUrl]);
 assert.equal(await share.$eval('a[href$="/install"]', a => a.href), installUrl);
 assert(await share.$('svg[aria-label="QR code to install atASSET"] path'));
 await click('Copy link');
 assert.equal(await share.$eval('input[readonly]', e => e.value), installUrl);
 await page.keyboard.press('Escape');
 await click('Manage users');await assertFits();await click('View activity');await page.waitForFunction(()=>document.querySelector('[role=dialog] h2')?.textContent==='Team activity');await click('Back to users');await click('Manage');await page.waitForFunction(()=>document.querySelector('[role=dialog] h2')?.textContent === 'Manage Existing user');assert.equal(await page.$$eval('nav[aria-label="User settings"] button',els=>els.length),6);
 // Editing actions stay visible even when all permission groups are expanded.
 async function assertEditorControlsVisible(){
   assert(await page.evaluate(()=>{
     const dialog=document.querySelector('[role=dialog]');
     const nav=dialog.querySelector('nav[aria-label="User settings"]');
     const footer=dialog.querySelector('form > footer');
     const bounds=dialog.getBoundingClientRect();
     return [nav,footer].every(el=>{const r=el.getBoundingClientRect();return r.top>=bounds.top&&r.bottom<=bounds.bottom&&r.bottom<=innerHeight;});
   }),'Navigation and save controls remain visible');
 }
 for(const width of [1440,390]){
   await page.setViewport({width,height:800});await click('Permissions');
   await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});
   await page.evaluate(()=>{
     document.querySelectorAll('[role=dialog] details').forEach(el=>el.open=true);
     const body=document.querySelector('[role=dialog] form > div');body.scrollTop=body.scrollHeight;
   });
   await assertFits();await assertEditorControlsVisible();
   await page.screenshot({path:'.next/team-access-validation/manage-permissions-scrolled-'+width+'.png'});
   await click('Login details');await assertEditorControlsVisible();
 }
 await page.setViewport({width:1440,height:1000});
 await fillLabel('Name','Updated user');await click('Permissions');await page.waitForSelector('input[type=checkbox]');await click('Login details');assert.equal(await page.$eval('input[maxlength="100"]',el=>el.value),'Updated user');
 acceptDiscard=false;await click('All users');assert(await page.$('nav[aria-label="User settings"]'));acceptDiscard=true;
 await click('Save access');await page.waitForFunction(()=>document.body.textContent.includes('Desktop access saved.'));assert(await page.$('nav[aria-label="User settings"]'));assert.equal(await page.$eval('input[maxlength="100"]',el=>el.value),'Updated user');
 await click('All users');await page.evaluate(()=>{window.requests=[];window.saved=null;});await page.waitForFunction(()=>document.body.textContent.includes('Choose a person to manage.'));await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});await page.screenshot({path:'.next/team-access-validation/desktop-users-manager.png'});await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));await page.screenshot({path:'.next/team-access-validation/desktop-users-launcher.png'});await click('Add user');await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});assert.equal(await page.evaluate(()=>document.body.textContent.includes('How will they sign in?')),false);await fillLabel('Name','Workshop staff');await fillLabel('Username','staff@farm');assert.equal(await page.$$eval('button',els=>els.find(el=>el.textContent.trim()==='Continue').disabled),true);await fillLabel('Initial password','Initial-password-123');await page.setViewport({width:1440,height:800});await assertFits();
 assert(await page.$eval('input[autocomplete="new-password"]',input=>{const a=input.getBoundingClientRect(),b=input.parentElement.querySelector('button').getBoundingClientRect();return b.top>=a.top&&b.bottom<=a.bottom&&Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<2;}),'Password toggle stays centred inside the input');
 await page.screenshot({path:'.next/team-access-validation/create-desktop-login.png'});await page.setViewport({width:1440,height:1000});
 assert.equal(await page.$eval('input[autocomplete="new-password"]',el=>el.type),'password');
 await click('Show password');assert.equal(await page.$eval('input[autocomplete="new-password"]',el=>el.type),'text');
 assert.equal(await page.$eval('input[autocomplete="new-password"]',el=>el.value),'Initial-password-123');
 assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.method==='POST').length),0);
 await click('Hide password');assert.equal(await page.$eval('input[autocomplete="new-password"]',el=>el.type),'password');
 await page.screenshot({path:'.next/team-access-validation/password-preview.png'});
 await click('Show password');await click('Continue');await click('Previous step');
 assert.equal(await page.$eval('input[autocomplete="new-password"]',el=>el.type),'password');

 await click('Open calendar');await page.waitForSelector('dialog[open]');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 assert.equal(await page.$eval('[role=dialog] h2',el=>el.textContent),'New user');
 await click('Open calendar');await page.waitForSelector('dialog[open]');await click('Today');
 // Use a future expiry: a UTC runner's Today can already have ended in South Africa.
 await click('Next month');
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('dialog[open] button[data-date]')).some(button=>new Date(button.dataset.date+'T21:59:59.000Z').getTime()>Date.now()+2*86400000));
 await page.evaluate(()=>Array.from(document.querySelectorAll('dialog[open] button[data-date]')).find(button=>!button.disabled&&new Date(button.dataset.date+'T21:59:59.000Z').getTime()>Date.now()+2*86400000).click());
 await page.waitForFunction(()=>new Date(document.querySelector('dialog[open] [aria-pressed=true]')?.dataset.date+'T21:59:59.000Z').getTime()>Date.now()+2*86400000);
 const expiry=await page.$eval('dialog[open] [aria-pressed=true]',el=>el.dataset.date);
 await page.screenshot({path:'.next/team-access-validation/expiry-calendar.png'});
 await click('Confirm date');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 assert.equal(await page.$eval('input[placeholder="DD/MM/YYYY"]',el=>el.value),expiry.split('-').reverse().join('/'));
 await click('Open calendar');await page.waitForSelector('dialog[open]');await click('Close calendar');
 assert.equal(await page.$eval('input[placeholder="DD/MM/YYYY"]',el=>el.value),expiry.split('-').reverse().join('/'));
 await click('Continue');await click('Operations manager');
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes('View asset values')).querySelector('input').checked),false);
 await click('Workshop');
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes('View asset values')).querySelector('input').checked),false);
 await page.screenshot({path:'.next/team-access-validation/owner-permissions-desktop.png'});
 await click('Continue');
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Continue').disabled),true);
 await click('Selected assets only');
 await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});
 await page.screenshot({path:'.next/team-access-validation/asset-picker-options.png'});
 await click('Asset groups');await page.waitForSelector('dialog[open]');await page.waitForSelector('dialog[open] input[type="checkbox"]');await page.click('dialog[open] input[type="checkbox"]');await click('Cancel');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Continue').disabled),true);
 await click('Asset groups');await page.waitForSelector('dialog[open]');await page.waitForSelector('dialog[open] input[type="checkbox"]');await page.click('dialog[open] input[type="checkbox"]');await click('Confirm selection');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 await click('Choose assets');await page.waitForSelector('dialog[open]');
 assert(await page.$eval('dialog[open]', el => el.textContent.includes('Year Model: 2020') && el.textContent.includes('Skimmelkrans Boerdery') && el.textContent.includes('Serial / VIN: LANDINI-110')));
 assert(await page.$eval('dialog[open] input[type="search"]', el => getComputedStyle(el).backgroundImage !== 'none'));
 await page.type('dialog[open] input[type="search"]','LANDINI-110');
 assert.equal(await page.$$eval('dialog[open] [data-asset-choice-row]', rows => rows.length),1);
 await page.screenshot({path:'.next/team-access-validation/standard-asset-picker.png'});
 assert.equal(await page.$eval('dialog[open] input[type="checkbox"]',el=>el.checked),true);await page.click('dialog[open] input[type="checkbox"]');await click('Confirm selection');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 await click('Registers');await page.waitForSelector('dialog[open]');await page.waitForSelector('dialog[open] input[type="checkbox"]');await page.click('dialog[open] input[type="checkbox"]');await click('Confirm selection');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Continue').disabled),false,'Confirmed selections enable continuation');
 await page.screenshot({path:'.next/team-access-validation/asset-access.png'});await click('Continue');
 await click('All with exceptions');
 await page.evaluate(()=>Array.from(document.querySelectorAll('label')).find(l=>l.querySelector('strong')?.textContent.trim()==='Operator manual').querySelector('input').click());
 assert(await page.evaluate(()=>document.body.textContent.includes('except 1 excluded')));
 await page.screenshot({path:'.next/team-access-validation/document-exceptions.png'});
 await click('No documents');assert.equal(await page.$$eval('input[type=checkbox]',els=>els.length),0);
 await click('Choose documents');
 await page.evaluate(()=>Array.from(document.querySelectorAll('label')).find(l=>l.querySelector('strong')?.textContent.trim()==='Operator manual').querySelector('input').click());await assertFits();
 await click('Continue');await page.waitForFunction(()=>document.body.textContent.includes('Review access'));await page.screenshot({path:'.next/team-access-validation/review.png'});assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.method==='POST').length),0);await click('Create user');await page.waitForFunction(()=>window.saved);const saved=await page.evaluate(()=>window.saved);assert.equal(saved.expiresAt,`${expiry}T21:59:59.000Z`);assert.equal(saved.email,'');assert.equal(saved.username,'staff@farm');assert.equal(saved.loginType,'managed');assert.notEqual(saved.sendInvitation,true);assert.equal(saved.password,'Initial-password-123');assert.equal(saved.permissions.viewValues,false);assert.deepEqual(saved.registerIds,['register-a']);assert.deepEqual(saved.documentIds,['document-a']);assert.equal(saved.documentAccess,'selected');assert.deepEqual(saved.excludedDocumentIds,['document-a']);
 await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent.includes('User added.'));
 await click('Share app link');
 assert(await page.$('a[href$="/install"]'));
 await page.keyboard.press('Escape');
 await page.setViewport({width:390,height:844});await click('Add user');await assertFits();await fillLabel('Name','Mobile user');await fillLabel('Username','mobile.user');await fillLabel('Initial password','Mobile-password-123');await click('Continue');await page.waitForSelector('input[type=checkbox]');await page.screenshot({path:'.next/team-access-validation/owner-permissions-mobile.png'});
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
 await mount('owner');await click('Manage users');await click('Manage');await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});await page.screenshot({path:'.next/team-access-validation/manage-overview.png'});await page.setViewport({width:390,height:844});await assertFits();await page.screenshot({path:'.next/team-access-validation/manage-overview-mobile.png'});await page.setViewport({width:1440,height:1000});await click('Login status');await page.screenshot({path:'.next/team-access-validation/login-status.png'});await click('Remove user');
 await page.waitForFunction(()=>document.querySelector('[role=dialog] h2')?.textContent==='Remove user?');
 assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.method==='POST').length),0);
 await click('Cancel');await click('Manage');await click('Login status');await click('Remove user');await assertFits();
 await click('Remove user');await page.waitForFunction(()=>document.body.textContent.includes('No users yet.'));
 assert.deepEqual(await page.evaluate(()=>window.saved),{action:'remove',id:'member-a',version:1});
 await mount('member');await page.waitForFunction(()=>document.body.textContent.includes('Landini Super 110'));await click('Maintenance');await page.waitForSelector('[role=dialog]');await assertFits();assert.equal(await page.evaluate(()=>document.body.textContent.includes('987654')),false);
 await page.waitForFunction(()=>document.body.textContent.includes('Engine service'));await click('Mark completed');await page.waitForSelector('textarea');await page.locator('textarea').fill('Changed engine oil and checked filters.');await fillLabel('Service company','Workshop');await fillLabel('Mechanic','Technician');await click('Confirm completed');await page.waitForFunction(()=>window.requests.some(r=>r.method==='POST'&&r.url.endsWith('/maintenance')));
 await click('Done');await click('Documents');await page.waitForFunction(()=>document.body.textContent.includes('Operator manual'));
 await page.setViewport({width:390,height:844});await assertFits();await page.screenshot({path:'.next/team-access-validation/member-documents-mobile.png'});await click('Done');
 await page.evaluate(()=>{window.revoked=true;window.dispatchEvent(new Event('focus'));});await page.waitForFunction(()=>document.body.textContent.includes('revoked'));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Landini Super 110')),false,'Revoked workspace retained assets');
 await mount('member-management');await page.waitForSelector('a[href="/account"]');assert.equal(Boolean(await page.$('a[href="/team/access"]')),false);
 await mount('member-direct');await page.waitForFunction(()=>document.body.textContent.includes('Landini Super 110'));assert(await page.$('a[href="/team/access"]'));
 for(const mode of ['access-personal','access-managed']) {
   await mount(mode);
   await page.waitForSelector('[data-desktop-account]');
   assert(await page.$('img[alt="Skimmelkrans Boerdery logo"]'));
   assert.equal(await page.$$eval('[data-desktop-account] button:not(:disabled)',els=>els.map(e=>e.textContent).join(',')),'Permissions');
   assert(await page.$eval('[data-desktop-account] button:disabled',el=>getComputedStyle(el).filter.includes('blur')));
   await page.focus('[data-desktop-account] button:not(:disabled)');
   await page.keyboard.press('Space');
   await page.waitForSelector('[role="dialog"]');
   assert(await page.evaluate(()=>Array.from(document.querySelectorAll('[role="dialog"] div')).some(el=>el.textContent.startsWith('View asset values')&&el.textContent.endsWith('Not allowed'))));
   assert(await page.evaluate(()=>Array.from(document.querySelectorAll('[role="dialog"] div')).some(el=>el.textContent.startsWith('Edit asset details')&&el.textContent.endsWith('Allowed'))));
   assert.equal(await page.$$eval('[role="dialog"] input,[role="dialog"] [role="switch"]',els=>els.length),0,'Permissions are read-only');
   await page.keyboard.press('ShiftLeft');await page.keyboard.press('Tab');await page.keyboard.up('ShiftLeft');
   assert(await page.evaluate(()=>document.querySelector('[role="dialog"]').contains(document.activeElement)));
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
   assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Permissions');
   // The normal account uses the website canvas on phones; the real Next fixture checks 430px.
   for(const width of [1440]) {
     await page.setViewport({width,height:900});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'My access fits viewport');
     await page.screenshot({path:'.next/team-access-validation/'+mode+'-'+width+'.png'});
     await click('Permissions');await page.waitForSelector('[role="dialog"]');await assertFits();
     await page.screenshot({path:'.next/team-access-validation/'+mode+'-permissions-'+width+'.png'});
     await click('Done');
   }
   await click('Permissions');
   await page.evaluate(()=>{window.fetch=async()=>({ok:false,json:async()=>({error:'Access has been revoked.'})});window.dispatchEvent(new Event('focus'));});
   await page.waitForFunction(()=>document.body.textContent.includes('Access has been revoked.'));
   assert.equal(await page.evaluate(()=>document.body.textContent.includes('Skimmelkrans Boerdery')),false);
   assert.equal(await page.$('[role="dialog"]'),null);
 }
 await mount('access-personal');
 await page.waitForSelector('[data-desktop-account]');
 await page.evaluate(()=>{
   const base={permissions:{viewValues:true},scope:'all',registerCount:0,assetCount:0,documentCount:0,expiresAt:null,accountType:'dealer'};
   window.fetch=async()=>({ok:true,json:async()=>({workspaces:[
     {...base,id:'pending',name:'Dealer workspace',status:'pending',available:true},
     {...base,id:'unavailable',name:'Middleman workspace',accountSubtype:'equipment-middleman',status:'active',available:false}
   ]})});window.dispatchEvent(new Event('focus'));
 });
 await page.waitForFunction(()=>document.body.textContent.includes('Middleman workspace'));
 assert(await page.evaluate(()=>document.body.textContent.includes('Multiple users')));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Business App')),false);
 assert(await page.evaluate(()=>document.body.textContent.includes('Desktop asset access')));
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Middleman app access')),false);
 await click('Permissions');await page.waitForSelector('[role="dialog"]');
 assert(await page.evaluate(()=>document.querySelector('[role="dialog"]').textContent.includes('Your invitation is pending')));
 assert.equal(await page.evaluate(()=>document.querySelector('[role="dialog"]').textContent.includes('Allowed')),false);
 await click('Done');
 await page.$$eval('[data-desktop-account] button:not(:disabled)',buttons=>buttons[1].click());
 await page.waitForSelector('[role="dialog"]');
 assert(await page.evaluate(()=>document.querySelector('[role="dialog"]').textContent.includes('This workspace is unavailable')));
 await page.screenshot({path:'.next/team-access-validation/access-multiple.png'});

 await page.evaluate(()=>{window.fetch=async()=>({ok:true,json:async()=>({workspaces:[]})});window.dispatchEvent(new Event('focus'));});
 await page.waitForFunction(()=>document.body.textContent.includes('No desktop access yet'));
 // Dealer and Business use the same editor; client scope is separate from own assets.
 for (const kind of ['dealer','business']) {
   await mount(kind);await click('Manage users');await click('Manage');await click('Permissions');
   await click(kind === 'dealer' ? 'Sales' : 'Staff');
   assert(await page.evaluate(()=>document.querySelector('[role="dialog"]').textContent.includes('Client work')));
   await click('Client work');await page.waitForFunction(()=>document.querySelector('[role="dialog"]').textContent.includes('Client tractor'));
   await page.evaluate(()=>Array.from(document.querySelectorAll('label')).find(el=>el.textContent.includes('Client tractor')).querySelector('input').click());
   await click('Save access');await page.waitForFunction(()=>window.saved?.clientWorkIds?.length===1);
   assert.equal(await page.evaluate(()=>window.saved.permissions.viewClientWork),true);
   assert.equal(await page.evaluate(()=>window.saved.permissions.viewClientValues),false);
   assert.deepEqual(await page.evaluate(()=>window.saved.clientWorkIds),['lead:11111111-1111-4111-8111-111111111111']);
   for(const width of [1440,390]) {await page.setViewport({width,height:800});await click('Permissions');await assertFits();await assertEditorControlsVisible();await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});await page.screenshot({path:'.next/team-access-validation/'+kind+'-permissions-'+width+'.png'});}
 }
 await mount('client-member');await page.waitForFunction(()=>document.body.textContent.includes('Client work'));await click('Client work');
 await page.waitForFunction(()=>document.body.textContent.includes('Client tractor'));
 await page.evaluate(()=>{window.revoked=true;window.dispatchEvent(new Event('focus'));});
 await page.waitForFunction(()=>!document.body.textContent.includes('Client tractor'));
 assert.deepEqual(errors,[]);console.log('PASS owner permissions, scope and document selection, safe defaults, member maintenance and approved documents, responsive modals, and revoked workspace clearing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
