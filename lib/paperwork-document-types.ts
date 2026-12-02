import {ACCOUNT_DOCUMENT_TYPES, getAccountDocumentTypeCategory} from './account-document-taxonomy';
import {documentForAudience, type Audience, type PaperworkSection} from './register-paperwork';

const audiences: Record<PaperworkSection,Audience> = {
  finance:'Financier', insurance:'Insurer', license:'Licence renewal partner', accounting:'Accountant',
};

export function paperworkDocumentMatches(section:PaperworkSection, document:{category?:string;documentType?:string|null}) {
  const type = document.documentType || null;
  return documentForAudience(audiences[section],document.category || getAccountDocumentTypeCategory(type) || '',type);
}

export function paperworkDocumentTypes(section:PaperworkSection, includePurchaseInvoice=true) {
  return ACCOUNT_DOCUMENT_TYPES.filter(type=>type.scope!=='general' && (includePurchaseInvoice || type.value!=='invoice-proof-of-purchase') &&
    paperworkDocumentMatches(section,{category:type.category,documentType:type.value})).map(type=>type.value);
}
