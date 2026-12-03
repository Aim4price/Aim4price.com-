import test from 'node:test';
import assert from 'node:assert/strict';
import { pricingVatAmount, pricingInputExVat } from '../lib/pricing-vat.ts';
test('VAT display covers values, selling ranges and differences without changing canonical amounts',()=>{
 const amounts=[340000,315000,335000,331500,351000,780000];
 const original=[...amounts];
 assert.deepEqual(amounts.map(v=>pricingVatAmount(v,true)),[391000,362250,385250,381225,403650,897000]);
 assert.equal(pricingVatAmount(351000,true)-pricingVatAmount(331500,true),22425);
 assert.deepEqual(amounts,original);
 for(const value of amounts) assert.equal(pricingVatAmount(value,false),value);
});
test('inclusive replacement prices convert back to the canonical amount once',()=>{
 assert.equal(pricingInputExVat(897000,true),780000);
 assert.equal(pricingVatAmount(780000,true),897000);
 assert.equal(pricingInputExVat(780000,false),780000);
});
