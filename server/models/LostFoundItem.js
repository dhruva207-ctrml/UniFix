import mongoose from "mongoose";

const lostFoundItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["lost", "found"],
      required: true
    },
    status: {
      type: String,
      enum: ["lost", "found", "submitted"],
      required: true,
      default: "lost"
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ""
    },
    photo: {
      type: String,
      required: true,
      maxlength: 2800000
    },
    location: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    handoffLocation: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    foundLocation: {
      type: String,
      trim: true,
      maxlength: 120,
      default: ""
    },
    foundAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null,
      index: { expires: 0 }
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true
    }
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);

export default mongoose.models.LostFoundItem ||
  mongoose.model("LostFoundItem", lostFoundItemSchema);
