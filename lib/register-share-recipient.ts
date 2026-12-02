import { getDb } from './db';
import { accountAudience } from './register-paperwork';

// An account-owned listing takes precedence over its older profile listing, including when hidden.
export const internalDirectoryProfiles = `
  SELECT p.user_id, p.account_type, p.account_subtype, p.account_status,
    p.display_name, coalesce(b.name, p.business_name) AS business_name,
    coalesce(b.details->>'phone', p.phone) AS phone,
    coalesce(b.details->>'contactEmail', p.marketplace_email) AS marketplace_email,
    coalesce(b.details->>'province', p.province) AS province,
    coalesce(b.details->>'town', p.town_city) AS town_city,
    coalesce(b.details->>'address', p.address_line_1) AS address_line_1,
    CASE WHEN l.logo_data <> '' THEN '/api/directory-logo/' || b.id::text ELSE p.logo_url END AS logo_url,
    coalesce(b.details->>'website', p.website_url) AS website_url, p.extra_photo_urls,
    coalesce(b.details->>'description', p.partner_description) AS partner_description,
    p.partner_latitude, p.partner_longitude, p.partner_service_radius_km,
    coalesce(b.details->>'brandFocus', p.partner_brand_focus) AS partner_brand_focus,
    coalesce((SELECT string_agg(service, ', ') FROM jsonb_array_elements_text(b.details->'services') service), p.partner_services) AS partner_services,
    u.email AS account_email
  FROM account_profiles p JOIN "user" u ON u.id = p.user_id
  LEFT JOIN account_directory_listings l ON l.user_id = p.user_id
  LEFT JOIN business_network b ON b.id = l.business_id
  WHERE p.account_status = 'active' AND p.account_type <> 'owner'
    AND ((l.user_id IS NULL AND p.partner_directory_enabled AND p.partner_directory_status = 'approved')
      OR (b.status = 'active' AND b.accepted_at IS NOT NULL))
`;

export async function registerShareRecipient(target: string, directorySenderId?: string) {
  const db = getDb();
  const {rows} = directorySenderId === undefined
    ? await db.query(`SELECT u.id, u.email, p.account_type, p.account_subtype, p.business_name, p.display_name
        FROM "user" u JOIN account_profiles p ON p.user_id = u.id
        WHERE p.account_status = 'active' AND lower(u.email) = lower($1) LIMIT 1`, [target.trim()])
    : await db.query(`SELECT user_id AS id, account_email AS email, account_type, account_subtype, business_name, display_name
        FROM (${internalDirectoryProfiles}) listed WHERE user_id = $1 AND user_id <> $2`, [target, directorySenderId]);
  const row = rows[0];
  const audience = row && accountAudience(row.account_type, row.account_subtype);
  return audience ? {audience, id: String(row.id), email: String(row.email), name: String(row.business_name || row.display_name || row.email)} : null;
}
