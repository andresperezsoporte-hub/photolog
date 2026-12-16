import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  FolderOpen,
  FileText,
  MapPin,
  ChevronRight,
  MessageSquarePlus,
  Briefcase,
} from 'lucide-react';
import { AppSettings, GeoLocationData, ProjectRecord } from '../types/photolog';
import { formatDateTimeEs, formatWGS84Coords } from '../utils/gps';
import { buildProjectFolderPath, getDateKey } from '../utils/storage';

interface ProjectSetupViewProps {
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  settings: AppSettings;
  liveGps: GeoLocationData;
  photoCountsByProject: Record<string, number>;
  onStartProject: (data: {
    name: string;
    jobNumber: string;
    askNoteOnCapture: boolean;
  }) => void;
  onSelectExistingProject: (project: ProjectRecord) => void;
  onOpenGallery: () => void;
}

export const ProjectSetupView: React.FC<ProjectSetupViewProps> = ({
  projects,
  activeProject,
  settings,
  liveGps,
  photoCountsByProject,
  onStartProject,
  onSelectExistingProject,
  onOpenGallery,
}) => {
  const [projectName, setProjectName] = useState(activeProject?.name ?? '');
  const [jobNumber, setJobNumber] = useState(activeProject?.jobNumber ?? '');
  const [askNoteOnCapture, setAskNoteOnCapture] = useState(settings.askNoteOnCapture);

  useEffect(() => {
    setAskNoteOnCapture(settings.askNoteOnCapture);
  }, [settings.askNoteOnCapture]);

  const todayKey = useMemo(() => getDateKey(), []);
  const previewFolderPath = useMemo(() => {
    const label = projectName.trim() || formatDateTimeEs(Date.now());
    return buildProjectFolderPath(todayKey, label, settings.baseFolderLabel);
  }, [projectName, todayKey, settings.baseFolderLabel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName = projectName.trim() || formatDateTimeEs(Date.now());
    onStartProject({
      name: resolvedName,
      jobNumber: jobNumber.trim(),
      askNoteOnCapture,
    });
  };

  const recentProjects = projects.slice(0, 5);

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pt-2 pb-6 sm:px-6 sm:pt-4">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Top-Anchored Compact Entry Box so soft keyboard never hides inputs or CTA */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#141922] sm:p-5">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="project-name"
                  className="mb-1 block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Nombre del Proyecto
                </label>
                <input
                  id="project-name"
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Opcional (fecha y hora)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-amber-500 dark:focus:bg-[#0B0E14]"
                />
              </div>

              <div>
                <label
                  htmlFor="job-number"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                  Número de Trabajo <span className="font-normal text-slate-500">(Opcional)</span>
                </label>
                <input
                  id="job-number"
                  type="text"
                  value={jobNumber}
                  onChange={(e) => setJobNumber(e.target.value)}
                  placeholder="Ej. OT-2026-041"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Compact Note Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0E14]">
              <div className="flex items-center gap-2.5 min-w-0">
                <MessageSquarePlus className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Agregar nota de texto a cada imagen
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={askNoteOnCapture}
                onClick={() => setAskNoteOnCapture((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  askNoteOnCapture ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    askNoteOnCapture ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Primary CTA placed immediately below inputs so keyboard stays clear */}
            <button
              type="submit"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:text-base"
            >
              <Camera className="h-5 w-5" />
              <span>Iniciar relevamiento</span>
            </button>

            {/* Automatic Folder & Live GPS Summary below CTA */}
            <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0E14]/70 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="font-medium text-slate-700 dark:text-slate-300">Carpeta:</span>
                <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                  {previewFolderPath}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="font-medium text-slate-700 dark:text-slate-300">GPS:</span>
                <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                  {formatWGS84Coords(liveGps)}
                </span>
              </div>
            </div>
          </form>
        </section>

        {/* Right Column: Stamp Preview & Recent Projects */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#141922] sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Vista previa del cuadro estampado
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Opacidad {Math.round(settings.stampOpacity * 100)}%
              </span>
            </div>

            <div className="relative h-44 w-full overflow-hidden rounded-xl border border-slate-300 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 dark:border-slate-700">
              <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]" />
              <div
                style={{ opacity: settings.stampOpacity }}
                className={`absolute max-w-[78%] rounded-lg border border-amber-500/80 bg-[#0B0E14] px-3 py-2 text-[11px] leading-snug text-slate-100 shadow-lg ${
                  settings.stampPosition === 'top-left'
                    ? 'top-3 left-3'
                    : settings.stampPosition === 'top-right'
                    ? 'top-3 right-3'
                    : settings.stampPosition === 'bottom-right'
                    ? 'bottom-3 right-3'
                    : 'bottom-3 left-3'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="font-bold text-amber-400 truncate">
                    {projectName.trim() || formatDateTimeEs(Date.now())}
                    {jobNumber.trim() ? ` · Nº ${jobNumber.trim()}` : ''}
                  </div>
                  {settings.logoDataUrl && (
                    <img
                      src={settings.logoDataUrl}
                      alt="Logo"
                      referrerPolicy="no-referrer"
                      className="h-5 w-auto shrink-0 rounded object-contain"
                    />
                  )}
                </div>
                <div className="mt-0.5 text-slate-200">
                  Técnico: {settings.defaultTechnician.trim() || 'No especificado'}
                </div>
                <div className="text-slate-300">Fecha: {formatDateTimeEs(Date.now())}</div>
                <div className="font-mono text-[10px] text-amber-200">
                  {formatWGS84Coords(liveGps)}
                </div>
                {liveGps.address && (
                  <div className="text-[10px] text-slate-200">{liveGps.address}</div>
                )}
                {askNoteOnCapture && (
                  <div className="mt-1 border-t border-white/15 pt-1 text-[10px] text-white/90">
                    Nota: Observación capturada en campo
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#141922] sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Proyectos recientes
              </h2>
              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenGallery}
                  className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400 whitespace-nowrap shrink-0"
                >
                  Ver galería completa
                </button>
              )}
            </div>

            {recentProjects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center dark:border-slate-700">
                <FileText className="mx-auto h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Aún no hay relevamientos guardados.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentProjects.map((proj) => {
                  const count = photoCountsByProject[proj.id] || 0;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onSelectExistingProject(proj)}
                      className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {proj.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {proj.dateKey} · {count} foto{count === 1 ? '' : 's'}
                          {proj.jobNumber ? ` · Nº ${proj.jobNumber}` : ''}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
