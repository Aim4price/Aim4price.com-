import { getDesktopScope } from '../../../lib/desktop-workspace';
import { resolveOwnerWorkspaceContext, getWorkspaceAssetIds } from '../../../lib/owner-workspace-access';
import { teamDocuments, requireTeamAsset, lockTeamScope, auditTeam } from '../../../lib/team-access';
import { NextRequest, NextResponse } from 'next/server';
import { getAssetRegisterAccountAccess } from '../../../lib/asset-register-account-access';
import {
  createAccountDocument,
  getAccountDocumentSummary,
  isAccountDocumentCategory,
  listAccountDocumentAssetOptions,
  listAccountDocuments,
  removeUnusedAccountDocumentUpload,
  type AccountDocumentInput,
} from '../../../lib/account-documents';
import {
  getAccountDocumentTypeCategory,
  isAccountDocumentType,
} from '../../../lib/account-document-taxonomy';
import {
  MAX_DOCUMENT_VAULT_UPLOAD_BYTES,
  createAssetRegisterUpload,
  isAllowedAssetRegisterDocument,
} from '../../../lib/asset-register-uploads';
import { getServerSession } from '../../../lib/auth-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function unauthorized() {
  return NextResponse.json({ ok: false, error: 'You must be signed in.' }, { status: 401 });
}

async function requireAssetRegisterUser(request: Request) {
  const team = await getDesktopScope(new URL(request.url).searchParams.get('desktopMembershipId') || undefined);
  if (team) {
    const resolved = await resolveOwnerWorkspaceContext(request);
    if (!resolved.ok) return resolved;
    return {ok:true as const,userId:team.grant.ownerId,team,workspace:resolved.context};
  }
  const session = await getServerSession({ allowDealerApp: true, allowBusinessWorkspace: true });
  if (!session?.user?.id) return { ok: false as const, response: unauthorized() };

  const registerAccess = await getAssetRegisterAccountAccess(session);
  if (!registerAccess) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: 'Your account does not have Document Vault access.' },
        { status: 403 },
      ),
    };
  }

  return { ok: true as const, userId: session.user.id, metered: registerAccess.profile.meteredBusiness, team:undefined, workspace:undefined };
}

function isFile(value: FormDataEntryValue | null): value is File {
  return Boolean(value) && typeof value !== 'string';
}

function parseAssetIds(value: FormDataEntryValue | null): string[] {
  if (typeof value !== 'string' || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry ?? '').trim()).filter(Boolean) : [];
  } catch {
    throw new Error('DOCUMENT_ASSET_LIST_INVALID');
  }
}

function errorResponse(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : '';

  if (message === 'Your monthly Business credits have been used.') return NextResponse.json({ ok:false,error:message },{ status:402 });
  if (message === 'DOCUMENT_PREVIOUSLY_REMOVED') {
    return NextResponse.json({ok:false,error:'This document was already uploaded and removed. Select it again to upload a new copy.'},{status:409});
  }
  if (message === 'DOCUMENT_ASSET_NOT_FOUND') {
    return NextResponse.json({ ok: false, error: 'One of the selected assets could not be found.' }, { status: 404 });
  }
  if (message === 'DOCUMENT_ASSET_LIST_INVALID') {
    return NextResponse.json({ ok: false, error: 'The linked asset selection is invalid.' }, { status: 400 });
  }
  if (message === 'DOCUMENT_EXPIRY_INVALID') {
    return NextResponse.json({ ok: false, error: 'Enter a valid expiry date.' }, { status: 400 });
  }
  if (message === 'DOCUMENT_CATEGORY_INVALID') {
    return NextResponse.json({ ok: false, error: 'Choose a valid document category.' }, { status: 400 });
  }
  if (message === 'DOCUMENT_TYPE_REQUIRED') {
    return NextResponse.json({ ok: false, error: 'Choose the document type before uploading.' }, { status: 400 });
  }
  if (message === 'DOCUMENT_TYPE_INVALID') {
    return NextResponse.json({ ok: false, error: 'Choose a valid document type.' }, { status: 400 });
  }
  if (message === 'DOCUMENT_DESCRIPTION_REQUIRED') {
    return NextResponse.json(
      { ok: false, error: 'Describe the document in Notes when choosing Other document.' },
      { status: 400 },
    );
  }
  if (message === 'DOCUMENT_INPUT_INVALID') {
    return NextResponse.json({ ok: false, error: 'The document details are incomplete.' }, { status: 400 });
  }

  return NextResponse.json(
    { ok: false, error: fallback },
    { status: 500 },
  );
}

export async function GET(request: NextRequest) {
  const owner = await requireAssetRegisterUser(request);
  if (!owner.ok) return owner.response;

  try {
    if (owner.team && owner.workspace) {
      const ids = (await getWorkspaceAssetIds(owner.workspace))!;
      const assetId = request.nextUrl.searchParams.get('assetId') || '';
      const documents = (await teamDocuments(owner.team)).filter(doc => !assetId || doc.assetLinks.some(asset => asset.id === assetId));
      const assets = (await listAccountDocumentAssetOptions(owner.userId)).filter(asset => ids.has(asset.id)).map(asset => ({...asset,currentValue:owner.team!.grant.permissions.viewValues ? asset.currentValue : 0}));
      const summary = {totalDocuments:documents.length,linkedDocuments:documents.length,storageBytes:documents.reduce((sum,doc)=>sum+doc.byteSize,0),expiringSoon:documents.filter(doc=>doc.expiryDate && Date.parse(doc.expiryDate)<=Date.now()+30*86400000).length};
      return NextResponse.json({ok:true,documents,assets,summary,selectedAsset:assets.find(asset=>asset.id===assetId)||null},{headers:{'Cache-Control':'private, no-store'}});
    }
    const includeDeleted = request.nextUrl.searchParams.get('view') === 'recycle-bin';
    const assetId = String(request.nextUrl.searchParams.get('assetId') ?? '').trim().slice(0, 120);
    const [documents, summary, assets] = await Promise.all([
      listAccountDocuments(owner.userId, { includeDeleted, assetId }),
      getAccountDocumentSummary(owner.userId),
      listAccountDocumentAssetOptions(owner.userId),
    ]);
    const selectedAsset = assetId ? assets.find((asset) => asset.id === assetId) ?? null : null;

    return NextResponse.json({ ok: true, documents, summary, assets, selectedAsset });
  } catch (error) {
    console.error('Aim4price Document Vault GET failed.', error);
    return errorResponse(error, 'The Document Vault could not be loaded.');
  }
}

