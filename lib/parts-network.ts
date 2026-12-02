import { lockTeamPermission, auditTeam } from './team-access';
import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { PoolClient } from "pg";
import { getDb } from "./db";
import { PARTS_NETWORK_SCHEMA } from "./parts-network-schema";
import type { PartsActor } from "./parts-network-access";
import {
  validatePartFields, validatePartDetails, type PartDetailField,
  parsePartsSnapshot,
  snapshotChanges,
  type PartColumns,
  type PartImportOptions,
  type PartRow,
} from "./parts-network-csv";
import { ensureSharingFoundation } from "./sharing-foundation";
import { sendAim4priceEmail, getSiteOrigin } from "./email";

export class PartsError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
let ready: Promise<void> | undefined;
export function ensurePartsNetwork() {
  return (ready ??= getDb()
    .query(PARTS_NETWORK_SCHEMA)
    .then(() => {})
    .catch((e) => {
      ready = undefined;
      throw e;
    }));
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const str = (v: unknown, max = 160) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
export function networkId(v: unknown) {
  const id = str(v);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new PartsError("Choose a parts list.");
  return id;
}
function role(v: unknown) {
  if (!["admin", "contributor", "viewer"].includes(String(v)))
    throw new PartsError("Choose a valid role.");
  return String(v);
}
async function transaction<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  await ensurePartsNetwork();
  const db = await getDb().connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
async function audit(
  db: PoolClient,
  id: string,
  actor: PartsActor,
  action: string,
  target: string,
) {
  if (actor.team) await auditTeam(db, actor.team.actor, actor.team.grant, 'Parts ' + action, null, {stocklistId:id,target});
  await db.query(
    "INSERT INTO parts_network_audit(id,network_id,actor_id,action,target) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), id, actor.id, action, target],
  );
}
async function access(
  db: PoolClient,
  actor: PartsActor,
  id: string,
  level: "read" | "write" | "admin" = "read",
) {
  if (actor.team) {
    if (level === 'admin') throw new PartsError('Stocklist administration stays with the account holder.', 403);
    const grant = await lockTeamPermission(db, actor.team, level === 'write' ? 'manageParts' : 'viewParts');
    if (!grant.partsListIds?.includes(id)) throw new PartsError('Stocklist unavailable.', 403);
  }
  if (actor.viewerOnly && level !== "read")
    throw new PartsError(
      "Shared access allows viewing and enquiries only.",
      403,
    );
  // A network row lock serialises membership revocations, imports and invitations.
  const n = await db.query(
    "SELECT * FROM parts_networks WHERE id=$1 AND archived=false FOR UPDATE",
    [networkId(id)],
  );
  if (!n.rows.length) throw new PartsError("Parts list not available.", 403);
  const m = (
    await db.query(
      "SELECT * FROM parts_network_members WHERE network_id=$1 AND dealer_id=$2",
      [id, actor.id],
    )
  ).rows[0];
  if (!m || m.status !== "active")
    throw new PartsError("Network approval required.", 403);
  if (level === "admin" && (actor.staff || m.role !== "admin"))
    throw new PartsError("Network administrator access required.", 403);
  if (level === "write" && (!actor.canContribute || m.role === "viewer"))
    throw new PartsError("Contribution access required.", 403);
  if (
    n.rows[0].list_mode &&
    level === "write" &&
    n.rows[0].created_by !== actor.id
  )
    throw new PartsError("Only the list owner can replace this CSV.", 403);
  if (
    n.rows[0].list_mode &&
    level === "admin" &&
    n.rows[0].created_by !== actor.id
  )
    throw new PartsError("Only the list owner can manage sharing.", 403);
  return m;
}
export async function listPartsNetworks(actor: PartsActor) {
  await ensurePartsNetwork();
  return (
    await getDb().query(
      `SELECT n.id,n.name,n.list_mode,(n.created_by=$1) AS owned,
 owner.business_name AS owner_business_name,owner.town AS owner_town,owner.vat_included AS owner_vat_included,owner.uploaded_at AS owner_uploaded_at,
 (SELECT count(*)::int FROM parts_network_rows r WHERE r.network_id=n.id AND (NOT n.list_mode OR r.dealer_id=n.created_by)) AS part_count,
 (SELECT max(uploaded_at) FROM parts_network_members u WHERE u.network_id=n.id) AS last_updated,m.status,m.role, m.revision,m.visible,m.business_name,m.town,m.phone,m.email,m.vat_included,m.uploaded_at
 FROM parts_networks n LEFT JOIN parts_network_members owner ON owner.network_id=n.id AND owner.dealer_id=n.created_by
 LEFT JOIN parts_network_members m ON m.network_id=n.id AND m.dealer_id=$1
 WHERE m.dealer_id=$1 AND n.archived=false ORDER BY n.name`,
      [actor.id],
    )
  ).rows.filter(row => !actor.team || actor.team.grant.partsListIds?.includes(row.id));
}
/** Resolve branding only for a list the caller is permitted to read. */
export async function partsReportOwnerId(actor: PartsActor, id: string): Promise<string> {
  return transaction(async db => {
    await access(db, actor, id);
    const result = await db.query("SELECT created_by FROM parts_networks WHERE id=$1", [id]);
    return result.rows[0].created_by;
  });
}

export async function partsData(
  actor: PartsActor,
  id: string,
  view: string,
  search: string,
  page: number,
  download = false,
  pageSize: number | "all" = 50,
) {
  return transaction(async (db) => {
    const member = await access(
      db,
      actor,
      id,
      view === "members" ? "admin" : "read",
    );
    if (view === "members")
      return {
        members: (
          await db.query(
            "SELECT * FROM parts_network_members WHERE network_id=$1 ORDER BY business_name,email",
            [id],
          )
        ).rows,
        invites: (
          await db.query(
            "SELECT id,email,role,expires_at,consumed_at,revoked_at FROM parts_network_invites WHERE network_id=$1 ORDER BY expires_at DESC LIMIT 100",
            [id],
          )
        ).rows,
      };
    const mine = view === "mine";
    const query = str(search, 100).toUpperCase();
    const size = pageSize === "all" ? "all" : [20, 40, 60].includes(pageSize) ? pageSize : 50;
    const offset = size === "all" ? 0 : Math.max(0, Math.min(10000, Math.floor(page) || 0)) * size;
    // strpos is literal, preserving punctuation and leading zeros in part numbers.
    const where = `r.network_id=$1 AND EXISTS (SELECT 1 FROM parts_networks n WHERE n.id=r.network_id AND (NOT n.list_mode OR n.created_by=r.dealer_id)) AND ($2::boolean AND r.dealer_id=$3 OR NOT $2::boolean AND m.status='active' AND m.visible=true AND r.quantity>0) AND ($4='' OR strpos(r.part_key,$4)>0 OR strpos(upper(coalesce(r.description,'')),$4)>0 OR strpos(upper(coalesce(r.brand,'')),$4)>0)`;
    const args = [id, mine, actor.id, query];
    const rows = await db.query(
      `SELECT r.dealer_id,r.part_number,r.quantity,r.price,r.brand,r.description,r.details,m.extra_fields,m.business_name,m.town,m.phone,m.email,m.vat_included,m.uploaded_at FROM parts_network_rows r JOIN parts_network_members m ON m.network_id=r.network_id AND m.dealer_id=r.dealer_id WHERE ${where} ORDER BY (r.part_key=$4) DESC,r.part_key,m.business_name,r.dealer_id LIMIT ${download ? 50001 : size === "all" ? "ALL" : size} OFFSET $5`,
      [...args, download ? 0 : offset],
    );
    if (download && rows.rows.length > 50000) throw new PartsError("Narrow your search to download up to 50,000 parts at a time.");
    const count = await db.query(
      `SELECT count(*)::int total FROM parts_network_rows r JOIN parts_network_members m ON m.network_id=r.network_id AND m.dealer_id=r.dealer_id WHERE ${where}`,
      args,
    );
    await db.query(
      "UPDATE parts_network_members SET last_viewed_at=now() WHERE network_id=$1 AND dealer_id=$2",
      [id, actor.id],
    );
    const fields = new Map<string, PartDetailField>();
    for (const f of (member.extra_fields || []) as PartDetailField[]) fields.set(f.id, f);
    const safeRows = rows.rows.map(({extra_fields, details, ...row}) => {
      const visible = (extra_fields as PartDetailField[] || []).filter(f => !f.private || row.dealer_id === actor.id);
      visible.forEach(f => fields.set(f.id, f));
      return {...row, details:Object.fromEntries(visible.filter(f=>details?.[f.id]).map(f=>[f.id,details[f.id]]))};
    });
    return { rows: safeRows, total: count.rows[0].total, member, fields:[...fields.values()] };
  });
}
export async function createPartsNetwork(
  actor: PartsActor,
  name: unknown,
  listMode = false,
) {
  if (actor.staff || actor.viewerOnly)
    throw new PartsError(
      "Only the business account owner can create a parts list.",
      403,
    );
  const title = str(name, 80);
  if (!title) throw new PartsError("Enter a list name.");
  return transaction(async (db) => {
    const id = randomUUID();
    await db.query(
      "INSERT INTO parts_networks(id,name,created_by,list_mode) VALUES($1,$2,$3,$4)",
      [id, title, actor.id, listMode],
    );
    const profile = (
      await db.query(
        "SELECT business_name,town_city FROM account_profiles WHERE user_id=$1",
        [actor.id],
      )
    ).rows[0];
    await db.query(
      `INSERT INTO parts_network_members(network_id,dealer_id,role,status,email,business_name,town,approved_by)
       VALUES($1,$2,'admin','active',$3,$4,$5,$2)`,
      [
        id,
        actor.id,
        actor.email,
        profile?.business_name || "",
        profile?.town_city || "",
      ],
    );
    if (actor.metered) await (await import('./business-credits')).spendBusinessCredit(db,actor.id,'Created a stocklist','stocklist:'+id);
    await audit(db, id, actor, "create", title);
    return { id };
  });
}
export async function invitePartsMember(
  actor: PartsActor,
  id: string,
  emailInput: unknown,
  roleInput: unknown,
  channel: unknown = "link",
) {
  await ensureSharingFoundation();
  await (await import("./business-network")).ensureBusinessNetwork();
  const email = str(emailInput, 254).toLowerCase(),
    memberRole = role(roleInput);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new PartsError("Enter a valid email address.");
  return transaction(async (db) => {
    await access(db, actor, id, "admin");
    const list = (
      await db.query("SELECT list_mode FROM parts_networks WHERE id=$1", [id])
    ).rows[0];
    if (list.list_mode && memberRole !== "viewer")
      throw new PartsError("Shared lists are view-only.");
    if (channel !== "link" && channel !== "direct")
      throw new PartsError("Choose a sharing method.");
    if (channel === "direct") {
      const eligible = await db.query(
        `SELECT u.id, (p.account_type='dealer' AND coalesce(a.plan,'desktop')='desktop') AS can_contribute FROM "user" u JOIN account_profiles p ON p.user_id=u.id LEFT JOIN sharing_account_access a ON a.user_id=u.id WHERE lower(u.email)=$1 AND u.id<>$2 AND ${PARTS_RECIPIENT}`,
        [email, actor.id],
      );
      if (!eligible.rows.length)
        throw new PartsError(
          "Choose an active dealer, supplier or other business account, or share a private link instead.",
        );
      if (memberRole !== "viewer" && !eligible.rows[0].can_contribute)
        throw new PartsError("This account can receive view and enquire access only.");
    }
    await db.query(
      "UPDATE parts_network_invites SET revoked_at=now() WHERE network_id=$1 AND email=$2 AND consumed_at IS NULL AND revoked_at IS NULL",
      [id, email],
    );
    const token = randomBytes(32).toString("hex");
    await db.query(
      `INSERT INTO parts_network_invites(id,network_id,email,role,token_hash,created_by,expires_at,channel) VALUES($1,$2,$3,$4,$5,$6,now()+interval '7 days',$7)`,
      [randomUUID(), id, email, memberRole, hash(token), actor.id, channel],
    );
    await audit(db, id, actor, "invite", email);
    return { url: `${getSiteOrigin()}/parts/join?token=${token}` };
  });
}
export async function revokePartsInvite(
  actor: PartsActor,
  id: string,
  inviteId: unknown,
) {
  return transaction(async (db) => {
    await access(db, actor, id, "admin");
    await db.query(
      "UPDATE parts_network_invites SET revoked_at=now() WHERE id=$1 AND network_id=$2 AND consumed_at IS NULL",
      [networkId(inviteId), id],
    );
    await audit(db, id, actor, "revoke-invite", String(inviteId));
  });
}
export async function changePartsMember(
  actor: PartsActor,
  id: string,
  target: unknown,
  newRole: unknown,
  status: unknown,
) {
  const dealer = str(target, 200),
    memberRole = role(newRole);
  if (!["active", "suspended"].includes(String(status)))
    throw new PartsError("Choose active or suspended.");
  return transaction(async (db) => {
    await access(db, actor, id, "admin");
    const current = (
      await db.query(
        "SELECT * FROM parts_network_members WHERE network_id=$1 AND dealer_id=$2",
        [id, dealer],
      )
    ).rows[0];
    if (!current) throw new PartsError("Member not found.", 404);
    const list = (
      await db.query(
        "SELECT list_mode,created_by FROM parts_networks WHERE id=$1",
        [id],
      )
    ).rows[0];
    if (
      list.list_mode &&
      (dealer === list.created_by || memberRole !== "viewer")
    )
      throw new PartsError(
        "The owner retains control; shared access is view-only.",
      );
    if (
      current.role === "admin" &&
      current.status === "active" &&
      (memberRole !== "admin" || status !== "active")
    ) {
      const count = await db.query(
        "SELECT count(*)::int total FROM parts_network_members WHERE network_id=$1 AND role='admin' AND status='active'",
        [id],
      );
      if (count.rows[0].total <= 1)
        throw new PartsError(
          "Appoint another active network administrator first.",
        );
    }
    await db.query(
      "UPDATE parts_network_members SET role=$3,status=$4,approved_by=$5 WHERE network_id=$1 AND dealer_id=$2",
      [id, dealer, memberRole, status, actor.id],
    );
    await audit(db, id, actor, `member:${status}:${memberRole}`, dealer);
  });
}
export async function partsInvitePin(
  actor: PartsActor,
  token: unknown,
  pin?: unknown,
) {
  if (actor.staff)
    throw new PartsError(
      "Use the business owner’s Aim4price login to accept an invitation.",
      403,
    );
  const raw = str(token, 128);
  if (!/^[a-f0-9]{64}$/.test(raw))
    throw new PartsError("Invitation not available.", 403);
  const outcome = await transaction(async (db) => {
    const found = (
      await db.query(
        "SELECT network_id FROM parts_network_invites WHERE token_hash=$1",
        [hash(raw)],
      )
    ).rows[0];
    if (!found) throw new PartsError("Invitation unavailable.", 403);
    const list = (
      await db.query(
        "SELECT id FROM parts_networks WHERE id=$1 AND archived=false FOR UPDATE",
        [found.network_id],
      )
    ).rows[0];
    if (!list) throw new PartsError("Invitation unavailable.", 403);
    const inv = (
      await db.query(
        "SELECT * FROM parts_network_invites WHERE token_hash=$1 FOR UPDATE",
        [hash(raw)],
      )
    ).rows[0];
    if (
      !inv ||
      inv.email !== actor.email ||
      inv.consumed_at ||
      inv.revoked_at ||
      new Date(inv.expires_at).getTime() < Date.now()
    )
      throw new PartsError(
        "This invitation is unavailable or belongs to another email address.",
        403,
      );
    if (pin === undefined) {
      if (
        inv.pin_sends >= 5 ||
        (inv.pin_sent_at &&
          Date.now() - new Date(inv.pin_sent_at).getTime() < 60000)
      )
        throw new PartsError(
          "Please wait before requesting another PIN. After five requests, ask for a new invitation.",
          429,
        );
      const code = String(randomInt(100000, 1000000));
      if (!process.env.RESEND_API_KEY)
        throw new PartsError(
          "Email delivery is not configured. Contact Aim4price.",
          503,
        );
      await sendAim4priceEmail({
        to: actor.email,
        subject: "Your shared parts PIN",
        text: `Your verification PIN is ${code}. It expires in 10 minutes. Do not share it.`,
        html: `<p>Your verification PIN is <strong>${code}</strong>.</p><p>It expires in 10 minutes. Do not share it.</p>`,
      });
      await db.query(
        "UPDATE parts_network_invites SET pin_hash=$2,pin_expires_at=now()+interval '10 minutes',pin_sent_at=now(),pin_sends=pin_sends+1 WHERE id=$1",
        [inv.id, hash(raw + code)],
      );
      return { sent: true };
    }
    if (inv.attempts >= 5)
      throw new PartsError(
        "Too many attempts. Ask the administrator for a new invitation.",
        429,
      );
    const code = str(pin, 20),
      expected = inv.pin_hash
        ? Buffer.from(inv.pin_hash, "hex")
        : Buffer.alloc(0),
      actual = Buffer.from(hash(raw + code), "hex");
    if (
      !/^\d{6}$/.test(code) ||
      !inv.pin_expires_at ||
      new Date(inv.pin_expires_at).getTime() < Date.now() ||
      expected.length !== actual.length ||
      !timingSafeEqual(expected, actual)
    ) {
      await db.query(
        "UPDATE parts_network_invites SET attempts=attempts+1 WHERE id=$1",
        [inv.id],
      );
      return { invalid: true };
    }
    if (actor.viewerOnly && inv.role !== "viewer")
      throw new PartsError(
        "This account can accept view-only invitations.",
        403,
      );
    // Never reinstate or promote an existing member by replaying an invitation.
    const p = (
      await db.query(
        "SELECT business_name,town_city FROM account_profiles WHERE user_id=$1",
        [actor.id],
      )
    ).rows[0];
    await db.query(
      `INSERT INTO parts_network_members(network_id,dealer_id,role,status,email,business_name,town) VALUES($1,$2,$3,'pending',$4,$5,$6) ON CONFLICT(network_id,dealer_id) DO NOTHING`,
      [
        inv.network_id,
        actor.id,
        inv.role,
        actor.email,
        p?.business_name || "",
        p?.town_city || "",
      ],
    );
    await db.query(
      "UPDATE parts_network_invites SET consumed_at=now(),pin_hash=NULL WHERE id=$1",
      [inv.id],
    );
    await audit(db, inv.network_id, actor, "accept-invite", actor.email);
    return { accepted: true, network: inv.network_id };
  });
  if ("invalid" in outcome)
    throw new PartsError("Incorrect or expired PIN. Please try again.", 400);
  return outcome;
}
export async function importParts(
  actor: PartsActor,
  id: string,
  input: Record<string, unknown>,
  commit: boolean,
) {
  if (typeof input.csv !== "string")
    throw new PartsError("Add parts or choose a table.");
  let rows: PartRow[];
  try {
    rows = input.mode === "replace" && Number.isInteger(input.baseRevision) && !input.csv.trim() ? [] : parsePartsSnapshot(
      input.csv,
      input.columns as PartColumns,
      (input.options ?? {}) as PartImportOptions,
    );
  } catch (e) {
    throw new PartsError(e instanceof Error ? e.message : "Invalid table.");
  }
  if (
    input.mode !== undefined &&
    input.mode !== "merge" &&
    input.mode !== "add" &&
    input.mode !== "replace"
  )
    throw new PartsError("Choose how to update the list.");
  return transaction(async (db) => {
    const member = await access(db, actor, id, "write");
    if (!member)
      throw new PartsError("Upload from an approved business account.");
    if (
      commit &&
      (!Number.isInteger(input.revision) || input.revision !== member.revision)
    )
      throw new PartsError("Your list changed. Preview the upload again.", 409);
    if (input.baseRevision !== undefined && (input.mode !== "replace" || input.baseRevision !== member.revision))
      throw new PartsError("Your list changed after opening the sheet. Reopen it to load the latest parts.", 409);
    const removedFieldIds = input.removedFieldIds ?? [];
    if (!Array.isArray(removedFieldIds) || removedFieldIds.some(key=>typeof key!=="string" || !(member.extra_fields || []).some((f:PartDetailField)=>f.id===key)))
      throw new PartsError("Choose existing optional columns to remove.");
    if (removedFieldIds.length && (input.mode!=="replace" || input.baseRevision!==member.revision))
      throw new PartsError("Reopen the edit sheet before removing columns.",409);
    let extraFields: PartDetailField[];
    try {
      // Existing definitions cannot be silently removed or made public by stale imports.
      extraFields = validatePartFields([...(member.extra_fields || []).filter((f:PartDetailField)=>!removedFieldIds.includes(f.id)), ...validatePartFields(input.extraFields ?? []).filter(f => !(member.extra_fields || []).some((old: PartDetailField) => old.id === f.id))]);
      for (const field of validatePartFields(input.extraFields ?? [])) {
        const existing = extraFields.find(f=>f.id === field.id)!;
        if (existing.label !== field.label || existing.private !== field.private) throw new Error("Field settings changed. Reopen the stocklist before saving.");
      }
      if (validatePartFields(input.extraFields ?? []).some(f=>removedFieldIds.includes(f.id))) throw new Error("A removed column cannot also be included.");
      rows = rows.map(row=>({...row,details:validatePartDetails(row.details || {},extraFields)}));
    } catch (e) { throw new PartsError((e as Error).message); }
    const previous = (
      await db.query(
        "SELECT part_number,quantity,price,brand,description,details FROM parts_network_rows WHERE network_id=$1 AND dealer_id=$2",
        [id, actor.id],
      )
    ).rows.map((r) => ({
      partNumber: r.part_number,
      quantity: r.quantity,
      price: r.price === null ? null : Number(r.price),
      brand: r.brand,
      description: r.description,
      details: r.details || {},
    }));
    // Unmapped extra columns survive legacy imports and partial spreadsheet updates.
    const previousByNumber = new Map(previous.map(p=>[p.partNumber.toUpperCase(),p]));
    rows = rows.map(row=>{
      const old = previousByNumber.get(row.partNumber.toUpperCase());
      const details = {...old?.details};
      for (const key of removedFieldIds) delete details[key];
      for (const key of Object.keys((input.columns as PartColumns).details || {})) delete details[key];
      return {...row, details:{...details,...row.details}};
    });
    const imported = rows;
    if (input.mode === "merge" || input.mode === "add") {
      const combined = new Map(
        previous.map((row) => [row.partNumber.toUpperCase(), row]),
      );
      for (const row of rows) {
        if (input.mode === "add" && combined.has(row.partNumber.toUpperCase()))
          throw new PartsError(`Part ${row.partNumber} already exists. Use Edit parts to change it.`, 409);
        combined.set(row.partNumber.toUpperCase(), {
          ...row,
          details:row.details || {},
          brand: row.brand || "",
          description: row.description || "",
        });
      }
      rows = [...combined.values()];
    }
    if (rows.length > 20000)
      throw new PartsError("A list can contain at most 20,000 parts.");
    if (input.mode === "add" && previous.length && !actor.team && input.vatIncluded !== member.vat_included)
      throw new PartsError("Use the list’s existing VAT basis when adding parts.");
    const summary = snapshotChanges(previous, rows);
    if (!commit)
      return {
        summary,
        revision: member.revision,
        sample: imported.slice(0, 5),
      };
    const keepDetails = actor.team || input.baseRevision !== undefined;
    const business = str(keepDetails ? member.business_name : input.businessName),
      town = str(keepDetails ? member.town : input.town, 100),
      phone = str(keepDetails ? member.phone : input.phone, 30),
      email = str(keepDetails ? member.email : input.email, 254).toLowerCase();
    const vatIncluded = keepDetails ? member.vat_included : input.vatIncluded;
    if (
      !keepDetails && (!business ||
      !town ||
      !/^\+?[0-9 ()-]{7,30}$/.test(phone) ||
      !/^\S+@\S+\.\S+$/.test(email))
    )
      throw new PartsError(
        "Enter the business name, town, phone and contact email.",
      );
    if (typeof vatIncluded !== "boolean")
      throw new PartsError("Choose the price VAT basis.");
    await db.query(
      "DELETE FROM parts_network_rows WHERE network_id=$1 AND dealer_id=$2",
      [id, actor.id],
    );
    await db.query(
      `INSERT INTO parts_network_rows(network_id,dealer_id,part_number,part_key,quantity,price,brand,description,details) SELECT $1,$2,p->>'partNumber',upper(p->>'partNumber'),(p->>'quantity')::integer,(p->>'price')::numeric,coalesce(p->>'brand',''),coalesce(p->>'description',''),coalesce(p->'details','{}'::jsonb) FROM jsonb_array_elements($3::jsonb) p`,
      [id, actor.id, JSON.stringify(rows)],
    );
    await db.query(
      "UPDATE parts_network_members SET business_name=$3,town=$4,phone=$5,email=$6,vat_included=$7,extra_fields=$8::jsonb,revision=revision+1,uploaded_at=now() WHERE network_id=$1 AND dealer_id=$2",
      [id, actor.id, business, town, phone, email, vatIncluded, JSON.stringify(extraFields)],
    );
    const revision = Number(member.revision) + 1;
    if (actor.metered) await (await import('./business-credits')).spendBusinessCredit(db,actor.id,'Saved a stock import',`stock-import:${id}:${actor.id}:${revision}`);
    await audit(
      db,
      id,
      actor,
      input.mode === "merge" || input.mode === "add" ? "update-list" : "replace-list",
      `${rows.length} rows`,
    );
    return { summary };
  });
}
/** Update one published row; the dealer retains their master stock record. */
export async function editPartsRow(actor: PartsActor, id: string, input: Record<string, unknown>) {
  const fields = [input.partNumber, input.quantity, input.price, input.brand, input.description];
  if (fields.some(v => typeof v !== "string")) throw new PartsError("Complete the part details.");
  const keepQuantity = typeof input.quantity === "string" && !input.quantity.trim();
  if (keepQuantity) fields[1] = "0";
  let row: PartRow;
  try {
    const csv = fields.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',');
    [row] = parsePartsSnapshot(csv, {partNumber:0, quantity:1, price:2, brand:3, description:4}, {hasHeader:false});
    if (!row) throw new Error("Enter a part number.");
  } catch (e) { throw new PartsError(e instanceof Error ? e.message : "Invalid part details."); }
  if (typeof input.originalPartNumber !== "string") throw new PartsError("Choose a part to edit.");
  const originalKey = input.originalPartNumber.trim().toUpperCase();
  return transaction(async db => {
    const member = await access(db, actor, id, "write");
    if (!Number.isInteger(input.revision) || input.revision !== member.revision)
      throw new PartsError("This stocklist changed. Close and reopen the part before saving.", 409);
    const existing = await db.query("SELECT part_key,details FROM parts_network_rows WHERE network_id=$1 AND dealer_id=$2 AND part_key=$3", [id, actor.id, originalKey]);
    if (!existing.rows.length) throw new PartsError("This part is no longer in your list. Refresh and try again.", 409);
    const duplicate = await db.query("SELECT part_key FROM parts_network_rows WHERE network_id=$1 AND dealer_id=$2 AND part_key=$3 AND part_key<>$4", [id, actor.id, row.partNumber.toUpperCase(), originalKey]);
    if (duplicate.rows.length) throw new PartsError("That part number already exists in your list.", 409);
    let extraFields: PartDetailField[], extraDetails: Record<string,string>;
    try {
      const supplied = validatePartFields(input.extraFields ?? []);
      extraFields = validatePartFields([...(member.extra_fields || []), ...supplied.filter(f=>!(member.extra_fields || []).some((old:PartDetailField)=>old.id===f.id))]);
      for (const f of supplied) { const old = extraFields.find(x=>x.id===f.id)!; if (old.label!==f.label || old.private!==f.private) throw new Error("Field settings changed. Reopen this part."); }
      extraDetails = input.details === undefined ? existing.rows[0].details : validatePartDetails(input.details,extraFields);
    } catch(e) { throw new PartsError((e as Error).message); }
    await db.query("UPDATE parts_network_rows SET part_number=$4,part_key=upper($4),quantity=COALESCE($5,quantity),price=$6,brand=$7,description=$8,details=$9::jsonb WHERE network_id=$1 AND dealer_id=$2 AND part_key=$3", [id, actor.id, originalKey, row.partNumber, keepQuantity ? null : row.quantity, row.price, row.brand || "", row.description || "", JSON.stringify(extraDetails)]);
    await db.query("UPDATE parts_network_members SET revision=revision+1,uploaded_at=now(),extra_fields=$3::jsonb WHERE network_id=$1 AND dealer_id=$2", [id, actor.id, JSON.stringify(extraFields)]);
    if (actor.metered) {
      const { spendBusinessCredit } = await import('./business-credits');
      const revision = Number(member.revision) + 1;
      await spendBusinessCredit(db, actor.id, 'Edited a stocklist row', `stock-edit:${id}:${actor.id}:${revision}`);
    }
    await audit(db, id, actor, "edit-part", row.partNumber);
    return {updated:true};
  });
}
export async function setPartsVisibility(
  actor: PartsActor,
  id: string,
  visible: unknown,
) {
  if (actor.team) throw new PartsError('Visibility stays with the account holder.', 403);
  if (typeof visible !== "boolean") throw new PartsError("Choose visibility.");
  return transaction(async (db) => {
    await access(db, actor, id, "write");
    await db.query(
      "UPDATE parts_network_members SET visible=$3 WHERE network_id=$1 AND dealer_id=$2",
      [id, actor.id, visible],
    );
    await audit(db, id, actor, "visibility", String(visible));
  });
}

