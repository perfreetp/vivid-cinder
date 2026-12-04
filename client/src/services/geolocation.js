/** Promise 化定位，错误分类给中文提示 */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('当前设备不支持定位'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        const map = {
          1: '定位权限被拒绝，请在浏览器设置中允许定位',
          2: '暂时获取不到位置（信号弱），请到开阔处重试',
          3: '定位超时，请重试',
        };
        reject(new Error(map[err.code] || `定位失败：${err.message}`));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 }
    );
  });
}
