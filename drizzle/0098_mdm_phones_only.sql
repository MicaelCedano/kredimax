-- Only phones (numeric IMEI) can be enrolled in MDM. TVs, consoles and motors are identified by a serial,
-- so they must not appear in the manual enrollment queue.
CREATE OR REPLACE VIEW app_private.mdm_loan_context AS
SELECT l.tenant_id,l.id AS loan_id,l.status AS loan_status,l.created_at,
  c.full_name AS customer,d.brand,d.model,d.imei,d.serial_number,b.name AS branch
FROM public.loans l
JOIN public.customers c ON c.id=l.customer_id AND c.tenant_id=l.tenant_id
JOIN public.devices d ON d.id=l.device_id AND d.tenant_id=l.tenant_id
LEFT JOIN public.branches b ON b.id=l.branch_id AND b.tenant_id=l.tenant_id
WHERE app_private.has_branch_permission(l.tenant_id,l.branch_id,'mdm.manual')
  AND d.imei ~ '^[0-9]{15}([0-9]{5})?$';
