CREATE TABLE "hearthscale"."model_offer" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"origin" text NOT NULL,
	"canirun_id" text,
	"recipe" jsonb,
	"base" jsonb NOT NULL,
	"variants" jsonb NOT NULL,
	"quality" double precision,
	"released" text,
	"params" double precision,
	"active_params" double precision,
	"license_name" text,
	"license_commercial" boolean DEFAULT true NOT NULL,
	"pin" integer,
	"hidden" boolean DEFAULT false NOT NULL,
	"graphics_floor_mib" integer,
	"problem" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_offer_canirun_id_unique" UNIQUE("canirun_id"),
	CONSTRAINT "model_offer_origin_valid" CHECK ("hearthscale"."model_offer"."origin" in ('canirun', 'data'))
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."model_part" (
	"id" serial PRIMARY KEY NOT NULL,
	"family" text NOT NULL,
	"role" text NOT NULL,
	"rank" integer NOT NULL,
	"repo" text NOT NULL,
	"path" text NOT NULL,
	"revision" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"license_name" text,
	"license_commercial" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."model_setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "model_offer_kind_idx" ON "hearthscale"."model_offer" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "model_part_file_idx" ON "hearthscale"."model_part" USING btree ("family","role","repo","path");