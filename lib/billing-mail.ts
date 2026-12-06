import { getBillingEmailPreference } from './billing-preferences';
import { getDb } from './db';
import { globalBillingControl, ensureBillingSchema, processSignupInvoices, processRecurringInvoices, mapInvoice } from './billing';
import { renderReportHtmlToPdf } from './report-pdf';
import { getSiteOrigin, sendAim4priceEmail } from './email';
import { ATASSET_CONTACT_EMAIL, brandEmailSender } from './email-brand';
import { buildBillingEmail } from './billing-email-template';

export async function billingPdf(id: string): Promise<Buffer> {
  await ensureBillingSchema();
  const row=(await getDb().query('select pdf,report_html from aim4price_billing_invoices where id=$1',[id])).rows[0];
  if(!row?.report_html)throw new Error('Invoice has not been issued.');
  if(row.pdf)return Buffer.from(row.pdf);
  const pdf=await renderReportHtmlToPdf(row.report_html);
  // The first stored PDF wins, including concurrent preview/send renders.
  const result=await getDb().query('update aim4price_billing_invoices set pdf=coalesce(pdf,$2) where id=$1 returning pdf',[id,pdf]);
  return Buffer.from(result.rows[0].pdf);
}
async function dispatchSubscriptionMail() {
  // Some upgraded installations have not yet visited a profile page to install the trial columns.
  await getDb().query(`insert into aim4price_subscription_mail(event_key,user_id,subject,body)
    select 'trial:'||p.user_id||':'||r.days||case when exists(select 1 from aim4price_billing_agreement_events e where e.user_id=p.user_id and e.action='trial_restarted') then ':'||extract(epoch from t.ends_at)::text else '' end,p.user_id,'Your atASSET Owner trial',
      'Your Owner trial ends on '||to_char(t.ends_at at time zone 'Africa/Johannesburg','DD Mon YYYY')||'. Review your subscription in Account.'
    from account_profiles p cross join lateral (select (to_jsonb(p)->>'owner_trial_ends_at')::timestamptz as ends_at) t
    cross join (values(1),(7)) r(days)
    where p.account_type='owner' and p.account_status='pending_payment' and to_jsonb(p)->>'owner_trial_requested'='true'
    and t.ends_at>now()+(r.days-1)*interval '1 day' and t.ends_at<=now()+r.days*interval '1 day'
    and not exists(select 1 from aim4price_billing_signup_jobs j where j.user_id=p.user_id) on conflict do nothing`);
  const result=await getDb().query(`with jobs as(select event_key from aim4price_subscription_mail where sent_at is null and next_attempt_at<=now() and created_at>now()-interval '23 hours' order by created_at limit 10 for update skip locked)
    update aim4price_subscription_mail m set next_attempt_at=now()+interval '5 minutes'
    from jobs,"user" u where m.event_key=jobs.event_key and u.id=m.user_id returning m.*,u.email`);
  for(const m of result.rows){
    const url=getSiteOrigin()+'/account';
    const body=String(m.body);
    const escaped=body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    try{
      await sendAim4priceEmail({to:m.email,subject:m.subject,text:body+' '+url,html:'<p>'+escaped+'</p><p><a href="'+url+'">Open Account</a></p>',idempotencyKey:'subscription-'+m.event_key});
      await getDb().query('update aim4price_subscription_mail set sent_at=now() where event_key=$1',[m.event_key]);
    }catch{console.warn('Subscription email pending retry.');}
  }
}
export async function dispatchBillingMail(): Promise<void> {
  await ensureBillingSchema();
  if ((await globalBillingControl()).held) return;
  // Restore only unsent messages suppressed by the former opt-out control.
  await getDb().query("update aim4price_billing_mail set status='queued',last_error=null,next_attempt_at=now() where status='needs_review' and last_error='Not sent: account opted out of billing emails.'");
  for(let i=0;i<5;i++) {
    const db=await getDb().connect();let mail;
    try {
      await db.query('begin');
      const control=await db.query('select held from aim4price_global_billing where singleton for share');
      if(control.rows[0]?.held!==false){await db.query('commit');break;}
      const result=await db.query(`select m.* from aim4price_billing_mail m where
        ((status in ('queued','retry') and next_attempt_at<=now()) or (status='sending' and locked_until<now()))
        order by created_at for update skip locked limit 1`);
      mail=result.rows[0];
      if(!mail){await db.query('commit');break;}
      if(mail.first_attempt_at && Date.now()-new Date(mail.first_attempt_at).getTime()>23*3600000){
        await db.query("update aim4price_billing_mail set status='needs_review',last_error='Automatic retry window expired. Check Resend before resending.' where id=$1",[mail.id]);await db.query('commit');continue;
      }
      await db.query("update aim4price_billing_mail set status='sending',locked_until=now()+interval '5 minutes',attempts=attempts+1 where id=$1",[mail.id]);await db.query('commit');
    } catch(error){await db.query('rollback');throw error;} finally{db.release();}
    try {
      const invoice=(await getDb().query('select * from aim4price_billing_invoices where id=$1',[mail.invoice_id])).rows[0];
      if(invoice?.status!=='issued'||!invoice.user_id)throw new Error('Invoice is void or the account was deleted. Review required.');
      const key=process.env.RESEND_API_KEY?.trim();
      if(!key)throw new Error('RESEND_API_KEY is not configured.');
      let payload=mail.payload;
      if(!payload){
        const { billingEmail } = await getBillingEmailPreference(invoice.user_id);
        if (!billingEmail) throw new Error('No billing email is available. Review required.');
        const pdf=await billingPdf(invoice.id),url=getSiteOrigin()+'/billing';
        const from = brandEmailSender(
          process.env.AIM4PRICE_BILLING_EMAIL_FROM?.trim() ||
          process.env.AIM4PRICE_EMAIL_FROM?.trim() ||
          ATASSET_CONTACT_EMAIL
        );
        payload=JSON.stringify({from,to:[billingEmail],reply_to:ATASSET_CONTACT_EMAIL,subject:`atASSET invoice ${invoice.number}`,...buildBillingEmail({...mapInvoice(invoice),number:invoice.number,issuer:invoice.issuer},url),attachments:[{filename:`${invoice.number}.pdf`,content:pdf.toString('base64')}]});
        await getDb().query('update aim4price_billing_mail set payload=$2 where id=$1',[mail.id,payload]);
      }
      // Freeze the body before the first provider call. Retries reuse both bytes and key.
      await getDb().query('update aim4price_billing_mail set first_attempt_at=coalesce(first_attempt_at,now()) where id=$1',[mail.id]);
      const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':`aim4price-invoice-${mail.id}`},body:payload,signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw new Error(`Resend returned HTTP ${response.status}.`);
      const result=await response.json() as {id?:string};if(!result.id)throw new Error('Resend did not return an email reference.');
      await getDb().query("update aim4price_billing_mail set status='accepted',provider_id=$2,accepted_at=now(),locked_until=null,last_error=null where id=$1",[mail.id,result.id]);
    }catch(error){
      const message=error instanceof Error?error.message:'Email could not be sent.';
      await getDb().query("update aim4price_billing_mail set status=$2,last_error=$3,locked_until=null,next_attempt_at=now()+interval '5 minutes' where id=$1",[mail.id,(mail.attempts>=4||message.includes('Review required'))?'needs_review':'retry',message.slice(0,300)]);
    }
  }
}
export async function startBillingSender() {
  if(process.env.NODE_ENV!=='production'||process.env.AIM4PRICE_BILLING_DISABLED==='1')return;
  const state=globalThis as typeof globalThis & {aim4priceBillingTimer?:ReturnType<typeof setInterval>};if(state.aim4priceBillingTimer)return;
  let running=false;
  state.aim4priceBillingTimer=setInterval(async()=>{if(running)return;running=true;try{await processSignupInvoices();await processRecurringInvoices();await dispatchBillingMail();await dispatchSubscriptionMail();}catch{console.warn('Billing sender unavailable; will retry.');}finally{running=false;}},30000);
  state.aim4priceBillingTimer.unref();
}
