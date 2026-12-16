import * as organizationSchema from "./organization.schema.js";
import * as userSchema from "./user.schema.js";
import * as refreshTokenSchema from "./refresh-token.schema.js";
import * as passwordResetTokenSchema from "./password-reset-token.schema.js";
import * as lotSchema from "./lot.schema.js";
import * as slotSchema from "./slot.schema.js";
import * as auditLogSchema from "./audit-log.schema.js";
import * as vehicleSchema from "./vehicle.schema.js";
import * as pricingRuleSchema from "./pricing-rule.schema.js";
import * as parkingSessionSchema from "./parking-session.schema.js";
import * as vehiclePhotoSchema from "./vehicle-photo.schema.js";
import * as paymentSchema from "./payment.schema.js";

export const schema = {
  ...organizationSchema,
  ...userSchema,
  ...refreshTokenSchema,
  ...passwordResetTokenSchema,
  ...lotSchema,
  ...slotSchema,
  ...auditLogSchema,
  ...vehicleSchema,
  ...pricingRuleSchema,
  ...parkingSessionSchema,
  ...vehiclePhotoSchema,
  ...paymentSchema,
};

// We also re-export the types for convenience
export * from "./organization.schema.js";
export * from "./user.schema.js";
export * from "./refresh-token.schema.js";
export * from "./password-reset-token.schema.js";
export * from "./lot.schema.js";
export * from "./slot.schema.js";
export * from "./audit-log.schema.js";
export * from "./vehicle.schema.js";
export * from "./pricing-rule.schema.js";
export * from "./parking-session.schema.js";
export * from "./vehicle-photo.schema.js";
export * from "./payment.schema.js";
