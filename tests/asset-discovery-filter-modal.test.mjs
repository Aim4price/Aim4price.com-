import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const client = read("app/asset-discovery/asset-discovery-client.tsx");
const recentAdvertsClient = read(
  "app/asset-discovery/recently-advertised-client.tsx",
);
const css = read("app/asset-discovery/page.module.css");

test("desktop Discovery has no filter button, modal or hidden filter handlers", () => {
  assert.doesNotMatch(client, /isFilterModalOpen|openDiscoveryFilterModal|closeDiscoveryFilterModal|resetDiscoveryFilters|DiscoveryFilterDropdown|discovery-filter-title|activeDiscoveryFilterLabel/);
  assert.doesNotMatch(css, /\.discoveryFilterModal/);
  assert.match(client, /aria-label="Search Asset Discovery"/);
  assert.match(client, /if \(compactAppMode && province !== "all"\)/);
  assert.match(client, /if \(compactAppMode && type !== "all"\)/);
});

test("Discovery Settings marks its entry point and Account still accepts the direct editor link", () => {
  const account = read("app/account/account-client.tsx");
  assert.match(client, /href="\/account#discovery-settings-from-discovery"/);
  assert.match(account, /const discoveryReturnHash = "#discovery-settings-from-discovery"/);
  assert.match(account, /window\.location\.hash === "#discovery-settings"[\s\S]*?openDiscoveryEditor\(\)/);
});

test("Recently advertised has search and refresh without a filter modal", () => {
  assert.doesNotMatch(recentAdvertsClient, /FilterIcon|RecentAdvertFilterDropdown|filterOpen|openFilterModal|resetFilters/);
  assert.doesNotMatch(recentAdvertsClient, /params\.set\("(?:status|type|province)"/);
  assert.doesNotMatch(css, /\.recentAdvertFilter/);
  assert.match(recentAdvertsClient, /Search recently advertised equipment/);
  assert.match(recentAdvertsClient, /adverts for the current search/);
});
