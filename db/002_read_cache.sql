CREATE TABLE IF NOT EXISTS steelman_read_cache (
  cache_key text PRIMARY KEY,
  payload jsonb NOT NULL,
  checked_at bigint NOT NULL,
  fresh_until bigint NOT NULL,
  retain_until bigint NOT NULL,
  CHECK (checked_at <= fresh_until AND fresh_until <= retain_until)
);

CREATE INDEX IF NOT EXISTS steelman_read_cache_expiration ON steelman_read_cache (retain_until);
