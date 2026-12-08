const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

export function getOverdueOpenIssues(issues, now = Date.now()) {
  return issues
    .filter((issue) => {
      if (issue.status !== "Open" || issue.deletedAt || issue.inProgressAt) return false;
      const createdAt = new Date(issue.createdAt).getTime();
      return Number.isFinite(createdAt) && now - createdAt >= threeDaysMs;
    })
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}
