import React, { useRef, useState } from 'react';
import { Eraser, Upload } from 'lucide-react';
import { VALIDATION_LIMITS } from '../types/hvac';

export function isImageSignatureData(value: string | undefined): boolean {
  return Boolean(value && value.trim().startsWith('data:image/'));
}

async function compressSignatureImageFile(file: File): Promise<string> {
  const maxChars = VALIDATION_LIMITS.maxSignatureChars - 1200; // Safe margin under 30,000 Firestore cap

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to read the selected signature image.'));
      el.src = objectUrl;
    });

    const drawToCanvas = (
      width: number,
      height: number,
      fillWhite: boolean
    ): HTMLCanvasElement => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable in this browser.');

      if (fillWhite) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }

      const padX = Math.round(width * 0.04);
      const padY = Math.round(height * 0.08);
      const availW = width - padX * 2;
      const availH = height - padY * 2;
      const scale = Math.min(availW / Math.max(1, img.width), availH / Math.max(1, img.height));
      const drawW = Math.max(1, Math.round(img.width * scale));
      const drawH = Math.max(1, Math.round(img.height * scale));
      const offsetX = Math.round((width - drawW) / 2);
      const offsetY = Math.round((height - drawH) / 2);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      return canvas;
    };

    // 1. Preserve transparency via PNG if original is PNG/WEBP and compact enough
    const prefersTransparent = file.type === 'image/png' || file.type === 'image/webp';
    if (prefersTransparent) {
      const pngCanvas = drawToCanvas(400, 120, false);
      const pngData = pngCanvas.toDataURL('image/png');
      if (pngData.length <= maxChars) {
        return pngData;
      }
      const smallerPng = drawToCanvas(320, 96, false).toDataURL('image/png');
      if (smallerPng.length <= maxChars) {
        return smallerPng;
      }
    }

    // 2. Fallback to crisp JPEG on white background at descending qualities/sizes
    const dimensions: [number, number][] = [
      [400, 120],
      [340, 102],
      [280, 84],
    ];
    const qualities = [0.86, 0.74, 0.62, 0.5, 0.38];

    for (const [w, h] of dimensions) {
      const canvas = drawToCanvas(w, h, true);
      for (const q of qualities) {
        const jpegData = canvas.toDataURL('image/jpeg', q);
        if (jpegData.length <= maxChars) {
          return jpegData;
        }
      }
    }

    throw new Error('Signature image is too large to optimize. Please crop tightly or pick a simpler image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface SignatureDisplayProps {
  value: string;
  alt?: string;
  placeholder?: string;
  svgClassName?: string;
  imgClassName?: string;
}

export const SignatureDisplay: React.FC<SignatureDisplayProps> = ({
  value,
  alt = 'Digital signature',
  placeholder = 'Pending signature',
  svgClassName = 'w-full h-full',
  imgClassName = 'max-h-full max-w-full object-contain p-1',
}) => {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    return <span className="text-[10.5px] text-slate-400">{placeholder}</span>;
  }
  if (isImageSignatureData(trimmed)) {
    return <img src={trimmed} alt={alt} className={imgClassName} />;
  }
  return (
    <svg viewBox="0 0 400 120" className={svgClassName}>
      <path
        d={trimmed}
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface SignaturePadProps {
  label: string;
  value: string;
  onChange: (signatureData: string) => void;
  disabled?: boolean;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  label,
  value,
  onChange,
  disabled = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const isUploadedImage = isImageSignatureData(value);
  const currentPathRef = useRef<string>(isUploadedImage ? '' : value);

  // Sync ref when value is cleared or loaded externally
  if (!drawing) {
    const nextPath = isUploadedImage ? '' : value;
    if (currentPathRef.current !== nextPath) {
      currentPathRef.current = nextPath;
    }
  }

  const getPoint = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 400);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 120);
    return {
      x: Math.max(0, Math.min(400, x)),
      y: Math.max(0, Math.min(120, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled || isUploadedImage) return;
    setUploadError(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getPoint(e);
    const prefix = currentPathRef.current ? `${currentPathRef.current} ` : '';
    const next = `${prefix}M${x} ${y} L${x} ${y}`;
    if (next.length < VALIDATION_LIMITS.maxSignatureChars - 100) {
      currentPathRef.current = next;
      onChange(next);
      setDrawing(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing || disabled || isUploadedImage) return;
    const { x, y } = getPoint(e);
    const next = `${currentPathRef.current} L${x} ${y}`;
    if (next.length < VALIDATION_LIMITS.maxSignatureChars - 100) {
      currentPathRef.current = next;
      onChange(next);
    }
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const handleClear = () => {
    if (disabled) return;
    currentPathRef.current = '';
    setUploadError(null);
    onChange('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a PNG, JPG, or WEBP signature image.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const dataUrl = await compressSignatureImageFile(file);
      currentPathRef.current = '';
      onChange(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload signature image.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        {!disabled && (
          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5CAD] hover:text-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
              title="Upload a signature image (PNG, JPG, WEBP)"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading...' : isUploadedImage ? 'Replace Image' : 'Upload Signature'}
            </button>
            {value && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className={`relative rounded-lg border bg-white overflow-hidden select-none touch-none ${
          disabled ? 'border-slate-200 bg-slate-50' : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        {isUploadedImage ? (
          <div className="w-full h-28 flex items-center justify-center bg-white p-2">
            <img
              src={value}
              alt={label}
              className="max-h-full max-w-full object-contain pointer-events-none"
            />
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              viewBox="0 0 400 120"
              className={`w-full h-28 block ${disabled ? 'cursor-default' : 'cursor-crosshair'}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {/* Baseline */}
              <line
                x1="20"
                y1="96"
                x2="380"
                y2="96"
                stroke="#E2E8F0"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              {value && (
                <path
                  d={value}
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            {!value && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="text-xs text-slate-400">
                  {disabled ? 'No signature captured' : 'Sign here or click Upload Signature'}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {uploadError && <p className="text-[11px] text-red-600">{uploadError}</p>}
    </div>
  );
};
