ALTER TABLE "core"."role_assignment_events" DROP CONSTRAINT "role_assignment_events_status_check";--> statement-breakpoint
CREATE INDEX "role_assignment_events_object_created_at_idx" ON "core"."role_assignment_events" USING btree ("object_type","object_id","created_at","id");--> statement-breakpoint
ALTER TABLE "core"."role_assignment_events" ADD CONSTRAINT "role_assignment_events_status_check" CHECK ("core"."role_assignment_events"."status" in ('pending', 'applied', 'failed', 'abandoned'));--> statement-breakpoint
-- Hand-added: before this release a failed row meant the change never reached OpenFGA and nothing changed; failed now
-- means "saved, not yet in OpenFGA". Every failed row here predates that, so mark it abandoned: kept, never shown or applied.
UPDATE "core"."role_assignment_events" SET "status" = 'abandoned' WHERE "status" = 'failed';
