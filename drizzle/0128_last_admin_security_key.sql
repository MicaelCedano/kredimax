-- Con la llave exigida, siempre debe quedar un administrador activo con llave registrada. 0127 lo cuida
-- al borrar llaves; esto lo cuida al suspender, eliminar o cambiar de rol a un administrador. Si no,
-- los que queden no podrían registrar una llave ni apagar la exigencia sin entrar por SQL.
CREATE FUNCTION app_private.keep_admin_security_key() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_enforced boolean;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RETURN NULL; END IF;
  -- Mismo bloqueo que remove_security_key, para que dos cambios a la vez no se salten la regla.
  SELECT enforced INTO v_enforced FROM public.security_key_policies WHERE tenant_id=OLD.tenant_id FOR UPDATE;
  IF COALESCE(v_enforced,false) AND NOT EXISTS(SELECT 1 FROM public.security_key_credentials c
      JOIN public.tenant_memberships m ON m.tenant_id=c.tenant_id AND m.user_id=c.user_id AND m.role='tenant_admin' AND m.status='active'
      WHERE c.tenant_id=OLD.tenant_id) THEN
    RAISE EXCEPTION 'LAST_ADMIN_KEY' USING ERRCODE='22023';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.keep_admin_security_key() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
-- Los triggers corren en orden alfabético: este va antes que security_key_members, para avisar sin pedir la llave.
CREATE TRIGGER security_key_last_admin_update AFTER UPDATE ON public.tenant_memberships
  FOR EACH ROW WHEN (OLD.role='tenant_admin' AND OLD.status='active' AND (NEW.role<>'tenant_admin' OR NEW.status<>'active'))
  EXECUTE FUNCTION app_private.keep_admin_security_key();
--> statement-breakpoint
CREATE TRIGGER security_key_last_admin_delete AFTER DELETE ON public.tenant_memberships
  FOR EACH ROW WHEN (OLD.role='tenant_admin' AND OLD.status='active') EXECUTE FUNCTION app_private.keep_admin_security_key();
