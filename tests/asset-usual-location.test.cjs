const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
const {siteContext, siteContextKeys, insuranceSiteSuggestion, splitSite} = load('lib/asset-site.ts');
const {PROPERTY_ASSET_SUBTYPES, STOCK_ASSET_SUBTYPES, GENERAL_ASSET_CATEGORIES} = load('lib/general-asset-catalogue.ts');

test('manual catalogue subtypes and recorded movement select the right question', () => {
  const cases = [
    ['property','propertyAssetSubtype',PROPERTY_ASSET_SUBTYPES,{
      land:'property', building_structure:'property', other_property:'property', solar_installation:'installed',
      fixed_improvement:'installed', tenant_improvement:'installed',
    }],
    ['stock','stockAssetSubtype',STOCK_ASSET_SUBTYPES,{
      raw_materials:'stock', finished_goods:'stock', resale_goods:'stock', work_in_progress:'work',
      parts_spares:'stock', agricultural_inputs:'stock', produce:'stock', livestock:'livestock',
      third_party_stock:'stock', other_stock:'stock',
    }],
    ['manual','generalAssetCategory',GENERAL_ASSET_CATEGORIES,{
      furniture_contents:'premises', appliances:'kept', computers_it:'kept', portable_electronics:'kept',
      commercial_refrigeration:'premises', kitchen_catering:'kept', security_systems:'installed',
      power_energy:'kept', fixtures_improvements:'installed', high_value_items:'kept', other_general:'kept',
    }],
  ];
  for (const [kind,key,catalogue,expected] of cases) {
    for (const {value} of catalogue) {
      const context = siteContext({kind,specsJson:{[key]:value}},'');
      assert.equal(context.siteProfile,expected[value],value);
      if (kind === 'property') assert.equal(context.siteAllowsNoBase,'no');
    }
  }
  for (const [kind,specsJson,profile,noBase] of [
    ['manual',{general_asset_category:'commercial_refrigeration',insurance_mobility:'fixed'},'installed','no'],
    ['manual',{generalAssetCategory:'security_systems',insuranceMobility:'portable'},'kept','yes'],
    ['manual',{generalAssetCategory:'computers_it',insuranceMobility:'premises'},'premises','no'],
    ['stock',{stockMovement:'seasonal_locations'},'seasonal','yes'],
    ['stock',{stock_movement:'multiple_locations',stock_asset_subtype:'livestock'},'herdSites','yes'],
    ['stock',{stockMovement:'regular_transit'},'transit','yes'],
    ['stock',{stockMovement:'one_location'},'stock','no'],
    ['property',{property_asset_subtype:'building'},'property','no'],
    ['equipment',{basic_family_label:'Centre pivot'},'installed','no'],
    ['equipment',{basic_family_key:'bakkies_ldvs'},'parked','yes'],
    ['tractor',{},'parked','yes'],['vehicle',{},'parked','yes'],['boat',{},'boat','yes'],
    ['tools',{},'kept','yes'],['other',{},'kept','yes'],
  ]) {
    const context = siteContext({kind,specsJson},'');
    assert.deepEqual([context.siteProfile,context.siteAllowsNoBase],[profile,noBase]);
  }
});

test('catalogue machinery distinguishes installed plant from mobile equipment across all four sectors', () => {
  const {BASIC_USAGE_FAMILIES} = load('lib/basic-usage-profiles.ts');
  const profiles = new Map();
  for (const [sectorKey,familyKey] of BASIC_USAGE_FAMILIES) {
    const context = siteContext({kind:'equipment',specsJson:{
      basic_catalogue:{familyKey},basic_usage_profile:{sectorKey},
    }},'');
    profiles.set(familyKey,context.siteProfile);
    assert.ok(context.siteProfile,familyKey);
    if (sectorKey === 'motor') assert.equal(context.siteProfile,'parked',familyKey);
  }
  for (const family of ['fixed_lift_table','stationary_concrete_batching_plant','overhead_travelling_crane','centre_pivot_irrigator'])
    assert.equal(profiles.get(family),'installed',family);
  for (const family of ['mobile_concrete_batching_plant','fixed_telehandler','portable_milking_machine'])
    assert.equal(profiles.get(family),'kept',family);
  assert.equal(profiles.get('orchard_vineyard_tractor'),'parked');
});

