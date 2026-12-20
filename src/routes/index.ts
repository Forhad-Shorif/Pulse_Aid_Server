import { Router } from "express";

import { sendSuccess } from "../lib/http/response.js";
import { availabilityRoutes } from "../modules/availability/availability.routes.js";
import { donationRoutes } from "../modules/donations/donation.routes.js";
import { donorRoutes } from "../modules/donors/donor.routes.js";
import { requestRoutes } from "../modules/requests/request.routes.js";
import { userRoutes } from "../modules/users/user.routes.js";
import { uploadRoutes } from "../modules/uploads/upload.routes.js";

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
