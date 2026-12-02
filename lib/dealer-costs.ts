import { ensureSharingFoundation, recordSharingUsage } from './sharing-foundation';
import { getAssetRegisterItemsByRefs } from './asset-register-db';
import { ensureDealerMaintenanceTrackerTables } from './dealer-maintenance-tracker';
import { getDb } from './db';
import {
  calculateMyInvoiceSummary,
  createMyInvoice,
  ensureMyInvoiceTables,
  getMyInvoiceById,
  listMyInvoices,
  mapMyInvoiceAssetOption,
  requestDealerMyInvoiceDeletion,
  updateMyInvoice,
  type MyInvoiceActorContext,
  type MyInvoiceAssetOption,
  type MyInvoiceDraftInput,
  type MyInvoiceListFilters,
  type MyInvoiceRecord,
  type MyInvoiceSummary,
} from './my-invoices';
import { ensurePartnerAccessTables } from './partner-access';

export type DealerCostActor = {
  dealerUserId: string;
  dealerStaffId: string;
  displayName: string;
  supplierName: string;
};

export type DealerCostAssetOption = MyInvoiceAssetOption & {
  ownerUserId: string;
  ownerName: string;
  canAddCosts: boolean;
};

export type DealerCostsData = {
  assets: DealerCostAssetOption[];
  invoices: MyInvoiceRecord[];
  summary: MyInvoiceSummary;
};

export type DealerCostOwnerAction = 'store' | 'delete';
export type DealerCostOwnerDecision = 'approve' | 'decline' | 'keep' | 'delete';

type DealerCostAssetRef = {
  owner_user_id: string;
  asset_register_item_id: string;
  owner_name: string | null;
  can_add_costs: boolean;
};

type DealerCostInvoiceRef = {
  owner_user_id: string;
  asset_register_item_id: string;
};

