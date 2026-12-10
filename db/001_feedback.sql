CREATE TABLE IF NOT EXISTS steelman_feedback (
  visitor_hash text NOT NULL,
  thesis_id bigint NOT NULL CHECK (thesis_id > 0),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'recorded', 'rejected', 'unknown')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_hash, thesis_id)
);

CREATE TABLE IF NOT EXISTS steelman_rate_limits (
  bucket text PRIMARY KEY,
  requests integer NOT NULL CHECK (requests > 0),
  resets_at timestamptz NOT NULL
);