test('fixed pins are offered explicitly and moving tracker positions never become an insurance default', () => {
  const tractor = {kind:'tractor',specsJson:{},lastKnownLocationText:'Tracking phone',lastKnownLat:-33.95,lastKnownLng:22.45};
  assert.equal(insuranceSiteSuggestion(siteContext(tractor,'')), undefined);
  assert.equal(insuranceSiteSuggestion(siteContext(tractor,'Main shed')).value,'Main shed');
  const fixed = siteContext({...tractor,fixedLocation:true,lastKnownLocationText:'South farm'},'Previous site');
  assert.equal(fixed.siteAllowsNoBase,'no');
  assert.deepEqual(insuranceSiteSuggestion(fixed),{label:'Fixed location',value:'South farm · GPS -33.950000, 22.450000'});
  assert.deepEqual(splitSite(fixed.savedSite),{label:'South farm',latitude:'-33.950000',longitude:'22.450000'});
  const missing = siteContext({...tractor,lastKnownLat:null,lastKnownLng:null,fixedLocation:true},'No fixed location');
  assert.equal(insuranceSiteSuggestion(missing),undefined);
});

test('confirming insurance, optional saving to the register, concurrent edits and insurer outputs', async () => {
  const db = new PGlite();
  const id='10000000-0000-4000-8000-000000000001';
  const owner='owner';
  const asset={kind:'tractor',title:'Tractor',specsJson:{insuranceStatus:'yes'}};
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    for (const name of ['170-register-paperwork','175-asset-usual-locations','175-asset-usual-locations'])
      await db.exec(readFileSync('database/migrations/'+name+'.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,$2,'active','tractor')",[id,owner]);
    const client={query:async(sql,args)=>{const result=await db.query(sql,args);return {...result,rowCount:result.rows.length};},release(){}};
    const pool={getDb:()=>({...client,connect:async()=>client})};
    const sites=load('lib/asset-site-db.ts',{'./db':pool});
    const store=load('lib/register-paperwork-db.ts',{
      './db':pool,'./asset-site-db':sites,'./asset-history-schema':{setAssetHistoryActor:async()=>{}},
      './register-paperwork-live':{
        livePaperwork:async()=>({insuranceStatus:'Insured',...siteContext(asset,await sites.readAssetSite(owner,id,client))}),
        applyLivePaperwork:async()=>{},
      },
    });
    const save=(actor,site,version,base)=>store.savePaperwork(owner,id,actor,'insurance',{usualLocation:site},version,undefined,undefined,undefined,base);
    let version=await save(owner,'Main shed','','');
    assert.equal(await sites.readAssetSite(owner,id,client),'Main shed');
    assert.equal(await sites.readAssetSite('other owner',id,client),'');
    await sites.writeAssetSite(client,owner,id,'Main shed','South shed');
    await assert.rejects(save(owner,'Incorrect overwrite',version,'Main shed'),/Another user/);
    await assert.rejects(save('broker','Unapproved change',version,'South shed'),/does not apply/);
    const {answers}=await store.readPaperwork(owner,id,'insurance',client);
    assert.equal(answers.usualLocation,'Main shed');
    assert.equal(answers.assetSite,'South shed');
    const {audienceRow,audienceSummary}=load('lib/register-audience-report.ts');
    const {partnerSummary,recordSummaryRows}=load('lib/partner-summary.ts');
    const row=audienceRow(asset,'Insurer',answers);
    assert.equal(row['Usual location'],'Main shed');
    const summary=partnerSummary('Insurer',recordSummaryRows('Insurer',audienceSummary('Insurer',[row],'2026-12-03'),[row]));
    assert.equal(summary.sections.at(-1).groups[0].rows[0]['Usual location'],'Main shed');
    version=await save('broker','Confirmed third site',version);
    assert.equal(await sites.readAssetSite(owner,id,client),'South shed');
    assert.equal((await store.readPaperwork(owner,id,'insurance',client)).answers.usualLocation,'Confirmed third site');
    const rows=await db.query('SELECT answers FROM asset_paperwork_revisions');
    assert.equal(rows.rows.length,2);
    assert.ok(rows.rows.every(r=>siteContextKeys.every(key=>!(key in r.answers))));
  } finally {await db.close();}
});