// List lifecycle keeps rows and audit history intact when a list is removed.
export async function managePartsList(
  actor: PartsActor,
  id: string,
  name: unknown,
  archive = false,
) {
  return transaction(async (db) => {
    await access(db, actor, id, "admin");
    const list = (
      await db.query("SELECT created_by FROM parts_networks WHERE id=$1", [id])
    ).rows[0];
    if (list.created_by !== actor.id)
      throw new PartsError("Only the list owner can manage this list.", 403);
    const title = str(name, 80);
    if (!archive && !title) throw new PartsError("Enter a list name.");
    await db.query(
      "UPDATE parts_networks SET name=CASE WHEN $3 THEN name ELSE $2 END,archived=$3 WHERE id=$1",
      [id, title, archive],
    );
    await audit(db, id, actor, archive ? "archive-list" : "rename-list", title);
  });
}
export async function partsInbox(actor: PartsActor) {
  await ensurePartsNetwork();
  const invitations = actor.staff
    ? []
    : (
        await getDb().query(
          `SELECT i.id,n.name FROM parts_network_invites i JOIN parts_networks n ON n.id=i.network_id WHERE lower(i.email)=lower($1) AND i.channel='direct' AND i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() AND NOT n.archived`,
          [actor.email],
        )
      ).rows;
  const enquiries = (
    await getDb().query(
      `SELECT e.*,n.name FROM parts_enquiries e JOIN parts_networks n ON n.id=e.network_id WHERE e.recipient_id=$1 ORDER BY e.created_at DESC LIMIT 100`,
      [actor.id],
    )
  ).rows;
  const shared = (await listPartsNetworks(actor)).filter((n) => !n.owned);
  return { invitations, enquiries: actor.team ? [] : enquiries, shared };
}
export async function acceptDirectPartsShare(
  actor: PartsActor,
  inviteId: unknown,
) {
  if (actor.staff) throw new PartsError("Use the account owner's login.", 403);
  return transaction(async (db) => {
    // Lock the list before its invitation, matching share/revoke lock order.
    const found = (
      await db.query(
        "SELECT network_id FROM parts_network_invites WHERE id=$1",
        [networkId(inviteId)],
      )
    ).rows[0];
    if (!found) throw new PartsError("Invitation unavailable.", 404);
    const list = (
      await db.query(
        "SELECT * FROM parts_networks WHERE id=$1 AND archived=false FOR UPDATE",
        [found.network_id],
      )
    ).rows[0];
    const inv = (
      await db.query(
        "SELECT * FROM parts_network_invites WHERE id=$1 FOR UPDATE",
        [inviteId],
      )
    ).rows[0];
    if (
      !list ||
      inv.channel !== "direct" ||
      inv.email.toLowerCase() !== actor.email.toLowerCase() ||
      inv.revoked_at ||
      inv.consumed_at ||
      new Date(inv.expires_at).getTime() < Date.now()
    )
      throw new PartsError("Invitation unavailable.", 403);
    if (actor.viewerOnly && inv.role !== "viewer")
      throw new PartsError(
        "This account can accept view-only invitations.",
        403,
      );
    const profile = (
      await db.query(
        "SELECT business_name,town_city FROM account_profiles WHERE user_id=$1",
        [actor.id],
      )
    ).rows[0];
    await db.query(
      `INSERT INTO parts_network_members(network_id,dealer_id,role,status,email,business_name,town) VALUES($1,$2,$3,'active',$4,$5,$6) ON CONFLICT(network_id,dealer_id) DO NOTHING`,
      [
        inv.network_id,
        actor.id,
        inv.role,
        actor.email,
        profile?.business_name || "",
        profile?.town_city || "",
      ],
    );
    await db.query(
      "UPDATE parts_network_invites SET consumed_at=now() WHERE id=$1",
      [inviteId],
    );
    await audit(db, inv.network_id, actor, "accept-direct", actor.email);
    return { network: inv.network_id };
  });
}
export async function createPartsEnquiry(
  actor: PartsActor,
  id: string,
  input: Record<string, unknown>,
) {
  if (actor.team) throw new PartsError('Sending enquiries stays with the account holder.',403);
  return transaction(async (db) => {
    await access(db, actor, id);
    const recipient = str(input.dealerId, 200);
    const note = str(input.message, 2000);
    if (!note) throw new PartsError("Enter your enquiry.");
    const items =
      input.items === undefined
        ? [{ partNumber: input.partNumber, quantity: 1 }]
        : input.items;
    if (!Array.isArray(items) || !items.length || items.length > 50)
      throw new PartsError("Choose between 1 and 50 parts from one dealer or supplier.");
    const seen = new Set<string>();
    const requested: { partNumber: string; quantity: number }[] = [];
    for (const item of items) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.partNumber !== "string" ||
        item.partNumber.length > 100 ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 999999999
      )
        throw new PartsError(
          "Each part needs a valid part number and a positive whole requested quantity.",
        );
      const part = item.partNumber.trim();
      if (seen.has(part.toUpperCase()))
        throw new PartsError("Choose each part only once.");
      seen.add(part.toUpperCase());
      const row = (
        await db.query(
          `SELECT r.part_number FROM parts_network_rows r JOIN parts_network_members m ON m.network_id=r.network_id AND m.dealer_id=r.dealer_id JOIN parts_networks n ON n.id=r.network_id WHERE r.network_id=$1 AND r.dealer_id=$2 AND r.part_key=upper($3) AND r.quantity>0 AND m.visible AND m.status='active' AND (NOT n.list_mode OR n.created_by=r.dealer_id)`,
          [id, recipient, part],
        )
      ).rows[0];
      if (!row || recipient === actor.id)
        throw new PartsError(
          "Choose available parts from another dealer or supplier. Refresh the list and try again.",
        );
      requested.push({ partNumber: row.part_number, quantity: item.quantity });
    }
    // Stable ordering makes repeated selections share the same duplicate-send guard.
    requested.sort((a, b) => a.partNumber.localeCompare(b.partNumber));
    const row = { part_number: requested.map((r) => r.partNumber).join(", ") };
    const message =
      input.items === undefined
        ? note
        : `${requested.map((r) => `${r.partNumber} — quantity ${r.quantity}`).join("\n")}\n\n${note}`;
    const recent = (
      await db.query(
        "SELECT id FROM parts_enquiries WHERE sender_id=$1 AND network_id=$2 AND recipient_id=$3 AND part_number=$4 AND created_at>now()-interval '1 minute'",
        [actor.id, id, recipient, row.part_number],
      )
    ).rows;
    if (recent.length)
      throw new PartsError(
        "Your enquiry was already sent. Please wait before sending another.",
        429,
      );
    await db.query(
      "INSERT INTO parts_enquiries(id,network_id,sender_id,recipient_id,part_number,message,reply_email) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        id,
        actor.id,
        recipient,
        row.part_number,
        message,
        actor.email,
      ],
    );
    await audit(db, id, actor, "enquiry", row.part_number);
  });
}
export async function handlePartsEnquiry(actor: PartsActor, id: unknown) {
  if (actor.team) throw new PartsError('Enquiry responses stay with the account holder.',403);
  await ensurePartsNetwork();
  await getDb().query(
    "UPDATE parts_enquiries SET status='handled' WHERE id=$1 AND recipient_id=$2",
    [networkId(id), actor.id],
  );
}

