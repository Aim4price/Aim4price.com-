import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const client = read("../app/asset-registers/asset-registers-client.tsx");
const picker = read("../components/asset-register/AddAssetRegisterPicker.tsx");

test("manage and delete offer the standard searchable register picker", () => {
  assert.match(client, /<AddAssetRegisterPicker[\s\S]*?deleteCandidateRegister \? deleteMoveTargets : moveRegisterOptions/);
  assert.match(client, /register\.id !== deleteCandidateRegister\.id/);
  assert.match(client, /selectedAssets\.some\(\(asset\) => asset\.registerId !== register\.id\)/);
  assert.match(client, /searchText: registerExportSearchText\(register\)/);
  assert.match(picker, /type="search"/);
  assert.match(picker, /visible\.map\(option=><RegisterPickerRow/);
  assert.match(client, /onCreate=\{createRegister\}/);
});

test("choosing a delete destination returns to confirmation before deleting", () => {
  const onSelect = client.slice(client.indexOf("onSelect={(id) =>", client.indexOf("<AddAssetRegisterPicker")), client.indexOf("{isQrModalOpen && managedRegister ?"));
  assert.match(onSelect, /if \(deleteCandidateRegister\) \{\s*setDeleteTargetRegisterId\(id\);\s*closeMoveDialog\(\);/);
  assert.doesNotMatch(onSelect, /handleConfirmRemoveRegister|method: "DELETE"/);
  assert.match(client, /onClick=\{\(\) => void handleConfirmRemoveRegister\(\)\}[\s\S]*?deleteCandidateRegister\.assetCount > 0 &&\s*!deleteTargetRegisterId/);
  assert.match(client, /selectedAssets\.filter\(\(asset\) => asset\.registerId !== targetRegisterId\)/);
});

test("each QR download starts with an explicit label size choice", () => {
  assert.match(client, /async function openQrModal\(\)[\s\S]*?setQrLayout\(null\)/);
  assert.match(client, /aria-pressed=\{qrLayout === "small-qr-25mm"\}/);
  assert.match(client, /aria-pressed=\{qrLayout === "full-labels-10-per-page"\}/);
  assert.match(client, /disabled=\{!qrLayout \|\| isLoadingQrAssets \|\| isGeneratingQrPdf \|\| !selectedQrAssetIds\.length\}/);
});
