import { createContext, useContext, useState } from 'react';
import { setToken } from './api';

// 登录态 + 当前选中巡护路线：跨模块共享（排程 / 队员档案 / 调整记录）
const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ff_user'));
    } catch {
      return null;
    }
  });
  const [routeId, setRouteId] = useState(() => localStorage.getItem('ff_route') || '');

  const login = (token, u) => {
    setToken(token);
    localStorage.setItem('ff_user', JSON.stringify(u));
    setUser(u);
  };
  const logout = () => {
    setToken(null);
    localStorage.removeItem('ff_user');
    setUser(null);
  };
  const pickRoute = (id) => {
    setRouteId(id);
    localStorage.setItem('ff_route', id);
  };

  return <Ctx.Provider value={{ user, login, logout, routeId, pickRoute }}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
