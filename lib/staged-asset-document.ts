import type { AccountDocumentCategory, AccountDocumentType } from './account-document-taxonomy';

export type StagedAssetDocument = {
  file: File;
  title: string;
  category: AccountDocumentCategory;
  documentType: AccountDocumentType;
  notes: string;
  expiryDate: string;
  requestId: string;
};

export function stagedDocumentFormData(document: StagedAssetDocument, assetId: string | string[]) {
  const form = new FormData();
  const {file, requestId, title, category, documentType, notes, expiryDate} = document;
  form.set('file', file);
  for (const [key,value] of Object.entries({requestId, title, category, documentType, notes, expiryDate})) {
    form.set(key, value);
  }
  const ids = typeof assetId === 'string' ? [assetId] : assetId;
  form.set('assetIds', JSON.stringify(ids));
  if (ids.length === 1) form.set('assetId', ids[0]);
  return form;
}
