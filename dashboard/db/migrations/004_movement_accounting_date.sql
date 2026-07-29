ALTER TABLE movements
  ALTER COLUMN post_date TYPE DATE
  USING (post_date AT TIME ZONE 'UTC')::date;
