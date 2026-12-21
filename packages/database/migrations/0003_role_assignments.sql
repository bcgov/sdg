CREATE TABLE "core"."openfga_store" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"store_id" text NOT NULL,
	"model_id" text NOT NULL,
	"model_hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "openfga_store_singleton_check" CHECK ("core"."openfga_store"."singleton")
);
--> statement-breakpoint
CREATE TABLE "core"."role_assignment_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "core"."role_assignment_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"subject_principal_id" uuid NOT NULL,
	"relation" text NOT NULL,
	"object_type" text NOT NULL,
	"object_id" text NOT NULL,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_principal_id" uuid,
	"actor_name" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "role_assignment_events_action_check" CHECK ("core"."role_assignment_events"."action" in ('grant', 'revoke')),
	CONSTRAINT "role_assignment_events_status_check" CHECK ("core"."role_assignment_events"."status" in ('pending', 'applied', 'failed')),
	CONSTRAINT "role_assignment_events_actor_kind_check" CHECK ("core"."role_assignment_events"."actor_kind" in ('principal', 'system', 'bootstrap')),
	CONSTRAINT "role_assignment_events_actor_principal_check" CHECK (("core"."role_assignment_events"."actor_kind" = 'principal') = ("core"."role_assignment_events"."actor_principal_id" is not null))
);
--> statement-breakpoint
CREATE INDEX "role_assignment_events_subject_id_idx" ON "core"."role_assignment_events" USING btree ("subject_principal_id","id");--> statement-breakpoint
CREATE INDEX "role_assignment_events_pending_idx" ON "core"."role_assignment_events" USING btree ("relation","object_type","object_id","subject_principal_id") WHERE "core"."role_assignment_events"."status" = 'pending';