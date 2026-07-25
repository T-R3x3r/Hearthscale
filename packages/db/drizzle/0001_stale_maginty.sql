CREATE TABLE "hearthscale"."conversation" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"device_id" text,
	"model" text NOT NULL,
	"title" text NOT NULL,
	"next_sequence" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_model_not_empty" CHECK (length("hearthscale"."conversation"."model") > 0),
	CONSTRAINT "conversation_title_not_empty" CHECK (length("hearthscale"."conversation"."title") > 0),
	CONSTRAINT "conversation_next_sequence_nonnegative" CHECK ("hearthscale"."conversation"."next_sequence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "hearthscale"."message" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"device_id" text,
	"model" text,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'complete' NOT NULL,
	"request_id" text,
	"finish_reason" text,
	"error_code" text,
	"error_message" text,
	"sequence" integer NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_sequence_nonnegative" CHECK ("hearthscale"."message"."sequence" >= 0),
	CONSTRAINT "message_revision_nonnegative" CHECK ("hearthscale"."message"."revision" >= 0),
	CONSTRAINT "message_model_not_empty" CHECK ("hearthscale"."message"."model" is null or length("hearthscale"."message"."model") > 0),
	CONSTRAINT "message_role_valid" CHECK ("hearthscale"."message"."role" in ('system', 'user', 'assistant')),
	CONSTRAINT "message_status_valid" CHECK ("hearthscale"."message"."status" in ('streaming', 'complete', 'cancelled', 'error')),
	CONSTRAINT "message_finish_reason_valid" CHECK ("hearthscale"."message"."finish_reason" is null or "hearthscale"."message"."finish_reason" in ('stop', 'length', 'cancelled')),
	CONSTRAINT "message_error_code_valid" CHECK ("hearthscale"."message"."error_code" is null or "hearthscale"."message"."error_code" in ('DEVICE_OFFLINE', 'MODEL_NOT_LOADED', 'TIMEOUT', 'CANCELLED', 'UNAUTHORIZED', 'INTERNAL')),
	CONSTRAINT "message_state_consistent" CHECK (
        (
          "hearthscale"."message"."role" in ('system', 'user')
          and "hearthscale"."message"."status" = 'complete'
          and "hearthscale"."message"."device_id" is null
          and "hearthscale"."message"."model" is null
          and "hearthscale"."message"."request_id" is null
          and "hearthscale"."message"."finish_reason" is null
          and "hearthscale"."message"."error_code" is null
          and "hearthscale"."message"."error_message" is null
        )
        or
        (
          "hearthscale"."message"."role" = 'assistant'
          and "hearthscale"."message"."model" is not null
          and "hearthscale"."message"."request_id" is not null
          and (
            (
              "hearthscale"."message"."status" = 'streaming'
              and "hearthscale"."message"."finish_reason" is null
              and "hearthscale"."message"."error_code" is null
              and "hearthscale"."message"."error_message" is null
            )
            or (
              "hearthscale"."message"."status" = 'complete'
              and "hearthscale"."message"."finish_reason" in ('stop', 'length')
              and "hearthscale"."message"."error_code" is null
              and "hearthscale"."message"."error_message" is null
            )
            or (
              "hearthscale"."message"."status" = 'cancelled'
              and "hearthscale"."message"."finish_reason" = 'cancelled'
              and "hearthscale"."message"."error_code" is null
              and "hearthscale"."message"."error_message" is null
            )
            or (
              "hearthscale"."message"."status" = 'error'
              and "hearthscale"."message"."finish_reason" is null
              and "hearthscale"."message"."error_code" is not null
              and "hearthscale"."message"."error_message" is not null
            )
          )
        )
      )
);
--> statement-breakpoint
ALTER TABLE "hearthscale"."conversation" ADD CONSTRAINT "conversation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "hearthscale"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."conversation" ADD CONSTRAINT "conversation_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "hearthscale"."device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."message" ADD CONSTRAINT "message_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "hearthscale"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hearthscale"."message" ADD CONSTRAINT "message_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "hearthscale"."device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_user_updated_idx" ON "hearthscale"."conversation" USING btree ("user_id","updated_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_conversation_sequence_idx" ON "hearthscale"."message" USING btree ("conversation_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "message_request_id_idx" ON "hearthscale"."message" USING btree ("request_id");