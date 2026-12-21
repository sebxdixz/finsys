-- Subcategorías opcionales por movimiento y regla para análisis detallados sin fragmentar categorías macro.
ALTER TABLE movements
  ADD COLUMN IF NOT EXISTS subcategory TEXT;

ALTER TABLE category_rules
  ADD COLUMN IF NOT EXISTS subcategory TEXT;
