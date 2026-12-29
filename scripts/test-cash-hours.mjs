// Horario de caja: bloqueo de cobros, iniciales y reversos fuera de hora, prórroga solo con llave y permisos. Todo se revierte.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
const line=readFileSync(new URL('../.env.local',import.meta.url),'utf8').split(/\r?\n/).find(x=>x.startsWith('DATABASE_URL='));
const url=new URL(line.slice(13).trim().replace(/^['"]|['"]$/g,''));
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Local database required');
const sql=postgres(url.toString(),{max:1,prepare:false});
const [tenant,otherTenant,branch,owner,seller,manager,outsider,fresh,customer,device,contract,loan]=Array.from({length:12},()=>randomUUID());
const image=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBP'),Buffer.alloc(8)]);
const rollback=Error('ROLLBACK_CASH_HOURS');
try{try{await sql.begin(async tx=>{
  for(const id of [owner,seller,manager,outsider])await tx`INSERT INTO auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data) VALUES(${id},'authenticated','authenticated',${id+'@example.test'},'{}','{}')`;
  await tx`INSERT INTO auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data) VALUES(${fresh},'authenticated','authenticated',${fresh+'@example.test'},${tx.json({kredimax_created_for_tenant:tenant,kredimax_created_by:owner})},'{}')`;
  await tx`INSERT INTO public.tenants(id,name) VALUES(${tenant},'Disposable hours'),(${otherTenant},'Outside hours')`;
  await tx`INSERT INTO public.branches(id,tenant_id,name,code) VALUES(${branch},${tenant},'Home','H-HOME')`;
  await tx`INSERT INTO public.tenant_memberships(tenant_id,user_id,role,branch_id) VALUES(${tenant},${owner},'tenant_admin',NULL),(${tenant},${seller},'sales',${branch}),(${tenant},${manager},'branch_manager',${branch}),(${otherTenant},${outsider},'tenant_admin',NULL)`;
  await tx`INSERT INTO public.customers(id,tenant_id,branch_id,full_name) VALUES(${customer},${tenant},${branch},'Hours customer')`;
  await tx`INSERT INTO public.devices(id,tenant_id,branch_id,imei,brand,model) VALUES(${device},${tenant},${branch},'990831000000001','Test','Hours')`;
  await tx`INSERT INTO public.credit_contracts(id,tenant_id,branch_id,customer_id,contract_number,terms) VALUES(${contract},${tenant},${branch},${customer},'H-1','{}')`;
  await tx`INSERT INTO public.loans(id,tenant_id,branch_id,customer_id,contract_id,device_id,status,sale_price,down_payment,principal,interest_rate,installment_count,calculation_strategy) VALUES(${loan},${tenant},${branch},${customer},${contract},${device},'approved',1000,300,700,0,1,'hours-fixture')`;
  await tx`INSERT INTO public.installments(tenant_id,loan_id,sequence,due_date,amount_due) VALUES(${tenant},${loan},1,current_date+10,700)`;
  const as=async id=>{await tx.unsafe('RESET ROLE');await tx`SELECT set_config('request.jwt.claim.sub',${id??''},true),set_config('request.jwt.claims',${JSON.stringify(id?{sub:id,aal:'aal1'}:{})},true)`;if(id)await tx.unsafe('SET LOCAL ROLE authenticated');};
  const reject=async(fn,pattern)=>{let error;try{await tx.savepoint(fn);}catch(e){error=e;}assert.ok(error,`expected ${pattern}`);assert.match(error.message,pattern);};
  const [{day}]=await tx`SELECT extract(isodow FROM clock_timestamp() AT TIME ZONE 'America/Santo_Domingo')::int AS day`;
  const allDay=[{day,opens:'00:00',closes:'23:59:59.999'}],dayOff=[{day:day%7+1,opens:'08:00',closes:'18:00'}];
  const save=(sp,user,hours,company=tenant)=>sp`SELECT public.save_cash_hours(${company},${user},${sp.json(hours)})`;
  const pay=(sp,amount,key=randomUUID())=>sp`SELECT public.record_loan_payment_with_evidence(${loan},${amount},${key},'cash',NULL,${image},true) AS id`;
  const activate=sp=>sp`SELECT public.activate_approved_loan_with_evidence(${loan},'cash','H',${randomUUID()},'test/contract',true,(now() AT TIME ZONE 'America/Santo_Domingo')::date,${image},true) AS id`;
  const extend=(sp,minutes=60,user=seller)=>sp`SELECT public.grant_cash_extension(${tenant},${user},${minutes},'Prueba') AS ends`;
  const touchKey=async()=>{await as(null);await tx`INSERT INTO public.security_key_grants(tenant_id,user_id,action,expires_at) VALUES(${tenant},${owner},'cash.extend',clock_timestamp()+interval '2 minutes')`;await as(owner);};
  const mine=async()=>(await tx`SELECT public.cash_access_status(${tenant}) AS s`)[0].s;

  // Solo el administrador de la misma empresa pone horarios; nadie lee ni escribe las tablas directo.
  await as(seller);await reject(sp=>save(sp,seller,allDay),/FORBIDDEN/);await reject(sp=>extend(sp),/FORBIDDEN/);
  await reject(sp=>sp`SELECT * FROM public.cash_work_hours`,/permission denied/);await reject(sp=>sp`INSERT INTO public.cash_extensions(tenant_id,user_id,minutes,starts_at,ends_at,granted_by) VALUES(${tenant},${seller},60,now(),now()+interval '1 hour',${seller})`,/permission denied/);
  await reject(sp=>sp`SELECT public.cash_hours_overview(${tenant})`,/FORBIDDEN/);
  await as(outsider);await reject(sp=>save(sp,seller,allDay),/FORBIDDEN/);await reject(sp=>save(sp,seller,allDay,otherTenant),/MEMBER_NOT_FOUND/);
  assert.deepEqual(await (async()=>{await as(seller);return mine();})(),{limited:false,open:true});

  // Día libre: ni la entrega con inicial ni nada parcial.
  await as(owner);await save(tx,seller,dayOff);
  await as(seller);assert.equal((await mine()).reason,'day_off');
  await reject(sp=>activate(sp),/CASH_OUTSIDE_HOURS/);
  await as(null);assert.equal((await tx`SELECT status FROM public.loans WHERE id=${loan}`)[0].status,'approved');

  // Dentro del horario trabaja normal.
  await as(owner);await save(tx,seller,allDay);
  await as(seller);assert.equal((await mine()).open,true);
  await activate(tx);
  const key=randomUUID();const [{id:paid}]=await pay(tx,100,key);

  // Pasada la hora se cierra sola; el reintento del pago ya guardado sí responde y el administrador no tiene límite.
  await as(owner);await save(tx,seller,dayOff);
  await as(seller);await reject(sp=>pay(sp,50),/CASH_OUTSIDE_HOURS/);
  assert.equal((await pay(tx,100,key))[0].id,paid);
  await as(owner);await pay(tx,10);

  // La prórroga exige la llave aunque la exigencia general esté apagada, y cada toque sirve una vez.
  await reject(sp=>extend(sp),/SECURITY_KEY_REQUIRED:cash\.extend/);
  await touchKey();await reject(sp=>extend(sp,60,manager),/NOT_LIMITED/);await reject(sp=>extend(sp,600),/INVALID_EXTENSION/);
  const [{ends}]=await extend(tx);
  assert.ok(Math.abs(ends-Date.now()-3600e3)<60e3);
  await as(seller);assert.equal((await mine()).extended,true);await pay(tx,50);
  await as(null);await tx`UPDATE public.security_key_grants SET consumed_xid='1'::xid8 WHERE tenant_id=${tenant}`;
  await as(owner);await reject(sp=>extend(sp),/SECURITY_KEY_REQUIRED/);
  // Otra prórroga se suma a la que está corriendo.
  await touchKey();const [{ends:longer}]=await extend(tx,30);assert.equal(Math.round((longer-ends)/60e3),30);
  const overview=(await tx`SELECT public.cash_hours_overview(${tenant}) AS o`)[0].o;
  assert.equal(overview.extensions.length,2);assert.equal(overview.team.length,2);assert.equal(overview.hasKey,false);
  for(const item of overview.extensions)await tx`SELECT public.cancel_cash_extension(${tenant},${item.id})`;
  await as(seller);await reject(sp=>pay(sp,50),/CASH_OUTSIDE_HOURS/);
  // Vencida, deja de servir sola.
  await as(null);await tx`INSERT INTO public.cash_extensions(tenant_id,user_id,minutes,starts_at,ends_at,granted_by) VALUES(${tenant},${seller},60,now()-interval '61 minutes',now()-interval '1 minute',${owner})`;
  await as(seller);await reject(sp=>pay(sp,50),/CASH_OUTSIDE_HOURS/);
  // El cuadre sigue disponible después de la hora.
  await tx`SELECT public.close_cash_day(${tenant},${branch},${seller},(now() AT TIME ZONE 'America/Santo_Domingo')::date,'down_payment',300,0,0,'')`;

  // Datos inválidos y quitar el límite.
  await as(owner);await reject(sp=>save(sp,seller,[{day,opens:'18:00',closes:'08:00'}]),/cash_work_hours_range/);
  await save(tx,seller,[]);await as(seller);assert.equal((await mine()).limited,false);
  // Alta: solo el servidor, y solo para una cuenta creada por ese administrador.
  await as(owner);await reject(sp=>sp`SELECT public.provision_cash_hours(${tenant},${owner},${fresh},${sp.json(allDay)})`,/permission denied/);
  await as(null);await tx`SELECT public.provision_cash_hours(${tenant},${owner},${fresh},${tx.json(allDay)})`;
  await reject(sp=>sp`SELECT public.provision_cash_hours(${tenant},${owner},${seller},${sp.json(allDay)})`,/USER_NOT_PROVISIONED/);
  throw rollback;
});}catch(e){if(e!==rollback)throw e;}
console.log('Cash hours passed: closed outside hours for payments and down payments, automatic close, key-only extensions, cancellation, expiry, closing after hours and permissions. Fixtures removed.');
}finally{await sql.end({timeout:5});}
