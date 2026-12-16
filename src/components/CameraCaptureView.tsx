import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Compass,
  FolderOpen,
  Grid3X3,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  SwitchCamera,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import {
  AppSettings,
  GeoLocationData,
  PendingCapture,
  PhotoAnnotations,
  PhotoRecord,
  ProjectRecord,
} from '../types/photolog';
import {
  formatDateTimeEs,
  formatWGS84Coords,
  getCurrentWGS84Position,
  reverseGeocodeAddress,
} from '../utils/gps';
import { renderStampedPhoto } from '../utils/imageStamper';
import {
  downloadPhotoToGallery,
  savePhotoToLinkedDirectory,
} from '../utils/deviceSave';
import { PhotoAnnotatorCanvas } from './PhotoAnnotatorCanvas';

interface CameraCaptureViewProps {
  project: ProjectRecord;
  settings: AppSettings;
  liveGps: GeoLocationData;
  directoryHandle: FileSystemDirectoryHandle | null;
  projectPhotos: PhotoRecord[];
  onPhotoSaved: (photo: PhotoRecord) => void;
  onChangeProject: () => void;
  onSharePhoto: (photo: PhotoRecord) => void;
}

type GuideOverlayMode = 'none' | 'grid' | 'level';

const QUICK_NOTES = [
  'Vista general',
  'Tablero / Conexión',
  'Medición verificada',
  'Anomalía detectada',
  'Trabajo finalizado',
];

const EMPTY_ANNOTATIONS: PhotoAnnotations = {
  arrows: [],
  calibration: null,
  measurements: [],
};

const ZOOM_PRESETS = [
  { value: 0.5, label: '0,5x' },
  { value: 1, label: '1x' },
  { value: 1.5, label: '1,5x' },
  { value: 2, label: '2x' },
  { value: 3, label: '3x' },
];

