-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key","windowStart")
);

-- CreateIndex
CREATE INDEX "RateLimit_windowStart_idx" ON "RateLimit"("windowStart");


-- No policies and no grants: the application roles cannot read a counter, let alone reset one.
ALTER TABLE "RateLimit" ENABLE ROW LEVEL SECURITY;

-- Count one hit in the current fixed window and return the total so far.
CREATE FUNCTION rate_limit_hit(p_key text, p_window_seconds integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now timestamp := now() AT TIME ZONE 'utc';
  v_start timestamp;
  v_hits integer;
BEGIN
  v_start := to_timestamp(
    floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
  ) AT TIME ZONE 'utc';

  INSERT INTO "RateLimit" ("key", "windowStart") VALUES (p_key, v_start)
  ON CONFLICT ("key", "windowStart") DO UPDATE SET "hits" = "RateLimit"."hits" + 1
  RETURNING "hits" INTO v_hits;

  -- Now and then, drop windows that can no longer matter.
  IF random() < 0.01 THEN
    DELETE FROM "RateLimit" WHERE "windowStart" < v_now - interval '2 days';
  END IF;

  RETURN v_hits;
END
$$;

REVOKE ALL ON FUNCTION rate_limit_hit(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rate_limit_hit(text, integer) TO keyline_app, keyline_worker;
