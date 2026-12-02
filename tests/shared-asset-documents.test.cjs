const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),{randomUUID}=require('node:crypto');
function load(file,mocks){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{if(!(name in mocks))throw Error(name);return mocks[name]},exports);return exports;}
test('shared document uploads enforce access, exclude invoices, keep owner scope and count successful retries once',async()=>{
 let allowed=true,canRead=false,revoked=false,uploads=0,created=0,events=[],usage=[],cleanup=[],stored;
 class Denied extends Error{constructor(message,status=403){super(message);this.status=status;}}
 const taxonomy=load('lib/account-document-taxonomy.ts',{});
 const client={query:async(sql,args)=>({rows:sql.includes('FROM shared_asset_activity')?events.filter(e=>e.id===args[0]).map(e=>({owner_id:e.ownerId,asset_id:e.assetId,actor_id:e.actorId,action:e.action,after_data:e.after})):[]})};
 const api=load('lib/shared-asset-documents.ts',{'./guest-leads':{readLeadPage:async()=>null},'./register-share-access':{},'./register-paperwork':{},'./db':{},
  'next/server':{NextResponse:class{}},
  './shared-asset-contributions':{contributionScope:async(target,permission)=>{if(!(permission==='addDocuments' ? allowed : permission==='updateDetails' && canRead))throw new Denied('not allowed');return{ownerId:'owner',assetId:'asset',user:{id:'recipient',name:'Business',email:'r@test'},token:'link',lock:async()=>{if(revoked)throw new Denied('revoked');}};}},
  './account-documents':{
   createAccountDocument:async(owner,input,hooks)=>{assert.equal(owner,'owner');assert.deepEqual(input.assetIds,['asset']);const prior=await hooks.before(client);if(prior)return stored;created++;stored={id:'doc',title:input.title,assetLinks:[{id:'asset'},{id:'other-private-asset'}]};await hooks.after(client,'doc');return stored;},
   listAccountDocuments:async(owner,options)=>{assert.equal(owner,'owner');assert.equal(options.assetId,'asset');return[{id:'doc',documentType:'insurance-policy',assetLinks:[{id:'asset'},{id:'other-private-asset'}]},{id:'invoice',documentType:'invoice-proof-of-purchase',assetLinks:[{id:'asset'}]}];},
   getAccountDocumentUploadReference:async()=>{throw Error('Unexpected download');},
   removeUnusedAccountDocumentUpload:async(owner,id)=>{assert.equal(owner,'owner');cleanup.push(id);}
  },
  './asset-register-uploads':{MAX_DOCUMENT_VAULT_UPLOAD_BYTES:25*1024*1024,isAllowedAssetRegisterDocument:()=>true,createAssetRegisterUpload:async({userId})=>{assert.equal(userId,'owner');return{id:'upload-'+ ++uploads,fileName:'policy.pdf',contentType:'application/pdf',byteSize:10};}},
  './account-document-taxonomy':taxonomy,
  './sharing-foundation':{ensureSharingFoundation:async()=>{},recordSharingUsage:async event=>usage.push(event)},
  './shared-asset-activity':{ensureSharedAssetActivity:async()=>{},recordSharedAssetActivity:async(_,event)=>events.push(event)},
  './business-network-api':{businessJson:(data,status=200)=>({data,status}),businessError:error=>({status:400,error:error.message}),requireBusinessOrigin:()=>{}},
  './external-lead-access':{ExternalLeadAccessError:Denied},'./business-network':{limitBusinessAction:async()=>{}}
 });
 const key=randomUUID();
 const post=(type='insurance-policy',id=key)=>api.sharedAssetDocuments({method:'POST',headers:new Headers(),formData:async()=>{const f=new FormData();f.set('file',new File(['policy'],'policy.pdf',{type:'application/pdf'}));f.set('requestId',id);f.set('documentType',type);f.set('title','Insurance policy');f.set('assetIds','["other-private-asset"]');return f;}},{token:'link',assetId:'asset'});
 allowed=false;assert.equal((await post()).status,403);assert.equal(uploads,0);allowed=true;
 assert.equal((await post('invoice-proof-of-purchase')).status,400);assert.equal(uploads,0);
 const first=await post();assert.equal(first.status,200);assert.deepEqual(first.data.document,{id:'doc'});
 assert.equal((await post()).status,200);assert.equal(created,1);assert.equal(events.length,1);assert.equal(usage.length,2);assert.equal(cleanup.length,1);
 revoked=true;assert.equal((await post('insurance-policy',randomUUID())).status,403);assert.equal(created,1);assert.equal(usage.length,2);assert.equal(cleanup.length,2);
 assert.equal((await api.sharedAssetDocuments({method:'GET',nextUrl:new URL('https://test/documents')},{token:'link',assetId:'asset'})).status,403);
 canRead=true;allowed=false;
 assert.equal((await post()).status,403);
 const read=await api.sharedAssetDocuments({method:'GET',nextUrl:new URL('https://test/documents')},{token:'link',assetId:'asset'});
 assert.deepEqual(read.data.documents,[{id:'doc',documentType:'insurance-policy',assetLinks:[{id:'asset'}]}]);
 const hidden=await api.sharedAssetDocuments({method:'GET',nextUrl:new URL('https://test/documents?id=invoice')},{token:'link',assetId:'asset'});assert.equal(hidden.status,404);
});

test('an asset upload retry reuses the classified vault record and charges once', async t => {
 const {PGlite} = require('@electric-sql/pglite');
 const db = new PGlite();
 t.after(()=>db.close());
 const query = async (sql,args) => {
  if (sql.includes('create table if not exists public.account_documents')) {
   await db.exec(sql);
   return {rows:[]};
  }
  return db.query(sql,args);
 };
 const client = {query,release(){}};
 const store = require('./helpers/load-ts.cjs')('lib/account-documents.ts',{
  './db':{getDb:()=>({query,connect:async()=>client})}, './asset-register-db':{},
  './asset-history-schema':{installAssetHistoryTriggers:async()=>{}},
 });
 await db.exec(`CREATE TABLE asset_register_items (id text,user_id text,title text,kind text,brand_name text,model_name text,year_model int);
   INSERT INTO asset_register_items (id,user_id,title) VALUES ('asset-1','owner','Tractor');
   CREATE TABLE asset_register_uploads (id text,user_id text);
   INSERT INTO asset_register_uploads VALUES ('file-a','owner'),('file-b','owner');`);
 const input = {title:'Annual accounts',fileName:'schedule.pdf',byteSize:10,contentType:'application/pdf',
  documentType:'accounting-record',notes:'Owned machinery',expiryDate:'2034-09-01',assetIds:['asset-1'],requestKey:randomUUID()};
 let charged = 0;
 const hooks = {after:async()=>{charged++;}};
 const first = await store.createAccountDocument('owner',{...input,uploadId:'file-a'},hooks);
 const retried = await store.createAccountDocument('owner',{...input,uploadId:'file-b'},hooks);
 assert.equal(retried.id,first.id);
 assert.equal(charged,1);
 assert.equal(retried.category,'tax-accounting');
 assert.equal(retried.documentType,'accounting-record');
 assert.equal(retried.notes,input.notes);
 assert.equal(retried.expiryDate,input.expiryDate);
 assert.deepEqual(retried.assetLinks.map(asset=>asset.id),input.assetIds);
 assert.deepEqual((await db.query('SELECT id FROM asset_register_uploads')).rows,[{id:'file-a'}]);
});
