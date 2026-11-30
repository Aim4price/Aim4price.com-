import {getDb} from './db';
import {accountAudience} from './register-paperwork';

export async function registerShareRecipient(email:string) {
  const {rows} = await getDb().query(`SELECT u.id,u.email,p.account_type,p.account_subtype,p.business_name FROM "user" u
    JOIN account_profiles p ON p.user_id=u.id WHERE lower(u.email)=lower($1) AND p.account_status='active' LIMIT 1`,[email.trim()]);
  const row=rows[0];
  const audience=row && accountAudience(row.account_type,row.account_subtype);
  return audience ? {audience,id:String(row.id),email:String(row.email),name:String(row.business_name || row.email)} : null;
}
