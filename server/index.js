import { randomBytes } from "node:crypto";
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
const tokenSecret = process.env.ADMIN_TOKEN_SECRET || randomBytes(32).toString("hex");
const adminPin = process.env.ADMIN_PIN || (process.env.NODE_ENV === "production" ? "" : "");
const isProduction = process.env.NODE_ENV === "production";
const departmentPins = {
  electricity: process.env.ELECTRICITY_ADMIN_PIN || (isProduction ? "" : ),
  water: process.env.WATER_ADMIN_PIN || (isProduction ? "" : ),
  cleanliness: process.env.CLEANLINESS_ADMIN_PIN || (isProduction ? "" : ),
  infrastructure: process.env.INFRASTRUCTURE_ADMIN_PIN || (isProduction ? "" : ),
  other: process.env.OTHER_ADMIN_PIN || (isProduction ? "" : )
};
const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
const missingDepartmentPins = Object.entries(departmentPins)
  .filter(([, pin]) => !pin)
  .map(([category]) => category);

if (process.env.NODE_ENV === "production" && (!process.env.ADMIN_PIN || !process.env.ADMIN_TOKEN_SECRET || missingDepartmentPins.length)) {
  console.error("Set ADMIN_PIN, ADMIN_TOKEN_SECRET, and a PIN for every department before starting in production.");
  process.exit(1);
}
if (!process.env.ADMIN_TOKEN_SECRET) {
  console.warn("ADMIN_TOKEN_SECRET is not set; admin sessions will reset when the server restarts.");
}
if (!process.env.ADMIN_PIN && process.env.NODE_ENV !== "production") {
  console.warn("Using the demo admin PIN . Set ADMIN_PIN before deploying.");
}
if (process.env.NODE_ENV !== "production" && missingDepartmentPins.length === 0) {
  console.warn("Department demo PINs are enabled. Set unique department PINs before deploying.");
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
