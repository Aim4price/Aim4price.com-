const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
function load(file, mocks = {}) {
  const roleComponents={
    '../leads/SharedAssetDocuments':()=>null,'../RoleAssetActions':()=>null,
    '../asset-register/ShareRecipientDialog':'recipient-picker',
    '../../../components/SharedAudienceRegister':{__esModule:true,default:()=>null,SharedReportDownload:()=>null},
    '../../../lib/register-audience-data':{},
  };
  if (file.endsWith('BusinessListingInvite.tsx')) {
    const loadTs = require('./helpers/load-ts.cjs');
    roleComponents['../../lib/register-paperwork'] = loadTs('lib/register-paperwork.ts');
    roleComponents['../../lib/asset-partner-labels'] = loadTs('lib/asset-partner-labels.ts');
  }
  mocks={...roleComponents,...mocks};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports = {};
  new Function('require','exports',code)(name => name in mocks ? mocks[name] : name.endsWith('.css') ? {} : require(name), exports);
  return exports;
}
const ShareLinkPasswordStep = load('components/asset-register/ShareLinkPasswordStep.tsx').default;
const token = 'a'.repeat(43);
const share = {senderName:'Farm & Co',createdAt:'2026-09-26T10:00:00Z',assets:['Tractor','Trailer','Bakkie'].map(title=>({title,serialNumber:title+'123',yearModel:2022,usage:'100 hours',condition:'Good',valueExVat:100000,replacementPriceExVat:200000,photoUrls:[],publicUrl:null}))};
test('invitation shows every selected asset, opens the real enquiry and has no signup or Google form',async()=>{
  const Page = load('app/business-network/accept/page.tsx',{
    '../../../components/AppHeader':()=>null,
    '../../../lib/guest-leads':{readLeadPage:async value=>{assert.equal(value,token);return {share,details:null};}},
    '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>null},
    '../../../components/SharedAssetPasswordGate':()=>null,
  }).default;
  const html=renderToStaticMarkup(await Page({searchParams:{share:token,from:'Combined Asset Registers'}}));
  for(const asset of share.assets)assert.ok(html.includes(asset.title));
  assert.ok(html.includes(`/asset-share/${token}`));
  assert.ok(html.includes('Farm &amp; Co'));
  assert.doesNotMatch(html, /Combined Asset Registers|\?from=/);
  assert.ok(html.includes('Open enquiry'));
  assert.doesNotMatch(html,/See an example|Search Google|Find your business on Google|<form|[—–]/);
});
test('revoked and missing invitations do not offer a fabricated enquiry',async()=>{
  let reads=0;
  const Page=load('app/business-network/accept/page.tsx',{
    '../../../components/AppHeader':()=>null,
    '../../../lib/guest-leads':{readLeadPage:async()=>{reads++;return null;}},
    '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>null},
    '../../../components/SharedAssetPasswordGate':()=>null,
  }).default;
  const revoked=renderToStaticMarkup(await Page({searchParams:{share:token}}));
  assert.match(revoked,/no longer available/);
  assert.doesNotMatch(revoked,/Open enquiry|\/asset-share\//);
  const empty=renderToStaticMarkup(await Page({searchParams:{}}));
  assert.equal(reads,1);
  assert.match(empty,/Ask the sender/);
  assert.doesNotMatch(empty,/Open enquiry|Example Toyota/);
});
test('public enquiry renders an expandable Leads card for every selected asset',()=>{
  const Cards=load('components/asset-register/SharedAssetCards.tsx',{
    './ReceivedRegisterMember':{useReceivedMember:()=>undefined},
    './SharedRegisterWorkspace':({assets})=>React.createElement('section',null,assets.map(a=>a.card)),
    '../../lib/asset-display-details':require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
    '../BusinessCreditControls':{CreditNotice:()=>null},
    '../leads/useOutsideCardDismiss':load('components/leads/useOutsideCardDismiss.ts',{
      '../../lib/viewport-scrollbar':load('lib/viewport-scrollbar.ts'),
    }),
    '../leads/SharedAssetControls':load('components/leads/SharedAssetControls.tsx').default,
    '../leads/LeadAssetCard':load('components/leads/LeadAssetCard.tsx').default,
    '../leads/LeadAssetDetails':load('components/leads/LeadAssetDetails.tsx').default,
    // Outside sharing is covered by verify-shared-asset-export.cjs.
    '../leads/SharedAssetExport':()=>React.createElement('button',null,'Share'),
    // Facts and edit shortcuts must stay unmounted until the card is opened.
    '../leads/SharedAssetValueDialog':()=>null,
    '../leads/SharedCardValue':({value})=>React.createElement('span',null,value),
    '../leads/SharedAssetFacts':()=>{throw new Error('Closed cards must not mount asset facts');},
    'next/navigation':{useRouter:()=>({refresh:()=>{}})},
    '../leads/LeadManageButton':load('components/leads/LeadManageButton.tsx').default,
    '../LeadPhotoViewerModal':()=>null,
    './ExternalLeadActions':()=>null,
    // Interactive problem logging and resolution are exercised by verify-shared-lead-modals.cjs.
    '../leads/SharedProblems':()=>null,
    // Interactive Send is exercised by verify-shared-send.cjs.
    './SharedAssetSend':()=>null,
    './ShareModalCloseButton':()=>null,
    '../leads/LeadManageDialog':()=>null,
    '../business-network/BusinessAcceptanceForm':()=>React.createElement('div',null,'Business lookup'),
    '../WebsitePortal':{createPortal:()=>{throw new Error('No modal should be mounted before Manage is clicked');}},
  }).default;
  const html=renderToStaticMarkup(React.createElement(Cards,{share,senderName:'Farm',allowBusinessDetails:true}));
  assert.equal((html.match(/<article/g)||[]).length,3);
  for(const asset of share.assets) {
    assert.ok(html.includes(`<h2>${asset.title}</h2>`));
    assert.ok(html.includes(`aria-label="Manage ${asset.title}"`));
  }
  assert.equal((html.match(/data-shared-register-card/g)||[]).length,3);
  assert.equal((html.match(/View details/g)||[]).length,3);
  assert.ok(html.includes('Add your business details'));
  assert.doesNotMatch(html,/[—–]/);
});

test('invitation requires consent, freezes all selected assets and handles failures without an empty link',async()=>{
  const previous={window:global.window,document:global.document,fetch:global.fetch};
  const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003'];
  const walk=(node,predicate)=>!node||typeof node!=='object'?null:predicate(node)?node:React.Children.toArray([node.props?.children, node.props?.footer]).map(child=>walk(child,predicate)).find(Boolean);
  try{
    global.window={location:{origin:'https://aim4price.test'}};global.document={body:{}};
    for(const failed of [false,true]){
      let cursor=0,sent,view;
      const slots=[];
      const hook=initial=>{const index=cursor++;if(!(index in slots))slots[index]=initial;return [slots[index],value=>{slots[index]=value}];};
      const Disclaimer=()=>null;
      global.fetch=async(url,options)=>{sent=options.body;return{ok:!failed,json:async()=>failed?{error:'Unable to share selected assets'}:{share:{token}}};};
      const Invite=load('components/business-network/BusinessListingInvite.tsx',{
        react:{...React,useEffect:()=>{},useId:()=> 'test',useRef:value=>hook({current:value})[0],useState:hook},
        '../asset-register/AssetAccessSettingsDialog':'dialog',
        '../asset-register/ShareLinkPasswordStep':ShareLinkPasswordStep,
    '../DealerMaintenanceAccessSettings':{DealerMaintenancePermissionPicker:()=>null},
    '../asset-register/ShareDisclaimer':Disclaimer,
    '../asset-register/ShareLinkDelivery':'share-delivery',
    '../asset-register/AssetLinkAccessSummary':()=>null,
        '../../lib/external-file-share':load('lib/external-file-share.ts'),
        '../asset-register/ShareDisclosureDialog':'dialog',
        '../asset-register/ShareModalCloseButton':()=>null,
        '../WebsitePortal':{createPortal:node=>node},
        '../../lib/external-share-permissions':load('lib/external-share-permissions.ts',{}),
        '../../lib/asset-external-share':{buildEmailShareUrl:()=>'',buildWhatsAppShareUrl:()=>''},
      }).default;
      const render=(assetIds=ids)=>{cursor=0;const form=Invite({senderName:'Farm',assetIds,includePhotos:false});view=form.type(form.props);};
      const button=text=>walk(view,node=>node.type==='button'&&React.Children.toArray(node.props.children).some(child=>typeof child==='string'&&child.trim()===text));
      render();
      walk(view,node=>node.type==='button').props.onClick();render();
      assert.equal(sent,undefined,'Opening the invite does not publish asset data');
      assert.ok(!button('Create invitation link'),'Permission selection comes first');
      button('Continue view only').props.onClick();render();
      button('Continue').props.onClick();render();
      assert.equal(button('Create invitation link').props.disabled,true);
      await walk(view,node=>node.type==='form').props.onSubmit({preventDefault(){}});
      assert.equal(sent,undefined,'Handler also enforces consent');
      walk(view,node=>node.type===Disclaimer).props.onChange(true);
      render(['different-asset']);
      await walk(view,node=>node.type==='form').props.onSubmit({preventDefault(){}});
      await new Promise(resolve=>setImmediate(resolve));render();
      assert.deepEqual(JSON.parse(sent.get('assetIds')),ids,'Original complete selection is preserved');assert.equal(sent.get('includePhotos'),'true');assert.equal(JSON.parse(sent.get('details')).permissions.allReports,true);
      if(failed){assert.ok(walk(view,node=>node.props?.role==='alert'));assert.ok(!button('Copy link'));}
      else assert.ok(walk(view,node=>node.type==='share-delivery'));
      walk(view,node=>node.type==='dialog').props.onClose();render();
      walk(view,node=>node.type==='button').props.onClick();render();
      button('Continue view only').props.onClick();render();
      button('Continue').props.onClick();render();
      assert.equal(button('Create invitation link').props.disabled,true,'Reopening requires fresh consent');
    }
  }finally{Object.assign(global,previous);}
});

 test('umbrella invitation shows its saved name and asset count without listing every member',async()=>{
  const Page=load('app/business-network/accept/page.tsx',{
    '../../../components/AppHeader':()=>null,
    '../../../lib/guest-leads':{readLeadPage:async()=>({share:{...share,umbrellaName:'Harvest fleet'},details:null})},
    '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>null},
    '../../../components/SharedAssetPasswordGate':()=>null,
  }).default;
  const html=renderToStaticMarkup(await Page({searchParams:{share:token}}));
  assert.match(html,/Harvest fleet/);
  assert.match(html,/3 assets shared/);
  assert.match(html,/Farm &amp; Co/);
  assert.doesNotMatch(html,/Tractor|Trailer|Bakkie|→/);
  assert.ok(html.includes(`/asset-share/${token}`));
});

test('Send link creates protected read-only enquiries, requires consent and handles failure and clipboard denial', async()=>{
 const previous={fetch:global.fetch,window:global.window};
 const walk=(node,predicate)=>!node||typeof node!=='object'?null:predicate(node)?node:React.Children.toArray([node.props?.children, node.props?.footer]).map(child=>walk(child,predicate)).find(Boolean);
 try {
  global.window={location:{origin:'https://aim4price.test'}};
  for(const failed of [false,true]) {
   let cursor=0,view,sent,closed=false;const slots=[];
   const hook=initial=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];};
   const Disclaimer=()=>null;
   global.fetch=async(url,options)=>{sent={url,body:options.body};return{ok:!failed,json:async()=>failed?{error:'Could not create link'}:{share:{token}}};};
   const Invite=load('components/business-network/BusinessListingInvite.tsx',{
    react:{...React,useEffect:()=>{},useId:()=> 'test',useRef:v=>hook({current:v})[0],useState:hook},
    '../asset-register/AssetAccessSettingsDialog':'dialog',
    '../asset-register/ShareLinkPasswordStep':ShareLinkPasswordStep,
    '../DealerMaintenanceAccessSettings':{DealerMaintenancePermissionPicker:()=>null},
    '../asset-register/ShareDisclaimer':Disclaimer,
    '../asset-register/ShareLinkDelivery':'share-delivery',
    '../asset-register/AssetLinkAccessSummary':()=>null,
    '../../lib/external-file-share':load('lib/external-file-share.ts'),
    '../asset-register/ShareDisclosureDialog':'dialog',
    '../../lib/external-share-permissions':load('lib/external-share-permissions.ts'),
    '../../lib/asset-external-share':{buildEmailShareUrl:()=>'',buildWhatsAppShareUrl:()=>''},
   }).default;
   const render=(assetIds=['asset-a'])=>{
     cursor=0;
     const flow=Invite({sendLink:true,assetIds,umbrellaId:'fleet',onDismiss:()=>{closed=true;}});
     view=flow.type(flow.props);
     if(typeof view.type==='function') view=view.type(view.props);
   };
   const button=text=>walk(view,n=>n.type==='button'&&React.Children.toArray(n.props.children).includes(text));
   render();assert.equal(sent,undefined);
   assert.equal(view.type,'recipient-picker');
   view.props.onFinance();render();
   assert.equal(view.props.financeStep,true);
   view.props.onSelect('Accountant');render(['asset-b']);
   walk(view,n=>n.type==='dialog').props.onViewOnly();render();
   walk(view,n=>n.type===ShareLinkPasswordStep).props.onChoiceChange('set');render();
   assert.equal(button('Continue').props.disabled,true);
   walk(view,n=>n.type===ShareLinkPasswordStep).props.onPasswordChange('fixture-pass');render();
   assert.equal(button('Continue').props.disabled,false);
   button('Continue').props.onClick();render();
   walk(view,n=>n.type==='textarea').props.onChange({target:{value:'Please quote on these assets.'}});render();
   button('Continue').props.onClick();render();
   button('Back').props.onClick();render();
   assert.equal(walk(view,n=>n.type==='textarea').props.value,'Please quote on these assets.');
   button('Continue').props.onClick();render();
   await walk(view,n=>n.type==='form').props.onSubmit({preventDefault(){}});
   assert.equal(sent,undefined);assert.equal(button('Create asset link').props.disabled,true);
   walk(view,n=>n.type===Disclaimer).props.onChange(true);render();
   await walk(view,n=>n.type==='form').props.onSubmit({preventDefault(){}});
   await new Promise(resolve=>setImmediate(resolve));render();
   assert.equal(sent.url,'/api/asset-share-links/leads');
   assert.equal(sent.body.get('umbrellaId'),'fleet');
   assert.equal(sent.body.get('password'),'fixture-pass');
   assert.deepEqual(JSON.parse(sent.body.get('assetIds')),['asset-a']);
   const details=JSON.parse(sent.body.get('details'));
   assert.equal(details.audience,'Accountant');assert.equal(details.request,'Please quote on these assets.');
   assert.equal(details.accessMode,'signed-in');assert.notEqual(details.permissions.allReports,true);assert.equal(details.downloadReports,false);assert.equal(sent.body.get('includePhotos'),'true');for(const key of ['serialNumber','replacementPrice','maintenanceSchedules','documents'])assert.equal(details.permissions[key],false);
   if(failed){assert.ok(walk(view,n=>n.props?.role==='alert'));assert.ok(!button('Copy link'));}
   else {
    assert.equal(walk(view,n=>n.type==='share-delivery').props.link,`https://aim4price.test/asset-share/${token}`);
   }
   walk(view,n=>n.type==='dialog').props.onClose();
   if(failed){assert.equal(closed,false);render();assert.ok(button('Continue'));button('Back').props.onClick();render();walk(view,n=>n.type==='dialog').props.onClose();}
   assert.equal(closed,true);
  }
 } finally {Object.assign(global,previous);}
});