export const CameraCaptureView: React.FC<CameraCaptureViewProps> = ({
  project,
  settings,
  liveGps,
  directoryHandle,
  projectPhotos,
  onPhotoSaved,
  onChangeProject,
  onSharePhoto,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Camera Optical & Visual Adjustments
  const [zoom, setZoom] = useState<number>(1);
  const [isAutoZoom, setIsAutoZoom] = useState<boolean>(true);
  const [hardwareZoomRange, setHardwareZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [showToneControls, setShowToneControls] = useState<boolean>(false);
  const [guideMode, setGuideMode] = useState<GuideOverlayMode>('grid');
  const [flashEnabled, setFlashEnabled] = useState<boolean>(false);
  const [hardwareTorchSupported, setHardwareTorchSupported] = useState<boolean>(false);
  const [screenFlashPulse, setScreenFlashPulse] = useState<boolean>(false);
  const [tiltDeg, setTiltDeg] = useState<number | null>(null);

  // Post-capture Review + Annotations State
  const [pendingCapture, setPendingCapture] = useState<PendingCapture | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [annotations, setAnnotations] = useState<PhotoAnnotations>(EMPTY_ANNOTATIONS);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedToast, setLastSavedToast] = useState<{
    photo: PhotoRecord;
    doubleSaved: boolean;
  } | null>(null);
  const [previewTimestamp, setPreviewTimestamp] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setPreviewTimestamp(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (guideMode !== 'level' || typeof window === 'undefined') {
      setTiltDeg(null);
      return;
    }
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (typeof e.gamma === 'number') {
        const clamped = Math.max(-45, Math.min(45, Math.round(e.gamma * 10) / 10));
        setTiltDeg(clamped);
      }
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [guideMode]);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const applyTrackCapabilities = async (
    nextZoom: number,
    nextFlash: boolean
  ) => {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return;

    try {
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        zoom?: { min: number; max: number };
        torch?: boolean;
      };

      const advanced: Record<string, unknown>[] = [];
      if (caps.zoom) {
        const clampedHwZoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, nextZoom));
        advanced.push({ zoom: clampedHwZoom });
      }
      if (caps.torch) {
        advanced.push({ torch: nextFlash });
      }

      if (advanced.length > 0) {
        await track.applyConstraints({
          advanced: advanced as MediaTrackConstraintSet[],
        });
      }
    } catch {
      // Digital framing handles unsupported hardware constraints seamlessly
    }
  };

  const startCamera = async (mode: 'environment' | 'user') => {
    stopStream();
    setCameraState('starting');
    setCameraError(null);
    setHardwareTorchSupported(false);
    setHardwareZoomRange(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('error');
      setCameraError(
        'El navegador no permite cámara en vivo. Usá el botón inferior izquierdo para capturar fotos.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          zoom?: { min: number; max: number };
          torch?: boolean;
        };
        if (caps.zoom) {
          setHardwareZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
        }
        if (caps.torch) {
          setHardwareTorchSupported(true);
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraState('ready');
    } catch {
      setCameraState('error');
      setCameraError(
        'No se pudo acceder a la cámara en vivo. Podés habilitar permisos en Configuración o usar la cámara nativa.'
      );
    }
  };

  useEffect(() => {
    startCamera(facingMode);
    return () => stopStream();
  }, [facingMode]);

  useEffect(() => {
    if (cameraState === 'ready') {
      applyTrackCapabilities(zoom, flashEnabled);
    }
  }, [zoom, flashEnabled, cameraState]);

  const handleAutoZoom = async () => {
    setIsAutoZoom(true);
    setZoom(1);
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({
          advanced: [
            { focusMode: 'continuous', exposureMode: 'continuous' } as unknown as MediaTrackConstraintSet,
          ],
        });
      } catch {
        // Ignore if unsupported
      }
    }
  };

  const handleSelectZoom = (val: number) => {
    setIsAutoZoom(false);
    setZoom(val);
  };

  const cycleGuideMode = () => {
    setGuideMode((prev) =>
      prev === 'grid' ? 'level' : prev === 'level' ? 'none' : 'grid'
    );
  };

  const hasAnnotations =
    annotations.arrows.length > 0 || annotations.measurements.length > 0;

  const persistSinglePhoto = async (
    capture: PendingCapture,
    noteText: string,
    fileSuffix: string,
    indexOffset: number,
    variant: 'original' | 'annotated',
    ann?: PhotoAnnotations | null
  ): Promise<PhotoRecord> => {
    const result = await renderStampedPhoto({
      rawDataUrl: capture.rawDataUrl,
      projectName: project.name,
      jobNumber: project.jobNumber,
      technician: project.technician,
      note: noteText,
      capturedAt: capture.capturedAt,
      gps: capture.gps,
      settings,
      annotations: ann,
    });

    const d = new Date(capture.capturedAt);
    const timeTag = [
      String(d.getHours()).padStart(2, '0'),
      String(d.getMinutes()).padStart(2, '0'),
    ].join('');
    const idx = projectPhotos.length + 1 + indexOffset;
    const fileName = `PhotoLog_${project.dateKey}_${timeTag}_#${String(idx).padStart(
      2,
      '0'
    )}${fileSuffix}.jpg`;

    const photoRecord: PhotoRecord = {
      id: `ph_${capture.capturedAt}_${variant}_${Math.random().toString(36).slice(2, 6)}`,
      projectId: project.id,
      projectName: project.name,
      jobNumber: project.jobNumber,
      technician: project.technician,
      note: noteText.trim(),
      capturedAt: capture.capturedAt,
      dateKey: project.dateKey,
      folderPath: project.folderPath,
      fileName,
      gps: capture.gps,
      width: result.width,
      height: result.height,
      imageDataUrl: result.imageDataUrl,
      thumbnailDataUrl: result.thumbnailDataUrl,
      savedToDirectory: false,
      variant,
    };

    if (settings.autoSaveToDevice) {
      if (directoryHandle) {
        photoRecord.savedToDirectory = await savePhotoToLinkedDirectory(
          photoRecord,
          directoryHandle
        );
      }
      if (!photoRecord.savedToDirectory) {
        downloadPhotoToGallery(photoRecord);
      }
    }

    onPhotoSaved(photoRecord);
    return photoRecord;
  };

  const handleSaveStampedPhoto = async (
    capture: PendingCapture,
    noteText: string,
    ann: PhotoAnnotations
  ) => {
    setIsSaving(true);
    try {
      const doubleSave =
        ann.arrows.length > 0 || ann.measurements.length > 0;

      if (doubleSave) {
        await persistSinglePhoto(
          capture,
          noteText,
          '_original',
          0,
          'original',
          null
        );
        const annotatedRecord = await persistSinglePhoto(
          capture,
          noteText,
          '_indicaciones',
          1,
          'annotated',
          ann
        );
        setLastSavedToast({ photo: annotatedRecord, doubleSaved: true });
      } else {
        const singleRecord = await persistSinglePhoto(
          capture,
          noteText,
          '',
          0,
          'original',
          null
        );
        setLastSavedToast({ photo: singleRecord, doubleSaved: false });
      }

      setPendingCapture(null);
      setNoteInput('');
      setAnnotations(EMPTY_ANNOTATIONS);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCaptureFromLiveVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    if (flashEnabled && !hardwareTorchSupported) {
      setScreenFlashPulse(true);
      await new Promise((r) => setTimeout(r, 120));
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // For zoom <= 1 (including 0.5x wide), capture full sensor frame; for zoom > 1 apply digital crop if beyond hardware zoom
    const effectiveDigitalZoom =
      zoom <= 1
        ? 1
        : hardwareZoomRange
        ? Math.max(1, zoom / hardwareZoomRange.max)
        : zoom;

    const cropW = vw / effectiveDigitalZoom;
    const cropH = vh / effectiveDigitalZoom;
    const sx = (vw - cropW) / 2;
    const sy = (vh - cropH) / 2;

    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, vw, vh);
    ctx.filter = 'none';

    setScreenFlashPulse(false);

    const rawDataUrl = canvas.toDataURL('image/jpeg', 0.96);
    const capturedAt = Date.now();
    let gpsSnapshot =
      liveGps.source === 'gps' ? { ...liveGps } : await getCurrentWGS84Position(3500);
    if (!gpsSnapshot.address && gpsSnapshot.latitude !== null && gpsSnapshot.longitude !== null) {
      const resolvedAddr = await reverseGeocodeAddress(
        gpsSnapshot.latitude,
        gpsSnapshot.longitude,
        2200
      );
      if (resolvedAddr) {
        gpsSnapshot = { ...gpsSnapshot, address: resolvedAddr };
      }
    }

    const capture: PendingCapture = {
      rawDataUrl,
      width: vw,
      height: vh,
      capturedAt,
      gps: gpsSnapshot,
    };

    if (settings.askNoteOnCapture) {
      setNoteInput('');
      setAnnotations(EMPTY_ANNOTATIONS);
      setPendingCapture(capture);
    } else {
      await handleSaveStampedPhoto(capture, '', EMPTY_ANNOTATIONS);
    }
  };

  const handleNativeFileCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) return;
      const img = new Image();
      img.onload = async () => {
        const capturedAt = Date.now();
        let gpsSnapshot =
          liveGps.source === 'gps' ? { ...liveGps } : await getCurrentWGS84Position(3500);
        if (!gpsSnapshot.address && gpsSnapshot.latitude !== null && gpsSnapshot.longitude !== null) {
          const resolvedAddr = await reverseGeocodeAddress(
            gpsSnapshot.latitude,
            gpsSnapshot.longitude,
            2200
          );
          if (resolvedAddr) {
            gpsSnapshot = { ...gpsSnapshot, address: resolvedAddr };
          }
        }
        const capture: PendingCapture = {
          rawDataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          capturedAt,
          gps: gpsSnapshot,
        };
        if (settings.askNoteOnCapture) {
          setNoteInput('');
          setAnnotations(EMPTY_ANNOTATIONS);
          setPendingCapture(capture);
        } else {
          await handleSaveStampedPhoto(capture, '', EMPTY_ANNOTATIONS);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const stampCornerClasses = useMemo(() => {
    switch (settings.stampPosition) {
      case 'top-left':
        return 'top-3 left-16';
      case 'top-right':
        return 'top-3 right-3';
      case 'bottom-right':
        return 'bottom-3 right-3';
      case 'bottom-left':
      default:
        return 'bottom-3 left-16';
    }
  }, [settings.stampPosition]);

  const effectivePreviewScale =
    zoom <= 1
      ? 1
      : hardwareZoomRange
      ? Math.max(1, zoom / hardwareZoomRange.max)
      : zoom;

  const isLevel = tiltDeg !== null && Math.abs(tiltDeg) <= 1.5;

  return (
    <div className="mx-auto w-full max-w-4xl px-2 py-2 sm:px-6 sm:py-4">
      {/* Compact Active Project Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-[#141922]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="truncate font-mono">{project.folderPath}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
              {project.name}
            </h2>
            {project.jobNumber && (
              <span className="font-mono text-xs text-amber-600 dark:text-amber-400 shrink-0">
                · Nº {project.jobNumber}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onChangeProject}
          className="min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Cambiar Proyecto
        </button>
      </div>

      {/* Camera Viewfinder Frame — Nothing renders below the shutter bar */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-300 bg-black shadow-lg dark:border-slate-800">
        {/* Live Video Viewfinder */}
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-950 sm:aspect-[16/10]">
          {cameraState !== 'error' ? (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              style={{
                transform: `scale(${effectivePreviewScale})`,
                filter: `brightness(${brightness}%) contrast(${contrast}%)`,
              }}
              className={`h-full w-full transition-transform duration-150 ${
                zoom === 0.5 ? 'object-contain' : 'object-cover'
              }`}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-14 text-center">
              <Camera className="h-12 w-12 text-slate-500" />
              <p className="mt-3 max-w-md text-sm text-slate-300">{cameraError}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <ImagePlus className="h-4 w-4" />
                  Cámara nativa
                </button>
              </div>
            </div>
          )}

          {/* Left-Side Icon-Only Camera Controls (Flash, Framing/Level, Brightness/Contrast) */}
          <div className="absolute left-2.5 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setFlashEnabled((f) => !f)}
              aria-label={flashEnabled ? 'Desactivar flash' : 'Activar flash'}
              title={flashEnabled ? 'Flash activado' : 'Flash desactivado'}
              className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition ${
                flashEnabled
                  ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-md'
                  : 'border-white/25 bg-black/60 text-white hover:bg-black/80'
              }`}
            >
              {flashEnabled ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={cycleGuideMode}
              aria-label="Líneas de encuadre y nivelación"
              title={
                guideMode === 'grid'
                  ? 'Cuadrícula 3×3'
                  : guideMode === 'level'
                  ? 'Nivelación'
                  : 'Sin guías'
              }
              className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition ${
                guideMode !== 'none'
                  ? 'border-amber-400/80 bg-black/75 text-amber-400'
                  : 'border-white/25 bg-black/60 text-white hover:bg-black/80'
              }`}
            >
              {guideMode === 'level' ? (
                <Compass className="h-5 w-5" />
              ) : (
                <Grid3X3 className="h-5 w-5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowToneControls((s) => !s)}
              aria-label="Ajustar brillo y contraste"
              title="Brillo y Contraste"
              className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition ${
                showToneControls || brightness !== 100 || contrast !== 100
                  ? 'border-sky-400 bg-sky-500/85 text-slate-950'
                  : 'border-white/25 bg-black/60 text-white hover:bg-black/80'
              }`}
            >
              <SlidersHorizontal className="h-5 w-5" />
            </button>
          </div>

          {/* Floating Brightness & Contrast Sliders Popover next to left icons */}
          {showToneControls && (
            <div className="absolute left-16 top-1/2 z-20 w-56 -translate-y-1/2 rounded-2xl border border-slate-700 bg-[#0B0E14]/90 p-3.5 text-slate-100 backdrop-blur-md shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200">Brillo / Contraste</span>
                <button
                  type="button"
                  onClick={() => setShowToneControls(false)}
                  aria-label="Cerrar ajustes de brillo y contraste"
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>Brillo</span>
                  <span className="font-mono text-amber-400">{brightness}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-amber-500"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>Contraste</span>
                  <span className="font-mono text-amber-400">{contrast}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-amber-500"
                />
              </div>
              {(brightness !== 100 || contrast !== 100) && (
                <button
                  type="button"
                  onClick={() => {
                    setBrightness(100);
                    setContrast(100);
                  }}
                  className="w-full rounded-lg border border-slate-700 py-1 text-[11px] font-semibold text-sky-400 hover:bg-slate-800"
                >
                  Restablecer
                </button>
              )}
            </div>
          )}

          {/* Floating Toast Inside Viewfinder Top-Right (nothing below shutter) */}
          {lastSavedToast && (
            <div className="absolute right-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-[#0B0E14]/90 px-3 py-2 text-xs text-emerald-200 backdrop-blur-md shadow-lg">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{lastSavedToast.doubleSaved ? 'Doble guardada' : 'Foto guardada'}</span>
              <button
                type="button"
                onClick={() => onSharePhoto(lastSavedToast.photo)}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
              >
                <Share2 className="h-3 w-3" />
                Enviar
              </button>
              <button
                type="button"
                onClick={() => setLastSavedToast(null)}
                aria-label="Cerrar aviso"
                className="p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Screen Flash Illumination Pulse */}
          {screenFlashPulse && (
            <div className="pointer-events-none absolute inset-0 z-30 bg-white/95" />
          )}

          {/* Rule-of-Thirds Framing Grid */}
          {guideMode === 'grid' && (
            <div className="pointer-events-none absolute inset-0">
              <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/30" />
              <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/30" />
              <div className="absolute left-0 right-0 top-1/3 h-px bg-white/30" />
              <div className="absolute left-0 right-0 top-2/3 h-px bg-white/30" />
            </div>
          )}

          {/* Leveling Horizon & Crosshair Guide */}
          {guideMode === 'level' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative flex h-24 w-44 items-center justify-center">
                <div className="absolute left-0 right-0 h-px bg-white/40" />
                <div className="absolute top-4 bottom-4 w-px bg-white/40" />
                <div
                  style={{
                    transform: `rotate(${tiltDeg ?? 0}deg)`,
                  }}
                  className={`h-0.5 w-32 transition-transform duration-75 ${
                    isLevel ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
                  }`}
                />
                {tiltDeg !== null && (
                  <span
                    className={`absolute -bottom-5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] ${
                      isLevel ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {tiltDeg > 0 ? `+${tiltDeg}°` : `${tiltDeg}°`}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Live Stamp Overlay Preview */}
          <div
            style={{ opacity: settings.stampOpacity }}
            className={`pointer-events-none absolute max-w-[74%] sm:max-w-[56%] rounded-xl border border-amber-500/80 bg-[#0B0E14] px-3 py-2 text-[11px] leading-snug text-slate-100 shadow-lg ${stampCornerClasses}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-bold text-amber-400 truncate">
                {project.name}
                {project.jobNumber ? ` · Nº ${project.jobNumber}` : ''}
              </span>
              {settings.logoDataUrl && (
                <img
                  src={settings.logoDataUrl}
                  alt="Logo"
                  referrerPolicy="no-referrer"
                  className="h-5 w-auto shrink-0 rounded object-contain"
                />
              )}
            </div>
            <div className="text-slate-200">
              Técnico: {project.technician || 'No especificado'}
            </div>
            <div className="text-slate-300">{formatDateTimeEs(previewTimestamp)}</div>
            <div className="font-mono text-[10px] text-amber-200">
              {formatWGS84Coords(liveGps)}
            </div>
            {liveGps.address && (
              <div className="text-[10px] text-slate-200">{liveGps.address}</div>
            )}
          </div>
        </div>

        {/* Non-Slider Discrete Zoom Selector (Auto + 0,5x + 1x + 1,5x + 2x + 3x) */}
        <div className="flex items-center justify-center gap-1.5 border-t border-slate-800 bg-[#10151E] px-3 py-2">
          <button
            type="button"
            onClick={handleAutoZoom}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold transition ${
              isAutoZoom
                ? 'bg-amber-500 text-slate-950'
                : 'border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            Auto
          </button>
          {ZOOM_PRESETS.map((preset) => {
            const active = !isAutoZoom && zoom === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => handleSelectZoom(preset.value)}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Camera Thumb-Zone Shutter Bar (Bottom edge of camera view) */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-[#0E131B] px-4 py-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-amber-400 transition hover:bg-slate-800"
            aria-label="Usar cámara nativa o cargar imagen"
            title="Cámara nativa o cargar imagen"
          >
            <ImagePlus className="h-5 w-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleNativeFileCapture}
            className="hidden"
          />

          <button
            type="button"
            disabled={cameraState !== 'ready' || isSaving}
            onClick={handleCaptureFromLiveVideo}
            aria-label="Sacar foto"
            className="group relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-amber-500 bg-white/10 p-1 transition active:scale-95 disabled:opacity-40"
          >
            <span className="flex h-full w-full items-center justify-center rounded-full bg-amber-500 text-slate-950 transition group-hover:bg-amber-400">
              <Camera className="h-7 w-7" />
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition hover:bg-slate-800"
            aria-label="Cambiar cámara frontal / trasera"
            title="Cambiar cámara"
          >
            <SwitchCamera className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Post-Capture Review + Note + Optional Arrow & Measurement Modal */}
      {pendingCapture && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="flex max-h-[96vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#141922] sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Revisar, Anotar e Indicar
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {hasAnnotations
                    ? 'Se guardarán 2 fotos: la original y una con las indicaciones/mediciones.'
                    : 'Agregá una nota o utilizá las herramientas opcionales de flecha y medición.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingCapture(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Descartar foto"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 space-y-4 sm:p-5">
              <PhotoAnnotatorCanvas
                imageSrc={pendingCapture.rawDataUrl}
                imageWidth={pendingCapture.width}
                imageHeight={pendingCapture.height}
                annotations={annotations}
                onChange={setAnnotations}
                stampOverlay={
                  <div
                    style={{ opacity: settings.stampOpacity }}
                    className={`pointer-events-none absolute max-w-[78%] rounded-lg border border-amber-500/80 bg-[#0B0E14] px-2.5 py-1.5 text-[10px] leading-snug text-slate-100 ${
                      settings.stampPosition === 'top-left'
                        ? 'top-3 left-3'
                        : settings.stampPosition === 'top-right'
                        ? 'top-3 right-3'
                        : settings.stampPosition === 'bottom-right'
                        ? 'bottom-3 right-3'
                        : 'bottom-3 left-3'
                    }`}
                  >
                    <div className="font-bold text-amber-400">
                      {project.name}
                      {project.jobNumber ? ` · Nº ${project.jobNumber}` : ''}
                    </div>
                    <div>Técnico: {project.technician || 'No especificado'}</div>
                    <div>{formatDateTimeEs(pendingCapture.capturedAt)}</div>
                    <div className="font-mono text-amber-200">
                      {formatWGS84Coords(pendingCapture.gps)}
                    </div>
                    {pendingCapture.gps.address && (
                      <div className="text-slate-200">{pendingCapture.gps.address}</div>
                    )}
                    {noteInput.trim() && (
                      <div className="mt-1 border-t border-white/20 pt-1 text-white">
                        Nota: {noteInput.trim()}
                      </div>
                    )}
                  </div>
                }
              />

              <div>
                <label
                  htmlFor="capture-note-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Nota de texto (opcional, se estampa en el cuadro)
                </label>
                <textarea
                  id="capture-note-input"
                  rows={2}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Describí el punto relevado..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_NOTES.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setNoteInput((prev) =>
                          prev.trim() ? `${prev.trim()} · ${preset}` : preset
                        )
                      }
                      className="min-h-[30px] rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E131B]">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPendingCapture(null)}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-4 w-4" />
                Retomar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() =>
                  handleSaveStampedPhoto(pendingCapture, noteInput, annotations)
                }
                className="flex min-h-[46px] flex-[2] items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {isSaving
                  ? 'Guardando...'
                  : hasAnnotations
                  ? 'Guardar Doble (Original + Indicaciones)'
                  : 'Estampar y Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
