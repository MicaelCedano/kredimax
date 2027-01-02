-- Los teléfonos propios de KrediMax no pueden quedar como teléfono de un cliente: si pasa, los avisos
-- por WhatsApp se abren en el chat de KrediMax (le pasó a una clienta el 30 dic 2026 con el 829-812-0404).
-- La app ya lo impide al guardar; esto lo impide también para cualquier cambio hecho directo en la base.
-- Solo revisa clientes nuevos o cambios del teléfono: no toca los clientes que ya existen.
-- La lista debe coincidir con COMPANY_PHONES en src/lib/validation/company-phone.ts.
--
-- EMERGENCIA (hay que guardar uno de estos números por un motivo válido):
-- DROP TRIGGER customers_block_company_phone ON public.customers;
CREATE FUNCTION app_private.block_company_phone() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  v_digits text := regexp_replace(coalesce(NEW.phone,''),'\D','','g');
BEGIN
  IF TG_OP='UPDATE' AND NEW.phone IS NOT DISTINCT FROM OLD.phone THEN RETURN NEW; END IF;
  IF length(v_digits)=11 AND left(v_digits,1)='1' THEN v_digits := substr(v_digits,2); END IF;
  IF v_digits IN ('8298120404','8292660404','8299357592') THEN
    RAISE EXCEPTION 'COMPANY_PHONE_NOT_ALLOWED' USING ERRCODE='23514',
      HINT='Ese número es de KrediMax, no del cliente.';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.block_company_phone() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE TRIGGER customers_block_company_phone BEFORE INSERT OR UPDATE OF phone ON public.customers
  FOR EACH ROW EXECUTE FUNCTION app_private.block_company_phone();