test('initially open sharing disclosure is safe during server rendering', () => {
  const Dialog = load('components/asset-register/ShareDisclosureDialog.tsx', {
    '../WebsitePortal': {createPortal: () => { throw Error('Portal must wait for client mount'); }},
    './ShareModalCloseButton': () => null,
  }).default;
  assert.equal(renderToStaticMarkup(React.createElement(Dialog, {
    title:'Sign in', titleId:'sign-in', closeLabel:'Close', onClose:()=>{},
  })), '');
});

test('access summary distinguishes viewing from document submissions and standalone updates',()=>{
  const permissions=load('lib/external-share-permissions.ts');
  const Summary=load('components/asset-register/AssetLinkAccessSummary.tsx',{
    '../../lib/external-share-permissions':permissions,
  }).default;
  const render=value=>renderToStaticMarkup(React.createElement(Summary,{permissions:{...permissions.EMPTY_EXTERNAL_PERMISSIONS,...value}}));
  assert.match(render({history:true}),/View-only access/);
  assert.match(render({history:true}),/No changes to the asset are allowed/);
  for(const value of [{documents:true},{usage:true},{yearModel:true}]){
    assert.doesNotMatch(render(value),/View-only access|No changes to the asset are allowed/);
    assert.match(render(value),/Allowed actions/);
  }
  assert.match(render({documents:true}),/Submit invoices and quotes for review/);
});

 test('shared asset and parts delivery keeps branded channels and a clipboard fallback',async()=>{
 let cursor=0,view;const slots=[];
 const hook=initial=>{const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>{slots[i]=v;}];};
 const Delivery=load('components/asset-register/ShareLinkDelivery.tsx',{
  react:{...React,useEffect:()=>{},useRef:v=>({current:v}),useState:hook},
  '../../lib/asset-external-share':{buildEmailShareUrl:()=> 'mailto:test',buildWhatsAppShareUrl:()=> 'https://wa.me/test'},
 }).default;
 const walk=(node,predicate)=>!node||typeof node!=='object'?null:predicate(node)?node:React.Children.toArray(node.props?.children).map(child=>walk(child,predicate)).find(Boolean);
 const render=()=>{cursor=0;view=Delivery({link:'https://example.test/shared',copy:{subject:'Shared',body:'Link'},description:'Shared parts',hint:'Choose a recipient',previewLabel:'Preview parts'});};
 render();
 assert.ok(walk(view,n=>n.type==='a'&&n.props.href==='https://wa.me/test'));
 assert.ok(walk(view,n=>n.type==='a'&&n.props.href==='mailto:test'));
 await walk(view,n=>n.type==='button').props.onClick();render();
 assert.equal(walk(view,n=>n.type==='input').props.value,'https://example.test/shared');
 });
