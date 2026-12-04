import { useRef, useState } from 'react';
import { compressImage } from '../../services/image.js';
import { MAX_PHOTO_BYTES } from '../../utils/constants.js';

/** 拍照/选图并压缩到 200KB 以下；capture="environment" 唤起后置摄像头 */
export default function PhotoCapture({ onCaptured, disabled }) {
  const inputRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sizeText, setSizeText] = useState(null);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await compressImage(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
      setSizeText(`${(blob.size / 1024).toFixed(1)} KB（限制 ${MAX_PHOTO_BYTES / 1024}KB）`);
      onCaptured({ blob, url });
    } catch (err) {
      setError(err.message);
      onCaptured(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-capture">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleFile}
      />
      {previewUrl ? (
        <div className="photo-preview">
          <img src={previewUrl} alt="现场照预览" />
          <button type="button" className="btn btn-outline btn-sm" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
            重新拍照
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-outline photo-btn" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
          {busy ? '压缩处理中…' : '📷 拍摄现场照片'}
        </button>
      )}
      {sizeText && <p className="photo-size">✓ {sizeText}</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
