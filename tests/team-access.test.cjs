const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
function load(file,mocks={}) {
 const out={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText)(n=>{if(n in mocks)return mocks[n];throw Error('Unexpected dependency '+n);},out);return out;
}
const display=require('./helpers/load-ts.cjs')('lib/asset-display-details.ts');
const policy=load('lib/team-access-policy.ts');
const {TEAM_ACCESS_SCHEMA}=load('lib/team-access-schema.ts',{'./db':{}});
const member={id:'member',email:'staff@example.com',emailVerified:true,name:'Workshop staff'};
const owner={id:'owner',email:'owner@example.com',emailVerified:true,name:'Owner'};
const aId=randomUUID(), bId=randomUUID(),otherId=randomUUID(),reg1=randomUUID(),reg2=randomUUID(),docId=randomUUID();
const asset=(id,registerId)=>({id,registerId,title:'Tractor',brandName:'Brand',modelName:'Model',yearModel:2024,serialNumber:'SERIAL',licenseRegistrationNumber:'ABC',condition:'good',photos:['/api/asset-register/uploads/private-photo'],value:987654,replacementPriceExVat:1234567,insuredValueExVat:999999,specsJson:{marketPrice:888888,financeBalance:777777},financeNote:'FINANCIAL SECRET',note:'PRIVATE NOTE',documents:['PRIVATE INVOICE'],hours:500,userId:'owner'});
async function setup(options={}) {
 const db=new PGlite();await db.exec('CREATE TABLE "user"(id text primary key,email text); INSERT INTO "user" VALUES (\'owner\',\'owner@example.com\'),(\'member\',\'staff@example.com\'),(\'other\',\'other@example.com\'); CREATE TABLE asset_register_items(id uuid primary key,user_id text,register_id uuid);');await db.exec(TEAM_ACCESS_SCHEMA);
 await db.exec("CREATE TABLE asset_maintenance_records(id text,user_id text,asset_id uuid,status text)");
 await db.query("INSERT INTO asset_maintenance_records VALUES('maintenance','owner',$1,'upcoming')",[aId]);
 await db.query('INSERT INTO asset_register_items VALUES($1,$2,$3),($4,$2,$5),($6,$7,$3)',[aId,'owner',reg1,bId,reg2,otherId,'other']);
 let session={user:member};let ownerActive=true;
 const query=(sql,args)=>db.query(sql,args);const client={query,release(){}};const pool={query,connect:async()=>client};
 const assets=[asset(aId,reg1),asset(bId,reg2)];
 const docs=[{id:docId,title:'Approved manual',fileName:'manual.pdf',notes:'PRIVATE NOTES',assetLinks:[{id:aId,title:'Tractor'}],deletedAtIso:null}];
 const registers=[{id:reg1,businessName:'Farm A',logoUrls:['https://example.com/farm-a.png'],showLogosOnRegister:true,totalValue:987654},{id:reg2,businessName:'Farm B',totalValue:987654}];
 let cookieToken='';
 const login=load('lib/team-login.ts',{'node:crypto':require('node:crypto'),'node:util':require('node:util'),'next/headers':{cookies:()=>({get:()=>cookieToken?{value:cookieToken}:undefined})},'./db':{getDb:()=>pool},'./team-access-schema':{ensureTeamAccessSchema:async()=>{}},'./team-access-policy':policy});
 const service=load('lib/team-access.ts',{
  './app-realm-server':{currentAppRealm:async()=>null},
  './manager-team-workspace':{managerTeamActor:async()=>null},
  './team-account-policy':load('lib/team-account-policy.ts',{'./team-access-policy':policy}),
  './business-workspaces':{businessWorkspaceSummary:async()=>({role:options.role || 'owner',suspended:false,paid:options.paid === true})},
  './team-client-work':{listTeamClientWork:async()=>[]},
  './team-login':login,
  './asset-groups':{listAssetGroups:async()=>[]},
  './team-register':load('lib/team-register.ts'),
  './asset-history-schema':{setAssetHistoryActor:async()=>{}},
  './db':{getDb:()=>pool},'./auth-session':{getAnyServerSession:async()=>session},
  './account-profile':{getAccountProfile:async user=>({accountType:user.id==='owner'?(options.accountType||'owner'):user.id==='other'?'dealer':'business',accountSubtype:user.id==='owner'?(options.accountSubtype||''):'',accountStatus:user.id==='owner'&&!ownerActive?'suspended':'active',businessName:'Private business',logoUrl:'https://example.com/owner.png'})},
  './sharing-foundation':{sharingPlan:async id=>['owner','other'].includes(id)?'desktop':'free'},
  './asset-registers':{listAssetRegisters:async id=>id==='owner'?registers:[]},
  './asset-register-db':{listAssetRegisterItemsForRegisters:async(id,regs)=>id==='owner'?assets.filter(a=>regs.includes(a.registerId)):[],getAssetRegisterItemById:async(id,key)=>id==='owner'?assets.find(a=>a.id===key):null},
  './account-documents':{listAccountDocuments:async id=>id==='owner'?docs:[]},
  './asset-usage':{resolveAssetUsage:()=>({value:500,metric:'hours'})},
  './team-access-schema':{ensureTeamAccessSchema:async()=>{}},'./team-access-policy':policy,
 });
 const input={email:member.email,displayName:'Workshop staff',scope:'selected',registerIds:[reg1],assetIds:[],documentIds:[],permissions:{},expiresAt:null};
 async function invite(extra={}){return service.saveTeamGrant(owner,{...input,...extra});}
 async function active(extra={}){return invite(extra);}
 return {db,pool,client,assets,docs,service,login,getSession:()=>session,setCookie:t=>cookieToken=t,input,invite,active,setSession:s=>session=s,setOwnerActive:s=>ownerActive=s};
}
test('permissions fail closed, dependencies are enforced, templates hide values',()=>{
 const permissions=policy.normalizeTeamPermissions({viewValues:'true',editDetails:1,manage_access:true,completeMaintenance:true});
 assert.deepEqual(permissions,policy.EMPTY_TEAM_PERMISSIONS);
 for(const [key,template] of Object.entries(policy.TEAM_TEMPLATES))assert.equal(template.permissions.viewValues,false);
});
test('projection omits financial data, private JSON and document links',()=>{
 const grant={scope:'all',registerIds:[],assetIds:[],permissions:{...policy.EMPTY_TEAM_PERMISSIONS}};
 const output=policy.projectTeamAsset(asset(aId,reg1),grant,'Farm',{value:500,metric:'hours'});
 assert.equal(Object.hasOwn(output,'values'),false);
 const serialized=JSON.stringify(output);
 for(const secret of ['987654','1234567','999999','888888','777777','FINANCIAL','PRIVATE','private-photo'])assert.ok(!serialized.includes(secret),secret);
 grant.permissions.viewValues=true;const visible=policy.projectTeamAsset(asset(aId,reg1),grant,'Farm',{value:500,metric:'hours'});
 assert.equal(visible.values.current,987654);assert.ok(!JSON.stringify(visible).includes('financeBalance'));

});
test('asset edit allowlist rejects values, owner IDs, nested specifications and ungranted operations',()=>{
 const grant={permissions:{...policy.EMPTY_TEAM_PERMISSIONS,updateUsage:true}};
 for(const body of [{value:1},{userId:'owner'},{specsJson:{value:1}},{title:'changed'},{usage:-1},{usage:'900'}])assert.throws(()=>policy.validateTeamPatch(body,grant));
 assert.deepEqual(policy.validateTeamPatch({usage:900},grant),{usage:900});
 assert.throws(()=>policy.validateTeamPatch({usage:900,title:'changed'},grant));
});
test('existing account gets immediate access; binding prevents another identity using it',async()=>{
 const f=await setup();try{
 const invite=await f.invite();assert.equal(invite.status,'active');
 assert.equal(invite.memberUserId,'member');
 await assert.rejects(f.service.acceptTeamGrant({...member,id:'other',email:'other@example.com'},invite.id));
 f.setSession({user:{...member,emailVerified:false}});
 const scope=await f.service.loadTeamScope(invite.id);assert.equal(scope.grant.ownerId,'owner');assert.equal(scope.actor.id,'member');
 f.setSession({user:{...member,id:'other'}});await assert.rejects(f.service.loadTeamScope(invite.id));
 assert.equal((await f.db.query("SELECT count(*)::int AS n FROM team_access_activity WHERE actor_id='member' AND action='Invitation accepted'")).rows[0].n,0);
 }finally{await f.db.close();}
});
test('scope applies to list, guessed IDs, register moves and cross-owner assets',async()=>{
 const f=await setup();try{
 const grant=await f.active();const scope=await f.service.loadTeamScope(grant.id);
 const assets=await f.service.teamAssetList(scope);assert.deepEqual(assets.map(a=>a.id),[aId]);
 assert.ok(!JSON.stringify(assets).includes('987654'));await assert.rejects(f.service.requireTeamAsset(scope,bId));await assert.rejects(f.service.requireTeamAsset(scope,otherId));
 f.assets[0].registerId=reg2;await assert.rejects(f.service.requireTeamAsset(scope,aId));
 }finally{await f.db.close();}
});
test('revocation, expiry, changed email and suspended owner take effect on subsequent requests',async()=>{
 const f=await setup();try{
 const grant=await f.active();f.setSession({user:{...member,email:'changed@example.com'}});await assert.rejects(f.service.loadTeamScope(grant.id));f.setSession({user:member});
 f.setOwnerActive(false);await assert.rejects(f.service.loadTeamScope(grant.id));f.setOwnerActive(true);
 await f.db.query("UPDATE team_access SET expires_at=now()-interval '1 second' WHERE id=$1",[grant.id]);await assert.rejects(f.service.loadTeamScope(grant.id));
 await f.db.query('UPDATE team_access SET expires_at=NULL WHERE id=$1',[grant.id]);
 await f.service.setTeamGrantStatus(owner,grant.id,grant.version,'revoked');await assert.rejects(f.service.loadTeamScope(grant.id));await assert.rejects(f.service.acceptTeamGrant(member,grant.id));
 }finally{await f.db.close();}
});
test('write locks reject stale permissions and revoked grants; concurrent owner edits use versions',async()=>{
 const f=await setup();try{
 const grant=await f.active({permissions:{updateUsage:true}});const old=await f.service.loadTeamScope(grant.id,'updateUsage');
 await f.service.lockTeamScope(f.client,old,aId,'updateUsage');
 const changed=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,permissions:{}});
 await assert.rejects(f.service.lockTeamScope(f.client,old,aId,'updateUsage'));
 await assert.rejects(f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version}));
 await assert.rejects(f.service.setTeamGrantStatus({...owner,id:'other'},grant.id,changed.version,'revoked'));
 await f.service.setTeamGrantStatus(owner,grant.id,changed.version,'revoked');await assert.rejects(f.service.lockTeamScope(f.client,old,aId,'updateUsage'));
 }finally{await f.db.close();}
});
test('approved documents require every linked asset in scope and disappear when removed or unapproved',async()=>{
 const f=await setup();try{
 const grant=await f.active({documentIds:[docId]});const scope=await f.service.loadTeamScope(grant.id);assert.equal((await f.service.teamDocuments(scope)).length,1);
 f.docs[0].assetLinks.push({id:bId});assert.equal((await f.service.teamDocuments(scope)).length,0);
 f.docs[0].assetLinks.pop();f.docs[0].deletedAtIso=new Date().toISOString();assert.equal((await f.service.teamDocuments(scope)).length,0);
 scope.grant.documentIds=[];assert.equal((await f.service.teamDocuments(scope)).length,0);
 }finally{await f.db.close();}
});
test('owners cannot grant foreign assets/documents; invited business accounts cannot administer owner access',async()=>{
 const f=await setup();try{
 await assert.rejects(f.invite({assetIds:[otherId]}));await assert.rejects(f.invite({documentIds:[randomUUID()]}));
 await assert.rejects(f.service.requireTeamOwner());f.setSession({user:owner});assert.equal((await f.service.requireTeamOwner()).actor.id,'owner');
 await assert.rejects(f.invite({scope:'selected',registerIds:[],assetIds:[]}));
 }finally{await f.db.close();}
});
test('empty scope denies all; selected registers include future assets while explicit assets do not expand',()=>{
 assert.equal(policy.teamCanAccessAsset({scope:'selected',registerIds:[],assetIds:[]},{id:aId,registerId:reg1}),false);
 assert.equal(policy.teamCanAccessAsset({scope:'selected',registerIds:[reg1],assetIds:[]},{id:randomUUID(),registerId:reg1}),true);
 assert.equal(policy.teamCanAccessAsset({scope:'selected',registerIds:[],assetIds:[aId]},{id:bId,registerId:reg1}),false);
});
test('team access does not impersonate the owner or broaden existing desktop sessions',()=>{
 const auth=fs.readFileSync('lib/auth-session.ts','utf8');assert.ok(!auth.includes('team_access'));assert.ok(!auth.includes('teamAccess'));
 const service=fs.readFileSync('lib/team-access.ts','utf8');assert.match(service,/getAnyServerSession/);assert.ok(!service.includes('user: { ...session'));
 assert.equal((fs.readFileSync('database/migrations/143-desktop-team-access.sql','utf8').split('\n').slice(1).join('\n')+fs.readFileSync('database/migrations/144-owner-managed-desktop-logins.sql','utf8')+fs.readFileSync('database/migrations/147-desktop-user-removal.sql','utf8')+fs.readFileSync('database/migrations/149-desktop-immediate-access.sql','utf8')+fs.readFileSync('database/migrations/152-desktop-login-usernames.sql','utf8')+fs.readFileSync('database/migrations/153-desktop-username-lookup.sql','utf8')+fs.readFileSync('database/migrations/154-desktop-document-permissions.sql','utf8')+fs.readFileSync('database/migrations/155-desktop-client-work.sql','utf8')+fs.readFileSync('database/migrations/156-manager-tank-permissions.sql','utf8')+fs.readFileSync('database/migrations/158-desktop-parts-stocklists.sql','utf8')).replace(/\n+/g,'\n').trim(),TEAM_ACCESS_SCHEMA.replace(/\n+/g,'\n').trim());
 const {sharedEnquiryReturnTo}=load('lib/external-share-permissions.ts');assert.equal(sharedEnquiryReturnTo('/team'),'/team');assert.equal(sharedEnquiryReturnTo('//evil.example/team'),null);assert.equal(sharedEnquiryReturnTo('/team?owner=other'),null);
});

