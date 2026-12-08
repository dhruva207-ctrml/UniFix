import mongoose from "mongoose";

const issueSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 1000
    },
    category: {
      type: String,
      enum: ["electricity", "water", "cleanliness", "infrastructure", "other"],
      default: "other"
    },
    location: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    photo: {
      type: String,
      maxlength: 2800000,
      default: ""
    },
    status: {
      type: String,
      enum: ["Open", "In Progress", "Resolved"],
      default: "Open"
    },
    votes: {
      type: Number,
      min: 0,
      default: 0
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      default: null
    },
    supportedBy: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Student" }],
      default: []
    },
    statusUpdates: {
      type: [{
        status: { type: String, enum: ["In Progress", "Resolved"], required: true },
        message: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
        updatedByCategory: { type: String, default: "all" },
        updatedAt: { type: Date, default: Date.now }
      }],
      default: []
    },
    inProgressAt: {
      type: Date,
      default: null
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    transferHistory: {
      type: [{
        from: { type: String, required: true },
        to: { type: String, required: true },
        message: { type: String, required: true, maxlength: 500 },
        transferredAt: { type: Date, default: Date.now }
      }],
      default: []
    },
    deletedAt: {
      type: Date,
      default: null
    },
    deletionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ""
    }
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);

export default mongoose.models.Issue || mongoose.model("Issue", issueSchema);
