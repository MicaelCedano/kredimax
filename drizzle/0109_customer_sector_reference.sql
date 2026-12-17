-- Sector / ciudad o municipio y referencia cercana de la vivienda del cliente (se muestran en el contrato).
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS sector text, ADD COLUMN IF NOT EXISTS home_reference text;
