import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckSquare,
  Download,
  FileText,
  FolderArchive,
  FolderOpen,
  MapPin,
  Share2,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { PhotoRecord, ProjectRecord } from '../types/photolog';
import { downloadPhotoToGallery } from '../utils/deviceSave';
import { exportPhotosAsZip } from '../utils/exporters';
import { formatDateTimeEs, formatWGS84Coords } from '../utils/gps';

interface GalleryViewProps {
  projects: ProjectRecord[];
  photos: PhotoRecord[];
  activeProjectId: string | null;
  onSelectProjectForCamera: (project: ProjectRecord) => void;
  onOpenReportForProject: (project: ProjectRecord) => void;
  onDeletePhoto: (photoId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onSharePhotos: (photos: PhotoRecord[], mode: 'photos' | 'zip', projectName: string, dateKey: string) => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  projects,
  photos,
  activeProjectId,
  onSelectProjectForCamera,
  onOpenReportForProject,
  onDeletePhoto,
  onDeleteProject,
  onSharePhotos,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    activeProjectId || (projects[0]?.id ?? null)
  );
  const [checkedPhotoIds, setCheckedPhotoIds] = useState<Set<string>>(new Set());
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoRecord | null>(null);
  const [zipStatus, setZipStatus] = useState<string | null>(null);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  const photosByProject = useMemo(() => {
    const map: Record<string, PhotoRecord[]> = {};
    for (const ph of photos) {
      if (!map[ph.projectId]) map[ph.projectId] = [];
      map[ph.projectId].push(ph);
    }
    return map;
  }, [photos]);

  // Group project folders by dateKey for clean automatic folder organization
  const projectsByDate = useMemo(() => {
    const groups: { dateKey: string; items: ProjectRecord[] }[] = [];
    const byDate = new Map<string, ProjectRecord[]>();
    for (const p of projects) {
      const existing = byDate.get(p.dateKey) || [];
      existing.push(p);
      byDate.set(p.dateKey, existing);
    }
    for (const [dateKey, items] of byDate.entries()) {
      groups.push({ dateKey, items });
    }
    groups.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return groups;
  }, [projects]);

  const currentProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const currentPhotos = useMemo(
    () => (currentProject ? photosByProject[currentProject.id] || [] : []),
    [currentProject, photosByProject]
  );

  const selectedPhotos = useMemo(
    () => currentPhotos.filter((p) => checkedPhotoIds.has(p.id)),
    [currentPhotos, checkedPhotoIds]
  );

  const allSelected =
    currentPhotos.length > 0 && selectedPhotos.length === currentPhotos.length;

