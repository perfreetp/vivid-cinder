export default function Login({ team, onLogin }) {
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>🌿 普查采药记录</h1>
        <p className="muted">中医药文化普查 · 离线优先采集与识药记录系统</p>
        <p className="small muted">请选择本机使用身份（野外无网也可登录，身份仅保存在本机）</p>
        <div className="pick-user">
          {team.map((u) => (
            <button key={u.actorId} className="secondary" onClick={() => onLogin(u)}>
              <span>{u.name}</span>
              <span className="badge info">{u.role === 'admin' ? '普查站站长' : '采集员'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
