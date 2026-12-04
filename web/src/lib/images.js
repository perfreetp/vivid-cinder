// 本地图片读取：提取自然像素尺寸并转 dataURL（随 OP 上传，服务端落盘）
export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('请选择图片文件（PNG/JPG/WebP/GIF）'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onerror = () => reject(new Error('图片解码失败'));
      img.onload = () => {
        resolve({
          fileName: file.name,
          mime: file.type || 'image/png',
          size: file.size,
          widthPx: img.naturalWidth || img.width,
          heightPx: img.naturalHeight || img.height,
          dataUrl,
          blob: file,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** 按块框毫米尺寸计算有效 DPI（取宽高较低值） */
export function effectiveDpi(widthPx, heightPx, wMm, hMm) {
  if (!widthPx || !heightPx || !wMm || !hMm) return null;
  return Math.round(Math.min(widthPx / (wMm / 25.4), heightPx / (hMm / 25.4)));
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function todayStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}