export async function POST(request: NextRequest) {
  const owner = await requireAssetRegisterUser(request);
  if (!owner.ok) return owner.response;

  let savedUploadId = '';

  try {
    const formData = await request.formData();
    const requestId = formData.get('requestId');
    if (requestId !== null && (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))) {
      return NextResponse.json({ok:false,error:'Reopen the document upload and try again.'},{status:400});
    }
    const fileEntry = formData.get('file');
    if (!isFile(fileEntry)) {
      return NextResponse.json({ ok: false, error: 'Select a document to upload.' }, { status: 400 });
    }
    if (!fileEntry.size) {
      return NextResponse.json({ ok: false, error: 'The selected document is empty.' }, { status: 400 });
    }
    if (!isAllowedAssetRegisterDocument(fileEntry)) {
      return NextResponse.json(
        { ok: false, error: 'Upload a PDF, Word, Excel, CSV, TXT, JPG, PNG or WEBP file.' },
        { status: 400 },
      );
    }
    if (fileEntry.size > MAX_DOCUMENT_VAULT_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: `Documents must be ${Math.round(MAX_DOCUMENT_VAULT_UPLOAD_BYTES / (1024 * 1024))} MB or smaller.`,
        },
        { status: 400 },
      );
    }
    const assetIds = parseAssetIds(formData.get('assetIds'));
    if (owner.team) {
      if (!assetIds.length) return NextResponse.json({ok:false,error:'Choose at least one accessible asset.'},{status:400});
      for (const id of assetIds) await requireTeamAsset(owner.team,id);
    }
    const documentTypeEntry = formData.get('documentType');
    const hasDocumentType = typeof documentTypeEntry === 'string' && Boolean(documentTypeEntry.trim());
    if (assetIds.length && !hasDocumentType) {
      return NextResponse.json({ ok: false, error: 'Choose the document type before uploading.' }, { status: 400 });
    }
    if (hasDocumentType && !isAccountDocumentType(documentTypeEntry)) {
      return NextResponse.json({ ok: false, error: 'Choose a valid document type.' }, { status: 400 });
    }
    const notesEntry = formData.get('notes');
    if (documentTypeEntry === 'other' && (typeof notesEntry !== 'string' || !notesEntry.trim())) {
      return NextResponse.json(
        { ok: false, error: 'Describe the document in Notes when choosing Other document.' },
        { status: 400 },
      );
    }

    const categoryEntry = getAccountDocumentTypeCategory(documentTypeEntry) ?? formData.get('category');
    if (!isAccountDocumentCategory(categoryEntry)) {
      return NextResponse.json({ ok: false, error: 'Choose a valid document category.' }, { status: 400 });
    }

    const input: AccountDocumentInput = {
      title: formData.get('title'),
      category: categoryEntry,
      documentType: documentTypeEntry,
      notes: notesEntry,
      expiryDate: formData.get('expiryDate'),
      assetIds,
    };
    const upload = await createAssetRegisterUpload({
      userId: owner.userId,
      file: fileEntry,
      category: 'account-document',
    });
    savedUploadId = upload.id;
    const document = await createAccountDocument(owner.userId, {
      ...input,
      requestKey: requestId ? JSON.stringify([owner.team?.actor.id ?? owner.userId, requestId]) : undefined,
      uploadId: upload.id,
      fileName: upload.fileName,
      contentType: upload.contentType,
      byteSize: upload.byteSize,
    }, owner.team ? {
      before: async client => { for (const id of [...assetIds].sort()) await lockTeamScope(client,owner.team!,id,'uploadDocuments'); },
      after: async (client,documentId) => { await auditTeam(client,owner.team!.actor,owner.team!.grant,'Document uploaded',assetIds[0],{documentId}); },
    } : owner.metered ? {
      after: async (client,id) => { await (await import('../../../lib/business-credits')).spendBusinessCredit(client,owner.userId,'Uploaded a document','vault-upload:'+id); },
    } : undefined);
    savedUploadId = '';
    if (owner.team) return NextResponse.json({ok:true,message:'Document uploaded. Its viewing access is controlled by the account holder.'},{status:201});
    const summary = await getAccountDocumentSummary(owner.userId).catch((summaryError) => {
      console.error('Aim4price Document Vault summary refresh failed after upload.', summaryError);
      return undefined;
    });

    return NextResponse.json({ ok: true, document, summary }, { status: 201 });
  } catch (error) {
    if (savedUploadId) {
      try {
        await removeUnusedAccountDocumentUpload(owner.userId, savedUploadId);
      } catch (cleanupError) {
        console.error('Aim4price Document Vault orphan upload cleanup failed.', cleanupError);
      }
    }

    console.error('Aim4price Document Vault POST failed.', error);
    return errorResponse(error, 'The document could not be saved.');
  }
}
