import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  MapPin,
} from 'lucide-react';
import { AppSettings, PhotoRecord, ProjectRecord } from '../types/photolog';
import { exportProjectReportDOCX, exportProjectReportPDF } from '../utils/exporters';
import { formatDateTimeEs, formatWGS84Coords } from '../utils/gps';

interface ReportBuilderViewProps {
  projects: ProjectRecord[];
  photos: PhotoRecord[];
  initialProjectId: string | null;
  settings: AppSettings;
  onUpdateProjectObservations: (projectId: string, observations: string) => void;
}

export const ReportBuilderView: React.FC<ReportBuilderViewProps> = ({
  projects,
  photos,
  initialProjectId,
  settings,
  onUpdateProjectObservations,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || projects[0]?.id || ''
  );

  const project = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const projectPhotos = useMemo(
    () => (project ? photos.filter((ph) => ph.projectId === project.id) : []),
    [project, photos]
  );

  const [reportTitle, setReportTitle] = useState('');
  const [observations, setObservations] = useState('');
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'docx' | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setReportTitle(`Relevamiento Técnico — ${project.name}`);
      setObservations(project.observations || '');
    }
  }, [project?.id]);

  const primaryCoords = useMemo(() => {
    const valid = projectPhotos.find(
      (p) => p.gps.latitude !== null && p.gps.longitude !== null
    );
    return valid ? formatWGS84Coords(valid.gps) : 'Sin coordenadas registradas';
  }, [projectPhotos]);

  if (!project) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-[#141922]">
          <FileText className="mx-auto h-10 w-10 text-amber-500" />
          <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
            Sin proyectos para generar informe
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Creá un proyecto y capturá fotos para exportar informes técnicos en PDF o Word (.docx).
          </p>
        </div>
      </div>
    );
  }

  const handleObservationsBlur = () => {
    onUpdateProjectObservations(project.id, observations);
  };

  const handleExportPDF = async () => {
    onUpdateProjectObservations(project.id, observations);
    setExportingFormat('pdf');
    setExportSuccess(null);
    try {
      const fileName = await exportProjectReportPDF(
        project,
        projectPhotos,
        reportTitle.trim() || project.name,
        observations,
        settings.logoDataUrl
      );
      setExportSuccess(`Informe PDF descargado: ${fileName}`);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportDOCX = async () => {
    onUpdateProjectObservations(project.id, observations);
    setExportingFormat('docx');
    setExportSuccess(null);
    try {
      const fileName = await exportProjectReportDOCX(
        project,
        projectPhotos,
        reportTitle.trim() || project.name,
        observations,
        settings.logoDataUrl
      );
      setExportSuccess(`Informe Word (.docx) descargado: ${fileName}`);
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Report Configuration & Observations Box */}
        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#141922]">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Exportar Informe de Proyecto
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Genera un documento PDF o Word (.docx) con las fotos encuadradas, datos técnicos y cuadro de observaciones.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="report-project-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Proyecto seleccionado
                </label>
                <select
                  id="report-project-select"
                  value={project.id}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.dateKey} · {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="report-title-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Título del Informe
                </label>
                <input
                  id="report-title-input"
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="report-observations"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cuadro de Observaciones
                </label>
                <textarea
                  id="report-observations"
                  rows={5}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  onBlur={handleObservationsBlur}
                  placeholder="Ingresá las conclusiones técnicas, hallazgos relevantes, recomendaciones o estado general del relevamiento..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={handleExportPDF}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  <FileDown className="h-4 w-4" />
                  <span>{exportingFormat === 'pdf' ? 'Generando...' : 'Exportar PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={handleExportDOCX}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-sky-400" />
                  <span>{exportingFormat === 'docx' ? 'Generando...' : 'Exportar Word'}</span>
                </button>
              </div>

              {exportSuccess && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <span>{exportSuccess}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right: Document Preview with Framed Photos & Key Information */}
        <section className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#141922] sm:p-7">
            {/* Document Header Preview */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-bold tracking-wide text-amber-600 dark:text-amber-400">
                  PHOTOLOG · VISTA PREVIA DEL INFORME
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {reportTitle || project.name}
                </h2>
              </div>
              {settings.logoDataUrl && (
                <img
                  src={settings.logoDataUrl}
                  alt="Logo corporativo"
                  referrerPolicy="no-referrer"
                  className="h-11 w-auto max-w-[110px] rounded object-contain"
                />
              )}
            </div>

            {/* Extracted Information Grid */}
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-[#0B0E14] sm:grid-cols-2">
              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400">Proyecto:</span>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{project.name}</p>
              </div>
              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400">Nº de Trabajo:</span>
                <p className="font-mono text-slate-900 dark:text-slate-100">
                  {project.jobNumber || 'No especificado'}
                </p>
              </div>
              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400">Técnico:</span>
                <p className="text-slate-900 dark:text-slate-100">
                  {project.technician || 'No especificado'}
                </p>
              </div>
              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400">Fecha y Capturas:</span>
                <p className="font-mono text-slate-900 dark:text-slate-100">
                  {project.dateKey} · {projectPhotos.length} foto(s)
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-slate-400">
                  Coordenadas de referencia (WGS 84):
                </span>
                <p className="font-mono text-amber-600 dark:text-amber-400">{primaryCoords}</p>
              </div>
            </div>

            {/* Observations Box Preview */}
            <div className="mt-4 rounded-xl border border-slate-300 bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-[#0B0E14]/50">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                CUADRO DE OBSERVACIONES
              </p>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200">
                {observations.trim() || 'Sin observaciones adicionales registradas.'}
              </p>
            </div>

            {/* Framed Photos Preview */}
            <div className="mt-6">
              <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
                Fotografías Encuadradas ({projectPhotos.length})
              </h3>
              {projectPhotos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center dark:border-slate-700">
                  <ImageIcon className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No hay fotos en este proyecto todavía.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {projectPhotos.map((ph, idx) => (
                    <div
                      key={ph.id}
                      className="rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-[#0B0E14]"
                    >
                      <div className="overflow-hidden rounded-lg border border-slate-200 bg-black dark:border-slate-800">
                        <img
                          src={ph.thumbnailDataUrl}
                          alt={ph.note || `Foto ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="max-h-64 w-full object-contain"
                        />
                      </div>
                      <div className="mt-2.5 space-y-1 text-xs">
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          Foto #{idx + 1} · {formatDateTimeEs(ph.capturedAt)}
                        </p>
                        <p className="flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          <MapPin className="h-3.5 w-3.5 text-amber-500" />
                          {formatWGS84Coords(ph.gps)}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300">
                          {ph.note ? `Nota: ${ph.note}` : 'Sin nota adicional'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
