import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  ArrowRightLeft,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Droplets,
  Eye,
  EyeOff,
  Heart,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Menu,
  MessageSquareText,
  LogOut,
  Pencil,
  PackageSearch,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  Trees,
  UserRound,
  Wrench,
  X,
  Zap
} from "lucide-react";
import { getOverdueOpenIssues } from "./issueAlerts.js";
import { api } from "./api.js";

const categories = [
  { value: "all", label: "All issues", icon: Building2 },
  { value: "electricity", label: "Electricity", icon: Zap },
  { value: "water", label: "Water", icon: Droplets },
  { value: "cleanliness", label: "Cleanliness", icon: Trees },
  { value: "infrastructure", label: "Infrastructure", icon: Wrench },
  { value: "other", label: "Other", icon: CircleHelp }
];
const statuses = ["Open", "In Progress", "Resolved"];

function readSessionValue(key, fallback = "") {
  if (typeof window === "undefined") return fallback;
  const storage = window.sessionStorage;
  const currentValue = storage.getItem(`unifix-${key}`);
  if (currentValue !== null) return currentValue;

  const legacyValue = storage.getItem(`campuscare-${key}`);
  if (legacyValue !== null) {
    storage.setItem(`unifix-${key}`, legacyValue);
    storage.removeItem(`campuscare-${key}`);
    return legacyValue;
  }
  return fallback;
}

function writeSessionValue(key, value) {
  window.sessionStorage.setItem(`unifix-${key}`, value);
}

function removeSessionValue(key) {
  window.sessionStorage.removeItem(`unifix-${key}`);
  window.sessionStorage.removeItem(`campuscare-${key}`);
}

const savedToken = readSessionValue("admin-token");
const savedAdminCategory = readSessionValue("admin-category", "all");
const savedStudentToken = readSessionValue("student-token");
const savedStudentEmail = readSessionValue("student-email");

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function relativeDate(value) {
  if (!value) return "Just now";
  const hours = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 3600000));
  if (hours < 1) return "Less than an hour ago";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function categoryName(value) {
  return categories.find((category) => category.value === value)?.label || "Other";
}

function elapsedTime(value) {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function departmentPerformance(issues, category) {
  const acceptanceTimes = [];
  const resolutionTimes = [];

  for (const issue of issues) {
    if (issue.category !== category || issue.deletedAt) continue;
    const createdAt = elapsedTime(issue.createdAt);
    if (createdAt === null) continue;

    const lastTransfer = issue.transferHistory?.[issue.transferHistory.length - 1];
    const transferredAt = lastTransfer?.to === category ? elapsedTime(lastTransfer.transferredAt) : null;
    const arrivalAt = transferredAt ?? createdAt;
    const updates = (issue.statusUpdates || [])
      .filter((update) => update.updatedByCategory === category)
      .map((update) => ({ ...update, timestamp: elapsedTime(update.updatedAt) }))
      .filter((update) => update.timestamp !== null && update.timestamp >= arrivalAt)
      .sort((a, b) => a.timestamp - b.timestamp);
    const acceptedAt = updates.find((update) => update.status === "In Progress")?.timestamp
      ?? elapsedTime(issue.inProgressAt);
    const resolvedAt = updates.find((update) => update.status === "Resolved")?.timestamp
      ?? elapsedTime(issue.resolvedAt);

    if (acceptedAt !== null && acceptedAt >= arrivalAt) acceptanceTimes.push(acceptedAt - arrivalAt);
    if (resolvedAt !== null && resolvedAt >= arrivalAt) resolutionTimes.push(resolvedAt - arrivalAt);
  }

  const average = (times) => times.length
    ? times.reduce((total, time) => total + time, 0) / times.length
    : null;
  return {
    acceptance: { averageMs: average(acceptanceTimes), count: acceptanceTimes.length },
    resolution: { averageMs: average(resolutionTimes), count: resolutionTimes.length }
  };
}

function formatDuration(milliseconds) {
  if (milliseconds === null || milliseconds === undefined) return "—";
  const hours = milliseconds / 3600000;
  if (hours < 1) return `${Math.max(1, Math.round(milliseconds / 60000))} min`;
  if (hours < 24) return `${hours.toFixed(1)} hr`;
  return `${(hours / 24).toFixed(1)} days`;
}

function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(onDismiss, 3600);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;
  return (
    <div className={`toast ${toast.type}`} role="status">
      {toast.type === "success" ? <CheckCircle2 size={18} /> : <CircleHelp size={18} />}
      <span>{toast.message}</span>
      <button className="toast-close icon-button" aria-label="Dismiss message" onClick={onDismiss}>
        <X size={16} />
      </button>
    </div>
  );
}