function asText(value: unknown): string {
  return String(value ?? '').trim();
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function actorContext(actor: DealerCostActor): MyInvoiceActorContext {
  return {
    dealerUserId: actor.dealerUserId,
    dealerStaffId: actor.dealerStaffId || null,
    displayName: actor.displayName,
  };
}

async function ensureDealerCostDependencies(): Promise<void> {
  await Promise.all([
    ensureMyInvoiceTables(),
    ensurePartnerAccessTables(),
    ensureDealerMaintenanceTrackerTables(),
  ]);
}

async function listDealerCostAssetRefs(
  dealerUserId: string,
  assetId?: string | null,
): Promise<DealerCostAssetRef[]> {
  await ensureDealerCostDependencies();

  const values: unknown[] = [dealerUserId];
  const assetClause = asText(assetId)
    ? `and shared.asset_register_item_id = $2::uuid`
    : '';
  if (assetClause) values.push(asText(assetId));

  const result = await getDb().query<DealerCostAssetRef>(
    `
      with shared_assets as (
        select lead.owner_user_id, lead.asset_register_item_id
        from public.asset_leads lead
        where lead.partner_user_id = $1 and lead.included_sections_json->>'recipientRemovedAt' is null

        union

        select access.owner_user_id, access.asset_register_item_id
        from public.dealer_maintenance_access access
        where access.dealer_user_id = $1
          and access.is_active = true
      )
      select distinct
        shared.owner_user_id,
        shared.asset_register_item_id::text,
        coalesce(
          nullif(owner.business_name, ''),
          nullif(owner.display_name, ''),
          nullif(owner_user.name, ''),
          'Asset owner'
        ) as owner_name,
        exists (
          select 1 from public.dealer_maintenance_access cost_access
          where cost_access.owner_user_id = shared.owner_user_id
            and cost_access.dealer_user_id = $1
            and cost_access.asset_register_item_id = shared.asset_register_item_id
            and cost_access.is_active = true
            and cost_access.can_add_costs = true
        ) as can_add_costs
      from shared_assets shared
      inner join public.asset_register_items asset
        on asset.id = shared.asset_register_item_id
       and asset.user_id = shared.owner_user_id
      left join public.account_profiles owner
        on owner.user_id = shared.owner_user_id
      left join public."user" owner_user
        on owner_user.id = shared.owner_user_id
      where true
        ${assetClause}
      order by owner_name asc, shared.asset_register_item_id::text asc
    `,
    values,
  );

  return result.rows;
}

export async function listDealerCostAssets(dealerUserId: string): Promise<DealerCostAssetOption[]> {
  const refs = await listDealerCostAssetRefs(dealerUserId);
  const assetRows = await getAssetRegisterItemsByRefs(
    refs.map((ref) => ({
      userId: ref.owner_user_id,
      assetId: ref.asset_register_item_id,
    })),
  );
  const assetsByRef = new Map(
    assetRows.map((asset) => [`${asset.userId}:${asset.id}`, asset]),
  );
  const assets = refs.map((ref) => {
    const asset = assetsByRef.get(`${ref.owner_user_id}:${ref.asset_register_item_id}`);
    if (!asset) return null;

    return {
      ...mapMyInvoiceAssetOption(asset),
      ownerUserId: ref.owner_user_id,
      ownerName: asText(ref.owner_name) || 'Asset owner',
      canAddCosts: ref.can_add_costs === true,
    } satisfies DealerCostAssetOption;
  });

  return assets
    .filter((asset): asset is DealerCostAssetOption => Boolean(asset))
    .sort((left, right) => (
      left.ownerName.localeCompare(right.ownerName)
      || left.title.localeCompare(right.title)
    ));
}

export async function getDealerCostAssetAccess(
  dealerUserId: string,
  assetId: string,
): Promise<DealerCostAssetRef | null> {
  const refs = await listDealerCostAssetRefs(dealerUserId, assetId);
  const ref = refs[0];
  if (!ref) return null;
  const grant = await getDb().query(`SELECT id FROM dealer_maintenance_access WHERE owner_user_id=$1 AND dealer_user_id=$2 AND asset_register_item_id=$3::uuid AND is_active=true AND can_add_costs=true`,[ref.owner_user_id,dealerUserId,assetId]);
  return grant.rows.length ? ref : null;
}

export async function listDealerCostsData(
  dealerUserId: string,
  filters: MyInvoiceListFilters = {},
): Promise<DealerCostsData> {
  const assets = await listDealerCostAssets(dealerUserId);
  const ownerUserId = asText(filters.ownerUserId);
  const scopedAssets = assets.filter((asset) => !ownerUserId || asset.ownerUserId === ownerUserId);
  const allowedAssetIds = new Set(scopedAssets.map((asset) => asset.id));

  if (filters.assetId && !allowedAssetIds.has(filters.assetId)) {
    return { assets, invoices: [], summary: calculateMyInvoiceSummary([]) };
  }

  const ownerUserIds = Array.from(new Set(
    scopedAssets
      .filter((asset) => !filters.assetId || asset.id === filters.assetId)
      .map((asset) => asset.ownerUserId),
  ));

  const invoiceGroups = await Promise.all(
    ownerUserIds.map((ownerUserId) => listMyInvoices(ownerUserId, {
      ...filters,
      createdByDealerUserId: dealerUserId,
    })),
  );
  const invoices = invoiceGroups
    .flat()
    .filter((invoice) => (
      allowedAssetIds.has(invoice.assetId)
      && invoice.source !== 'fuel_slip'
      && invoice.dealerDeletionStatus === 'active'
    ))
    .sort((left, right) => {
      const leftTime = Date.parse(left.invoiceDate || left.createdAtIso) || 0;
      const rightTime = Date.parse(right.invoiceDate || right.createdAtIso) || 0;
      return rightTime - leftTime;
    });

  return {
    assets,
    invoices,
    summary: calculateMyInvoiceSummary(invoices),
  };
}

function withDefaultSupplier(input: MyInvoiceDraftInput, supplierName: string): MyInvoiceDraftInput {
  return asText(input.supplierName)
    ? input
    : { ...input, supplierName };
}

function assertDealerCostSourceAllowed(input: MyInvoiceDraftInput): void {
  const source = asText(input.source).toLowerCase().replace(/-/g, '_');
  if (source === 'fuel_slip') {
    throw new Error('DEALER_FUEL_COST_NOT_ALLOWED');
  }
}

export async function createDealerCost(
  actor: DealerCostActor,
  input: MyInvoiceDraftInput,
) {
  assertDealerCostSourceAllowed(input);
  const assetId = asText(input.assetId);
  const access = assetId ? await getDealerCostAssetAccess(actor.dealerUserId, assetId) : null;
  if (!access) throw new Error('DEALER_COST_ASSET_FORBIDDEN');

  await ensureSharingFoundation();
  return createMyInvoice(
    access.owner_user_id,
    withDefaultSupplier(input, actor.supplierName),
    {...actorContext(actor),ownerApproved:true},
    {
      before:async client=>{
        const grant=await client.query(`SELECT a.id FROM dealer_maintenance_access a JOIN asset_register_items asset ON asset.id=a.asset_register_item_id AND asset.user_id=a.owner_user_id WHERE a.owner_user_id=$1 AND a.dealer_user_id=$2 AND a.asset_register_item_id=$3::uuid AND a.is_active=true AND a.can_add_costs=true FOR SHARE OF a,asset`,[access.owner_user_id,actor.dealerUserId,assetId]);
        if(!grant.rows.length)throw new Error('DEALER_COST_ASSET_FORBIDDEN');
      },
      after:async (client,invoiceId)=>{await recordSharingUsage({accountId:actor.dealerUserId,actorId:actor.dealerUserId,assetId,metric:'contribution',eventKey:`cost:${invoiceId}`},client);},
    },
  );
}

async function getDealerCostInvoiceRef(
  dealerUserId: string,
  invoiceId: string,
): Promise<DealerCostInvoiceRef | null> {
  await ensureMyInvoiceTables();
  const result = await getDb().query<DealerCostInvoiceRef>(
    `
      select
        user_id as owner_user_id,
        asset_register_item_id::text
      from public.asset_invoices
      where id = $1::uuid
        and created_by_dealer_user_id = $2
        and dealer_deletion_status = 'active'
      limit 1
    `,
    [invoiceId, dealerUserId],
  );
  return result.rows[0] ?? null;
}

export async function updateDealerCost(
  actor: DealerCostActor,
  invoiceId: string,
  input: MyInvoiceDraftInput,
) {
  assertDealerCostSourceAllowed(input);
  const existing = await getDealerCostInvoiceRef(actor.dealerUserId, invoiceId);
  if (!existing) throw new Error('INVOICE_NOT_FOUND');

  const assetId = asText(input.assetId) || existing.asset_register_item_id;
  const access = await getDealerCostAssetAccess(actor.dealerUserId, assetId);
  if (!access || access.owner_user_id !== existing.owner_user_id) {
    throw new Error('DEALER_COST_ASSET_FORBIDDEN');
  }

  return updateMyInvoice(
    existing.owner_user_id,
    invoiceId,
    withDefaultSupplier({ ...input, assetId }, actor.supplierName),
    actorContext(actor),
  );
}

export async function deleteDealerCost(
  actor: DealerCostActor,
  invoiceId: string,
): Promise<boolean> {
  const existing = await getDealerCostInvoiceRef(actor.dealerUserId, invoiceId);
  if (!existing) return false;

  const access = await getDealerCostAssetAccess(actor.dealerUserId, existing.asset_register_item_id);
  if (!access || access.owner_user_id !== existing.owner_user_id) {
    throw new Error('DEALER_COST_ASSET_FORBIDDEN');
  }

  return requestDealerMyInvoiceDeletion(existing.owner_user_id, invoiceId, actor.dealerUserId);
}

export async function listPendingOwnerDealerCosts(
  ownerUserId: string,
): Promise<MyInvoiceRecord[]> {
  return listMyInvoices(ownerUserId, {
    ownerStorageStatus: 'pending',
    dealerDeletionStatus: 'active',
  });
}

export async function listPendingOwnerDealerCostDeletions(
  ownerUserId: string,
): Promise<MyInvoiceRecord[]> {
  return listMyInvoices(ownerUserId, { dealerDeletionStatus: 'pending' });
}

export async function getPendingOwnerDealerCost(
  ownerUserId: string,
  invoiceId: string,
): Promise<MyInvoiceRecord | null> {
  if (!UUID_PATTERN.test(asText(invoiceId))) return null;
  return getMyInvoiceById(ownerUserId, invoiceId, {
    ownerStorageStatus: 'pending',
    dealerDeletionStatus: 'active',
  });
}

export async function getPendingOwnerDealerCostDeletion(
  ownerUserId: string,
  invoiceId: string,
): Promise<MyInvoiceRecord | null> {
  if (!UUID_PATTERN.test(asText(invoiceId))) return null;
  return getMyInvoiceById(ownerUserId, invoiceId, { dealerDeletionStatus: 'pending' });
}

export async function getOwnerDealerCostDecision(
  ownerUserId: string,
  invoiceId: string,
): Promise<{ action: DealerCostOwnerAction; invoice: MyInvoiceRecord } | null> {
  const deletionInvoice = await getPendingOwnerDealerCostDeletion(ownerUserId, invoiceId);
  if (deletionInvoice) return { action: 'delete', invoice: deletionInvoice };

  const storageInvoice = await getPendingOwnerDealerCost(ownerUserId, invoiceId);
  return storageInvoice ? { action: 'store', invoice: storageInvoice } : null;
}

export async function resolveDealerCostOwnerDecision(input: {
  ownerUserId: string;
  invoiceId: string;
  decision: 'approve' | 'decline';
}): Promise<'approved' | 'declined'> {
  await ensureMyInvoiceTables();
  if (!UUID_PATTERN.test(asText(input.invoiceId))) {
    throw new Error('DEALER_COST_DECISION_NOT_FOUND');
  }

  const nextStatus = input.decision === 'approve' ? 'approved' : 'declined';
  const result = await getDb().query<{ owner_storage_status: string }>(
    `
      update public.asset_invoices
      set
        owner_storage_status = $3,
        owner_storage_decided_at = now(),
        updated_at = now()
      where id = $1::uuid
        and user_id = $2
        and created_by_dealer_user_id is not null
        and owner_storage_status = 'pending'
        and dealer_deletion_status = 'active'
      returning owner_storage_status
    `,
    [input.invoiceId, input.ownerUserId, nextStatus],
  );

  if (!result.rows[0]) {
    const existing = await getDb().query<{ owner_storage_status: string }>(
      `
        select owner_storage_status
        from public.asset_invoices
        where id = $1::uuid
          and user_id = $2
          and created_by_dealer_user_id is not null
        limit 1
      `,
      [input.invoiceId, input.ownerUserId],
    );
    if (existing.rows[0]) throw new Error('DEALER_COST_DECISION_ALREADY_RESOLVED');
    throw new Error('DEALER_COST_DECISION_NOT_FOUND');
  }

  return nextStatus;
}

export async function resolveDealerCostDeletionDecision(input: {
  ownerUserId: string;
  invoiceId: string;
  decision: 'keep' | 'delete';
}): Promise<'kept' | 'deleted'> {
  await ensureMyInvoiceTables();
  if (!UUID_PATTERN.test(asText(input.invoiceId))) {
    throw new Error('DEALER_COST_DELETION_NOT_FOUND');
  }

  if (input.decision === 'keep') {
    const kept = await getDb().query<{ id: string }>(
      `
        update public.asset_invoices
        set
          dealer_deletion_status = 'kept',
          owner_storage_status = 'approved',
          owner_storage_decided_at = now(),
          updated_at = now()
        where id = $1::uuid
          and user_id = $2
          and created_by_dealer_user_id is not null
          and dealer_deletion_status = 'pending'
        returning id::text
      `,
      [input.invoiceId, input.ownerUserId],
    );
    if (kept.rows[0]) return 'kept';
  } else {
    const deleted = await getDb().query<{ id: string }>(
      `
        delete from public.asset_invoices
        where id = $1::uuid
          and user_id = $2
          and created_by_dealer_user_id is not null
          and dealer_deletion_status = 'pending'
        returning id::text
      `,
      [input.invoiceId, input.ownerUserId],
    );
    if (deleted.rows[0]) return 'deleted';
  }

  const existing = await getDb().query<{ dealer_deletion_status: string }>(
    `
      select dealer_deletion_status
      from public.asset_invoices
      where id = $1::uuid
        and user_id = $2
        and created_by_dealer_user_id is not null
      limit 1
    `,
    [input.invoiceId, input.ownerUserId],
  );
  if (existing.rows[0]) throw new Error('DEALER_COST_DELETION_ALREADY_RESOLVED');
  throw new Error('DEALER_COST_DELETION_NOT_FOUND');
}
