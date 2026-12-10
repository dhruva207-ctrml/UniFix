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
const revokedPins = new Set(["", , , , , ]);
const configuredPins = [adminPin, ...Object.values(departmentPins)];
const hasRevokedPin = configuredPins.some((pin) => revokedPins.has(pin));
const revokedTokenSecrets = new Set([
  "",
  ""
]);
const hasRevokedTokenSecret = revokedTokenSecrets.has(tokenSecret);

if (!adminPin || !tokenSecret || missingDepartmentPins.length || hasRevokedPin || hasRevokedTokenSecret) {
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
