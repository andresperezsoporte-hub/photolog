import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FolderOpen,
  Image as ImageIcon,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { AppSettings, ImageQuality, StampPosition } from '../types/photolog';
import { getCurrentWGS84Position } from '../utils/gps';
import { isFileSystemAccessSupported } from '../utils/deviceSave';

interface SettingsModalProps {
  settings: AppSettings;
  directoryHandle: FileSystemDirectoryHandle | null;
  onUpdateSettings: (next: AppSettings) => void;
  onDirectoryLinked: (handle: FileSystemDirectoryHandle | null) => void;
  onClose: () => void;
}

type PermissionLabel = 'granted' | 'denied' | 'prompt' | 'unknown';

const POSITION_OPTIONS: { value: StampPosition; label: string }[] = [
  { value: 'top-left', label: 'Superior Izquierda' },
  { value: 'top-right', label: 'Superior Derecha' },
  { value: 'bottom-left', label: 'Inferior Izquierda' },
  { value: 'bottom-right', label: 'Inferior Derecha' },
];

const QUALITY_OPTIONS: { value: ImageQuality; label: string; detail: string }[] = [
  { value: 'high', label: 'Alta (Máxima)', detail: 'Hasta 2560 px · JPEG 94%' },
  { value: 'medium', label: 'Media (Equilibrada)', detail: 'Hasta 1920 px · JPEG 84%' },
  { value: 'standard', label: 'Estándar (Ligera)', detail: 'Hasta 1280 px · JPEG 72%' },
];

