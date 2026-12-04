import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOnline } from '../../hooks/useOnline.js';
import { alarmQueue } from '../../services/alarmQueue.js';
import { api } from '../../services/api.js';
import { getCurrentPosition } from '../../services/geolocation.js';
import Badge from '../../components/common/Badge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { formatDateTime } from '../../utils/time.js';

const LEVELS = ['一级', '二级', '三级'];
const TYPES = ['人员闯入', '设施异常', '火情', '其他'];

const STATUS_TONE = { open: 'danger', acknowledged: 'warning', closed: 'success', queued: 'info' };

export default function AlarmPage() {
  const { user } = useAuth();
  const online = useOnline();
  const [form, setForm] = useState({ level: '一级', type: '人员闯入', locationDesc: '', description: '' });
  const [coords, setCoords] = useState(null);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [list, setList] = useState([]);
  const [remote, setRemote] = useState([]);

  const refresh = async () => {
    setList(await alarmQueue.listLocal());
    if (navigator.onLine) {
      try {
        setRemote(await api.alarms());
      } catch {
        /* 离线忽略 */
      }
    }
  };

  useEffect(() => {
    refresh();
    alarmQueue.drain(user.id).then(refresh);
    const t = setInterval(() => alarmQueue.drain(user.id).then(refresh), 15_000);
    return () => clearInterval(t);
  }, [user.id]);

  const locate = async () => {
    try {
      setCoords(await getCurrentPosition());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.description && !form.locationDesc) {
      setError('请填写位置或警情描述');
      return;
    }
    await alarmQueue.add({ ...form, lat: coords?.lat ?? null, lng: coords?.lng ?? null }, user.id);
    setOk('报警已记录，联网后自动上报');
    setForm({ level: '一级', type: '人员闯入', locationDesc: '', description: '' });
    setCoords(null);
    setError(null);
    await refresh();
    alarmQueue.drain(user.id).then(refresh);
  };

  const transition = async (id, action) => {
    await api.transitionAlarm(id, action);
    refresh();
  };

  return (
    <div className="page-stack">
      <section className="panel">
        <h2>报警处置</h2>
        <p className="muted">{online ? '在线：提交即上报' : '离线：先存本地，联网自动上报'}</p>
        <form onSubmit={submit} className="form-stack">
          <div className="form-row">
            <label>
              级别
              <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            <label>
              类型
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
          </div>
          <label>
            位置
            <input
              value={form.locationDesc}
              onChange={(e) => setForm({ ...form, locationDesc: e.target.value })}
              placeholder="如：周界3号哨-北围墙"
            />
          </label>
          <button type="button" className="btn btn-outline btn-sm" onClick={locate}>
            {coords ? `定位 ${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}` : '附加当前定位'}
          </button>
          <label>
            警情描述
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="发现情况、处置过程…"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          {ok && <p className="form-ok">{ok}</p>}
          <button className="btn btn-primary btn-block">提交报警</button>
        </form>
      </section>

      <section className="panel">
        <h3>待上报（本地）</h3>
        {list.filter((a) => a.status === 'queued').length === 0 ? (
          <EmptyState title="本地无待上报报警" />
        ) : (
          <ul className="simple-list">
            {list.filter((a) => a.status === 'queued').map((a) => (
              <li key={a.id}>
                <Badge tone="info">待上报</Badge>
                <span>{a.level} · {a.type}</span>
                <span className="muted">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h3>报警记录（服务端）</h3>
        {remote.length === 0 ? (
          <EmptyState title="暂无报警" hint="值班员可对 open 状态报警进行流转" />
        ) : (
          <ul className="simple-list">
            {remote.map((a) => (
              <li key={a.id} className="alarm-row">
                <Badge tone={STATUS_TONE[a.status] || 'neutral'}>{a.status}</Badge>
                <div className="alarm-body">
                  <strong>{a.level} · {a.type}</strong>
                  <span className="muted">{a.locationDesc || '未填位置'} · {formatDateTime(a.created_at)}</span>
                  {a.description && <p>{a.description}</p>}
                </div>
                {a.status === 'open' && (
                  <button className="btn btn-outline btn-sm" onClick={() => transition(a.id, 'acknowledged')}>受理</button>
                )}
                {a.status === 'acknowledged' && (
                  <button className="btn btn-outline btn-sm" onClick={() => transition(a.id, 'closed')}>办结</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
