ALTER TABLE "hearthscale"."model_part" ADD COLUMN "license_name" text;--> statement-breakpoint
ALTER TABLE "hearthscale"."model_part" ADD COLUMN "license_commercial" boolean DEFAULT true NOT NULL;