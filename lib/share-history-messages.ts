import type {getServerSession} from './auth-session';
import {getDb} from './db';
import {ensureGuestLeadSchema} from './guest-lead-schema';
import {ensureSharingFoundation} from './sharing-foundation';
import {ensureReceivedGrantSchema,latestGrants,receivedGrants} from './received-grants';

type Session = NonNullable<Awaited<ReturnType<typeof getServerSession>>>;
type Participant = {account_id:string|null; person:string; business:string; last_opened_at:Date|null; can_message:boolean};

export async function recordShareOpening(tokens:string[], session:Session|null) {
  if (!tokens.length) return;
  const staff = session && ('dealerApp' in session ? session.dealerApp : 'ownerApp' in session ? session.ownerApp : null);
  const viewerKey = staff ? ('staffId' in staff ? 'dealer:'+staff.staffId : 'owner:'+staff.ownerAppUserId)
    : session ? 'account:'+session.user.id : 'guest';
  await getDb().query(`INSERT INTO asset_share_openings(token,viewer_key,account_id,person)
    SELECT token,$2,$3,$4 FROM asset_share_links WHERE token=ANY($1::text[]) AND revoked_at IS NULL
      AND user_id IS DISTINCT FROM $3 AND ($3::text IS NULL OR NOT ($3=ANY(removed_recipient_ids)))
    ON CONFLICT(token,viewer_key) DO UPDATE SET last_opened_at=excluded.last_opened_at,person=excluded.person`,
    [tokens,viewerKey,session?.user.id ?? null,staff?.displayName || session?.user.name || '']);
}

// Historical opens were recorded once per session, before per-person last-open times existed.
const participantsSql = `WITH link AS (
  SELECT * FROM asset_share_links WHERE token=$1 AND user_id=$2 AND history_deleted_at IS NULL
), people AS (
  SELECT o.account_id,o.person,o.last_opened_at FROM asset_share_openings o JOIN link l USING(token)
  UNION ALL
  SELECT e.account_id,'' AS person,max(e.created_at) FROM sharing_usage_events e JOIN link l USING(token)
    WHERE e.metric='enquiry_opened' AND e.account_id<>l.user_id
      AND NOT EXISTS (SELECT 1 FROM asset_share_openings o WHERE o.token=l.token AND o.account_id=e.account_id)
    GROUP BY e.account_id
  UNION ALL
  SELECT u.id,'',NULL::timestamptz FROM link l JOIN "user" u ON u.id=l.lead_details->>'recipientUserId'
    WHERE NOT EXISTS(SELECT 1 FROM asset_share_openings o WHERE o.token=l.token AND o.account_id=u.id)
      AND NOT EXISTS(SELECT 1 FROM sharing_usage_events e WHERE e.token=l.token AND e.metric='enquiry_opened' AND e.account_id=u.id)
)
SELECT c.account_id,coalesce(nullif(c.person,''),nullif(u.name,''),u.email,'Guest opening') AS person,
  coalesce(nullif(p.business_name,''),nullif(p.display_name,''),u.email,'') AS business,c.last_opened_at,
  (u.id IS NOT NULL AND l.revoked_at IS NULL AND u.id<>l.user_id AND NOT(u.id=ANY(l.removed_recipient_ids))
    AND (coalesce(l.lead_details->>'recipientUserId','')='' OR l.lead_details->>'recipientUserId'=u.id)
    AND (coalesce(l.lead_details->>'recipientEmail','')='' OR lower(l.lead_details->>'recipientEmail')=lower(u.email))) AS can_message
FROM people c CROSS JOIN link l LEFT JOIN "user" u ON u.id=c.account_id
LEFT JOIN account_profiles p ON p.user_id=c.account_id ORDER BY c.last_opened_at DESC NULLS LAST,person`;

export async function shareAudience(owner:string,token:string) {
  await Promise.all([ensureGuestLeadSchema(),ensureSharingFoundation()]);
  const db=getDb();
  const link=await db.query('SELECT 1 FROM asset_share_links WHERE token=$1 AND user_id=$2 AND history_deleted_at IS NULL',[token,owner]);
  if (!link.rowCount) return null;
  const {rows}=await db.query<Participant>(participantsSql,[token,owner]);
  return rows;
}

export async function sendShareMessage(owner:string,token:string,recipient:string,id:string,body:string) {
  await ensureReceivedGrantSchema();
  const db=await getDb().connect();
  try {
    await db.query('BEGIN');
    const link=await db.query('SELECT token FROM asset_share_links WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL AND history_deleted_at IS NULL FOR UPDATE',[token,owner]);
    if (!link.rowCount) throw Error('This share is unavailable.');
    const people=await db.query<Participant>(participantsSql,[token,owner]);
    if (!people.rows.some(p=>p.account_id===recipient && p.can_message)) throw Error('Choose a recipient with access to this share.');
    const account=(await db.query<{id:string;email:string}>('SELECT id,email FROM "user" WHERE id=$1',[recipient])).rows[0];
    const current=latestGrants(await receivedGrants(account,owner,undefined,undefined,db));
    if (![...current.values()].some(grant=>grant.source===token && grant.enabled)) throw Error('This account no longer has assets through this share.');
    const saved=await db.query(`INSERT INTO asset_share_messages(id,token,recipient_id,body) VALUES($1,$2,$3,$4)
      ON CONFLICT(id) DO NOTHING RETURNING id`,[id,token,recipient,body]);
    if (!saved.rowCount && !(await db.query('SELECT 1 FROM asset_share_messages WHERE id=$1 AND token=$2 AND recipient_id=$3 AND body=$4',[id,token,recipient,body])).rowCount)
      throw Error('This message changed. Reopen the composer and try again.');
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
