const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {insuranceCoverOptions,insuranceCoverProfile,toggleCover}=load('lib/asset-insurance-cover.ts');
const {visibleQuestion,paperworkFields,bookFields}=load('lib/register-paperwork.ts');
const {audienceRow,audienceSummary}=load('lib/register-audience-report.ts');
const {recordSummaryRows,partnerSummary}=load('lib/partner-summary.ts');
const {audienceSheet}=load('lib/register-audience-export.ts',{'./report-pdf':{}});
const tractor={kind:'tractor',title:'Farm tractor',specsJson:{insurance_status:'no',insurancePolicyNumber:'OLD-123'},insuredValueExVat:480000};

test('cover follows the actual type and subtype, including legacy catalogue keys',()=>{
  for(const [kind,specs,cover] of [
    ['tractor',{},'Agricultural motor'],['vehicle',{},'Third party only'],['equipment',{basic_family_label:'Centre pivot'},'Irrigation equipment'],
    ['boat',{},'Hull & equipment'],['tools',{},'Tools & equipment'],['property',{property_asset_subtype:'land'},'Landowner liability'],
    ['property',{propertyAssetSubtype:'building_structure'},'Buildings'],['property',{property_asset_subtype:'solar_installation'},'Solar & power equipment'],
    ['stock',{stock_asset_subtype:'livestock'},'Livestock mortality'],['stock',{stockAssetSubtype:'produce'},'Stored produce'],
    ['manual',{general_asset_category:'portable_electronics'},'Portable all risks'],['manual',{generalAssetCategory:'computers_it'},'Electronic equipment'],
    ['other',{},'Accidental damage']]) {
    assert.ok(insuranceCoverOptions(insuranceCoverProfile({kind,specsJson:specs})).includes(cover),kind+' '+cover);
  }
  assert.deepEqual(toggleCover(['Comprehensive motor','Accessories'],'Third party only'),['Accessories','Third party only']);
  assert.deepEqual(toggleCover(['Livestock theft'],'Livestock mortality'),['Livestock theft','Livestock mortality']);
});

test('status gates policy questions, reported values, requests and follow-ups',()=>{
  const old={listing:'Under a group',group:'Fleet',cover:'Fire',requested:'Machinery damage',excess:'1500',vatBasis:'Excluding VAT'};
  for(const [status,label] of [['no','Not insured'],['unknown','Unknown'],['not_applicable','Not applicable']]) {
    const row=audienceRow({...tractor,specsJson:{...tractor.specsJson,insurance_status:status}},'Insurer',old);
    assert.equal(row.Status,label);
    for(const key of ['Policy','Group reference','Renewal','Confirmed cover type','Individual sum insured excl. VAT']) assert.ok(!(key in row),key);
    assert.equal(row['Requested cover'],status==='no'?old.requested:undefined);
    const summary=recordSummaryRows('Insurer',audienceSummary('Insurer',[row],'2026-12-02'),[row]);
    assert.equal(summary.some(r=>r.Action==='Review requested cover'),status==='no');
    const preview=partnerSummary('Insurer',summary);
    assert.equal(preview.sections.at(-1).groups[0].rows[0]['Confirmed cover'],'—');
    assert.ok(!JSON.stringify(audienceSheet('Assets','Insurance','2026-12-02',[row])).includes('OLD-123'));
  }
  const active=audienceRow({...tractor,specsJson:{insuranceStatus:'yes'}},'Insurer',{listing:'Individually',cover:'Third party only',liabilityLimit:'1000000'});
  assert.equal(active['Liability limit'],'1000000');
  assert.ok(!Object.hasOwn(active,'Individual sum insured excl. VAT'));
  const groupField=paperworkFields.insurance.flat().find(f=>f.key==='groupLimit');
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Insured',listing:'Under a group'}),true);
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Not insured',listing:'Under a group'}),false);
});

test('treatment, depreciation and disposal gate book figures in the form and report',()=>{
  const stale={depreciates:'Yes',method:'Straight line',carrying:'0',accumulated:'45000',bookDate:'2026-12-01',disposalDate:'2026-01-01',disposition:'Held'};
  for(const [treatment,books,depreciation] of [['Fixed asset',true,true],['Inventory',true,false],['Expensed',false,false],['Needs review',false,false]]) {
    const answers={...stale,treatment};
    const row=audienceRow(tractor,'Accountant',answers);
    assert.equal(visibleQuestion(bookFields[0],answers),books);
    assert.equal(row['Carrying amount'],books?'0':undefined);
    assert.equal(row['Accumulated depreciation'],depreciation?'45000':undefined);
    assert.equal(row['Depreciation method'],depreciation?'Straight line':undefined);
    assert.equal(row['Disposal date'],undefined);
  }
  const old=audienceRow(tractor,'Accountant',{bookDate:'2025-01-01',carrying:'0',disposalDate:'2025-02-01'});
  assert.equal(old['Carrying amount'],'0');
  assert.equal(old['Disposal date'],'2025-02-01');
});