  const togglePhotoCheck = (photoId: string) => {
    setCheckedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const toggleSelectAllProject = () => {
    if (allSelected) {
      setCheckedPhotoIds(new Set());
    } else {
      setCheckedPhotoIds(new Set(currentPhotos.map((p) => p.id)));
    }
  };

  const handleDownloadZip = async () => {
    if (!currentProject) return;
    const target = selectedPhotos.length > 0 ? selectedPhotos : currentPhotos;
    if (target.length === 0) return;
    const fileName = await exportPhotosAsZip(
      target,
      currentProject.name,
      currentProject.dateKey
    );
    setZipStatus(`Paquete ZIP generado: ${fileName}`);
    setTimeout(() => setZipStatus(null), 5000);
  };

  if (projects.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-[#141922]">
          <FolderOpen className="mx-auto h-10 w-10 text-amber-500" />
          <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
            Galería de PhotoLog vacía
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Las fotos que captures se organizarán automáticamente por fecha y nombre del proyecto en carpetas dentro de Imágenes/PhotoLog.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-7">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Folders Sidebar / Top List */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141922]">
            <div className="mb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Carpetas Automáticas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Imágenes/PhotoLog/Fecha_Proyecto
              </p>
            </div>

            <div className="space-y-4">
              {projectsByDate.map((group) => (
                <div key={group.dateKey}>
                  <p className="mb-1.5 px-1 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {group.dateKey}
                  </p>
                  <div className="space-y-1.5">
                    {group.items.map((proj) => {
                      const count = (photosByProject[proj.id] || []).length;
                      const isActive = currentProject?.id === proj.id;
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => {
                            setSelectedProjectId(proj.id);
                            setCheckedPhotoIds(new Set());
                          }}
                          className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                            isActive
                              ? 'border-amber-500 bg-amber-500/10 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FolderOpen
                              className={`h-5 w-5 shrink-0 ${
                                isActive ? 'text-amber-500' : 'text-slate-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">{proj.name}</p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {count} foto{count === 1 ? '' : 's'}
                                {proj.jobNumber ? ` · Nº ${proj.jobNumber}` : ''}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Project Photos & Export Area */}
        <section className="lg:col-span-8">
          {currentProject && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141922] sm:p-6">
              {/* Project Folder Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs text-amber-600 dark:text-amber-400">
                    {currentProject.folderPath}
                  </p>
                  <h1 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-slate-100">
                    {currentProject.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {currentProject.dateKey} · Técnico: {currentProject.technician || 'No especificado'}
                    {currentProject.jobNumber ? ` · Nº Trabajo: ${currentProject.jobNumber}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectProjectForCamera(currentProject)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4" />
                    Sacar más fotos
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReportForProject(currentProject)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <FileText className="h-4 w-4 text-amber-500" />
                    Informe PDF / Word
                  </button>
                  {confirmDeleteProjectId === currentProject.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteProject(currentProject.id);
                          setConfirmDeleteProjectId(null);
                        }}
                        className="min-h-[40px] rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                      >
                        Confirmar borrado
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProjectId(null)}
                        className="min-h-[40px] rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProjectId(currentProject.id)}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-300 text-slate-500 hover:border-red-500/50 hover:text-red-500 dark:border-slate-700 dark:text-slate-400"
                      title="Eliminar proyecto"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Bulk Selection (Tic) & ZIP Export Toolbar */}
              {currentPhotos.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0E14]">
                  <button
                    type="button"
                    onClick={toggleSelectAllProject}
                    className="flex min-h-[40px] items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-5 w-5 text-amber-500" />
                    ) : (
                      <Square className="h-5 w-5 text-slate-400" />
                    )}
                    <span>
                      {allSelected
                        ? `Deseleccionar todas (${currentPhotos.length})`
                        : `Seleccionar todas las fotos (${currentPhotos.length})`}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadZip}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <FolderArchive className="h-4 w-4 text-amber-500" />
                      <span>
                        Exportar ZIP ({selectedPhotos.length > 0 ? selectedPhotos.length : currentPhotos.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSharePhotos(
                          selectedPhotos.length > 0 ? selectedPhotos : currentPhotos,
                          'zip',
                          currentProject.name,
                          currentProject.dateKey
                        )
                      }
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 whitespace-nowrap"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>Enviar ZIP (WhatsApp / Correo / Drive)</span>
                    </button>
                  </div>
                </div>
              )}

              {zipStatus && (
                <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {zipStatus}
                </div>
              )}

              {/* Photo Grid */}
              {currentPhotos.length === 0 ? (
                <div className="py-12 text-center">
                  <Camera className="mx-auto h-9 w-9 text-slate-400" />
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                    Este proyecto todavía no tiene fotos. Tocá "Sacar más fotos" para comenzar.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {currentPhotos.map((photo, index) => {
                    const isChecked = checkedPhotoIds.has(photo.id);
                    return (
                      <div
                        key={photo.id}
                        className={`group overflow-hidden rounded-xl border transition ${
                          isChecked
                            ? 'border-amber-500 ring-2 ring-amber-500/25'
                            : 'border-slate-200 dark:border-slate-800'
                        } bg-slate-50 dark:bg-[#0B0E14]`}
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                          <img
                            src={photo.thumbnailDataUrl}
                            alt={photo.note || `Foto ${index + 1}`}
                            referrerPolicy="no-referrer"
                            onClick={() => setLightboxPhoto(photo)}
                            className="h-full w-full cursor-pointer object-cover transition duration-200 group-hover:scale-[1.02]"
                          />

                          {/* Tic Checkbox in Top Left */}
                          <button
                            type="button"
                            onClick={() => togglePhotoCheck(photo.id)}
                            aria-label={isChecked ? 'Deseleccionar foto' : 'Seleccionar foto'}
                            className={`absolute top-2.5 left-2.5 flex h-8 w-8 items-center justify-center rounded-lg border shadow-md transition ${
                              isChecked
                                ? 'border-amber-400 bg-amber-500 text-slate-950'
                                : 'border-white/50 bg-black/60 text-white hover:bg-black/80'
                            }`}
                          >
                            {isChecked ? <Check className="h-4 w-4 stroke-[3]" /> : null}
                          </button>

                          <div className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[11px] text-white">
                            #{index + 1}
                            {photo.variant === 'annotated' ? ' · Indicaciones' : ''}
                          </div>
                        </div>

                        <div className="p-3">
                          <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatDateTimeEs(photo.capturedAt)}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-amber-600 dark:text-amber-400">
                            {formatWGS84Coords(photo.gps)}
                          </p>
                          <p className="mt-1 line-clamp-2 min-h-[2rem] text-xs text-slate-800 dark:text-slate-200">
                            {photo.note || 'Sin nota registrada'}
                          </p>

                          <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() =>
                                onSharePhotos(
                                  [photo],
                                  'photos',
                                  photo.projectName,
                                  photo.dateKey
                                )
                              }
                              className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Share2 className="h-3.5 w-3.5 text-amber-500" />
                              Enviar
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadPhotoToGallery(photo)}
                              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-200/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              title="Guardar en galería del dispositivo"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePhoto(photo.id)}
                              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:border-red-500/40 hover:text-red-500 dark:border-slate-700 dark:text-slate-400"
                              title="Eliminar foto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Full-Resolution Photo Lightbox */}
      {lightboxPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-6">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0E131B] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs text-amber-400">
                  {lightboxPhoto.fileName}
                </p>
                <p className="truncate text-xs text-slate-400">
                  {lightboxPhoto.projectName} · {formatDateTimeEs(lightboxPhoto.capturedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-black p-2 flex items-center justify-center">
              <img
                src={lightboxPhoto.imageDataUrl}
                alt={lightboxPhoto.note || lightboxPhoto.fileName}
                referrerPolicy="no-referrer"
                className="max-h-[68vh] w-auto object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3">
              <div className="text-xs space-y-0.5">
                <div className="flex items-center gap-1.5 font-mono text-amber-300">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{formatWGS84Coords(lightboxPhoto.gps)}</span>
                </div>
                {lightboxPhoto.note && (
                  <p className="text-slate-300">Nota: {lightboxPhoto.note}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPhotoToGallery(lightboxPhoto)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <Download className="h-4 w-4" />
                  Guardar en Galería
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSharePhotos(
                      [lightboxPhoto],
                      'photos',
                      lightboxPhoto.projectName,
                      lightboxPhoto.dateKey
                    );
                    setLightboxPhoto(null);
                  }}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Share2 className="h-4 w-4" />
                  Enviar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