function routes(f, options = {}) {
 class NextResponse extends Response {static json(body,options){return new NextResponse(JSON.stringify(body),{...options,headers:{'Content-Type':'application/json',...options?.headers}});}}
 const http=load('lib/team-access-http.ts',{'next/server':{NextResponse},'./team-access-policy':policy});
 let writes=[],downloads=0;
 const handlers={
  'next/server':{NextResponse},
  '../../../lib/team-access':f.service,
  '../../../lib/team-client-work':{listTeamClientWork:async()=>[]},
  '../../../../lib/team-access':f.service,
  '../../../../../lib/team-access':f.service,
 };
 for(const prefix of ['../../../','../../../../','../../../../../']){
  handlers[prefix+'lib/team-access-http']=http;handlers[prefix+'lib/team-access-policy']=policy;
  handlers[prefix+'lib/db']={getDb:()=>f.pool};
  handlers[prefix+'lib/business-network-api']={requireBusinessOrigin:r=>{if(r.headers.get('origin')!=='https://www.aim4price.com')throw new policy.TeamAccessError('Foreign origin',403);},businessBody:async r=>r.body};
 }
 handlers['../../../../lib/asset-register-db']={updateSharedAssetDetails:async(client,ownerId,assetId,patch)=>{writes.push({ownerId,assetId,patch});return {item:asset(assetId,reg1),before:{value:987654}};}};
 handlers['../../../../../lib/account-documents']={getAccountDocumentUploadReference:async(ownerId,id)=>{assert.equal(ownerId,'owner');assert.equal(id,docId);return {uploadId:'approved',fileName:'manual.pdf'};},createAccountDocument:async()=>{throw Error('Unexpected upload');},removeUnusedAccountDocumentUpload:async()=>{}};
 handlers['../../../../../lib/account-document-taxonomy']=load('lib/account-document-taxonomy.ts');
 handlers['../../../../../lib/asset-register-uploads']={resolveAssetRegisterUploadBytes:async id=>{downloads++;assert.equal(id,'approved');return {status:'ready',upload:{data:Buffer.from('APPROVED FILE'),mimeType:'application/pdf'}};}};
 handlers['../../../../../lib/business-network']={limitBusinessAction:async()=>{}};
 handlers['../../../../../lib/asset-maintenance']={getAssetMaintenanceRecordById:async()=>({id:'maintenance',assetId:aId,maintenanceType:'service'}),listAssetMaintenanceRecords:async()=>[{id:'maintenance',assetId:aId,title:'Service',maintenanceType:'service',status:'upcoming',computedStatusLabel:'Upcoming',assetValue:987654,finance:{balance:888888}}],completeAssetMaintenanceRecord:async(ownerId,id,input,guard)=>{await guard.before(f.client);assert.equal(ownerId,'owner');assert.equal(guard.assetId,aId);assert.equal(input.completedBy,'Workshop staff');assert.equal(input.continueSchedule,undefined);writes.push({maintenance:id,input});await guard.after(f.client,{id});}};
 // Exercise the actual canonical report renderer with the same scoped service used by production.
 class NextRequest extends Request {}
 const reportModules={
  '../../../../lib/licence-share-readiness':load('lib/licence-share-readiness.ts'),
  '../../../../lib/licence-report':require('./helpers/load-ts.cjs')('lib/licence-report.ts'),
  '../../../../lib/register-licence-report-data':{}, '../../../../lib/register-audience-export':{},
  '../../../../lib/asset-finance-status':load('lib/asset-finance-status.ts'),
  '../../../../lib/asset-sheet':require('./helpers/load-ts.cjs')('lib/asset-sheet.ts'),
  'node:async_hooks':require('node:async_hooks'), 'next/server':{NextRequest,NextResponse},
  '../../../../lib/team-access':f.service,
  '../../../../lib/team-access-policy':policy,
  '../../../../lib/team-access-http':http,
  '../../../../lib/db':{getDb:()=>f.pool},
  '../../../../lib/team-register':load('lib/team-register.ts'),
  '../../../../lib/asset-field-rules':require('./helpers/load-ts.cjs')('lib/asset-field-rules.ts'),'../../../../lib/general-asset-catalogue':require('./helpers/load-ts.cjs')('lib/general-asset-catalogue.ts'),'../../../../lib/team-report-policy':load('lib/team-report-policy.ts'),
  '../../../../lib/realistic-selling-assessments':{withRealisticSellingAssessments:async items=>items},
  '../../../../lib/email-brand':load('lib/email-brand.ts'),
  '../../../../lib/report-theme.ts':load('lib/report-theme.ts'),
  '../../../../lib/account-profile':{getAccountProfile:async()=>({businessName:'Private business',email:'owner@example.com',logoUrl:'https://example.com/logo.png'})},
  '../../../../lib/asset-register-account-access':{},
  '../../../../lib/asset-groups':{listAssetGroups:async()=>options.groups || []},
  '../../../../lib/asset-groups-shared':load('lib/asset-groups-shared.ts'),
  '../../../../lib/asset-register-db':{},
  '../../../../lib/asset-registers':{listAssetRegisters:async()=>[{id:reg1,businessName:'Farm A'},{id:reg2,businessName:'Farm B'}]},
  '../../../../lib/simple-xlsx':{},
  '../../../../lib/report-branding':load('lib/report-branding.ts'),
  '../../../../lib/report-logo':{resolveReportLogoUrlForHtml:async url=>url},
  '../../../../lib/report-pdf':{renderReportHtmlToPdf:async html=>{await options.beforePdf?.();return Buffer.from(html)}},
  '../../../../lib/owner-workspace-access':{resolveOwnerWorkspaceContext:()=>{throw Error('Desktop report must not resolve an owner session');}},
  '../../../../lib/owner-app-access':{},
 };
 const canonicalReport=load('app/api/asset-register/export/route.ts',reportModules);
 handlers['next/server']={NextRequest,NextResponse};
 handlers['../../../asset-register/export/route']=canonicalReport;
 return {asset:load('app/api/team-workspaces/[membershipId]/route.ts',handlers),documents:load('app/api/team-workspaces/[membershipId]/documents/route.ts',handlers),maintenance:load('app/api/team-workspaces/[membershipId]/maintenance/route.ts',handlers),exports:load('app/api/team-workspaces/[membershipId]/export/route.ts',handlers),writes,get downloads(){return downloads;}};
}
function request(body={},query='') {return {body,url:'https://www.aim4price.com/api/team-workspaces/test'+query,nextUrl:new URL('https://www.aim4price.com/api/team-workspaces/test'+query),headers:new Headers({origin:'https://www.aim4price.com'})};}
test('real asset routes enforce actor and scope, ignore owner injection, and return no raw mutation snapshots',async()=>{
 const f=await setup();try{
 const grant=await f.active({permissions:{updateUsage:true}});const r=routes(f);const ctx={params:{membershipId:grant.id}};
 let response=await r.asset.GET(request(),ctx);assert.equal(response.status,200);assert.ok(!(await response.text()).includes('987654'));
 response=await r.asset.PATCH(request({assetId:bId,patch:{usage:900}}),ctx);assert.equal(response.status,404);assert.equal(r.writes.length,0);
 response=await r.asset.PATCH(request({assetId:aId,patch:{value:1}}),ctx);assert.equal(response.status,400);assert.equal(r.writes.length,0);
 response=await r.asset.PATCH(request({assetId:aId,userId:'other',patch:{usage:900}}),ctx);assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true});assert.equal(r.writes[0].ownerId,'owner');
 const foreign=request({assetId:aId,patch:{usage:950}});foreign.headers.set('origin','https://evil.example');assert.equal((await r.asset.PATCH(foreign,ctx)).status,403);assert.equal(r.writes.length,1);
 f.setSession(null);assert.equal((await r.asset.GET(request(),ctx)).status,401);
 }finally{await f.db.close();}
});
test('real export and document routes reject disallowed downloads and omit hidden money from exported bytes',async()=>{
 const f=await setup();try{
 let grant=await f.active();const r=routes(f);const ctx={params:{membershipId:grant.id}};
 assert.equal((await r.exports.GET(request(),ctx)).status,403);
 assert.equal((await r.documents.GET(request({},'?id='+docId),ctx)).status,404);assert.equal(r.downloads,0);
 grant=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,permissions:{exportAssets:true},documentIds:[docId]});
 let response=await r.exports.GET(request(),ctx);assert.equal(response.status,200);const html=await response.text();for(const secret of ['987654','1234567','999999','PRIVATE','FINANCIAL'])assert.ok(!html.includes(secret),secret);assert.match(html,/Restricted/);assert.match(html,/Full Asset Register/);assert.equal(response.headers.get('Content-Type'),'application/pdf');assert.match(response.headers.get('Cache-Control'),/no-store/);
 assert.equal((await r.exports.GET(request({},'?format=csv'),ctx)).status,400);
 assert.equal((await r.exports.GET(request({},'?format=xlsx'),ctx)).status,400);
 assert.equal((await r.exports.GET(request({},'?assetIds='+bId),ctx)).status,404);
 assert.equal((await r.exports.GET(request({},'?registerId='+reg2),ctx)).status,404);
 assert.equal((await r.exports.GET(request({},'?assetIds='),ctx)).status,400);
 assert.equal((await r.exports.GET(request({},'?shareToken=forged'),ctx)).status,400);
 response=await r.exports.GET(request({},'?format=html&reportKind=summary'),ctx);
 assert.equal(response.status,200);assert.match(await response.text(),/Asset Register Summary/);
 grant=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,permissions:{exportAssets:true,viewValues:true},documentIds:[docId]});
 response=await r.exports.GET(request({},'?format=html&assetIds='+aId+'&desktopMembership=forged'),ctx);
 assert.equal(response.status,200);const visible=await response.text();assert.match(visible,/987[\s\u00a0]654/);assert.ok(!visible.includes('Farm B'));assert.match(visible,/Documents: 1 saved/);assert.ok(!visible.includes('PRIVATE INVOICE'));
 response=await r.documents.GET(request({},'?id='+docId),ctx);assert.equal(response.status,200);assert.equal(await response.text(),'APPROVED FILE');assert.equal(r.downloads,1);
 await f.service.setTeamGrantStatus(owner,grant.id,grant.version,'revoked');assert.equal((await r.exports.GET(request(),ctx)).status,403);assert.equal((await r.documents.GET(request({},'?id='+docId),ctx)).status,403);assert.equal(r.downloads,1);
 }finally{await f.db.close();}
});
test('report umbrellas and totals contain only permitted members',async()=>{
 const f=await setup();try{
 const grant=await f.active({permissions:{exportAssets:true,viewValues:true}});
 f.assets[1].title='PRIVATE ASSET';
 const r=routes(f,{groups:[{id:'group-a',name:'Equipment umbrella',valueMode:'included_in_primary',members:[
 {assetId:bId,role:'primary',countsTowardTotal:true,sortOrder:0},
 {assetId:aId,role:'member',countsTowardTotal:false,sortOrder:1},
 ]}]});
 const response=await r.exports.GET(request({},'?format=html'),{params:{membershipId:grant.id}});
 assert.equal(response.status,200);const html=await response.text();assert.match(html,/Equipment umbrella/);assert.match(html,/1 grouped assets/);assert.ok(!html.includes('PRIVATE ASSET'));assert.ok(!html.includes('Farm B'));
 }finally{await f.db.close();}
});
test('a report is withheld when access changes while PDF generation is running',async()=>{
 const f=await setup();try{
 const grant=await f.active({permissions:{exportAssets:true,viewValues:true}});
 const r=routes(f,{beforePdf:async()=>{await f.service.setTeamGrantStatus(owner,grant.id,grant.version,'revoked')}});
 const response=await r.exports.GET(request(),{params:{membershipId:grant.id}});
 assert.equal(response.status,403);assert.ok(!(await response.text()).includes('987654'));
 }finally{await f.db.close();}
});
test('maintenance data excludes values and completion ignores forged actor and schedule controls',async()=>{
 const f=await setup();try{
 let grant=await f.active();const r=routes(f);const ctx={params:{membershipId:grant.id}};
 assert.equal((await r.maintenance.GET(request({},'?assetId='+aId),ctx)).status,403);
 grant=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,permissions:{viewMaintenance:true,completeMaintenance:true}});
 const response=await r.maintenance.GET(request({},'?assetId='+aId),ctx);assert.equal(response.status,200);const text=await response.text();assert.ok(!text.includes('987654'));assert.ok(!text.includes('finance'));
 const complete=await r.maintenance.POST(request({assetId:aId,recordId:'maintenance',notes:'Oil replaced',company:'Workshop',mechanic:'Technician',completedBy:'Owner',continueSchedule:false}),ctx);assert.equal(complete.status,200);assert.equal(r.writes[0].input.completedBy,'Workshop staff');
 }finally{await f.db.close();}
});

