import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Mic,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  formatBytesLabel,
  formatDurationSeconds,
  normalizeVoiceMemoMimeType,
  toUint8Array,
  VALIDATION_LIMITS,
  type ReportVoiceMemoDraft,
} from '../types/hvac';

interface VoiceMemoRecorderPanelProps {
  reportNumber: string;
  memos: ReportVoiceMemoDraft[];
  readOnly?: boolean;
  onAddMemo?: (memo: ReportVoiceMemoDraft) => void;
  onUpdateTitle?: (id: string, title: string) => void;
  onRemoveMemo?: (id: string) => void;
}

function makeMemoId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `memo-${Date.now().toString(36)}-${rand}`;
}

function pickSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

function formatRecordedTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

interface VoiceMemoCardProps {
  memo: ReportVoiceMemoDraft;
  index: number;
  readOnly: boolean;
  onUpdateTitle?: (id: string, title: string) => void;
  onRemoveMemo?: (id: string) => void;
}

const VoiceMemoCard: React.FC<VoiceMemoCardProps> = ({
  memo,
  index,
  readOnly,
  onUpdateTitle,
  onRemoveMemo,
}) => {
  const [audioUrl, setAudioUrl] = useState<string>('');

  useEffect(() => {
    const bytes = toUint8Array(memo.audioBytes);
    if (bytes.byteLength === 0) {
      setAudioUrl('');
      return;
    }
    const safeCopy = new Uint8Array(bytes.byteLength);
    safeCopy.set(bytes);
    const blob = new Blob([safeCopy], { type: memo.mimeType || 'audio/webm' });
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [memo.audioBytes, memo.mimeType]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 text-[#0B5CAD] flex items-center justify-center shrink-0">
            <Volume2 className="w-3.5 h-3.5" />
          </div>
          {readOnly ? (
            <p className="text-xs font-semibold text-slate-900 truncate">
              {memo.title || `Voice Memo #${index + 1}`}
            </p>
          ) : (
            <input
              type="text"
              value={memo.title}
              onChange={(e) => onUpdateTitle?.(memo.id, e.target.value)}
              maxLength={160}
              placeholder={`Voice Memo #${index + 1} (e.g. Compressor noise note)`}
              aria-label={`Voice memo ${index + 1} title`}
              className="flex-1 min-w-[140px] px-2.5 py-1 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
            />
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
            {formatDurationSeconds(memo.durationSec)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {formatBytesLabel(memo.sizeBytes)}
          </span>
          {!readOnly && onRemoveMemo && (
            <button
              type="button"
              onClick={() => onRemoveMemo(memo.id)}
              title="Delete voice memo"
              aria-label={`Delete voice memo ${index + 1}`}
              className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {audioUrl ? (
        <audio
          controls
          preload="metadata"
          src={audioUrl}
          className="w-full h-9"
        />
      ) : (
        <p className="text-xs text-slate-400">Audio blob unavailable for playback.</p>
      )}

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Recorded {formatRecordedTime(memo.recordedAt)}</span>
        <span className={memo.persisted ? 'text-emerald-700 font-medium' : 'text-[#0B5CAD] font-medium'}>
          {memo.persisted ? 'Saved in report subcollection' : 'Ready to save with report'}
        </span>
      </div>
    </div>
  );
};

export const VoiceMemoRecorderPanel: React.FC<VoiceMemoRecorderPanelProps> = ({
  reportNumber,
  memos,
  readOnly = false,
  onAddMemo,
  onUpdateTitle,
  onRemoveMemo,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levelBars, setLevelBars] = useState<number[]>(() => Array(10).fill(12));
  const [draftTitle, setDraftTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const maxMemos = VALIDATION_LIMITS.maxVoiceMemosPerReport;
  const maxDuration = VALIDATION_LIMITS.maxVoiceMemoDurationSec;
  const limitReached = memos.length >= maxMemos;

  const stopHardwareAndTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setLevelBars(Array(10).fill(12));
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore unmount stop errors
        }
      }
      stopHardwareAndTimers();
    };
  }, []);

  const startRecording = async () => {
    if (readOnly || limitReached || isRecording || processing) return;
    setError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Voice recording is not supported in this browser. You can upload a short audio clip instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const selectedMime = pickSupportedRecorderMimeType();
      const options: MediaRecorderOptions = { audioBitsPerSecond: 24000 };
      if (selectedMime) {
        options.mimeType = selectedMime;
      }

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, options);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      mediaRecorderRef.current = recorder;

      // Live audio level meter (best-effort)
      try {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioContextCtor) {
          const ctx = new AudioContextCtor();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const tickVisualizer = () => {
            analyser.getByteFrequencyData(dataArray);
            const bars: number[] = [];
            const step = Math.max(1, Math.floor(dataArray.length / 10));
            for (let i = 0; i < 10; i += 1) {
              const val = dataArray[i * step] ?? 0;
              bars.push(Math.max(12, Math.min(100, Math.round((val / 255) * 100))));
            }
            setLevelBars(bars);
            rafRef.current = window.requestAnimationFrame(tickVisualizer);
          };
          rafRef.current = window.requestAnimationFrame(tickVisualizer);
        }
      } catch {
        // Visualizer is purely decorative; ignore if AudioContext unavailable
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        setError('Microphone recording encountered an error. Please try again.');
        setIsRecording(false);
        stopHardwareAndTimers();
      };

      recorder.onstop = async () => {
        stopHardwareAndTimers();
        setIsRecording(false);

        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const rawDurationSec = Math.max(
          1,
          Math.min(maxDuration, Math.round((Date.now() - startedAtRef.current) / 1000))
        );
        const normalizedMime = normalizeVoiceMemoMimeType(
          recorder.mimeType || selectedMime || 'audio/webm'
        );
        const audioBlob = new Blob(chunksRef.current, { type: normalizedMime });
        chunksRef.current = [];

        if (audioBlob.size < 16) {
          setError('Recording was too short or empty. Please speak and record again.');
          return;
        }

        if (audioBlob.size > VALIDATION_LIMITS.maxVoiceMemoBytes) {
          setError(
            `Audio memo is ${formatBytesLabel(audioBlob.size)}, which exceeds the ${formatBytesLabel(
              VALIDATION_LIMITS.maxVoiceMemoBytes
            )} limit per memo. Please record a shorter clip.`
          );
          return;
        }

        setProcessing(true);
        try {
          const arrayBuffer = await audioBlob.arrayBuffer();
          const audioBytes = new Uint8Array(arrayBuffer);
          const cleanTitle =
            draftTitle.trim().slice(0, 160) || `Voice Memo #${memos.length + 1}`;

          onAddMemo?.({
            id: makeMemoId(),
            title: cleanTitle,
            mimeType: normalizedMime,
            audioBytes,
            durationSec: rawDurationSec,
            sizeBytes: audioBytes.byteLength,
            recordedAt: new Date().toISOString(),
            persisted: false,
          });
          setDraftTitle('');
          setElapsedSec(0);
        } catch {
          setError('Could not process the recorded audio blob. Please try again.');
        } finally {
          setProcessing(false);
        }
      };

      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= maxDuration) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 250);
    } catch (err) {
      stopHardwareAndTimers();
      setIsRecording(false);
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')) {
        setError(
          'Microphone permission was denied. Allow microphone access in your browser settings or upload an audio clip.'
        );
      } else {
        setError(
          'Unable to access microphone. Check that a microphone is connected or upload a short audio clip.'
        );
      }
    }
  };

  const stopAndAttach = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      cancelledRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopHardwareAndTimers();
      setIsRecording(false);
    }
    setElapsedSec(0);
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || readOnly || limitReached) return;
    setError(null);

    if (file.size < 16) {
      setError('Selected audio file is empty.');
      return;
    }
    if (file.size > VALIDATION_LIMITS.maxVoiceMemoBytes) {
      setError(
        `Audio file (${formatBytesLabel(file.size)}) exceeds the ${formatBytesLabel(
          VALIDATION_LIMITS.maxVoiceMemoBytes
        )} limit per voice memo.`
      );
      return;
    }

    const normalizedMime = normalizeVoiceMemoMimeType(file.type || 'audio/webm');
    setProcessing(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioBytes = new Uint8Array(arrayBuffer);

      // Estimate duration cleanly via HTMLAudioElement metadata with safe fallback
      const durationSec = await new Promise<number>((resolve) => {
        const tempUrl = URL.createObjectURL(file);
        const audio = document.createElement('audio');
        audio.preload = 'metadata';
        const fallback = Math.max(1, Math.min(maxDuration, Math.round(file.size / 3000)));
        const timeout = window.setTimeout(() => {
          URL.revokeObjectURL(tempUrl);
          resolve(fallback);
        }, 1800);
        audio.onloadedmetadata = () => {
          window.clearTimeout(timeout);
          URL.revokeObjectURL(tempUrl);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            resolve(Math.max(1, Math.min(65, Math.round(audio.duration))));
          } else {
            resolve(fallback);
          }
        };
        audio.onerror = () => {
          window.clearTimeout(timeout);
          URL.revokeObjectURL(tempUrl);
          resolve(fallback);
        };
        audio.src = tempUrl;
      });

      const baseFileName = file.name.replace(/\.[^/.]+$/, '').trim();
      const cleanTitle =
        draftTitle.trim().slice(0, 160) ||
        baseFileName.slice(0, 160) ||
        `Voice Memo #${memos.length + 1}`;

      onAddMemo?.({
        id: makeMemoId(),
        title: cleanTitle,
        mimeType: normalizedMime,
        audioBytes,
        durationSec,
        sizeBytes: audioBytes.byteLength,
        recordedAt: new Date().toISOString(),
        persisted: false,
      });
      setDraftTitle('');
    } catch {
      setError('Unable to read the selected audio file.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Recorder Controls */}
      {!readOnly && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Mic className="w-4 h-4 text-[#0B5CAD] shrink-0" />
              <span>
                Short field audio notes for <strong className="font-mono text-slate-900">{reportNumber}</strong>
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {memos.length} / {maxMemos} memos · max {maxDuration}s each
            </span>
          </div>

          {!isRecording ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                maxLength={160}
                disabled={limitReached || processing}
                placeholder="Optional memo title (e.g. Compressor noise / Client instruction)"
                className="flex-1 px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CAD]/20 focus:border-[#0B5CAD] disabled:opacity-50"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={limitReached || processing}
                  onClick={() => void startRecording()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B5CAD] hover:bg-[#094B8E] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {processing ? 'Saving Audio...' : 'Record Voice Memo'}
                </button>
                <button
                  type="button"
                  disabled={limitReached || processing}
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Clip
                </button>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,.webm,.ogg,.mp4,.m4a,.mp3,.wav"
                  onChange={(e) => void handleUploadAudioFile(e)}
                  className="hidden"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-red-900">
                    Recording Voice Memo...
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-red-700">
                    {formatDurationSeconds(elapsedSec)} / {formatDurationSeconds(maxDuration)}
                  </p>
                </div>

                {/* Live level visualizer */}
                <div className="hidden sm:flex items-end gap-1 h-7 px-2" aria-hidden="true">
                  {levelBars.map((heightPct, idx) => (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-red-500 transition-all duration-75"
                      style={{ height: `${Math.max(18, heightPct)}%` }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={stopAndAttach}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Stop &amp; Attach
                </button>
              </div>
            </div>
          )}

          {limitReached && (
            <p className="text-[11px] text-amber-700 font-medium">
              Maximum of {maxMemos} voice memos reached for this report. Remove one to record another.
            </p>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Attached Memos List */}
      {memos.length === 0 ? (
        <p className="text-xs text-slate-400 py-4 px-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center">
          No voice memos attached yet. Record a short spoken note to store directly in this report&apos;s audio subcollection.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {memos.map((memo, idx) => (
            <VoiceMemoCard
              key={memo.id}
              memo={memo}
              index={idx}
              readOnly={readOnly}
              onUpdateTitle={onUpdateTitle}
              onRemoveMemo={onRemoveMemo}
            />
          ))}
        </div>
      )}
    </div>
  );
};
