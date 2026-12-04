const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
const fs = require('node:fs');

test('recipient register retains messages while grants, activity and read receipts follow individual assets',async(t)=>{
  const pg=new PGlite();
  const query=(sql,params)=>params ? pg.query(sql,params) : pg.exec(sql).then(result=>result.at(-1));
  const db={query,connect:async()=>({query,release(){}})};
  const noop=async()=>{};
  let serviceType = 'maintenance-services';
  const mocks={
    './account-profile':{getAccountProfile:async()=>({accountType:'business',accountSubtype:serviceType})},
    './db':{getDb:()=>db},'./guest-lead-schema':{ensureGuestLeadSchema:noop},
    './partner-access':{ensurePartnerAccessTables:noop},'./asset-registers':{ensureAssetRegisterTables:noop},
    './sharing-foundation':{ensureSharingFoundation:noop},
  };
  const grants=load('lib/received-grants.ts',mocks);
  const viewer={id:'dealer',email:'recipient@example.test'};
  let unlocked=false;
  let activityReady;
  const service=load('lib/received-register.ts',{...mocks,'./received-grants':grants,
    './asset-share-links':{assetSharePasswordIsUnlocked:async()=>unlocked},
    './external-lead-access':{externalLeadAccess:async()=>({user:viewer,access:'active'})},
    './shared-register-messages':{sharedRegisterActivity:async()=>{await activityReady;return [];}},
    './dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:noop},
    './asset-maintenance':{ensureAssetMaintenanceTables:noop},'./asset-history-schema':{ensureAssetHistorySchema:noop},
  });
  try{
    await pg.exec(`
      CREATE TABLE "user"(id text PRIMARY KEY,email text,name text);
      CREATE TABLE account_profiles(user_id text,display_name text,business_name text);
      CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,serial_number text);
      CREATE TABLE asset_share_links(token text PRIMARY KEY,history_deleted_at timestamptz,user_id text,asset_ids uuid[],umbrella_id uuid,created_at timestamptz,lead_details jsonb,revoked_at timestamptz,removed_recipient_ids text[] DEFAULT '{}',password_hash text);
      CREATE TABLE asset_group_members(group_id uuid,asset_id uuid);
      CREATE TABLE shared_asset_views(account_id text,token text,asset_id uuid,dismissed boolean);
      CREATE TABLE sharing_usage_events(account_id text,token text,asset_id uuid,metric text,event_key text,created_at timestamptz DEFAULT now());
      CREATE TABLE asset_leads(id uuid,owner_user_id text,partner_user_id text,asset_register_item_id uuid,created_at timestamptz,viewed_at timestamptz,status text,owner_contact_name text,owner_message text,asset_snapshot_json jsonb,included_sections_json jsonb,lead_type text);
      CREATE TABLE asset_partner_notes(id uuid,asset_register_item_id uuid,owner_user_id text,partner_user_id text,note_text text,created_at timestamptz);
      CREATE TABLE dealer_maintenance_access(dealer_user_id text,owner_user_id text,asset_register_item_id uuid,is_active boolean,updated_at timestamptz,revoked_at timestamptz);
      CREATE TABLE asset_maintenance_records(id uuid,user_id text,asset_register_item_id uuid,title text,status text,due_date date,due_usage numeric,usage_metric text,source_scan_event_id uuid,completed_at timestamptz,updated_at timestamptz,created_at timestamptz);
      CREATE TABLE asset_history_events(id uuid,owner_id text,asset_id uuid,actor_name text,created_at timestamptz,category text,operation text,record_table text,before_data jsonb,after_data jsonb);
      INSERT INTO "user"(id,email) VALUES ('dealer','recipient@example.test'),('other','other@example.test');
    `);
    await pg.exec(fs.readFileSync('database/migrations/174-received-register-updates.sql','utf8'));
    await pg.exec(fs.readFileSync('database/migrations/176-share-messages.sql','utf8'));
    await pg.exec(fs.readFileSync('database/migrations/177-received-message-dismissals.sql','utf8'));
    const tractor=randomUUID(),trailer=randomUUID(),bakkie=randomUUID();
    for(const [id,title] of [[tractor,'Tractor'],[trailer,'Trailer'],[bakkie,'Bakkie']])await query('INSERT INTO asset_register_items VALUES($1,$2,$3,$4)',[id,'owner',title,title+' serial']);
    const invite=(token,date,ids,message,settings={})=>query('INSERT INTO asset_share_links(token,user_id,asset_ids,created_at,lead_details) VALUES($1,$2,$3,$4,$5)',[token,'owner',ids,date,{recipientEmail:viewer.email,request:message,...settings}]);
    const history=load('lib/share-history-messages.ts',{...mocks,'./received-grants':grants});
    await t.test('bell counts one share per invitation and routes messages to the right account',async()=>{
      const bell=load('lib/shared-asset-notifications.ts',{...mocks,'./received-register':service});
      const list=(id,email,type)=>bell.listSharedAssetNotifications({id,email},type);
      const recipient=()=>list(viewer.id,viewer.email,'business');
      const owner=()=>list('owner','owner@example.test','owner');
      const token='protected-invitation';
      await query('BEGIN');
      try {
        await invite(token,new Date(),[tractor,trailer],'Private opening message',{recipientName:'Dealer'});
        await query('UPDATE asset_share_links SET password_hash=$1 WHERE token=$2',['password-hash',token]);
        const messageId=randomUUID(), replyId=randomUUID();
        await query('INSERT INTO asset_share_messages(id,token,recipient_id,body) VALUES($1,$2,$3,$4)',[messageId,token,viewer.id,'Private follow-up']);
        await query('INSERT INTO asset_partner_notes VALUES($1,$2,$3,$4,$5,now())',[replyId,tractor,'owner',viewer.id,'Private reply']);
        await query('INSERT INTO sharing_usage_events(account_id,asset_id,token,metric,event_key) VALUES($1,$2,$3,$4,$5)',[viewer.id,tractor,token,'contribution','shared-note:'+replyId]);
        const received=await recipient();
        assert.deepEqual(received.map(n=>n.title).sort(),['Assets shared with you','Message sent','New shared asset message']);
        assert.ok(received.every(n=>n.href==='/business?sender=owner'));
        assert.doesNotMatch(JSON.stringify(received),/protected-invitation|Private|Tractor|Trailer/);
        assert.deepEqual(new Set((await recipient()).map(n=>n.id)),new Set(received.map(n=>n.id)));
        assert.deepEqual((await owner()).map(n=>n.title).sort(),['Assets sent','Message sent']);
        assert.deepEqual(await list('other','other@example.test','dealer'),[]);
        const incomingShare = received.find(n=>n.title==='Assets shared with you');
        await query('INSERT INTO received_update_reads(account_id,owner_id,event_id) VALUES($1,$2,$3),($1,$2,$4)',[viewer.id,'owner','share:'+incomingShare.id.slice('share-received:'.length),'message:'+messageId]);
        assert.deepEqual((await recipient()).filter(n=>n.readInSource).map(n=>n.title).sort(),['Assets shared with you','New shared asset message']);
        const specialist = await list(viewer.id,viewer.email,'insurance');
        const href = specialist.find(n=>n.title==='New shared asset message').href;
        const fingerprint = new URL(href,'https://example.test').searchParams.get('shareId');
        assert.equal(await bell.resolveNotificationShare(viewer,fingerprint),token);
        assert.equal(await bell.resolveNotificationShare({id:'other',email:'other@example.test'},fingerprint),null);
        await query('UPDATE asset_share_links SET revoked_at=now() WHERE token=$1',[token]);
        assert.deepEqual(await recipient(),[]);
        await invite('copy',new Date(),[tractor],'',{recipientEmail:''});
        assert.deepEqual((await owner()).map(n=>n.title),['Share link created']);
        assert.deepEqual(await recipient(),[]);
        const batch={assetGroupShare:{batchId:'batch-a'}};
        for (const asset of [tractor,trailer]) await query('INSERT INTO asset_leads(id,owner_user_id,partner_user_id,created_at,asset_register_item_id,included_sections_json) VALUES($1,$2,$3,now(),$4,$5)',[randomUUID(),'owner',viewer.id,asset,batch]);
        assert.equal((await owner()).filter(n=>n.title==='Assets sent').length,1);
      } finally {await query('ROLLBACK');}
    });
    await invite('asset-list','2025-12-01',[tractor,trailer],'Please open the shared assets.');
    const [listing]=await service.receivedRegisters(viewer);
    assert.deepEqual(listing.messages[0].sharedAssets.slice().sort(),['Tractor','Trailer']);
    assert.equal(listing.messages[0].kind,'share');
    assert.equal(listing.messages[0].text,'2 assets shared');
    const [restricted]=await service.receivedRegisters(viewer,'owner','asset-list',[tractor]);
    assert.deepEqual(restricted.messages[0].sharedAssets,['Tractor']);
    const directDealer = randomUUID();
    await query('INSERT INTO asset_leads VALUES($1,$2,$3,$4,$5,null,$6,$2,$7,$8,$8)',
      [directDealer,'owner',viewer.id,bakkie,'2025-12-01','sent','Dealer enquiry',{}]);
    await invite('licence','2025-12-02',[tractor],'Licence renewal',{audience:'Licence renewal partner'});
    serviceType = 'licensing-services';
    const licensing = await service.receivedRegisterEntry(viewer,'owner');
    assert.deepEqual(licensing.register.assets.map(a=>[a.title,a.unavailable]).sort(),[
      ['Bakkie','Licence details not shared'],['Tractor',undefined],['Trailer','Licence details not shared']]);
    assert.equal(licensing.register.assets.find(a=>a.id===bakkie).serial,'');
    assert.deepEqual((await service.receivedRegisterEntry(viewer,'owner',undefined,[tractor])).single,{token:'licence',ids:[tractor]});
    assert.equal((await service.receivedRegisterEntry(viewer,'owner','asset-list',[trailer])).register.assets[0].unavailable,'Licence details not shared');
    for (const [subtype,label] of [['insurance-services','Insurance'],['finance-services','Finance'],['accounting-services','Accounting']]) {
      serviceType = subtype;
      const [register] = await service.receivedRegisters(viewer);
      assert.equal(register.assets.length,3);
      assert.ok(register.assets.every(a=>a.unavailable===label+' details not shared'));
    }
    await query("UPDATE asset_leads SET lead_type='license_renewal' WHERE id=$1",[directDealer]);
    serviceType = 'licensing-services';
    const historical = await service.receivedRegisterEntry(viewer,'owner');
    assert.equal(historical.register.assets.find(a=>a.id===bakkie).unavailable,undefined);
    await query("UPDATE asset_leads SET lead_type='replacement_quote' WHERE id=$1",[directDealer]);
    serviceType = 'maintenance-services';
    const dealer = await service.receivedRegisterEntry(viewer,'owner');
    assert.equal(dealer.register.assets.find(a=>a.id===bakkie).unavailable,undefined);
    assert.equal(dealer.register.assets.find(a=>a.id===tractor).unavailable,'Dealer details not shared');
    await query('DELETE FROM asset_leads WHERE id=$1',[directDealer]);
    await query("DELETE FROM asset_share_links WHERE token='licence'");
    await query("DELETE FROM asset_share_links WHERE token='asset-list'");
    const sendId=randomUUID();
    await invite('direct','2026-01-01',[tractor],'Quote please',{recipientUserId:'dealer'});
    assert.equal((await history.shareAudience('owner','direct'))[0].last_opened_at,null);
    assert.equal(await history.shareAudience('other','direct'),null);
    await history.sendShareMessage('owner','direct','dealer',sendId,'Private follow-up');
    await history.sendShareMessage('owner','direct','dealer',sendId,'Private follow-up');
    let [thread]=await service.receivedRegisters(viewer);
    assert.equal(thread.messages.filter(m=>m.text==='Private follow-up').length,1);
    await assert.rejects(()=>history.sendShareMessage('owner','direct','other',randomUUID(),'Wrong account'));
    await assert.rejects(()=>history.sendShareMessage('other','direct','dealer',randomUUID(),'Wrong sender'));
    await history.recordShareOpening(['direct'],{user:{id:'dealer',name:'Sam'}});
    await history.recordShareOpening(['direct'],{user:{id:'owner',name:'Owner'}});
    assert.deepEqual((await history.shareAudience('owner','direct')).map(p=>p.person),['Sam']);
    await invite('open','2026-01-02',[tractor],'Public opening',{recipientEmail:''});
    await history.recordShareOpening(['open'],null);
    assert.equal((await history.shareAudience('owner','open'))[0].can_message,false);
    await query("INSERT INTO sharing_usage_events(account_id,token,metric) VALUES ('dealer','open','enquiry_opened'),('other','open','enquiry_opened')");
    await history.sendShareMessage('owner','open','dealer',randomUUID(),'For Sam only');
    const afterReshare=(await service.receivedRegisters(viewer))[0];
    assert.ok(afterReshare.messages.some(m=>m.text==='For Sam only'));
    assert.ok(afterReshare.messages.some(m=>m.text==='Private follow-up'));
    await query("UPDATE asset_share_links SET revoked_at=now() WHERE token='direct'");
    assert.ok(!(await service.receivedRegisters(viewer))[0].messages.some(m=>m.text==='Private follow-up'));
    await query("UPDATE asset_share_links SET revoked_at=NULL WHERE token='direct'");
    await assert.rejects(()=>history.sendShareMessage('owner','direct','dealer',randomUUID(),'Superseded'));
    const other={id:'other',email:'other@example.test'};
    const otherService=load('lib/received-register.ts',{...mocks,'./received-grants':grants,'./asset-share-links':{},
      './external-lead-access':{externalLeadAccess:async()=>({user:other,access:'active'})},
      './shared-register-messages':{sharedRegisterActivity:async()=>[]},'./dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:noop},
      './asset-maintenance':{ensureAssetMaintenanceTables:noop},'./asset-history-schema':{ensureAssetHistorySchema:noop}});
    assert.ok(!(await otherService.receivedRegisters(other))[0].messages.some(m=>m.text==='For Sam only'));
    const removeRoute=load('app/api/received-register/messages/route.ts',{
      '../../../../lib/db':mocks['./db'],'../../../../lib/received-register':service,
      '../../../../lib/auth-session':{getServerSession:async()=>({user:viewer})},
      '../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:()=>true},
    });
    const dismiss=id=>removeRoute.DELETE({headers:new Headers(),nextUrl:new URL('https://example.test'),json:async()=>({owner:'owner',id})});
    const delivery=afterReshare.messages.find(m=>m.text==='Public opening');
    assert.equal((await dismiss(delivery.id)).status,204);
    assert.equal((await dismiss(delivery.id)).status,204);
    const afterRemoval=(await service.receivedRegisters(viewer))[0];
    assert.equal(afterRemoval.messages.some(m=>m.id===delivery.id),false);
    assert.equal(afterRemoval.unread,afterReshare.unread-1);
    assert.equal((await otherService.receivedRegisters(other))[0].messages.some(m=>m.id===delivery.id),true);
    assert.equal((await dismiss('share:not-delivered')).status,204);
    assert.equal((await query("SELECT count(*)::int AS n FROM received_update_reads WHERE dismissed",[])).rows[0].n,1);
    await query("UPDATE asset_share_links SET revoked_at=now() WHERE token='open'");
    await assert.rejects(()=>history.sendShareMessage('owner','open','dealer',randomUUID(),'Revoked'));
    await query('DELETE FROM asset_share_links');await query('DELETE FROM sharing_usage_events');
    await invite('first','2026-01-01',[tractor,trailer],'Inspect the pair',{permissions:{history:true,maintenanceSchedules:true}});
    await invite('tractor','2026-01-02',[tractor],'Please view only');
    await invite('bakkie','2026-01-03',[bakkie],'Check the bakkie');
    await invite('private','2026-01-04',[trailer],'Private customer message',{recipientEmail:'other@example.test'});
    await query('INSERT INTO asset_maintenance_records(id,user_id,asset_register_item_id,status,title,due_date,created_at) VALUES($1,$2,$3,$4,$5,$6,$7),($8,$2,$9,$4,$10,$6,$7)',
      [randomUUID(),'owner',trailer,'upcoming','Trailer service','2026-02-01','2026-01-04',randomUUID(),tractor,'Private tractor service']);
    const list=()=>service.receivedRegisters(viewer);
    let [r]=await list();
    assert.deepEqual(r.assets.map(a=>[a.title,a.source]),[['Bakkie','bakkie'],['Tractor','tractor'],['Trailer','first']]);
    assert.equal(r.messages.length,4);
    assert.ok(r.messages.some(m=>m.text==='Inspect the pair'));
    assert.ok(r.messages.some(m=>m.text.includes('Trailer service')));
    assert.doesNotMatch(JSON.stringify(r),/Private customer message|Private tractor service/);
    assert.deepEqual(await grants.currentSourceAssets(viewer,'owner','first',[tractor,trailer]),[trailer]);
    const [original]=await service.receivedRegisters(viewer,'owner','first',[tractor,trailer]);
    assert.deepEqual(original.assets.map(a=>a.id).sort(),[tractor,trailer].sort());
    await query('INSERT INTO received_register_views VALUES($1,$2)',[viewer.id,'owner']);
    [r]=await list();assert.equal(r.viewed,true);assert.equal(r.unread,4);
    const route=load('app/api/received-register/read/route.ts',{'../../../../lib/db':mocks['./db'],
      '../../../../lib/received-register':service,'../../../../lib/auth-session':{getServerSession:async()=>({user:viewer})},
      '../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:()=>true}});
    const read=(ids)=>route.POST({headers:new Headers(),nextUrl:new URL('https://example.test'),json:async()=>({owner:'owner',ids})});
    const openedIds=original.messages.map(m=>m.id);
    assert.equal((await read([])).status,204);
    assert.equal((await list())[0].messages.filter(m=>m.unread).length,4);
    assert.equal((await read([openedIds[0]])).status,204);
    assert.equal((await read([openedIds[0]])).status,204);
    const [afterOpening]=await list();
    assert.equal(afterOpening.unread,3);
    assert.deepEqual(afterOpening.messages.filter(m=>!m.unread).map(m=>m.id),[openedIds[0]]);
    assert.equal((await read(openedIds.slice(1))).status,204);
    assert.equal((await list())[0].unread,1);
    assert.equal((await query('SELECT count(*)::int AS n FROM received_update_reads WHERE account_id=$1',['other'])).rows[0].n,0);
    let releaseActivity;
    activityReady = new Promise(resolve => {releaseActivity=resolve;});
    const early = await service.registerInbox(viewer);
    assert.equal(early.shares[0].viewed,true);
    assert.deepEqual(early.shares[0].assets.map(a=>a.id),r.assets.map(a=>a.id));
    releaseActivity();
    assert.deepEqual(await early.unreadCounts,{owner:1});
    await query('UPDATE asset_share_links SET password_hash=$1 WHERE token=$2',['protected','tractor']);
    assert.ok(!(await list())[0].assets.some(a=>a.id===tractor));
    assert.deepEqual(await grants.currentSourceAssets(viewer,'owner','first',[tractor]),[]);
    const mixedEntry=await service.receivedRegisterEntry(viewer,'owner');
    assert.equal(mixedEntry.protectedShares[0].token,'tractor');
    assert.equal(mixedEntry.assetCount,mixedEntry.register.assets.length+1);
    assert.ok(!mixedEntry.register.assets.some(a=>a.id===tractor));
    assert.deepEqual((await service.receivedRegisterEntry(viewer,'owner',undefined,[tractor])).single,{token:'tractor',ids:[tractor]});
    unlocked=true;assert.ok((await list())[0].assets.some(a=>a.id===tractor));
    await query('UPDATE asset_share_links SET revoked_at=now() WHERE token=$1',['tractor']);
    assert.ok(!(await list())[0].assets.some(a=>a.id===tractor));
    const direct=randomUUID();
    await query('INSERT INTO asset_leads VALUES($1,$2,$3,$4,$5,null,$6,$2,$7,$8,$8)',[direct,'owner',viewer.id,tractor,'2026-01-05','sent','Shared directly',{}]);
    assert.equal((await list())[0].assets.find(a=>a.id===tractor).source,direct);
    await invite('latest','2026-01-06',[tractor],'New link permissions');
    assert.deepEqual(await grants.leadScope(viewer.id),{});
    await invite('public','2026-01-07',[tractor],'New public link',{recipientEmail:''});
    await query('INSERT INTO dealer_maintenance_access VALUES($1,$2,$3,true,$4,null)',[viewer.id,'owner',tractor,'2026-01-05']);
    const openLink=load('lib/guest-leads.ts',{...mocks,'./received-grants':grants,'./external-share-permissions':{},'./register-paperwork':{},
      './asset-register-db':{},'./asset-share-snapshot':{},'./asset-share-links':{},'./auth-session':{},'./business-accounts':{},
      './business-network-shared':{},'./asset-register-account-access':{},
      './sharing-foundation':{recordSharingUsage:(e,c)=>c.query('INSERT INTO sharing_usage_events(account_id,token,asset_id,metric,event_key) VALUES($1,$2,$3,$4,$5)',[e.accountId,e.token,e.assetId || null,e.metric,e.eventKey])},
    }).recordReceivedLinkOpen;
    await openLink(viewer,'session','public','owner',[tractor]);
    assert.equal((await query('SELECT is_active FROM dealer_maintenance_access',[])).rows[0].is_active,false);
    assert.equal((await list())[0].assets.find(a=>a.id===tractor).source,'public');
    await query('UPDATE dealer_maintenance_access SET is_active=true,updated_at=$1',['2026-01-08']);
    await openLink(viewer,'session','public','owner',[tractor]);
    assert.equal((await query('SELECT is_active FROM dealer_maintenance_access',[])).rows[0].is_active,true,'a repeat visit preserves a later explicit tracking grant');
    await query('UPDATE asset_register_items SET user_id=$1 WHERE id=$2',['different-owner',trailer]);
    assert.ok(!(await list())[0].assets.some(a=>a.id===trailer));
    for (let sender=0;sender<10;sender++) {
      const assetId=randomUUID(),owner='sender-'+sender;
      await query('INSERT INTO asset_register_items VALUES($1,$2,$2,$2)',[assetId,owner]);
      await query('INSERT INTO asset_share_links(token,user_id,asset_ids,created_at,lead_details) VALUES($1,$1,ARRAY[$2::uuid],$3,$4)',[owner,assetId,'2026-05-01',{recipientEmail:viewer.email}]);
    }
    const legacy=randomUUID();
    await query('INSERT INTO asset_leads VALUES($1,$2,$3,$4,$5,null,$6,$2,$7,$8,$8)',[legacy,'owner',viewer.id,tractor,'2025-01-01','sent','Earlier register',
      {registerSnapshot:{assets:[{id:tractor},{id:tractor},{id:bakkie},{id:'invalid'},{id:trailer},{}]}}]);
    const legacyMembers=(await grants.receivedGrants(viewer)).filter(g=>g.source===legacy);
    assert.deepEqual(legacyMembers.map(g=>g.asset_id).sort(),[tractor,bakkie].sort());
    const inbox=await service.registerInbox(viewer);
    assert.equal(inbox.shares.length,10);
    assert.equal(Object.keys(await inbox.unreadCounts).length,10);
    const rest=await inbox.remaining;
    assert.deepEqual(rest.map(register=>register.owner),['owner']);
    assert.deepEqual(rest[0].assets.map(asset=>asset.id).sort(),[tractor,bakkie].sort());
    assert.equal(rest[0].unread,(await list()).find(register=>register.owner==='owner').unread);
  }finally{await pg.close();}
});

test('replacing a direct register retires tracking for its members atomically', async () => {
  const pg = new PGlite();
  const members = [randomUUID(), randomUUID(), randomUUID()];
  const client = {query:(sql,values)=>pg.query(sql,values),release(){}};
  const db = {connect:async()=>client,query:async(sql,values)=>{
    if (sql.includes('from account_profiles')) return {rows:[{account_type:'dealer'}]};
    if (sql.includes('from public.asset_leads') || sql.includes('from asset_leads l')) {
      return pg.query('SELECT * FROM asset_leads WHERE id=$1',values);
    }
    return {rows:[]};
  }};
  let currentSource;
  const {createAssetLead,updateAssetLeadPhotosForPartner} = load('lib/partner-access.ts',{
    './received-grants':{currentSourceAssets:async(_viewer,_owner,source,ids)=>source===currentSource ? ids : []},
    './business-credits':{saveBusinessResult:async(_id,_label,save)=>save(client)},
    './db':{getDb:()=>db},'./database-schema-readiness':{isDatabaseSchemaReady:async()=>true},
    './asset-register-db':{getAssetRegisterItemById:async()=>({id:members[0],photos:[],documents:[],specsJson:{}})},
    './account-profile':{ensureAccountProfileColumns:async()=>{},getAccountProfile:async()=>({name:'Farm'})},
    './asset-registers':{getAssetRegisterReportLogoUrl:async()=>''},'./dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:async()=>{}},
    './register-paperwork':{},'./register-share-recipient':{},'./business-network':{},'./dealer-asset-corrections':{},
  });
  try {
    await pg.exec(`CREATE TABLE "user"(id text,email text); INSERT INTO "user"(id,email) VALUES('dealer','dealer@example.test');
      CREATE TABLE asset_register_items(id uuid,user_id text);
      CREATE TABLE dealer_maintenance_access(owner_user_id text,dealer_user_id text,asset_register_item_id uuid,is_active boolean,updated_at timestamptz,revoked_at timestamptz);
      CREATE TABLE asset_leads(id uuid DEFAULT gen_random_uuid(),owner_user_id text,partner_user_id text,asset_register_item_id uuid,
        lead_type text,status text,asset_snapshot_json jsonb,included_sections_json jsonb,owner_message text CHECK(owner_message<>'reject'),
        owner_contact_name text,owner_contact_phone text,owner_contact_email text,created_at timestamptz,updated_at timestamptz);`);
    for (const id of members) {
      await pg.query("INSERT INTO asset_register_items VALUES($1,'farm')",[id]);
      await pg.query("INSERT INTO dealer_maintenance_access VALUES('farm','dealer',$1,true,now(),null)",[id]);
    }
    const share = ownerMessage => createAssetLead({ownerUserId:'farm',partnerUserId:'dealer',assetId:members[0],leadType:'replacement_quote',
      ownerMessage,includedSections:{registerSnapshot:{assets:members.slice(0,2).map(id=>({id}))}}});
    const active = async () => (await pg.query('SELECT asset_register_item_id AS id FROM dealer_maintenance_access WHERE is_active ORDER BY id')).rows.map(r=>r.id);
    await assert.rejects(share('reject'),/check constraint/i);
    assert.deepEqual(await active(),[...members].sort());
    const latest = await share('Check both assets');
    assert.deepEqual(await active(),[members[2]]);
    const changePhotos = () => updateAssetLeadPhotosForPartner({dealerUserId:'dealer',leadId:latest.id,photos:['photo.jpg']});
    await assert.rejects(changePhotos(),/LEAD_FORBIDDEN/);
    currentSource = latest.id;
    await changePhotos();
    assert.deepEqual((await pg.query('SELECT asset_snapshot_json FROM asset_leads WHERE id=$1',[latest.id])).rows[0].asset_snapshot_json.photos,['photo.jpg']);
  } finally {
    await pg.close();
  }
});

for (const [audience,subtype] of [['Licence renewal partner','licensing-services'],['Financier','finance-services']])
test(audience+' group shares and PDFs follow the current grants for this umbrella', async t => {
  const groupId = randomUUID(), owner = 'owner';
  const ids = Array.from({length:3}, () => randomUUID());
  const first = 'a'.repeat(43), second = 'b'.repeat(43);
  const sources = new Map([[first,[ids[0]]], [second,[ids[1],ids[2]]]]);
  const grants = new Map([[first,true],[second,true]]);
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('CREATE TABLE asset_groups(id uuid PRIMARY KEY,user_id text,name text); CREATE TABLE asset_group_members(group_id uuid,asset_id uuid)');
  await db.query('INSERT INTO asset_groups VALUES($1,$2,$3)',[groupId,owner,'Tractors']);
  for (const id of ids.slice(0,2)) await db.query('INSERT INTO asset_group_members VALUES($1,$2)',[groupId,id]);
  let accountSubtype=subtype, access='active', onRender;
  const {groupReport} = load('app/api/received-register/group-report.ts',{
    '../../../lib/db':{getDb:()=>db},
    '../../../lib/guest-leads':{readLeadPage:async token => sources.has(token) ? {
      ownerId:owner,details:{audience,downloadReports:grants.get(token)},
      share:{umbrellaName:token===first?'Tractors':null,assets:sources.get(token).map(id => ({assetId:id,photoUrls:['/photo/'+id]}))},
    } : null},
    '../../../lib/external-lead-access':{externalLeadAccess:async()=>({
      access,user:{id:'recipient'},recipientProfile:{accountType:'business',accountSubtype},
    })},
    '../../../lib/register-audience-data':{buildAudienceReport:async (ownerId,selected,role,date,scope)=>{
      assert.equal(ownerId,owner);
      assert.equal(role,audience);
      assert.equal(scope.actorId,'recipient');
      assert.deepEqual(scope.sharedValues.map(a=>a.assetId),selected);
      if (role==='Financier') return {rows:selected.map(id=>({Asset:id,Status:'Financed','Facility · Fleet':40000})),
        facilitiesByAsset:Object.fromEntries(selected.map(id=>[id,[{id:'one-agreement',name:'Fleet',balance:40000}]]))};
      return {rows:selected.map(id=>({Asset:id,Status:'Licensed'}))};
    }},
    '../../../lib/register-audience-export':{audienceExport:async(report,format,summary,name)=>{
      assert.equal(format,'pdf');
      assert.equal(summary,false);
      assert.equal(name,'Tractors');
      onRender?.();
      return Response.json(report.rows.map(row=>row.Asset));
    }},
  });
  const POST=request=>groupReport(request,audience);
  const members = [{id:ids[1],token:second},{id:ids[0],token:first}];
  const call = (action,overrides={}) => POST({headers:new Headers({Origin:'https://www.aim4price.com'}),
    nextUrl:new URL('https://www.aim4price.com'),json:async()=>({key:groupId,members,action,...overrides})});
  const preview = await call('preview');
  assert.equal(preview.status,200);
  const {name,entries,version} = await preview.json();
  assert.equal(name,'Tractors');
  if (audience==='Financier') assert.equal(entries.filter(entry=>entry.row['Facility · Fleet']===40000).length,1);
  assert.deepEqual(entries.map(e=>[e.row.Asset,e.photos]),members.map(m=>[m.id,['/photo/'+m.id]]));
  assert.equal((await call('check',{version})).status,204);
  assert.deepEqual(await (await call('pdf',{version})).json(),members.map(m=>m.id));

  // A share belonging to the sender does not authorize other assets or groups.
  assert.equal((await call('pdf',{members:[{id:ids[2],token:second}]})).status,403);
  assert.equal((await call('pdf',{members:[{id:ids[0],token:second}]})).status,403);
  assert.equal((await call('preview',{key:first})).status,403);
  assert.equal((await call('preview',{key:first,members:[members[1]]})).status,200);
  accountSubtype='insurance-services';
  assert.equal((await call('preview')).status,403);
  accountSubtype=subtype;
  access='wrong-recipient';
  assert.equal((await call('pdf')).status,403);
  access='active';
  assert.equal((await call('check',{version:'stale'})).status,409);
  onRender = () => grants.set(second,false);
  assert.equal((await call('pdf',{version})).status,409);
  assert.equal((await call('check',{version})).status,403);
  assert.equal((await call('preview',{members:[members[1]]})).status,200);
});
