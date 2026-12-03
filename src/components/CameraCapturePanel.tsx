import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  MapPin,
  RefreshCw,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatCoordsLabel,
  VALIDATION_LIMITS,
  type ReportPhotoDraft,
} from '../types/hvac';
import {
  compressAndStampSource,
  loadImageFromFile,
  useLiveGeolocation,
} from '../utils/mediaCapture';

interface CameraCapturePanelProps {
  reportNumber: string;
  photos: ReportPhotoDraft[];
  onAddPhoto: (photo: ReportPhotoDraft) => void;
  onUpdateCaption: (id: string, caption: string) => void;
  onRemovePhoto: (id: string) => void;
  disabled?: boolean;
  startOpen?: boolean;
}

function makePhotoId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `pho-${Date.now().toString(36)}-${rand}`;
}

export const CameraCapturePanel: React.FC<CameraCapturePanelProps> = ({
  reportNumber,
  photos,
  onAddPhoto,
  onUpdateCaption,
  onRemovePhoto,
  disabled = false,
  startOpen = false,
}) => {
  const [cameraOpen, setCameraOpen] = useState(startOpen);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streamReady, setStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [burnStamp, setBurnStamp] = useState(true);
  const [pendingCaption, setPendingCaption] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { geo, refreshGeo } = useLiveGeolocation(cameraOpen);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          'Live camera streaming is unavailable in this browser. Use "Capture / Upload Photo" below instead.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setStreamReady(true);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access was blocked or no camera was detected.';
        setCameraError(
          `Unable to start live camera (${msg}). You can still use "Capture / Upload Photo" below.`
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (cameraOpen) {
      void startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [cameraOpen, facingMode, startCamera, stopStream]);

  const canAddMore = photos.length < VALIDATION_LIMITS.maxPhotosPerReport;

  const handleSnapFromVideo = () => {
    if (!videoRef.current || !streamReady || !canAddMore) return;
    try {
      const capturedAt = new Date().toISOString();
      const dataUrl = compressAndStampSource(videoRef.current, {
        reportNumber,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt,
        burnStamp,
      });

      onAddPhoto({
        id: makePhotoId(),
        caption: pendingCaption.trim().slice(0, 200),
        dataUrl,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt,
        persisted: false,
      });
      setPendingCaption('');
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to capture frame.');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canAddMore) return;

    try {
      const img = await loadImageFromFile(file);
      const capturedAt = new Date().toISOString();
      const dataUrl = compressAndStampSource(img, {
        reportNumber,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt,
        burnStamp,
      });

      onAddPhoto({
        id: makePhotoId(),
        caption: pendingCaption.trim().slice(0, 200),
        dataUrl,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt,
        persisted: false,
      });
      setPendingCaption('');
      setCameraError(null);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to attach selected image.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          {photos.length} / {VALIDATION_LIMITS.maxPhotosPerReport} site photos attached
        </div>

        {!disabled && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={!canAddMore}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload / Device Photo
            </button>
            <button
              type="button"
              disabled={!canAddMore && !cameraOpen}
              onClick={() => setCameraOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cameraOpen
                  ? 'text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200'
                  : 'text-white bg-[#0B5CAD] hover:bg-[#094B8E] disabled:opacity-50'
              }`}
            >
              {cameraOpen ? <X className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
              {cameraOpen ? 'Close Camera' : 'Open Live Camera'}
            </button>
          </div>
        )}
      </div>

      {/* Live Camera + GPS Viewfinder Panel */}
      {cameraOpen && !disabled && (
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-950">
          {/* Live GPS Bar */}
          <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-200 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-mono tabular-nums truncate">
                {geo.status === 'locked'
                  ? `Lat ${geo.latitude} · Lng ${geo.longitude}${geo.accuracyMeters ? ` (±${geo.accuracyMeters} m)` : ''}`
                  : geo.status === 'acquiring'
                    ? 'Acquiring live GPS coordinates...'
                    : geo.errorMessage || 'Live GPS unavailable'}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={refreshGeo}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh GPS
              </button>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <SwitchCamera className="w-3.5 h-3.5" />
                Flip Camera
              </button>
            </div>
          </div>

          {/* Video Stream Viewport */}
          <div className="relative aspect-[16/10] max-h-[380px] w-full bg-slate-950 flex items-center justify-center overflow-hidden">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${streamReady ? 'opacity-100' : 'opacity-0'}`}
            />

            {!streamReady && !cameraError && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                Starting device camera...
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 p-6 flex flex-col items-center justify-center text-center gap-3 bg-slate-900/95">
                <AlertCircle className="w-6 h-6 text-amber-400" />
                <p className="text-xs text-slate-200 max-w-md leading-relaxed">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Capture / Upload Photo
                </button>
              </div>
            )}

            {/* Live Scrim Overlay with Lat/Lng */}
            {streamReady && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pt-8 pb-3 flex flex-wrap items-end justify-between gap-2 text-[11px] font-mono tabular-nums text-white">
                <span>GROMOS INDIA · {reportNumber}</span>
                <span className="text-sky-200">
                  {geo.latitude && geo.longitude
                    ? `${geo.latitude}, ${geo.longitude}`
                    : 'GPS Pending'}
                </span>
              </div>
            )}
          </div>

          {/* Capture Controls Footer */}
          <div className="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
              <input
                type="text"
                value={pendingCaption}
                onChange={(e) => setPendingCaption(e.target.value)}
                maxLength={200}
                placeholder="Optional photo label (e.g. Outdoor coil before jet wash)..."
                className="flex-1 min-w-[200px] px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 select-none cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={burnStamp}
                  onChange={(e) => setBurnStamp(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B5CAD]"
                />
                Stamp GPS &amp; timestamp on photo
              </label>
            </div>

            <button
              type="button"
              disabled={!streamReady || !canAddMore}
              onClick={handleSnapFromVideo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Capture &amp; Attach Photo
            </button>
          </div>
        </div>
      )}

      {/* Attached Site Photos Grid */}
      {photos.length === 0 ? (
        <div className="py-6 px-4 text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
          No site photos attached yet. Open the live camera or upload a photo to record geo-tagged field evidence.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
            >
              <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                <img
                  src={photo.dataUrl}
                  alt={photo.caption || `HVAC site photo ${index + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onRemovePhoto(photo.id)}
                    aria-label={`Remove photo ${index + 1}`}
                    className="absolute top-2 right-2 p-1.5 bg-slate-900/75 text-white hover:bg-red-600 rounded-md transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="p-3.5 space-y-2">
                {disabled ? (
                  <p className="text-xs font-medium text-slate-900">
                    {photo.caption || `Site Photo #${index + 1}`}
                  </p>
                ) : (
                  <input
                    type="text"
                    value={photo.caption}
                    onChange={(e) => onUpdateCaption(photo.id, e.target.value)}
                    maxLength={200}
                    placeholder={`Add caption for photo #${index + 1}...`}
                    className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1 text-slate-700 truncate">
                    <MapPin className="w-3 h-3 text-[#0B5CAD] shrink-0" />
                    {formatCoordsLabel(photo.latitude, photo.longitude, photo.accuracyMeters)}
                  </span>
                  <span className="text-slate-400">
                    {new Date(photo.capturedAt).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
