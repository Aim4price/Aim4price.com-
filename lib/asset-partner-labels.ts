import type { Audience } from './register-paperwork';

export const dealerOrSupplier = {
  title: 'Dealer or Supplier',
  description: 'Sold or looks after your asset',
} as const;

export function audienceDisplayLabel(audience: Audience) {
  return audience === 'Dealer' ? dealerOrSupplier.title : audience;
}
