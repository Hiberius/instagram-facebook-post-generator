// Calls to the local server.
export class ApiError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

async function call(method, path, { json, body, query, signal, keepalive } = {}) {
  const search = query ? `?${new URLSearchParams(query)}` : '';
  let response;
  try {
    response = await fetch(`/api${path}${search}`, {
      method, signal, keepalive,
      headers: { 'x-requested-with': 'ifpg', ...(json && { 'content-type': 'application/json' }) },
      body: json ? JSON.stringify(json) : body,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('offline', 0);
  }
  if (response.ok) return response;
  const { error = 'internal' } = await response.json().catch(() => ({}));
  throw new ApiError(error, response.status);
}
const data = async (...args) => (await call(...args)).json();

export const api = {
  state: () => data('GET', '/state'),
  startReading: (url) => data('POST', '/read', { json: { url } }),
  reading: (job) => data('GET', `/read/${job}`),
  createFromColor: (values) => data('POST', '/kits', { json: values }),
  createFromImage: (file, query) => data('POST', '/kits/from-image', { body: file, query }),
  project: (id) => data('GET', `/kits/${id}`),
  save: (id, change, options) => data('PUT', `/kits/${id}`, { json: change, ...options }),
  remove: (id) => data('DELETE', `/kits/${id}`),
  addPhoto: (id, file) => data('POST', `/kits/${id}/photos`, { body: file }),
  setLogo: (id, file) => data('POST', `/kits/${id}/logo`, { body: file }),
  fonts: (q, signal) => data('GET', '/fonts', { query: { q }, signal }),
  uploadFont: (file) => data('POST', '/fonts', { body: file, query: { name: file.name.slice(0, 120) } }),
  write: (id, values) => data('POST', `/kits/${id}/write`, { json: values }),
  async render(id, values, signal) {
    const response = await call('POST', `/kits/${id}/render`, { json: values, signal });
    return { blob: await response.blob(), issues: JSON.parse(decodeURIComponent(response.headers.get('x-issues') ?? '[]')) };
  },
  async download(id, values) {
    const response = await call('POST', `/kits/${id}/export`, { json: values });
    const name = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'posts.zip';
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return JSON.parse(decodeURIComponent(response.headers.get('x-problems') ?? '[]'));
  },
  assetUrl: (id, asset) => `/api/kits/${id}/assets/${asset}`,
};
