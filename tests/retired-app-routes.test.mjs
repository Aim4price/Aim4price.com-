import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { retiredAppDestination, retiredAppApi } from '../lib/retired-app-routes.ts';

const origin = 'https://example.test';
const destination = path => retiredAppDestination(new URL(path, origin));
const roles = {dealer: 'dealer', middleman: 'middleman', 'owner-app': 'owner', 'field-manager': 'field'};

test('every home-screen login uses website sign-in and discards QR credentials', () => {
  for (const root of Object.keys(roles)) {
    assert.equal(destination('/' + root), '/workspace');
    assert.equal(destination('/' + root + '/login?pin=1234&returnTo=//other.test'), '/auth?returnTo=%2Fworkspace#login');
    assert.equal(destination('/' + root + '/manifest.webmanifest?v=3'), '/manifest.webmanifest');
    assert.equal(destination('/' + root + '/offline.html'), '/workspace');
  }
});

test('existing bookmarks retain supported record identifiers within the shared website', () => {
  for (const [old, current] of [
    ['/dealer/parts/stock-42', '/parts/stock-42'],
    ['/dealer/inventory?registerId=reg-1&app=dealer', '/asset-register?dealerView=dealer&registerId=reg-1'],
    ['/dealer/maintenance?open=access-1', '/tracking?open=access-1'],
    ['/dealer/cost?assetId=tractor&add=1', '/dealer-costs?assetId=tractor&add=1'],
    ['/field-manager/assets/AT-12/maintenance', '/scan/AT-12'],
    ['/owner-app/report-problem', '/asset-register'],
    ['/dealer/notifications/sourcing/request-42', '/marketplace/sourcing-requests/request-42'],
    ['/dealer/maintenance/access-1', '/tracking/access-1'],
    ['/middleman/showroom', '/my-showroom'],
    ['/middleman/marketplace/create', '/marketplace/create'],
    ['/owner-app/assets/asset-1/manage/pricing', '/asset-register?assetId=asset-1'],
    ['/owner-app/operations/maintenance/asset-1', '/maintenance?assetId=asset-1'],
    ['/owner-app/operations/fuel/tank-1', '/fuel-scan/tank-1'],
    ['/account/owner-app', '/account/team-access'],
    ['/account/dealer-app', '/account/team-access'],
    ['/dealer/parts/%2Fother', '/workspace'],
  ]) assert.equal(destination(old), current, old);
});

test('only legacy APIs retire and role paths cannot capture unrelated website or Tracker routes', () => {
  for (const path of ['/api/dealer/login','/api/dealer/staff/id','/api/owner-app/users','/api/middleman/session','/api/app-offline/owner','/api/field-managers','/api/account/app-access-qr']) assert.equal(retiredAppApi(path), true, path);
  for (const path of ['/tracker/pair','/tracking','/downloads/atASSET-tracker-0.11.apk','/api/tracking/positions','/dealer-costs','/api/dealer/cost','/api/dealer/maintenance','/api/team-access','/parts','/valuation','/workspace']) {
    assert.equal(retiredAppApi(path), false, path);
    assert.equal(destination(path), null, path);
  }
});

for (const [root, realm] of Object.entries(roles)) test(root + ' worker releases its own installation', async () => {
  const events = {};
  const deleted = [], navigated = [];
  let unregistered = false, unsubscribed = false;
  const client = path => ({url:origin + path, navigate:url=>navigated.push(url)});
  const self = {
    registration: {
      scope:origin + '/' + root,
      unregister:async()=>{unregistered=true;},
      pushManager:{getSubscription:async()=>({unsubscribe:async()=>{unsubscribed=true;}})},
    },
    clients:{claim:async()=>{},matchAll:async()=>[client('/' + root + '/valuation'), client('/tracker/pair'), client('/dealer-costs')]},
    addEventListener:(name,callback)=>{events[name]=callback;},
    skipWaiting:async()=>{},
  };
  const cache = 'aim4price-' + realm + '-offline-shell-v11';
  const context = vm.createContext({self, URL, caches:{keys:async()=>[cache,'unrelated-cache'],delete:async key=>deleted.push(key)}});
  context.importScripts = path=>vm.runInContext(readFileSync('public'+path, 'utf8'), context);
  vm.runInContext(readFileSync('public/'+root+'-sw.js','utf8'),context);
  await new Promise((resolve,reject)=>events.activate({waitUntil:promise=>promise.then(resolve,reject)}));
  assert.equal(unregistered && unsubscribed, true);
  assert.deepEqual(deleted,[cache]);
  assert.deepEqual(navigated,[origin + '/' + root + '/valuation']);
  assert.equal(events.fetch, undefined);
});
