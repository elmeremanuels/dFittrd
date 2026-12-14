ALTER TABLE "devices" ADD COLUMN "token_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "devices_last_seen_idx" ON "devices" USING btree ("last_seen_at");--> statement-breakpoint
CREATE INDEX "devices_token_expires_idx" ON "devices" USING btree ("token_expires_at");--> statement-breakpoint
CREATE INDEX "try_sessions_device_idx" ON "try_sessions" USING btree ("device_id") WHERE "try_sessions"."device_id" is not null;--> statement-breakpoint
CREATE INDEX "usage_events_device_idx" ON "usage_events" USING btree ("device_id") WHERE "usage_events"."device_id" is not null;--> statement-breakpoint
CREATE INDEX "usage_events_erased_deck_idx" ON "usage_events" USING btree ("id") WHERE "usage_events"."device_id" is null and "usage_events"."idempotency_key" like 'deck:%';--> statement-breakpoint
-- D68: token_expires_at must belong to the device's newest token, or be null. An api from before D68 (still serving
-- while this deploy switches over, or after a rollback) rotates a token without writing the column; this trigger then
-- sets it back to null, and the dead-device prune falls back on last_seen_at plus the longest possible token life.
CREATE FUNCTION "devices_token_expiry_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."token_version" IS DISTINCT FROM OLD."token_version" AND NEW."token_expires_at" IS NOT DISTINCT FROM OLD."token_expires_at" THEN
    NEW."token_expires_at" := NULL;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "devices_token_expiry_guard" BEFORE UPDATE ON "devices" FOR EACH ROW EXECUTE FUNCTION "devices_token_expiry_guard"();