function permissionStatusText(state: PermissionLabel): string {
  switch (state) {
    case 'granted':
      return 'Permitido';
    case 'denied':
      return 'Bloqueado en navegador';
    case 'prompt':
      return 'Pendiente de solicitar';
    default:
      return 'Sin verificar';
  }
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  directoryHandle,
  onUpdateSettings,
  onDirectoryLinked,
  onClose,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [camPerm, setCamPerm] = useState<PermissionLabel>('unknown');
  const [geoPerm, setGeoPerm] = useState<PermissionLabel>('unknown');
  const [permFeedback, setPermFeedback] = useState<string | null>(null);

  const checkPermissions = async () => {
    if (!navigator.permissions || !navigator.permissions.query) return;
    try {
      const cam = await navigator.permissions.query({
        name: 'camera' as PermissionName,
      });
      setCamPerm(cam.state as PermissionLabel);
    } catch {
      setCamPerm('unknown');
    }
    try {
      const geo = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      setGeoPerm(geo.state as PermissionLabel);
    } catch {
      setGeoPerm('unknown');
    }
  };

  useEffect(() => {
    checkPermissions();
  }, []);

  const requestCameraPermission = async () => {
    setPermFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      setCamPerm('granted');
      setPermFeedback('Permiso de cámara concedido correctamente.');
    } catch {
      setCamPerm('denied');
      setPermFeedback('No se obtuvo acceso a la cámara. Verificá la configuración del navegador.');
    }
  };

  const requestGeoPermission = async () => {
    setPermFeedback(null);
    const pos = await getCurrentWGS84Position(6000);
    if (pos.source === 'gps') {
      setGeoPerm('granted');
      setPermFeedback(
        `GPS WGS 84 activo (${pos.latitude?.toFixed(5)}, ${pos.longitude?.toFixed(5)}).`
      );
    } else {
      await checkPermissions();
      setPermFeedback('No se pudo obtener ubicación GPS. Verificá los permisos de ubicación.');
    }
  };

  const handleLinkDirectory = async () => {
    setPermFeedback(null);
    if (!isFileSystemAccessSupported()) {
      setPermFeedback(
        'Tu navegador guardará automáticamente las fotos mediante descarga directa en la carpeta Descargas / Galería.'
      );
      return;
    }
    try {
      // @ts-expect-error File System Access API
      const handle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
        mode: 'readwrite',
        startIn: 'pictures',
      });
      onDirectoryLinked(handle);
      setPermFeedback(
        `Carpeta "${handle.name}" vinculada. Se creará PhotoLog/Fecha_Proyecto automáticamente.`
      );
    } catch {
      // User cancelled picker
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl) {
        onUpdateSettings({ ...settings, logoDataUrl: dataUrl });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#141922] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Configuración de PhotoLog
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Técnico, permisos, calidad de captura, apariencia y diseño del cuadro estampado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Cerrar configuración"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* 0. Persistent Technician Name */}
          <section className="space-y-2.5">
            <label
              htmlFor="settings-technician-input"
              className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              <User className="h-4 w-4 text-amber-500" />
              <span>Técnico Responsable</span>
            </label>
            <input
              id="settings-technician-input"
              type="text"
              value={settings.defaultTechnician}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultTechnician: e.target.value })
              }
              placeholder="Nombre del técnico"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Queda guardado para todos los relevamientos, estampados en fotos e informes posteriores.
            </p>
          </section>

          {/* 1. Theme (Dark Default) */}
          <section className="space-y-2.5 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Apariencia y Tema
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                  settings.theme === 'dark'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Tema Oscuro</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                  settings.theme === 'light'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-600'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Tema Claro</span>
              </button>
            </div>
          </section>

          {/* 2. Necessary App Permissions */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Permisos necesarios de la app
              </h3>
            </div>

            <div className="space-y-2.5">
              {/* Camera Permission */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0E14]">
                <div className="flex items-center gap-3 min-w-0">
                  <Camera className="h-4 w-4 shrink-0 text-amber-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Cámara
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Estado: {permissionStatusText(camPerm)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestCameraPermission}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {camPerm === 'granted' ? 'Verificado' : 'Solicitar'}
                </button>
              </div>

              {/* Geolocation Permission */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0E14]">
                <div className="flex items-center gap-3 min-w-0">
                  <MapPin className="h-4 w-4 shrink-0 text-amber-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Ubicación GPS (WGS 84)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Estado: {permissionStatusText(geoPerm)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestGeoPermission}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {geoPerm === 'granted' ? 'Actualizar GPS' : 'Solicitar'}
                </button>
              </div>

              {/* Storage / Gallery Folder Permission */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0E14]">
                <div className="flex items-center gap-3 min-w-0">
                  <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Carpeta Imágenes / PhotoLog
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {directoryHandle
                        ? `Vinculada: ${directoryHandle.name}/PhotoLog`
                        : 'Guardado automático en galería/descargas del dispositivo'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {directoryHandle && (
                    <button
                      type="button"
                      onClick={() => onDirectoryLinked(null)}
                      className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 hover:text-red-500 dark:border-slate-700 dark:text-slate-400"
                    >
                      Desvincular
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLinkDirectory}
                    className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {directoryHandle ? 'Cambiar' : 'Elegir carpeta'}
                  </button>
                </div>
              </div>
            </div>

            {permFeedback && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>{permFeedback}</span>
              </div>
            )}
          </section>

          {/* 3. Image Quality */}
          <section className="space-y-2.5 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Calidad de Imagen
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {QUALITY_OPTIONS.map((opt) => {
                const active = settings.imageQuality === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, imageQuality: opt.value })
                    }
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p
                      className={`text-xs font-bold ${
                        active
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {opt.detail}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Stamp Position & Transparency */}
          <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Ubicación y Transparencia del Cuadro de Información
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              {POSITION_OPTIONS.map((pos) => {
                const active = settings.stampPosition === pos.value;
                return (
                  <button
                    key={pos.value}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, stampPosition: pos.value })
                    }
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {pos.label}
                  </button>
                );
              })}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Opacidad del cuadro (Transparencia)
                </span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {Math.round(settings.stampOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={95}
                step={1}
                value={Math.round(settings.stampOpacity * 100)}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    stampOpacity: Number(e.target.value) / 100,
                  })
                }
                className="h-2 w-full cursor-pointer accent-amber-500"
              />
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>Más transparente (25%)</span>
                <span>Más sólido (95%)</span>
              </div>
            </div>
          </section>

          {/* 5. Logo Upload */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Logo de Empresa / Técnico
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Se estampará dentro del cuadro de información de cada foto y en la cabecera de los informes PDF y Word.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {settings.logoDataUrl ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#0B0E14]">
                  <img
                    src={settings.logoDataUrl}
                    alt="Logo cargado"
                    referrerPolicy="no-referrer"
                    className="h-10 w-auto max-w-[120px] rounded object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, logoDataUrl: null })}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Quitar
                  </button>
                </div>
              ) : (
                <div className="flex h-14 items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <ImageIcon className="h-4 w-4" />
                  <span>Sin logo cargado</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-4 w-4 text-amber-500" />
                <span>{settings.logoDataUrl ? 'Cambiar logo' : 'Cargar logo'}</span>
              </button>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </div>
          </section>

          {/* 6. Capture Mode & Auto Save */}
          <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="space-y-2">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Modo de captura
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, askNoteOnCapture: true })
                  }
                  className={`min-h-[46px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    settings.askNoteOnCapture
                      ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Preguntar nota e indicaciones
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, askNoteOnCapture: false })
                  }
                  className={`min-h-[46px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    !settings.askNoteOnCapture
                      ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Captura directa
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Guardar automáticamente en el dispositivo al capturar
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Guarda cada foto estampada en la carpeta vinculada o descarga directa a la galería.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoSaveToDevice}
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    autoSaveToDevice: !settings.autoSaveToDevice,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  settings.autoSaveToDevice
                    ? 'bg-amber-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    settings.autoSaveToDevice ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E131B]">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
