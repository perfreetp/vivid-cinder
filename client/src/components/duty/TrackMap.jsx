import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../../services/api.js';

/**
 * 轻量 Leaflet 包装（不引 react-leaflet）。
 * 瓦片由 Workbox CacheFirst 缓存；无瓦片时地图组件仍正常渲染，时间线兜底。
 */
export default function TrackMap({ track }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapRef.current = L.map(containerRef.current, { zoomControl: true }).setView([39.91, 116.397], 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(mapRef.current);
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.eachLayer((layer) => {
      if (layer instanceof L.Marker || layer instanceof L.Polyline) map.removeLayer(layer);
    });

    const points = track.filter((t) => t.lat != null && t.lng != null);
    if (!points.length) return;

    const latlngs = points.map((t) => [t.lat, t.lng]);
    L.polyline(latlngs, { color: '#2f7ed8', weight: 3, dashArray: '6 4' }).addTo(map);

    const pin = (color) =>
      L.divIcon({
        className: '',
        html: `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.4)"></span>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });

    points.forEach((t, idx) => {
      const marker = L.marker([t.lat, t.lng], { icon: pin(t.recordType === 'merged' ? '#e6a23c' : '#2f7ed8') }).addTo(map);
      const names = t.sentinels.map((s) => s.name).join('、');
      marker.bindPopup(
        `<b>${idx + 1}. ${t.pointName || ''}</b><br/>哨兵：${names}<br/>时间：${new Date(t.ts).toLocaleString('zh-CN')}`
      );
    });

    map.fitBounds(latlngs, { padding: [30, 30], maxZoom: 17 });
  }, [track]);

  return (
    <div>
      <div ref={containerRef} className="leaflet-container" />
      <p className="muted small">蓝点为普通打卡，橙点为合并记录；离线时仅能显示已缓存瓦片区域。</p>
      <PhotoWall track={track} />
    </div>
  );
}

/** 轨迹照片墙：带鉴权头拉取后转 objectURL */
function PhotoWall({ track }) {
  const photos = track.flatMap((t) => (t.photos?.length ? t.photos.map((p) => ({ url: p, point: t.pointName, ts: t.ts })) : []));
  if (!photos.length) return null;
  return (
    <div className="photo-wall">
      {photos.map((p, i) => <AuthImg key={i} src={p.url} caption={`${p.point} · ${new Date(p.ts).toLocaleTimeString('zh-CN')}`} />)}
    </div>
  );
}

function AuthImg({ src, caption }) {
  const ref = useRef(null);
  useEffect(() => {
    let url;
    let revoked = false;
    api
      .authBlob(src)
      .then((blob) => {
        if (revoked) return;
        url = URL.createObjectURL(blob);
        if (ref.current) ref.current.src = url;
      })
      .catch(() => {});
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);
  return (
    <figure className="wall-item">
      <img ref={ref} alt={caption} />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
