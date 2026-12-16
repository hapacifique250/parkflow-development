import { Router } from "express";
import authRoutes from "@/modules/auth/auth.routes.js";
import lotRoutes from "@/modules/lots/lot.routes.js";
import slotRoutes from "@/modules/slots/slot.routes.js";
import pricingRuleRoutes from "@/modules/pricing-rules/pricing.routes.js";
import parkingSessionRoutes from "@/modules/parking-sessions/session.routes.js";
import paymentRoutes from "@/modules/payments/payment.routes.js";

const router = Router();

router.use("/auth", authRoutes);
router.use("/lots", lotRoutes);
router.use("/slots", slotRoutes);
router.use("/parking-sessions", parkingSessionRoutes);
router.use("/payments", paymentRoutes);
router.use("/", pricingRuleRoutes);

export default router;
