CREATE TABLE "core"."organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text,
	"name" jsonb NOT NULL,
	"alternative_names" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"type" text,
	"spatial" text NOT NULL,
	"parent_id" uuid,
	"description" jsonb,
	"homepage" text,
	"telephone" text,
	"email" text,
	"contact_page" text,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_name_check" CHECK ("core"."organizations"."name" is null or coalesce("core"."organizations"."name" ->> 'en', '') <> ''),
	CONSTRAINT "organizations_description_check" CHECK ("core"."organizations"."description" is null or coalesce("core"."organizations"."description" ->> 'en', '') <> ''),
	CONSTRAINT "organizations_parent_check" CHECK ("core"."organizations"."parent_id" <> "core"."organizations"."id")
);
--> statement-breakpoint
CREATE TABLE "core"."service_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "core"."service_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"service_id" uuid NOT NULL,
	"version_id" uuid,
	"kind" text NOT NULL,
	"service_name" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_principal_id" uuid,
	"actor_name" text,
	"author_principal_id" uuid,
	"author_name" text,
	"reason" text,
	"before" text,
	"after" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_events_kind_check" CHECK ("core"."service_events"."kind" in ('created', 'imported', 'draft-started', 'submitted', 'withdrawn', 'returned', 'published', 'unpublished', 'republished', 'draft-discarded', 'moved', 'deleted')),
	CONSTRAINT "service_events_actor_kind_check" CHECK ("core"."service_events"."actor_kind" in ('principal', 'bootstrap')),
	CONSTRAINT "service_events_actor_principal_check" CHECK (("core"."service_events"."actor_kind" = 'principal') = ("core"."service_events"."actor_principal_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_concepts" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"property" text NOT NULL,
	"code" text NOT NULL,
	CONSTRAINT "service_version_concepts_pkey" PRIMARY KEY("version_id","property","position"),
	CONSTRAINT "service_version_concepts_property_check" CHECK ("core"."service_version_concepts"."property" in ('addressee', 'spatial', 'isGroupedBy'))
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_organizations" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"organization_id" uuid NOT NULL,
	CONSTRAINT "service_version_organizations_pkey" PRIMARY KEY("version_id","position")
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_related" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"related_service_id" uuid NOT NULL,
	CONSTRAINT "service_version_related_pkey" PRIMARY KEY("version_id","position")
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_channels" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"type" text NOT NULL,
	"description" jsonb,
	"access_url" text,
	"opening_hours" jsonb,
	CONSTRAINT "service_version_channels_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_channels_description_check" CHECK ("core"."service_version_channels"."description" is null or coalesce("core"."service_version_channels"."description" ->> 'en', '') <> ''),
	CONSTRAINT "service_version_channels_opening_hours_check" CHECK ("core"."service_version_channels"."opening_hours" is null or coalesce("core"."service_version_channels"."opening_hours" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_contacts" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"telephone" text,
	"email" text,
	"contact_page" text,
	"opening_hours" jsonb,
	CONSTRAINT "service_version_contacts_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_contacts_content_check" CHECK (num_nonnulls("core"."service_version_contacts"."telephone", "core"."service_version_contacts"."email", "core"."service_version_contacts"."contact_page") > 0),
	CONSTRAINT "service_version_contacts_opening_hours_check" CHECK ("core"."service_version_contacts"."opening_hours" is null or coalesce("core"."service_version_contacts"."opening_hours" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_costs" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"value" numeric(10, 2),
	"description" jsonb,
	CONSTRAINT "service_version_costs_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_costs_value_check" CHECK ("core"."service_version_costs"."value" >= 0),
	CONSTRAINT "service_version_costs_content_check" CHECK ("core"."service_version_costs"."value" is not null or "core"."service_version_costs"."description" is not null),
	CONSTRAINT "service_version_costs_description_check" CHECK ("core"."service_version_costs"."description" is null or coalesce("core"."service_version_costs"."description" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_documents" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"type" text,
	"custom_name" jsonb,
	"description" jsonb,
	CONSTRAINT "service_version_documents_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_documents_name_check" CHECK ("core"."service_version_documents"."custom_name" is null or coalesce("core"."service_version_documents"."custom_name" ->> 'en', '') <> ''),
	CONSTRAINT "service_version_documents_one_name_check" CHECK (("core"."service_version_documents"."type" is null) <> ("core"."service_version_documents"."custom_name" is null)),
	CONSTRAINT "service_version_documents_description_check" CHECK ("core"."service_version_documents"."description" is null or coalesce("core"."service_version_documents"."description" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_legal_resources" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"name" jsonb NOT NULL,
	"url" text,
	CONSTRAINT "service_version_legal_resources_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_legal_resources_name_check" CHECK ("core"."service_version_legal_resources"."name" is null or coalesce("core"."service_version_legal_resources"."name" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_outputs" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"type" text NOT NULL,
	"name" jsonb NOT NULL,
	"description" jsonb,
	CONSTRAINT "service_version_outputs_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_outputs_name_check" CHECK ("core"."service_version_outputs"."name" is null or coalesce("core"."service_version_outputs"."name" ->> 'en', '') <> ''),
	CONSTRAINT "service_version_outputs_description_check" CHECK ("core"."service_version_outputs"."description" is null or coalesce("core"."service_version_outputs"."description" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_version_requirements" (
	"version_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"type" text NOT NULL,
	"description" jsonb,
	CONSTRAINT "service_version_requirements_pkey" PRIMARY KEY("version_id","position"),
	CONSTRAINT "service_version_requirements_description_check" CHECK ("core"."service_version_requirements"."description" is null or coalesce("core"."service_version_requirements"."description" ->> 'en', '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."service_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"name" jsonb NOT NULL,
	"description" jsonb,
	"processing_time" text,
	"eligibility_answer" text,
	"documents_answer" text,
	"cost_answer" text,
	"return_comment" text,
	"created_by_principal_id" uuid,
	"edited_by_principal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "service_versions_state_check" CHECK ("core"."service_versions"."state" in ('draft', 'in_review', 'published', 'superseded')),
	CONSTRAINT "service_versions_name_check" CHECK ("core"."service_versions"."name" is null or coalesce("core"."service_versions"."name" ->> 'en', '') <> ''),
	CONSTRAINT "service_versions_description_check" CHECK ("core"."service_versions"."description" is null or coalesce("core"."service_versions"."description" ->> 'en', '') <> ''),
	CONSTRAINT "service_versions_processing_time_check" CHECK ("core"."service_versions"."processing_time" ~ '^P([1-9][0-9]{0,3}[DMY]|T[1-9][0-9]{0,3}[HM])$'),
	CONSTRAINT "service_versions_eligibility_answer_check" CHECK ("core"."service_versions"."eligibility_answer" in ('listed', 'none', 'depends')),
	CONSTRAINT "service_versions_documents_answer_check" CHECK ("core"."service_versions"."documents_answer" in ('listed', 'none', 'depends')),
	CONSTRAINT "service_versions_cost_answer_check" CHECK ("core"."service_versions"."cost_answer" in ('listed', 'none', 'depends')),
	CONSTRAINT "service_versions_published_at_check" CHECK (("core"."service_versions"."state" in ('published', 'superseded')) = ("core"."service_versions"."published_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "core"."services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source_type" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'unpublished' NOT NULL,
	"published_version_id" uuid,
	"first_published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "services_source_type_check" CHECK ("core"."services"."source_type" in ('manual', 'external')),
	CONSTRAINT "services_status_check" CHECK ("core"."services"."status" in ('unpublished', 'published')),
	CONSTRAINT "services_published_check" CHECK ("core"."services"."status" <> 'published' or "core"."services"."published_version_id" is not null),
	CONSTRAINT "services_first_published_check" CHECK (("core"."services"."published_version_id" is null) = ("core"."services"."first_published_at" is null))
);
--> statement-breakpoint
ALTER TABLE "core"."organizations" ADD CONSTRAINT "organizations_parent_id_organizations_id_fk" FOREIGN KEY ("parent_id") REFERENCES "core"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_concepts" ADD CONSTRAINT "service_version_concepts_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_organizations" ADD CONSTRAINT "service_version_organizations_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_organizations" ADD CONSTRAINT "service_version_organizations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "core"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_related" ADD CONSTRAINT "service_version_related_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_related" ADD CONSTRAINT "service_version_related_related_service_id_services_id_fk" FOREIGN KEY ("related_service_id") REFERENCES "core"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_channels" ADD CONSTRAINT "service_version_channels_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_contacts" ADD CONSTRAINT "service_version_contacts_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_costs" ADD CONSTRAINT "service_version_costs_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_documents" ADD CONSTRAINT "service_version_documents_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_legal_resources" ADD CONSTRAINT "service_version_legal_resources_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_outputs" ADD CONSTRAINT "service_version_outputs_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_version_requirements" ADD CONSTRAINT "service_version_requirements_version_id_service_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "core"."service_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."service_versions" ADD CONSTRAINT "service_versions_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "core"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."services" ADD CONSTRAINT "services_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "core"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."services" ADD CONSTRAINT "services_published_version_id_service_versions_id_fk" FOREIGN KEY ("published_version_id") REFERENCES "core"."service_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_identifier_key" ON "core"."organizations" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_name_lower_key" ON "core"."organizations" USING btree (lower("name" ->> 'en'));--> statement-breakpoint
CREATE INDEX "service_events_service_id_idx" ON "core"."service_events" USING btree ("service_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_version_concepts_key" ON "core"."service_version_concepts" USING btree ("version_id","property","code");--> statement-breakpoint
CREATE UNIQUE INDEX "service_version_organizations_key" ON "core"."service_version_organizations" USING btree ("version_id","organization_id");--> statement-breakpoint
CREATE INDEX "service_version_organizations_organization_id_idx" ON "core"."service_version_organizations" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_version_related_key" ON "core"."service_version_related" USING btree ("version_id","related_service_id");--> statement-breakpoint
CREATE INDEX "service_version_related_service_id_idx" ON "core"."service_version_related" USING btree ("related_service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_versions_open_key" ON "core"."service_versions" USING btree ("service_id") WHERE "core"."service_versions"."state" in ('draft', 'in_review');--> statement-breakpoint
CREATE UNIQUE INDEX "service_versions_published_key" ON "core"."service_versions" USING btree ("service_id") WHERE "core"."service_versions"."state" = 'published';--> statement-breakpoint
CREATE INDEX "service_versions_service_id_idx" ON "core"."service_versions" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "services_workspace_id_idx" ON "core"."services" USING btree ("workspace_id");--> statement-breakpoint
-- Hand-added: the current public bodies in the BC Public Bodies Registry (read 2026-12-23), each keeping its registry id.
INSERT INTO "core"."organizations" ("id", "identifier", "name", "alternative_names", "type", "spatial") VALUES
	('019c298d-6d2e-7b1b-af5e-ebb5cab34140', '019c298d-6d2e-7b1b-af5e-ebb5cab34140', '{"en": "Applied Science Technologists and Technicians of BC"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7dae-a59a-ea488b1bba82', '019c298d-6d2e-7dae-a59a-ea488b1bba82', '{"en": "Architectural Institute of BC"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7630-a11f-2e9a3ded55c7', '019c298d-6d2e-7630-a11f-2e9a3ded55c7', '{"en": "Association of BC Land Surveyors"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-74b4-b1d8-e05ec8a3128c', '019c298d-6d2e-74b4-b1d8-e05ec8a3128c', '{"en": "Association of British Columbia Forest Professionals"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7fbe-872a-a656abdf4329', '019c298d-6d2e-7fbe-872a-a656abdf4329', '{"en": "Association of Professional Engineers and Geoscientists of BC (Engineers and Geoscientists BC)"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-799e-8f67-5164fb81f73c', '019c298d-6d2e-799e-8f67-5164fb81f73c', '{"en": "BC Arts Council"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2e-7e3b-83bf-133916b80258', '019c298d-6d2e-7e3b-83bf-133916b80258', '{"en": "BC Assessment Authority"}', '[{"en": "BCAA"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2e-77fa-a53f-32e9e162eb25', '019c298d-6d2e-77fa-a53f-32e9e162eb25', '{"en": "BC Broiler Hatching Egg Commission"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7702-9be7-899ca613f709', '019c298d-6d2e-7702-9be7-899ca613f709', '{"en": "BC Chicken Marketing Board"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-79e2-a302-681e6a793a94', '019c298d-6d2e-79e2-a302-681e6a793a94', '{"en": "BC College of Social Workers"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7775-8f66-427c2849b0f6', '019c298d-6d2e-7775-8f66-427c2849b0f6', '{"en": "BC Cranberry Marketing Commission"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2e-7e79-befe-ea50e1913b54', '019c298d-6d2e-7e79-befe-ea50e1913b54', '{"en": "BC Egg Marketing Board"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-75d5-af7b-0ef26f679308', '019c298d-6d2f-75d5-af7b-0ef26f679308', '{"en": "BC Family Maintenance Agency"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-79ab-86db-adefe1d8ff21', '019c298d-6d2f-79ab-86db-adefe1d8ff21', '{"en": "BC Ferry Commission"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-77ed-9181-75ca25e07b51', '019c298d-6d2f-77ed-9181-75ca25e07b51', '{"en": "BC Financial Services Authority"}', '[{"en": "FSA"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7189-a1b6-69ab964978f4', '019c298d-6d2f-7189-a1b6-69ab964978f4', '{"en": "BC Games Society"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7110-b0a1-a29c27f7c28c', '019c298d-6d2f-7110-b0a1-a29c27f7c28c', '{"en": "BC Hog Marketing Commission"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7c38-8793-31317ba7ddbc', '019c298d-6d2f-7c38-8793-31317ba7ddbc', '{"en": "BC Housing Management Commission"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7170-be6a-97344266f8fc', '019c298d-6d2f-7170-be6a-97344266f8fc', '{"en": "BC Hydro and Power Authority"}', '[{"en": "BCHP"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7bbf-9ca1-e3c5f8dbe136', '019c298d-6d2f-7bbf-9ca1-e3c5f8dbe136', '{"en": "BC Infrastructure Benefits"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7fc0-8df8-3e2484afd4da', '019c298d-6d2f-7fc0-8df8-3e2484afd4da', '{"en": "BC Institute of Agrologists"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7fb6-af10-dc2f5e6ec109', '019c298d-6d2f-7fb6-af10-dc2f5e6ec109', '{"en": "BC Land Title and Survey Authority"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7682-ad3f-a12b503e862b', '019c298d-6d2f-7682-ad3f-a12b503e862b', '{"en": "BC Lottery Corporation"}', '[{"en": "BCLC"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7379-8dc8-f13ca38bf94c', '019c298d-6d2f-7379-8dc8-f13ca38bf94c', '{"en": "BC Milk Marketing Board"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7c9f-b719-a4bf007deb71', '019c298d-6d2f-7c9f-b719-a4bf007deb71', '{"en": "BC Pavilion Corporation"}', '[{"en": "BCPC"}]', 'crown-corporation', 'british-columbia'),
	('019be1ec-a678-70ff-807c-f49bdd001a46', '019be1ec-a678-70ff-807c-f49bdd001a46', '{"en": "BC Public Service Agency"}', '[]', 'central-agency', 'british-columbia'),
	('019c298d-6d2f-7dd9-96b1-79cd64e96a3f', '019c298d-6d2f-7dd9-96b1-79cd64e96a3f', '{"en": "BC Railway Company"}', '[{"en": "BCR"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-79ca-9db3-0ba9213d8068', '019c298d-6d2f-79ca-9db3-0ba9213d8068', '{"en": "BC Securities Commission"}', '[{"en": "BCS"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7ead-b6bd-09b563703cfe', '019c298d-6d2f-7ead-b6bd-09b563703cfe', '{"en": "BC Teachers'' Council"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7b27-8b4b-0a63fa340d8a', '019c298d-6d2f-7b27-8b4b-0a63fa340d8a', '{"en": "BC Turkey Marketing Board"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-703b-9c6c-e1ddbe57e8b2', '019c298d-6d2f-703b-9c6c-e1ddbe57e8b2', '{"en": "BC Vegetable Marketing Commission"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7fac-b138-01aed6360115', '019c298d-6d2f-7fac-b138-01aed6360115', '{"en": "Board of Examiners - BC Society of Landscape Architects"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7162-9796-4848dc38a41a', '019c298d-6d2f-7162-9796-4848dc38a41a', '{"en": "Board of Examiners of the BC Registered Music Teachers Association"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7afa-b03e-479ef785f18f', '019c298d-6d2f-7afa-b03e-479ef785f18f', '{"en": "British Columbia Container Trucking Commissioner"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7e85-baa6-9305f0567cd1', '019c298d-6d2f-7e85-baa6-9305f0567cd1', '{"en": "British Columbia Energy Regulator"}', '[{"en": "BCER"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7747-b793-db745b92a380', '019c298d-6d2f-7747-b793-db745b92a380', '{"en": "British Columbia Transit"}', '[{"en": "BCT"}]', 'crown-corporation', 'british-columbia'),
	('019c8c4a-1ecd-79ac-a868-83437589c18f', '019c8c4a-1ecd-79ac-a868-83437589c18f', '{"en": "Canada Revenue Agency"}', '[{"en": "CRA"}]', 'federal', 'canada'),
	('019c298d-6d2f-7d3f-8fa5-8c6313dbddd3', '019c298d-6d2f-7d3f-8fa5-8c6313dbddd3', '{"en": "Chartered Professional Accountants of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-706b-ae2d-bdc17c04d145', '019c298d-6d2f-706b-ae2d-bdc17c04d145', '{"en": "College of Applied Biology (College of Applied Biologists)"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7201-9eff-de8dc35b0399', '019c298d-6d2f-7201-9eff-de8dc35b0399', '{"en": "Columbia Basin Trust"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-77a7-b107-42476d38da3e', '019c298d-6d2f-77a7-b107-42476d38da3e', '{"en": "Columbia Power Corporation"}', '[{"en": "CPC"}]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7ac8-9002-d768b7603279', '019c298d-6d2f-7ac8-9002-d768b7603279', '{"en": "Community Living British Columbia"}', '[{"en": "CLBC"}]', 'crown-corporation', 'british-columbia'),
	('019be1ec-a678-78a9-98fa-d2ddb4a4c3ef', '019be1ec-a678-78a9-98fa-d2ddb4a4c3ef', '{"en": "Compliance & Enforcement Collaborative"}', '[]', 'central-agency', 'british-columbia'),
	('019be1ec-a678-7c25-b7f1-29b60ca9427b', '019be1ec-a678-7c25-b7f1-29b60ca9427b', '{"en": "Connected Services BC"}', '[]', 'central-agency', 'british-columbia'),
	('019c298d-6d2f-7b50-9029-02c5055bd448', '019c298d-6d2f-7b50-9029-02c5055bd448', '{"en": "Consumer Protection BC"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019be1ec-a678-7afa-a2f9-cda4ac5b95e5', '019be1ec-a678-7afa-a2f9-cda4ac5b95e5', '{"en": "Corporate Information and Records Management Office"}', '[]', 'central-agency', 'british-columbia'),
	('019be1ec-a678-78e5-ae7c-16ae5f917bc1', '019be1ec-a678-78e5-ae7c-16ae5f917bc1', '{"en": "Crown Agencies Secretariat"}', '[]', 'central-agency', 'british-columbia'),
	('019c298d-6d2f-7661-b732-e9730f6c0681', '019c298d-6d2f-7661-b732-e9730f6c0681', '{"en": "Destination British Columbia"}', '[{"en": "DBC"}]', 'crown-corporation', 'british-columbia'),
	('01a06e2c-1511-718e-b171-62ba0458b8f6', '01a06e2c-1511-718e-b171-62ba0458b8f6', '{"en": "Elections BC"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('019c298d-6d2f-7f23-8f15-39616e99dbec', '019c298d-6d2f-7f23-8f15-39616e99dbec', '{"en": "Emergency Medical Assistants Licensing Board"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298d-6d2f-7330-8124-be1779d33eae', '019c298d-6d2f-7330-8124-be1779d33eae', '{"en": "First Peoples'' Heritage, Language and Culture Council"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298d-6d2f-7bf6-a5dd-a1be7596d7c9', '019c298d-6d2f-7bf6-a5dd-a1be7596d7c9', '{"en": "Forestry Innovation Investment Ltd."}', '[{"en": "FII"}]', 'crown-corporation', 'british-columbia'),
	('019be1ec-a678-7d99-af7a-9803682565f2', '019be1ec-a678-7d99-af7a-9803682565f2', '{"en": "Government Chief Risk Office"}', '[]', 'central-agency', 'british-columbia'),
	('019be1ec-a678-7a1d-9dbe-b71e3bfc4180', '019be1ec-a678-7a1d-9dbe-b71e3bfc4180', '{"en": "Government Communications and Public Engagement"}', '[]', 'central-agency', 'british-columbia'),
	('019be1ec-a678-79d9-8ed0-e9382bd07029', '019be1ec-a678-79d9-8ed0-e9382bd07029', '{"en": "Government Security Office"}', '[]', 'central-agency', 'british-columbia'),
	('019cbab5-01c3-7876-9eef-6b19f8dcb4c9', '019cbab5-01c3-7876-9eef-6b19f8dcb4c9', '{"en": "INBC Investment Corp."}', '[{"en": "INBC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7eb0-b60e-8b4ea1b15b3b', '019c298e-2cda-7eb0-b60e-8b4ea1b15b3b', '{"en": "Infrastructure British Columbia - BC Inc."}', '[{"en": "IBC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7950-93f5-7c24844a69f8', '019c298e-2cda-7950-93f5-7c24844a69f8', '{"en": "Innovate BC"}', '[{"en": "BCIC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7ae3-abf9-01e8d2c83bc4', '019c298e-2cda-7ae3-abf9-01e8d2c83bc4', '{"en": "Insurance Corporation of British Columbia"}', '[{"en": "ICBC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-77fa-a38f-a8fc14e96e6d', '019c298e-2cda-77fa-a38f-a8fc14e96e6d', '{"en": "Insurance Council of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019be1ec-a678-720a-a81f-4590b3a8a6c8', '019be1ec-a678-720a-a81f-4590b3a8a6c8', '{"en": "Intergovernmental Relations Secretariat"}', '[]', 'central-agency', 'british-columbia'),
	('019c298e-2cda-785f-9581-bdbcda170c15', '019c298e-2cda-785f-9581-bdbcda170c15', '{"en": "Knowledge Network Corporation"}', '[{"en": "KWNC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-73bd-9c30-1192c9c0e2fd', '019c298e-2cda-73bd-9c30-1192c9c0e2fd', '{"en": "Law Society of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-7982-a3aa-69bca11c763d', '019c298e-2cda-7982-a3aa-69bca11c763d', '{"en": "Legal Services Society (Legal Aid BC)"}', '[{"en": "LSS"}]', 'crown-corporation', 'british-columbia'),
	('019cbf03-844b-75d9-afa8-35392f40578e', '019cbf03-844b-75d9-afa8-35392f40578e', '{"en": "Ministry of Agriculture and Food"}', '[{"en": "AF"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7d83-8203-3d3ecf3bcf1d', '019cbf03-844b-7d83-8203-3d3ecf3bcf1d', '{"en": "Ministry of Attorney General"}', '[{"en": "AG"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-78bb-8d4c-055dac42e046', '019cbf03-844b-78bb-8d4c-055dac42e046', '{"en": "Ministry of Children and Family Development"}', '[{"en": "MCF"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-73fe-9c96-74e0e76b5c27', '019cbf03-844b-73fe-9c96-74e0e76b5c27', '{"en": "Ministry of Citizens'' Services"}', '[{"en": "CITZ"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7a85-bac9-549476bcbc18', '019cbf03-844b-7a85-bac9-549476bcbc18', '{"en": "Ministry of Education and Child Care"}', '[{"en": "ECC"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-76f0-9f64-60215a532fc7', '019cbf03-844b-76f0-9f64-60215a532fc7', '{"en": "Ministry of Emergency Management and Climate Readiness"}', '[{"en": "EMCR"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7a89-97ef-2b4c03dc47f3', '019cbf03-844b-7a89-97ef-2b4c03dc47f3', '{"en": "Ministry of Energy and Climate Solutions"}', '[{"en": "ECS"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7692-8eea-6a8080b6f7ec', '019cbf03-844b-7692-8eea-6a8080b6f7ec', '{"en": "Ministry of Environment and Parks"}', '[{"en": "ENV"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-799e-ab9e-1bfdb9f97e2b', '019cbf03-844b-799e-ab9e-1bfdb9f97e2b', '{"en": "Ministry of Finance"}', '[{"en": "FIN"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7dee-a176-f844fc1474c0', '019cbf03-844b-7dee-a176-f844fc1474c0', '{"en": "Ministry of Forests"}', '[{"en": "FOR"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-747a-85ec-2480199d9b2a', '019cbf03-844b-747a-85ec-2480199d9b2a', '{"en": "Ministry of Health"}', '[{"en": "HLTH"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7650-ab75-42d700c98437', '019cbf03-844b-7650-ab75-42d700c98437', '{"en": "Ministry of Housing and Municipal Affairs"}', '[{"en": "HMA"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7961-b6e9-ece15d803fd3', '019cbf03-844b-7961-b6e9-ece15d803fd3', '{"en": "Ministry of Indigenous Relations and Reconciliation"}', '[{"en": "IRR"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7b65-8594-7a4d41316efc', '019cbf03-844b-7b65-8594-7a4d41316efc', '{"en": "Ministry of Infrastructure"}', '[{"en": "INF"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7f03-8ba8-3be0a7311653', '019cbf03-844b-7f03-8ba8-3be0a7311653', '{"en": "Ministry of Jobs and Economic Growth"}', '[{"en": "JEG"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-748a-958f-915bf9ee391d', '019cbf03-844b-748a-958f-915bf9ee391d', '{"en": "Ministry of Labour"}', '[{"en": "LBR"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-78c2-aa76-90f2f7277e39', '019cbf03-844b-78c2-aa76-90f2f7277e39', '{"en": "Ministry of Mining and Critical Minerals"}', '[{"en": "MCM"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-72af-93d7-626c180de2f2', '019cbf03-844b-72af-93d7-626c180de2f2', '{"en": "Ministry of Post-Secondary Education and Future Skills"}', '[{"en": "PSFS"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-71f2-b60a-12dcaca9bd3e', '019cbf03-844b-71f2-b60a-12dcaca9bd3e', '{"en": "Ministry of Public Safety and Solicitor General"}', '[{"en": "PSSG"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-716d-9176-566466b26119', '019cbf03-844b-716d-9176-566466b26119', '{"en": "Ministry of Social Development and Poverty Reduction"}', '[{"en": "SDPR"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7d65-89c3-e0f620213d9f', '019cbf03-844b-7d65-89c3-e0f620213d9f', '{"en": "Ministry of Tourism, Arts, Culture and Sport"}', '[{"en": "TACS"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-77e8-af87-6bd317efc41f', '019cbf03-844b-77e8-af87-6bd317efc41f', '{"en": "Ministry of Transportation and Transit"}', '[{"en": "TT"}]', 'ministry', 'british-columbia'),
	('019cbf03-844b-7f49-83e3-00be0a4a692e', '019cbf03-844b-7f49-83e3-00be0a4a692e', '{"en": "Ministry of Water Land and Resource Stewardship"}', '[{"en": "WLRS"}]', 'ministry', 'british-columbia'),
	('019c298e-2cda-7757-b0ca-ae732e639d81', '019c298e-2cda-7757-b0ca-ae732e639d81', '{"en": "Motor Vehicle Sales Authority of BC"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-7073-b003-3bb9ded3ec9e', '019c298e-2cda-7073-b003-3bb9ded3ec9e', '{"en": "Nechako - Kitamaat Development Fund Society"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7713-9e99-a05cc1b5d935', '019c298e-2cda-7713-9e99-a05cc1b5d935', '{"en": "Notaries Public Board of Examiners"}', '[]', 'regulatory-agency', 'british-columbia'),
	('01a06e2c-1511-718e-b171-5458e4ead568', '01a06e2c-1511-718e-b171-5458e4ead568', '{"en": "Office of the Auditor General"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('019be1ec-a678-7a6f-a5f1-f430e9a72b11', '019be1ec-a678-7a6f-a5f1-f430e9a72b11', '{"en": "Office of the Comptroller General"}', '[]', 'central-agency', 'british-columbia'),
	('01a06e2c-1511-718e-b171-6805b205eb22', '01a06e2c-1511-718e-b171-6805b205eb22', '{"en": "Office of the Conflict of Interest Commissioner"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('01a06e2c-1511-718e-b171-7131011e9870', '01a06e2c-1511-718e-b171-7131011e9870', '{"en": "Office of the Human Rights Commissioner"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('01a06e2c-1511-718e-b171-5e591c7fb037', '01a06e2c-1511-718e-b171-5e591c7fb037', '{"en": "Office of the Information and Privacy Commissioner"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('01a06e2c-1511-718e-b171-58cdf60103ac', '01a06e2c-1511-718e-b171-58cdf60103ac', '{"en": "Office of the Ombudsperson"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('01a06e2c-1511-718e-b171-6783b8ca4aac', '01a06e2c-1511-718e-b171-6783b8ca4aac', '{"en": "Office of the Police Complaint Commissioner"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('019be1ec-a678-757f-93ce-01a84efab298', '019be1ec-a678-757f-93ce-01a84efab298', '{"en": "Office of the Premier"}', '[]', 'central-agency', 'british-columbia'),
	('01a06e2c-1511-718e-b171-6fdc9ddfeb9e', '01a06e2c-1511-718e-b171-6fdc9ddfeb9e', '{"en": "Office of the Representative for Children and Youth"}', '[]', 'office-of-the-legislature', 'british-columbia'),
	('019c298e-2cda-73b9-ba1d-c6aa1876a3b0', '019c298e-2cda-73b9-ba1d-c6aa1876a3b0', '{"en": "Organized Crime Agency of British Columbia"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7195-8b6c-2807b1a3567f', '019c298e-2cda-7195-8b6c-2807b1a3567f', '{"en": "Professional College - British Columbia College of Nurses and Midwives"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-716b-842f-b78d36a12c72', '019c298e-2cda-716b-842f-b78d36a12c72', '{"en": "Professional College - British Columbia College of Oral Health Professionals"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-7e70-8ca3-190d529fb1b4', '019c298e-2cda-7e70-8ca3-190d529fb1b4', '{"en": "Professional College - College of Complementary Health Professionals of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-7ab3-b555-46168f835d3d', '019c298e-2cda-7ab3-b555-46168f835d3d', '{"en": "Professional College - College of Health and Care Professionals of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-77c7-adcd-bbd0a4fecae4', '019c298e-2cda-77c7-adcd-bbd0a4fecae4', '{"en": "Professional College - College of Pharmacists of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-70b8-99cb-c1d2f3b94435', '019c298e-2cda-70b8-99cb-c1d2f3b94435', '{"en": "Professional College - College of Physicians and Surgeons of British Columbia"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-78bf-af95-71babc3bc485', '019c298e-2cda-78bf-af95-71babc3bc485', '{"en": "Professional College - College of Veterinarians of BC"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019be1ec-a678-7be9-9922-4d04edecea3b', '019be1ec-a678-7be9-9922-4d04edecea3b', '{"en": "Provincial Treasury"}', '[]', 'central-agency', 'british-columbia'),
	('019be1ec-a678-73d3-be23-653e0313b65c', '019be1ec-a678-73d3-be23-653e0313b65c', '{"en": "Public Sector Employers'' Council Secretariat"}', '[]', 'central-agency', 'british-columbia'),
	('019c298e-2cda-784a-8dc1-5306393459bc', '019c298e-2cda-784a-8dc1-5306393459bc', '{"en": "Real Estate Errors and Omissions Insurance Corporation"}', '[]', 'regulatory-agency', 'british-columbia'),
	('019c298e-2cda-76cc-897b-c1bfd5cba9ac', '019c298e-2cda-76cc-897b-c1bfd5cba9ac', '{"en": "Royal British Columbia Museum"}', '[{"en": "RBCM"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cda-7671-ac34-70273f7e245c', '019c298e-2cda-7671-ac34-70273f7e245c', '{"en": "SkilledTradesBC"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cdb-7d80-8cb7-41d8edbb5a85', '019c298e-2cdb-7d80-8cb7-41d8edbb5a85', '{"en": "Translink"}', '[]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cdb-7ad0-85cf-476afa8a8485', '019c298e-2cdb-7ad0-85cf-476afa8a8485', '{"en": "Transportation Investment Corporation"}', '[{"en": "TIC"}]', 'crown-corporation', 'british-columbia'),
	('019c298e-2cdb-75f4-b005-017ad4f53b92', '019c298e-2cdb-75f4-b005-017ad4f53b92', '{"en": "WorkSafeBC"}', '[]', 'regulatory-agency', 'british-columbia')
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Hand-added: organizations behind the services listed in each comment, which the registry doesn't hold.
INSERT INTO "core"."organizations" ("id", "identifier", "name", "alternative_names", "type", "spatial") VALUES
	-- Saanich LIFE Application
	('a5e3b928-81e3-5374-8539-382b23236fc6', NULL, '{"en": "District of Saanich"}', '[]', 'local-government', 'vancouver-island-and-coast'),
	-- EducationPlannerBC
	('e6d81a2b-a7dc-56c1-83e3-0af45c91aa0a', NULL, '{"en": "EducationPlannerBC"}', '[]', 'other', 'british-columbia'),
	-- Island Health - MyHealth
	('1f73ac3c-90fe-5941-8f3b-beb61ad19ff8', NULL, '{"en": "Island Health"}', '[]', 'health-authority', 'vancouver-island-and-coast'),
	-- AccessMyHealth
	('f385f7c0-822b-5257-b8d5-afb17767b1a7', NULL, '{"en": "Provincial Health Services Authority"}', '[{"en": "PHSA"}]', 'health-authority', 'british-columbia'),
	-- the two Public Guardian and Trustee services
	('5061dad9-b64a-58fc-85f3-d22dd2f9cf8a', NULL, '{"en": "Public Guardian and Trustee of British Columbia"}', '[{"en": "PGT"}]', 'other', 'british-columbia'),
	-- My Service Canada Account
	('24b17dd3-17c8-59ec-8c2a-076d37c80da8', NULL, '{"en": "Service Canada"}', '[]', 'federal', 'canada'),
	-- AccessMyHealth
	('c46f2c66-d299-5b11-bda3-07dbf04a0957', NULL, '{"en": "Vancouver Coastal Health"}', '[{"en": "VCH"}]', 'health-authority', 'lower-mainland-southwest')
ON CONFLICT DO NOTHING;
