-- D69: the token_version whose key is a short one (asked for with remember: false); null for a long key. Additive: every
-- existing device keeps its long key and its long rules. The partial index serves the prune's short-key clause.
ALTER TABLE "devices" ADD COLUMN "short_key_version" integer;--> statement-breakpoint
CREATE INDEX "devices_short_key_expires_idx" ON "devices" USING btree ("token_expires_at") WHERE "devices"."short_key_version" = "devices"."token_version";