test('retired assets cannot be opened through a remembered team URL',async()=>{
 const f=await setup();try{
 const grant=await f.active();const scope=await f.service.loadTeamScope(grant.id);
 await f.db.exec("ALTER TABLE asset_register_items ADD COLUMN lifecycle_state text DEFAULT 'active'");
 await f.db.query("UPDATE asset_register_items SET lifecycle_state='disposed' WHERE id=$1",[aId]);
 await assert.rejects(f.service.requireTeamAsset(scope,aId));
 }finally{await f.db.close();}
});

test('deleting an employee login removes its access without deleting the business audit trail',async()=>{
 const f=await setup();try{
 const grant=await f.active();
 await f.db.query('DELETE FROM "user" WHERE id=$1',['member']);
 const stored=(await f.db.query('SELECT member_user_id FROM team_access WHERE id=$1',[grant.id])).rows[0];
 assert.equal(stored.member_user_id,null);
 assert.ok((await f.db.query('SELECT id FROM team_access_activity WHERE membership_id=$1',[grant.id])).rows.length>=1);
 await assert.rejects(f.service.loadTeamScope(grant.id));
 }finally{await f.db.close();}
});

test('owner-created desktop password signs in without verification and cannot impersonate a personal account',async()=>{
 const f=await setup();try{
 const grant=await f.invite({email:'new@example.com',password:'Initial-password-123'});
 assert.equal(grant.managedLogin,true);assert.equal(grant.status,'active');assert.equal(grant.memberUserId,null);
 const token=await f.login.authenticateTeamLogin('owner','new@example.com','Initial-password-123');
 f.setSession(null);f.setCookie(token);
 const scope=await f.service.loadTeamScope(grant.id);assert.equal(scope.actor.managedGrantId,grant.id);assert.equal(scope.actor.emailVerified,false);
 await assert.rejects(f.service.requireTeamOwner());
 await assert.rejects(f.service.acceptTeamGrant(scope.actor,grant.id));
 const other=await f.active();await assert.rejects(f.service.loadTeamScope(other.id));
 await assert.rejects(f.login.authenticateTeamLogin('other','new@example.com','Initial-password-123'));
 await assert.rejects(f.login.authenticateTeamLogin('owner','new@example.com','wrong'));
 const stored=(await f.db.query('SELECT password_hash FROM team_access_logins WHERE grant_id=$1',[grant.id])).rows[0].password_hash;
 assert.ok(!stored.includes('Initial-password'));assert.ok(!JSON.stringify(grant).includes('password'));
 assert.equal((await f.db.query('SELECT count(*)::int AS n FROM "user" WHERE email=$1',['new@example.com'])).rows[0].n,0);
 }finally{await f.db.close();}
});
test('password reset and revoke invalidate managed sessions; permission edits preserve credential isolation',async()=>{
 const f=await setup();try{
 const grant=await f.invite({email:'new@example.com',password:'Initial-password-123'});
 const token=await f.login.authenticateTeamLogin('owner','new@example.com','Initial-password-123');f.setSession(null);f.setCookie(token);
 const stale=await f.service.loadTeamScope(grant.id);
 const updated=await f.invite({...grant,password:'Replacement-password-123'});
 await assert.rejects(f.service.loadTeamScope(grant.id));await assert.rejects(f.service.lockTeamScope(f.client,stale,aId,'editDetails'));
 await assert.rejects(f.login.authenticateTeamLogin('owner','new@example.com','Initial-password-123'));
 f.setCookie(await f.login.authenticateTeamLogin('owner','new@example.com','Replacement-password-123'));
 assert.equal((await f.service.loadTeamScope(grant.id)).grant.version,updated.version);
 const revoked=await f.service.setTeamGrantStatus(owner,grant.id,updated.version,'revoked');await assert.rejects(f.service.loadTeamScope(grant.id));
 const restored=await f.service.setTeamGrantStatus(owner,grant.id,revoked.version,'pending');assert.equal(restored.status,'active');await assert.rejects(f.service.loadTeamScope(grant.id));
 await f.login.authenticateTeamLogin('owner','new@example.com','Replacement-password-123');
 }finally{await f.db.close();}
});
test('existing personal account is activated by user ID; owner password never creates or replaces its credentials',async()=>{
 const f=await setup();try{
 const grant=await f.invite({password:'Must-never-be-used'});
 assert.equal(grant.managedLogin,false);assert.equal(grant.memberUserId,member.id);assert.equal(grant.status,'active');
 assert.equal((await f.db.query('SELECT count(*)::int AS n FROM team_access_logins')).rows[0].n,0);
 await assert.rejects(f.login.authenticateTeamLogin('owner',member.email,'Must-never-be-used'));
 f.setSession({user:{...owner,emailVerified:false}});await f.service.requireTeamOwner();
 f.setSession({user:{...member,emailVerified:false}});await f.service.loadTeamScope(grant.id);
 }finally{await f.db.close();}
});

