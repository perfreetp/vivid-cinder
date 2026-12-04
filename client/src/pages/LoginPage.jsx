import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api } from '../api';
import { useApp } from '../store';

export default function LoginPage() {
  const { login } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('dispatcher');
  const [password, setPassword] = useState('');

  const loginMut = useMutation({
    mutationFn: () => api('/login', { method: 'POST', body: { username, password } }),
    onSuccess: (data) => {
      login(data.token, data.user);
      navigate('/schedule', { replace: true });
    },
  });

  return (
    <div className="login-page">
      <form
        className="login-card"
        onSubmit={(e) => {
          e.preventDefault();
          loginMut.mutate();
        }}
      >
        <h1>🌲 森林防火巡护值守排程系统</h1>
        <p className="login-sub">请使用调度账号登录</p>
        <label>
          用户名
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </label>
        <label>
          密码
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {loginMut.isError && <div className="error-text">{loginMut.error.message}</div>}
        <button className="btn btn-primary" type="submit" disabled={loginMut.isPending}>
          {loginMut.isPending ? '登录中…' : '登 录'}
        </button>
        <p className="login-hint">演示账号：dispatcher / fire123（调度员），admin / admin123（防火办主任）</p>
      </form>
    </div>
  );
}
