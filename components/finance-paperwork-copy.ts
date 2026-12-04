import { ownFinancePledge } from '../lib/asset-finance-status';

export const financeChoiceCopy: Record<string, {subtitle: string; captions: Record<string, string>}> = {
  acquired: {
    subtitle: 'How did the business acquire this asset?',
    captions: {
      'Bought outright': 'Paid in full at purchase', 'Bought on finance': 'Purchased under a finance agreement',
      Leased: 'Used under a lease', Other: 'Acquired another way', Unknown: 'Check the purchase records',
    },
  },
  pledged: {
    subtitle: 'Does a lender hold this asset as security for a debt?',
    captions: {Yes: 'A lender holds security', No: 'No current pledge', Unknown: 'Check the lender’s records'},
  },
  securityPurpose: {
    subtitle: 'Choose the agreement or facility this asset secures.',
    captions: {
      [ownFinancePledge]: 'Secures its own finance agreement', 'An overdraft': 'Secures an overdraft facility',
      'Another loan or facility': 'Secures a different agreement', Unsure: 'Confirm with the security holder',
    },
  },
  securityAmountBasis: {
    subtitle: 'Check whether the lender specifies an amount for this asset.',
    captions: {'Amount stated': 'Enter the amount for this asset', 'No separate amount stated': 'The facility has no asset-level amount', Unknown: 'Check the security document'},
  },
  paymentFrequency: {
    subtitle: 'How often is an instalment due under the agreement?',
    captions: {
      Monthly: 'Once a month', Weekly: 'Once a week', Quarterly: 'Every three months',
      'Twice yearly': 'Two payments per year', Annually: 'Once a year',
      Seasonal: 'Payments follow the season', Other: 'Describe the agreed schedule',
    },
  },
};

export const financeDateHints: Record<string, string> = {
  balanceDate: 'Use the date shown on the balance statement.',
  agreementStart: 'When did this agreement begin?',
  agreementEnd: 'When is the agreement scheduled to end?',
  nextPayment: 'When is the next instalment due?',
  quoteExpiry: 'When does the lender’s settlement quote expire?',
  released: 'When did the lender release this asset as security?',
  settled: 'When did the lender confirm the agreement was paid off?',
};
