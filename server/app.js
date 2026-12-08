import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { promisify } from "node:util";
import { createAdminAuth } from "./middleware/adminAuth.js";
import { createIssueAuthorAuth, createStudentAuth } from "./middleware/studentAuth.js";

const categories = new Set(["electricity", "water", "cleanliness", "infrastructure", "other"]);
const statuses = new Set(["Open", "In Progress", "Resolved"]);
const lostFoundExpiryMs = 24 * 60 * 60 * 1000;
const derivePassword = promisify(scryptCallback);

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function validationMessage(error) {
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return error.message;
  }
  return null;
}

function issueForViewer(issue, userId) {
  const record = typeof issue.toObject === "function" ? issue.toObject() : { ...issue };
  const creatorId = record.createdBy ? String(record.createdBy) : "";
  const supporterIds = (record.supportedBy || []).map(String);
  delete record.createdBy;
  delete record.supportedBy;
  return {
    ...record,
    isCreator: Boolean(userId && creatorId === userId),
    hasSupported: Boolean(userId && supporterIds.includes(userId))
  };
}

function isValidIssueFields({ title, description, location, photo }) {
  return typeof title === "string" &&
    typeof description === "string" &&
    typeof location === "string" &&
    typeof photo === "string" &&
    title.trim().length >= 3 &&
    title.trim().length <= 100 &&
    description.trim().length >= 10 &&
    description.trim().length <= 1000 &&
    location.trim().length >= 2 &&
    location.trim().length <= 120 &&
    photo.length <= 2800000 &&
    (photo === "" || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo));
}

function isValidLostFoundPhoto(photo) {
  return typeof photo === "string" &&
    photo.length <= 2800000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo);
}

function isValidLostFoundLocation(location) {
  return typeof location === "string" &&
    location.trim().length >= 2 &&
    location.trim().length <= 120;
}

function isLostFoundExpired(item, now = new Date()) {
  const expiresAt = item.expiresAt ||
    (item.type === "found" && item.createdAt
      ? new Date(new Date(item.createdAt).getTime() + lostFoundExpiryMs)
      : null);
  return Boolean(expiresAt && new Date(expiresAt) <= now);
}

function lostFoundStatus(item) {
  if (item.status === "submitted" || item.status === "found") return item.status;
  return item.type === "found" ? "found" : "lost";
}

function lostFoundForViewer(item, userId, includeDetails = false) {
  const record = typeof item.toObject === "function" ? item.toObject() : { ...item };
  const creatorId = record.createdBy ? String(record.createdBy) : "";
  delete record.createdBy;
  record.status = lostFoundStatus(record);
  if (!record.expiresAt && record.type === "found" && record.createdAt) {
    record.expiresAt = new Date(new Date(record.createdAt).getTime() + lostFoundExpiryMs);
  }
  if (!includeDetails) delete record.photo;
  return { ...record, isCreator: Boolean(userId && creatorId === userId) };
}

