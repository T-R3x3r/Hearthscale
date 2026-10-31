CREATE TABLE "hearthscale"."install_report" (
	"id" text PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"product" text NOT NULL,
	"installer" text NOT NULL,
	"release" text,
	"stage" text NOT NULL,
	"message" text NOT NULL,
	"report" jsonb NOT NULL,
	CONSTRAINT "install_report_product_valid" CHECK ("hearthscale"."install_report"."product" in ('hearthscale', 'server'))
);
--> statement-breakpoint
CREATE INDEX "install_report_received_idx" ON "hearthscale"."install_report" USING btree ("received_at");