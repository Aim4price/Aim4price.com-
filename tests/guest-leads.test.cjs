const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');
function load(file,mocks={}){
 const exports={};
 mocks={'./sharing-foundation':{ensureSharingFoundation:async()=>{},recordDeliveredAssets:async()=>{},recordSharingUsage:async()=>{},sharingPlan:async()=> 'desktop'},'./asset-groups':{getAssetGroupById:async()=>null},'./business-accounts':{canBusinessContribute:async()=>false},'./account-profile':{getAccountProfile:async()=>({accountType:'dealer',accountStatus:'active',businessName:'Workshop'})},...mocks};
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',code)(name=>{
  if(name in mocks)return mocks[name];
  if(name==='./received-grants')return load('lib/received-grants.ts',{...mocks,'./asset-registers':{ensureAssetRegisterTables:async()=>{}},'./partner-access':{ensurePartnerAccessTables:async()=>{}}});
  if(name==='./register-paperwork')return require('./helpers/load-ts.cjs')('lib/register-paperwork.ts');
  if(name==='./access-email')return load('lib/access-email.ts',{'./email-brand':load('lib/email-brand.ts')});
  if(name==='./guest-enquiry-credits')return {guestEnquiryAccess:async()=>({access:'sign-in'})};
  if(name==='./external-share-permissions')return load('lib/external-share-permissions.ts');
  if(name==='./external-lead-access')return load('lib/external-lead-access.ts',{...mocks,'./guest-leads':mocks['./guest-leads']||exports});
  return require(name);
 },exports);return exports;
}
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const shared=load('lib/business-network-shared.ts');
const snapshot=load('lib/asset-share-snapshot.ts',{'./licence-share-readiness':require('./helpers/load-ts.cjs')('lib/licence-share-readiness.ts'),'./asset-display-details':require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),'./asset-field-rules':require('./helpers/load-ts.cjs')('lib/asset-field-rules.ts'),'./asset-usage':load('lib/asset-usage.ts'),'./tractor-logic':{conditionLabel:key=>key}});
const asset={id:A,userId:'owner',title:'Tractor',kind:'tractor',serialNumber:'1234',value:100000,photos:[],condition:'good',privateNote:'PRIVATE',documents:[{name:'PRIVATE'}]};
const details={recipientName:'Workshop',recipientEmail:'workshop@example.com',request:'Please quote to repair this tractor.',replyName:'Owner',replyEmail:'owner@example.com',replyPhone:'0821234567',allowReply:true};
async function setup(){
 const pg=new PGlite();await pg.exec(`CREATE TABLE "user"(id text PRIMARY KEY); INSERT INTO "user" VALUES ('receiver');`);await pg.exec('CREATE TABLE sharing_usage_events(token text,account_id text,metric text); CREATE TABLE asset_groups(id uuid,user_id text,name text); CREATE TABLE asset_group_members(group_id uuid,asset_id uuid); CREATE TABLE account_profiles(user_id text PRIMARY KEY,business_name text); CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text NOT NULL)');await pg.query('INSERT INTO asset_register_items VALUES($1,$2),($3,$4)',[A,'owner',B,'other']);
 const query=(sql,params)=>params?pg.query(sql,params):pg.exec(sql).then(rows=>rows.at(-1));const client={query,release(){}},db={query,connect:async()=>client};
 const assetDb={getAssetRegisterItemsByRefs:async refs=>{const rows=(await pg.query('SELECT * FROM asset_register_items')).rows;return rows.filter(row=>refs.some(ref=>ref.assetId===row.id&&ref.userId===row.user_id)).map(row=>({...asset,id:row.id,userId:row.user_id}));}};
 const base=load('lib/asset-share-links.ts',{'./shared-market-assessment':{sharedMarketAssessments:async()=>({})},'./db':{getDb:()=>db},'./asset-register-db':assetDb,'./asset-share-snapshot':snapshot});
 const schema=load('lib/guest-lead-schema.ts',{'./db':{getDb:()=>db},'./asset-share-links':base,'./business-network':{ensureBusinessNetwork:async()=>{await pg.exec("CREATE TABLE IF NOT EXISTS business_network(id uuid PRIMARY KEY,email text UNIQUE,name text,status text)");}}});
 await pg.exec('CREATE TABLE asset_leads(id uuid,owner_user_id text,partner_user_id text,asset_register_item_id uuid,created_at timestamptz,viewed_at timestamptz,status text,owner_contact_name text,owner_message text,asset_snapshot_json jsonb,included_sections_json jsonb,lead_type text)');
 await schema.ensureGuestLeadSchema();return{pg,db,assetDb,base,schema};
}
test('acceptances are durable, do not publish and cannot overwrite an earlier acceptance',async()=>{
 const ctx=await setup(),{pg,db,schema}=ctx;
 const mod=load('lib/business-acceptances.ts',{'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared});
 try{const input={email:'workshop@example.com',businessName:'Workshop',contactName:'Manager',phone:'0821234567',accepted:true,googlePlaceId:'place-1',googleConfirmed:true,googleMapsUrl:'https://maps.google.com/?cid=123',town:'George',whatsappConfirmed:true};
 await assert.rejects(mod.recordBusinessAcceptance({...input,accepted:false}),/Confirm/);
 await assert.rejects(mod.recordBusinessAcceptance({...input,googleConfirmed:false}),/Confirm/);
 await assert.rejects(mod.recordBusinessAcceptance({...input,googleMapsUrl:'https://example.com'}));
 await mod.recordBusinessAcceptance(input);await mod.recordBusinessAcceptance({...input,businessName:'Overwritten'});
 const rows=await mod.listBusinessAcceptances();assert.equal(rows.length,1);assert.equal(rows[0].business_name,'Workshop');assert.equal(rows[0].details.googlePlaceId,'place-1');assert.equal(rows[0].details.town,'George');assert.equal(rows[0].details.whatsappConfirmed,true);assert.equal(rows[0].business_id,null);assert.equal((await pg.query('SELECT * FROM business_network')).rows.length,0);
 }finally{await pg.close();}
});
test('guest email codes are one-use and expire; sessions and manual activation cannot grant themselves paid access',async()=>{
 const{pg,db,schema}=await setup();let cookie='',sent=[];const limits=[];
 const oldKey=process.env.RESEND_API_KEY;process.env.RESEND_API_KEY='local-test';
 const mod=load('lib/guest-business-access.ts',{'next/headers':{cookies:()=>({get:()=>({value:cookie})})},'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared,'./business-network':{limitBusinessAction:async(key,limit)=>limits.push([key,limit])},'./email':{getSiteOrigin:()=> 'https://aim4price.test',sendAim4priceEmail:async message=>sent.push(message)}});
 try{
 await mod.startGuestLogin({email:details.recipientEmail},'ip');
 const code=sent[0].text.match(/\b\d{6}\b/)[0];
 await assert.rejects(mod.verifyGuestLogin(details.recipientEmail,'000000','ip'),/invalid/);
 cookie=await mod.verifyGuestLogin(details.recipientEmail,code,'ip');
 assert.equal((await mod.getGuestViewer()).active,false);
 await assert.rejects(mod.verifyGuestLogin(details.recipientEmail,code,'ip'),/invalid/);
 await assert.rejects(mod.setGuestBusinessAccess('admin',{email:details.recipientEmail,action:'activate',accessUntil:'2020-01-01'}),/future/);
 await mod.setGuestBusinessAccess('admin',{email:details.recipientEmail,action:'activate',accessUntil:new Date(Date.now()+86400000).toISOString(),note:'Paid offline'});
 assert.equal((await mod.getGuestViewer()).active,true);
 await mod.setGuestBusinessAccess('admin',{email:details.recipientEmail,action:'suspend'});assert.equal((await mod.getGuestViewer()).active,false);
 await pg.query("UPDATE guest_businesses SET suspended=false,access_until=now()-interval '1 second'");assert.equal((await mod.getGuestViewer()).active,false);
 assert.equal((await pg.query('SELECT * FROM guest_access_actions')).rows.length,2);
 await mod.startGuestLogin({email:details.recipientEmail,businessName:'Workshop',contactName:'Manager'},'ip');const expiredCode=sent.at(-1).text.match(/\b\d{6}\b/)[0];await pg.query("UPDATE guest_login_codes SET expires_at=now()-interval '1 second'");await assert.rejects(mod.verifyGuestLogin(details.recipientEmail,expiredCode,'ip'),/expired/);
 await mod.endGuestSession();assert.equal(await mod.getGuestViewer(),null);assert.ok(limits.some(([key])=>key.startsWith('guest-verify-email:')));
 }finally{if(oldKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=oldKey;await pg.close();}
});
test('each lead and report is owner/recipient scoped; payment never bypasses owner selection or lifecycle',async()=>{
 const{pg,db,schema,base,assetDb}=await setup();let session=null,guest=null;
 const mod=load('lib/guest-leads.ts',{'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared,'./asset-register-db':assetDb,'./asset-share-snapshot':snapshot,'./asset-share-links':base,'./guest-business-access':{getGuestViewer:async()=>guest},'./auth-session':{getServerSession:async()=>session},'./asset-register-account-access':{getAssetRegisterAccountAccess:async()=>({accountType:'owner'})}});
 try{
 const pdf={label:'Valuation',fileName:'valuation.pdf',data:Buffer.from('%PDF-1.4\nprivate report')};
 await assert.rejects(mod.createGuestLead('owner',[B],false,details,[pdf]),/does not own/);
 await assert.rejects(mod.createGuestLead('owner',[A],false,details,[{...pdf,data:Buffer.from('<html>')}]),/PDF/);
 const one=await mod.createGuestLead('owner',[A],false,details,[pdf]);const two=await mod.createGuestLead('owner',[A],false,{...details,recipientEmail:'second@example.com'},[pdf]);
 assert.notEqual(one.token,two.token);
 assert.equal((await mod.listOwnerGuestLeads('other',[A])).length,0);
 const lead=await mod.readLeadPage(one.token),other=await mod.readLeadPage(two.token),reportId=lead.reports[0].id;
 assert.ok(!JSON.stringify(lead).includes('private report'));assert.ok(!JSON.stringify(lead).includes('PRIVATE'));
 assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);
 guest={email:details.recipientEmail,active:false};assert.equal(await mod.resolveLeadAccess('owner',details.recipientEmail),'sign-in');assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);
 guest={email:'second@example.com',active:true};assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);
 guest={email:details.recipientEmail,active:true};assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);session={user:{id:'recipient',email:details.recipientEmail,emailVerified:true}};assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,200);assert.equal((await mod.loadProtectedLeadReport(one.token,other.reports[0].id)).status,404);assert.equal((await mod.loadProtectedLeadReport(two.token,other.reports[0].id)).status,403);
 // One removed member must invalidate the old bundled report while leaving the other member open.
 const extra='30000000-0000-4000-8000-000000000003';
 await pg.query('INSERT INTO asset_register_items(id,user_id) VALUES($1,$2)',[extra,'owner']);
 const bundle=await mod.createGuestLead('owner',[A,extra],false,details,[pdf]);
 const bundleReport=(await mod.readLeadPage(bundle.token)).reports[0];
 await pg.query('DELETE FROM asset_register_items WHERE id=$1',[extra]);
 const surviving=await mod.readLeadPage(bundle.token);
 assert.deepEqual(surviving.share.assets.map(item=>item.assetId),[A]);
 assert.deepEqual(surviving.reports,[]);
 assert.equal((await mod.loadProtectedLeadReport(bundle.token,bundleReport.id)).status,403);
 guest=null;session={user:{id:'other',email:details.recipientEmail,emailVerified:false}};assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);session.user.emailVerified=true;assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,403);
 session={user:{id:'owner'}};assert.equal(await mod.resolveLeadAccess('owner',details.recipientEmail),'owner');session=null;
 await base.revokeAssetShareLink('other',one.token);assert.ok(await mod.readLeadPage(one.token));await base.revokeAssetShareLink('owner',one.token);assert.equal(await mod.readLeadPage(one.token),null);assert.equal((await mod.loadProtectedLeadReport(one.token,reportId)).status,404);
 guest={email:'second@example.com',active:true};await pg.query('UPDATE asset_register_items SET user_id=$1 WHERE id=$2',['other',A]);assert.equal((await mod.loadProtectedLeadReport(two.token,other.reports[0].id)).status,404);
 }finally{await pg.close();}
});
test('guest activation API rejects non-admins and foreign origins',async()=>{
 const{NextRequest}=require('next/server');let user=null,called=false;
 const route=load('app/api/admin/guest-businesses/route.ts',{'next/server':require('next/server'),'../../../../lib/auth-session':{getAnyServerSession:async()=>user?{user}:null},'../../../../lib/account-constants':{isAim4priceAdminEmail:email=>email==='admin@example.com'},'../../../../lib/guest-business-access':{setGuestBusinessAccess:async()=>{called=true;},listGuestBusinesses:async()=>[]},'../../../../lib/business-acceptances':{listBusinessAcceptances:async()=>[]},'../../../../lib/business-network-api':{businessJson:(data,status=200)=>Response.json(data,{status}),businessBody:request=>request.json(),businessError:()=>Response.json({}, {status:400})},'../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:origin=>origin==='https://aim4price.com'}});
 const req=origin=>new NextRequest('https://aim4price.com/api/admin/guest-businesses',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:'{}'});
 assert.equal((await route.POST(req('https://aim4price.com'))).status,403);user={id:'user',email:details.recipientEmail};assert.equal((await route.POST(req('https://aim4price.com'))).status,403);user={id:'admin',email:'admin@example.com'};assert.equal((await route.POST(req('https://evil.example'))).status,403);assert.equal(called,false);assert.equal((await route.POST(req('https://aim4price.com'))).status,200);assert.equal(called,true);
});

test('enquiries allow confirmed WhatsApp-only recipients but restrict reports to an email identity',async()=>{
 const{pg,db,schema,base,assetDb}=await setup();
 const mod=load('lib/guest-leads.ts',{'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared,'./asset-register-db':assetDb,'./asset-share-snapshot':snapshot,'./asset-share-links':base,'./guest-business-access':{getGuestViewer:async()=>null},'./auth-session':{getServerSession:async()=>null},'./asset-register-account-access':{getAssetRegisterAccountAccess:async()=>null}});
 try{
  assert.equal(Object.hasOwn(mod.validateLeadDetails({...details,audience:'Dealer',documentIds:[A]}), 'documentIds'), false);
  assert.throws(()=>mod.validateLeadDetails({...details,recipientEmail:''}),/email or confirmed WhatsApp/);
  assert.throws(()=>mod.validateLeadDetails({...details,recipientEmail:'',recipientWhatsApp:'0821234567'}),/country code/);
  const whatsapp={...details,recipientEmail:'',recipientWhatsApp:'+27 82 123 4567',allowSubmissions:false};
  const link=await mod.createGuestLead('owner',[A],true,whatsapp,[]);
  assert.equal((await mod.readLeadPage(link.token)).details.recipientWhatsApp,'+27821234567');
  await assert.rejects(mod.createGuestLead('owner',[A],true,whatsapp,[{label:'Report',fileName:'report.pdf',data:Buffer.from('%PDF-1.4')}]),/recipient email/);
 }finally{await pg.close();}
});

test('incoming documents are opt-in, owner-private, review-only and respect link and asset lifecycle',async()=>{
 const{pg,db,schema,base,assetDb}=await setup();let session=null;
 const mocks={'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared,'./asset-register-db':assetDb,'./asset-share-snapshot':snapshot,'./asset-share-links':base,'./guest-business-access':{getGuestViewer:async()=>null},'./auth-session':{getServerSession:async()=>session},'./asset-register-account-access':{getAssetRegisterAccountAccess:async()=>({})}};
 const lead=load('lib/guest-leads.ts',mocks),docs=load('lib/lead-submissions.ts',{...mocks,'./guest-leads':lead});
 const file={data:Buffer.from('%PDF-1.4\nquote'),fileName:'quote.pdf',contentType:'application/pdf',byteSize:14,sha256:'fixture',pageOrder:0},input={name:'Workshop',contact:'workshop@example.com',kind:'quote',note:'Please review'};
 try{
  const disabled=await lead.createGuestLead('owner',[A],false,details,[]);
  await assert.rejects(docs.submitLeadDocument(disabled.token,input,file,'receiver'),/not shared/);
  const one=await lead.createGuestLead('owner',[A],false,{...details,allowSubmissions:true},[]);
  await assert.rejects(docs.submitLeadDocument(one.token,input,file,'receiver'),/signed-in, approved/);
  session={user:{id:'receiver',name:'Workshop',email:details.recipientEmail,emailVerified:true}};
  const retryable={...input,requestId:require('node:crypto').randomUUID()};
  await docs.submitLeadDocument(one.token,retryable,file,'receiver');
  await docs.submitLeadDocument(one.token,retryable,file,'receiver');
  assert.equal((await docs.listLeadSubmissions('owner',one.token)).length,1);
  assert.deepEqual(await docs.listLeadSubmissions('other',one.token),[]);
  const [submission]=await docs.listLeadSubmissions('owner',one.token);
  assert.equal(submission.status,'pending');assert.ok(!('file_data' in submission));
  assert.equal(await docs.downloadLeadSubmission('other',one.token,submission.id),null);
  await assert.rejects(docs.reviewLeadSubmission('other',one.token,submission.id,'accepted'),/unavailable/);
  await docs.reviewLeadSubmission('owner',one.token,submission.id,'accepted');
  await assert.rejects(docs.reviewLeadSubmission('owner',one.token,submission.id,'rejected'),/already/);
  assert.equal((await docs.listLeadSubmissions('owner',one.token))[0].status,'accepted');
  assert.equal((await pg.query('SELECT user_id FROM asset_register_items WHERE id=$1',[A])).rows[0].user_id,'owner');
  session={user:{id:'receiver',email:details.recipientEmail,emailVerified:true}};
  const delivered = await lead.listReceivedSharedEnquiries();
  assert.equal(delivered.length,1);
  assert.ok(delivered.every(share=>!share.viewed && share.assets.every(asset=>!asset.viewed)));
  await pg.query("INSERT INTO sharing_usage_events(token,account_id,metric) VALUES($1,'receiver','enquiry_opened'),($2,'another','enquiry_opened')",[disabled.token,one.token]);
  assert.deepEqual((await lead.listReceivedSharedEnquiries()).filter(share=>share.viewed).map(share=>share.token),[]);
  await lead.markSharedAssetViewed('receiver',one.token,A);
  await lead.markSharedAssetViewed('receiver',one.token,A);
  const refreshed=await lead.listReceivedSharedEnquiries();
  assert.equal(refreshed.filter(share=>share.viewed).length,1);
  assert.deepEqual(refreshed.flatMap(share=>share.assets.filter(asset=>asset.viewed).map(asset=>[share.token,asset.id])),[[one.token,A]]);
  session={user:{id:'receiver',email:details.recipientEmail,emailVerified:false}};assert.equal((await lead.listReceivedSharedEnquiries()).length,1);
  await base.revokeAssetShareLink('owner',one.token);
  await assert.rejects(docs.submitLeadDocument(one.token,input,file,'receiver'),/no longer available/);
  assert.ok(await docs.downloadLeadSubmission('owner',one.token,submission.id),'owner retains received documents after revocation');
  session={user:{id:'receiver',name:'Workshop',email:details.recipientEmail,emailVerified:true}};
  const two=await lead.createGuestLead('owner',[A],false,{...details,allowSubmissions:true},[]);
  for(let i=0;i<10;i++)await docs.submitLeadDocument(two.token,input,file,'receiver');
  await docs.submitLeadDocument(two.token,input,file,'receiver');
  assert.equal((await docs.listLeadSubmissions('owner',two.token)).length,11);
  await pg.query("UPDATE asset_register_items SET user_id='new-owner' WHERE id=$1",[A]);
  await assert.rejects(docs.submitLeadDocument(two.token,input,file,'receiver'),/no longer available/);
  session={user:{id:'receiver',email:details.recipientEmail,emailVerified:true}};assert.deepEqual(await lead.listReceivedSharedEnquiries(),[]);
 }finally{await pg.close();}
});

test('document API rejects foreign writes, gates reviews by session, and validates uploaded bytes',async()=>{
 const {NextRequest}=require('next/server');let session=null,enabled=true,submitted=0,reviewed=0;
 const route=load('app/api/asset-share-links/[token]/submissions/route.ts',{
  '../../../../../lib/auth-session':{getServerSession:async()=>session},
  '../../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>({})},
  '../../../../../lib/business-network-api':{
   businessHeaders:{'Cache-Control':'private, no-store'},businessJson:(d,s=200)=>Response.json(d,{status:s}),businessError:e=>Response.json({error:e.message},{status:400}),
   requireBusinessOrigin:r=>{if(r.headers.get('origin')!=='https://aim4price.com')throw new Error('Invalid origin');},businessBody:r=>r.json(),
  },
  '../../../../../lib/business-network':{limitBusinessAction:async()=>{}},
  '../../../../../lib/external-lead-access':{requireExternalLeadAction:async()=>{if(!enabled)throw Error('This action is disabled.');return{user:{id:'recipient'}};}},
  '../../../../../lib/public-invoice-drop-security':load('lib/public-invoice-drop-security.ts'),
  '../../../../../lib/lead-submissions':{submitLeadDocument:async()=>submitted++,listLeadSubmissions:async id=>{assert.equal(id,'owner');return[]},reviewLeadSubmission:async id=>{assert.equal(id,'owner');reviewed++},downloadLeadSubmission:async id=>{assert.equal(id,'owner');return{file_data:Buffer.from('%PDF-1.4'),file_name:'quote.pdf',content_type:'application/pdf'}}},
 });
 const ctx={params:{token:'g'.repeat(43)}},url='https://aim4price.com/api/asset-share-links/'+ctx.params.token+'/submissions';
 const request=(data='%PDF-1.4\n%%EOF',origin='https://aim4price.com')=>{const form=new FormData();form.set('file',new Blob([data],{type:'application/pdf'}),'quote.pdf');form.set('kind','quote');return new NextRequest(url,{method:'POST',headers:{origin},body:form});};
 assert.equal((await route.POST(request('%PDF-1.4','https://evil.test'),ctx)).status,400);assert.equal(submitted,0);
 enabled=false;assert.equal((await route.POST(request(),ctx)).status,400);enabled=true;
 assert.equal((await route.POST(request('<html>not a PDF</html>'),ctx)).status,400);assert.equal(submitted,0);
 assert.equal((await route.POST(request(),ctx)).status,200);assert.equal(submitted,1);
 assert.equal((await route.GET(new NextRequest(url),ctx)).status,401);
 const patch=()=>new NextRequest(url,{method:'PATCH',headers:{origin:'https://aim4price.com','content-type':'application/json'},body:JSON.stringify({id:A,status:'accepted'})});
 assert.equal((await route.PATCH(patch(),ctx)).status,401);assert.equal(reviewed,0);
 session={user:{id:'owner'}};assert.equal((await route.GET(new NextRequest(url),ctx)).status,200);
 assert.equal((await route.PATCH(patch(),ctx)).status,200);assert.equal(reviewed,1);
 const download=await route.GET(new NextRequest(url+'?id='+A),ctx);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);assert.equal(download.headers.get('x-content-type-options'),'nosniff');assert.match(download.headers.get('cache-control'),/no-store/);
});

test('received registers keep their book identity and only open for the intended recipient',async()=>{
 const {pg,db,schema,base,assetDb}=await setup();
 let session={user:{id:'receiver',email:details.recipientEmail,emailVerified:true}};
 const lead=load('lib/guest-leads.ts',{'./db':{getDb:()=>db},'./guest-lead-schema':schema,'./business-network-shared':shared,'./asset-register-db':assetDb,'./asset-share-snapshot':snapshot,'./asset-share-links':base,'./auth-session':{getServerSession:async()=>session},'./asset-register-account-access':{getAssetRegisterAccountAccess:async()=>null}});
 try{
  await pg.query('UPDATE asset_register_items SET user_id=$1 WHERE id=$2',['owner',B]);
  const send=(ids,extra={})=>lead.createGuestLead('owner',ids,false,{...details,audience:'Dealer',...extra},[],undefined,undefined,undefined,'receiver');
  const old=await send([A,B]), named=await send([A],{registerName:' Fleet Register '});
  const read=token=>lead.listReceivedSharedEnquiries({token});
  const [register]=await read(named.token);
  assert.deepEqual([register.title,register.register,register.assetCount,register.viewed],['Fleet Register',true,1,false]);
  const individual=await send([A]);
  assert.deepEqual(await read(named.token),[]);
  assert.equal((await read(individual.token))[0].register,false);
  const [legacy]=await read(old.token);
  assert.deepEqual([legacy.title,legacy.register,legacy.assetCount],['Shared asset register',true,1]);
  await pg.query('DELETE FROM asset_register_items WHERE id=$1',[B]);
  assert.deepEqual(await read(old.token),[]);
  session.user.id='other';
  assert.deepEqual(await read(named.token),[]);
  session.user.id='receiver';
  await base.revokeAssetShareLink('owner',named.token);
  assert.deepEqual(await read(named.token),[]);
 }finally{await pg.close();}
});

test('removing a received register drops only that account’s grant and permits a fresh share', async () => {
 const {pg, db, schema, base, assetDb} = await setup();
 const recipient = {id:'receiver', email:details.recipientEmail, emailVerified:true};
 let viewer = recipient;
 const mocks = {'./db':{getDb:()=>db}, './guest-lead-schema':schema, './business-network-shared':shared,
   './asset-register-db':assetDb, './asset-share-snapshot':snapshot, './asset-share-links':base,
   './guest-business-access':{getGuestViewer:async()=>null}, './auth-session':{getServerSession:async()=>({user:viewer})},
   './asset-register-account-access':{getAssetRegisterAccountAccess:async()=>({})}};
 const {readLeadPage, listReceivedSharedEnquiries, createGuestLead} = load('lib/guest-leads.ts',mocks);
 const debits = [];
 const {removeReceivedShare} = load('lib/remove-received-share.ts',{...mocks,'./partner-access':{ensurePartnerAccessTables:async()=>{}},
   './business-credits':{saveBusinessResult:async (_id,_kind,save,resultKey)=>{
     const result = await save(db), key = resultKey({rowCount:result.affectedRows});
     if(key) debits.push(key);
   }}});
 try {
   await pg.query("UPDATE asset_register_items SET user_id='owner' WHERE id=$1",[B]);
   const invite = {...details, audience:'Dealer', registerName:'Fleet register'};
   const register = await createGuestLead('owner',[A,B],false,invite,[]);
   const separate = await createGuestLead('owner',[A],false,details,[]);
   const outsider = {id:'other',email:'other@example.com'};
   await removeReceivedShare(register.token,outsider);
   assert.equal((await listReceivedSharedEnquiries()).length,2);
   await removeReceivedShare(register.token,recipient);
   await removeReceivedShare(register.token,recipient);
   assert.equal(debits.length,1);
   assert.equal(await readLeadPage(register.token),null);
   assert.deepEqual((await listReceivedSharedEnquiries()).map(s=>s.token),[separate.token]);
   assert.ok(await readLeadPage(separate.token));
   viewer = {id:'owner',email:'owner@example.com',emailVerified:true};
   assert.equal((await readLeadPage(register.token)).share.assets.length,2);
   const fresh = await createGuestLead('owner',[A,B],false,invite,[]);
   viewer = recipient;
   assert.ok(await readLeadPage(fresh.token));
   assert.deepEqual((await pg.query('SELECT id FROM asset_register_items ORDER BY id')).rows.map(r=>r.id),[A,B]);
   // A shared link opened by two accounts can be removed independently.
   await pg.query("UPDATE asset_share_links SET lead_details=lead_details - 'recipientEmail' WHERE token=$1",[fresh.token]);
   await pg.query("INSERT INTO sharing_usage_events VALUES($1,$2,'enquiry_opened'),($1,$3,'enquiry_opened')",[fresh.token,recipient.id,outsider.id]);
   await removeReceivedShare(fresh.token,recipient);
   viewer = {...outsider,emailVerified:true};
   assert.ok(await readLeadPage(fresh.token));
   assert.equal(await removeReceivedShare('invalid-id',recipient),false);
 } finally { await pg.close(); }
});

test('legacy group removal respects the sender, recipient and invitation batch', async () => {
 const {pg,db,schema} = await setup();
 const {randomUUID} = require('node:crypto');
 const ids = Array.from({length:6},()=>randomUUID());
 const {removeReceivedShare} = load('lib/remove-received-share.ts',{'./db':{getDb:()=>db},'./guest-lead-schema':schema,
   './partner-access':{ensurePartnerAccessTables:async()=>{}},'./business-credits':{}});
 try {
   await pg.exec('DROP TABLE asset_leads; CREATE TABLE asset_leads(id uuid PRIMARY KEY, owner_user_id text, partner_user_id text, included_sections_json jsonb);');
   const grants = [['owner','receiver','batch'],['owner','receiver','batch'],['owner','receiver','second'],
     ['another-owner','receiver','batch'],['owner','other','batch'],['owner','receiver',null]];
   for (const [i,[sender,to,batch]] of grants.entries()) {
     await pg.query('INSERT INTO asset_leads VALUES($1,$2,$3,$4)',[ids[i],sender,to,JSON.stringify(batch?{assetGroupShare:{batchId:batch}}:{})]);
   }
   const removed = async()=> (await pg.query("SELECT id FROM asset_leads WHERE included_sections_json->>'recipientRemovedAt' IS NOT NULL")).rows.map(x=>x.id).sort();
   const user = {id:'receiver',email:details.recipientEmail};
   await removeReceivedShare(ids[0],{id:'other',email:'x@example.com'});
   assert.deepEqual(await removed(),[]);
   await removeReceivedShare(ids[0],user);
   await removeReceivedShare(ids[1],user);
   assert.deepEqual(await removed(),ids.slice(0,2).sort());
   await removeReceivedShare(ids[5],user);
   assert.deepEqual(await removed(),[ids[0],ids[1],ids[5]].sort());
 } finally {await pg.close();}
});

test('removal requires a trusted origin and derives the recipient from the session', async () => {
 const {NextRequest} = require('next/server');
 const user = {id:'recipient',email:details.recipientEmail};
 let session = null;
 const removals = [];
 const {DELETE} = load('app/api/received-shares/[id]/route.ts',{
   '../../../../lib/trusted-request-origin':load('lib/trusted-request-origin.ts'),
   '../../../../lib/auth-session':{getServerSession:async()=>session},
   '../../../../lib/business-credits':{CreditLimitError:class extends Error{}},
   '../../../../lib/remove-received-share':{removeReceivedShare:async(id,actor)=>{removals.push([id,actor]);return true;}}
 });
 function request(origin) {
   return new NextRequest('https://www.aim4price.com/api/received-shares/sample?userId=owner',{method:'DELETE',headers:{origin}});
 }
 const context = {params:{id:'sample'}};
 assert.equal((await DELETE(request('https://www.aim4price.com'),context)).status,401);
 session = {user};
 assert.equal((await DELETE(request('https://example.test'),context)).status,403);
 assert.deepEqual(removals,[]);
 assert.equal((await DELETE(request('https://www.aim4price.com'),context)).status,204);
 assert.deepEqual(removals,[['sample',user]]);
});
