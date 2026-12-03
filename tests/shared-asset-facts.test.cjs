const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(name=>{if(!(name in mocks))throw Error(name);return mocks[name]},exports);return exports;}
test('live lead facts require recipient access, preserve owner scope and expose only basic status',async()=>{
 let valuationShared=false, user=null,allowed=false,active=true,asset={id:'asset',title:'Tractor',isFinanced:true,isInsured:false,isLicensed:true,lastKnownLat:-25,lastKnownLng:28,photos:[],specsJson:{financeStatus:'paid',insurancePolicyNumber:'PRIVATE'},financeNote:'PRIVATE'};
 const snapshot=load('lib/asset-share-snapshot.ts',{'./licence-share-readiness':require('./helpers/load-ts.cjs')('lib/licence-share-readiness.ts'),'./asset-display-details':require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),'./asset-field-rules':require('./helpers/load-ts.cjs')('lib/asset-field-rules.ts'),'./asset-usage':{resolveAssetUsage:()=>({}),formatResolvedAssetUsage:()=> '1 300 hours'},'./tractor-logic':{conditionLabel:s=>s}});
 const prefix='../../../../../lib/';
 const api=load('app/api/asset-leads/[leadId]/facts/route.ts',{
  [prefix+'shared-market-assessment']:{sharedMarketAssessments:async(owner,assets,shared)=>{assert.equal(owner,'owner');assert.equal(shared,valuationShared);return shared?{asset:{priceExVat:500,assessedAt:'2026-10-22T10:00:00Z',needsReview:false}}:{}}},
  [prefix+'auth-session']:{getServerSession:async()=>user?{user}:null},
  [prefix+'account-profile']:{getAccountProfile:async()=>({accountType:'business',accountStatus:active?'active':'blocked'})},
  [prefix+'partner-access']:{getAssetLeadForPartner:async input=>{assert.equal(input.dealerUserId,'recipient');return allowed?{ownerUserId:'owner',assetRegisterItemId:'asset',includedSections:{valuationSummary:valuationShared}}:null;}},
  [prefix+'asset-register-db']:{getAssetRegisterItemById:async(owner,id)=>{assert.equal(owner,'owner');assert.equal(id,'asset');return asset;}},
  [prefix+'asset-share-snapshot']:snapshot,
  [prefix+'business-network-api']:{businessJson:(data,status=200)=>({data,status}),businessError:error=>{throw error;}},
 });
 const read=()=>api.GET(new Request('https://test'),{params:{leadId:'lead'}});
 assert.equal((await read()).status,401);user={id:'recipient'};
 assert.equal((await read()).status,403);allowed=true;active=false;
 assert.equal((await read()).status,403);active=true;
 let result=await read();assert.equal(result.status,200);assert.equal(result.data.asset.mapped,true);assert.equal(result.data.asset.financeStatus,'paid');assert.equal(result.data.asset.insuranceStatus,'no');
 assert(!JSON.stringify(result).includes('PRIVATE'));assert(!('lastKnownLat' in result.data.asset));
 asset={...asset,isInsured:true,lastKnownLat:null};result=await read();assert.equal(result.data.asset.insuranceStatus,'yes');assert.equal(result.data.asset.mapped,false);
 assert.equal(result.data.asset.marketAssessment,undefined);valuationShared=true;result=await read();assert.equal(result.data.asset.marketAssessment.priceExVat,500);
 asset=null;assert.equal((await read()).status,404);
});

test('specialist share cards omit empty identity rows and preserve recorded zero amounts', () => {
  const React = require('react');
  const filename = 'components/SharedAudienceRegister.tsx';
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const dependencies = {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '../lib/asset-display-details': require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
    './asset-register/SharedAssetCards': { default: 'SharedAssetCards' },
    './WebsitePortal': {}, './RegisterAudienceReport': { default: () => null },
  };
  new Function('require', 'exports', source)(name => name.endsWith('.css') ? { default: {} } : dependencies[name], exports);
  const row = { Asset: 'Shed', 'Serial / VIN': 'Not available', 'Individual sum insured excl. VAT': 0, Status: 'Unknown', Renewal: 'Not available' };
  const cards = exports.default({report:{audience:'Insurer',rows:[row]},ids:['asset'],photos:[['front.jpg','rear.jpg']],actions:[]});
  assert.equal(cards.type,'SharedAssetCards');
  assert.equal(cards.props.share.assets[0].title,'Shed');
  assert.deepEqual(cards.props.share.assets[0].photoUrls,['front.jpg','rear.jpg']);
  const [details]=cards.props.audienceCards;
  assert.deepEqual(details.facts,[['Individual sum insured excl. VAT',0]]);
  assert.match(details.value,/0/);
  assert.equal(details.summary,'');
  for (const [status,summary] of [['Unknown','Licence status not available'],['Not applicable','Licence not applicable'],['Licensed','Licensed · CAW 001 001']]) {
    const row={Asset:'Tractor',Status:status,...(status==='Licensed'?{Registration:'CAW 001 001',Expiry:'2027-12-17'}:{})};
    const result=exports.default({report:{audience:'Licence renewal partner',rows:[row]},ids:['tractor'],photos:[[]],actions:[]});
    assert.equal(result.props.audienceCards[0].summary,summary);
    assert.equal(result.props.audienceCards[0].value,row.Expiry ?? '');
  }

});
