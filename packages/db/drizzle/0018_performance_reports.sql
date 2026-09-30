CREATE TABLE "hearthscale"."model_performance" (
	"id" text PRIMARY KEY NOT NULL,
	"week" date NOT NULL,
	"server" text NOT NULL,
	"os" text NOT NULL,
	"os_version" text,
	"arch" text NOT NULL,
	"cpu" text,
	"threads" integer NOT NULL,
	"memory_gb" integer NOT NULL,
	"devices" jsonb NOT NULL,
	"model" text NOT NULL,
	"build" text NOT NULL,
	"format" text NOT NULL,
	"quantization" text,
	"size_gb" double precision NOT NULL,
	"params" bigint,
	"loads" jsonb,
	"answers" jsonb,
	"jobs" jsonb
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."report_nonce" (
	"nonce" text PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "model_performance_model_idx" ON "hearthscale"."model_performance" USING btree ("model");--> statement-breakpoint
CREATE INDEX "model_performance_week_idx" ON "hearthscale"."model_performance" USING btree ("week");--> statement-breakpoint
CREATE INDEX "report_nonce_received_idx" ON "hearthscale"."report_nonce" USING btree ("received_at");