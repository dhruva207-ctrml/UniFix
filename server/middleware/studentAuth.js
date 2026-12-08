import jwt from "jsonwebtoken";

export function createStudentAuth({ tokenSecret, optional = false }) {
  return function requireStudent(req, res, next) {
    const authorization = req.get("authorization") || "";
    const [scheme, token] = authorization.split(" ");

    if (scheme !== "Bearer" || !token) {
      if (optional) return next();
      return res.status(401).json({ message: "Student sign-in is required." });
    }

    try {
      const session = jwt.verify(token, tokenSecret);
      if (session.role !== "student" || !session.userId) {
        return res.status(403).json({ message: "A student account is required for this action." });
      }
      req.student = { userId: session.userId };
      return next();
    } catch {
      return res.status(401).json({ message: "Your student session has expired. Sign in again." });
    }
  };
}

export function createIssueAuthorAuth({ tokenSecret }) {
  return function requireIssueAuthor(req, res, next) {
    const authorization = req.get("authorization") || "";
    const [scheme, token] = authorization.split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ message: "Student or staff sign-in is required to report an issue." });
    }

    try {
      const session = jwt.verify(token, tokenSecret);
      if (session.role === "student" && session.userId) {
        req.student = { userId: session.userId };
        return next();
      }
      if (session.role === "admin") {
        req.admin = { ...session, category: session.category || "all" };
        return next();
      }
      return res.status(403).json({ message: "A student or staff account is required to report an issue." });
    } catch {
      return res.status(401).json({ message: "Your sign-in session has expired. Sign in again." });
    }
  };
}
