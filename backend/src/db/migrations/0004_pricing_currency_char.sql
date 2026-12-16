ALTER TABLE "pricing_rules" ALTER COLUMN "currency" SET DATA TYPE char(3);--> statement-breakpoint
ALTER TABLE "pricing_rules" ALTER COLUMN "currency" SET DEFAULT 'RWF';