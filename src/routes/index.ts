import { Router } from "express";

import { sendSuccess } from "../lib/http/response.js";
import { adminRoutes } from "../modules/admin/admin.routes.js";
import { analyticsRoutes } from "../modules/analytics/analytics.routes.js";
import { announcementRoutes } from "../modules/announcements/announcements.routes.js";
import { availabilityRoutes } from "../modules/availability/availability.routes.js";
import { bloodCampRoutes } from "../modules/blood-camps/blood-camps.routes.js";
import { contactMessageRoutes } from "../modules/contact-messages/contact-messages.routes.js";
import { donationRoutes } from "../modules/donations/donation.routes.js";
import { donorRoutes } from "../modules/donors/donor.routes.js";
import { fundingRoutes } from "../modules/fundings/fundings.routes.js";
import { messageRoutes } from "../modules/messages/messages.routes.js";
import { paymentRoutes } from "../modules/payments/payments.routes.js";
import { reportRoutes } from "../modules/reports/reports.routes.js";
import { requestRoutes } from "../modules/requests/request.routes.js";
import { reviewRoutes } from "../modules/reviews/reviews.routes.js";
import { userRoutes } from "../modules/users/user.routes.js";
import { uploadRoutes } from "../modules/uploads/upload.routes.js";
import { chatRoutes } from "../modules/chatbot/chatbot.routes.js";

// Single registry for every `/api/v1` endpoint; app.ts mounts this once.
export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  sendSuccess(res, {
    service: "pulse-aid-server",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

apiRouter.use("/users", userRoutes);
apiRouter.use("/uploads", uploadRoutes);
apiRouter.use("/requests", requestRoutes);
apiRouter.use("/donations", donationRoutes);
apiRouter.use("/donors", donorRoutes);
apiRouter.use("/availability", availabilityRoutes);
apiRouter.use("/analytics", analyticsRoutes);
apiRouter.use("/admin", adminRoutes);
apiRouter.use("/blood-camps", bloodCampRoutes);
apiRouter.use("/announcements", announcementRoutes);
apiRouter.use("/messages", messageRoutes);
apiRouter.use("/reports", reportRoutes);
apiRouter.use("/contact-messages", contactMessageRoutes);
apiRouter.use("/reviews", reviewRoutes);
apiRouter.use("/payments", paymentRoutes);
apiRouter.use("/fundings", fundingRoutes);
apiRouter.use("/chatbot", chatRoutes);
