-- Correo electrónico del cliente (se muestra en el contrato).
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS email text;