function isValidEmail(email) {
  return typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createApp({
  Issue,
  LostFoundItem,
  Student,
  adminPin,
  departmentPins = {},
  tokenSecret,
  clientUrl = "http://localhost:5173"
}) {
  const app = express();
  const requireAdmin = createAdminAuth({ tokenSecret });
  const requireStudent = createStudentAuth({ tokenSecret });
  const optionalStudent = createStudentAuth({ tokenSecret, optional: true });
  const requireIssueAuthor = createIssueAuthorAuth({ tokenSecret });

  app.use(cors({ origin: clientUrl }));
  app.use(express.json({ limit: "3mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/lost-found", optionalStudent, async (req, res, next) => {
    try {
      const now = new Date();
      await LostFoundItem.deleteMany({
        type: "found",
        expiresAt: null,
        createdAt: { $lte: new Date(now.getTime() - lostFoundExpiryMs) }
      });
      const items = await LostFoundItem.find({
        $or: [
          { expiresAt: { $gt: now } },
          { type: "lost", expiresAt: null },
          { type: "found", expiresAt: null, createdAt: { $gt: new Date(now.getTime() - lostFoundExpiryMs) } }
        ]
      }).sort({ createdAt: -1 }).limit(50).lean();
      res.json(items
        .filter((item) => !isLostFoundExpired(item))
        .map((item) => lostFoundForViewer(item, req.student?.userId)));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/lost-found/:id", optionalStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lost and found report ID." });
    }

    try {
      const item = await LostFoundItem.findById(req.params.id);
      if (!item || isLostFoundExpired(item)) {
        return res.status(404).json({ message: "Lost and found report not found." });
      }
      return res.json(lostFoundForViewer(item, req.student?.userId, true));
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/lost-found", requireStudent, async (req, res, next) => {
    const {
      type,
      title,
      description = "",
      photo,
      location,
      handoffLocation
    } = req.body ?? {};
    if (
      !["lost", "found"].includes(type) ||
      typeof title !== "string" ||
      title.trim().length < 3 ||
      title.trim().length > 100 ||
      typeof description !== "string" ||
      description.trim().length > 500 ||
      !isValidLostFoundPhoto(photo) ||
      !isValidLostFoundLocation(location) ||
      !isValidLostFoundLocation(handoffLocation)
    ) {
      return res.status(400).json({
        message: "Add an item name, a JPEG, PNG, or WebP photo under 2 MB, and both location details."
      });
    }

    try {
      const now = new Date();
      const item = await LostFoundItem.create({
        type,
        status: type === "found" ? "found" : "lost",
        title: title.trim(),
        description: description.trim(),
        photo,
        location: location.trim(),
        handoffLocation: handoffLocation.trim(),
        foundLocation: type === "found" ? location.trim() : "",
        foundAt: type === "found" ? now : null,
        expiresAt: type === "found" ? new Date(now.getTime() + lostFoundExpiryMs) : null,
        createdBy: req.student.userId
      });
      return res.status(201).json(lostFoundForViewer(item, req.student.userId, true));
    } catch (error) {
      return next(error);
    }
  });

  app.patch("/api/lost-found/:id/found", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lost and found report ID." });
    }
    const { foundLocation, handoffLocation } = req.body ?? {};
    if (!isValidLostFoundLocation(foundLocation) || !isValidLostFoundLocation(handoffLocation)) {
      return res.status(400).json({
        message: "Add where the item was found and where it has been submitted or is being held."
      });
    }

    try {
      const item = await LostFoundItem.findById(req.params.id);
      if (!item || isLostFoundExpired(item)) {
        return res.status(404).json({ message: "Lost and found report not found." });
      }
      const currentStatus = lostFoundStatus(item);
      if (item.type !== "lost" || currentStatus !== "lost") {
        return res.status(409).json({ message: "This lost report has already been updated." });
      }

      const now = new Date();
      item.status = "submitted";
      item.foundLocation = foundLocation.trim();
      item.handoffLocation = handoffLocation.trim();
      item.foundAt = now;
      item.expiresAt = new Date(now.getTime() + lostFoundExpiryMs);
      await item.save();
      return res.json(lostFoundForViewer(item, req.student.userId, true));
    } catch (error) {
      return next(error);
    }
  });

  app.patch("/api/lost-found/:id/submission", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lost and found report ID." });
    }
    const { handoffLocation } = req.body ?? {};
    if (!isValidLostFoundLocation(handoffLocation)) {
      return res.status(400).json({ message: "Add where the item is submitted or being held." });
    }

    try {
      const item = await LostFoundItem.findById(req.params.id);
      if (!item || isLostFoundExpired(item)) {
        return res.status(404).json({ message: "Lost and found report not found." });
      }
      const currentStatus = lostFoundStatus(item);
      if (!["found", "submitted"].includes(currentStatus)) {
        return res.status(409).json({ message: "Mark this item as found before updating its submission location." });
      }

      const now = new Date();
      item.status = "submitted";
      item.handoffLocation = handoffLocation.trim();
      item.foundAt = item.foundAt || now;
      item.expiresAt = new Date(now.getTime() + lostFoundExpiryMs);
      await item.save();
      return res.json(lostFoundForViewer(item, req.student.userId, true));
    } catch (error) {
      return next(error);
    }
  });

  app.patch("/api/lost-found/:id", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lost and found report ID." });
    }
    const fields = ["title", "description", "photo", "location", "handoffLocation"];
    const { id } = req.params;
    const body = req.body ?? {};
    if (!fields.some((field) => Object.hasOwn(body, field))) {
      return res.status(400).json({ message: "Change at least one report field." });
    }

    try {
      const item = await LostFoundItem.findById(id);
      if (!item || isLostFoundExpired(item)) {
        return res.status(404).json({ message: "Lost and found report not found." });
      }
      if (String(item.createdBy) !== req.student.userId) {
        return res.status(403).json({ message: "Only the person who posted this report can edit it." });
      }

      if (Object.hasOwn(body, "title")) {
        if (typeof body.title !== "string" || body.title.trim().length < 3 || body.title.trim().length > 100) {
          return res.status(400).json({ message: "Item name must be between 3 and 100 characters." });
        }
        item.title = body.title.trim();
      }
      if (Object.hasOwn(body, "description")) {
        if (typeof body.description !== "string" || body.description.trim().length > 500) {
          return res.status(400).json({ message: "Details must be 500 characters or fewer." });
        }
        item.description = body.description.trim();
      }
      if (Object.hasOwn(body, "photo")) {
        if (!isValidLostFoundPhoto(body.photo)) {
          return res.status(400).json({ message: "Choose a JPEG, PNG, or WebP photo under 2 MB." });
        }
        item.photo = body.photo;
      }
      if (Object.hasOwn(body, "location")) {
        if (!isValidLostFoundLocation(body.location)) {
          return res.status(400).json({ message: "Location must be between 2 and 120 characters." });
        }
        item.location = body.location.trim();
      }
      if (Object.hasOwn(body, "handoffLocation")) {
        if (!isValidLostFoundLocation(body.handoffLocation)) {
          return res.status(400).json({ message: "Submission location must be between 2 and 120 characters." });
        }
        item.handoffLocation = body.handoffLocation.trim();
      }
      if (lostFoundStatus(item) !== "lost") {
        item.expiresAt = new Date(Date.now() + lostFoundExpiryMs);
      }
      await item.save();
      return res.json(lostFoundForViewer(item, req.student.userId, true));
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/lost-found/:id", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lost and found report ID." });
    }
    try {
      const item = await LostFoundItem.findById(req.params.id);
      if (!item || isLostFoundExpired(item)) {
        return res.status(404).json({ message: "Lost and found report not found." });
      }
      if (String(item.createdBy) !== req.student.userId) {
        return res.status(403).json({ message: "Only the person who posted this report can delete it." });
      }
      await item.deleteOne();
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/issues", optionalStudent, async (req, res, next) => {
    try {
      const issues = await Issue.find().sort({ createdAt: -1 }).lean();
      res.json(issues.map((issue) => issueForViewer(issue, req.student?.userId)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/issues", requireIssueAuthor, async (req, res, next) => {
    const {
      title,
      description,
      category = "other",
      location,
      photo = ""
    } = req.body ?? {};
    if (
      typeof category !== "string" ||
      !isValidIssueFields({ title, description, location, photo }) ||
      !categories.has(category)
    ) {
      return res.status(400).json({
        message: "Add a 3–100 character title, a description of at least 10 characters, a location, and a valid category. Photos must be JPEG, PNG, or WebP under 2 MB."
      });
    }
    if (req.admin?.category && req.admin.category !== "all" && req.admin.category !== category) {
      return res.status(403).json({ message: "Choose your department's category to report an issue." });
    }

    try {
      const issue = await Issue.create({
        title: title.trim(),
        description: description.trim(),
        category,
        location: location.trim(),
        photo,
        createdBy: req.student?.userId || null,
        supportedBy: []
      });
      return res.status(201).json(issueForViewer(issue, req.student?.userId));
    } catch (error) {
      return next(error);
    }
  });

  app.patch("/api/issues/:id", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }

    try {
      const issue = await Issue.findById(req.params.id);
      if (!issue) return res.status(404).json({ message: "Issue not found." });
      if (String(issue.createdBy || "") !== req.student.userId) {
        return res.status(403).json({ message: "Only the person who reported this issue can edit it." });
      }
      if (issue.deletedAt) return res.status(410).json({ message: "This issue has been removed." });
      if (issue.status !== "Open" || issue.inProgressAt) {
        return res.status(409).json({ message: "Issues can only be edited before staff starts work." });
      }

      const { title, description, location } = req.body ?? {};
      const photo = req.body?.photo === undefined ? issue.photo || "" : req.body.photo;
      if (!isValidIssueFields({ title, description, location, photo })) {
        return res.status(400).json({
          message: "Add a 3–100 character title, a description of at least 10 characters, a location, and a valid photo. Photos must be JPEG, PNG, or WebP under 2 MB."
        });
      }

      const updatedIssue = await Issue.findOneAndUpdate(
        {
          _id: req.params.id,
          createdBy: req.student.userId,
          status: "Open",
          inProgressAt: null,
          deletedAt: null
        },
        {
          $set: {
            title: title.trim(),
            description: description.trim(),
            location: location.trim(),
            photo
          }
        },
        { new: true, runValidators: true }
      );
      if (!updatedIssue) {
        return res.status(409).json({ message: "This issue can no longer be edited." });
      }
      return res.json(issueForViewer(updatedIssue, req.student.userId));
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/issues/:id/own", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }

    try {
      const deletedIssue = await Issue.findOneAndDelete({
        _id: req.params.id,
        createdBy: req.student.userId,
        status: "Open",
        inProgressAt: null,
        deletedAt: null
      });
      if (deletedIssue) return res.status(204).end();

      const issue = await Issue.findById(req.params.id);
      if (!issue) return res.status(404).json({ message: "Issue not found." });
      if (String(issue.createdBy || "") !== req.student.userId) {
        return res.status(403).json({ message: "Only the person who reported this issue can delete it." });
      }
      if (issue.deletedAt) return res.status(410).json({ message: "This issue has been removed." });
      return res.status(409).json({ message: "Issues can only be deleted before staff starts work." });
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/issues/:id/vote", requireStudent, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }

    try {
      const issue = await Issue.findOneAndUpdate(
        {
          _id: req.params.id,
          deletedAt: null,
          createdBy: { $ne: req.student.userId },
          supportedBy: { $ne: req.student.userId }
        },
        { $inc: { votes: 1 }, $addToSet: { supportedBy: req.student.userId } },
        { new: true, runValidators: true }
      );
      if (issue) return res.json(issueForViewer(issue, req.student.userId));

      const currentIssue = await Issue.findById(req.params.id);
      if (!currentIssue) return res.status(404).json({ message: "Issue not found." });
      if (currentIssue.deletedAt) return res.status(410).json({ message: "This issue has been removed." });
      if (String(currentIssue.createdBy || "") === req.student.userId) {
        return res.status(403).json({ message: "You can't support an issue you reported." });
      }
      if ((currentIssue.supportedBy || []).some((id) => String(id) === req.student.userId)) {
        return res.status(409).json({ message: "You've already supported this issue." });
      }
      return res.status(409).json({ message: "This issue could not be supported. Refresh and try again." });
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/student/register", async (req, res, next) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (!isValidEmail(email) || typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Enter a valid email and a password between 8 and 128 characters." });
    }

    try {
      if (await Student.findOne({ email })) {
        return res.status(409).json({ message: "An account with that email already exists. Sign in instead." });
      }
      const passwordSalt = randomBytes(16).toString("hex");
      const passwordHash = (await derivePassword(password, passwordSalt, 64)).toString("hex");
      const student = await Student.create({ email, passwordSalt, passwordHash });
      const token = jwt.sign({ role: "student", userId: String(student._id) }, tokenSecret, { expiresIn: "8h" });
      return res.status(201).json({ token, email: student.email, expiresIn: 28800 });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({ message: "An account with that email already exists. Sign in instead." });
      }
      return next(error);
    }
  });

  app.post("/api/student/session", async (req, res, next) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (!isValidEmail(email) || typeof password !== "string" || password.length > 128) {
      return res.status(401).json({ message: "Email or password didn't match." });
    }

    try {
      const student = await Student.findOne({ email });
      if (!student) return res.status(401).json({ message: "Email or password didn't match." });
      const passwordHash = (await derivePassword(password, student.passwordSalt, 64)).toString("hex");
      const savedHash = Buffer.from(student.passwordHash, "hex");
      const attemptedHash = Buffer.from(passwordHash, "hex");
      if (savedHash.length !== attemptedHash.length || !timingSafeEqual(savedHash, attemptedHash)) {
        return res.status(401).json({ message: "Email or password didn't match." });
      }

      const token = jwt.sign({ role: "student", userId: String(student._id) }, tokenSecret, { expiresIn: "8h" });
      return res.json({ token, email: student.email, expiresIn: 28800 });
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/admin/session", (req, res) => {
    const category = req.body?.category || "all";
    const pin = req.body?.pin;
    const expectedPin = category === "all" ? adminPin : departmentPins[category];
    if (
      (category !== "all" && !categories.has(category)) ||
      !expectedPin ||
      typeof pin !== "string" ||
      pin !== expectedPin
    ) {
      return res.status(401).json({ message: "That PIN didn’t match. Please try again." });
    }

    const token = jwt.sign({ role: "admin", category }, tokenSecret, { expiresIn: "8h" });
    return res.json({ token, category, expiresIn: 28800 });
  });

  app.patch("/api/issues/:id/status", requireAdmin, async (req, res, next) => {
    const { status, message } = req.body ?? {};
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }
    if (!statuses.has(status)) {
      return res.status(400).json({ message: "Choose a valid issue status." });
    }
    if (
      ["In Progress", "Resolved"].includes(status) &&
      (typeof message !== "string" || message.trim().length < 3 || message.trim().length > 500)
    ) {
      return res.status(400).json({ message: "Add an update message of 3–500 characters before changing this status." });
    }

    try {
      const issue = await Issue.findById(req.params.id);
      if (!issue) return res.status(404).json({ message: "Issue not found." });
      if (req.admin.category !== "all" && req.admin.category !== issue.category) {
        return res.status(403).json({ message: "Your staff account can only manage its own category." });
      }
      if (issue.deletedAt) return res.status(410).json({ message: "This issue has been removed." });

      issue.status = status;
      if (status === "In Progress" && !issue.inProgressAt) issue.inProgressAt = new Date();
      if (status === "Resolved" && !issue.resolvedAt) issue.resolvedAt = new Date();
      if (["In Progress", "Resolved"].includes(status)) {
        issue.statusUpdates.push({
          status,
          message: message.trim(),
          updatedByCategory: req.admin.category === "all" ? issue.category : req.admin.category,
          updatedAt: new Date()
        });
      }
      await issue.save();
      return res.json(issueForViewer(issue));
    } catch (error) {
      return next(error);
    }
  });

  app.patch("/api/issues/:id/transfer", requireAdmin, async (req, res, next) => {
    const { category, message } = req.body ?? {};
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }
    if (!categories.has(category) || typeof message !== "string" || message.trim().length < 3 || message.trim().length > 500) {
      return res.status(400).json({ message: "Choose a destination category and include a transfer message of 3–500 characters." });
    }

    try {
      const issue = await Issue.findById(req.params.id);
      if (!issue) return res.status(404).json({ message: "Issue not found." });
      if (issue.deletedAt) return res.status(410).json({ message: "This issue has been removed." });
      if (req.admin.category !== "all" && req.admin.category !== issue.category) {
        return res.status(403).json({ message: "Your staff account can only manage its own category." });
      }
      if (category === issue.category) {
        return res.status(400).json({ message: "Choose a different category to transfer this issue." });
      }

      issue.transferHistory.push({
        from: issue.category,
        to: category,
        message: message.trim(),
        transferredAt: new Date()
      });
      issue.category = category;
      await issue.save();
      return res.json(issueForViewer(issue));
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/issues/:id", requireAdmin, async (req, res, next) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: "Invalid issue ID." });
    }
    const reason = req.body?.reason;
    if (typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 500) {
      return res.status(400).json({ message: "Provide a deletion reason of 3–500 characters." });
    }

    try {
      const issue = await Issue.findById(req.params.id);
      if (!issue) return res.status(404).json({ message: "Issue not found." });
      if (issue.deletedAt) return res.status(410).json({ message: "This issue has already been removed." });
      if (req.admin.category !== "all" && req.admin.category !== issue.category) {
        return res.status(403).json({ message: "Your staff account can only manage its own category." });
      }

      issue.deletedAt = new Date();
      issue.deletionReason = reason.trim();
      issue.description = "";
      issue.location = "";
      issue.photo = "";
      await issue.save();
      return res.json(issueForViewer(issue));
    } catch (error) {
      return next(error);
    }
  });

  app.use((error, _req, res, _next) => {
    const validation = validationMessage(error);
    if (validation) return res.status(400).json({ message: validation });
    console.error("API request failed:", error);
    return res.status(500).json({ message: "Something went wrong. Please try again." });
  });

  return app;
}
