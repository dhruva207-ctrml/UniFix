import assert from "node:assert/strict";
import { test } from "node:test";
import { getOverdueOpenIssues } from "../src/issueAlerts.js";

test("flags open reports at three days, excluding progressed, resolved, removed, and future reports", () => {
  const now = Date.parse("2026-12-07T12:00:00.000Z");
  const issues = [
    { _id: "exact", status: "Open", createdAt: new Date(now - 3 * 24 * 60 * 60 * 1000) },
    { _id: "oldest", status: "Open", createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
    { _id: "not-yet", status: "Open", createdAt: new Date(now - 3 * 24 * 60 * 60 * 1000 + 1) },
    { _id: "progress", status: "In Progress", createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
    { _id: "resolved", status: "Resolved", createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
    { _id: "removed", status: "Open", deletedAt: new Date(), createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
    { _id: "started", status: "Open", inProgressAt: new Date(), createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
    { _id: "future", status: "Open", createdAt: new Date(now + 1000) }
  ];

  assert.deepEqual(
    getOverdueOpenIssues(issues, now).map((issue) => issue._id),
    ["oldest", "exact"]
  );
});