function LostFoundPanel({
  items,
  loading,
  error,
  filter,
  expandedId,
  details,
  detailLoading,
  detailError,
  busy,
  onClose,
  onFilterChange,
  onRetry,
  onReport,
  onSelect,
  onRetryDetails,
  onEdit,
  onDelete,
  onMarkFound,
  onUpdateSubmission,
  desktop = false
}) {
  return (
    <section
      className={`lost-found-panel ${desktop ? "lost-found-card" : ""}`}
      id={desktop ? "lost-found-card" : "lost-found-panel"}
      aria-label="Lost and found reports"
    >
      <div className="lost-found-panel-heading">
        <div className="lost-found-panel-icon"><PackageSearch size={20} /></div>
        <div>
          <h2>Lost &amp; Found</h2>
          <p>Help reunite items with their owners.</p>
        </div>
        {onClose && (
          <button className="icon-button" aria-label="Close lost and found" onClick={onClose}>
            <X size={18} />
          </button>
        )}
      </div>
      <div className="lost-found-filters" aria-label="Filter reports">
        {["all", "lost", "found"].map((itemFilter) => (
          <button
            key={itemFilter}
            type="button"
            className={filter === itemFilter ? "active" : ""}
            aria-pressed={filter === itemFilter}
            onClick={() => onFilterChange(itemFilter)}
          >
            {itemFilter === "all" ? "All items" : itemFilter === "lost" ? "Lost" : "Found"}
          </button>
        ))}
      </div>
      <div className="lost-found-report-actions">
        <button type="button" className="report-lost-button" onClick={() => onReport("lost")}>
          <Plus size={16} /> Report lost
        </button>
        <button type="button" className="report-found-button" onClick={() => onReport("found")}>
          <Plus size={16} /> Report found
        </button>
      </div>
      <div className="lost-found-list">
        {loading ? (
          <div className="lost-found-message"><LoaderCircle size={18} className="spin" /> Loading reports…</div>
        ) : error ? (
          <div className="lost-found-message lost-found-error">
            <span>{error}</span>
            <button type="button" onClick={onRetry}>Try again</button>
          </div>
        ) : items.length === 0 ? (
          <div className="lost-found-empty">
            <PackageSearch size={26} />
            <strong>No {filter === "all" ? "lost or found" : filter} reports yet</strong>
            <span>Be the first to add one.</span>
          </div>
        ) : items.map((item) => {
          const itemId = String(item._id);
          const itemDetails = details[itemId] || item;
          const isExpanded = expandedId === itemId;
          const statusLabel = item.status === "submitted"
            ? "Found & submitted"
            : item.type === "lost" ? "Lost" : "Found";
          const summaryLocation = item.type === "lost" && item.status === "submitted"
            ? item.foundLocation
            : item.location;

          return (
            <article className={`lost-found-item ${isExpanded ? "expanded" : ""}`} key={itemId}>
              <button
                type="button"
                className="lost-found-item-title"
                aria-expanded={isExpanded}
                onClick={() => onSelect(item)}
              >
                <span className={`lost-found-type ${item.status === "submitted" ? "submitted" : item.type}`}>{statusLabel}</span>
                <strong>{item.title}</strong>
                <span className="lost-found-item-location">
                  <MapPin size={13} /> {item.type === "lost" && item.status !== "submitted" ? "Last seen" : "Found at"}: {summaryLocation || item.location}
                </span>
                <ChevronDown size={16} className="lost-found-chevron" />
              </button>
              {isExpanded && (
                <div className="lost-found-item-details">
                  {detailLoading === itemId ? (
                    <div className="lost-found-message"><LoaderCircle size={17} className="spin" /> Loading item details…</div>
                  ) : detailError ? (
                    <div className="lost-found-message lost-found-error">
                      <span>{detailError}</span>
                      <button type="button" onClick={() => onRetryDetails(itemId)}>Try again</button>
                    </div>
                  ) : itemDetails.photo ? (
                    <>
                      <img className="lost-found-item-photo" src={itemDetails.photo} alt={`Photo of ${itemDetails.title}`} />
                      {itemDetails.description && <p className="lost-found-description">{itemDetails.description}</p>}
                      <div className="lost-found-detail-row">
                        <MapPin size={15} />
                        <span>
                          <strong>{item.type === "lost" && item.status !== "submitted" ? "Last seen" : "Found at"}</strong>
                          {item.type === "lost" && item.status === "submitted" ? itemDetails.foundLocation : itemDetails.location}
                        </span>
                      </div>
                      {item.type === "lost" && item.status === "submitted" && (
                        <div className="lost-found-detail-row">
                          <MapPin size={15} />
                          <span><strong>Last seen</strong>{itemDetails.location}</span>
                        </div>
                      )}
                      <div className="lost-found-detail-row">
                        <MapPin size={15} />
                        <span>
                          <strong>{item.status === "submitted" ? "Submitted / being held at" : item.type === "lost" ? "If found, submit to" : "Submitted / currently kept at"}</strong>
                          {itemDetails.handoffLocation}
                        </span>
                      </div>
                      <span className="lost-found-posted">
                        Posted {itemDetails.createdAt ? new Date(itemDetails.createdAt).toLocaleDateString() : ""}
                      </span>
                      {itemDetails.expiresAt && (
                        <p className="lost-found-expiry">
                          Automatically removed {new Date(itemDetails.expiresAt).toLocaleString()}
                        </p>
                      )}
                      <div className="lost-found-item-actions">
                        {itemDetails.isCreator && (
                          <>
                            <button type="button" onClick={() => onEdit(itemDetails)}>
                              <Pencil size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              className="delete-lost-found-button"
                              disabled={busy === itemId}
                              onClick={() => onDelete(itemDetails)}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          </>
                        )}
                        {item.type === "lost" && item.status === "lost" ? (
                          <button
                            type="button"
                            className="mark-found-button"
                            onClick={() => onMarkFound(itemDetails)}
                          >
                            <Check size={14} /> Mark found &amp; submitted
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="mark-found-button"
                            onClick={() => onUpdateSubmission(itemDetails)}
                          >
                            <MapPin size={14} /> Update submission location
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="lost-found-message">Item details are unavailable.</div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function App() {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [category, setCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("popular");
  const [adminToken, setAdminToken] = useState(savedToken || "");
  const [adminDialog, setAdminDialog] = useState(false);
  const [adminPin, setAdminPin] = useState("");
  const [adminPinVisible, setAdminPinVisible] = useState(false);
  const [adminCategoryChoice, setAdminCategoryChoice] = useState("all");
  const [adminCategory, setAdminCategory] = useState(savedAdminCategory);
  const [adminReportOpen, setAdminReportOpen] = useState(false);
  const [studentToken, setStudentToken] = useState(savedStudentToken || "");
  const [studentEmail, setStudentEmail] = useState(savedStudentEmail);
  const [studentDialog, setStudentDialog] = useState(false);
  const [studentMode, setStudentMode] = useState("login");
  const [studentForm, setStudentForm] = useState({ email: "", password: "" });
  const [studentPasswordVisible, setStudentPasswordVisible] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [lostFoundItems, setLostFoundItems] = useState([]);
  const [lostFoundLoading, setLostFoundLoading] = useState(true);
  const [lostFoundError, setLostFoundError] = useState("");
  const [lostFoundOpen, setLostFoundOpen] = useState(false);
  const [lostFoundFilter, setLostFoundFilter] = useState("all");
  const [expandedLostFoundId, setExpandedLostFoundId] = useState("");
  const [lostFoundDetails, setLostFoundDetails] = useState({});
  const [lostFoundDetailLoading, setLostFoundDetailLoading] = useState("");
  const [lostFoundDetailError, setLostFoundDetailError] = useState("");
  const [lostFoundDialog, setLostFoundDialog] = useState(null);
  const [lostFoundForm, setLostFoundForm] = useState({
    title: "",
    description: "",
    location: "",
    handoffLocation: "",
    photo: ""
  });
  const [lostFoundSubmitting, setLostFoundSubmitting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({ title: "", description: "", category: "other", location: "", photo: "" });
  const [editingIssueId, setEditingIssueId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const contentRef = useRef(null);
  const transitionIndicatorRef = useRef(null);
  const previousView = useRef("");

  const showToast = (message, type = "success") => setToast({ message, type });
  const dismissToast = () => setToast(null);
  const replaceIssue = (updated) => {
    setIssues((current) => current.map((item) => item._id === updated._id
      ? { ...updated, isCreator: item.isCreator || updated.isCreator, hasSupported: item.hasSupported || updated.hasSupported }
      : item));
  };

  const loadIssues = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setLoadError("");
    try {
      setIssues(await api.getIssues(studentToken));
    } catch (error) {
      setLoadError(error.message);
      if (error.message.includes("student session has expired")) lockStudent();
    } finally {
      setLoading(false);
    }
  }, [studentToken]);

  const loadLostFound = useCallback(async (showLoading = true) => {
    if (showLoading) setLostFoundLoading(true);
    setLostFoundError("");
    try {
      const items = await api.getLostFound(studentToken);
      setLostFoundItems(items);
      setLostFoundDetails((current) => Object.entries(current).reduce((next, [itemId, details]) => {
        const summary = items.find((item) => String(item._id) === itemId);
        if (summary) next[itemId] = { ...details, ...summary };
        return next;
      }, {}));
      setExpandedLostFoundId((current) => items.some((item) => String(item._id) === current) ? current : "");
    } catch (error) {
      setLostFoundError(error.message);
    } finally {
      if (showLoading) setLostFoundLoading(false);
    }
  }, [studentToken]);

  useEffect(() => {
    loadIssues();
    const timer = window.setInterval(() => loadIssues(false), 15000);
    return () => window.clearInterval(timer);
  }, [loadIssues]);

  useEffect(() => {
    setLostFoundDetails({});
    setExpandedLostFoundId("");
    loadLostFound();
    const timer = window.setInterval(() => loadLostFound(false), 15000);
    return () => window.clearInterval(timer);
  }, [loadLostFound]);

  const scopedIssues = useMemo(
    () => adminToken && adminCategory !== "all"
      ? issues.filter((issue) => issue.category === adminCategory)
      : issues,
    [issues, adminToken, adminCategory]
  );
  const overdueOpenIssues = useMemo(
    () => adminToken && adminCategory === "all" ? getOverdueOpenIssues(issues) : [],
    [issues, adminToken, adminCategory]
  );
  const activeCategory = adminToken && adminCategory !== "all" ? adminCategory : category;

  useEffect(() => {
    const view = `${adminToken ? "admin" : "community"}:${activeCategory}:${statusFilter}:${sortBy}`;
    if (previousView.current === "") {
      previousView.current = view;
      return undefined;
    }
    if (previousView.current === view) return undefined;

    previousView.current = view;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const animations = [];
    const content = contentRef.current;
    if (content && typeof content.animate === "function") {
      animations.push(content.animate(
        [
          { opacity: 0.72, transform: "translateY(7px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
      ));
    }

    const indicator = transitionIndicatorRef.current;
    const gleam = indicator?.firstElementChild;
    if (indicator && gleam && typeof gleam.animate === "function") {
      animations.push(indicator.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }],
        { duration: 380, easing: "ease-out" }
      ));
      animations.push(gleam.animate(
        [{ transform: "translateX(-110%)" }, { transform: "translateX(340%)" }],
        { duration: 380, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)" }
      ));
    }

    return () => animations.forEach((animation) => animation.cancel());
  }, [activeCategory, adminToken, sortBy, statusFilter]);

  const visibleIssues = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...scopedIssues]
      .filter((issue) => activeCategory === "all" || issue.category === activeCategory)
      .filter((issue) => statusFilter === "all" || issue.status === statusFilter)
      .filter((issue) => !query || `${issue.title} ${issue.description} ${issue.location || ""} ${issue.deletionReason || ""}`.toLowerCase().includes(query))
      .sort((a, b) => {
        if (sortBy === "newest") return new Date(b.createdAt) - new Date(a.createdAt);
        return (b.votes || 0) - (a.votes || 0) || new Date(b.createdAt) - new Date(a.createdAt);
      });
  }, [scopedIssues, activeCategory, statusFilter, search, sortBy]);
  const visibleLostFoundItems = useMemo(
    () => lostFoundFilter === "all"
      ? lostFoundItems
      : lostFoundItems.filter((item) => item.type === lostFoundFilter),
    [lostFoundItems, lostFoundFilter]
  );

  const myIssues = useMemo(
    () => studentToken ? issues.filter((issue) => issue.isCreator) : [],
    [issues, studentToken]
  );
  const myLostFoundItems = useMemo(
    () => studentToken ? lostFoundItems.filter((item) => item.isCreator) : [],
    [lostFoundItems, studentToken]
  );

  const stats = useMemo(() => {
    const activeIssues = scopedIssues.filter((issue) =>
      !issue.deletedAt && (activeCategory === "all" || issue.category === activeCategory)
    );
    const open = activeIssues.filter((issue) => issue.status === "Open").length;
    const progress = activeIssues.filter((issue) => issue.status === "In Progress").length;
    const resolved = activeIssues.filter((issue) => issue.status === "Resolved").length;
    return { open, progress, resolved };
  }, [scopedIssues, activeCategory]);

  const categoryCounts = useMemo(
    () => Object.fromEntries(categories.map(({ value }) => [
      value,
      value === "all" ? issues.length : issues.filter((issue) => issue.category === value).length
    ])),
    [issues]
  );
  const departmentMetrics = useMemo(
    () => categories.slice(1).map(({ value, label }) => ({
      category: value,
      label,
      ...departmentPerformance(issues, value)
    })),
    [issues]
  );
  const leaderboard = useMemo(
    () => [...departmentMetrics].sort((a, b) => {
      if (a.resolution.averageMs === null) return b.resolution.averageMs === null ? 0 : 1;
      if (b.resolution.averageMs === null) return -1;
      return a.resolution.averageMs - b.resolution.averageMs ||
        (a.acceptance.averageMs ?? Number.POSITIVE_INFINITY) - (b.acceptance.averageMs ?? Number.POSITIVE_INFINITY);
    }),
    [departmentMetrics]
  );
  const selectedDepartmentMetrics = adminToken && adminCategory !== "all"
    ? departmentMetrics.find((metric) => metric.category === adminCategory)
    : null;
  const lostFoundMode = lostFoundDialog?.mode;
  const lostFoundNeedsDetails = lostFoundMode === "create" || lostFoundMode === "edit";
  const lostFoundFormTitle = lostFoundMode === "edit"
    ? `Edit your ${lostFoundDialog.type} item report.`
    : lostFoundMode === "mark-found"
      ? "Mark this item found."
      : lostFoundMode === "update-submission"
        ? "Update its handoff location."
        : lostFoundDialog?.type === "lost" ? "Report a lost item." : "Report a found item.";

  async function handleSubmit(event) {
    event.preventDefault();
    if (editingIssueId && !studentToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as the creator to edit this issue.", "error");
      return;
    }
    if (!editingIssueId && !studentToken && !adminToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as a student before reporting an issue.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const issueId = editingIssueId;
      if (issueId) {
        const updatedIssue = await api.updateIssue(issueId, {
          title: form.title,
          description: form.description,
          location: form.location,
          photo: form.photo
        }, studentToken);
        replaceIssue(updatedIssue);
      } else {
        const newIssue = await api.createIssue(form, studentToken || adminToken);
        setIssues((current) => [newIssue, ...current]);
      }
      setForm({ title: "", description: "", category: "other", location: "", photo: "" });
      setEditingIssueId("");
      showToast(issueId ? "Your issue was updated." : "Your issue is on the board. Thanks for speaking up!");
    } catch (error) {
      if (error.message.includes("student session has expired")) {
        lockStudent();
        setStudentMode("login");
        setStudentDialog(true);
      }
      showToast(error.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  function startIssueEdit(issue) {
    if (!studentToken || !issue.isCreator || issue.deletedAt || issue.status !== "Open" || issue.inProgressAt) return;
    setForm({
      title: issue.title,
      description: issue.description,
      category: issue.category,
      location: issue.location,
      photo: issue.photo || ""
    });
    setEditingIssueId(String(issue._id));
    setProfileOpen(false);
    if (adminToken) setAdminReportOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById("issue-report-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function cancelIssueEdit() {
    setEditingIssueId("");
    setForm({ title: "", description: "", category: "other", location: "", photo: "" });
  }

  async function handleOwnIssueDelete(issue) {
    if (!studentToken || !issue.isCreator || issue.deletedAt || issue.status !== "Open" || issue.inProgressAt) return;
    if (!window.confirm(`Delete your “${issue.title}” issue? This cannot be undone.`)) return;

    const issueId = String(issue._id);
    setBusy(issueId);
    try {
      await api.deleteOwnIssue(issueId, studentToken);
      setIssues((current) => current.filter((item) => String(item._id) !== issueId));
      if (editingIssueId === issueId) cancelIssueEdit();
      setProfileOpen(false);
      showToast("Your issue was deleted.");
    } catch (error) {
      if (error.message.includes("student session has expired")) {
        lockStudent();
        setStudentMode("login");
        setStudentDialog(true);
      }
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  async function handleVote(issue) {
    if (!studentToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as a student to support an issue.", "error");
      return;
    }
    if (issue.isCreator || issue.hasSupported) return;
    setBusy(issue._id);
    try {
      const updated = await api.vote(issue._id, studentToken);
      replaceIssue(updated);
    } catch (error) {
      if (error.message.includes("student session has expired")) lockStudent();
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showToast("Choose a JPEG, PNG, or WebP image.", "error");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast("Photos must be smaller than 2 MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setForm((current) => ({ ...current, photo: reader.result }));
    };
    reader.onerror = () => showToast("We couldn't read that photo. Try another image.", "error");
    reader.readAsDataURL(file);
  }

  function rememberLostFoundItem(item) {
    const summary = {
      _id: item._id,
      type: item.type,
      status: item.status,
      title: item.title,
      location: item.location,
      handoffLocation: item.handoffLocation,
      foundLocation: item.foundLocation,
      foundAt: item.foundAt,
      expiresAt: item.expiresAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      isCreator: item.isCreator
    };
    setLostFoundItems((current) => current.some((existing) => existing._id === item._id)
      ? current.map((existing) => existing._id === item._id ? summary : existing)
      : [summary, ...current].slice(0, 50));
    setLostFoundDetails((current) => ({ ...current, [item._id]: item }));
  }

  function openLostFoundForm(type) {
    setLostFoundDialog({ mode: "create", type });
    setLostFoundForm({ title: "", description: "", location: "", handoffLocation: "", photo: "" });
    if (!studentToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as a student to post a lost or found item.", "error");
    }
  }

  function openLostFoundEditor(item) {
    const itemId = String(item._id);
    const details = item || lostFoundDetails[itemId];
    if (!details?.isCreator) return;
    setLostFoundForm({
      title: details.title,
      description: details.description || "",
      location: details.location,
      handoffLocation: details.handoffLocation,
      photo: details.photo
    });
    setLostFoundDialog({ mode: "edit", type: details.type, itemId });
  }

  function openLostFoundAction(mode, item) {
    const itemId = String(item._id);
    const details = lostFoundDetails[itemId] || item;
    setLostFoundForm({
      title: details.title || "",
      description: details.description || "",
      location: mode === "mark-found" ? "" : details.location || "",
      handoffLocation: mode === "mark-found" ? "" : details.handoffLocation || "",
      photo: details.photo || ""
    });
    setLostFoundDialog({ mode, type: details.type, itemId });
    if (!studentToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as a student to update this report.", "error");
    }
  }

  function handleLostFoundPhotoChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showToast("Choose a JPEG, PNG, or WebP image.", "error");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast("Photos must be smaller than 2 MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLostFoundForm((current) => ({ ...current, photo: reader.result }));
      }
    };
    reader.onerror = () => showToast("We couldn't read that photo. Try another image.", "error");
    reader.readAsDataURL(file);
  }

  async function loadLostFoundDetails(itemId, force = false) {
    if (!force && lostFoundDetails[itemId]) return lostFoundDetails[itemId];
    setLostFoundDetailLoading(itemId);
    setLostFoundDetailError("");
    try {
      const details = await api.getLostFoundItem(itemId, studentToken);
      setLostFoundDetails((current) => ({ ...current, [itemId]: details }));
      return details;
    } catch (error) {
      setLostFoundDetailError(error.message);
      return null;
    } finally {
      setLostFoundDetailLoading("");
    }
  }

  async function handleProfileLostFoundEdit(item) {
    const itemId = String(item._id);
    setProfileOpen(false);
    const details = await loadLostFoundDetails(itemId, true);
    if (details) {
      openLostFoundEditor(details);
    } else {
      showToast("Unable to load this Lost & Found report for editing.", "error");
    }
  }

  async function handleProfileLostFoundDelete(item) {
    setProfileOpen(false);
    await handleLostFoundDelete(item);
  }

  async function handleLostFoundItemSelect(item) {
    const itemId = String(item._id);
    if (expandedLostFoundId === itemId) {
      setExpandedLostFoundId("");
      return;
    }
    setExpandedLostFoundId(itemId);
    setLostFoundDetailError("");
    await loadLostFoundDetails(itemId);
  }

  async function handleLostFoundSubmit(event) {
    event.preventDefault();
    if (!studentToken) {
      setStudentMode("login");
      setStudentDialog(true);
      showToast("Sign in as a student to update this report.", "error");
      return;
    }

    if (!lostFoundDialog) return;
    setLostFoundSubmitting(true);
    try {
      let updated;
      if (lostFoundDialog.mode === "create") {
        updated = await api.createLostFound({ ...lostFoundForm, type: lostFoundDialog.type }, studentToken);
      } else if (lostFoundDialog.mode === "edit") {
        updated = await api.updateLostFound(lostFoundDialog.itemId, lostFoundForm, studentToken);
      } else if (lostFoundDialog.mode === "mark-found") {
        updated = await api.markLostFoundFound(lostFoundDialog.itemId, {
          foundLocation: lostFoundForm.location,
          handoffLocation: lostFoundForm.handoffLocation
        }, studentToken);
      } else {
        updated = await api.updateLostFoundSubmission(lostFoundDialog.itemId, {
          handoffLocation: lostFoundForm.handoffLocation
        }, studentToken);
      }

      rememberLostFoundItem(updated);
      setLostFoundFilter("all");
      setExpandedLostFoundId(updated._id);
      setLostFoundOpen(true);
      setLostFoundDialog(null);
      setLostFoundForm({ title: "", description: "", location: "", handoffLocation: "", photo: "" });
      const messages = {
        create: lostFoundDialog.type === "lost" ? "Lost item posted." : "Found item posted.",
        edit: "Your report was updated.",
        "mark-found": "Item marked found and submitted.",
        "update-submission": "Submission location updated."
      };
      showToast(messages[lostFoundDialog.mode]);
    } catch (error) {
      if (error.message.includes("student session has expired")) {
        lockStudent();
        setStudentMode("login");
        setStudentDialog(true);
      }
      showToast(error.message, "error");
    } finally {
      setLostFoundSubmitting(false);
    }
  }

  async function handleLostFoundDelete(item) {
    if (!item.isCreator || !window.confirm(`Delete your “${item.title}” report?`)) return;
    const itemId = String(item._id);
    setBusy(itemId);
    try {
      await api.deleteLostFound(itemId, studentToken);
      setLostFoundItems((current) => current.filter((entry) => entry._id !== itemId));
      setLostFoundDetails((current) => {
        const remaining = { ...current };
        delete remaining[itemId];
        return remaining;
      });
      setExpandedLostFoundId("");
      showToast("Your Lost & Found report was deleted.");
    } catch (error) {
      if (error.message.includes("student session has expired")) {
        lockStudent();
        setStudentMode("login");
        setStudentDialog(true);
      }
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  async function handleAdminLogin(event) {
    event.preventDefault();
    setBusy("login");
    try {
      const { token, category: assignedCategory } = await api.login(adminPin, adminCategoryChoice);
      writeSessionValue("admin-token", token);
      writeSessionValue("admin-category", assignedCategory);
      setAdminToken(token);
      setAdminCategory(assignedCategory);
      setCategory(assignedCategory);
      setProfileOpen(false);
      if (assignedCategory !== "all") setForm((current) => ({ ...current, category: assignedCategory }));
      setAdminReportOpen(false);
      setAdminDialog(false);
      setAdminPin("");
      showToast("Admin tools unlocked for this session.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  async function handleStudentAuth(event) {
    event.preventDefault();
    setBusy("student-login");
    try {
      const signIn = studentMode === "register" ? api.studentRegister : api.studentLogin;
      const { token, email } = await signIn(studentForm.email, studentForm.password);
      writeSessionValue("student-token", token);
      writeSessionValue("student-email", email);
      setStudentToken(token);
      setStudentEmail(email);
      setStudentDialog(false);
      setStudentForm({ email: "", password: "" });
      showToast(studentMode === "register" ? "Student account created and signed in." : "Signed in as a student.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  function closeStudentDialog() {
    setStudentDialog(false);
    setStudentPasswordVisible(false);
    if (!studentToken) setLostFoundDialog(null);
  }

  function lockStudent() {
    removeSessionValue("student-token");
    removeSessionValue("student-email");
    setStudentToken("");
    setStudentEmail("");
    setProfileOpen(false);
    cancelIssueEdit();
    showToast("Student account signed out.");
  }

  function lockAdmin() {
    removeSessionValue("admin-token");
    removeSessionValue("admin-category");
    setAdminToken("");
    setAdminCategory("all");
    setCategory("all");
    setAdminReportOpen(false);
    showToast("Admin tools are locked.");
  }

  async function handleStatus(issue, status, message) {
    setBusy(issue._id);
    try {
      const updated = await api.updateStatus(issue._id, status, message, adminToken);
      replaceIssue(updated);
      showToast(`Issue marked ${status.toLowerCase()}.`);
    } catch (error) {
      if (error.message.includes("session has expired") || error.message.includes("Admin access")) lockAdmin();
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  async function handleDelete(issue) {
    const reason = window.prompt(`Why is “${issue.title}” being removed? This reason will be shown on the student board.`);
    if (reason === null) return;
    if (reason.trim().length < 3) {
      showToast("Enter a deletion reason of at least 3 characters.", "error");
      return;
    }
    setBusy(issue._id);
    try {
      const updated = await api.deleteIssue(issue._id, reason, adminToken);
      replaceIssue(updated);
      showToast("Issue removed. Students can see the reason on the board.");
    } catch (error) {
      if (error.message.includes("session has expired") || error.message.includes("Admin access")) lockAdmin();
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }

  }

  async function handleTransfer(issue, targetCategory, message) {
    setBusy(issue._id);
    try {
      const updated = await api.transferIssue(issue._id, targetCategory, message, adminToken);
      replaceIssue(updated);
      showToast(`Issue transferred to ${categoryName(targetCategory)}.`);
    } catch (error) {
      if (error.message.includes("session has expired") || error.message.includes("Admin access")) lockAdmin();
      showToast(error.message, "error");
    } finally {
      setBusy("");
    }
  }

  const lostFoundPanelProps = {
    items: visibleLostFoundItems,
    loading: lostFoundLoading,
    error: lostFoundError,
    filter: lostFoundFilter,
    expandedId: expandedLostFoundId,
    details: lostFoundDetails,
    detailLoading: lostFoundDetailLoading,
    detailError: lostFoundDetailError,
    busy,
    onFilterChange: setLostFoundFilter,
    onRetry: loadLostFound,
    onReport: openLostFoundForm,
    onSelect: handleLostFoundItemSelect,
    onRetryDetails: (itemId) => loadLostFoundDetails(itemId, true),
    onEdit: openLostFoundEditor,
    onDelete: handleLostFoundDelete,
    onMarkFound: (item) => openLostFoundAction("mark-found", item),
    onUpdateSubmission: (item) => openLostFoundAction("update-submission", item)
  };

  return (
    <div className={`app-shell ${menuOpen ? "mobile-nav-open" : ""}`}>
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="UniFix home">
          <span className="brand-mark"><Sparkles size={20} /></span>
          <span>Uni<span className="brand-light">Fix</span></span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <button className="side-link active" onClick={() => { setCategory(adminToken && adminCategory !== "all" ? adminCategory : "all"); setStatusFilter("all"); setMenuOpen(false); }}>
          <Building2 size={18} /><span>{adminToken && adminCategory !== "all" ? `${categoryName(adminCategory)} department` : "Issue board"}</span><span className="side-total">{scopedIssues.length}</span>
        </button>
        <div className="side-label category-label">CATEGORIES</div>
        <nav className="category-nav" aria-label="Filter by category">
          {categories.filter(({ value }) => !adminToken || adminCategory === "all" || value === adminCategory).map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              className={`side-link ${activeCategory === value ? "selected" : ""}`}
              onClick={() => { setCategory(value); setMenuOpen(false); }}
              aria-pressed={category === value}
            >
              <Icon size={17} /><span>{label}</span><span className="side-total">{categoryCounts[value] || 0}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-note">
          <div className="note-icon"><Heart size={16} /></div>
          <strong>A better campus starts here.</strong>
          <p>Every report helps make our shared spaces better for everyone.</p>
        </div>
        <div className="sidebar-footer"><span className="online-dot" /> Campus community</div>
      </aside>
      {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><Menu size={20} /></button>
          <div className="breadcrumb">Campus <span>/</span> <strong>{adminToken && adminCategory !== "all" ? `${categoryName(adminCategory)} department` : "Issue board"}</strong></div>
          <div className="topbar-actions">
            {!adminToken && (
              studentToken ? (
                <button className="student-button" onClick={lockStudent} title="Sign out of student account">
                  <UserRound size={15} /><span>{studentEmail}</span><LogOut size={14} />
                </button>
              ) : (
                <button className="student-button" onClick={() => { setStudentMode("login"); setStudentDialog(true); }}>
                  <UserRound size={15} /><span>Student sign in</span>
                </button>
              )
            )}
            {adminToken ? (
              <button className="admin-button is-unlocked" onClick={lockAdmin}><ShieldCheck size={16} /> Admin unlocked</button>
            ) : (
              <button className="admin-button" onClick={() => setAdminDialog(true)}><LockKeyhole size={15} /> Admin</button>
            )}
            <div className="lost-found-menu">
              <button
                type="button"
                className="lost-found-trigger"
                aria-label={`Lost and found, ${lostFoundItems.length} recent reports`}
                aria-expanded={lostFoundOpen}
                aria-controls="lost-found-panel"
                onClick={() => {
                  setLostFoundOpen((open) => !open);
                  if (lostFoundError) loadLostFound();
                }}
              >
                <BellRing size={21} />
                <span>Lost &amp; Found</span>
                <span className="lost-found-count">{lostFoundItems.length > 99 ? "99+" : lostFoundItems.length}</span>
              </button>
              {lostFoundOpen && (
                <LostFoundPanel
                  {...lostFoundPanelProps}
                  onClose={() => setLostFoundOpen(false)}
                />
              )}
            </div>
            {!adminToken && (
              <div className="profile-menu-wrapper">
                <button
                  type="button"
                  className="avatar profile-trigger"
                  aria-label={studentToken ? "Open your submissions" : "Sign in to manage your submissions"}
                  aria-expanded={profileOpen}
                  aria-controls="profile-panel"
                  onClick={() => {
                    setProfileOpen((open) => !open);
                    if (!profileOpen) setLostFoundOpen(false);
                  }}
                >
                  {studentToken && studentEmail ? studentEmail.charAt(0).toUpperCase() : "C"}
                </button>
                {profileOpen && (
                  <section className="profile-panel" id="profile-panel" aria-label="Profile and your submissions">
                  <div className="profile-panel-heading">
                    <div className="profile-panel-icon"><UserRound size={18} /></div>
                    <div>
                      <h2>My submissions</h2>
                      <p>{studentToken ? studentEmail : "Sign in to manage your reports."}</p>
                    </div>
                    <button className="icon-button" aria-label="Close profile menu" onClick={() => setProfileOpen(false)}>
                      <X size={18} />
                    </button>
                  </div>
                  {!studentToken ? (
                    <div className="profile-empty">
                      <p>Sign in as a student to edit or delete the reports you created.</p>
                      <button
                        type="button"
                        className="profile-sign-in"
                        onClick={() => {
                          setProfileOpen(false);
                          setStudentMode("login");
                          setStudentDialog(true);
                        }}
                      >
                        <UserRound size={15} /> Student sign in
                      </button>
                    </div>
                  ) : (
                    <div className="profile-post-sections">
                      <section className="profile-post-section" aria-labelledby="my-issues-heading">
                        <div className="profile-section-heading">
                          <h3 id="my-issues-heading">Issue reports</h3>
                          <span>{myIssues.length}</span>
                        </div>
                        {myIssues.length === 0 ? (
                          <p className="profile-section-empty">You haven’t submitted any issue reports.</p>
                        ) : myIssues.map((issue) => {
                          const issueId = String(issue._id);
                          return (
                            <article className="profile-post-item" key={issueId}>
                              <div className="profile-post-copy">
                                <strong>{issue.title}</strong>
                                <span>{issue.deletedAt ? "Removed" : `${categoryName(issue.category)} · ${issue.status}`}</span>
                                {issue.deletedAt && issue.deletionReason && <small>{issue.deletionReason}</small>}
                              </div>
                              {!issue.deletedAt && issue.status === "Open" && !issue.inProgressAt ? (
                                <div className="profile-post-actions">
                                  <button type="button" onClick={() => startIssueEdit(issue)} aria-label={`Edit ${issue.title}`}>
                                    <Pencil size={13} /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="profile-delete-action"
                                    disabled={busy === issueId}
                                    onClick={() => handleOwnIssueDelete(issue)}
                                    aria-label={`Delete ${issue.title}`}
                                  >
                                    <Trash2 size={13} /> Delete
                                  </button>
                                </div>
                              ) : !issue.deletedAt ? (
                                <small className="profile-post-note">Locked after staff starts work</small>
                              ) : null}
                            </article>
                          );
                        })}
                      </section>
                      <section className="profile-post-section" aria-labelledby="my-lost-found-heading">
                        <div className="profile-section-heading">
                          <h3 id="my-lost-found-heading">Lost &amp; Found posts</h3>
                          <span>{myLostFoundItems.length}</span>
                        </div>
                        {myLostFoundItems.length === 0 ? (
                          <p className="profile-section-empty">You haven’t posted any Lost &amp; Found items.</p>
                        ) : myLostFoundItems.map((item) => {
                          const itemId = String(item._id);
                          return (
                            <article className="profile-post-item" key={itemId}>
                              <div className="profile-post-copy">
                                <strong>{item.title}</strong>
                                <span>{item.status === "submitted" ? "Found & submitted" : item.type === "lost" ? "Lost item" : "Found item"}</span>
                              </div>
                              <div className="profile-post-actions">
                                <button
                                  type="button"
                                  disabled={lostFoundDetailLoading === itemId}
                                  onClick={() => handleProfileLostFoundEdit(item)}
                                  aria-label={`Edit ${item.title}`}
                                >
                                  <Pencil size={13} /> Edit
                                </button>
                                <button
                                  type="button"
                                  className="profile-delete-action"
                                  disabled={busy === itemId}
                                  onClick={() => handleProfileLostFoundDelete(item)}
                                  aria-label={`Delete ${item.title}`}
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </section>
                      <div className="profile-panel-footer">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            lockStudent();
                          }}
                        >
                          <LogOut size={14} /> Sign out
                        </button>
                      </div>
                    </div>
                  )}
                  </section>
                )}
              </div>
            )}
          </div>
        </header>

        <div className="content" ref={contentRef}>
          <div className="page-transition-indicator" ref={transitionIndicatorRef} aria-hidden="true">
            <span />
          </div>
          <section className="welcome-row">
            <div className="welcome-content">
              <div className="eyebrow"><span className="eyebrow-line" /> A BETTER CAMPUS, TOGETHER</div>
              <h1>Good things happen<br className="desktop-break" /> when we <span>speak up.</span></h1>
              <p className="welcome-copy">
                {adminToken
                  ? "Manage department reports. Issue reporting is available if you need it."
                  : "See something? Tell us what needs fixing, where it is, and what happened."}
              </p>
              {adminToken && !editingIssueId && (
                <button
                  type="button"
                  className="admin-report-toggle"
                  aria-expanded={adminReportOpen}
                  aria-controls={adminReportOpen ? "issue-report-form" : undefined}
                  onClick={() => setAdminReportOpen((open) => !open)}
                >
                  <span>{adminReportOpen ? "Close issue report" : "Report an issue"} <small>OPTIONAL</small></span>
                  <ChevronDown className={adminReportOpen ? "rotated" : ""} size={15} />
                </button>
              )}
              {(!adminToken || adminReportOpen || editingIssueId) && <form id="issue-report-form" className={`quick-report-form ${adminToken ? "compact-report-form" : ""}`} onSubmit={handleSubmit}>
                {editingIssueId && (
                  <div className="issue-edit-note">
                    <Pencil size={14} />
                    <span>Editing your open report. Category changes require a department transfer.</span>
                  </div>
                )}
                <label className="form-field-label" htmlFor="issue-title">What needs fixing?</label>
                <input
                  id="issue-title"
                  className="quick-title-input"
                  required
                  minLength={3}
                  maxLength={100}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  placeholder="e.g. Broken light in the library"
                />
                <div className="required-details">
                  <label className="form-field-label" htmlFor="issue-description">Add details <span className="required">Required</span></label>
                  <textarea
                    id="issue-description"
                    required
                    minLength={10}
                    maxLength={1000}
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                    placeholder="Describe what is wrong so staff know how to help."
                    rows={3}
                  />
                  <label className="form-field-label" htmlFor="issue-location">Where is it? <span className="required">Required</span></label>
                  <input
                    id="issue-location"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.location}
                    onChange={(event) => setForm({ ...form, location: event.target.value })}
                    placeholder="Building, floor, room, or nearby landmark"
                  />
                  <label className="form-field-label" htmlFor="issue-category">Which category fits best? <span className="required">Required</span></label>
                  <select id="issue-category" required disabled={Boolean(editingIssueId)} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                    {categories.slice(1).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <label className="form-field-label" htmlFor="issue-photo">Photo <span className="optional">OPTIONAL</span></label>
                  <input
                    id="issue-photo"
                    className="photo-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                  />
                  {form.photo && (
                    <div className="photo-preview">
                      <img src={form.photo} alt="Preview of the attached issue photo" />
                      <button type="button" className="text-button" onClick={() => setForm({ ...form, photo: "" })}>Remove photo <X size={14} /></button>
                    </div>
                  )}
                  <label className="photo-upload" htmlFor="issue-photo"><ImagePlus size={16} /> Choose a photo (JPEG, PNG, WebP · max 2 MB)</label>
                </div>
                <div className="issue-form-actions">
                  {editingIssueId && <button className="cancel-issue-edit" type="button" onClick={cancelIssueEdit} disabled={submitting}>Cancel</button>}
                  <button className="quick-submit" type="submit" disabled={submitting}>
                    {submitting
                      ? <><LoaderCircle className="spin" size={16} /> {editingIssueId ? "Saving…" : "Sending…"}</>
                      : editingIssueId ? <>Save changes <Check size={16} /></> : <>Report issue <ArrowRight size={16} /></>}
                  </button>
                </div>
              </form>}
              {(!adminToken || adminReportOpen) && (
                <div className="quick-hint"><ShieldCheck size={14} /> Required details help staff locate and fix the issue faster.</div>
              )}
            </div>
            <LostFoundPanel {...lostFoundPanelProps} desktop />
          </section>

          <section className="stats-grid" aria-label="Issue summary">
            <StatCard label="Open issues" compactLabel="Open" value={stats.open} icon={MessageSquareText} tone="blue" caption="Awaiting attention" />
            <StatCard label="In progress" compactLabel="Working" value={stats.progress} icon={ArrowDownUp} tone="amber" caption="Being worked on" />
            <StatCard label="Resolved" compactLabel="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" caption="Making a difference" />
          </section>

          {adminToken && adminCategory === "all" && overdueOpenIssues.length > 0 && (
            <section className="overdue-alert" aria-labelledby="overdue-alert-heading" aria-live="polite">
              <div className="overdue-alert-icon" aria-hidden="true"><Clock3 size={19} /></div>
              <div className="overdue-alert-content">
                <div className="section-kicker">ACTION REQUIRED · 3+ DAYS OPEN</div>
                <h2 id="overdue-alert-heading">
                  {overdueOpenIssues.length} {overdueOpenIssues.length === 1 ? "issue has" : "issues have"} not been moved to In Progress
                </h2>
                <p className="overdue-alert-note">These reports have remained Open for at least 72 hours. The alert clears when an issue is started, resolved, or removed.</p>
                <ul className="overdue-alert-list">
                  {overdueOpenIssues.map((issue) => (
                    <li className="overdue-alert-item" key={issue._id}>
                      <div className="overdue-alert-issue">
                        <strong>{issue.title}</strong>
                        <span>{categoryName(issue.category)}{issue.location ? ` · ${issue.location}` : ""}</span>
                      </div>
                      <time dateTime={new Date(issue.createdAt).toISOString()}>
                        Open {formatDuration(Date.now() - new Date(issue.createdAt).getTime())}
                      </time>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {selectedDepartmentMetrics && (
            <section className="performance-panel" aria-labelledby="department-performance-heading">
              <div className="panel-heading">
                <div>
                  <div className="section-kicker">DEPARTMENT PERFORMANCE</div>
                  <h2 id="department-performance-heading">{categoryName(adminCategory)} response times</h2>
                </div>
              </div>
              <p className="performance-note">Average time from receiving an issue to starting work or resolving it.</p>
              <div className="performance-metrics">
                <PerformanceMetric
                  label="Average acceptance"
                  value={formatDuration(selectedDepartmentMetrics.acceptance.averageMs)}
                  count={selectedDepartmentMetrics.acceptance.count}
                  detail="issues moved to In Progress"
                  icon={ArrowDownUp}
                  tone="amber"
                />
                <PerformanceMetric
                  label="Average resolution"
                  value={formatDuration(selectedDepartmentMetrics.resolution.averageMs)}
                  count={selectedDepartmentMetrics.resolution.count}
                  detail="issues resolved"
                  icon={CheckCircle2}
                  tone="green"
                />
              </div>
            </section>
          )}

          {adminToken && adminCategory === "all" && (
            <section className="performance-panel leaderboard-panel" aria-labelledby="department-leaderboard-heading">
              <div className="panel-heading">
                <div>
                  <div className="section-kicker">CAMPUS-WIDE PERFORMANCE</div>
                  <h2 id="department-leaderboard-heading">Department leaderboard</h2>
                </div>
              </div>
              <p className="performance-note">Ranked by average resolution time, fastest first. The clock starts when a department receives the issue.</p>
              <div className="leaderboard-list" role="table" aria-label="Department average response times">
                <div className="leaderboard-head" role="row">
                  <span role="columnheader">Rank</span>
                  <span role="columnheader">Department</span>
                  <span role="columnheader">Avg. accept</span>
                  <span role="columnheader">Avg. resolve</span>
                </div>
                {leaderboard.map((department, index) => (
                  <div className="leaderboard-row" role="row" key={department.category}>
                    <strong className="leaderboard-rank" role="cell">{index + 1}</strong>
                    <strong className="leaderboard-department" role="cell">{department.label}</strong>
                    <MetricCell metric={department.acceptance} detail="accepted" />
                    <MetricCell metric={department.resolution} detail="resolved" />
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="board-layout">
            <section className="issues-panel" aria-labelledby="issues-heading">
              <div className="panel-heading">
                <div>
                  <div className="section-kicker">{adminToken && adminCategory !== "all" ? `${categoryName(adminCategory).toUpperCase()} DEPARTMENT` : "COMMUNITY BOARD"}</div>
                  <h2 id="issues-heading">{adminToken && adminCategory !== "all" ? `${categoryName(adminCategory)} reports` : "Recent issues"} <span className="result-count">{visibleIssues.length}</span></h2>
                </div>
                <label className="sort-control">
                  <span className="sr-only">Sort issues</span>
                  <ArrowDownUp size={15} />
                  <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                    <option value="popular">Most supported</option>
                    <option value="newest">Most recent</option>
                  </select>
                  <ChevronDown size={14} />
                </label>
              </div>

              <div className="filter-row">
                <label className="search-field">
                  <Search size={17} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search issues..." aria-label="Search issues" />
                  {search && <button className="clear-search icon-button" aria-label="Clear search" onClick={() => setSearch("")}><X size={15} /></button>}
                </label>
                <label className="status-filter">
                  <span className="sr-only">Filter by status</span>
                  <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option value="all">Any status</option>
                    {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </label>
              </div>

              <div className="issue-list" aria-live="polite">
                {loading ? (
                  <div className="state-card"><LoaderCircle className="spin" size={24} /><span>Loading the community board…</span></div>
                ) : loadError ? (
                  <div className="state-card error-state">
                    <CircleHelp size={23} /><strong>We couldn’t load the board</strong><span>{loadError}</span>
                    <button className="text-button" onClick={() => loadIssues()}>Try again <ArrowRight size={14} /></button>
                  </div>
                ) : visibleIssues.length === 0 ? (
                  <div className="state-card empty-state">
                    <div className="empty-icon"><MessageSquareText size={23} /></div>
                    <strong>{issues.length ? "No issues match those filters" : "The board is clear—for now."}</strong>
                    <span>{issues.length ? "Try a different search or filter." : "Be the first to let us know what needs attention."}</span>
                    {issues.length > 0 && <button className="text-button" onClick={() => { setSearch(""); setCategory("all"); setStatusFilter("all"); }}>Clear filters <ArrowRight size={14} /></button>}
                  </div>
                ) : visibleIssues.map((issue) => (
                  <IssueCard
                    key={issue._id}
                    issue={issue}
                    isAdmin={Boolean(adminToken)}
                    isStudent={Boolean(studentToken)}
                    busy={busy === issue._id}
                    onVote={() => handleVote(issue)}
                    onStatus={(status, message) => handleStatus(issue, status, message)}
                    onDelete={() => handleDelete(issue)}
                    onTransfer={(targetCategory, message) => handleTransfer(issue, targetCategory, message)}
                  />
                ))}
              </div>
              {!loading && !loadError && visibleIssues.length > 0 && (
                <div className="board-footer"><span>Showing <strong>{visibleIssues.length}</strong> of <strong>{issues.length}</strong> reports</span><span><span className="online-dot" /> Refreshes every 15 sec</span></div>
              )}
            </section>
          </div>
          <footer className="page-footer"><span>Made for a campus that cares <Heart size={13} /></span><span>UniFix <span className="footer-dot">·</span> Issue board</span></footer>
        </div>
      </main>

      {adminDialog && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdminDialog(false); }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-title">
            <button className="modal-close icon-button" aria-label="Close admin sign in" onClick={() => setAdminDialog(false)}><X size={19} /></button>
            <div className="modal-lock"><LockKeyhole size={21} /></div>
            <div className="section-kicker">STAFF ACCESS</div>
            <h2 id="admin-title">Welcome back.</h2>
            <p>Enter your admin PIN to manage campus reports.</p>
            <form onSubmit={handleAdminLogin}>
              <label htmlFor="admin-category">Staff department</label>
              <select
                id="admin-category"
                value={adminCategoryChoice}
                onChange={(event) => setAdminCategoryChoice(event.target.value)}
              >
                <option value="all">Campus administrator</option>
                {categories.slice(1).map(({ value, label }) => <option key={value} value={value}>{label} department</option>)}
              </select>
              <label htmlFor="admin-pin">Admin PIN</label>
              <div className="password-field">
                <input
                  autoFocus
                  id="admin-pin"
                  type={adminPinVisible ? "text" : "password"}
                  autoComplete="current-password"
                  maxLength={128}
                  required
                  value={adminPin}
                  onChange={(event) => setAdminPin(event.target.value)}
                  placeholder="Enter your PIN"
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={adminPinVisible ? "Hide admin PIN" : "Show admin PIN"}
                  aria-pressed={adminPinVisible}
                  onClick={() => setAdminPinVisible((visible) => !visible)}
                >
                  {adminPinVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <button className="submit-button" disabled={busy === "login"} type="submit">
                {busy === "login" ? <><LoaderCircle className="spin" size={17} /> Checking…</> : <>Unlock admin tools <ArrowRight size={17} /></>}
              </button>
            </form>
            <div className="modal-security"><ShieldCheck size={15} /> Secure staff access</div>
          </section>
        </div>
      )}
      {studentDialog && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeStudentDialog(); }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="student-title">
            <button className="modal-close icon-button" aria-label="Close student sign in" onClick={closeStudentDialog}><X size={19} /></button>
            <div className="modal-lock"><UserRound size={21} /></div>
            <div className="section-kicker">STUDENT ACCESS</div>
            <h2 id="student-title">{studentMode === "register" ? "Create your account." : "Welcome back."}</h2>
            <p>Use your campus email to report issues and support other students.</p>
            <form onSubmit={handleStudentAuth}>
              <label htmlFor="student-email">Email address</label>
              <input
                autoFocus
                id="student-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={studentForm.email}
                onChange={(event) => setStudentForm({ ...studentForm, email: event.target.value })}
                placeholder="you@campus.edu"
              />
              <label htmlFor="student-password">Password</label>
              <div className="password-field">
                <input
                  id="student-password"
                  type={studentPasswordVisible ? "text" : "password"}
                  autoComplete={studentMode === "register" ? "new-password" : "current-password"}
                  minLength={studentMode === "register" ? 8 : undefined}
                  maxLength={128}
                  required
                  value={studentForm.password}
                  onChange={(event) => setStudentForm({ ...studentForm, password: event.target.value })}
                  placeholder={studentMode === "register" ? "At least 8 characters" : "Enter your password"}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={studentPasswordVisible ? "Hide password" : "Show password"}
                  aria-pressed={studentPasswordVisible}
                  onClick={() => setStudentPasswordVisible((visible) => !visible)}
                >
                  {studentPasswordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <button className="submit-button" disabled={busy === "student-login"} type="submit">
                {busy === "student-login"
                  ? <><LoaderCircle className="spin" size={17} /> Please wait…</>
                  : <>{studentMode === "register" ? "Create account" : "Sign in"} <ArrowRight size={17} /></>}
              </button>
            </form>
            <button className="student-mode-toggle" onClick={() => setStudentMode((mode) => mode === "register" ? "login" : "register")}>
              {studentMode === "register" ? "Already have an account? Sign in" : "New student? Create an account"}
            </button>
            <div className="modal-security"><ShieldCheck size={15} /> Email is not verified by the app</div>
          </section>
        </div>
      )}
      {lostFoundDialog && studentToken && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setLostFoundDialog(null);
        }}>
          <section className="admin-modal lost-found-form-modal" role="dialog" aria-modal="true" aria-labelledby="lost-found-form-title">
            <button className="modal-close icon-button" aria-label="Close lost and found form" onClick={() => setLostFoundDialog(null)}>
              <X size={19} />
            </button>
            <div className="modal-lock lost-found-modal-icon"><PackageSearch size={21} /></div>
            <div className="section-kicker">CAMPUS LOST &amp; FOUND</div>
            <h2 id="lost-found-form-title">{lostFoundFormTitle}</h2>
            <p>
              {lostFoundMode === "create" || lostFoundMode === "edit"
                ? "Add a photo and clear locations so the campus community can help."
                : lostFoundMode === "mark-found"
                  ? "Tell others where it was found and where it has been handed in."
                  : "Keep the handoff location current so the owner can collect it."}
            </p>
            <form onSubmit={handleLostFoundSubmit}>
              {lostFoundNeedsDetails && (
                <>
                  <label htmlFor="lost-found-title">Item name</label>
                  <input
                    autoFocus
                    id="lost-found-title"
                    required
                    minLength={3}
                    maxLength={100}
                    value={lostFoundForm.title}
                    onChange={(event) => setLostFoundForm({ ...lostFoundForm, title: event.target.value })}
                    placeholder="e.g. Blue water bottle"
                  />
                  <label htmlFor="lost-found-description">Details <span>(optional)</span></label>
                  <textarea
                    id="lost-found-description"
                    maxLength={500}
                    value={lostFoundForm.description}
                    onChange={(event) => setLostFoundForm({ ...lostFoundForm, description: event.target.value })}
                    placeholder="Color, brand, or any identifying details"
                    rows={3}
                  />
                </>
              )}
              {lostFoundMode !== "update-submission" && (
                <>
                  <label htmlFor="lost-found-location">
                    {lostFoundMode === "mark-found"
                      ? "Where did you find it?"
                      : lostFoundDialog.type === "lost" ? "Where was it last seen?" : "Where was it found?"}
                  </label>
                  <input
                    autoFocus={lostFoundMode === "mark-found"}
                    id="lost-found-location"
                    required
                    minLength={2}
                    maxLength={120}
                    value={lostFoundForm.location}
                    onChange={(event) => setLostFoundForm({ ...lostFoundForm, location: event.target.value })}
                    placeholder="Building, room, or campus area"
                  />
                </>
              )}
              <label htmlFor="lost-found-handoff">
                {lostFoundMode === "mark-found"
                  ? "Where has it been submitted or left?"
                  : lostFoundMode === "update-submission"
                    ? "Where is it now submitted or being held?"
                    : lostFoundDialog.type === "lost" ? "Where should it be submitted if found?" : "Where is it submitted or being kept?"}
              </label>
              <input
                autoFocus={lostFoundMode === "update-submission"}
                id="lost-found-handoff"
                required
                minLength={2}
                maxLength={120}
                value={lostFoundForm.handoffLocation}
                onChange={(event) => setLostFoundForm({ ...lostFoundForm, handoffLocation: event.target.value })}
                placeholder="e.g. Main office front desk"
              />
              {lostFoundNeedsDetails && (
                <>
                  <label htmlFor="lost-found-photo">Item photo</label>
                  <input
                    id="lost-found-photo"
                    className="lost-found-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleLostFoundPhotoChange}
                  />
                  <label className="lost-found-photo-picker" htmlFor="lost-found-photo">
                    {lostFoundForm.photo
                      ? <><Check size={16} /> Photo added — choose another</>
                      : <><ImagePlus size={16} /> Choose a photo (required)</>}
                  </label>
                  {lostFoundForm.photo && (
                    <img className="lost-found-photo-preview" src={lostFoundForm.photo} alt="Preview of the selected item" />
                  )}
                </>
              )}
              <button
                className="submit-button"
                disabled={lostFoundSubmitting || (lostFoundNeedsDetails && !lostFoundForm.photo)}
                type="submit"
              >
                {lostFoundSubmitting
                  ? <><LoaderCircle className="spin" size={17} /> Posting…</>
                  : lostFoundMode === "create"
                    ? <>Post {lostFoundDialog.type} item <ArrowRight size={17} /></>
                    : lostFoundMode === "edit"
                      ? <>Save changes <ArrowRight size={17} /></>
                      : lostFoundMode === "mark-found"
                        ? <>Mark found &amp; submitted <ArrowRight size={17} /></>
                        : <>Update submission <ArrowRight size={17} /></>}
              </button>
            </form>
            <div className="modal-security"><ShieldCheck size={15} /> {lostFoundMode === "create" || lostFoundMode === "edit" ? "Don't include private or sensitive information" : "This update is visible to campus users"}</div>
          </section>
        </div>
      )}
      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

function StatCard({ label, compactLabel, value, icon: Icon, tone, caption }) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${tone}`}><Icon size={18} strokeWidth={2} /></span>
      <span className="stat-label">
        <span className="stat-label-full">{label}</span>
        <span className="stat-label-compact">{compactLabel}</span>
      </span>
      <strong className="stat-value">{value}</strong>
      <span className="stat-caption">{caption}</span>
    </article>
  );
}

function PerformanceMetric({ label, value, count, detail, icon: Icon, tone }) {
  return (
    <article className="performance-metric">
      <span className={`stat-icon ${tone}`}><Icon size={18} /></span>
      <span className="performance-metric-label">{label}</span>
      <strong>{value}</strong>
      <span className="performance-metric-count">{count} {detail}</span>
    </article>
  );
}

function MetricCell({ metric, detail }) {
  return (
    <span className="leaderboard-metric" role="cell">
      <strong>{formatDuration(metric.averageMs)}</strong>
      <small>{metric.count} {detail}</small>
    </span>
  );
}

function IssueCard({ issue, isAdmin, isStudent, busy, onVote, onStatus, onDelete, onTransfer }) {
  const [transferOpen, setTransferOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const isDeleted = Boolean(issue.deletedAt);

  function submitTransfer(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onTransfer(data.get("category"), data.get("message"));
    setTransferOpen(false);
  }

  function submitStatus(event) {
    event.preventDefault();
    onStatus(pendingStatus, statusMessage);
    setPendingStatus("");
    setStatusMessage("");
  }

  return (
    <article className={`issue-card ${isDeleted ? "issue-removed" : ""}`}>
      <div className="issue-card-top">
        <span className={`category-tag cat-${issue.category}`}>{categoryName(issue.category)}</span>
        {isDeleted
          ? <span className="status-tag status-removed"><span />Removed</span>
          : <span className={`status-tag status-${issue.status.toLowerCase().replace(" ", "-")}`}><span />{issue.status}</span>}
      </div>
      <h3>{issue.title}</h3>
      {isDeleted ? (
        <div className="deletion-notice">
          <strong>This report was removed by staff.</strong>
          <p>Reason: {issue.deletionReason}</p>
        </div>
      ) : (
        <>
          <p className="issue-description">{issue.description || "No extra details added."}</p>
          {issue.photo && <img className="issue-photo" src={issue.photo} alt={`Photo attached to ${issue.title}`} />}
          <div className="issue-details">
            {issue.location && <span><MapPin size={14} />{issue.location}</span>}
            <span><Clock3 size={14} />{relativeDate(issue.createdAt)} <span className="detail-separator">·</span> {formatDate(issue.createdAt)}</span>
          </div>
          {issue.inProgressAt && <div className="issue-timeline"><span className="timeline-dot amber" /> Work started {formatDate(issue.inProgressAt)}</div>}
          {issue.resolvedAt && <div className="issue-timeline resolved"><span className="timeline-dot green" /><Check size={13} /> Resolved {formatDate(issue.resolvedAt)}</div>}
          {issue.statusUpdates?.map((update, index) => (
            <div className="issue-status-update" key={`${update.updatedAt}-${index}`}>
              <strong>{update.status === "Resolved" ? "Completed" : update.status} update</strong>
              <span>{formatDate(update.updatedAt)}</span>
              <p>{update.message}</p>
            </div>
          ))}
          {issue.transferHistory?.map((transfer, index) => (
            <div className="issue-transfer-history" key={`${transfer.transferredAt}-${index}`}>
              Transferred from {categoryName(transfer.from)} to {categoryName(transfer.to)}: “{transfer.message}”
            </div>
          ))}
          <div className="issue-card-bottom">
            <button
              className={`support-button ${issue.votes ? "supported" : ""}`}
              onClick={onVote}
              disabled={busy || issue.isCreator || issue.hasSupported}
              aria-label={issue.isCreator ? "You reported this issue" : issue.hasSupported ? "You already supported this issue" : `Support issue, ${issue.votes || 0} supporters`}
              title={issue.isCreator ? "You can't support your own report" : issue.hasSupported ? "You've already supported this issue" : undefined}
            >
              {busy ? <LoaderCircle className="spin" size={16} /> : <ThumbsUp size={16} />}
              <strong>{issue.votes || 0}</strong><span>{issue.isCreator ? "your report" : issue.hasSupported ? "supported" : isStudent ? issue.votes === 1 ? "supporter" : "support" : "sign in to support"}</span>
            </button>
            {isAdmin && (
              <div className="admin-controls">
                <label>
                  <span className="sr-only">Change status for {issue.title}</span>
                  <select value={issue.status} onChange={(event) => {
                    if (event.target.value === issue.status) return;
                    if (["In Progress", "Resolved"].includes(event.target.value)) {
                      setPendingStatus(event.target.value);
                      setStatusMessage("");
                    } else {
                      onStatus(event.target.value, "");
                    }
                  }} disabled={busy}>
                    {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select><ChevronDown size={13} />
                </label>
                <button className="transfer-issue" onClick={() => setTransferOpen((open) => !open)} disabled={busy}>
                  <ArrowRightLeft size={14} /> Transfer
                </button>
                <button className="delete-issue icon-button" onClick={onDelete} disabled={busy} aria-label={`Remove ${issue.title}`}><Trash2 size={15} /></button>
              </div>
            )}
          </div>
          {isAdmin && pendingStatus && (
            <form className="status-update-form" onSubmit={submitStatus}>
              <label htmlFor={`status-message-${issue._id}`}>
                Message for students when marked {pendingStatus === "Resolved" ? "completed" : "in progress"}
              </label>
              <textarea
                id={`status-message-${issue._id}`}
                required
                minLength={3}
                maxLength={500}
                value={statusMessage}
                onChange={(event) => setStatusMessage(event.target.value)}
                placeholder={pendingStatus === "Resolved" ? "Explain what was fixed." : "Explain what work is starting."}
              />
              <div>
                <button className="transfer-submit" type="submit" disabled={busy}>Save update</button>
                <button className="text-button" type="button" onClick={() => setPendingStatus("")}>Cancel</button>
              </div>
            </form>
          )}
          {isAdmin && transferOpen && (
            <form className="transfer-form" onSubmit={submitTransfer}>
              <label htmlFor={`transfer-category-${issue._id}`}>Transfer to</label>
              <select id={`transfer-category-${issue._id}`} name="category" required defaultValue="">
                <option value="" disabled>Choose a department</option>
                {categories.slice(1).filter(({ value }) => value !== issue.category).map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <label htmlFor={`transfer-message-${issue._id}`}>Message for the receiving department</label>
              <textarea id={`transfer-message-${issue._id}`} name="message" required minLength={3} maxLength={500} placeholder="Explain why this issue is being transferred." />
              <button className="transfer-submit" type="submit" disabled={busy}>Send transfer <ArrowRight size={14} /></button>
            </form>
          )}
        </>
      )}
    </article>
  );
}

export default App;
