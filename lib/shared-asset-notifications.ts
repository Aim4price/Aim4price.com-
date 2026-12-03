import {createHash} from 'node:crypto';
import {getDb} from './db';
import type {HeaderNotificationItem} from './notifications';
import type {ShareViewer} from './received-grants';
import {receivedLinkSources} from './received-register';

type SentShare = {source:string; recipient:string|null; targeted:boolean; created_at:Date};
type ShareMessage = {id:string; token:string; direction:'incoming'|'outgoing'|'reply'; created_at:Date};

const sentSharesSql = `
  SELECT token AS source, lead_details->>'recipientName' AS recipient,
    coalesce(nullif(lead_details->>'recipientUserId',''), nullif(lead_details->>'recipientEmail','')) IS NOT NULL AS targeted,
    created_at
  FROM asset_share_links
  WHERE user_id=$1 AND history_deleted_at IS NULL AND revoked_at IS NULL
    AND created_at >= now() - interval '45 days'
  UNION ALL
  SELECT 'lead:' || l.partner_user_id || ':' || coalesce(l.included_sections_json #>> '{assetGroupShare,batchId}', l.id::text),
    max(p.business_name), true, min(l.created_at)
  FROM asset_leads l LEFT JOIN account_profiles p ON p.user_id=l.partner_user_id
  WHERE l.owner_user_id=$1 AND l.created_at >= now() - interval '45 days'
    AND lower(coalesce(l.included_sections_json->>'source','')) NOT IN ('asset_qr_share','qr_dealer_help','scan_share')
  GROUP BY l.partner_user_id, coalesce(l.included_sections_json #>> '{assetGroupShare,batchId}', l.id::text)
  ORDER BY created_at DESC LIMIT 120`;

const messagesSql = `
  SELECT m.id, m.token, CASE WHEN s.user_id=$1 THEN 'outgoing' ELSE 'incoming' END AS direction, m.created_at
  FROM asset_share_messages m JOIN asset_share_links s ON s.token=m.token
  WHERE m.created_at >= now() - interval '45 days' AND s.revoked_at IS NULL
    AND ((s.user_id=$1 AND s.history_deleted_at IS NULL)
      OR (m.recipient_id=$1 AND m.token=ANY($2::text[])))
  UNION ALL
  SELECT n.id, e.token, 'reply', n.created_at
  FROM asset_partner_notes n JOIN sharing_usage_events e ON e.account_id=n.partner_user_id
    AND e.asset_id=n.asset_register_item_id AND e.metric='contribution' AND e.event_key='shared-note:' || n.id::text
  WHERE n.partner_user_id=$1 AND e.token=ANY($2::text[]) AND n.created_at >= now() - interval '45 days'
  ORDER BY created_at DESC LIMIT 120`;

function shareFingerprint(source: string) {
  return createHash('sha256').update(source).digest('hex');
}

export async function resolveNotificationShare(viewer: ShareViewer, fingerprint: string) {
  if (!/^[a-f0-9]{64}$/.test(fingerprint)) return null;
  for (const token of (await receivedLinkSources(viewer)).keys()) {
    if (shareFingerprint(token) === fingerprint) return token;
  }
  return null;
}

function receivedHref(accountType: string, owner: string, token: string) {
  if (accountType === 'business' || accountType === 'dealer') {
    const base = accountType === 'business' ? '/business' : '/leads';
    return base + '?' + new URLSearchParams({sender: owner});
  }
  return '/shared-enquiries?shareId=' + shareFingerprint(token);
}

export async function listSharedAssetNotifications(viewer: ShareViewer, accountType: string): Promise<HeaderNotificationItem[]> {
  const sources = await receivedLinkSources(viewer);
  const db = getDb();
  const owners = [...new Set([...sources.values()].map(grant => grant.owner_id))];
  const [sent, messages, receipts] = await Promise.all([
    db.query<SentShare>(sentSharesSql, [viewer.id]),
    db.query<ShareMessage>(messagesSql, [viewer.id, [...sources.keys()]]),
    owners.length ? db.query<{event_id:string}>(
      `SELECT event_id FROM received_update_reads WHERE account_id=$1 AND owner_id=ANY($2::text[])
        AND (event_id LIKE 'share:%' OR event_id LIKE 'message:%')`, [viewer.id, owners],
    ) : {rows: []},
  ]);
  const seen = new Set(receipts.rows.map(receipt => receipt.event_id));
  const items: HeaderNotificationItem[] = [];
  const cutoff = Date.now() - 45 * 24 * 60 * 60 * 1000;
  for (const [token, grant] of sources) {
    if (new Date(grant.sent_at).getTime() < cutoff) continue;
    const fingerprint = shareFingerprint(token);
    items.push({
      id: `share-received:${fingerprint}`,
      category: 'lead',
      tone: 'info',
      title: 'Assets shared with you',
      body: `${grant.sender} shared assets with you.`,
      href: receivedHref(accountType, grant.owner_id, token),
      createdAtIso: new Date(grant.sent_at).toISOString(),
      readInSource: seen.has('share:' + fingerprint),
    });
  }
  for (const share of sent.rows) {
    const recipient = share.recipient || 'the recipient';
    items.push({
      id: `share-sent:${shareFingerprint(share.source)}`,
      category: 'lead',
      tone: 'success',
      title: share.targeted ? 'Assets sent' : 'Share link created',
      body: share.targeted ? `You shared assets with ${recipient}.` : 'Your asset share link is ready.',
      href: '/asset-register',
      createdAtIso: new Date(share.created_at).toISOString(),
    });
  }
  for (const message of messages.rows) {
    const outgoing = message.direction !== 'incoming';
    const grant = sources.get(message.token);
    if (!grant && message.direction !== 'outgoing') continue;
    items.push({
      id: `share-${message.direction === 'reply' ? 'reply' : 'message'}:${message.id}`,
      category: 'partner_note',
      tone: outgoing ? 'success' : 'info',
      title: outgoing ? 'Message sent' : 'New shared asset message',
      body: outgoing ? 'You sent a message about shared assets.' : `${grant?.sender} sent you a message.`,
      href: grant ? receivedHref(accountType, grant.owner_id, message.token) : '/asset-register',
      createdAtIso: new Date(message.created_at).toISOString(),
      readInSource: !outgoing && seen.has('message:' + message.id),
    });
  }
  return items;
}
