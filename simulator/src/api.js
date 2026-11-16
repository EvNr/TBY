// api.js: small JSON client. A 401 sends the person back to sign-in, which is how a removed
// trainee is kicked out on their next request.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      window.location.assign('/login?expired=1');
    }
    throw new ApiError(data?.error ?? 'Something went wrong.', res.status);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
};

// While a tour runs it opens tabs by itself, which must not reach the grader as investigation.
let activityPaused = false;
export function setActivityPaused(paused) {
  activityPaused = Boolean(paused);
}

// Activity logging must never interrupt the trainee, so failures are ignored.
export function logActivity(ticketId, type, detail) {
  if (activityPaused) return;
  api.post(`/api/tickets/${ticketId}/activity`, { type, detail }).catch(() => {});
}