test('desktop login route enforces origin, rate limits and isolated cookies; logout deletes the server session',async()=>{
 const options={accountType:'business',paid:true};
 const f=await setup(options);try{
 await f.invite({email:'new@example.com',password:'Initial-password-123'});
 const limits=[];let blocked=false,token='';
 const json=(body,status=200)=>({body,status,cookies:{set:(...args)=>{json.lastCookie=args;}}});
 const route=load('app/api/team-login/route.ts',{
  'next/server':{},'next/headers':{cookies:()=>({get:()=>({value:token})})},
  '../../../lib/auth-session':{getAnyServerSession:async()=>f.getSession()},
  '../../../lib/account-profile':{getAccountProfile:async()=>({accountType:options.accountType,accountStatus:'active'})},
  '../../../lib/team-access':f.service,'../../../lib/db':{getDb:()=>f.pool},
  '../../../lib/team-access-schema':{ensureTeamAccessSchema:async()=>{}},'../../../lib/team-login':f.login,
  '../../../lib/team-access-policy':policy,'../../../lib/team-access-http':{teamJson:json,teamError:e=>json({error:e.message},e.status||500)},
  '../../../lib/business-network-api':{requireBusinessOrigin:r=>{if(r.badOrigin)throw new policy.TeamAccessError('Invalid origin',403);},businessBody:async r=>r.body},
  '../../../lib/business-network':{limitBusinessAction:async(key,count)=>{limits.push({key,count});if(blocked)throw new Error('Too many requests. Please try again later.');}},
 });
 const req={body:{business:'owner',email:'new@example.com',password:'Initial-password-123'},headers:new Headers({'x-forwarded-for':'192.0.2.1'})};
 assert.equal((await route.POST({...req,badOrigin:true})).status,403);
 assert.equal((await route.POST(req)).status,409);
 f.setSession(null);blocked=true;assert.equal((await route.POST(req)).status,429);blocked=false;
 options.paid=false;assert.equal((await route.POST(req)).status,403);options.paid=true;
 assert.equal((await route.POST(req)).status,200);assert.equal(json.lastCookie[0],'aim4price_desktop_user');assert.equal(json.lastCookie[2].httpOnly,true);assert.equal(json.lastCookie[2].sameSite,'lax');
 const universal=await f.invite({email:'',loginType:'managed',username:'office@farm',password:'Username-password-123'});
 const usernameReq={...req,body:{username:'OFFICE@FARM',password:'Username-password-123',rememberMe:false}};
 assert.equal((await route.POST(usernameReq)).status,200);assert.equal(Object.hasOwn(json.lastCookie[2],'maxAge'),false);
 token=json.lastCookie[1];f.setCookie(token);assert.equal((await f.login.getManagedTeamActor()).managedGrantId,universal.id);
 assert.equal((await route.POST({...usernameReq,body:{...usernameReq.body,password:'wrong'}})).status,401);
 assert.equal((await route.POST({...usernameReq,body:{...usernameReq.body,username:member.email}})).status,400);
 token=json.lastCookie[1];f.setCookie(token);assert.ok(await f.login.getManagedTeamActor());assert.ok(limits.some(l=>l.count===5));
 assert.equal((await route.DELETE(req)).status,200);assert.equal(json.lastCookie[2].maxAge,0);assert.equal(await f.login.getManagedTeamActor(),null);
 }finally{await f.db.close();}
});

