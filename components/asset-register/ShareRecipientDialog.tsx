'use client';

import { dealerOrSupplier } from '../../lib/asset-partner-labels';
import type { Audience } from '../../lib/register-paperwork';
import register from '../../app/asset-register/page.module.css';
import AssetDetailIcon from './AssetDetailIcon';
import InsideShareDialog from './InsideShareDialog';
import { renderQuoteOptionIcon, type AssetLeadType } from './ShareRecipientIcons';

type Recipient = Exclude<Audience, 'Owner'>;
type Choice = {
  category: AssetLeadType;
  recipient: Recipient | null;
  title: string;
  description: string;
};

const categories: Choice[] = [
  { category: 'finance', recipient: null, title: 'Finance & accounting', description: 'Accountant, financier or bank' },
  { category: 'insurance', recipient: 'Insurer', title: 'Insurance', description: 'Insurer or broker' },
  { category: 'replacement_quote', recipient: 'Dealer', ...dealerOrSupplier },
  { category: 'license_renewal', recipient: 'Licence renewal partner', title: 'Licence renewal', description: 'Share with a licence renewal partner' },
];

const financeRoles: Choice[] = [
  { category: 'finance', recipient: 'Financier', title: 'Financier', description: 'Bank or finance provider' },
  { category: 'finance', recipient: 'Accountant', title: 'Accountant', description: 'Accountant or accounting practice' },
];

type Props = {
  titleId: string;
  title?: string;
  subject?: string;
  financeStep: boolean;
  onFinance: () => void;
  onSelect: (recipient: Recipient, category: AssetLeadType) => void;
  onClose: () => void;
};

export default function ShareRecipientDialog({ titleId, title, subject, financeStep, onFinance, onSelect, onClose }: Props) {
  return <InsideShareDialog key={financeStep ? 'finance' : 'categories'} titleId={titleId} title={title} subject={subject}
    onClose={onClose} closeLabel={financeStep ? 'Back to recipient categories' : 'Back to share options'}
    options={(financeStep ? financeRoles : categories).map(({ category, recipient, title, description }) => ({
      id: recipient ?? category,
      tone: category,
      title,
      description,
      icon: recipient === 'Accountant' ? <AssetDetailIcon kind="calculator" /> : renderQuoteOptionIcon(category, register.buttonIcon),
      onSelect: () => recipient ? onSelect(recipient, category) : onFinance(),
    }))} />;
}
