import React, { createContext, useContext, useEffect, useState } from "react";
import { endpoints, apiError } from "../lib/api";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null=loading, false=anon, obj=user
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("onebus_token");
    if (!token) { setUser(false); setReady(true); return; }
    endpoints.me()
      .then((r) => setUser(r.data.user))
      .catch(() => { localStorage.removeItem("onebus_token"); setUser(false); })
      .finally(() => setReady(true));
  }, []);

  const login = async (email, password) => {
    const r = await endpoints.login({ email, password });
    localStorage.setItem("onebus_token", r.data.token);
    setUser(r.data.user);
    return r.data.user;
  };

  const register = async (body) => {
    const r = await endpoints.register(body);
    localStorage.setItem("onebus_token", r.data.token);
    setUser(r.data.user);
    return r.data.user;
  };

  const logout = () => { localStorage.removeItem("onebus_token"); setUser(false); };

  const refreshUser = async () => {
    try { const r = await endpoints.me(); setUser(r.data.user); } catch (_) {}
  };

  const hasRole = (...roles) => user && user.roles && roles.some((r) => user.roles.includes(r));

  return (
    <AuthCtx.Provider value={{ user, ready, login, register, logout, refreshUser, hasRole, setUser }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
export { apiError };