export async function resolvePartsShare(actor: PartsActor, token: unknown) {
  if (actor.team) throw new PartsError('Invitations stay with the account holder.',403);
  await ensurePartsNetwork();
  const raw = str(token, 128);
  if (!/^[a-f0-9]{64}$/.test(raw))
    throw new PartsError("Invitation unavailable.", 403);
  const row = (
    await getDb().query(
      `SELECT i.network_id,i.consumed_at,i.revoked_at,i.expires_at,m.status FROM parts_network_invites i JOIN parts_networks n ON n.id=i.network_id LEFT JOIN parts_network_members m ON m.network_id=i.network_id AND m.dealer_id=$2 WHERE i.token_hash=$1 AND lower(i.email)=lower($3) AND NOT n.archived`,
      [hash(raw), actor.id, actor.email],
    )
  ).rows[0];
  if (!row)
    throw new PartsError(
      "Invitation unavailable or belongs to another email.",
      403,
    );
  if (row.consumed_at)
    return {
      signedIn: true,
      accepted: true,
      network: row.network_id,
      status: row.status,
    };
  if (row.revoked_at || new Date(row.expires_at).getTime() < Date.now())
    throw new PartsError("Invitation expired or revoked.", 403);
  return { signedIn: true, accepted: false };
}

const PARTS_RECIPIENT =
  "EXISTS (SELECT 1 FROM account_directory_listings l JOIN business_network b ON b.id=l.business_id WHERE l.user_id=u.id AND b.status='active' AND b.accepted_at IS NOT NULL) AND p.account_type IN ('dealer','business') AND p.account_status='active' AND coalesce(p.account_subtype,'') NOT IN ('middleman','machinery-middleman','equipment-middleman')";