test('desktop creation and reactivation stay silent; only manual invitation sends email',async()=>{
 const f=await setup();try{
 f.setSession({user:{...owner,emailVerified:false}});const emails=[];
 const json=(body,status=200)=>({body,status});
 const route=load('app/api/team-access/route.ts',{
  '../../../lib/fuel-ledger':{listFuelLedger:async()=>({storages:[]})},'../../../lib/parts-network':{ensurePartsNetwork:async()=>{}},
  '../../../lib/asset-usage':load('lib/asset-usage.ts'),
  '../../../lib/asset-display-details':display,
  'next/server':{},'../../../lib/db':{getDb:()=>f.pool},'../../../lib/team-access':f.service,
  '../../../lib/team-client-work':{listTeamClientWork:async()=>[]},
  '../../../lib/team-access-http':{teamJson:json,teamError:e=>json({error:e.message},e.status||500)},'../../../lib/team-access-policy':policy,
  '../../../lib/asset-groups':{},'../../../lib/app-asset-directory':{},'../../../lib/asset-registers':{},'../../../lib/account-documents':{},
  '../../../lib/business-network-api':{requireBusinessOrigin:()=>{},businessBody:async r=>r.body},
  '../../../lib/business-network':{limitBusinessAction:async()=>{}},
  '../../../lib/email':{getSiteOrigin:()=> 'https://aim4price.example',sendAim4priceEmail:async e=>emails.push(e)},
 });
 const rejected=await route.POST({body:{...f.input,action:'save',password:'Do-not-email-this-password',sendInvitation:true}});
 assert.equal(rejected.status,400);assert.equal(emails.length,0);
 assert.equal((await route.POST({body:{...f.input,action:'save',loginType:'existing',username:'ignored'}})).status,400);
 // Existing records from the previous email-linked flow remain manageable.
 const existing={body:{member:await f.invite()}};
 const edited=await route.POST({body:{...f.input,id:existing.body.member.id,version:existing.body.member.version,action:'save',sendInvitation:true}});
 assert.equal(edited.status,200);assert.equal(emails.length,0);
 const revoked=await route.POST({body:{id:edited.body.member.id,version:edited.body.member.version,action:'revoke'}});
 const reactivated=await route.POST({body:{id:revoked.body.member.id,version:revoked.body.member.version,action:'reinvite',sendInvitation:true}});
 assert.equal(reactivated.status,200);assert.equal(reactivated.body.member.status,'active');assert.equal(emails.length,0);
 const manual=await route.POST({body:{id:reactivated.body.member.id,version:reactivated.body.member.version,action:'send-invitation'}});
 assert.equal(manual.status,200);assert.equal(manual.body.member.status,'active');assert.ok(!emails[0].text.includes('accept'));assert.equal(emails.length,1);assert.equal(emails[0].to,member.email);assert.ok(emails[0].text.includes('existing atASSET account'));assert.ok(!JSON.stringify(emails).includes('Do-not-email-this-password'));
 const stale=await route.POST({body:{id:reactivated.body.member.id,version:reactivated.body.member.version,action:'send-invitation'}});
 assert.equal(stale.status,409);assert.equal(emails.length,1);
 const managed=await route.POST({body:{...f.input,email:'',username:'new.staff',loginType:'managed',action:'save',password:'Initial-password-123',sendInvitation:true}});
 assert.equal(managed.status,200);assert.equal(managed.body.member.managedLogin,true);assert.equal(emails.length,1);assert.ok(!JSON.stringify(managed).includes('Initial-password-123'));
 }finally{await f.db.close();}
});

test('removal checks owner and version, ends access, preserves records, and allows a new invitation',async()=>{
 const f=await setup();try{
 const grant=await f.active();
 await assert.rejects(f.service.removeTeamGrant({...owner,id:'other'},grant.id,grant.version));
 await assert.rejects(f.service.removeTeamGrant(owner,grant.id,grant.version-1));
 await f.service.removeTeamGrant(owner,grant.id,grant.version);
 await assert.rejects(f.service.loadTeamScope(grant.id));
 assert.equal((await f.db.query('SELECT * FROM team_access')).rows.length,0);
 assert.equal((await f.db.query('SELECT * FROM "user" WHERE id=$1',[member.id])).rows.length,1);
 assert.equal((await f.db.query('SELECT * FROM asset_register_items')).rows.length,3);
 const activity=(await f.db.query('SELECT * FROM team_access_activity')).rows;
 assert.ok(activity.length>=2);assert.ok(activity.every(a=>a.membership_id===null));
 assert.ok(activity.some(a=>a.action==='Desktop user removed'));
 assert.notEqual((await f.invite()).id,grant.id);
 }finally{await f.db.close();}
});
test('removing a managed desktop login deletes its credentials and sessions',async()=>{
 const f=await setup();try{
 const grant=await f.invite({email:'new@example.com',password:'Initial-password-123'});
 await f.db.query("INSERT INTO team_access_sessions VALUES($1,$2,now()+interval '1 day')",['test-token',grant.id]);
 await f.service.removeTeamGrant(owner,grant.id,grant.version);
 assert.equal((await f.db.query('SELECT * FROM team_access_logins')).rows.length,0);
 assert.equal((await f.db.query('SELECT * FROM team_access_sessions')).rows.length,0);
 }finally{await f.db.close();}
});

