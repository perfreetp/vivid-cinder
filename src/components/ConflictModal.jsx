import React, { useState } from 'react'
import { COLUMNS } from '../constants'

const TITLE = Object.fromEntries(COLUMNS.map((c) => [c.key, c.title]))

// 冲突裁决弹窗：逐行对比本地暂存与服务器版本，选择保留哪边
export default function ConflictModal({ conflicts, onResolve, onClose }) {
  const [choices, setChoices] = useState(() =>
    Object.fromEntries(conflicts.map((c) => [c.id, 'local']))
  )

  function setAll(choice) {
    setChoices(Object.fromEntries(conflicts.map((c) => [c.id, choice])))
  }

  return (
    <div className="modal-mask">
      <div className="modal">
        <h3>发现 {conflicts.length} 行与服务器版本不一致</h3>
        <p className="muted">这些行在你暂存期间被其他人（或维保方）修改过，请逐行选择保留哪一边。</p>
        <div className="modal-actions">
          <button onClick={() => setAll('local')}>全部保留本地</button>
          <button onClick={() => setAll('server')}>全部保留服务器</button>
        </div>
        <div className="conflict-list">
          {conflicts.map((c) => (
            <div className="conflict-item" key={c.id}>
              <div className="conflict-head">
                <strong>{c.id}</strong>
                <span className="muted">
                  服务器由 {c.serverRow.updatedBy} 于 {new Date(c.serverRow.updatedAt).toLocaleString()} 修改
                </span>
                <label>
                  <input
                    type="radio"
                    checked={choices[c.id] === 'local'}
                    onChange={() => setChoices({ ...choices, [c.id]: 'local' })}
                  />
                  保留本地
                </label>
                <label>
                  <input
                    type="radio"
                    checked={choices[c.id] === 'server'}
                    onChange={() => setChoices({ ...choices, [c.id]: 'server' })}
                  />
                  保留服务器
                </label>
              </div>
              <table>
                <thead>
                  <tr><th>字段</th><th>本地暂存</th><th>服务器当前</th></tr>
                </thead>
                <tbody>
                  {Object.entries(c.localChanges).map(([k, v]) => (
                    <tr key={k} className={String(c.serverRow[k]) === String(v) ? '' : 'diff'}>
                      <td>{TITLE[k] || k}</td>
                      <td>{String(v)}</td>
                      <td>{String(c.serverRow[k] ?? '')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button
            className="primary"
            onClick={() =>
              onResolve(conflicts.map((c) => ({ id: c.id, choice: choices[c.id] })))
            }
          >
            确定回写
          </button>
          <button onClick={onClose}>稍后处理</button>
        </div>
      </div>
    </div>
  )
}
