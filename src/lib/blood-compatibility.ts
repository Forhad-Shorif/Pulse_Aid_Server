import { BLOOD_GROUPS, type BloodGroup } from "../db/collections.js";

// Which donor groups can give red cells to a patient with the given group.
// Shared by public search/availability so the compatibility rule lives on the
// server and a client cannot widen its own filter.
export const COMPATIBLE_DONOR_GROUPS: Record<BloodGroup, BloodGroup[]> = {
  "O+": ["O+", "O-"],
  "O-": ["O-"],
  "A+": ["O+", "O-", "A+", "A-"],
  "A-": ["O-", "A-"],
  "B+": ["O+", "O-", "B+", "B-"],
  "B-": ["O-", "B-"],
  "AB+": [...BLOOD_GROUPS],
  "AB-": ["O-", "A-", "B-", "AB-"],
};