test('desktop directory returns only owned umbrella assets and names the affected user in activity',async()=>{
 const f=await setup();try{
 f.setSession({user:owner});await f.invite();
 const route=load('app/api/team-access/route.ts',{
  '../../../lib/fuel-ledger':{listFuelLedger:async()=>({storages:[]})},'../../../lib/parts-network':{ensurePartsNetwork:async()=>{}},
  '../../../lib/asset-usage':load('lib/asset-usage.ts'),
  '../../../lib/asset-display-details':display,
  'next/server':{},'../../../lib/db':{getDb:()=>f.pool},'../../../lib/team-access':f.service,
  '../../../lib/team-client-work':{listTeamClientWork:async()=>[]},
  '../../../lib/team-access-http':{teamJson:body=>({body,status:200}),teamError:e=>({body:{error:e.message},status:e.status||500})},'../../../lib/team-access-policy':policy,
  '../../../lib/asset-registers':{listAssetRegisters:async()=>[{id:reg1,businessName:'Farm A'}]},'../../../lib/account-documents':{listAccountDocuments:async()=>f.docs},
  '../../../lib/asset-groups':{listAssetGroups:async id=>{assert.equal(id,owner.id);return [{id:'group-a',name:'Fleet',members:[{assetId:aId,role:'primary'},{assetId:otherId,role:'member'}]},{id:'foreign',name:'Hidden',members:[{assetId:otherId,role:'primary'}]}]}},
  '../../../lib/app-asset-directory':load('lib/app-asset-directory.ts'),
  '../../../lib/business-network-api':{},'../../../lib/business-network':{},'../../../lib/email':{},
 });
 const result=await route.GET();assert.equal(result.status,200);
 assert.deepEqual(result.body.assets.map(a=>Object.keys(a).sort()),result.body.assets.map(()=>['id','title','registerId','kind','detailFacts','yearModel','serialNumber','usage','usageMetric'].sort()));
 const pickerAsset=result.body.assets.find(a=>a.id===aId);
 assert.deepEqual(pickerAsset.detailFacts.map(f => f.key), ['year', 'usage', 'condition']);
 assert.equal(pickerAsset.yearModel,2024);assert.equal(pickerAsset.serialNumber,'SERIAL');
 assert.equal(pickerAsset.usage,500);assert.equal(pickerAsset.usageMetric,'hours');
 assert.equal(result.body.groups.length,1);assert.deepEqual(result.body.groups[0].memberAssetIds,[aId]);
 assert.equal(result.body.activity[0].details.targetEmail,member.email);
 assert.equal(result.body.activity[0].details.targetName,'Workshop staff');
 assert.equal(result.body.activity[0].actor_email,owner.email);
 }finally{await f.db.close();}
});

 test('legacy ready logins activate once; revoked, expired and missing logins stay unchanged',async()=>{
 const f=await setup();try{
 const ready=await f.invite();
 const managed=await f.invite({email:'managed@example.com',password:'Initial-password-123'});
 const revoked=await f.invite({email:'revoked@example.com',password:'Initial-password-123'});
 const expired=await f.invite({email:'expired@example.com',password:'Initial-password-123'});
 await f.db.query("UPDATE team_access SET status='pending' WHERE id=ANY($1::uuid[])",[[ready.id,managed.id,expired.id]]);
 await f.db.query("UPDATE team_access SET status='revoked' WHERE id=$1",[revoked.id]);
 await f.db.query("UPDATE team_access SET expires_at=now()-interval '1 day' WHERE id=$1",[expired.id]);
 const missing=(await f.db.query("INSERT INTO team_access(owner_id,email,display_name) VALUES('owner','missing@example.com','Missing') RETURNING id")).rows[0].id;
 await f.db.exec(TEAM_ACCESS_SCHEMA);
 const rows=(await f.db.query('SELECT id,status,version,member_user_id FROM team_access')).rows;
 const byId=id=>rows.find(r=>r.id===id);
 assert.equal(byId(ready.id).status,'active');assert.equal(byId(ready.id).member_user_id,member.id);
 assert.equal(byId(managed.id).status,'active');assert.equal(byId(revoked.id).status,'revoked');
 assert.equal(byId(expired.id).status,'pending');assert.equal(byId(missing).status,'pending');
 assert.equal(byId(ready.id).version,ready.version+1);
 await f.db.exec(TEAM_ACCESS_SCHEMA);
 assert.equal((await f.db.query('SELECT version FROM team_access WHERE id=$1',[ready.id])).rows[0].version,ready.version+1);
 await f.service.loadTeamScope(ready.id);
 }finally{await f.db.close();}
 });

test('My access lists only the signed-in grant and projects safe summaries across account types',async()=>{
 const options={paid:false};
 const f=await setup(options);
 try {
 const grant=await f.active({documentIds:[docId]});
 const other=await f.invite({email:'',username:'second.staff',loginType:'managed',password:'Initial-password-123'});
 let type='owner',subtype='',status='active';
 const route=load('app/api/team-workspaces/route.ts',{
  'next/server':{},'../../../lib/db':{getDb:()=>f.pool},
  '../../../lib/team-access':f.service,
  '../../../lib/team-client-work':{listTeamClientWork:async()=>[]},
  '../../../lib/team-access-schema':{ensureTeamAccessSchema:async()=>{}},
  '../../../lib/account-profile':{getAccountProfile:async()=>({accountType:type,accountSubtype:subtype,accountStatus:status,businessName:'Granted business',logoUrl:'https://example.com/owner.png',email:'private-owner@example.com',phone:'PRIVATE PHONE'})},
  '../../../lib/sharing-foundation':{sharingPlan:async()=> 'desktop'},
  '../../../lib/team-access-http':{teamJson:b=>b,teamError:e=>{throw e}},
  '../../../lib/business-network-api':{},
 });
 for(const account of [{type:'owner',allowed:true},{type:'dealer',allowed:true},{type:'dealer',subtype:'middleman',allowed:false},{type:'business',allowed:false},{type:'business',paid:true,allowed:true}]){
   type=account.type;subtype=account.subtype||'';options.paid=account.paid === true;
   const response=await route.GET();
   assert.equal(response.workspaces.length,1);
   const item=response.workspaces[0];
   assert.equal(item.id,grant.id);assert.equal(item.available,account.allowed);
   assert.equal(item.logoUrl,account.allowed?'https://example.com/owner.png':'');
   assert.equal(item.accountType,type);assert.equal(item.accountSubtype,subtype);
   assert.equal(JSON.stringify(item).includes('private-owner@example.com'),false);assert.equal(JSON.stringify(item).includes('PRIVATE PHONE'),false);
   assert.equal(item.scope,'selected');assert.equal(item.registerCount,1);assert.equal(item.documentCount,1);
   assert.equal(Object.hasOwn(item,'ownerId'),false);assert.equal(Object.hasOwn(item,'documentIds'),false);
   assert.equal(JSON.stringify(response).includes(other.id),false);
 }
 type='owner';status='suspended';assert.equal((await route.GET()).workspaces[0].available,false);
 status='active';
 const login=await f.login.authenticateTeamLogin('owner','second.staff','Initial-password-123');
 f.setSession(null);f.setCookie(login);
 assert.equal((await route.GET()).workspaces[0].id,other.id);
 await f.db.query("UPDATE team_access SET status='revoked' WHERE id=$1",[other.id]);
 await assert.rejects(()=>route.GET(),/Sign in/);
 }finally{await f.db.close();}
});

