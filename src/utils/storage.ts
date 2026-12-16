import { AppSettings, PhotoRecord, ProjectRecord } from '../types/photolog';

const SETTINGS_KEY = 'photolog_settings_v1';
const DB_NAME = 'photolog_field_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_PHOTOS = 'photos';
const STORE_HANDLES = 'handles';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  imageQuality: 'high',
  stampPosition: 'bottom-left',
  stampOpacity: 0.78,
  logoDataUrl: null,
  defaultTechnician: '',
  askNoteOnCapture: true,
  autoSaveToDevice: true,
  baseFolderLabel: 'Imágenes/PhotoLog',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('Error saving settings:', err);
  }
}

export function getDateKey(timestamp = Date.now()): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sanitizeFileSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'Proyecto';
}

export function buildProjectFolderName(dateKey: string, projectName: string): string {
  return `${dateKey}_${sanitizeFileSegment(projectName)}`;
}

export function buildProjectFolderPath(dateKey: string, projectName: string, baseFolder = 'Imágenes/PhotoLog'): string {
  return `${baseFolder}/${buildProjectFolderName(dateKey, projectName)}`;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const ps = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        ps.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const ph = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        ph.createIndex('projectId', 'projectId', { unique: false });
        ph.createIndex('capturedAt', 'capturedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllProjects(): Promise<ProjectRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as ProjectRecord[]) || [];
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: ProjectRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await openDB();
  const photos = await getPhotosByProject(projectId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_PHOTOS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    const photoStore = tx.objectStore(STORE_PHOTOS);
    for (const photo of photos) {
      photoStore.delete(photo.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllPhotos(): Promise<PhotoRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readonly');
    const req = tx.objectStore(STORE_PHOTOS).getAll();
    req.onsuccess = () => {
      const list = (req.result as PhotoRecord[]) || [];
      list.sort((a, b) => b.capturedAt - a.capturedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getPhotosByProject(projectId: string): Promise<PhotoRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readonly');
    const index = tx.objectStore(STORE_PHOTOS).index('projectId');
    const req = index.getAll(projectId);
    req.onsuccess = () => {
      const list = (req.result as PhotoRecord[]) || [];
      list.sort((a, b) => b.capturedAt - a.capturedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function savePhoto(photo: PhotoRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePhoto(photoId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).delete(photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveDirectoryHandle(handle: FileSystemDirectoryHandle | null): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    const store = tx.objectStore(STORE_HANDLES);
    if (handle) {
      store.put({ id: 'gallery_root', handle });
    } else {
      store.delete('gallery_root');
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSavedDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_HANDLES).get('gallery_root');
      req.onsuccess = () => {
        const res = req.result as { id: string; handle?: FileSystemDirectoryHandle } | undefined;
        resolve(res?.handle ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
