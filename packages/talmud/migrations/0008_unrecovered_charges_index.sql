-- The job that recovers missing charges runs every five minutes and usually
-- finds none, but it read every row the app ever wrote (about 512,000, 2.2
-- seconds) to learn that. While it ran, other reads and writes failed with
-- "D1 DB is overloaded". This index holds only the calls still missing a
-- charge. Its WHERE must match the one in reconcileBilling.
CREATE INDEX billing_attempts_to_recover ON billing_attempts(app, key_hash, started_at)
WHERE charge_id IS NULL AND gateway_hit = 0 AND provider_id IS NOT NULL;
