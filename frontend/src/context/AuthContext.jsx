import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi } from '../api/endpoints.js';
import { tokenStore, setUnauthorizedHandler } from '../api/client.js';

const AuthCtx = createContext(null);
const ADMIN_TOKEN_KEY = 'hotelhub_admin_token'; // เก็บ token ของ Super Admin ตอน "เข้าใช้ในนามที่พัก"

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    tokenStore.set(null);
    try { sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch { /* ignore */ }
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) { setReady(true); return; }
    // ลบ token เฉพาะเมื่อหมดอายุจริง (401) — ถ้าแค่เชื่อมต่อไม่ได้ชั่วคราว เก็บไว้ให้ลองใหม่
    authApi.me().then((r) => setUser(r.user)).catch((e) => { if (e.status === 401) tokenStore.set(null); }).finally(() => setReady(true));
  }, [logout]);

  const applySession = useCallback((r) => { tokenStore.set(r.token); setUser(r.user); return r.user; }, []);
  const login = useCallback(async (email, password) => applySession(await authApi.login(email, password)), [applySession]);
  const signup = useCallback(async (data) => applySession(await authApi.signup(data)), [applySession]);

  // Super Admin เข้าใช้งานในนามเจ้าของที่พัก แล้วกลับมาได้
  const impersonate = useCallback((r) => {
    try { sessionStorage.setItem(ADMIN_TOKEN_KEY, tokenStore.get()); } catch { /* ignore */ }
    applySession(r);
  }, [applySession]);
  const adminToken = (() => { try { return sessionStorage.getItem(ADMIN_TOKEN_KEY); } catch { return null; } })();
  const backToAdmin = useCallback(async () => {
    const t = sessionStorage.getItem(ADMIN_TOKEN_KEY);
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    tokenStore.set(t);
    const r = await authApi.me();
    setUser(r.user);
  }, []);

  return (
    <AuthCtx.Provider value={{ user, ready, login, signup, logout, impersonate, asAdmin: !!adminToken && user?.role !== 'super', backToAdmin }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);

// สิทธิ์ฝั่งหน้าเว็บ (ใช้ซ่อนปุ่ม/เมนู — backend ตรวจสิทธิ์จริงอีกชั้น)
export function can(user, perm) {
  if (!user) return false;
  if (user.role === 'super' || user.role === 'owner') return true;
  return !!user.perms?.admin || !!user.perms?.[perm]; // perms.admin = สิทธิ์เต็ม เท่าเจ้าของ
}
