const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const configuredPdfBase = (import.meta.env.VITE_PDF_API_URL || '').replace(/\/$/, '');
const isLocalApp =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);
const PDF_API_BASE = configuredPdfBase || (isLocalApp ? '' : null);

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed');
    error.status = response.status;
    throw error;
  }
  return data;
}

function localNow() {
  const date = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const api = {
  async listGuests(params = {}) {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    const suffix = query.toString() ? `?${query}` : '';
    return request(`/api/guests${suffix}`);
  },

  async getGuest(id) {
    return request(`/api/guests/${id}`);
  },

  async createGuest(body) {
    return request('/api/guests', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async updateGuest(id, body) {
    return request(`/api/guests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  async checkOut(id, checkoutAt) {
    return request(`/api/guests/${id}/checkout`, {
      method: 'PATCH',
      body: JSON.stringify({ checkout_at: checkoutAt || localNow() }),
    });
  },

  async reopen(id) {
    return request(`/api/guests/${id}/reopen`, { method: 'PATCH' });
  },

  async removeGuest(id) {
    return request(`/api/guests/${id}`, { method: 'DELETE' });
  },

  async uploadPhoto(id, kind, dataUrl) {
    if (!PDF_API_BASE && !isLocalApp) {
      throw new Error('PDF upload requires the local office PDF server');
    }
    const response = await fetch(
      `${PDF_API_BASE || ''}/api/guests/${id}/photos/${kind}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      },
    );
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || 'PDF server unavailable');
      error.status = response.status;
      throw error;
    }
    return data;
  },
};

export function photoUrl(guest, kind) {
  const value = kind === 'face' ? guest?.face_photo : guest?.id_photo;
  if (!value) return null;
  if (value.startsWith('data:')) return value;
  if (!PDF_API_BASE && !isLocalApp) return null;
  return `${PDF_API_BASE || ''}/uploads/${value}`;
}
