// Factura del equipo: exigida al entregar, visible por permiso y contada por financiamiento. Todo se revierte.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
const line=readFileSync(new URL('../.env.local',import.meta.url),'utf8').split(/\r?\n/).find(x=>x.startsWith('DATABASE_URL='));
const url=new URL(line.slice(13).trim().replace(/^['"]|['"]$/g,''));
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Local database required');
const sql=postgres(url.toString(),{max:1,prepare:false});
const [tenant,outsideTenant,branch,seller,coworker,outside,customer,application,device,contract,loan]=Array.from({length:11},()=>randomUUID());
const image=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBP'),Buffer.alloc(8)]);
const rollback=Error('ROLLBACK_INVOICE');
try{try{await sql.begin(async tx=>{
  for(const id of [seller,coworker,outside])await tx`INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) VALUES(${id},'authenticated','authenticated',${id+'@example.test'},'',now(),now(),now(),'{}','{}')`;
  await tx`INSERT INTO public.tenants(id,name,require_equipment_invoice) VALUES(${tenant},'Disposable invoice test',true),(${outsideTenant},'Outside invoice test',true)`;
  await tx`INSERT INTO public.branches(id,tenant_id,name,code) VALUES(${branch},${tenant},'Home','I-HOME')`;
  await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role,branch_id) VALUES(${tenant},${seller},'tenant_admin',${branch}),(${tenant},${coworker},'sales',${branch}),(${outsideTenant},${outside},'tenant_admin',NULL)`;
  await tx`INSERT INTO public.customers(id,tenant_id,branch_id,full_name) VALUES(${customer},${tenant},${branch},'Invoice test customer')`;
  await tx`SELECT set_config('request.jwt.claim.sub',${seller},true)`;
  await tx`INSERT INTO public.devices(id,tenant_id,branch_id,imei,brand,model) VALUES(${device},${tenant},${branch},'990831000000001','Test','Invoice')`;
  // La solicitud es solo un apoyo de la prueba: se omite la validación de la cotización (se revierte con todo lo demás).
  await tx.unsafe('ALTER TABLE public.credit_applications DISABLE TRIGGER USER');
  await tx`INSERT INTO public.credit_applications(id,tenant_id,branch_id,customer_id,requested_amount,status,created_by,device_id) VALUES(${application},${tenant},${branch},${customer},700,'approved',${seller},${device})`;
  await tx.unsafe('ALTER TABLE public.credit_applications ENABLE TRIGGER USER');
  await tx`INSERT INTO public.credit_contracts(id,tenant_id,branch_id,customer_id,contract_number,terms) VALUES(${contract},${tenant},${branch},${customer},'I-1','{}')`;
  await tx`INSERT INTO public.loans(id,tenant_id,branch_id,customer_id,contract_id,device_id,status,sale_price,down_payment,principal,interest_rate,installment_count,calculation_strategy) VALUES(${loan},${tenant},${branch},${customer},${contract},${device},'approved',1000,300,700,0,1,'invoice-fixture')`;
  await tx`INSERT INTO public.installments(tenant_id,loan_id,sequence,due_date,amount_due) VALUES(${tenant},${loan},1,current_date+10,700)`;
  await tx`INSERT INTO public.credit_application_events(tenant_id,application_id,event_type,to_status,actor_id,metadata) VALUES(${tenant},${application},'approved','approved',${seller},${tx.json({loanId:loan})})`;
  const path=`${tenant}/${customer}/factura_equipo-${randomUUID()}.pdf`;
  await tx`INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('customer-documents',${path},${seller})`;
  const asUser=async id=>{await tx.unsafe('SET LOCAL ROLE authenticated');await tx`SELECT set_config('request.jwt.claim.sub',${id},true),set_config('request.jwt.claims',${JSON.stringify({sub:id,aal:'aal1'})},true)`;};
  const reject=async(fn,pattern)=>{let error;try{await tx.savepoint(fn);}catch(e){error=e;}assert.ok(error,'expected rejection');assert.match(error.message,pattern);};
  const activate=sp=>sp`SELECT public.activate_approved_loan_with_evidence(${loan},'cash','INV',${randomUUID()},'test/contract',true,(now() AT TIME ZONE 'America/Santo_Domingo')::date,${image},true) AS id`;
  const register=(sp,type='factura_equipo')=>sp`SELECT public.register_customer_document(${application},${type},${path},'application/pdf',100) AS id`;
  const status=async()=>(await tx`SELECT * FROM public.loan_equipment_invoices WHERE loan_id=${loan}`)[0];
  await asUser(seller);
  await reject(sp=>activate(sp),/EQUIPMENT_INVOICE_REQUIRED/);
  assert.equal((await tx`SELECT id FROM public.payments WHERE loan_id=${loan}`).length,0);
  assert.equal((await status()).has_invoice,false);assert.equal((await status()).application_id,application);
  await tx`SELECT public.record_application_document_consent(${application},'test')`;
  await reject(sp=>register(sp,'otro'),/INVALID_DOCUMENT/);
  await asUser(outside);
  await reject(sp=>register(sp),/FORBIDDEN/);
  assert.equal(await status(),undefined);
  await asUser(seller);
  await register(tx);
  assert.equal((await status()).has_invoice,true);
  // Otro vendedor de la sucursal ve que tiene factura, sin ver de quién es la solicitud.
  await asUser(coworker);
  assert.equal((await status()).has_invoice,true);assert.equal((await status()).application_id,null);
  await asUser(seller);
  await activate(tx);
  assert.equal((await status()).status,'active');
  await asUser(outside);assert.equal(await status(),undefined);
  throw rollback;
});}catch(e){if(e!==rollback)throw e;}
console.log('Equipment invoice passed: delivery blocked without it, no partial payment, registration permissions, per-loan status and tenant isolation. Fixtures removed.');
}finally{await sql.end({timeout:5});}
