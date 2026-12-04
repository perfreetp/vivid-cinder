import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import Spinner from '../../components/common/Spinner.jsx';
import TrackTimeline from '../../components/duty/TrackTimeline.jsx';
import TrackMap from '../../components/duty/TrackMap.jsx';
import MissedList from '../../components/duty/MissedList.jsx';

const TABS = [
  { key: 'timeline', label: '巡更轨迹' },
  { key: 'map', label: '地图轨迹' },
  { key: 'miss', label: '漏打点位' },
];

export default function DutyDashboardPage() {
  const [tab, setTab] = useState('timeline');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [track, setTrack] = useState([]);
  const [statusPoints, setStatusPoints] = useState([]);
  const [instance, setInstance] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const [status, tracks] = await Promise.all([api.shiftStatus(), api.tracks()]);
      setStatusPoints(status.points);
      setInstance(status.instance);
      setTrack(tracks.track);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 20_000); // 值班端实时刷新
    return () => clearInterval(t);
  }, []);

  if (loading && !track.length) return <Spinner fullPage label="加载值班数据…" />;

  return (
    <div className="page-stack">
      <section className="panel">
        <h2>值班看板</h2>
        <p className="muted">
          {instance ? `班次 ${instance.date}（${new Date(instance.startAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 起）· ` : ''}
          仅统计服务端已同步记录
        </p>
        {error && <p className="form-error">加载失败：{error}（显示上次数据）</p>}
        <div className="tab-switch">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={`tab-switch-item${tab === t.key ? ' active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
          <button className="btn btn-outline btn-sm refresh-btn" onClick={load}>刷新</button>
        </div>
      </section>

      <section className="panel">
        {tab === 'timeline' && <TrackTimeline track={track} />}
        {tab === 'map' && <TrackMap track={track} />}
        {tab === 'miss' && <MissedList points={statusPoints} />}
      </section>
    </div>
  );
}
