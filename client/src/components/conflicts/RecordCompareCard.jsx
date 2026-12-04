import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { formatDateTime } from '../../utils/time.js';
import { formatLatLng } from '../../utils/geo.js';

/** 单条打卡记录对比卡；我方照片用本地 Blob，对方照片带 token 拉取 */
export default function RecordCompareCard({ title, tone, brief, localBlob }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    let url;
    let revoked = false;
    if (localBlob) {
      url = URL.createObjectURL(localBlob);
      setBlobUrl(url);
    } else if (brief?.photoUrl) {
      api
        .authBlob(brief.photoUrl)
        .then((blob) => {
          if (revoked) return;
          url = URL.createObjectURL(blob);
          setBlobUrl(url);
        })
        .catch(() => setImgError(true));
    }
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [localBlob, brief?.photoUrl]);

  return (
    <div className={`compare-card compare-${tone}`}>
      <h4>{title}</h4>
      <p className="compare-name">{brief?.sentinelName}</p>
      <p className="compare-time">打卡时间：{brief ? formatDateTime(brief.ts) : '—'}</p>
      <p className="compare-coords">
        坐标：{brief ? formatLatLng(brief.lat, brief.lng) : '—'}
        {brief?.accuracy != null && `（±${Math.round(brief.accuracy)}m）`}
      </p>
      {brief?.note && <p className="compare-note">备注：{brief.note}</p>}
      <div className="compare-photo">
        {blobUrl ? (
          <img src={blobUrl} alt={`${title}现场照`} />
        ) : (
          <div className="photo-placeholder">{imgError ? '照片加载失败' : '照片加载中…'}</div>
        )}
      </div>
    </div>
  );
}
