import {
  AppSettings,
  BoothLiveState,
  EventRecord,
  FilterId,
  SessionRecord,
  TemplateRecord
} from '@koma/shared';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  getState: () => jsonFetch<BoothLiveState>('/api/state'),

  // Events
  listEvents: () => jsonFetch<EventRecord[]>('/api/events'),
  getActiveEvent: () => jsonFetch<EventRecord | null>('/api/events/active'),
  createEvent: (data: Partial<EventRecord> & { name: string }) =>
    jsonFetch<EventRecord>('/api/events', { method: 'POST', body: JSON.stringify(data) }),
  updateEvent: (id: string, patch: Partial<EventRecord>) =>
    jsonFetch<EventRecord>(`/api/events/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  activateEvent: (id: string) =>
    jsonFetch<EventRecord>(`/api/events/${id}/activate`, { method: 'POST' }),
  uploadWelcomeBg: async (file: File): Promise<{ url: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/events/upload-bg', { method: 'POST', body: fd });
    if (!res.ok) throw new Error('Background upload failed');
    return res.json();
  },

  // Templates
  listTemplates: (onlyEnabled = false) =>
    jsonFetch<TemplateRecord[]>(`/api/templates${onlyEnabled ? '?enabled=true' : ''}`),
  createTemplate: (data: Pick<TemplateRecord, 'name' | 'paperType' | 'layout' | 'enabled'>) =>
    jsonFetch<TemplateRecord>('/api/templates', { method: 'POST', body: JSON.stringify(data) }),
  updateTemplate: (id: string, patch: Partial<TemplateRecord>) =>
    jsonFetch<TemplateRecord>(`/api/templates/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTemplate: (id: string) =>
    jsonFetch<{ ok: boolean }>(`/api/templates/${id}`, { method: 'DELETE' }),
  uploadOverlay: async (file: File): Promise<{ url: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/templates/upload-overlay', { method: 'POST', body: fd });
    if (!res.ok) throw new Error('Overlay upload failed');
    return res.json();
  },

  // Sessions
  listSessions: (eventId?: string) =>
    jsonFetch<SessionRecord[]>(`/api/sessions${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`),
  createSession: (templateId: string) =>
    jsonFetch<SessionRecord>('/api/sessions', { method: 'POST', body: JSON.stringify({ templateId }) }),
  captureShot: (sessionId: string, slotIndex: number, imageDataUrl?: string) =>
    jsonFetch<{ shot: any; session: SessionRecord }>(`/api/sessions/${sessionId}/capture`, {
      method: 'POST',
      body: JSON.stringify(imageDataUrl ? { slotIndex, imageDataUrl } : { slotIndex })
    }),
  renderSession: (sessionId: string, filterId: FilterId) =>
    jsonFetch<SessionRecord>(`/api/sessions/${sessionId}/render`, {
      method: 'POST',
      body: JSON.stringify({ filterId })
    }),
  printSession: (sessionId: string, filterId: FilterId, copies: number) =>
    jsonFetch<{ session: SessionRecord; simulated: boolean }>(`/api/sessions/${sessionId}/print`, {
      method: 'POST',
      body: JSON.stringify({ filterId, copies })
    }),

  // Hardware
  getSettings: () => jsonFetch<AppSettings>('/api/hardware/settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    jsonFetch<AppSettings>('/api/hardware/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  resetPaper: () => jsonFetch<AppSettings>('/api/hardware/reset-paper', { method: 'POST' }),
  testShot: () => jsonFetch<{ ok: boolean; url: string }>('/api/hardware/test-shot', { method: 'POST' }),
  testPrint: () => jsonFetch<{ ok: boolean; simulated: boolean }>('/api/hardware/test-print', { method: 'POST' }),
  openEventFolder: () => jsonFetch<{ ok: boolean; path: string }>('/api/hardware/open-folder', { method: 'POST' })
};
