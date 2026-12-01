import { assetDisplayFacts } from './asset-display-details';
import type { MarketplaceListing } from './marketplace';

type Listing = Pick<MarketplaceListing, 'detailFacts' | 'yearModel' | 'hours' | 'lifeWorkedPercent' | 'usageUnit' | 'conditionLabel'>;

export function marketplaceListingFacts(listing: Listing) {
  if (listing.detailFacts) return listing.detailFacts;
  // Seed and older saved listings predate the register facts projection.
  const unit = listing.usageUnit;
  const value = unit === 'percent' ? listing.lifeWorkedPercent : listing.hours;
  let usage = '';
  if (typeof value === 'number' && Number.isFinite(value) && (value > 0 || (unit === 'percent' && value === 0)) && unit !== 'none') {
    const reading = value.toLocaleString('en-ZA');
    usage = unit === 'percent' ? reading + '% worked' : reading + ' ' + unit;
  }
  return assetDisplayFacts({ yearModel: listing.yearModel, usage, condition: listing.conditionLabel });
}
