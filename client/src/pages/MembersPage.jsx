import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useApp } from '../store';

export default function MembersPage() {
  const { routeId } = useApp();
  const [kw, setKw] = useState('');
  const membersQ = useQuery({
    queryKey: ['members', routeId],
    queryFn: () => api(`/members?routeId=${routeId}`),
    enabled: !!routeId,
  });

  const list = (membersQ.data || []).filter(
    (m) => !kw || m.name.includes(kw) || m.team.includes(kw) || m.role.includes(kw)
  );

  return (
    <div className="page-card">
      <div className="page-head">
        <h2>队员档案</h2>
        <input className="search" placeholder="搜索姓名 / 班组 / 岗位" value={kw} onChange={(e) => setKw(e.target.value)} />
      </div>
      {membersQ.isLoading && <div className="loading">加载中…</div>}
      <table className="data-table">
        <thead>
          <tr>
            <th>姓名</th>
            <th>岗位</th>
            <th>班组</th>
            <th>联系电话</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {list.map((m) => (
            <tr key={m.id}>
              <td>{m.name}</td>
              <td>{m.role}</td>
              <td>{m.team}</td>
              <td>{m.phone}</td>
              <td>
                <span className={m.status === '在岗' ? 'tag tag-ok' : 'tag tag-off'}>{m.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="table-foot">共 {list.length} 名队员</div>
    </div>
  );
}
