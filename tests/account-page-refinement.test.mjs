import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from "node:assert/strict";
import { readFile } from './helpers/light-theme-source.mjs';
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("account overview stays compact without redundant update metadata", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.equal((source.match(/styles\.metricTile\b/g) ?? []).length, 4);
  assert.doesNotMatch(source, /styles\.overviewUpdated|updatedLabel|Last updated/);
  assert.doesNotMatch(source, /function formatDate/);
  assert.match(source, /role="progressbar"/);
  assert.match(source, /aria-valuenow=\{completionPercentage\}/);
});

test("quick actions keep their button treatment while gaining clear groups", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /className=\{styles\.quickActionGroups\}/);
  assert.match(source, /Assets &amp; activity/);
  assert.match(source, /Apps &amp; connections/);
  assert.match(source, /Marketplace &amp; visibility/);
  assert.match(source, /Account &amp; billing/);
  assert.match(source, /Manage asset registers/);
  assert.match(source, /Manage Manager App access/);
  assert.match(source, /onClick=\{openOwnerAppAccessPage\}/);
  assert.match(source, /Marketplace contact details/);
  assert.match(source, /<strong>Manager App access<\/strong>/);
  assert.doesNotMatch(source, /<strong>(?:Field Manager|Owner App) access<\/strong>/);
  assert.match(source, /<strong>Marketplace contact<\/strong>/);
  assert.match(source, /Discovery settings/);
  assert.doesNotMatch(source, /Profile, registers and secure asset access/);
  assert.doesNotMatch(source, /People, marketplace and Discovery settings/);

  const quickActionsStart = source.indexOf("styles.quickActionsCard");
  const securityStart = source.indexOf("styles.securityCard", quickActionsStart);
  const quickActionsMarkup = source.slice(quickActionsStart, securityStart);

  assert.doesNotMatch(quickActionsMarkup, /Delete account/);
  assert.doesNotMatch(quickActionsMarkup, /quickActionChevron\} aria-hidden="true"/);
  assert.doesNotMatch(source, /styles\.quickActionChevron/);
});

