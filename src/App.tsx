import { useEffect, useMemo, useState } from 'react';
import { Camera, FileText, Images, Settings } from 'lucide-react';
import {
  AppSettings,
  GeoLocationData,
  PhotoRecord,
  ProjectRecord,
} from './types/photolog';
import {
  buildProjectFolderPath,
  deletePhoto as dbDeletePhoto,
  deleteProject as dbDeleteProject,
  getAllPhotos,
  getAllProjects,
  getDateKey,
  getSavedDirectoryHandle,
  loadSettings,
  saveDirectoryHandle,
  savePhoto as dbSavePhoto,
  saveProject as dbSaveProject,
  saveSettings,
} from './utils/storage';
import { reverseGeocodeAddress, watchWGS84Position } from './utils/gps';
import { ProjectSetupView } from './components/ProjectSetupView';
import { CameraCaptureView } from './components/CameraCaptureView';
import { GalleryView } from './components/GalleryView';
import { ReportBuilderView } from './components/ReportBuilderView';
import { SettingsModal } from './components/SettingsModal';
import { ShareSheetModal } from './components/ShareSheetModal';

type ActiveTab = 'capture' | 'gallery' | 'report';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('capture');
  const [reportTargetProjectId, setReportTargetProjectId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [directoryHandle, setDirectoryHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [liveGps, setLiveGps] = useState<GeoLocationData>({
    latitude: null,
    longitude: null,
    accuracy: null,
    altitude: null,
    timestamp: Date.now(),
    datum: 'WGS84',
    source: 'unavailable',
  });

  const [shareContext, setShareContext] = useState<{
    photos: PhotoRecord[];
    mode: 'photos' | 'zip';
    projectName: string;
    dateKey: string;
  } | null>(null);

  // Sync dark/light theme on <html> root (dark is default)
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B0E14' : '#F8FAFC');
    }
  }, [settings.theme]);

  // Load persisted projects, photos, and linked directory handle
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedProjects, loadedPhotos, savedHandle] = await Promise.all([
        getAllProjects(),
        getAllPhotos(),
        getSavedDirectoryHandle(),
      ]);
      if (!mounted) return;
      setProjects(loadedProjects);
      setPhotos(loadedPhotos);
      setDirectoryHandle(savedHandle);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Continuous WGS84 GPS watch + automatic reverse geocoding when online
  useEffect(() => {
    let active = true;
    const stopWatch = watchWGS84Position(async (gps) => {
      if (!active) return;
      setLiveGps((prev) => ({
        ...gps,
        address: prev.address,
      }));
      if (gps.latitude !== null && gps.longitude !== null) {
        const resolvedAddr = await reverseGeocodeAddress(gps.latitude, gps.longitude);
        if (active && resolvedAddr) {
          setLiveGps((prev) =>
            prev.latitude === gps.latitude && prev.longitude === gps.longitude
              ? { ...prev, address: resolvedAddr }
              : prev
          );
        }
      }
    });
    return () => {
      active = false;
      stopWatch();
    };
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    if (activeProjectId && next.defaultTechnician !== settings.defaultTechnician) {
      const target = projects.find((p) => p.id === activeProjectId);
      if (target) {
        const updatedProj: ProjectRecord = {
          ...target,
          technician: next.defaultTechnician.trim(),
          updatedAt: Date.now(),
        };
        dbSaveProject(updatedProj);
        setProjects((prev) =>
          prev.map((p) => (p.id === activeProjectId ? updatedProj : p))
        );
      }
    }
  };

  const handleDirectoryLinked = async (handle: FileSystemDirectoryHandle | null) => {
    setDirectoryHandle(handle);
    await saveDirectoryHandle(handle);
  };

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const photoCountsByProject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ph of photos) {
      counts[ph.projectId] = (counts[ph.projectId] || 0) + 1;
    }
    return counts;
  }, [photos]);

  const activeProjectPhotos = useMemo(
    () => (activeProject ? photos.filter((p) => p.projectId === activeProject.id) : []),
    [photos, activeProject]
  );

  const handleStartProject = async (data: {
    name: string;
    jobNumber: string;
    askNoteOnCapture: boolean;
  }) => {
    const todayKey = getDateKey();
    const technicianName = settings.defaultTechnician.trim();
    const updatedSettings: AppSettings = {
      ...settings,
      askNoteOnCapture: data.askNoteOnCapture,
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);

    // Check if an identical project from today already exists
    const existing = projects.find(
      (p) =>
        p.dateKey === todayKey &&
        p.name.toLowerCase() === data.name.toLowerCase() &&
        p.jobNumber.toLowerCase() === data.jobNumber.toLowerCase()
    );

    if (existing) {
      const refreshed: ProjectRecord = {
        ...existing,
        technician: technicianName || existing.technician,
        updatedAt: Date.now(),
      };
      await dbSaveProject(refreshed);
      setProjects((prev) =>
        [refreshed, ...prev.filter((p) => p.id !== refreshed.id)]
      );
      setActiveProjectId(refreshed.id);
    } else {
      const now = Date.now();
      const newProject: ProjectRecord = {
        id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: data.name,
        jobNumber: data.jobNumber,
        technician: technicianName,
        dateKey: todayKey,
        folderPath: buildProjectFolderPath(todayKey, data.name, settings.baseFolderLabel),
        observations: '',
        createdAt: now,
        updatedAt: now,
      };
      await dbSaveProject(newProject);
      setProjects((prev) => [newProject, ...prev]);
      setActiveProjectId(newProject.id);
    }

    setIsCameraActive(true);
    setActiveTab('capture');
  };

  const handleSelectExistingProject = (proj: ProjectRecord) => {
    setActiveProjectId(proj.id);
    setIsCameraActive(true);
    setActiveTab('capture');
  };

  const handlePhotoSaved = async (photo: PhotoRecord) => {
    await dbSavePhoto(photo);
    setPhotos((prev) => [...prev, photo]);
    if (activeProject) {
      const updatedProj: ProjectRecord = { ...activeProject, updatedAt: Date.now() };
      await dbSaveProject(updatedProj);
      setProjects((prev) =>
        [updatedProj, ...prev.filter((p) => p.id !== updatedProj.id)]
      );
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    await dbDeletePhoto(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const handleDeleteProject = async (projectId: string) => {
    await dbDeleteProject(projectId);
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    setPhotos((prev) => prev.filter((p) => p.projectId !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      setIsCameraActive(false);
    }
  };

  const handleUpdateProjectObservations = async (
    projectId: string,
    observations: string
  ) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target || target.observations === observations) return;
    const updated: ProjectRecord = {
      ...target,
      observations,
      updatedAt: Date.now(),
    };
    await dbSaveProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100">
      {/* Top Bar (3-zone contract: Brand — Nav Links — Settings Gear) */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-[#0B0E14]/90">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setActiveTab('capture');
              setIsCameraActive(false);
            }}
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
              <Camera className="h-4 w-4" />
            </span>
            <span>PhotoLog</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('capture')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'capture'
                  ? 'text-amber-600 underline decoration-2 underline-offset-8 dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Captura
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gallery')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'gallery'
                  ? 'text-amber-600 underline decoration-2 underline-offset-8 dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Galería
            </button>
            <button
              type="button"
              onClick={() => {
                setReportTargetProjectId(activeProjectId || projects[0]?.id || null);
                setActiveTab('report');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'report'
                  ? 'text-amber-600 underline decoration-2 underline-offset-8 dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Informes
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Configuración"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-[#141922] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-20 md:pb-10">
        {activeTab === 'capture' && (!isCameraActive || !activeProject) && (
          <ProjectSetupView
            projects={projects}
            activeProject={activeProject}
            settings={settings}
            liveGps={liveGps}
            photoCountsByProject={photoCountsByProject}
            onStartProject={handleStartProject}
            onSelectExistingProject={handleSelectExistingProject}
            onOpenGallery={() => setActiveTab('gallery')}
          />
        )}

        {activeTab === 'capture' && isCameraActive && activeProject && (
          <CameraCaptureView
            project={activeProject}
            settings={settings}
            liveGps={liveGps}
            directoryHandle={directoryHandle}
            projectPhotos={activeProjectPhotos}
            onPhotoSaved={handlePhotoSaved}
            onChangeProject={() => setIsCameraActive(false)}
            onSharePhoto={(photo) =>
              setShareContext({
                photos: [photo],
                mode: 'photos',
                projectName: photo.projectName,
                dateKey: photo.dateKey,
              })
            }
          />
        )}

        {activeTab === 'gallery' && (
          <GalleryView
            projects={projects}
            photos={photos}
            activeProjectId={activeProjectId}
            onSelectProjectForCamera={handleSelectExistingProject}
            onOpenReportForProject={(proj) => {
              setReportTargetProjectId(proj.id);
              setActiveTab('report');
            }}
            onDeletePhoto={handleDeletePhoto}
            onDeleteProject={handleDeleteProject}
            onSharePhotos={(targetPhotos, mode, projectName, dateKey) =>
              setShareContext({ photos: targetPhotos, mode, projectName, dateKey })
            }
          />
        )}

        {activeTab === 'report' && (
          <ReportBuilderView
            projects={projects}
            photos={photos}
            initialProjectId={reportTargetProjectId}
            settings={settings}
            onUpdateProjectObservations={handleUpdateProjectObservations}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe dark:border-slate-800 dark:bg-[#0B0E14]/95">
        <div className="grid h-full grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('capture')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'capture'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Camera className="h-5 w-5" />
            <span>Captura</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('gallery')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'gallery'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Images className="h-5 w-5" />
            <span>Galería</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setReportTargetProjectId(activeProjectId || projects[0]?.id || null);
              setActiveTab('report');
            }}
            className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'report'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <FileText className="h-5 w-5" />
            <span>Informes</span>
          </button>
        </div>
      </nav>

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          directoryHandle={directoryHandle}
          onUpdateSettings={handleUpdateSettings}
          onDirectoryLinked={handleDirectoryLinked}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Share Sheet Modal (WhatsApp / Correo / Drive / ZIP) */}
      {shareContext && (
        <ShareSheetModal
          photos={shareContext.photos}
          mode={shareContext.mode}
          projectName={shareContext.projectName}
          dateKey={shareContext.dateKey}
          onClose={() => setShareContext(null)}
        />
      )}
    </div>
  );
}