test('Account sends managed staff to My access without reading the main account profile',async()=>{
 let session=null,managed={id:'desktop:grant',email:'staff@example.com'},profileReads=0,managedReads=0;
 const page=load('app/account/page.tsx',{
  '../../lib/billing':{getBillingAgreement:async()=>null,isAccountBillingHeld:()=>false},
  '../../lib/middleman-account':load('lib/middleman-account.ts',{}),
  '../../components/BusinessCredits':()=>null,
  '../../lib/team-access':{canManageTeamAccess:async()=>false},
  '../../components/AccountDirectoryListing':()=>null,
  '../business/business-client':()=>null,
  '../../lib/business-accounts':{},'../business/page.module.css':{},
  '../../lib/sharing-foundation':{sharingPlan:async()=> 'desktop'},
  '../../lib/auth-session':{getAnyServerSession:async()=>session},
  'next/navigation':{redirect:path=>{throw new Error('REDIRECT '+path)}},
  '../../lib/account-profile':{getAccountProfile:async()=>{profileReads++;throw new Error('PERSONAL PROFILE')}},
  '../../lib/account-access':{requireActivePageAccess:async()=>{throw new Error('REDIRECT /auth#login')}},
  '../../lib/team-login':{getManagedTeamActor:async()=>{managedReads++;return managed}},
  './account-client':()=>null,
 });
 await assert.rejects(()=>page.default(),/REDIRECT \/team\/access/);
 assert.equal(profileReads,0);
 managed=null;
 await assert.rejects(()=>page.default(),/REDIRECT \/auth#login/);
 for(const accountType of ['owner','business','dealer','middleman']){
   session={user:{id:accountType,email:accountType+'@example.com'}};
   const before=managedReads;
   await assert.rejects(()=>page.default(),/PERSONAL PROFILE/);
   assert.equal(managedReads,before,'A personal session takes precedence over a managed cookie');
 }
});

test('My access eligibility separates management accounts from secondary desktop users',async()=>{
 const f=await setup();
 try {
 f.setSession({user:owner});assert.equal(await f.service.canManageTeamAccess(),true);
 f.setSession({user:member});assert.equal(await f.service.canManageTeamAccess(),false);
 await f.invite({email:'staff-login@example.com',password:'Initial-password-123'});
 f.setCookie(await f.login.authenticateTeamLogin('owner','staff-login@example.com','Initial-password-123'));f.setSession(null);
 assert.equal(await f.service.canManageTeamAccess(),false);
 }finally{await f.db.close();}
});

test('Management account direct visits to My access return to Account before loading staff identity',async()=>{
 const page=load('app/team/access/page.tsx',{
  'next/navigation':{redirect:path=>{throw new Error('REDIRECT '+path)}},
  '../../../components/AppHeader':()=>null,
  '../../../lib/auth-session':{getAnyServerSession:async()=>({user:owner})},
  '../../../lib/team-access':{canManageTeamAccess:async()=>true},
  '../../../lib/team-login':{getManagedTeamActor:async()=>{throw new Error('Must not load staff identity')}},
  './my-access-client':()=>null,
 });
 await assert.rejects(()=>page.default(),/REDIRECT \/account/);
});

test('explicit existing-account access never creates a desktop password or silently changes login type',async()=>{
 const f=await setup();try{
 await assert.rejects(f.invite({loginType:'existing',email:'missing@example.com'}),/No atASSET account/);
 assert.equal((await f.db.query('SELECT count(*)::int AS n FROM team_access')).rows[0].n,0);
 await assert.rejects(f.invite({loginType:'existing',password:'Must-not-be-used'}),/keep their own/);
 const grant=await f.invite({loginType:'existing'});
 assert.equal(grant.memberUserId,member.id);assert.equal(grant.managedLogin,false);
 await assert.rejects(f.invite({...grant,loginType:'managed'}),/cannot be changed/);
 await assert.rejects(f.invite({...grant,password:'Must-not-be-used'}),/keep their own/);
 assert.equal((await f.db.query('SELECT count(*)::int AS n FROM team_access_logins')).rows[0].n,0);
 }finally{await f.db.close();}
});

test('username logins are business-scoped, separate from personal accounts, and survive schema reruns',async()=>{
 const f=await setup();try{
 const input={loginType:'managed',email:'',username:'  Kuyler@Skimmelkrans  ',password:'Office-password-123'};
 const grant=await f.invite(input);
 assert.equal(grant.username,'kuyler@skimmelkrans');assert.equal(grant.email,'');assert.equal(grant.memberUserId,null);assert.equal(grant.managedLogin,true);
 await assert.rejects(f.invite({...input,username:'KUYLER@SKIMMELKRANS'}),/already in use/);
 for(const username of ['ab','staff@example.com','bad space','x'.repeat(41)]) await assert.rejects(f.invite({...input,username}),/username/);
 await assert.rejects(f.invite({...input,username:'no.password',password:''}),/initial password/);
 const second=await f.invite({...input,username:'second.office'});assert.notEqual(grant.id,second.id);
 await f.db.exec(TEAM_ACCESS_SCHEMA);await f.db.exec(TEAM_ACCESS_SCHEMA);
 const personal=await f.invite({loginType:'existing'});
 f.setSession({user:member});await assert.rejects(f.service.loadTeamScope(grant.id));await f.service.loadTeamScope(personal.id);
 const token=await f.login.authenticateTeamLogin('owner','KUYLER@SKIMMELKRANS','Office-password-123');f.setSession(null);f.setCookie(token);
 const actor=await f.service.requireTeamActor();assert.equal(actor.username,'kuyler@skimmelkrans');assert.equal(actor.managedGrantId,grant.id);
 await f.service.loadTeamScope(grant.id);await assert.rejects(f.service.loadTeamScope(second.id));await assert.rejects(f.service.loadTeamScope(personal.id));await assert.rejects(f.service.requireTeamOwner());
 await assert.rejects(f.login.authenticateTeamLogin('other','kuyler@skimmelkrans','Office-password-123'));
 await assert.rejects(f.invite({...grant,loginType:'managed',username:'renamed'}),/unavailable/);
 const updated=await f.invite({...grant,loginType:'managed',password:'New-office-password-123'});
 assert.equal(await f.login.getManagedTeamActor(),null);
 await assert.rejects(f.login.authenticateTeamLogin('owner','kuyler@skimmelkrans','Office-password-123'));
 f.setCookie(await f.login.authenticateTeamLogin('owner','kuyler@skimmelkrans','New-office-password-123'));
 await f.service.setTeamGrantStatus(owner,updated.id,updated.version,'revoked');assert.equal(await f.login.getManagedTeamActor(),null);
 await assert.rejects(f.login.authenticateTeamLogin('owner','kuyler@skimmelkrans','New-office-password-123'));
 }finally{await f.db.close();}
});

test('universal username sign-in fails closed for legacy duplicates and reserves names across businesses',async()=>{
 const f=await setup();try{
 const grant=await f.invite({loginType:'managed',email:'',username:'unique.office',password:'Username-password-123'});
 await assert.rejects(f.service.saveTeamGrant({...owner,id:'other',email:'other@example.com'},{...f.input,scope:'all',registerIds:[],loginType:'managed',username:'UNIQUE.OFFICE',email:'',password:'Other-password-123'}),/already in use/);
 f.setSession(null);f.setCookie(await f.login.authenticateTeamLogin('','UNIQUE.OFFICE','Username-password-123'));
 assert.equal((await f.login.getManagedTeamActor()).managedGrantId,grant.id);
 // Preserve historic business-scoped duplicates without choosing a business by password.
 const duplicate=(await f.db.query("INSERT INTO team_access(owner_id,email,username,display_name,managed_login,status) VALUES('other',NULL,'unique.office','Old login',true,'active') RETURNING id")).rows[0];
 await f.db.query('INSERT INTO team_access_logins(grant_id,password_hash) SELECT $1,password_hash FROM team_access_logins WHERE grant_id=$2',[duplicate.id,grant.id]);
 await assert.rejects(f.login.authenticateTeamLogin('','unique.office','Username-password-123'));
 f.setCookie(await f.login.authenticateTeamLogin('owner','unique.office','Username-password-123'));
 assert.equal((await f.login.getManagedTeamActor()).managedGrantId,grant.id);
 }finally{await f.db.close();}
});

test('@business usernames and full personal emails have unambiguous sign-in routes',()=>{
 for(const name of ['kuyler@skimmelkrans','staff.office','staff_1@farm-2']) {
  assert.equal(policy.isDesktopUsername(name),true);assert.equal(policy.isEmailLogin(name),false);
 }
 for(const name of ['staff@example.com','bad@@farm','@farm','staff@','staff name','staff@farm.co.za'])assert.equal(policy.isDesktopUsername(name),false);
 assert.equal(policy.isEmailLogin('person@example.com'),true);
});

test('normal register hierarchy excludes forbidden members and private owner metadata',()=>{
 const {projectTeamGroups,desktopRegisterAssets,desktopRegisterSummaries}=load('lib/team-register.ts');
 const visible=policy.projectTeamAsset({...asset(aId,reg1),kind:'tractor',specsJson:{secretFinance:987654,includeInRegisterTotal:false}}, {permissions:{...policy.EMPTY_TEAM_PERMISSIONS}},'Farm',{value:500,metric:'hours'});
 const groups=[{id:'group',userId:'PRIVATE_OWNER',registerId:reg1,name:'Farm machinery',valueMode:'included_in_primary',privateNote:'PRIVATE NOTE',members:[{assetId:otherId,role:'primary',relationship:'primary',countsTowardTotal:true,sortOrder:0},{assetId:aId,role:'member',relationship:'grouped',countsTowardTotal:true,sortOrder:1}],createdAtIso:'PRIVATE DATE',updatedAtIso:'PRIVATE DATE'}, {id:'hidden',members:[{assetId:bId,role:'primary'}]}];
 const projected=projectTeamGroups(groups,[visible]);
 assert.equal(projected.length,1);assert.deepEqual(projected[0].members.map(m=>m.assetId),[aId]);assert.equal(projected[0].valueMode,'separate');
 const serialized=JSON.stringify(projected);assert(!serialized.includes(otherId));assert(!serialized.includes('PRIVATE'));assert(!serialized.includes('hidden'));
 const data={name:'Farm',assets:[visible],permissions:policy.EMPTY_TEAM_PERMISSIONS,groups:projected,version:1};
 const rendered=desktopRegisterAssets(data,'grant');assert.equal(rendered[0].value,0);assert.equal(rendered[0].kind,'tractor');assert.deepEqual(rendered[0].specsJson,{includeInRegisterTotal:false,usageMetric:"hours",usage_metric:"hours",usageMode:"hours",life_worked_percent:null});
 assert(!JSON.stringify(rendered).includes('987654'));assert.equal(desktopRegisterSummaries(data)[0].totalValue,0);
 data.assets=[{...visible,values:{current:100,replacement:200,insured:150},includeInRegisterTotal:true}];
 assert.equal(desktopRegisterSummaries(data)[0].totalValue,100);
 assert.equal(desktopRegisterAssets(data,'grant')[0].value,100);
});


test('desktop branding includes only the owner logo and accessible register logos', async()=>{
 const f=await setup();try {
  const grant=await f.active();
  const scope=await f.service.loadTeamScope(grant.id);
  assert.equal(scope.logoUrl,'https://example.com/owner.png');
  const assets=await f.service.teamAssetList(scope);
  assert.equal(assets.length,1);
  assert.deepEqual(assets[0].registerLogoUrls,['https://example.com/farm-a.png']);
  assert.equal(assets[0].values,undefined);
  const registers=load('lib/team-register.ts').desktopRegisterSummaries({assets});
  assert.deepEqual(registers.map(r=>r.id),[reg1]);
  assert.deepEqual(registers[0].logoUrls,['https://example.com/farm-a.png']);
  assert.equal(registers[0].showLogosOnRegister,true);
  assert.equal(registers[0].totalValue,0);
 }finally{await f.db.close();}
});

test('document modes and exclusions persist, enforce scope, and preserve older client saves',async()=>{
 const f=await setup();try{
 let grant=await f.active({documentAccess:'all',excludedDocumentIds:[docId]});
 assert.equal(grant.documentAccess,'all');assert.deepEqual(grant.excludedDocumentIds,[docId]);
 let scope=await f.service.loadTeamScope(grant.id);assert.deepEqual(await f.service.teamDocuments(scope),[]);
 const newId=randomUUID();f.docs.push({...f.docs[0],id:newId,title:'New manual'});
 assert.deepEqual((await f.service.teamDocuments(scope)).map(d=>d.id),[newId]);
 f.docs.push({...f.docs[0],id:randomUUID(),title:'Mixed asset document',assetLinks:[{id:aId},{id:bId}]});
 f.docs.push({...f.docs[0],id:randomUUID(),title:'Unlinked private document',assetLinks:[]});
 assert.deepEqual((await f.service.teamDocuments(scope)).map(d=>d.id),[newId]);
 grant=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version});
 assert.equal(grant.documentAccess,'all');assert.deepEqual(grant.excludedDocumentIds,[docId]);
 grant=await f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,documentIds:[docId],documentAccess:'none',permissions:{uploadDocuments:true}});
 scope=await f.service.loadTeamScope(grant.id);assert.deepEqual(await f.service.teamDocuments(scope),[]);assert.equal(scope.grant.permissions.uploadDocuments,true);
 await assert.rejects(f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,documentAccess:'invalid'}));
 await assert.rejects(f.service.saveTeamGrant(owner,{...f.input,id:grant.id,version:grant.version,documentAccess:'all',excludedDocumentIds:[randomUUID()]}));
 }finally{await f.db.close();}
});
test('excluded documents cannot be downloaded directly and permission updates are enforced',async()=>{
 const f=await setup();try{
 const grant=await f.active({documentAccess:'all',excludedDocumentIds:[docId]});const r=routes(f);const ctx={params:{membershipId:grant.id}};
 assert.equal((await r.documents.GET(request({},'?id='+docId),ctx)).status,404);assert.equal(r.downloads,0);
 }finally{await f.db.close();}
});
test('permission dependencies and summaries remain explicit',()=>{
 const on=policy.updateTeamPermission(policy.EMPTY_TEAM_PERMISSIONS,'completeMaintenance',true);
 assert.equal(on.viewMaintenance,true);assert.equal(on.completeMaintenance,true);
 const off=policy.updateTeamPermission(on,'viewMaintenance',false);assert.equal(off.completeMaintenance,false);
 assert.equal(policy.teamDocumentAccessLabel('none',12),'No document access');
 assert.equal(policy.teamDocumentAccessLabel('all',0,2),'All in-scope documents except 2 excluded');
 assert.equal(policy.TEAM_TEMPLATES.manager.permissions.viewValues,false);
 assert(!('manageUsers' in policy.TEAM_TEMPLATES.manager.permissions));
});
test('Dealer and Business create isolated logins with an empty own-asset scope and explicit client permissions',async()=>{
 for(const accountType of ['dealer','business']){
 const f=await setup({accountType,paid:true});try{
 f.setSession({user:owner});assert.equal((await f.service.requireTeamOwner()).profile.accountType,accountType);
 const grant=await f.invite({loginType:'managed',email:'',username:'desk.'+accountType,password:'Desktop-password-123',scope:'selected',registerIds:[],assetIds:[],clientWorkIds:[],permissions:{viewClientWork:true,viewClientContacts:true}});
 assert.deepEqual(grant.clientWorkIds,[]);assert.equal(grant.permissions.viewClientWork,true);assert.equal(grant.permissions.viewClientValues,false);
 f.setSession(null);f.setCookie(await f.login.authenticateTeamLogin('owner',grant.username,'Desktop-password-123'));
 const scope=await f.service.loadTeamScope(grant.id);assert.deepEqual(await f.service.teamAssetList(scope),[]);
 await assert.rejects(()=>f.service.requireTeamOwner(),/Only the business owner/);
 await assert.rejects(()=>f.service.saveTeamGrant(scope.actor,{...f.input}),/account holder/);
 f.setSession({user:owner});
 await assert.rejects(()=>f.invite({clientWorkIds:['lead:'+randomUUID()]}),/no longer shared/);
 const saved=await f.service.saveTeamGrant(owner,{...grant,loginType:'managed',displayName:'Updated name'});assert.equal(saved.displayName,'Updated name');assert.deepEqual(saved.clientWorkIds,[]);
 }finally{await f.db.close();}
 }
});


