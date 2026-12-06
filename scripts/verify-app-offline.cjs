// Exercise the update path of an already-installed shortcut in a real browser.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');

async function main() {
  const roots = new Map([['dealer', 'dealer'], ['owner-app', 'owner'], ['middleman', 'middleman'], ['field-manager', 'field']]);
  const updated = new Set();
  const publicRoot = path.resolve(__dirname, '../public');
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const role = pathname.split('/')[1];
    response.setHeader('Cache-Control', 'no-store');
    if (pathname.endsWith('.js')) {
      response.setHeader('Content-Type', 'application/javascript');
      const worker = /^\/(dealer|middleman|owner-app|field-manager)-sw\.js$/.exec(pathname);
      if (worker && !updated.has(worker[1])) {
        response.end("self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));");
      } else if (worker || pathname === '/app-offline/retire-worker.js') {
        response.end(fs.readFileSync(path.join(publicRoot, pathname)));
      } else {
        response.writeHead(404).end();
      }
      return;
    }
    if (updated.has(role)) return response.writeHead(307, { Location: '/workspace' }).end();
    response.writeHead(200, {'Content-Type':'text/html'}).end('<!doctype html><title>Workspace fixture</title>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await puppeteer.launch({executablePath:await chromium.executablePath(), args:chromium.args, headless:true});
    for (const [root, realm] of roots) {
      const page = await browser.newPage();
      const cache = 'aim4price-' + realm + '-offline-shell-v11';
      try {
        await page.goto(origin + '/' + root + '/login');
        await page.evaluate(async ({root, cache}) => {
          await caches.open(cache);
          await caches.open('unrelated-site-cache');
          await navigator.serviceWorker.register('/' + root + '-sw.js', {scope:'/' + root, updateViaCache:'none'});
          await navigator.serviceWorker.ready;
        }, {root, cache});
        await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
        updated.add(root);
        await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          await registration.update();
        });
        await page.waitForFunction(() => location.pathname === '/workspace');
        assert.deepEqual(await page.evaluate(async cache => [
          (await navigator.serviceWorker.getRegistrations()).length,
          await caches.has(cache), await caches.has('unrelated-site-cache'),
        ], cache), [0,false,true]);
        console.log(root + ' released its installed worker and opened the shared workspace');
      } finally {
        await page.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
