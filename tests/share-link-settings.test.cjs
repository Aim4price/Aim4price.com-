const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');
const {NextRequest}=require('next/server');
function load(file,mocks){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{if(name in mocks)return mocks[name];throw Error(name);},exports);return exports;}
test('owner can edit a live link in place, preserving recipient and non-editable policies',async()=>{
 const pg=new PGlite();
 try {
  await pg.exec('CREATE TABLE asset_share_links(token text,user_id text,revoked_at timestamptz,history_deleted_at timestamptz,lead_details jsonb,password_hash text,include_photos boolean); CREATE TABLE asset_share_sessions(share_token text)');
  const token='a'.repeat(43),revoked='b'.repeat(43),deleted='c'.repeat(43);
  const details={recipientEmail:'recipient@example.test',accessMode:'signed-in',permissions:{addPhotos:true,reports:true,documents:true,directUpdates:false,allReports:false}};
  await pg.query('INSERT INTO asset_share_links(token,user_id,revoked_at,history_deleted_at,lead_details) VALUES($1,$2,NULL,NULL,$3)',[token,'owner',details]);
  await pg.query('INSERT INTO asset_share_links(token,user_id,revoked_at,history_deleted_at,lead_details) VALUES($1,$2,now(),NULL,$3),($4,$2,NULL,now(),$3)',[revoked,'owner',details,deleted]);
  let session={user:{id:'owner'}};
  const route=load('app/api/asset-share-links/history/route.ts',{
   'next/server':require('next/server'),
   '../../../../lib/auth-session':{getServerSession:async()=>session},
   '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
   '../../../../lib/guest-lead-schema':{ensureGuestLeadSchema:async()=>{}},
   '../../../../lib/db':{getDb:()=>pg},
   '../../../../lib/asset-share-snapshot':{parseShareAssetIds:()=>[]},
   '../../../../lib/business-network-api':{businessBody:r=>r.json(),requireBusinessOrigin:r=>{if(r.headers.get('origin')!=='https://aim4price.test')throw Error('origin');}},
   '../../../../lib/external-share-permissions':load('lib/external-share-permissions.ts',{}),
   '../../../../lib/register-paperwork':require('./helpers/load-ts.cjs')('lib/register-paperwork.ts'),
   '../../../../lib/asset-share-links':{hashAssetSharePassword:async value=>value?`test-hash:${value}`:null},
  });
  const call=(input,origin='https://aim4price.test')=>route.PATCH(new NextRequest('https://aim4price.test/api/asset-share-links/history',{method:'PATCH',headers:{origin},body:JSON.stringify(input)}));
  const input={token,permissions:{history:true,addPhotos:false,addCosts:true,directUpdates:true,reports:false,documents:false,allReports:true}};
  session=null;assert.equal((await call(input)).status,403);
  session={user:{id:'other'}};assert.equal((await call(input)).status,409);
  session={user:{id:'owner'}};assert.equal((await call(input,'https://evil.test')).status,400);
  assert.equal((await call({...input,token:revoked})).status,409);
  assert.equal((await call({...input,token:deleted})).status,409);
  assert.equal((await call({...input,token:'invalid'})).status,400);
  assert.equal((await call({...input,permissions:[]})).status,400);
  const response=await call(input);assert.equal(response.status,200);
  const saved=(await pg.query('SELECT * FROM asset_share_links WHERE token=$1',[token])).rows[0];
  assert.equal(saved.token,token);assert.equal(saved.lead_details.recipientEmail,details.recipientEmail);
  assert.equal(saved.lead_details.accessMode,'signed-in');
  assert.equal(saved.lead_details.permissions.history,true);
  assert.equal((await call({...input,permissions:{...input.permissions,history:false}})).status,200);
  assert.equal((await pg.query('SELECT lead_details FROM asset_share_links WHERE token=$1',[token])).rows[0].lead_details.permissions.history,false);
  const protectedResponse=await call({...input,password:'shared-secret'});assert.equal(protectedResponse.status,200);assert.equal((await protectedResponse.json()).protected,true);
  assert.equal((await pg.query('SELECT password_hash FROM asset_share_links WHERE token=$1',[token])).rows[0].password_hash,'test-hash:shared-secret');
  const unprotectedResponse=await call({...input,password:''});assert.equal(unprotectedResponse.status,200);assert.equal((await unprotectedResponse.json()).protected,false);
  assert.equal((await pg.query('SELECT password_hash FROM asset_share_links WHERE token=$1',[token])).rows[0].password_hash,null);
  assert.deepEqual(Object.fromEntries(['addPhotos','addCosts','reports','documents','directUpdates','allReports'].map(k=>[k,saved.lead_details.permissions[k]])),{addPhotos:false,addCosts:true,reports:true,documents:true,directUpdates:false,allReports:false});
  assert.equal((await response.json()).permissions.addCosts,true);
  const licence='l'.repeat(43);
  const finance='f'.repeat(43);
  await pg.query('INSERT INTO asset_share_links(token,user_id,lead_details) VALUES($1,$2,$3)',[finance,'owner',{...details,audience:'Financier',roleActions:['agreement']}]);
  const financeSettings={token:finance,audience:'Financier',roleActions:['agreement','addPhotos','viewDocuments'],includePhotos:true,
    includeFinanceFigures:false,includeGroupFigures:true,downloadReports:true};
  assert.equal((await call(financeSettings)).status,200);
  const financeRow=(await pg.query('SELECT lead_details,include_photos FROM asset_share_links WHERE token=$1',[finance])).rows[0];
  assert.equal(financeRow.include_photos,true);
  assert.equal(financeRow.lead_details.includeFinanceFigures,false);
  assert.equal(financeRow.lead_details.includeGroupFigures,true);
  assert.deepEqual(new Set(financeRow.lead_details.roleActions),new Set(financeSettings.roleActions));
  assert.equal((await call({...financeSettings,roleActions:['balance']})).status,400);
  assert.equal((await call({...financeSettings,token})).status,409);
  const licenceDetails={...details,audience:'Licence renewal partner',roleActions:['renew','licence','upload'],downloadReports:true};
  await pg.query('INSERT INTO asset_share_links(token,user_id,lead_details) VALUES($1,$2,$3)',[licence,'owner',licenceDetails]);
  const changeLicence={token:licence,roleActions:['upload','history'],downloadReports:false};
  assert.equal((await call({...changeLicence,roleActions:['renew']})).status,400);
  assert.equal((await call({...changeLicence,token})).status,409);
  assert.equal((await call({...input,token:licence})).status,409);
  const updated=await call(changeLicence);
  assert.equal(updated.status,200);
  assert.deepEqual((await pg.query('SELECT lead_details FROM asset_share_links WHERE token=$1',[licence])).rows[0].lead_details,
    {...licenceDetails,roleActions:['upload','history'],downloadReports:false});
  for (const [selection,expected] of [[['updateAsset'],['assetIdentity','yearModel']],[['yearModel'],['yearModel']],[['assetIdentity'],['assetIdentity']]]) {
    const response=await call({...changeLicence,roleActions:selection});
    assert.equal(response.status,200);
    assert.deepEqual((await response.json()).roleActions,expected);
  }
  for(const includePhotos of [true,false]) {
    assert.equal((await call({...changeLicence,roleActions:['serialNumber','addPhotos'],includePhotos})).status,200);
    assert.equal((await pg.query('SELECT include_photos FROM asset_share_links WHERE token=$1',[licence])).rows[0].include_photos,includePhotos);
  }
  assert.equal((await call({...changeLicence,roleActions:[]})).status,200);
  assert.deepEqual((await pg.query('SELECT lead_details FROM asset_share_links WHERE token=$1',[licence])).rows[0].lead_details.roleActions,[]);
 } finally {await pg.close();}
});
