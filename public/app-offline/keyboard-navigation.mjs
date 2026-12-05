// The field and its forward action must belong to the same editor, even in a portal.
const editor = '[data-keyboard-flow],form,[role="form"],dialog,[role="dialog"],[role="alertdialog"],[aria-modal="true"]';
const localGroup = 'section,article,tr,details,fieldset,[role="tabpanel"],[role="search"],main,[role="main"]';
const fieldSelector = 'input,textarea,select,[role="combobox"],button[aria-haspopup="listbox"]';
const buttonSelector = 'button,input[type="submit"],input[type="image"],input[type="button"],a[href]';
const singleLine = new Set(['text', 'email', 'password', 'tel', 'url', 'number']);
const forward = '[data-keyboard-action],[data-step-action="primary"],[data-asset-choice-action="primary"]';

function owner(control) {
  if (control.hasAttribute('form') && 'form' in control && control.form instanceof HTMLFormElement) return control.form;
  return control.closest(editor) ?? control.closest(localGroup);
}

function visible(control) {
  return !control.closest('[hidden],[inert],[aria-hidden="true"]') && control.getClientRects().length > 0
    && getComputedStyle(control).visibility === 'visible';
}

function disabled(control) {
  return control.matches(':disabled,[aria-disabled="true"]');
}

function writable(control) {
  if (disabled(control) || control.matches('[readonly],[tabindex="-1"]')) return false;
  if (control instanceof HTMLInputElement) return singleLine.has(control.type) || control.type === 'date' || control.type === 'time';
  return true;
}

function hasOwnKeyboard(control) {
  return control.matches('[data-search-input],[list],[role="combobox"],[role="searchbox"],[aria-autocomplete],[aria-expanded],input[type="search"]')
    || ['placeholder', 'aria-label'].some(attr => /^(search|filter)\b/i.test(control.getAttribute(attr) || ''));
}

function controls(scope, selector) {
  const elements = scope instanceof HTMLFormElement
    ? Array.from(scope.elements).filter(el => el instanceof HTMLElement && el.matches(selector))
    : Array.from(scope.querySelectorAll(selector));
  return elements.filter(el => owner(el) === scope && visible(el));
}

function nextField(input, scope) {
  const fields = controls(scope, fieldSelector).filter(el => writable(el) && !hasOwnKeyboard(el));
  const index = fields.indexOf(input);
  return index >= 0 ? fields[index + 1] : undefined;
}

function actionFor(scope) {
  const buttons = controls(scope, buttonSelector);
  const declared = buttons.filter(el => el.matches(forward));
  if (declared.length) return declared.length === 1 ? declared[0] : null;

  if (scope instanceof HTMLFormElement) {
    const submits = buttons.filter(el => (el instanceof HTMLButtonElement || el instanceof HTMLInputElement)
      && (el.type === 'submit' || el.type === 'image'));
    if (submits.length) return submits.length === 1 ? submits[0] : null;
  }

  const navigation = buttons.filter(el => {
    const label = el.getAttribute('aria-label') || (el instanceof HTMLInputElement ? el.value : el.textContent) || '';
    return /^(?:next|continue|go|done|save|save changes|continue to .+)$/i.test(label.trim()) && !el.closest('nav,[role="navigation"]');
  });
  if (navigation.length) return navigation.length === 1 ? navigation[0] : null;
  // Forms without a submit button can still have a native submit handler (e.g. PIN entry).
  return scope instanceof HTMLFormElement && !Array.from(scope.elements).some(el =>
    (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && ['image', 'submit'].includes(el.type))
    ? scope : null;
}

/** @param {Document} doc */
export function installKeyboardNavigation(doc) {
  const generated = new WeakMap();

  function inputFor(el) {
    return el instanceof HTMLInputElement && singleLine.has(el.type) && writable(el) && !hasOwnKeyboard(el) ? el : null;
  }

  function authoredHint(input) {
    const hint = input.getAttribute('enterkeyhint');
    return hint !== generated.get(input) ? hint : null;
  }

  function prepareField(target) {
    const input = inputFor(target);
    if (!input || authoredHint(input)) return;
    const scope = owner(input);
    if (!scope) return;
    const hint = nextField(input, scope) ? 'next' : actionFor(scope) ? 'go' : 'done';
    generated.set(input, hint);
    input.enterKeyHint = hint;
  }

  function prepare(event) {
    prepareField(event.target);
  }

  function advance(event) {
    if (event.defaultPrevented || !event.cancelable) return;
    const input = inputFor(event.target);
    if (!input) return;
    const hint = authoredHint(input);
    if (hint && !['enter', 'next', 'go', 'done'].includes(hint)) return;
    const scope = owner(input);
    // A standalone input keeps its browser/feature's normal Enter behaviour.
    if (!scope) return;
    event.preventDefault();
    if (event instanceof KeyboardEvent && event.repeat) return;
    const next = hint === 'go' || hint === 'done' ? null : nextField(input, scope);
    if (next) {
      if (!input.form?.noValidate && !input.reportValidity()) return;
      next.focus();
      return;
    }

    const action = actionFor(scope);
    if (!action) { input.blur(); return; }
    if (disabled(action)) return;
    const skipValidation = input.form?.noValidate || action.hasAttribute('formnovalidate');
    if (!skipValidation && !input.reportValidity()) return;
    if (action instanceof HTMLFormElement) {
      action.requestSubmit();
      return;
    }
    // Commit onBlur editors before invoking the same handler used by touch.
    action.focus({ preventScroll: true });
    if (action.isConnected && !disabled(action)) action.click();
  }

  function keydown(event) {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229
        && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) advance(event);
  }

  function beforeinput(event) {
    if (!event.isComposing && (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph')) advance(event);
  }

  // Delegation also covers newly mounted steps, portals, and the mobile app routes.
  prepareField(doc.activeElement);
  doc.addEventListener('pointerdown', prepare, true);
  doc.addEventListener('focusin', prepare, true);
  doc.addEventListener('keydown', keydown);
  doc.addEventListener('beforeinput', beforeinput);
  return () => {
    doc.removeEventListener('pointerdown', prepare, true);
    doc.removeEventListener('focusin', prepare, true);
    doc.removeEventListener('keydown', keydown);
    doc.removeEventListener('beforeinput', beforeinput);
  };
}
