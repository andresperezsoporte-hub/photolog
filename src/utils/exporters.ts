import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PhotoRecord, ProjectRecord } from '../types/photolog';
import { dataUrlToBlob, dataUrlToFile, triggerBlobDownload } from './deviceSave';
import { formatDateTimeEs, formatWGS84Coords } from './gps';
import { buildProjectFolderName, sanitizeFileSegment } from './storage';

export async function createPhotosZipBlob(
  photos: PhotoRecord[],
  projectName: string,
  dateKey: string
): Promise<{ blob: Blob; fileName: string }> {
  const zip = new JSZip();
  const folderName = buildProjectFolderName(dateKey, projectName);
  const folder = zip.folder(folderName);

  const manifestLines: string[] = [
    `PHOTOLOG — REGISTRO DE RELEVAMIENTO TÉCNICO`,
    `Proyecto: ${projectName}`,
    `Fecha: ${dateKey}`,
    `Total de fotografías: ${photos.length}`,
    `------------------------------------------------------------`,
    '',
  ];

  photos.forEach((photo, idx) => {
    const blob = dataUrlToBlob(photo.imageDataUrl);
    if (folder) {
      folder.file(photo.fileName, blob);
    } else {
      zip.file(photo.fileName, blob);
    }

    manifestLines.push(
      `#${idx + 1} · ${photo.fileName}`,
      `  Técnico: ${photo.technician || 'No especificado'}`,
      `  Nº Trabajo: ${photo.jobNumber || 'N/A'}`,
      `  Fecha/Hora: ${formatDateTimeEs(photo.capturedAt)}`,
      `  Coordenadas: ${formatWGS84Coords(photo.gps)}`,
      `  Nota: ${photo.note || 'Sin nota'}`,
      ''
    );
  });

  if (folder) {
    folder.file('registro_tecnico.txt', manifestLines.join('\n'));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = `${folderName}.zip`;
  return { blob, fileName };
}

export async function exportPhotosAsZip(
  photos: PhotoRecord[],
  projectName: string,
  dateKey: string
): Promise<string> {
  const { blob, fileName } = await createPhotosZipBlob(photos, projectName, dateKey);
  triggerBlobDownload(blob, fileName);
  return fileName;
}

export function canUseNativeFileShare(files: File[]): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

export async function shareFilesWithNativeSheet(
  files: File[],
  title: string,
  text: string
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  if (!canUseNativeFileShare(files)) {
    return 'unsupported';
  }
  try {
    await navigator.share({ files, title, text });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function buildTechnicalShareSummary(photos: PhotoRecord[]): string {
  if (photos.length === 0) return '';
  if (photos.length === 1) {
    const p = photos[0];
    return [
      `*PhotoLog — Relevamiento Técnico*`,
      `Proyecto: ${p.projectName}${p.jobNumber ? ` (Nº ${p.jobNumber})` : ''}`,
      `Técnico: ${p.technician || 'No especificado'}`,
      `Fecha: ${formatDateTimeEs(p.capturedAt)}`,
      `GPS: ${formatWGS84Coords(p.gps)}`,
      p.note ? `Nota: ${p.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const first = photos[0];
  return [
    `*PhotoLog — Relevamiento Técnico*`,
    `Proyecto: ${first.projectName}${first.jobNumber ? ` (Nº ${first.jobNumber})` : ''}`,
    `Técnico: ${first.technician || 'No especificado'}`,
    `Fotos adjuntas: ${photos.length}`,
    `Carpeta: ${first.folderPath}`,
  ].join('\n');
}

export function getFilesForSharing(photos: PhotoRecord[]): File[] {
  return photos.map((p) => dataUrlToFile(p.imageDataUrl, p.fileName));
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    img.onerror = () => resolve({ width: 800, height: 600 });
    img.src = dataUrl;
  });
}

function getImageExtension(dataUrl: string): 'jpg' | 'png' {
  if (dataUrl.startsWith('data:image/png')) return 'png';
  return 'jpg';
}

function getPrimaryGpsSummary(photos: PhotoRecord[]): string {
  const valid = photos.find((p) => p.gps.latitude !== null && p.gps.longitude !== null);
  if (!valid) return 'No registrada';
  return formatWGS84Coords(valid.gps);
}

export async function exportProjectReportPDF(
  project: ProjectRecord,
  photos: PhotoRecord[],
  reportTitle: string,
  observations: string,
  logoDataUrl: string | null
): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentWidth, 24, 'F');

  doc.setFillColor(245, 158, 11);
  doc.rect(margin, y, 3, 24, 'F');

  let titleStartX = margin + 7;
  if (logoDataUrl) {
    try {
      const logoDims = await getImageDimensions(logoDataUrl);
      const maxLogoH = 16;
      const logoW = Math.min(28, (logoDims.width / logoDims.height) * maxLogoH);
      const fmt = getImageExtension(logoDataUrl) === 'png' ? 'PNG' : 'JPEG';
      doc.addImage(logoDataUrl, fmt, pageWidth - margin - logoW - 4, y + 4, logoW, maxLogoH);
    } catch {
      // Ignore logo render errors
    }
  }

  doc.setTextColor(245, 158, 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PHOTOLOG · INFORME TÉCNICO DE RELEVAMIENTO', titleStartX, y + 7);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(reportTitle || project.name, contentWidth - 42);
  doc.text(titleLines.slice(0, 2), titleStartX, y + 14);

  y += 29;

  // Project Information Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');

  const col1X = margin + 4;
  const col2X = margin + contentWidth / 2 + 2;

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('PROYECTO', col1X, y + 6);
  doc.text('Nº DE TRABAJO', col2X, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(project.name, contentWidth / 2 - 8)[0] || '', col1X, y + 11);
  doc.text(project.jobNumber || 'No especificado', col2X, y + 11);

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('TÉCNICO RESPONSABLE', col1X, y + 18);
  doc.text('FECHA / CANTIDAD DE FOTOS', col2X, y + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(project.technician || 'No especificado', col1X, y + 23);
  doc.text(`${project.dateKey}  ·  ${photos.length} fotografía(s)`, col2X, y + 23);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Ubicación referencia: ${getPrimaryGpsSummary(photos)}`, col1X, y + 30);

  y += 39;

  // Observations Box
  const obsText = observations.trim() || 'Sin observaciones adicionales registradas para este relevamiento.';
  const obsLines = doc.splitTextToSize(obsText, contentWidth - 8);
  const obsBoxHeight = Math.max(22, obsLines.length * 4.6 + 11);

  doc.setDrawColor(148, 163, 184);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, contentWidth, obsBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('CUADRO DE OBSERVACIONES', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(obsLines, margin + 4, y + 12);

  y += obsBoxHeight + 7;

  // Section Header for Framed Photos
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('REGISTRO FOTOGRÁFICO ENCUADRADO', margin, y);
  y += 5;

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const framePadding = 4;
    const imgMaxW = contentWidth - framePadding * 2;
    const imgMaxH = 84;

    const dims = await getImageDimensions(photo.imageDataUrl);
    const aspect = dims.width / dims.height;
    let drawW = imgMaxW;
    let drawH = drawW / aspect;
    if (drawH > imgMaxH) {
      drawH = imgMaxH;
      drawW = drawH * aspect;
    }

    const noteText = photo.note ? `Nota: ${photo.note}` : 'Sin nota adicional';
    const noteLines = doc.splitTextToSize(noteText, contentWidth - framePadding * 2);
    const captionHeight = 12 + noteLines.length * 4.3;
    const cardHeight = framePadding * 2 + drawH + captionHeight + 2;

    if (y + cardHeight > pageHeight - 16) {
      doc.addPage();
      y = 14;
    }

    // Outer Photo Frame
    doc.setDrawColor(148, 163, 184);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 1.5, 1.5, 'FD');

    // Centered Image inside inner frame border
    const imgX = margin + (contentWidth - drawW) / 2;
    const imgY = y + framePadding;
    doc.setDrawColor(226, 232, 240);
    doc.rect(imgX - 0.3, imgY - 0.3, drawW + 0.6, drawH + 0.6);
    doc.addImage(photo.imageDataUrl, 'JPEG', imgX, imgY, drawW, drawH);

    // Metadata & Note footer inside frame
    let textY = imgY + drawH + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`Foto #${i + 1}  ·  ${formatDateTimeEs(photo.capturedAt)}`, margin + framePadding, textY);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(formatWGS84Coords(photo.gps), margin + framePadding, textY + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(noteLines, margin + framePadding, textY + 9.5);

    y += cardHeight + 6;
  }

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `PhotoLog · ${project.name} · Página ${p} de ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  const fileName = `Informe_${project.dateKey}_${sanitizeFileSegment(project.name)}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function exportProjectReportDOCX(
  project: ProjectRecord,
  photos: PhotoRecord[],
  reportTitle: string,
  observations: string,
  logoDataUrl: string | null
): Promise<string> {
  const children: (Paragraph | Table)[] = [];

  if (logoDataUrl) {
    try {
      const logoBytes = dataUrlToUint8Array(logoDataUrl);
      const dims = await getImageDimensions(logoDataUrl);
      const targetH = 48;
      const targetW = Math.min(140, Math.round((dims.width / dims.height) * targetH));
      children.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new ImageRun({
              data: logoBytes,
              transformation: { width: targetW, height: targetH },
              type: getImageExtension(logoDataUrl),
            }),
          ],
          spacing: { after: 120 },
        })
      );
    } catch {
      // Ignore invalid logo
    }
  }

  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'PHOTOLOG · INFORME TÉCNICO DE RELEVAMIENTO',
          bold: true,
          size: 18,
          color: 'D97706',
        }),
      ],
      spacing: { after: 80 },
    }),
    new Paragraph({
      text: reportTitle || project.name,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    })
  );

  // Project Info Table
  const borderSpec = { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' };
  const tableBorders = {
    top: borderSpec,
    bottom: borderSpec,
    left: borderSpec,
    right: borderSpec,
    insideHorizontal: borderSpec,
    insideVertical: borderSpec,
  };

  const makeInfoRow = (label1: string, val1: string, label2: string, val2: string) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          margins: { top: 100, bottom: 100, left: 140, right: 140 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label1, bold: true, size: 17, color: '64748B' })],
            }),
            new Paragraph({
              children: [new TextRun({ text: val1, size: 21, color: '0F172A' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          margins: { top: 100, bottom: 100, left: 140, right: 140 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label2, bold: true, size: 17, color: '64748B' })],
            }),
            new Paragraph({
              children: [new TextRun({ text: val2, size: 21, color: '0F172A' })],
            }),
          ],
        }),
      ],
    });

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBorders,
      rows: [
        makeInfoRow('PROYECTO', project.name, 'Nº DE TRABAJO', project.jobNumber || 'No especificado'),
        makeInfoRow('TÉCNICO RESPONSABLE', project.technician || 'No especificado', 'FECHA DEL RELEVAMIENTO', project.dateKey),
        makeInfoRow('CANTIDAD DE FOTOS', `${photos.length} fotografía(s)`, 'COORDENADAS WGS 84', getPrimaryGpsSummary(photos)),
      ],
    })
  );

  // Observations Framed Box
  children.push(
    new Paragraph({ text: '', spacing: { after: 120 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 10, color: '475569' },
        bottom: { style: BorderStyle.SINGLE, size: 10, color: '475569' },
        left: { style: BorderStyle.SINGLE, size: 10, color: '475569' },
        right: { style: BorderStyle.SINGLE, size: 10, color: '475569' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
              margins: { top: 140, bottom: 140, left: 180, right: 180 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'CUADRO DE OBSERVACIONES',
                      bold: true,
                      size: 20,
                      color: '0F172A',
                    }),
                  ],
                  spacing: { after: 100 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: observations.trim() || 'Sin observaciones adicionales registradas.',
                      size: 21,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      text: 'Registro Fotográfico Encuadrado',
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 260, after: 160 },
    })
  );

  // Framed Photo Cards
  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const dims = await getImageDimensions(photo.imageDataUrl);
    const maxW = 480;
    const maxH = 340;
    const aspect = dims.width / dims.height;
    let targetW = maxW;
    let targetH = Math.round(targetW / aspect);
    if (targetH > maxH) {
      targetH = maxH;
      targetW = Math.round(targetH * aspect);
    }

    const bytes = dataUrlToUint8Array(photo.imageDataUrl);

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 8, color: '94A3B8' },
          bottom: { style: BorderStyle.SINGLE, size: 8, color: '94A3B8' },
          left: { style: BorderStyle.SINGLE, size: 8, color: '94A3B8' },
          right: { style: BorderStyle.SINGLE, size: 8, color: '94A3B8' },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                margins: { top: 140, bottom: 140, left: 160, right: 160 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        data: bytes,
                        transformation: { width: targetW, height: targetH },
                        type: 'jpg',
                      }),
                    ],
                    spacing: { after: 120 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `Foto #${i + 1} · ${formatDateTimeEs(photo.capturedAt)}`,
                        bold: true,
                        size: 20,
                        color: '0F172A',
                      }),
                    ],
                    spacing: { after: 60 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: formatWGS84Coords(photo.gps),
                        font: 'Courier New',
                        size: 18,
                        color: '475569',
                      }),
                    ],
                    spacing: { after: 60 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: photo.note ? `Nota: ${photo.note}` : 'Sin nota adicional',
                        size: 20,
                        color: '1E293B',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ text: '', spacing: { after: 160 } })
    );
  }

  const doc = new Document({
    sections: [
      {
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `Informe_${project.dateKey}_${sanitizeFileSegment(project.name)}.docx`;
  triggerBlobDownload(blob, fileName);
  return fileName;
}
