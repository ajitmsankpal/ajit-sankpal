import { useCallback, useEffect, useState } from 'react';
import { VALIDATION_LIMITS } from '../types/hvac';

export interface LiveGeoState {
  status: 'acquiring' | 'locked' | 'denied' | 'unavailable';
  latitude: string;
  longitude: string;
  accuracyMeters: string;
  updatedAt: string | null;
  errorMessage: string | null;
}

export function useLiveGeolocation(active: boolean) {
  const [geo, setGeo] = useState<LiveGeoState>({
    status: 'acquiring',
    latitude: '',
    longitude: '',
    accuracyMeters: '',
    updatedAt: null,
    errorMessage: null,
  });

  const refresh = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeo({
        status: 'unavailable',
        latitude: '',
        longitude: '',
        accuracyMeters: '',
        updatedAt: null,
        errorMessage: 'Geolocation is not supported by this browser.',
      });
      return;
    }

    setGeo((prev) => ({
      ...prev,
      status: prev.latitude ? 'locked' : 'acquiring',
      errorMessage: null,
    }));

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          status: 'locked',
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
          accuracyMeters: String(Math.round(pos.coords.accuracy)),
          updatedAt: new Date(pos.timestamp).toISOString(),
          errorMessage: null,
        });
      },
      (err) => {
        setGeo((prev) => ({
          ...prev,
          status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable',
          errorMessage:
            err.code === err.PERMISSION_DENIED
              ? 'Location access denied. Enable GPS permission to record live coordinates.'
              : 'Unable to acquire live GPS signal right now.',
        }));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 }
    );
  }, []);

  useEffect(() => {
    if (!active) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeo({
        status: 'unavailable',
        latitude: '',
        longitude: '',
        accuracyMeters: '',
        updatedAt: null,
        errorMessage: 'Geolocation is not supported by this browser.',
      });
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGeo({
          status: 'locked',
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
          accuracyMeters: String(Math.round(pos.coords.accuracy)),
          updatedAt: new Date(pos.timestamp).toISOString(),
          errorMessage: null,
        });
      },
      (err) => {
        setGeo((prev) => ({
          ...prev,
          status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable',
          errorMessage:
            err.code === err.PERMISSION_DENIED
              ? 'Location access denied. Enable GPS permission to record live coordinates.'
              : 'Waiting for GPS signal...',
        }));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [active]);

  return { geo, refreshGeo: refresh };
}

export interface LiveAmbientTempResult {
  temperatureC: string;
  latitude: string;
  longitude: string;
  observedAt: string;
}

export async function fetchLiveGpsAmbientTemp(): Promise<LiveAmbientTempResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Geolocation is not supported by this browser.');
  }

  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Allow GPS access to read live ambient temperature.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('GPS request timed out. Move to an open area and try again.'));
        } else {
          reject(new Error('Unable to acquire live GPS location right now.'));
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  });

  const lat = position.coords.latitude;
  const lon = position.coords.longitude;

  const response = await fetch(
    `/api/ambient-temp?lat=${encodeURIComponent(lat.toFixed(6))}&lon=${encodeURIComponent(
      lon.toFixed(6)
    )}`,
    { headers: { Accept: 'application/json' } }
  );

  const payload = (await response.json()) as {
    temperatureC?: number;
    observedAt?: string;
    error?: string;
  };

  if (!response.ok || typeof payload.temperatureC !== 'number') {
    throw new Error(payload.error || 'Unable to fetch live ambient temperature.');
  }

  return {
    temperatureC: payload.temperatureC.toFixed(1),
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    observedAt: payload.observedAt || new Date().toISOString(),
  };
}

export interface StampOptions {
  reportNumber?: string;
  latitude: string;
  longitude: string;
  accuracyMeters: string;
  capturedAt: string;
  burnStamp: boolean;
}

export function compressAndStampSource(
  source: HTMLVideoElement | HTMLImageElement,
  options: StampOptions
): string {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!srcW || !srcH) {
    throw new Error('Camera frame is not ready yet.');
  }

  const maxWidth = 840;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas for photo capture.');

  ctx.drawImage(source, 0, 0, targetW, targetH);

  if (options.burnStamp) {
    const barH = Math.max(44, Math.round(targetH * 0.11));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(0, targetH - barH, targetW, barH);

    const fontSize = Math.max(11, Math.round(targetW * 0.017));
    const padX = Math.round(targetW * 0.02);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
    const coordText =
      options.latitude && options.longitude
        ? `GPS: ${options.latitude}, ${options.longitude}${options.accuracyMeters ? ` (±${options.accuracyMeters}m)` : ''}`
        : 'GPS: Signal unavailable';

    const localTime = new Date(options.capturedAt).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const headerLine = `GROMOS INDIA${options.reportNumber ? ` · ${options.reportNumber}` : ''} · ${localTime}`;
    ctx.fillText(headerLine, padX, targetH - barH + Math.round(barH * 0.42));

    ctx.fillStyle = '#93C5FD';
    ctx.font = `500 ${fontSize}px "IBM Plex Mono", monospace`;
    ctx.fillText(coordText, padX, targetH - Math.round(barH * 0.18));
  }

  const maxChars = VALIDATION_LIMITS.maxPhotoDataUrlChars - 4000;
  const qualities = [0.74, 0.64, 0.54, 0.44, 0.35];
  for (const q of qualities) {
    const dataUrl = canvas.toDataURL('image/jpeg', q);
    if (dataUrl.length <= maxChars) {
      return dataUrl;
    }
  }

  // Fallback scale-down if still oversized
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.round(targetW * 0.7);
  smallCanvas.height = Math.round(targetH * 0.7);
  const sCtx = smallCanvas.getContext('2d');
  if (sCtx) {
    sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    return smallCanvas.toDataURL('image/jpeg', 0.52);
  }
  return canvas.toDataURL('image/jpeg', 0.35);
}

export function captureFrameForOcr(source: HTMLVideoElement | HTMLImageElement): {
  base64: string;
  mimeType: string;
  previewDataUrl: string;
} {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!srcW || !srcH) {
    throw new Error('Camera frame is not ready yet.');
  }

  const maxWidth = 1280;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas for OCR scan.');

  ctx.drawImage(source, 0, 0, targetW, targetH);
  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
  const base64 = previewDataUrl.split(',')[1] || '';

  return {
    base64,
    mimeType: 'image/jpeg',
    previewDataUrl,
  };
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode selected image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
