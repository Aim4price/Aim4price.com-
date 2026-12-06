const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');

const source = fs.readFileSync(path.join(__dirname, '../public/app-offline/keyboard-navigation.mjs'), 'utf8');
const script = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;

test('site keyboard navigation in a touch landscape viewport', async t => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: ['--no-sandbox'], headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">');
  await page.addScriptTag({ content: '{const exports = {}; ' + script + '; exports.installKeyboardNavigation(document);}' });
  const mount = html => page.evaluate(markup => {
    document.body.innerHTML = markup;
    window.actions = [];
    for (const form of document.forms) form.onsubmit = event => {
      event.preventDefault();
      window.actions.push(event.submitter?.id || form.id);
    };
  }, html);
  const enter = () => page.keyboard.press('Enter');
  const active = () => page.evaluate(() => document.activeElement.id);
  const hint = id => page.$eval('#' + id, input => input.enterKeyHint);
  const actions = () => page.evaluate(() => window.actions);

  await t.test('Next traverses visible fields, Go validates and submits once', async () => {
    await mount('<form><input id="email" type="email" required><input readonly><input disabled><input style="display:none"><input id="password" type="password" required><button id="login">Log in</button></form>');
    await page.tap('#email');
    assert.equal(await hint('email'), 'next');
    await enter();
    assert.equal(await active(), 'email');
    await page.type('#email', 'owner@example.org');
    await enter();
    assert.equal(await active(), 'password');
    assert.equal(await hint('password'), 'go');
    await enter();
    assert.deepEqual(await actions(), []);
    await page.type('#password', 'example');
    await enter();
    assert.deepEqual(await actions(), ['login']);
  });

  await t.test('an external wizard footer uses the latest input and honours a disabled action', async () => {
    await mount('<div role="dialog"><form id="asset"><input id="usage" inputmode="decimal"></form><button id="next" type="button" form="asset" data-keyboard-action disabled>Continue</button></div>');
    await page.focus('#usage');
    await enter();
    assert.deepEqual(await actions(), []);
    await page.evaluate(() => {
      const btn = document.querySelector('#next');
      document.querySelector('#usage').onblur = () => window.actions.push('committed');
      btn.disabled = false;
      btn.onclick = () => window.actions.push(document.querySelector('#usage').value);
    });
    await page.type('#usage', '4000');
    await enter();
    assert.deepEqual(await actions(), ['committed', '4000']);
  });

  await t.test('nested editors advance locally and support keyboards sending a line-break input event', async () => {
    await mount('<form><input id="outer"><div data-keyboard-flow><input id="part"><input id="brand"><button type="button" data-keyboard-action onclick="actions.push(1)">Add part</button></div><button id="save">Save service</button></form>');
    await page.focus('#part');
    await enter();
    assert.equal(await active(), 'brand');
    await page.$eval('#brand', el => el.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true, inputType: 'insertLineBreak',
    })));
    assert.deepEqual(await actions(), [1]);
  });

  await t.test('multiline notes, search and existing key handlers keep their behaviour', async () => {
    await mount('<form><input id="lookup" role="combobox"><textarea id="note"></textarea><button id="save">Save</button></form><form><input id="search" data-search-input><button id="find">Find</button><input aria-label="Optional map link"></form>');
    await page.$eval('#lookup', el => el.onkeydown = e => { e.preventDefault(); window.actions.push('choose'); });
    await page.focus('#lookup');
    await enter();
    await page.focus('#note');
    await page.keyboard.type('line one\nline two');
    assert.equal(await page.$eval('#note', el => el.value), 'line one\nline two');
    await page.focus('#search');
    await enter();
    assert.deepEqual(await actions(), ['choose', 'find']);
  });

  await t.test('newly opened dialogs respect explicit Go, composition, and repeated key events', async () => {
    await mount('<dialog open><form><input id="meter" enterkeyhint="go"><input id="optional"><button id="go">Continue</button></form></dialog>');
    await page.focus('#meter');
    await page.$eval('#meter', el => {
      for (const options of [{ isComposing: true }, { repeat: true }, { ctrlKey: true }]) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...options }));
      }
    });
    assert.deepEqual(await actions(), []);
    await enter();
    assert.deepEqual(await actions(), ['go']);
  });

  await t.test('offline PIN setup advances to confirmation, then submits the active form', async () => {
    for (const area of ['owner-app', 'dealer', 'middleman']) {
      const html = fs.readFileSync(path.join(__dirname, '../public', area, 'offline.html'), 'utf8');
      await mount(html);
      await page.$eval('#unlock-form', form => {
        for (const el of form.querySelectorAll('[hidden]')) el.hidden = false;
        for (let el = form; el; el = el.parentElement) el.hidden = false;
      });
      await page.type('#pin', '12345678');
      await enter();
      assert.equal(await active(), 'confirm-pin', area);
      await page.type('#confirm-pin', '12345678');
      await enter();
      assert.deepEqual(await actions(), ['unlock-button'], area);
    }
  });

  await t.test('multiple competing actions and neighbouring editors are isolated', async () => {
    await mount('<section><input id="amount"><button onclick="actions.push(1)">Delete</button></section><section><input id="other"><button onclick="actions.push(2)">Continue</button></section><form><input id="ambiguous"><button id="approve">Approve</button><button id="reject">Reject</button></form>');
    await page.focus('#amount');
    await enter();
    await page.focus('#ambiguous');
    await enter();
    assert.deepEqual(await actions(), []);
  });
});
