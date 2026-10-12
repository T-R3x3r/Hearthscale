CREATE TABLE "hearthscale"."telemetry_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"event" jsonb NOT NULL,
	"country" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "telemetry_outbox_created_idx" ON "hearthscale"."telemetry_outbox" USING btree ("created_at");