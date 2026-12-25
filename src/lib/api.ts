import { Student, FeePayment, GradeRecord, TimetableSlot, User, SchoolEvent } from '../types';

// Dispatched when the server no longer accepts the staff login
export const SESSION_EXPIRED_EVENT = 'pcea-session-expired';

// Every call throws if the server did not confirm it. Never substitute sample
// data or report success here: staff rely on this to know a record was saved.
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = sessionStorage.getItem('auth_token');
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    if (res.status === 401) {
      sessionStorage.removeItem('auth_token');
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    const fallback = res.status === 413 ? 'That is too large to save.' : `The server returned an error (${res.status}).`;
    throw new Error(data?.error || fallback);
  }
  return res.json();
}

function withQuery(path: string, params?: Record<string, string | undefined>): string {
  const entries = Object.entries(params || {}).filter((e): e is [string, string] => Boolean(e[1]));
  return entries.length ? `${path}?${new URLSearchParams(entries)}` : path;
}

const byId = (path: string, id: string) => `${path}/${encodeURIComponent(id)}`;

export const api = {
  getCurrentUser: () => request<User>('/api/auth/me'),
  logout: () => request<{ message: string }>('/api/auth/logout', 'POST'),
  getUsers: () => request<User[]>('/api/users'),
  getHealth: () => request<any>('/api/health'),

  getStudents: (params?: { grade?: string; status?: string; search?: string }) =>
    request<Student[]>(withQuery('/api/students', params)),
  createStudent: (student: Partial<Student>) => request<Student>('/api/students', 'POST', student),
  deleteStudent: (id: string) => request<{ message: string }>(byId('/api/students', id), 'DELETE'),

  getPayments: (params?: { startDate?: string; endDate?: string; grade?: string; paymentMethod?: string; search?: string }) =>
    request<FeePayment[]>(withQuery('/api/fees/payments', params)),
  getFeeSummary: () => request<any>('/api/fees/summary'),
  recordFeePayment: (payment: { studentId: string; amount: number; paymentMethod: string; notes?: string; recordedBy: string }) =>
    request<{ payment: FeePayment; updatedStudent: Student }>('/api/fees/payments', 'POST', payment),
  deletePayment: (id: string) => request<{ message: string }>(byId('/api/fees/payments', id), 'DELETE'),

  getGrades: (params?: { grade?: string; subject?: string; term?: string }) =>
    request<GradeRecord[]>(withQuery('/api/grades', params)),
  saveGrades: (updates: Partial<GradeRecord>[]) =>
    request<{ message: string; count: number }>('/api/grades/batch', 'POST', { updates }),
  deleteGrade: (id: string) => request<{ message: string }>(byId('/api/grades', id), 'DELETE'),

  getTimetable: (params?: { grade?: string; teacherId?: string }) =>
    request<TimetableSlot[]>(withQuery('/api/timetable', params)),
  addTimetableSlot: (slot: Partial<TimetableSlot>) => request<TimetableSlot>('/api/timetable', 'POST', slot),
  deleteTimetableSlot: (id: string) => request<{ message: string }>(byId('/api/timetable', id), 'DELETE'),

  getEvents: (params?: { category?: string; startDate?: string; endDate?: string }) =>
    request<SchoolEvent[]>(withQuery('/api/events', params)),
  addEvent: (event: Partial<SchoolEvent>) => request<SchoolEvent>('/api/events', 'POST', event),
  updateEvent: (id: string, updates: Partial<SchoolEvent>) =>
    request<SchoolEvent>(byId('/api/events', id), 'PUT', updates),
  deleteEvent: (id: string) => request<{ message: string }>(byId('/api/events', id), 'DELETE'),

  getSpecification: async () => (await request<{ content: string }>('/api/specification')).content,

  // Returns null when nothing has been saved yet, so the page keeps its built-in text
  async getCmsContent(): Promise<Record<string, any> | null> {
    const data = await request<Record<string, any>>('/api/cms');
    return data && Object.keys(data).length > 0 ? data : null;
  },
  saveCmsContent: (content: Record<string, any>) => request<{ message: string }>('/api/cms', 'POST', content),
  patchCmsContent: (updates: Record<string, any>) => request<{ message: string }>('/api/cms', 'PATCH', updates)
};
