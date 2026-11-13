ALTER TABLE "hearthscale"."model_offer" ADD COLUMN "edited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."model_part" ADD COLUMN "edited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."model_setting" ADD COLUMN "edited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "hearthscale"."model_setting" SET "value" = jsonb_build_object(
	'rows', (SELECT COALESCE(jsonb_object_agg("id", 1), '{}'::jsonb) FROM jsonb_array_elements_text("value"->'rows') AS "id"),
	'parts', (SELECT COALESCE(jsonb_object_agg("part", 1), '{}'::jsonb) FROM jsonb_array_elements_text("value"->'parts') AS "part"),
	'ranking', CASE WHEN ("value"->>'ranking')::boolean THEN 1 ELSE 0 END
) WHERE "key" = 'seeded';
