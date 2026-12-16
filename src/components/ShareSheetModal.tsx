import React, { useMemo, useState } from 'react';
import {
  Download,
  HardDrive,
  Mail,
  MessageCircle,
  Share2,
  X,
  CheckCircle2,
  FolderArchive,
} from 'lucide-react';
import { PhotoRecord } from '../types/photolog';
import {
  buildTechnicalShareSummary,
  canUseNativeFileShare,
  createPhotosZipBlob,
  getFilesForSharing,
  shareFilesWithNativeSheet,
} from '../utils/exporters';
import { downloadPhotoToGallery, triggerBlobDownload } from '../utils/deviceSave';

interface ShareSheetModalProps {
  photos: PhotoRecord[];
  mode: 'photos' | 'zip';
  projectName: string;
  dateKey: string;
  onClose: () => void;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({
  photos,
  mode,
  projectName,
  dateKey,
  onClose,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const summaryText = useMemo(() => buildTechnicalShareSummary(photos), [photos]);

  const mailtoHref = useMemo(() => {
    const subject = encodeURIComponent(
      `PhotoLog · ${projectName} (${dateKey})`
    );
    const body = encodeURIComponent(summaryText);
    return `mailto:?subject=${subject}&body=${body}`;
  }, [projectName, dateKey, summaryText]);

  const whatsappHref = useMemo(() => {
    return `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
  }, [summaryText]);

  const prepareFiles = async (): Promise<File[]> => {
    if (mode === 'zip' || photos.length > 5) {
      const { blob, fileName } = await createPhotosZipBlob(photos, projectName, dateKey);
      return [new File([blob], fileName, { type: 'application/zip' })];
    }
    return getFilesForSharing(photos);
  };

  const downloadPrepared = async () => {
    if (mode === 'zip' || photos.length > 1) {
      const { blob, fileName } = await createPhotosZipBlob(photos, projectName, dateKey);
      triggerBlobDownload(blob, fileName);
      return fileName;
    }
    downloadPhotoToGallery(photos[0]);
    return photos[0].fileName;
  };

  const handleNativeShare = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const files = await prepareFiles();
      const result = await shareFilesWithNativeSheet(
        files,
        `PhotoLog · ${projectName}`,
        summaryText
      );
      if (result === 'shared') {
        setStatusMessage('Compartido correctamente desde el selector del sistema.');
      } else if (result === 'unsupported') {
        const savedName = await downloadPrepared();
        setStatusMessage(
          `Tu navegador descargó "${savedName}". Podés adjuntarlo directamente en WhatsApp, Correo o Drive.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleChannelShare = async (channel: 'whatsapp' | 'email' | 'drive') => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const files = await prepareFiles();
      if (canUseNativeFileShare(files)) {
        const res = await shareFilesWithNativeSheet(
          files,
          `PhotoLog · ${projectName}`,
          summaryText
        );
        if (res === 'shared') {
          setStatusMessage('Archivo enviado mediante la hoja de compartir del dispositivo.');
          setBusy(false);
          return;
        }
        if (res === 'cancelled') {
          setBusy(false);
          return;
        }
      }

      // Desktop / browser fallback: download file so user has it ready and present direct action feedback
      const savedName = await downloadPrepared();
      if (channel === 'whatsapp') {
        setStatusMessage(
          `Descargado "${savedName}". Tocá "Abrir WhatsApp" abajo para enviar los datos y adjuntar el archivo.`
        );
      } else if (channel === 'email') {
        setStatusMessage(
          `Descargado "${savedName}". Tocá "Abrir Correo" abajo para redactar el email y adjuntar el archivo.`
        );
      } else {
        setStatusMessage(
          `Descargado "${savedName}". Tocá "Abrir Google Drive" abajo para subirlo a tu carpeta en Drive.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#141922] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {mode === 'zip' ? 'Enviar Paquete ZIP' : 'Enviar o Guardar Fotos'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {projectName} · {photos.length} foto{photos.length === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {/* Primary Native Share Sheet button */}
          <button
            type="button"
            disabled={busy}
            onClick={handleNativeShare}
            className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            <span>Compartir archivo desde el dispositivo</span>
          </button>

          {/* 3 Explicit Channels Requested: WhatsApp, Correo, Drive */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChannelShare('whatsapp')}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 dark:border-slate-800 dark:bg-[#0B0E14] dark:text-slate-200"
            >
              <MessageCircle className="h-5 w-5 text-emerald-500" />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleChannelShare('email')}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 transition hover:border-sky-500/50 hover:bg-sky-500/10 dark:border-slate-800 dark:bg-[#0B0E14] dark:text-slate-200"
            >
              <Mail className="h-5 w-5 text-sky-500" />
              <span>Correo</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleChannelShare('drive')}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 transition hover:border-amber-500/50 hover:bg-amber-500/10 dark:border-slate-800 dark:bg-[#0B0E14] dark:text-slate-200"
            >
              <HardDrive className="h-5 w-5 text-amber-500" />
              <span>Drive</span>
            </button>
          </div>

          {/* Direct Links for Desktop Convenience */}
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Abrir WhatsApp
            </a>
            <a
              href={mailtoHref}
              className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Abrir Correo
            </a>
            <a
              href="https://drive.google.com/drive/my-drive"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Abrir Google Drive
            </a>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const savedName = await downloadPrepared();
              setStatusMessage(`Guardado en dispositivo: ${savedName}`);
              setBusy(false);
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {mode === 'zip' || photos.length > 1 ? (
              <FolderArchive className="h-4 w-4 text-amber-500" />
            ) : (
              <Download className="h-4 w-4 text-amber-500" />
            )}
            <span>
              {mode === 'zip' || photos.length > 1
                ? 'Descargar paquete ZIP'
                : 'Guardar foto en Galería / Descargas'}
            </span>
          </button>

          {statusMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
