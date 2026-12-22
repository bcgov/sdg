CREATE TABLE "core"."authz_cutover" (
	"role" text PRIMARY KEY NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"holder_count" integer NOT NULL,
	CONSTRAINT "authz_cutover_role_check" CHECK ("core"."authz_cutover"."role" in ('console-admin', 'portal-user'))
);
--> statement-breakpoint
CREATE TABLE "core"."principal_roles" (
	"principal_id" uuid NOT NULL,
	"role" text NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"sync" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "principal_roles_pkey" PRIMARY KEY("principal_id","role"),
	CONSTRAINT "principal_roles_role_check" CHECK ("core"."principal_roles"."role" in ('console-admin', 'console-staff', 'portal-user')),
	CONSTRAINT "principal_roles_state_check" CHECK ("core"."principal_roles"."state" in ('active', 'revoked')),
	CONSTRAINT "principal_roles_sync_check" CHECK ("core"."principal_roles"."sync" in ('synced', 'pending'))
);
--> statement-breakpoint
CREATE TABLE "core"."workspace_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "core"."workspace_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_principal_id" uuid,
	"actor_name" text,
	"before" text,
	"after" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_events_kind_check" CHECK ("core"."workspace_events"."kind" in ('created', 'renamed', 'description-changed', 'archived', 'restored', 'sync-repaired')),
	CONSTRAINT "workspace_events_actor_kind_check" CHECK ("core"."workspace_events"."actor_kind" in ('principal', 'system')),
	CONSTRAINT "workspace_events_actor_principal_check" CHECK (("core"."workspace_events"."actor_kind" = 'principal') = ("core"."workspace_events"."actor_principal_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "core"."workspace_members" (
	"workspace_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"role" text NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"sync" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_pkey" PRIMARY KEY("workspace_id","principal_id"),
	CONSTRAINT "workspace_members_role_check" CHECK ("core"."workspace_members"."role" in ('admin', 'editor', 'viewer')),
	CONSTRAINT "workspace_members_state_check" CHECK ("core"."workspace_members"."state" in ('active', 'revoked')),
	CONSTRAINT "workspace_members_sync_check" CHECK ("core"."workspace_members"."sync" in ('synced', 'pending'))
);
--> statement-breakpoint
CREATE TABLE "core"."workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"sync" text DEFAULT 'pending' NOT NULL,
	"created_by_principal_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_status_check" CHECK ("core"."workspaces"."status" in ('active', 'archived')),
	CONSTRAINT "workspaces_sync_check" CHECK ("core"."workspaces"."sync" in ('synced', 'pending'))
);
--> statement-breakpoint
ALTER TABLE "core"."principal_roles" ADD CONSTRAINT "principal_roles_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "core"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "core"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."workspace_members" ADD CONSTRAINT "workspace_members_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "core"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "principal_roles_role_idx" ON "core"."principal_roles" USING btree ("role","principal_id");--> statement-breakpoint
CREATE INDEX "principal_roles_pending_idx" ON "core"."principal_roles" USING btree ("principal_id") WHERE "core"."principal_roles"."sync" = 'pending';--> statement-breakpoint
CREATE INDEX "workspace_events_workspace_id_idx" ON "core"."workspace_events" USING btree ("workspace_id","id");--> statement-breakpoint
CREATE INDEX "workspace_members_principal_id_idx" ON "core"."workspace_members" USING btree ("principal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_name_lower_key" ON "core"."workspaces" USING btree (lower("name"));--> statement-breakpoint
-- Hand-added (KTD14): the console's staff gate ships off. No feature_flag_events row: it requires an actor.
INSERT INTO "core"."feature_flags" ("key", "description", "enabled", "rollout_pct", "audience") VALUES ('self_service', 'Lets staff who are not console admins into the console.', false, 0, 'console') ON CONFLICT ("key") DO NOTHING;