export async function partsRecipients(
  actor: PartsActor,
  id: string,
  search: string,
  area: string = "",
) {
  await ensureSharingFoundation();
  await (await import("./business-network")).ensureBusinessNetwork();
  return transaction(async (db) => {
    await access(db, actor, id, "admin");
    return {
      recipients: (
        await db.query(
          `SELECT u.email,coalesce(nullif(b.details->>'name',''),p.business_name) AS business_name,coalesce(nullif(b.details->>'town',''),p.town_city) AS town_city,b.details->>'address' AS address,b.details->>'phone' AS phone,(SELECT string_agg(value, ', ') FROM jsonb_array_elements_text(coalesce(b.details->'services','[]'::jsonb))) AS services,CASE WHEN l.logo_data<>'' THEN '/api/directory-logo/'||b.id ELSE '' END AS logo_url,p.account_type,(p.account_type='dealer' AND coalesce(a.plan,'desktop')='desktop') AS can_contribute FROM "user" u JOIN account_profiles p ON p.user_id=u.id JOIN account_directory_listings l ON l.user_id=u.id JOIN business_network b ON b.id=l.business_id LEFT JOIN sharing_account_access a ON a.user_id=u.id WHERE u.id<>$1 AND ${PARTS_RECIPIENT} AND b.status='active' AND b.accepted_at IS NOT NULL AND ($3='' OR coalesce((b.details->>'nationwide')::boolean,false) OR NOT EXISTS (SELECT 1 FROM unnest(string_to_array($3,',')) area WHERE strpos(lower(coalesce(b.details->>'town','')||' '||coalesce(b.details->>'address','')||' '||coalesce(b.details->>'serviceArea','')||' '||coalesce(p.town_city,'')),trim(area))=0)) AND ($2='' OR strpos(lower(coalesce(b.details->>'name','')||' '||coalesce(p.business_name,'')||' '||u.email||' '||coalesce(p.town_city,'')),$2)>0) ORDER BY p.business_name,u.email LIMIT 50`,
          [actor.id, str(search, 100).toLowerCase(),str(area,100).toLowerCase()],
        )
      ).rows,
    };
  });
}
