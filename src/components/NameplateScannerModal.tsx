import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import type { NameplateScanResult, ReportPhotoDraft } from '../types/hvac';
import {
  captureFrameForOcr,
  compressAndStampSource,
  loadImageFromFile,
  useLiveGeolocation,
} from '../utils/mediaCapture';

interface NameplateScannerModalProps {
  open: boolean;
  reportNumber: string;
  onClose: () => void;
  onApplyScan: (result: NameplateScanResult, attachedPhoto?: ReportPhotoDraft) => void;
}

function makePhotoId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `pho-${Date.now().toString(36)}-${rand}`;
}

export const NameplateScannerModal: React.FC<NameplateScannerModalProps> = ({
  open,
  reportNumber,
  onClose,
  onApplyScan,
}) => {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streamReady, setStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [stampedPhotoUrl, setStampedPhotoUrl] = useState<string | null>(null);
  const [attachAsEvidence, setAttachAsEvidence] = useState(true);
  const [result, setResult] = useState<NameplateScanResult | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { geo } = useLiveGeolocation(open);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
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
          'Live camera is unavailable in this browser. Upload or take a nameplate photo using the button below.'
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
        const msg = err instanceof Error ? err.message : 'Camera permission unavailable';
        setCameraError(
          `Could not access live camera (${msg}). You can upload or capture a photo of the nameplate instead.`
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (open && !result && !capturedPreview) {
      void startCamera(facingMode);
    } else if (!open) {
      stopStream();
      setResult(null);
      setCapturedPreview(null);
      setStampedPhotoUrl(null);
      setScanError(null);
      setScanning(false);
    }
    return () => {
      if (!open) stopStream();
    };
  }, [open, facingMode, result, capturedPreview, startCamera, stopStream]);

  if (!open) return null;

  const analyzeSource = async (source: HTMLVideoElement | HTMLImageElement) => {
    setScanning(true);
    setScanError(null);

    try {
      const { base64, mimeType, previewDataUrl } = captureFrameForOcr(source);
      const capturedAt = new Date().toISOString();
      const stamped = compressAndStampSource(source, {
        reportNumber,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt,
        burnStamp: true,
      });

      setCapturedPreview(previewDataUrl);
      setStampedPhotoUrl(stamped);
      stopStream();

      const response = await fetch('/api/scan-nameplate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });

      const payload = (await response.json()) as NameplateScanResult & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Nameplate reader service returned an error.');
      }

      setResult({
        modelNumber: payload.modelNumber || '',
        serialNumber: payload.serialNumber || '',
        brand: payload.brand || '',
        capacity: payload.capacity || '',
        refrigerantType: payload.refrigerantType || '',
        confidence: payload.confidence || 'medium',
        notes: payload.notes || '',
      });
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to read model and serial number from photo.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleCaptureScan = () => {
    if (!videoRef.current || !streamReady || scanning) return;
    void analyzeSource(videoRef.current);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const img = await loadImageFromFile(file);
      await analyzeSource(img);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not read image file.');
    }
  };

  const handleRetake = () => {
    setResult(null);
    setCapturedPreview(null);
    setStampedPhotoUrl(null);
    setScanError(null);
    void startCamera(facingMode);
  };

  const handleApply = () => {
    if (!result) return;
    let photoAttachment: ReportPhotoDraft | undefined;
    if (attachAsEvidence && stampedPhotoUrl) {
      const labelParts = ['Equipment Nameplate'];
      if (result.modelNumber) labelParts.push(`Model ${result.modelNumber}`);
      if (result.serialNumber) labelParts.push(`S/N ${result.serialNumber}`);
      photoAttachment = {
        id: makePhotoId(),
        caption: labelParts.join(' · ').slice(0, 200),
        dataUrl: stampedPhotoUrl,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracyMeters: geo.accuracyMeters,
        capturedAt: new Date().toISOString(),
        persisted: false,
      };
    }
    onApplyScan(result, photoAttachment);
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55">
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full overflow-hidden shadow-xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ScanLine className="w-5 h-5 text-[#0B5CAD]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Auto-Read Model &amp; Serial Number
              </h2>
              <p className="text-xs text-slate-500">
                Point the camera at the HVAC unit nameplate or barcode label to auto-fill equipment fields.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close nameplate scanner"
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />

          {/* Camera / Preview Viewport */}
          <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200 flex items-center justify-center">
            {capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Captured HVAC nameplate"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain bg-slate-950"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover ${streamReady ? 'opacity-100' : 'opacity-0'}`}
                />
                {streamReady && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
                    <div className="w-full max-w-md h-36 border-2 border-sky-400/90 rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.4)] flex items-end justify-center pb-2">
                      <span className="text-[11px] font-mono text-white bg-slate-900/75 px-2.5 py-0.5 rounded">
                        Align Model &amp; Serial Label Inside Frame
                      </span>
                    </div>
                  </div>
                )}
                {!streamReady && !cameraError && (
                  <span className="absolute text-xs text-slate-400">Starting camera...</span>
                )}
                {cameraError && (
                  <div className="absolute inset-0 p-6 flex flex-col items-center justify-center text-center gap-3 bg-slate-900">
                    <AlertCircle className="w-6 h-6 text-amber-400" />
                    <p className="text-xs text-slate-200 max-w-md">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload / Capture Nameplate Photo
                    </button>
                  </div>
                )}
              </>
            )}

            {scanning && (
              <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center gap-2 text-white">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                <span className="text-xs font-medium">Reading model &amp; serial number...</span>
              </div>
            )}
          </div>

          {scanError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Live Capture Action Bar */}
          {!result && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={scanning}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Label Image
                </button>
                {!capturedPreview && (
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" />
                    Flip Camera
                  </button>
                )}
              </div>

              {capturedPreview ? (
                <button
                  type="button"
                  onClick={handleRetake}
                  disabled={scanning}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retake
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!streamReady || scanning}
                  onClick={handleCaptureScan}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Capture &amp; Read Nameplate
                </button>
              )}
            </div>
          )}

          {/* Extracted Results Review Form */}
          {result && (
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  Detected Nameplate Values (Editable)
                </span>
                <span className="text-slate-500">
                  Confidence:{' '}
                  <strong
                    className={
                      result.confidence === 'high'
                        ? 'text-emerald-700'
                        : result.confidence === 'medium'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }
                  >
                    {result.confidence}
                  </strong>
                </span>
              </div>

              {result.notes && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {result.notes}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="ocr-model">
                    Model Number
                  </label>
                  <input
                    id="ocr-model"
                    type="text"
                    value={result.modelNumber}
                    onChange={(e) => setResult({ ...result, modelNumber: e.target.value })}
                    placeholder="Not detected"
                    className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="ocr-serial">
                    Serial Number
                  </label>
                  <input
                    id="ocr-serial"
                    type="text"
                    value={result.serialNumber}
                    onChange={(e) => setResult({ ...result, serialNumber: e.target.value })}
                    placeholder="Not detected"
                    className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="ocr-brand">
                    Brand / Make
                  </label>
                  <input
                    id="ocr-brand"
                    type="text"
                    value={result.brand}
                    onChange={(e) => setResult({ ...result, brand: e.target.value })}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="ocr-cap">
                      Capacity
                    </label>
                    <input
                      id="ocr-cap"
                      type="text"
                      value={result.capacity}
                      onChange={(e) => setResult({ ...result, capacity: e.target.value })}
                      placeholder="Optional"
                      className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="ocr-ref">
                      Refrigerant
                    </label>
                    <input
                      id="ocr-ref"
                      type="text"
                      value={result.refrigerantType}
                      onChange={(e) => setResult({ ...result, refrigerantType: e.target.value })}
                      placeholder="Optional"
                      className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs cursor-pointer">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={attachAsEvidence}
                    onChange={(e) => setAttachAsEvidence(e.target.checked)}
                    className="rounded border-slate-300 text-[#0B5CAD]"
                  />
                  Also attach this nameplate photo to the report with live GPS
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-500">
                  <MapPin className="w-3.5 h-3.5 text-[#0B5CAD]" />
                  {geo.latitude && geo.longitude ? `${geo.latitude}, ${geo.longitude}` : 'No GPS'}
                </span>
              </label>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Rescan Nameplate
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Apply to Service Report
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
