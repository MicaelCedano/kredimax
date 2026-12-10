-- Storage capacities (GB) offered by each catalog model; 1024 = 1 TB.
ALTER TABLE public.product_models ADD COLUMN IF NOT EXISTS storage_options integer[] NOT NULL DEFAULT '{}';
