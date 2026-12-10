import { createHash } from "node:crypto";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import mongoose from "mongoose";
import Issue from "./models/Issue.js";
import LostFoundItem from "./models/LostFoundItem.js";
import Student from "./models/Student.js";
import { createApp } from "./app.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(serverDirectory, "../.env") });

const port = Number(process.env.PORT) || 5000;
const tokenSecret = process.env.ADMIN_TOKEN_SECRET || "";
const adminPin = process.env.ADMIN_PIN || "";
const departmentPins = {
  electricity: process.env.ELECTRICITY_ADMIN_PIN || "",
  water: process.env.WATER_ADMIN_PIN || "",
  cleanliness: process.env.CLEANLINESS_ADMIN_PIN || "",
  infrastructure: process.env.INFRASTRUCTURE_ADMIN_PIN || "",
  other: process.env.OTHER_ADMIN_PIN || ""
};
const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
const missingDepartmentPins = Object.entries(departmentPins)
  .filter(([, pin]) => !pin)
  .map(([category]) => category);
const revokedCredentialFingerprints = new Set([
  "fe2592b42a727e977f055947385b709cc82b16b9a87f88c6abf3900d65d0cdc3",
  "9c1623f0d38e28e9594f2ef31a7ec909291c4fdb05a777dccd2e936a7f406011",
  "aeefbb670b0875997e7748e0f26be80a7d859410202123635792e413f8d0dfbe",
  "21e721c35a5823fdb452fa2f9f0a612c74fb952e06927489c6b27a43b817bed4",
  "a56145270ce6b3bebd1dd012b73948677dd618d496488bc608a3cb43ce3547dd",
  "32f30ea0e83c41a331c4330213005568675f7542c25f354ebb634db78cc30d12",
  "d5620ffc1949f04a4ebb8f19a5dd5b46945d3604821be66a47520bc6162fb6db",
  "79ef599b03c84b902bc2c21405ad47203ca5606291b87fc383219ccc0c9d77f6"
]);
const configuredCredentials = [adminPin, tokenSecret, ...Object.values(departmentPins)];
const hasRevokedCredential = configuredCredentials.some((credential) =>
  revokedCredentialFingerprints.has(createHash("sha256").update(credential).digest("hex"))
);

if (!adminPin || !tokenSecret || missingDepartmentPins.length || hasRevokedCredential) {
  console.error("Set ADMIN_PIN, ADMIN_TOKEN_SECRET, and new PINs for every department before starting. Former demo credentials are disabled.");
  process.exit(1);
}

const app = createApp({ Issue, LostFoundItem, Student, adminPin, departmentPins, tokenSecret, clientUrl });
const clientDist = path.resolve(serverDirectory, "../client/dist");
app.use(express.static(clientDist));
app.get(/.*/, (_req, res, next) => {
  res.sendFile(path.join(clientDist, "index.html"), (error) => {
    if (error) next();
  });
});

try {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campus-issue-tracker");
  await LostFoundItem.createIndexes();
  app.listen(port, () => console.log(`UniFix API ready on http://localhost:${port}`));
} catch (error) {
  console.error("Could not connect to MongoDB:", error.message);
  process.exitCode = 1;
}
