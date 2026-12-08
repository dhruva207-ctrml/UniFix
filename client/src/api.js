const API_BASE = import.meta.env.VITE_API_URL || "";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers
    }
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed. Please try again.");
  return data;
}

export const api = {
  getLostFound: (token) => request("/lost-found", { token }),
  getLostFoundItem: (id, token) => request(`/lost-found/${id}`, { token }),
  createLostFound: (item, token) =>
    request("/lost-found", { method: "POST", body: JSON.stringify(item), token }),
  updateLostFound: (id, updates, token) =>
    request(`/lost-found/${id}`, { method: "PATCH", body: JSON.stringify(updates), token }),
  markLostFoundFound: (id, updates, token) =>
    request(`/lost-found/${id}/found`, { method: "PATCH", body: JSON.stringify(updates), token }),
  updateLostFoundSubmission: (id, updates, token) =>
    request(`/lost-found/${id}/submission`, { method: "PATCH", body: JSON.stringify(updates), token }),
  deleteLostFound: (id, token) =>
    request(`/lost-found/${id}`, { method: "DELETE", token }),
  getIssues: (token) => request("/issues", { token }),
  createIssue: (issue, token) => request("/issues", { method: "POST", body: JSON.stringify(issue), token }),
  updateIssue: (id, updates, token) =>
    request(`/issues/${id}`, { method: "PATCH", body: JSON.stringify(updates), token }),
  deleteOwnIssue: (id, token) =>
    request(`/issues/${id}/own`, { method: "DELETE", token }),
  vote: (id, token) => request(`/issues/${id}/vote`, { method: "POST", token }),
  studentRegister: (email, password) =>
    request("/student/register", { method: "POST", body: JSON.stringify({ email, password }) }),
  studentLogin: (email, password) =>
    request("/student/session", { method: "POST", body: JSON.stringify({ email, password }) }),
  login: (pin, category) =>
    request("/admin/session", { method: "POST", body: JSON.stringify({ pin, category }) }),
  updateStatus: (id, status, message, token) =>
    request(`/issues/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, message }),
      token
    }),
  transferIssue: (id, category, message, token) =>
    request(`/issues/${id}/transfer`, {
      method: "PATCH",
      body: JSON.stringify({ category, message }),
      token
    }),
  deleteIssue: (id, reason, token) =>
    request(`/issues/${id}`, { method: "DELETE", body: JSON.stringify({ reason }), token })
};
