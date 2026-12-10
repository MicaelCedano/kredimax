-- Separate electric scooters (pasolas) from electric motors in the catalog.
ALTER TABLE product_models DROP CONSTRAINT IF EXISTS product_models_category_check;
ALTER TABLE product_models ADD CONSTRAINT product_models_category_check
  CHECK (category IN ('phone','tv','console','motor','pasola','other'));

UPDATE product_models SET category = 'pasola'
WHERE category = 'motor' AND brand = 'MIUI' AND model IN ('Tank','Yoshi','Bumblebee','Flash');
