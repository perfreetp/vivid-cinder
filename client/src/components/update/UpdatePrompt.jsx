import { useEffect, useState } from 'react';
import { onSWWaiting, applySWUpdate } from '../../services/pwaRegister.js';
import { onVersionChange, acknowledgeVersion } from '../../services/versionPoller.js';

/** 双通道更新提示：SW waiting 或 /api/version 变化都触发 */
export default function UpdatePrompt() {
  const [visible, setVisible] = useState(false);
  const [source, setSource] = useState(null);
  const [versionInfo, setVersionInfo] = useState(null);

  useEffect(() => {
    const offSW = onSWWaiting(() => {
      setSource('sw');
      setVisible(true);
    });
    const offVersion = onVersionChange((info) => {
      setVersionInfo(info);
      setSource('version');
      setVisible(true);
    });
    return () => {
      offSW();
      offVersion();
    };
  }, []);

  if (!visible) return null;

  const handleRefresh = async () => {
    if (source === 'version' && versionInfo) {
      await acknowledgeVersion(versionInfo.serverVersion);
    }
    applySWUpdate(); // SW 通道会 skipWaiting 后 reload；纯版本通道直接 reload
  };

  return (
    <div className="update-banner">
      <span>
        {source === 'sw' ? '检测到应用新版本，刷新后生效' : `服务端已发布新版本${versionInfo ? `（${versionInfo.serverVersion}）` : ''}，请刷新`}
      </span>
      <button className="btn btn-primary btn-sm" onClick={handleRefresh}>
        立即刷新
      </button>
    </div>
  );
}
