async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = data?.error || (res.status === 502 || res.status === 504 || !text
      ? 'Không kết nối được máy chủ. Kiểm tra lại "npm run dev" còn đang chạy không.'
      : `Lỗi ${res.status}`);
    throw new Error(msg);
  }
  return data;
}

export const api = {
  health: () => request('GET', '/api/health'),
  sets: () => request('GET', '/api/sets'),
  set: (id) => request('GET', `/api/sets/${id}`),
  overview: (id) => request('GET', `/api/sets/${id}/overview`),
  submissions: (id) => request('GET', `/api/sets/${id}/submissions`),
  run: (id, qid, sql, lineOffset) => request('POST', `/api/sets/${id}/questions/${qid}/run`, { sql, lineOffset }),
  submit: (id, qid, sql) => request('POST', `/api/sets/${id}/questions/${qid}/submit`, { sql }),
  finish: (id, drafts) => request('POST', `/api/sets/${id}/finish`, { drafts }),
  resetSubmissions: (id) => request('DELETE', `/api/sets/${id}/submissions`),
  downloadUrl: (id) => `/api/sets/${id}/download`,
  admin: {
    get: (id) => request('GET', `/api/admin/sets/${id}`),
    create: (set) => request('POST', '/api/admin/sets', set),
    save: (set) => request('PUT', `/api/admin/sets/${set.id}`, set),
    remove: (id) => request('DELETE', `/api/admin/sets/${id}`),
    check: (set) => request('POST', '/api/admin/check', set),
  },
};

// ---- Lưu nháp trong trình duyệt ----
const draftKey = (setId, qid) => `sqlp:draft:${setId}:${qid}`;

export const drafts = {
  get: (setId, qid) => localStorage.getItem(draftKey(setId, qid)),
  set: (setId, qid, sql) => localStorage.setItem(draftKey(setId, qid), sql),
  clearSet: (setId) => {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(`sqlp:draft:${setId}:`) || k === `sqlp:start:${setId}`) localStorage.removeItem(k);
    }
  },
};
