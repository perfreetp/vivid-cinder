import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Spinner from '../components/common/Spinner.jsx';

const DEMO = [
  { username: 'sentinel01', password: 'patrol123', label: '哨兵甲' },
  { username: 'sentinel02', password: 'patrol123', label: '哨兵乙' },
  { username: 'duty01', password: 'duty123', label: '值班员' },
];

export default function LoginPage() {
  const { login, ready } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!ready) return <Spinner fullPage />;

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const user = await login(username.trim(), password);
      navigate(user.role === 'duty' ? '/duty' : '/patrol', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <h1>营区周界巡更</h1>
        <p className="login-sub">哨兵打卡 · 冲突裁决 · 值班看板</p>

        <label>
          用户名
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label>
          密码
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? '登录中…' : '登 录'}
        </button>

        <div className="demo-accounts">
          <p>演示账号（点击填充）</p>
          {DEMO.map((d) => (
            <button
              type="button"
              key={d.username}
              className="btn btn-outline btn-sm"
              onClick={() => {
                setUsername(d.username);
                setPassword(d.password);
              }}
            >
              {d.label} {d.username}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
