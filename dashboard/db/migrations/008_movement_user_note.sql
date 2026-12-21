-- Detalle personal por movimiento para conservar contexto sin crear categorías fragmentadas.
ALTER TABLE movements
  ADD COLUMN IF NOT EXISTS user_note TEXT;
