-- Higher sort_order is listed first (newest models on top).
ALTER TABLE public.product_models ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
