CREATE TYPE "public"."pricing_rule_status" AS ENUM('ACTIVE', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."pricing_vehicle_type" AS ENUM('CAR', 'MOTORCYCLE', 'TRUCK', 'ANY');--> statement-breakpoint
CREATE TYPE "public"."vehicle_type" AS ENUM('CAR', 'MOTORCYCLE', 'TRUCK', 'OTHER');--> statement-breakpoint
CREATE TABLE "pricing_rule_usage" (
	"pricing_rule_id" uuid PRIMARY KEY NOT NULL,
	"first_used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"vehicle_type" "pricing_vehicle_type" NOT NULL,
	"grace_period_minutes" integer DEFAULT 0 NOT NULL,
	"first_block_minutes" integer NOT NULL,
	"first_block_price" integer NOT NULL,
	"additional_block_minutes" integer NOT NULL,
	"additional_block_price" integer NOT NULL,
	"daily_max_price" integer,
	"currency" varchar(3) DEFAULT 'RWF' NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"effective_to" timestamp with time zone,
	"status" "pricing_rule_status" DEFAULT 'ACTIVE' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pricing_rules_grace_period_nonnegative" CHECK ("pricing_rules"."grace_period_minutes" >= 0),
	CONSTRAINT "pricing_rules_first_block_minutes_positive" CHECK ("pricing_rules"."first_block_minutes" > 0),
	CONSTRAINT "pricing_rules_additional_block_minutes_positive" CHECK ("pricing_rules"."additional_block_minutes" > 0),
	CONSTRAINT "pricing_rules_first_block_price_nonnegative" CHECK ("pricing_rules"."first_block_price" >= 0),
	CONSTRAINT "pricing_rules_additional_block_price_nonnegative" CHECK ("pricing_rules"."additional_block_price" >= 0),
	CONSTRAINT "pricing_rules_daily_max_price_check" CHECK ("pricing_rules"."daily_max_price" IS NULL OR "pricing_rules"."daily_max_price" >= "pricing_rules"."first_block_price"),
	CONSTRAINT "pricing_rules_effective_window_check" CHECK ("pricing_rules"."effective_to" IS NULL OR "pricing_rules"."effective_to" > "pricing_rules"."effective_from"),
	CONSTRAINT "pricing_rules_version_positive" CHECK ("pricing_rules"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"plate_number_normalized" varchar(20) NOT NULL,
	"display_plate" varchar(40) NOT NULL,
	"vehicle_type" "vehicle_type" NOT NULL,
	"owner_name" varchar(160),
	"owner_phone" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pricing_rule_usage" ADD CONSTRAINT "pricing_rule_usage_pricing_rule_id_pricing_rules_id_fk" FOREIGN KEY ("pricing_rule_id") REFERENCES "public"."pricing_rules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_lot_id_parking_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."parking_lots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pricing_rule_usage_first_used_at_idx" ON "pricing_rule_usage" USING btree ("first_used_at");--> statement-breakpoint
CREATE INDEX "pricing_rules_lot_vehicle_effective_from_idx" ON "pricing_rules" USING btree ("lot_id","vehicle_type","effective_from");--> statement-breakpoint
CREATE INDEX "pricing_rules_organization_id_idx" ON "pricing_rules" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "vehicles_organization_id_idx" ON "vehicles" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "vehicles_organization_id_owner_phone_idx" ON "vehicles" USING btree ("organization_id","owner_phone");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_organization_id_plate_number_normalized_idx" ON "vehicles" USING btree ("organization_id","plate_number_normalized");