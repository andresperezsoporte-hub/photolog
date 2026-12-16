import piexif from 'piexifjs';
import {
  AppSettings,
  GeoLocationData,
  ImageQuality,
  PhotoAnnotations,
  StampPosition,
} from '../types/photolog';
import { formatDateTimeEs, formatExifDateTime, formatWGS84Coords } from './gps';

export interface StampRenderParams {
  rawDataUrl: string;
  projectName: string;
  jobNumber: string;
  technician: string;
  note: string;
  capturedAt: number;
  gps: GeoLocationData;
  settings: AppSettings;
  annotations?: PhotoAnnotations | null;
}

export interface StampedImageResult {
  imageDataUrl: string;
  thumbnailDataUrl: string;
  width: number;
  height: number;
}

const QUALITY_CONFIG: Record<ImageQuality, { maxDim: number; jpegQuality: number }> = {
  high: { maxDim: 2560, jpegQuality: 0.94 },
  medium: { maxDim: 1920, jpegQuality: 0.84 },
  standard: { maxDim: 1280, jpegQuality: 0.72 },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const char of word) {
          if (ctx.measureText(chunk + char).width > maxWidth) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk += char;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  annotations: PhotoAnnotations
) {
  const minDim = Math.min(width, height);
  const scale = Math.max(0.85, minDim / 1000);
  const lineWidth = Math.max(3, Math.round(4.5 * scale));
  const fontSize = Math.round(20 * scale);
  const badgePadX = Math.round(12 * scale);
  const badgePadY = Math.round(7 * scale);

  // 1. Calibration line (cyan dashed)
  if (annotations.calibration) {
    const cal = annotations.calibration;
    const x1 = cal.x1 * width;
    const y1 = cal.y1 * height;
    const x2 = cal.x2 * width;
    const y2 = cal.y2 * height;

    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = lineWidth;
    ctx.setLineDash([Math.round(10 * scale), Math.round(7 * scale)]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // End dots
    for (const [px, py] of [
      [x1, y1],
      [x2, y2],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, Math.round(6 * scale), 0, Math.PI * 2);
      ctx.fillStyle = '#38BDF8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0B0E14';
      ctx.stroke();
    }

    const label = `Ref: ${cal.realLength} ${cal.unit}`;
    ctx.font = `700 ${Math.round(17 * scale)}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(label).width;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 - Math.round(18 * scale);
    const bw = tw + badgePadX * 1.6;
    const bh = Math.round(28 * scale);
    drawRoundedRect(ctx, mx - bw / 2, my - bh / 2, bw, bh, Math.round(6 * scale));
    ctx.fillStyle = 'rgba(11, 14, 20, 0.88)';
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);
    ctx.restore();
  }

  // 2. Measurement segments (emerald dimension lines)
  for (const seg of annotations.measurements) {
    const x1 = seg.x1 * width;
    const y1 = seg.y1 * height;
    const x2 = seg.x2 * width;
    const y2 = seg.y2 * height;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const perp = angle + Math.PI / 2;
    const tickLen = Math.round(14 * scale);

    ctx.save();
    ctx.lineCap = 'round';

    // Dark halo for contrast
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = lineWidth + 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Main dimension line
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // End ticks
    for (const [px, py] of [
      [x1, y1],
      [x2, y2],
    ]) {
      ctx.beginPath();
      ctx.moveTo(px - Math.cos(perp) * tickLen, py - Math.sin(perp) * tickLen);
      ctx.lineTo(px + Math.cos(perp) * tickLen, py + Math.sin(perp) * tickLen);
      ctx.stroke();
    }

    // Label pill
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(seg.computedText).width;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const bw = tw + badgePadX * 2;
    const bh = fontSize + badgePadY * 2;
    drawRoundedRect(ctx, mx - bw / 2, my - bh / 2, bw, bh, Math.round(8 * scale));
    ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ECFDF5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(seg.computedText, mx, my);
    ctx.restore();
  }

  // 3. Arrows with labels ("Punto de Medida", "Sb", etc.)
  for (const arrow of annotations.arrows) {
    const x1 = arrow.fromX * width;
    const y1 = arrow.fromY * height;
    const x2 = arrow.toX * width;
    const y2 = arrow.toY * height;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.round(24 * scale);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark outline behind arrow for high outdoor contrast
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = lineWidth + 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Bright amber/red arrow shaft
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = lineWidth + 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Filled arrowhead
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0B0E14';
    ctx.stroke();

    // Label badge anchored at tail (clamped inside canvas)
    if (arrow.label.trim()) {
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const textWidth = ctx.measureText(arrow.label).width;
      const boxW = textWidth + badgePadX * 2;
      const boxH = fontSize + badgePadY * 2;
      const clampedX = Math.max(
        boxW / 2 + 12,
        Math.min(width - boxW / 2 - 12, x1)
      );
      const clampedY = Math.max(
        boxH / 2 + 12,
        Math.min(height - boxH / 2 - 12, y1)
      );

      drawRoundedRect(
        ctx,
        clampedX - boxW / 2,
        clampedY - boxH / 2,
        boxW,
        boxH,
        Math.round(8 * scale)
      );
      ctx.fillStyle = 'rgba(11, 14, 20, 0.92)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
      ctx.strokeStyle = '#F59E0B';
      ctx.stroke();

      ctx.fillStyle = '#FEF3C7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arrow.label, clampedX, clampedY);
    }

    ctx.restore();
  }
}

function embedExifWGS84(
  jpegDataUrl: string,
  params: StampRenderParams
): string {
  try {
    const zeroth: Record<number, unknown> = {};
    const exif: Record<number, unknown> = {};
    const gpsIfd: Record<number, unknown> = {};

    const exifDate = formatExifDateTime(params.capturedAt);
    const descriptionParts = [
      `Proyecto: ${params.projectName}`,
      params.jobNumber ? `Trabajo: ${params.jobNumber}` : '',
      `Tecnico: ${params.technician || 'No especificado'}`,
      params.note ? `Nota: ${params.note}` : '',
    ].filter(Boolean);

    zeroth[piexif.TagValues.ImageIFD.Make] = 'PhotoLog';
    zeroth[piexif.TagValues.ImageIFD.Model] = 'Relevamiento Tecnico de Campo';
    zeroth[piexif.TagValues.ImageIFD.Software] = 'PhotoLog App';
    zeroth[piexif.TagValues.ImageIFD.DateTime] = exifDate;
    zeroth[piexif.TagValues.ImageIFD.Artist] = (params.technician || 'Tecnico').replace(/[^\x20-\x7E]/g, '');
    zeroth[piexif.TagValues.ImageIFD.ImageDescription] = descriptionParts
      .join(' | ')
      .replace(/[^\x20-\x7E]/g, '');

    exif[piexif.TagValues.ExifIFD.DateTimeOriginal] = exifDate;
    exif[piexif.TagValues.ExifIFD.DateTimeDigitized] = exifDate;

    if (params.gps.latitude !== null && params.gps.longitude !== null) {
      const lat = params.gps.latitude;
      const lon = params.gps.longitude;
      gpsIfd[piexif.TagValues.GPSIFD.GPSVersionID] = [2, 3, 0, 0];
      gpsIfd[piexif.TagValues.GPSIFD.GPSLatitudeRef] = lat >= 0 ? 'N' : 'S';
      gpsIfd[piexif.TagValues.GPSIFD.GPSLatitude] = piexif.GPSHelper.degToDmsRational(Math.abs(lat));
      gpsIfd[piexif.TagValues.GPSIFD.GPSLongitudeRef] = lon >= 0 ? 'E' : 'W';
      gpsIfd[piexif.TagValues.GPSIFD.GPSLongitude] = piexif.GPSHelper.degToDmsRational(Math.abs(lon));
      gpsIfd[piexif.TagValues.GPSIFD.GPSMapDatum] = 'WGS-84';

      if (params.gps.altitude !== null) {
        gpsIfd[piexif.TagValues.GPSIFD.GPSAltitudeRef] = params.gps.altitude >= 0 ? 0 : 1;
        gpsIfd[piexif.TagValues.GPSIFD.GPSAltitude] = [Math.abs(Math.round(params.gps.altitude * 10)), 10];
      }
    }

    const exifBytes = piexif.dump({
      '0th': zeroth,
      Exif: exif,
      GPS: gpsIfd,
    });
    return piexif.insert(exifBytes, jpegDataUrl);
  } catch (err) {
    console.warn('Could not embed EXIF metadata:', err);
    return jpegDataUrl;
  }
}

function getBoxCoordinates(
  position: StampPosition,
  canvasWidth: number,
  canvasHeight: number,
  boxWidth: number,
  boxHeight: number,
  margin: number
): { x: number; y: number } {
  switch (position) {
    case 'top-left':
      return { x: margin, y: margin };
    case 'top-right':
      return { x: canvasWidth - boxWidth - margin, y: margin };
    case 'bottom-right':
      return { x: canvasWidth - boxWidth - margin, y: canvasHeight - boxHeight - margin };
    case 'bottom-left':
    default:
      return { x: margin, y: canvasHeight - boxHeight - margin };
  }
}

export async function renderStampedPhoto(params: StampRenderParams): Promise<StampedImageResult> {
  const sourceImg = await loadImage(params.rawDataUrl);
  const config = QUALITY_CONFIG[params.settings.imageQuality] || QUALITY_CONFIG.high;

  let targetW = sourceImg.naturalWidth || sourceImg.width;
  let targetH = sourceImg.naturalHeight || sourceImg.height;
  const maxSide = Math.max(targetW, targetH);

  if (maxSide > config.maxDim) {
    const scale = config.maxDim / maxSide;
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de imagen');
  }

  // Draw base image
  ctx.drawImage(sourceImg, 0, 0, targetW, targetH);

  // Burn optional arrows, calibration, and measurement annotations if provided
  if (params.annotations) {
    drawAnnotationsOnCanvas(ctx, targetW, targetH, params.annotations);
  }

  // Proportional sizing based on smallest dimension so text is always crisp
  const minDim = Math.min(targetW, targetH);
  const scaleFactor = Math.max(0.85, minDim / 1000);
  const margin = Math.round(24 * scaleFactor);
  const padding = Math.round(18 * scaleFactor);
  const radius = Math.round(12 * scaleFactor);
  const titleFontSize = Math.round(22 * scaleFactor);
  const bodyFontSize = Math.round(17 * scaleFactor);
  const monoFontSize = Math.round(16 * scaleFactor);
  const lineGap = Math.round(7 * scaleFactor);

  const maxBoxWidth = Math.min(Math.round(targetW * 0.62), Math.round(680 * scaleFactor));
  const minBoxWidth = Math.min(Math.round(targetW * 0.44), Math.round(400 * scaleFactor));
  const innerMaxW = maxBoxWidth - padding * 2;

  let logoImg: HTMLImageElement | null = null;
  if (params.settings.logoDataUrl) {
    try {
      logoImg = await loadImage(params.settings.logoDataUrl);
    } catch {
      logoImg = null;
    }
  }

  const headerTitle = params.jobNumber.trim()
    ? `${params.projectName}  ·  Nº ${params.jobNumber.trim()}`
    : params.projectName;

  const techText = `Técnico: ${params.technician.trim() || 'No especificado'}`;
  const dateText = `Fecha: ${formatDateTimeEs(params.capturedAt)}`;
  const gpsText = formatWGS84Coords(params.gps);

  ctx.font = `700 ${titleFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const logoReserve = logoImg ? Math.round(64 * scaleFactor) : 0;
  const titleLines = wrapText(ctx, headerTitle, innerMaxW - logoReserve);

  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const techLines = wrapText(ctx, techText, innerMaxW);
  const dateLines = wrapText(ctx, dateText, innerMaxW);

  ctx.font = `600 ${monoFontSize}px "JetBrains Mono", monospace`;
  const gpsLines = wrapText(ctx, gpsText, innerMaxW);

  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const addressLines = params.gps.address?.trim()
    ? wrapText(ctx, params.gps.address.trim(), innerMaxW)
    : [];

  const noteLines = params.note.trim()
    ? wrapText(ctx, `Nota: ${params.note.trim()}`, innerMaxW)
    : [];

  // Calculate exact text width
  let contentWidth = minBoxWidth - padding * 2;
  ctx.font = `700 ${titleFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  for (const l of titleLines) {
    contentWidth = Math.max(contentWidth, ctx.measureText(l).width + logoReserve);
  }
  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  for (const l of [...techLines, ...dateLines, ...addressLines, ...noteLines]) {
    contentWidth = Math.max(contentWidth, ctx.measureText(l).width);
  }
  ctx.font = `600 ${monoFontSize}px "JetBrains Mono", monospace`;
  for (const l of gpsLines) {
    contentWidth = Math.max(contentWidth, ctx.measureText(l).width);
  }

  const boxWidth = Math.min(maxBoxWidth, Math.ceil(contentWidth + padding * 2));
  const titleBlockH = titleLines.length * (titleFontSize + lineGap);
  const logoHeight = logoImg ? Math.round(44 * scaleFactor) : 0;
  const headerH = Math.max(titleBlockH, logoHeight);

  const metaLinesCount =
    techLines.length + dateLines.length + gpsLines.length + addressLines.length;
  const metaH = metaLinesCount * (bodyFontSize + lineGap);
  const noteDividerH = noteLines.length > 0 ? Math.round(14 * scaleFactor) : 0;
  const noteH = noteLines.length * (bodyFontSize + lineGap);

  const boxHeight = Math.round(padding * 2 + headerH + Math.round(8 * scaleFactor) + metaH + noteDividerH + noteH);

  const { x, y } = getBoxCoordinates(
    params.settings.stampPosition,
    targetW,
    targetH,
    boxWidth,
    boxHeight,
    margin
  );

  // Draw translucent dark technical backdrop for high legibility over any terrain
  const opacity = Math.min(0.95, Math.max(0.25, params.settings.stampOpacity));
  ctx.save();
  drawRoundedRect(ctx, x, y, boxWidth, boxHeight, radius);
  ctx.fillStyle = `rgba(11, 14, 20, ${opacity})`;
  ctx.fill();
  ctx.lineWidth = Math.max(1, Math.round(1.5 * scaleFactor));
  ctx.strokeStyle = `rgba(245, 158, 11, ${Math.min(0.9, opacity + 0.15)})`;
  ctx.stroke();

  let cursorY = y + padding;
  const textX = x + padding;

  // Optional logo on right side of stamp header
  if (logoImg) {
    const aspect = (logoImg.naturalWidth || 1) / (logoImg.naturalHeight || 1);
    const drawH = logoHeight;
    const drawW = Math.min(Math.round(drawH * aspect), Math.round(84 * scaleFactor));
    const logoX = x + boxWidth - padding - drawW;
    ctx.drawImage(logoImg, logoX, cursorY, drawW, drawH);
  }

  // Title
  ctx.textBaseline = 'top';
  ctx.font = `700 ${titleFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#F59E0B';
  for (const line of titleLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += titleFontSize + lineGap;
  }

  cursorY = Math.max(cursorY, y + padding + logoHeight) + Math.round(6 * scaleFactor);

  // Metadata lines
  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#F1F5F9';
  for (const line of techLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += bodyFontSize + lineGap;
  }
  for (const line of dateLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += bodyFontSize + lineGap;
  }

  // WGS84 Coordinates in monospace
  ctx.font = `600 ${monoFontSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FDE68A';
  for (const line of gpsLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += bodyFontSize + lineGap;
  }

  // Automatic Street / Zone / Department line below coordinates
  if (addressLines.length > 0) {
    ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#E2E8F0';
    for (const line of addressLines) {
      ctx.fillText(line, textX, cursorY);
      cursorY += bodyFontSize + lineGap;
    }
  }

  // Note block if present
  if (noteLines.length > 0) {
    cursorY += Math.round(4 * scaleFactor);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(textX, cursorY);
    ctx.lineTo(x + boxWidth - padding, cursorY);
    ctx.stroke();
    cursorY += Math.round(10 * scaleFactor);

    ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    for (const line of noteLines) {
      ctx.fillText(line, textX, cursorY);
      cursorY += bodyFontSize + lineGap;
    }
  }
  ctx.restore();

  const rawJpeg = canvas.toDataURL('image/jpeg', config.jpegQuality);
  const imageDataUrl = embedExifWGS84(rawJpeg, params);

  // Lightweight thumbnail for snappy gallery grid
  const thumbMax = 480;
  const thumbScale = Math.min(1, thumbMax / Math.max(targetW, targetH));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.round(targetW * thumbScale);
  thumbCanvas.height = Math.round(targetH * thumbScale);
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = imageDataUrl;
  if (thumbCtx) {
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
  }

  return {
    imageDataUrl,
    thumbnailDataUrl,
    width: targetW,
    height: targetH,
  };
}
