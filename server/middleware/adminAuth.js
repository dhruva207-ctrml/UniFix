import jwt from "jsonwebtoken";

export function createAdminAuth({ tokenSecret }) {
  return function requireAdmin(req, res, next) {
    const authorization = req.get("authorization") || "";
    const [scheme, token] = authorization.split(" ");

    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ message: "Admin access is required." });
    }

    try {
      const session = jwt.verify(token, tokenSecret);
      if (session.role !== "admin") {
        return res.status(403).json({ message: "This session is not authorized for admin actions." });
      }
      req.admin = { ...session, category: session.category || "all" };
      return next();
    } catch {
      return res.status(401).json({ message: "Your admin session has expired. Unlock admin access again." });
    }
  };
}
