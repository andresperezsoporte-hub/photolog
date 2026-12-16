import { PhotoRecord } from '../types/photolog';
import { buildProjectFolderName } from './storage';

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

export function dataUrlToFile(dataUrl: string, fileName: string): File {
  const blob = dataUrlToBlob(dataUrl);
  return new File([blob], fileName, { type: blob.type || 'image/jpeg' });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function verifyDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  readWrite = true
): Promise<boolean> {
  try {
    const mode = readWrite ? 'readwrite' : 'read';
    // @ts-expect-error File System Access permission API
    if (typeof handle.queryPermission === 'function') {
      // @ts-expect-error File System Access permission API
      const state = await handle.queryPermission({ mode });
      if (state === 'granted') return true;
      // @ts-expect-error File System Access permission API
      const req = await handle.requestPermission({ mode });
      return req === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function savePhotoToLinkedDirectory(
  photo: PhotoRecord,
  rootHandle: FileSystemDirectoryHandle
): Promise<boolean> {
  try {
    const permitted = await verifyDirectoryPermission(rootHandle, true);
    if (!permitted) return false;

    const photoLogDir = await rootHandle.getDirectoryHandle('PhotoLog', { create: true });
    const folderName = buildProjectFolderName(photo.dateKey, photo.projectName);
    const projectDir = await photoLogDir.getDirectoryHandle(folderName, { create: true });
    const fileHandle = await projectDir.getFileHandle(photo.fileName, { create: true });
    const writable = await fileHandle.createWritable();
    const blob = dataUrlToBlob(photo.imageDataUrl);
    await writable.write(blob);
    await writable.close();
    return true;
  } catch (err) {
    console.warn('Error saving photo to linked directory:', err);
    return false;
  }
}

export function downloadPhotoToGallery(photo: PhotoRecord): void {
  const blob = dataUrlToBlob(photo.imageDataUrl);
  triggerBlobDownload(blob, photo.fileName);
}
