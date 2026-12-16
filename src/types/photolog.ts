export type StampPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type ImageQuality = 'high' | 'medium' | 'standard';

export type AppTheme = 'dark' | 'light';

export interface AppSettings {
  theme: AppTheme;
  imageQuality: ImageQuality;
  stampPosition: StampPosition;
  stampOpacity: number; // 0.25 to 0.95
  logoDataUrl: string | null;
  defaultTechnician: string;
  askNoteOnCapture: boolean;
  autoSaveToDevice: boolean;
  baseFolderLabel: string;
}

export interface GeoLocationData {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  altitude: number | null;
  timestamp: number;
  datum: 'WGS84';
  source: 'gps' | 'unavailable';
  address?: string;
}

export interface ArrowAnnotation {
  id: string;
  fromX: number; // normalized 0..1 (tail / label anchor)
  fromY: number;
  toX: number; // normalized 0..1 (arrowhead tip)
  toY: number;
  label: string;
}

export interface MeasureCalibration {
  x1: number; // normalized 0..1
  y1: number;
  x2: number;
  y2: number;
  realLength: number;
  unit: 'cm' | 'mm' | 'm';
}

export interface MeasureSegment {
  id: string;
  x1: number; // normalized 0..1
  y1: number;
  x2: number;
  y2: number;
  computedText: string;
}

export interface PhotoAnnotations {
  arrows: ArrowAnnotation[];
  calibration: MeasureCalibration | null;
  measurements: MeasureSegment[];
}

export interface ProjectRecord {
  id: string;
  name: string;
  jobNumber: string;
  technician: string;
  dateKey: string; // YYYY-MM-DD
  folderPath: string; // Imágenes/PhotoLog/YYYY-MM-DD_NombreProyecto
  observations: string;
  createdAt: number;
  updatedAt: number;
}

export interface PhotoRecord {
  id: string;
  projectId: string;
  projectName: string;
  jobNumber: string;
  technician: string;
  note: string;
  capturedAt: number;
  dateKey: string;
  folderPath: string;
  fileName: string;
  gps: GeoLocationData;
  width: number;
  height: number;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  savedToDirectory: boolean;
  variant?: 'original' | 'annotated';
}

export interface PendingCapture {
  rawDataUrl: string;
  width: number;
  height: number;
  capturedAt: number;
  gps: GeoLocationData;
}
