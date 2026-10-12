CREATE TABLE "hearthscale"."usage_id" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "usage_id_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."telemetry_outbox" ADD COLUMN "usage_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "hearthscale"."usage_id" ADD CONSTRAINT "usage_id_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "hearthscale"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."telemetry_outbox" ADD CONSTRAINT "telemetry_outbox_usage_id_usage_id_id_fk" FOREIGN KEY ("usage_id") REFERENCES "hearthscale"."usage_id"("id") ON DELETE cascade ON UPDATE no action;