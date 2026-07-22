CREATE TABLE IF NOT EXISTS movement_classification_history (
  id BIGSERIAL PRIMARY KEY,
  movement_id TEXT NOT NULL,
  previous_category TEXT,
  category TEXT NOT NULL,
  previous_category_source TEXT,
  category_source TEXT NOT NULL,
  previous_needs_review BOOLEAN,
  needs_review BOOLEAN NOT NULL,
  classification_reason TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movement_classification_history_movement
  ON movement_classification_history(movement_id, changed_at DESC);

CREATE OR REPLACE FUNCTION record_movement_classification_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF ROW(OLD.category, OLD.category_source, OLD.needs_review)
       IS DISTINCT FROM ROW(NEW.category, NEW.category_source, NEW.needs_review) THEN
    INSERT INTO movement_classification_history (
      movement_id, previous_category, category,
      previous_category_source, category_source,
      previous_needs_review, needs_review, classification_reason
    ) VALUES (
      NEW.id, OLD.category, NEW.category,
      OLD.category_source, NEW.category_source,
      OLD.needs_review, NEW.needs_review, NEW.classification_reason
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS movement_classification_history_trigger ON movements;
CREATE TRIGGER movement_classification_history_trigger
AFTER UPDATE OF category, category_source, needs_review ON movements
FOR EACH ROW
EXECUTE FUNCTION record_movement_classification_change();

INSERT INTO movement_classification_history (
  movement_id, previous_category, category,
  previous_category_source, category_source,
  previous_needs_review, needs_review, classification_reason
)
SELECT
  m.id, NULL, m.category,
  NULL, m.category_source,
  NULL, m.needs_review, 'Estado inicial antes del historial de clasificaciones'
FROM movements m
WHERE NOT EXISTS (
  SELECT 1 FROM movement_classification_history h WHERE h.movement_id=m.id
);
