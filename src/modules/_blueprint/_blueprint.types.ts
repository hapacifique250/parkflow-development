import { z } from "zod";

/**
 * 1. INPUT SCHEMAS (For the Controller)
 * Use these to validate 'req.body' before it hits your service.
 */
export const CreateBlueprintSchema = z.object({
    name: z.string().min(1, "Name is required"),
    description: z.string().optional(),
    status: z.enum(["active", "inactive"]).default("active"),
});

// Partial allows users to send only the fields they want to change
export const UpdateBlueprintSchema = CreateBlueprintSchema.partial();

/**
 * 2. TYPES (For the Service and Repo)
 * These are the TypeScript definitions inferred from the schemas.
 */
export type CreateBlueprintInput = z.infer<typeof CreateBlueprintSchema>;
export type UpdateBlueprintInput = z.infer<typeof UpdateBlueprintSchema>;

/**
 * 3. RESPONSE INTERFACE
 * Define what a record looks like when it comes OUT of the DB.
 */
export interface BlueprintRecord {
    id: string;
    name: string;
    description?: string | null;
    status: string;
    createdAt: Date;
    updatedAt: Date;
}