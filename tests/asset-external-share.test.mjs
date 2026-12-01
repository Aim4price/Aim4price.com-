import assert from 'node:assert/strict';
import test from 'node:test';
import loadTs from './helpers/load-ts.cjs';
const {buildEmailShareUrl, buildExternalAssetShareCopy, buildWhatsAppShareUrl} = loadTs('lib/asset-external-share.ts');
const {registerAssetDetailLine, registerAssetFacts} = loadTs('lib/asset-display-details.ts');
const {assetFieldRules} = loadTs('lib/asset-field-rules.ts');

const asset = {
  title: '2019 John Deere 6155M',
  serialNumber: '1L06155MHKH123456',
  yearModel: 2019,
  usage: '6 420 hours',
  condition: 'Good',
  replacementPriceExVat: 2_850_000,
  valueExVat: 1_675_000,
  photoUrls: ['https://images.example.com/front.jpg', 'https://images.example.com/rear.jpg'],
  publicUrl: 'https://www.aim4price.com/scan/asset-code',
};

test('outside share copy contains every requested field without claiming optional attachments', () => {
  const copy = buildExternalAssetShareCopy(asset.title, [asset]);

  assert.equal(copy.subject, '2019 John Deere 6155M asset details');
  assert.match(copy.body, /Serial number: 1L06155MHKH123456/);
  assert.match(copy.body, /Year: 2019/);
  assert.match(copy.body, /Usage: 6 420 hours/);
  assert.match(copy.body, /Condition: Good/);
  assert.match(copy.body, /Replacement price \(excl\. VAT\): R 2[ ,]850[ ,]000/);
  assert.match(copy.body, /Current value \(excl\. VAT\): R 1[ ,]675[ ,]000/);
  assert.doesNotMatch(copy.body, /Attachments:/);
  assert.doesNotMatch(copy.body, /Photos:/);
  assert.doesNotMatch(copy.body, /https:\/\//);
  assert.doesNotMatch(copy.body, /Aim4price asset link/);
});

test('multiple assets are numbered without exposing private attachment URLs', () => {
  const copy = buildExternalAssetShareCopy('Harvest fleet', [
    asset,
    {
      ...asset,
      title: 'Grain trailer',
      serialNumber: '',
      yearModel: null,
      usage: '—',
      condition: '',
      replacementPriceExVat: null,
      valueExVat: null,
      photoUrls: ['https://images.example.com/trailer.jpg'],
      publicUrl: null,
    },
  ]);

  assert.match(copy.body, /Harvest fleet\n2 assets/);
  assert.match(copy.body, /1\. 2019 John Deere 6155M/);
  assert.match(copy.body, /2\. Grain trailer/);
  assert.doesNotMatch(copy.body, /Not saved/);
  assert.match(copy.body, /2\. Grain trailer\n\nShared from Aim4price/);
  assert.doesNotMatch(copy.body, /Attachments:/);
  assert.doesNotMatch(copy.body, /images\.example\.com/);
});

test('the composed message summarizes only the attachments explicitly selected', () => {
  const copy = buildExternalAssetShareCopy(asset.title, [asset], {
    attachedPhotoCount: 2,
    attachedReportCount: 1,
  });

  assert.match(copy.body, /Attachments: 2 photos, 1 Aim4price report/);
  assert.equal((copy.body.match(/Attachments:/g) ?? []).length, 1);
  assert.doesNotMatch(copy.body, /attached separately/);
  assert.doesNotMatch(copy.body, /https:\/\//);
});

test('WhatsApp and email links carry the formatted message safely', () => {
  const copy = buildExternalAssetShareCopy(asset.title, [asset]);
  const whatsappUrl = new URL(buildWhatsAppShareUrl(copy));
  const emailUrl = buildEmailShareUrl(copy);

  assert.equal(whatsappUrl.hostname, 'wa.me');
  assert.equal(whatsappUrl.searchParams.get('text'), copy.body);
  assert.match(emailUrl, /^mailto:\?subject=/);
  assert.match(decodeURIComponent(emailUrl), /2019 John Deere 6155M asset details/);
  assert.match(decodeURIComponent(emailUrl), /Serial number: 1L06155MHKH123456/);
});


test('business recipients prefill email and WhatsApp without changing the outside-share message', () => {
  const copy = {subject:'Asset details',body:'Saved asset details'};
  assert.equal(buildWhatsAppShareUrl(copy, '082 123 4567'), 'https://wa.me/27821234567?text=Saved%20asset%20details');
  assert.equal(buildWhatsAppShareUrl(copy, '+27 82 123 4567'), buildWhatsAppShareUrl(copy, '082 123 4567'));
  assert.equal(buildWhatsAppShareUrl(copy, 'invalid'), buildWhatsAppShareUrl(copy));
  assert.equal(buildEmailShareUrl(copy, 'workshop@example.com'), 'mailto:workshop%40example.com?subject=Asset%20details&body=Saved%20asset%20details');
  assert.equal(buildEmailShareUrl(copy, 'bad\r\nbcc:other@example.com'), buildEmailShareUrl(copy));
});

test('missing asset titles never shift photo numbers', () => {
  const copy=buildExternalAssetShareCopy('Fleet',[{...asset,title:''},asset]);
  assert.match(copy.body,/1\. Not saved/);
  assert.match(copy.body,/2\. 2019 John Deere/);
});

test('the shed shows the same saved details in register summaries and outside shares', () => {
  const specs = {property_asset_subtype: 'building', property_size: '200 m²'};
  const shed = {kind: 'property', specsJson: specs, yearModel: 1975, hours: 100, condition: 'fair'};
  assert.equal(registerAssetDetailLine(shed), 'Year built: 1975 • Floor area: 200 m² • Condition: Fair');
  const copy = buildExternalAssetShareCopy('Shed', [{...asset, title:'Shed', yearModel:1975,
    fieldRules:assetFieldRules('property', specs), propertySize:'200 m²', condition:'Fair'}]);
  assert.match(copy.body, /Year built: 1975\nFloor area: 200 m²\nCondition: Fair/);
  assert.doesNotMatch(copy.body, /Serial|Usage|Year Model/);
});

test('land, stock, solar and metered equipment use only applicable recorded fields', () => {
  const land = {kind:'property', specsJson:{propertyAssetSubtype:'land', sizeText:'25 ha'}, yearModel:2000, hours:75, condition:'good'};
  assert.equal(registerAssetDetailLine(land), 'Land area: 25 ha');
  assert.equal(registerAssetDetailLine({...land, specsJson:{...land.specsJson, sizeText:'Not recorded'}}), '');
  assert.equal(registerAssetDetailLine({...land, specsJson:{...land.specsJson, propertyAssetSubtype:'solar_installation'}}), 'Year installed: 2000 • Condition: Good');
  assert.equal(registerAssetDetailLine({kind:'stock',specsJson:{stockAssetSubtype:'livestock',stockCondition:'new'}, hours:42, yearModel:2020}), '');
  assert.equal(registerAssetDetailLine({kind:'stock',specsJson:{stockAssetSubtype:'parts_spares',stockCondition:'new'}}), 'Condition: New');
  assert.equal(registerAssetDetailLine({kind:'vehicle',hours:0,specsJson:{usageBasis:'reading'}}), 'Usage: 0 km');
  assert.equal(registerAssetDetailLine({kind:'tractor',hours:0}), '');
  assert.deepEqual(registerAssetFacts({kind:'equipment', hours:60, specsJson:{usageApplicable:false}}), []);
});
