import { dealerOrSupplier } from './asset-partner-labels';
import type { Audience } from './register-paperwork';

const general = {
  title: 'Business services',
  focus: 'Specialities',
  focusExample: 'Industries or asset types you work with',
  servicesExample: 'The services owners can request',
};

const byAudience = {
  Financier: {
    title: 'Finance', focus: 'Finance focus',
    focusExample: 'Equipment, vehicles or property',
    servicesExample: 'Asset finance, refinancing, settlement quotes',
  },
  Accountant: {
    title: 'Accounting', focus: 'Client focus',
    focusExample: 'Farms, fleets or small businesses',
    servicesExample: 'Asset registers, depreciation, disposal accounting',
  },
  Dealer: {
    title: dealerOrSupplier.title, focus: 'Brands supplied or serviced',
    focusExample: 'All brands, or the brands you work with',
    servicesExample: 'Sales, trade-ins, parts, repairs',
  },
  Insurer: {
    title: 'Insurance', focus: 'Cover specialities',
    focusExample: 'Commercial vehicles, machinery or property',
    servicesExample: 'Cover reviews, policy updates, claims assistance',
  },
  'Licence renewal partner': {
    title: 'Licensing', focus: 'Vehicle types',
    focusExample: 'Cars, trailers or commercial fleets',
    servicesExample: 'Licence renewals, registrations, ownership transfers',
  },
};

export function partnerDirectoryCopy(audience: Audience | null | undefined, subtype: string) {
  if (!audience || audience === 'Owner' || subtype === 'contributor') return general;
  return byAudience[audience];
}
