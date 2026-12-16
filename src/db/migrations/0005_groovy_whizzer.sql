CREATE TYPE "public"."session_status" AS ENUM('ACTIVE', 'EXIT_PENDING', 'PAYMENT_PENDING', 'PAYMENT_FAILED', 'DISPUTED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "parking_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"slot_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"ticket_number" varchar(40) NOT NULL,
	"entry_time" timestamp with time zone NOT NULL,
	"entry_photo_url" varchar(700) NOT NULL,
	"exit_time" timestamp with time zone,
	"exit_photo_url" varchar(700),
	"duration_minutes" integer,
	"amount_due" integer,
	"pricing_rule_id" uuid,
	"pricing_snapshot" jsonb,
	"status" "session_status" DEFAULT 'ACTIVE' NOT NULL,
	"close_reason" varchar(500),
	"idempotency_key" varchar(128),
	"created_by" uuid NOT NULL,
	"closed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parking_sessions_amount_due_nonnegative" CHECK ("parking_sessions"."amount_due" IS NULL OR "parking_sessions"."amount_due" >= 0),
	CONSTRAINT "parking_sessions_duration_nonnegative" CHECK ("parking_sessions"."duration_minutes" IS NULL OR "parking_sessions"."duration_minutes" >= 0),
	CONSTRAINT "parking_sessions_exit_after_entry" CHECK ("parking_sessions"."exit_time" IS NULL OR "parking_sessions"."exit_time" >= "parking_sessions"."entry_time")
);
--> statement-breakpoint
CREATE TABLE "ticket_counters" (
	"organization_id" uuid NOT NULL,
	"ticket_date" date NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ticket_counters_organization_id_ticket_date_pk" PRIMARY KEY("organization_id","ticket_date")
);
--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_lot_id_parking_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."parking_lots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_slot_id_parking_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."parking_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_pricing_rule_id_pricing_rules_id_fk" FOREIGN KEY ("pricing_rule_id") REFERENCES "public"."pricing_rules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_counters" ADD CONSTRAINT "ticket_counters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "parking_sessions_org_ticket_number_idx" ON "parking_sessions" USING btree ("organization_id","ticket_number");--> statement-breakpoint
CREATE UNIQUE INDEX "parking_sessions_org_idempotency_key_idx" ON "parking_sessions" USING btree ("organization_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "parking_sessions_open_slot_idx" ON "parking_sessions" USING btree ("slot_id") WHERE "parking_sessions"."status" NOT IN ('COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE UNIQUE INDEX "parking_sessions_open_vehicle_idx" ON "parking_sessions" USING btree ("vehicle_id") WHERE "parking_sessions"."status" NOT IN ('COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE INDEX "parking_sessions_lot_id_status_idx" ON "parking_sessions" USING btree ("lot_id","status");--> statement-breakpoint
CREATE INDEX "parking_sessions_org_entry_time_idx" ON "parking_sessions" USING btree ("organization_id","entry_time");--> statement-breakpoint
CREATE INDEX "parking_sessions_vehicle_id_idx" ON "parking_sessions" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "parking_sessions_slot_id_idx" ON "parking_sessions" USING btree ("slot_id");