test('Middleman cannot administer desktop users or use legacy grants after account conversion',async()=>{
 const options={accountType:'dealer',accountSubtype:''};const f=await setup(options);
 try {
  const grant=await f.active();
  for(const subtype of ['middleman','machinery-middleman','MIDDLEMAN']){
   options.accountSubtype=subtype;
   f.setSession({user:owner});
   assert.equal(await f.service.canManageTeamAccess(),false);
   await assert.rejects(()=>f.service.requireTeamOwner(),/active Owner or Business/);
   await assert.rejects(()=>f.invite(),/Only the active desktop account holder/);
   f.setSession({user:member});
   await assert.rejects(()=>f.service.loadTeamScope(grant.id),/workspace is unavailable/);
  }
  options.accountSubtype='';options.accountType='middleman';
  assert.equal(await f.service.teamIssuerAvailable('owner',{accountType:'middleman',accountStatus:'active'}),false);
  options.accountType='dealer';
  assert.equal((await f.service.loadTeamScope(grant.id)).grant.id,grant.id);
 }finally{await f.db.close();}
});

test('Business requires an activated owner workspace for team administration and existing staff grants',async()=>{
 const options={accountType:'business',paid:true,role:'owner'};
 const f=await setup(options);
 try {
  const grant=await f.active();
  for(const [paid,role] of [[false,'owner'],[true,'member']]){
   options.paid=paid;options.role=role;f.setSession({user:owner});
   assert.equal(await f.service.canManageTeamAccess(),false);
   await assert.rejects(f.service.requireTeamOwner(),/Paid Business/);
   await assert.rejects(f.invite(),/active desktop account holder/);
   f.setSession({user:member});
   await assert.rejects(f.service.loadTeamScope(grant.id),/workspace is unavailable/);
  }
  options.paid=true;options.role='owner';f.setSession({user:owner});
  assert.equal(await f.service.canManageTeamAccess(),true);
 }finally{await f.db.close();}
});
