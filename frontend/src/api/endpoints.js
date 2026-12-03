// รวม endpoint ทั้งหมดของ backend แยกตามส่วน (เพิ่ม API ใหม่ที่นี่)
import { api, qs } from './client.js';

export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }, { auth: false }),
  signup: (data) => api.post('/auth/signup', data, { auth: false }),
  me: () => api.get('/auth/me'),
  demoAccounts: () => api.get('/auth/demo-accounts', { auth: false }),
};

// เว็บจองของลูกค้า (ไม่ต้องเข้าสู่ระบบ)
const site = (slug) => '/public/sites/' + encodeURIComponent(slug);
export const publicApi = {
  plans: () => api.get('/public/plans', { auth: false }),
  site: (slug) => api.get(site(slug), { auth: false }),
  availability: (slug, params) => api.get(site(slug) + '/availability' + qs(params), { auth: false }),
  hold: (slug, body) => api.post(site(slug) + '/holds', body, { auth: false }),
  book: (slug, body) => api.post(site(slug) + '/bookings', body, { auth: false }),
  booking: (slug, token) => api.get(site(slug) + '/bookings/' + token, { auth: false }),
  lookup: (slug, code, phone) => api.post(site(slug) + '/lookup', { code, phone }, { auth: false }),
  forgot: (slug, phone, email) => api.post(site(slug) + '/forgot', { phone, email }, { auth: false }),
  sendSlip: (slug, token, slip) => api.post(site(slug) + '/bookings/' + token + '/slip', { slip }, { auth: false }),
  cancel: (slug, token) => api.post(site(slug) + '/bookings/' + token + '/cancel', {}, { auth: false }),
  taxRequest: (slug, token, body) => api.post(site(slug) + '/bookings/' + token + '/tax-request', body, { auth: false }),
  doc: (slug, token, no) => api.get(site(slug) + '/bookings/' + token + '/docs/' + encodeURIComponent(no), { auth: false }),
  lineLoginPath: (slug) => site(slug) + '/line/login',
};

// หลังบ้านที่พัก
export const ownerApi = {
  overview: () => api.get('/owner/overview'),
  dashboard: (month) => api.get('/owner/dashboard' + qs({ month })),
  calendar: (start) => api.get('/owner/calendar' + qs({ start })),
  toggleBlock: (typeId, date) => api.post('/owner/calendar/block', { typeId, date }),
  toggleBlockDay: (date) => api.post('/owner/calendar/block-day', { date }),
  bookings: (params) => api.get('/owner/bookings' + qs(params)),
  booking: (id) => api.get('/owner/bookings/' + id),
  bookingOp: (id, op) => api.post(`/owner/bookings/${id}/op`, { op }),
  assignRooms: (id, roomIds) => api.put(`/owner/bookings/${id}/rooms`, { roomIds }),
  checkin: (id, body) => api.post(`/owner/bookings/${id}/checkin`, body),
  checkout: (id, body) => api.post(`/owner/bookings/${id}/checkout`, body),
  refundDeposit: (id, body) => api.post(`/owner/bookings/${id}/deposit/refund`, body),
  addPayment: (id, body) => api.post(`/owner/bookings/${id}/payments`, body),
  issueDoc: (id, body) => api.post(`/owner/bookings/${id}/docs`, body),
  doc: (id, no) => api.get(`/owner/bookings/${id}/docs/${encodeURIComponent(no)}`),
  sendDoc: (id, no) => api.post(`/owner/bookings/${id}/docs/${encodeURIComponent(no)}/send`),
  addPhoto: (typeId, body) => api.post(`/owner/room-types/${typeId}/photos`, body),
  setPhotos: (typeId, ids) => api.put(`/owner/room-types/${typeId}/photos`, { ids }),
  availability: (ci, co) => api.get('/owner/availability' + qs({ ci, co })),
  createBooking: (body) => api.post('/owner/bookings', body),
  roomTypes: () => api.get('/owner/room-types'),
  createRoomType: (body) => api.post('/owner/room-types', body),
  updateRoomType: (id, body) => api.put('/owner/room-types/' + id, body),
  toggleRoomType: (id) => api.patch(`/owner/room-types/${id}/active`),
  deleteRoomType: (id) => api.del('/owner/room-types/' + id),
  updateRoom: (id, body) => api.patch('/owner/rooms/' + id, body),
  addRooms: (typeId, numbers) => api.post(`/owner/room-types/${typeId}/rooms`, { numbers }),
  prices: (typeId, month) => api.get('/owner/prices' + qs({ typeId, month })),
  setPrices: (typeId, dates, price) => api.put('/owner/prices', { typeId, dates, price }),
  guests: (params) => api.get('/owner/guests' + qs(params)),
  revenue: (params) => api.get('/owner/revenue' + qs(params)),
  deleteRoom: (id) => api.del('/owner/rooms/' + id),
  settings: () => api.get('/owner/settings'),
  saveSettings: (body) => api.put('/owner/settings', body),
  testLine: (body) => api.post('/owner/settings/line/test', body),
  testMail: (body) => api.post('/owner/settings/mail/test', body),
  uploadLogo: (image, kind = 'logo') => api.post('/owner/settings/' + kind, { image }), // kind: logo | doc-logo
  deleteLogo: (kind = 'logo') => api.del('/owner/settings/' + kind),
  billing: () => api.get('/owner/billing'),
  payPlan: (planId, slip) => api.post('/owner/billing/payments', { planId, slip }),
  users: () => api.get('/owner/users'),
  createUser: (body) => api.post('/owner/users', body),
  updateUser: (id, body) => api.patch('/owner/users/' + id, body),
};

// Super Admin
export const adminApi = {
  dashboard: () => api.get('/admin/dashboard'),
  tenants: (params) => api.get('/admin/tenants' + qs(params)),
  tenant: (id) => api.get('/admin/tenants/' + id),
  updateTenant: (id, body) => api.patch('/admin/tenants/' + id, body),
  addDays: (id, days, reason) => api.post(`/admin/tenants/${id}/days`, { days, reason }),
  impersonate: (id) => api.post(`/admin/tenants/${id}/impersonate`),
  users: (params) => api.get('/admin/users' + qs(params)),
  impersonateUser: (id) => api.post(`/admin/users/${id}/impersonate`),
  updateUser: (id, body) => api.patch('/admin/users/' + id, body),
  resetPassword: (id) => api.post(`/admin/users/${id}/reset-password`),
  revenue: (params) => api.get('/admin/revenue' + qs(params)),
  tenantLine: (id) => api.get(`/admin/tenants/${id}/line`),
  saveTenantLine: (id, body) => api.put(`/admin/tenants/${id}/line`, body),
  testTenantLine: (id, body) => api.post(`/admin/tenants/${id}/line/test`, body),
  payments: (status) => api.get('/admin/payments' + qs({ status })),
  approve: (id) => api.post(`/admin/payments/${id}/approve`),
  reject: (id, reason) => api.post(`/admin/payments/${id}/reject`, { reason }),
  plans: () => api.get('/admin/plans'),
  savePlans: (body) => api.put('/admin/plans', body),
};
