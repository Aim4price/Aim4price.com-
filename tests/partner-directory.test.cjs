const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const client=fs.readFileSync('app/asset-register/asset-register-client.tsx','utf8');
const start=client.indexOf('  async function loadQuotePartners('),end=client.indexOf('  function applyQuoteDirectoryFilters',start);
const code=ts.transpileModule(client.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({bounds=null,selected=[],initial=[],financeAudience=null}={}){
 const state={partners:initial,requests:[],search:'',stage:'',location:'George'},pending=[];
 const context={financeAudience,quoteLocationInput:'',selectedQuoteLeadType:'replacement_quote',quotePartnerSearch:'',quoteOptionForLeadType:leadType=>({partnerType:leadType==='finance'?'finance':'dealer'}),quoteDirectoryBoundsRef:{current:bounds},quotePartnerRequestRef:{current:0},selectedQuotePartnerIds:selected,
 setQuotePartners:v=>state.partners=typeof v==='function'?v(state.partners):v,setSelectedQuotePartnerIds:()=>{},setIsLoadingQuotePartners:()=>{},setNotice:()=>{},extractApiError:()=> 'Failed',setQuoteLocationInput:v=>state.location=v,setQuotePartnerSearch:v=>state.search=v,setDirectoryBusiness:()=>{},setQuoteDirectoryStage:v=>state.stage=v,
 // The extracted owner directory handlers use the guarded owner transport.
 ownerFetch:(url)=>{state.requests.push(url);return new Promise(resolve=>pending.push(partners=>resolve({ok:true,json:async()=>({ok:true,partners:partners.map(partner=>({shareAudience:'Dealer',...partner}))})})));}};
 const actions=new Function(...Object.keys(context),code+';return {loadQuotePartners,showAllQuotePartners};')(...Object.values(context));return{...actions,state,pending};
}
test('directory name searches preserve area and include businesses without coordinates',async()=>{
 const x=fixture({bounds:{west:20,east:24,south:-35,north:-32}}),request=x.loadQuotePartners('replacement_quote','Workshop');
 const url=new URL(x.state.requests[0],'https://test');assert.equal(url.searchParams.get('search'),'Workshop');assert.equal(url.searchParams.get('west'),'20');
 x.pending.shift()([{userId:'no-coordinates',businessName:'Workshop'}]);await request;assert.equal(x.state.partners[0].userId,'no-coordinates');
});
test('finance directory searches keep the chosen audience', async () => {
 const x = fixture({financeAudience:'Financier'});
 const request = x.loadQuotePartners('finance','Local');
 const url = new URL(x.state.requests[0],'https://test');
 assert.equal(url.searchParams.get('audience'),'Financier');
 x.pending.shift()([{userId:'lender',shareAudience:'Financier'},{userId:'books',shareAudience:'Accountant'}]);
 await request;
 assert.deepEqual(x.state.partners.map(partner=>partner.userId),['lender']);
});
test('browse all clears area while retaining selected umbrella recipients',async()=>{
 const chosen={userId:'chosen'};const x=fixture({bounds:{west:20,east:24,south:-35,north:-32},selected:['chosen'],initial:[chosen]});
 x.showAllQuotePartners();assert.equal(x.state.stage,'directory');assert.equal(x.state.location,'');
 assert.equal(x.state.requests[0],'/api/partners?type=dealer&scope=internal');
 x.pending.shift()([{userId:'other'}]);await new Promise(setImmediate);assert.deepEqual(x.state.partners.map(p=>p.userId),['chosen','other']);
});
test('a late search response cannot replace newer directory results',async()=>{
 const x=fixture(),a=x.loadQuotePartners('replacement_quote','old'),b=x.loadQuotePartners('replacement_quote','new');
 x.pending[1]([{userId:'new'}]);await b;x.pending[0]([{userId:'old'}]);await a;assert.equal(x.state.partners[0].userId,'new');
});
test('partner picker uses a directory without loading either map provider',()=>{
 assert.doesNotMatch(client,/GoogleDirectoryMap|setupQuoteMap|quoteLeafletMapRef|Business locations map|Expand partner map/);
 assert.match(client,/partner-directory-area/);assert.doesNotMatch(client,/Choose your location/);assert.match(client,/directoryStyles\.layout/);
});
test('name and area are sent independently and a new share drops previous recipients',async()=>{
 const x=fixture({selected:['previous'],initial:[{userId:'previous'}]});
 const request=x.loadQuotePartners('replacement_quote','Workshop',undefined,'George, Western Cape',false);
 const url=new URL(x.state.requests[0],'https://test');assert.equal(url.searchParams.get('search'),'Workshop');assert.equal(url.searchParams.get('area'),'George, Western Cape');
 x.pending.shift()([{userId:'new'}]);await request;assert.deepEqual(x.state.partners.map(p=>p.userId),['new']);
});
test('account directory combines parameterized area matching with business name search',async()=>{
 const source=fs.readFileSync('lib/partner-access.ts','utf8');const a=source.indexOf('export async function listPartnerDirectory('),b=source.indexOf('\nasync function getPartnerProfile',a);
 const code=ts.transpileModule(source.slice(a,b).replace('export async','async'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 let sql,params,externalInput;
 const mocks={ensurePartnerAccessTables:async()=>{},getDb:()=>({query:async(q,p)=>{sql=q;params=p;return{rows:[]};}}),asText:v=>String(v||''),mapPartnerRow:v=>v,distanceKm:()=>0,listExternalBusinesses:async input=>{externalInput=input;return[];}};
 const list=new Function(...Object.keys(mocks),code+';return listPartnerDirectory;')(...Object.values(mocks));
 await list({currentUserId:'owner',search:'Workshop',area:'George, Western Cape'});
 assert.ok(params.includes('%workshop%'));assert.ok(params.includes('%george%'));assert.ok(params.includes('%western cape%'));
 assert.match(sql,/concat_ws\(' ', town_city, province, address_line_1\)/);assert.equal(externalInput.area,'George, Western Cape');
});

test('internal business categories use registered account identities, approved listings and work types', async () => {
 const {PGlite}=require('@electric-sql/pglite');
 const db=new PGlite();
 try {
  const load=require('./helpers/load-ts.cjs');
  const policy=load('lib/register-paperwork.ts');
  const recipients=load('lib/register-share-recipient.ts',{'./db':{getDb:()=>db}});
  const listing=fs.readFileSync('lib/partner-access.ts','utf8');
  const start=listing.indexOf('export async function listPartnerDirectory('),end=listing.indexOf('\nasync function getPartnerProfile',start);
  const compiled=ts.transpileModule(listing.slice(start,end).replace('export async','async'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const context={ensurePartnerAccessTables:async()=>{},ensureBusinessNetwork:async()=>{},getDb:()=>db,asText:v=>String(v||''),
   mapPartnerRow:row=>({userId:row.user_id,displayName:row.display_name,businessName:row.business_name,brandFocus:row.partner_brand_focus}),
   distanceKm:()=>0,listExternalBusinesses:()=>{throw Error('Internal sharing queried external businesses');},
   accountAudience:policy.accountAudience,businessAudienceBySubtype:policy.businessAudienceBySubtype,internalDirectoryProfiles:recipients.internalDirectoryProfiles};
  const list=new Function(...Object.keys(context),compiled+';return listPartnerDirectory;')(...Object.values(context));
  await db.exec(`CREATE TABLE "user"(id text PRIMARY KEY,email text);
   CREATE TABLE account_profiles(user_id text,account_type text,account_subtype text,account_status text, partner_directory_enabled boolean,partner_directory_status text,
    display_name text,business_name text,phone text,marketplace_email text,province text,town_city text,address_line_1 text,logo_url text,
    website_url text,extra_photo_urls text[],partner_description text,partner_latitude numeric,partner_longitude numeric,partner_service_radius_km int,partner_brand_focus text,partner_services text);
   CREATE TABLE account_directory_listings(user_id text,business_id int,logo_data text);
   CREATE TABLE business_network(id int,name text,details jsonb,status text,accepted_at timestamptz);
   INSERT INTO business_network VALUES(1,'Published books','{"brandFocus":"Small businesses"}','active',now()),(2,'Hidden','{}','paused',now()),(3,'External only','{}','active',now());
   INSERT INTO account_directory_listings VALUES('books',1,''),('hidden',2,'');`);
  for(const [id,type,subtype,enabled,status] of [
   ['books','business','accounting-services',false,'active'],['bank','finance','bank',true,'active'],
   ['legacy-books','finance','accountant',true,'active'],['lender','business','finance-services',true,'active'],
   ['dealer','dealer','machinery-dealer',true,'active'],['insurer','dealer','insurance-services',true,'active'],
   ['renew','business','licensing-services',true,'active'],['hidden','dealer','machinery-dealer',true,'active'],
   ['inactive','business','accounting-services',true,'suspended'],['sender','finance','bank',true,'active'],
   ['outsider','owner','farmer',true,'active']]){
    await db.query('INSERT INTO "user" VALUES($1,$2)',[id,id+'@example.test']);
    await db.query("INSERT INTO account_profiles(user_id,account_type,account_subtype,partner_directory_enabled,account_status,partner_directory_status,display_name) VALUES($1,$2,$3,$4,$5,'approved',$1)",[id,type,subtype,enabled,status]);
  }
  await db.exec("UPDATE account_profiles SET partner_brand_focus='Fleet' WHERE user_id IN ('books','lender')");
  for(const [type,wanted] of Object.entries({finance:['Accountant','Accountant','Financier','Financier'],dealer:['Dealer'],insurance:['Insurer'],licensing:['Licence renewal partner']})){
   const rows=await list({currentUserId:'sender',partnerType:type,internalShare:true});
   assert.deepEqual(rows.map(p=>p.shareAudience).sort(),wanted.sort());
   for(const row of rows)assert.equal((await recipients.registerShareRecipient(row.userId,'sender')).audience,row.shareAudience);
  }
  for (const [audience, expected] of Object.entries({Financier: ['bank','lender'], Accountant: ['books','legacy-books']})) {
    const rows = await list({currentUserId:'sender', partnerType:'finance', internalShare:true, financeAudience:audience});
    assert.deepEqual(rows.map(row=>row.userId).sort(), expected);
    assert.ok(rows.every(row=>row.shareAudience===audience));
  }
  const books=await list({currentUserId:'sender',partnerType:'finance',search:'Published books',internalShare:true});
  assert.deepEqual(books.map(p=>[p.userId,p.brandFocus]),[['books','Small businesses']]);
  const lenders=await list({currentUserId:'sender',partnerType:'finance',financeAudience:'Financier',internalShare:true});
  assert.equal(lenders.find(row=>row.userId==='lender').brandFocus,'Fleet');
  for(const blocked of ['hidden','inactive','sender','outsider'])assert.equal(await recipients.registerShareRecipient(blocked,'sender'),null);
 } finally {await db.close();}
});

test('directory editor and owner preview describe each registered work type', () => {
  const load = require('./helpers/load-ts.cjs');
  const {accountAudience} = load('lib/register-paperwork.ts');
  const {partnerDirectoryCopy} = load('lib/partner-directory-copy.ts');
  for (const [type,subtype,title,focus] of [
    ['business','finance-services','Finance','Finance focus'],
    ['finance','accountant','Accounting','Client focus'],
    ['business','accounting-services','Accounting','Client focus'],
    ['dealer','machinery-dealer','Dealer or Supplier','Brands supplied or serviced'],
    ['business','insurance-services','Insurance','Cover specialities'],
    ['business','licensing-services','Licensing','Vehicle types'],
    ['business','contributor','Business services','Specialities'],
  ]) {
    const copy=partnerDirectoryCopy(accountAudience(type,subtype),subtype);
    assert.deepEqual([copy.title,copy.focus],[title,focus]);
    assert.ok(copy.servicesExample && copy.focusExample);
  }
});