test("password controls are compact on the dashboard and edit inside a modal", async () => {
  const [source, styles] = await Promise.all([
    read("app/account/account-client.tsx"),
    read("app/account/page.module.css"),
  ]);

  assert.match(source, /\| "password"/);
  assert.match(source, /openActionModal\("password"\)/);
  assert.match(source, /className=\{styles\.securityActionsGrid\}/);
  assert.match(source, /activeAccountModal === "password"/);
  assert.match(
    source,
    /activeAccountModal === "password"[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"[\s\S]*?onSubmit=\{handlePasswordChangeSubmit\}/,
  );
  const passwordDialog = source.slice(source.indexOf('{activeAccountModal === "password" ?'), source.indexOf('{activeAccountModal === "email" &&'));
  assert.equal((passwordDialog.match(/autoComplete="new-password"/g) ?? []).length, 2);
  assert.doesNotMatch(passwordDialog, /current-password|Secure every signed-in device/i);
  assert.match(passwordDialog, /autoComplete="one-time-code"/);
  assert.match(source, /className=\{`\$\{styles\.modalInlineNotice\}/);
  assert.equal(
    (source.match(/<ModalInlineNotice notice=\{actionModalNotice\} \/>/g) ?? [])
      .length,
    6,
  );
  assert.match(source, /window\.location\.replace\("\/auth\?passwordReset=complete#login"\)/);
  const securityStart = source.indexOf("styles.securityCard");
  const dangerStart = source.indexOf("styles.accountDeleteCard", securityStart);
  const securityMarkup = source.slice(securityStart, dangerStart);
  assert.doesNotMatch(securityMarkup, /<small>/);
  assert.doesNotMatch(securityMarkup, />Use your current password</);
  assert.doesNotMatch(
    securityMarkup,
    /\{profile\?\.email \|\| "Your account email"\}/,
  );
  assert.match(styles, /\.securityActionCard \{[^}]*min-height: 4rem;/);
  assert.match(
    styles,
    /\.securityActionCard \{[^}]*grid-template-columns: auto minmax\(0, 1fr\);/,
  );
  assert.doesNotMatch(styles, /\.securityActionCopy small/);
});

test("dangerous account removal sits in its own guarded bottom section", async () => {
  const [source, styles] = await Promise.all([
    read("app/account/account-client.tsx"),
    read("app/account/page.module.css"),
  ]);

  assert.match(source, /styles\.accountDeleteCard\} \$\{styles\.dangerZone/);
  assert.doesNotMatch(source, /styles\.dangerZoneEyebrow|>Danger zone<\/span>/);
  assert.doesNotMatch(styles, /\.dangerZoneEyebrow/);
  assert.match(source, /onClick=\{openDeleteDialog\}/);
  assert.match(source, /role="alertdialog"/);
  assert.match(source, /ref=\{deleteDialogRef\}/);
  assert.match(source, /deleteModalError/);
  assert.match(source, /className=\{styles\.dangerZoneButtonIcon\}/);
  assert.doesNotMatch(source, /QuickActionIcon name="delete"/);
  assert.match(
    source,
    /value=\{deletePassword\}[\s\S]*?disabled=\{isDeletingAccount\}/,
  );
  assert.match(
    source,
    /onClick=\{closeDeleteDialog\}[\s\S]*?disabled=\{isDeletingAccount\}[\s\S]*?autoFocus/,
  );
  assert.match(
    styles,
    /\.dangerZoneButton \{[^}]*min-height: 3\.25rem;[^}]*border-radius: 0\.95rem;/,
  );
  assert.match(styles, /\.dangerZoneButtonIcon \{[^}]*width: 2\.3rem;[^}]*background:/);
  assert.match(styles, /\.dangerZoneButtonIcon svg \{[^}]*width: 1\.16rem;[^}]*height: 1\.16rem;/);
  assert.match(source, /onClick=\{openDeleteDialog\}[^>]+data-tooltip-tone="danger"/);
  assert.match(styles, /\.dangerZoneButton \{[^}]*background: linear-gradient\(180deg, #ffffff 0%, #fff6f6 100%\)/);
  assert.match(styles, /\.deleteAccountModalCard \.dangerButton \{[^}]*background: #b4232c;/);
  assert.match(styles, /@media \(hover: hover\) \{\s*\.dangerZoneButton:hover:enabled \{[^}]*background: #911b24;/);
});

test("account dialogs restore focus and keep keyboard focus contained", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /ACCOUNT_DIALOG_FOCUSABLE_SELECTOR/);
  assert.match(source, /keepFocusInsideAccountDialog\(event, dialog\)/);
  assert.match(source, /returnFocusTarget\.focus\(\)/);
  assert.match(source, /ref=\{activeDialogRef\}/);
  assert.match(source, /tabIndex=\{-1\}/);
});

test("dashboard styling balances desktop cards and remains touch safe", async () => {
  const styles = await read("app/account/page.module.css");

  assert.match(
    styles,
    /Account dashboard refinement, August 2026[\s\S]*?\.accountDashboard \{[\s\S]*?grid-template-areas:[\s\S]*?"overview quick"[\s\S]*?"security quick"/,
  );
  assert.match(
    styles,
    /\.quickActionGroups \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/,
  );
  assert.doesNotMatch(styles, /\.overviewUpdated/);
  assert.doesNotMatch(styles, /\.quickActionGroupHeader p/);
  assert.doesNotMatch(styles, /\.quickActionChevron/);
  assert.match(
    styles,
    /\.quickActionButton \{[\s\S]*?grid-template-columns: 2\.34rem minmax\(0, 1fr\);/,
  );
  assert.match(styles, /\.heroAvatarEditBadge \{/);
  assert.match(
    styles,
    /\.modalCloseButton \{[^}]*border-radius: 14px;[^}]*color: #254733;[^}]*background: #f7faf8;/,
  );
  const refinementStyles = styles.slice(
    styles.indexOf("/* === Account dashboard refinement, August 2026 === */"),
  );
  assert.doesNotMatch(
    refinementStyles,
    /\.accountScrollableModalCard \.modalCloseButton \{[^}]*#(?:5b8bee|315fbe)/,
  );
  assert.doesNotMatch(
    refinementStyles,
    /\.accountScrollableModalCard \.modalCloseButton \{[^}]*border-radius: 999px/,
  );
  assert.match(
    styles,
    /\.quickActionGroup \.quickActionButton strong \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/,
  );
  assertNoWebsiteReflow(styles);
  assertNoWebsiteReflow(styles);
  assert.match(styles, /min-height: var\(--tap-target-min, 44px\)/);
});

test("logo editing and account feedback are always discoverable and announced", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /className=\{styles\.heroAvatarEditBadge\}/);
  assert.match(source, /role=\{notice\.tone === "error" \? "alert" : "status"\}/);
  assert.match(source, /aria-live=\{notice\.tone === "error" \? "assertive" : "polite"\}/);
  assert.match(source, /aria-atomic="true"/);
  assert.match(source, /if \(!notice \|\| notice\.tone === "error"\) return undefined/);
  assert.match(source, /className=\{styles\.noticeDismissButton\}/);
});


test("profile progress opens the first incomplete editable section", async () => {
 const source = await read("app/account/account-client.tsx");
 const ts = (await import('typescript')).default;
 const start=source.indexOf('  function openOverviewDetails('), end=source.indexOf('  function openOverviewAccess(', start);
 const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 for (const [saved,expected] of [
  [{displayName:'Name',businessName:'Business',phone:'',marketplaceEmail:'mail@test.com',province:'',townCity:'',addressLine1:''},1],
  [{displayName:'Name',businessName:'Business',phone:'123',marketplaceEmail:'mail@test.com',province:'',townCity:'George',addressLine1:''},2],
  [{displayName:'Name',businessName:'Business',phone:'123',marketplaceEmail:'mail@test.com',province:'Western Cape',townCity:'George',addressLine1:'Street'},1],
 ]) {
  let modal, step, reviewed;
  const openActionModal = value => { modal = value; step = 1; reviewed = 0; };
  const open = new Function('sharedAccount','profile','profileDraft','buildProfileDraft','openActionModal','setBusinessDetailsStep','setReviewedAccountSteps',code+';return openOverviewDetails;')(
    false,saved,saved,v=>v,openActionModal,v=>step=v,v=>reviewed=v);

  open(true);assert.equal(modal,'business');assert.equal(step,expected);assert.equal(reviewed,expected-1);
 }
 assert.match(source,/business: "Business"/);
 // Account type is displayed read-only; profile completion must not expose a type editor.
 assert.doesNotMatch(source, /<select[^>]*value=\{profileDraft\.accountType\}/);
 assert.doesNotMatch(source, /onChange=[^\n]*accountType:/);
});
