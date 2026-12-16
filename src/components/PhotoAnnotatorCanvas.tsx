import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Eraser,
  Ruler,
  Undo2,
  Crosshair,
} from 'lucide-react';
import {
  ArrowAnnotation,
  MeasureCalibration,
  MeasureSegment,
  PhotoAnnotations,
} from '../types/photolog';

interface PhotoAnnotatorCanvasProps {
  imageSrc: string;
  imageWidth: number;
  imageHeight: number;
  annotations: PhotoAnnotations;
  onChange: (next: PhotoAnnotations) => void;
  stampOverlay?: React.ReactNode;
}

type ToolMode = 'none' | 'arrow' | 'calibrate' | 'measure';

const PRESET_ARROW_LABELS = [
  'Punto de Medida',
  'Sb',
  'Falla',
  'Nivel',
  'Fase R',
  'Tablero',
];

export const PhotoAnnotatorCanvas: React.FC<PhotoAnnotatorCanvasProps> = ({
  imageSrc,
  imageWidth,
  imageHeight,
  annotations,
  onChange,
  stampOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [toolMode, setToolMode] = useState<ToolMode>('none');
  const [selectedLabel, setSelectedLabel] = useState<string>('Punto de Medida');
  const [customLabel, setCustomLabel] = useState<string>('');
  const [calLengthInput, setCalLengthInput] = useState<string>('100');
  const [calUnit, setCalUnit] = useState<'cm' | 'mm' | 'm'>('cm');

  const [dragState, setDragState] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const activeLabel = (customLabel.trim() || selectedLabel).trim();

  const aspect = imageWidth && imageHeight ? imageWidth / imageHeight : 4 / 3;

  const getNormalizedPoint = (e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const computeDistanceLabel = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cal: MeasureCalibration
  ): string => {
    const dx = (x2 - x1) * imageWidth;
    const dy = (y2 - y1) * imageHeight;
    const distPx = Math.hypot(dx, dy);

    const calDx = (cal.x2 - cal.x1) * imageWidth;
    const calDy = (cal.y2 - cal.y1) * imageHeight;
    const calPx = Math.hypot(calDx, calDy);

    if (calPx < 2) return '—';
    const realVal = (distPx / calPx) * cal.realLength;
    const formatted =
      realVal >= 100
        ? realVal.toFixed(0)
        : realVal >= 10
        ? realVal.toFixed(1)
        : realVal.toFixed(2);
    return `~${formatted} ${cal.unit}`;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (toolMode === 'none') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    setDragState({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || toolMode === 'none') return;
    const pt = getNormalizedPoint(e);
    setDragState((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
  };

  const handlePointerUp = () => {
    if (!dragState || toolMode === 'none') return;
    const { x1, y1, x2, y2 } = dragState;
    const dragDist = Math.hypot(x2 - x1, y2 - y1);

    if (toolMode === 'arrow') {
      // If user just tapped without dragging, create a clean default offset arrow pointing to tapped point
      const finalFromX = dragDist < 0.025 ? Math.max(0.08, x2 - 0.14) : x1;
      const finalFromY = dragDist < 0.025 ? Math.max(0.08, y2 - 0.12) : y1;
      const newArrow: ArrowAnnotation = {
        id: `arr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromX: finalFromX,
        fromY: finalFromY,
        toX: x2,
        toY: y2,
        label: activeLabel,
      };
      onChange({
        ...annotations,
        arrows: [...annotations.arrows, newArrow],
      });
    } else if (toolMode === 'calibrate') {
      if (dragDist >= 0.02) {
        const numericVal = Math.max(0.01, parseFloat(calLengthInput) || 100);
        const newCal: MeasureCalibration = {
          x1,
          y1,
          x2,
          y2,
          realLength: numericVal,
          unit: calUnit,
        };
        // Recompute any existing measurements against updated calibration
        const recomputed = annotations.measurements.map((m) => ({
          ...m,
          computedText: computeDistanceLabel(m.x1, m.y1, m.x2, m.y2, newCal),
        }));
        onChange({
          ...annotations,
          calibration: newCal,
          measurements: recomputed,
        });
        setToolMode('measure');
      }
    } else if (toolMode === 'measure') {
      if (dragDist >= 0.015 && annotations.calibration) {
        const newSeg: MeasureSegment = {
          id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x1,
          y1,
          x2,
          y2,
          computedText: computeDistanceLabel(x1, y1, x2, y2, annotations.calibration),
        };
        onChange({
          ...annotations,
          measurements: [...annotations.measurements, newSeg],
        });
      }
    }

    setDragState(null);
  };

  const handleCalibrationValueChange = (valStr: string, nextUnit: 'cm' | 'mm' | 'm') => {
    setCalLengthInput(valStr);
    setCalUnit(nextUnit);
    if (annotations.calibration) {
      const num = Math.max(0.01, parseFloat(valStr) || 1);
      const updatedCal: MeasureCalibration = {
        ...annotations.calibration,
        realLength: num,
        unit: nextUnit,
      };
      const recomputed = annotations.measurements.map((m) => ({
        ...m,
        computedText: computeDistanceLabel(m.x1, m.y1, m.x2, m.y2, updatedCal),
      }));
      onChange({
        ...annotations,
        calibration: updatedCal,
        measurements: recomputed,
      });
    }
  };

  const hasAnyAnnotation =
    annotations.arrows.length > 0 || annotations.measurements.length > 0;

  const handleUndo = () => {
    if (toolMode === 'measure' && annotations.measurements.length > 0) {
      onChange({
        ...annotations,
        measurements: annotations.measurements.slice(0, -1),
      });
    } else if (annotations.arrows.length > 0) {
      onChange({
        ...annotations,
        arrows: annotations.arrows.slice(0, -1),
      });
    } else if (annotations.measurements.length > 0) {
      onChange({
        ...annotations,
        measurements: annotations.measurements.slice(0, -1),
      });
    } else if (annotations.calibration) {
      onChange({
        ...annotations,
        calibration: null,
      });
    }
  };

  const handleClearAll = () => {
    onChange({
      arrows: [],
      calibration: null,
      measurements: [],
    });
  };

  const modeHint = useMemo(() => {
    if (toolMode === 'arrow') {
      return `Tocá o arrastrá sobre la foto para señalar "${activeLabel}".`;
    }
    if (toolMode === 'calibrate') {
      return 'Paso 1: Arrastrá una línea sobre un objeto de medida conocida.';
    }
    if (toolMode === 'measure') {
      return annotations.calibration
        ? 'Paso 2: Arrastrá entre dos puntos de la foto para medir.'
        : 'Primero definí una referencia conocida.';
    }
    return null;
  }, [toolMode, activeLabel, annotations.calibration]);

  return (
    <div className="space-y-3">
      {/* Optional Tool Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-[#0B0E14]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setToolMode('none')}
            className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              toolMode === 'none'
                ? 'bg-slate-900 text-white dark:bg-slate-700'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            Solo foto / nota
          </button>

          <button
            type="button"
            onClick={() => setToolMode('arrow')}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              toolMode === 'arrow'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span>Flecha e Indicación</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setToolMode(annotations.calibration ? 'measure' : 'calibrate')
            }
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              toolMode === 'calibrate' || toolMode === 'measure'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>Medir puntos</span>
          </button>
        </div>

        {(hasAnyAnnotation || annotations.calibration) && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-200/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title="Deshacer último trazo"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:border-slate-700 dark:text-red-400"
              title="Borrar indicaciones"
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Sub-panel for Arrow Labels */}
      {toolMode === 'arrow' && (
        <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_ARROW_LABELS.map((preset) => {
              const isSelected = selectedLabel === preset && !customLabel.trim();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setSelectedLabel(preset);
                    setCustomLabel('');
                  }}
                  className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="O escribí otra leyenda personalizada para la flecha..."
            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
          />
        </div>
      )}

      {/* Sub-panel for Reference Calibration & Point Measurement */}
      {(toolMode === 'calibrate' || toolMode === 'measure') && (
        <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setToolMode('calibrate')}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  toolMode === 'calibrate'
                    ? 'bg-sky-500 text-slate-950'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>1. Referencia conocida</span>
              </button>
              <button
                type="button"
                disabled={!annotations.calibration}
                onClick={() => setToolMode('measure')}
                className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                  toolMode === 'measure'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Ruler className="h-3.5 w-3.5" />
                <span>2. Medir distancia</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0.1"
                step="any"
                value={calLengthInput}
                onChange={(e) => handleCalibrationValueChange(e.target.value, calUnit)}
                className="w-20 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
                aria-label="Medida de referencia conocida"
              />
              <select
                value={calUnit}
                onChange={(e) =>
                  handleCalibrationValueChange(
                    calLengthInput,
                    e.target.value as 'cm' | 'mm' | 'm'
                  )
                }
                className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
              >
                <option value="cm">cm</option>
                <option value="mm">mm</option>
                <option value="m">m</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Referencias rápidas:</span>
            {[
              { v: '10', u: 'cm' as const },
              { v: '30', u: 'cm' as const },
              { v: '1', u: 'm' as const },
              { v: '2', u: 'm' as const },
            ].map((p) => (
              <button
                key={`${p.v}${p.u}`}
                type="button"
                onClick={() => handleCalibrationValueChange(p.v, p.u)}
                className="rounded border border-slate-300 px-2 py-0.5 font-mono text-slate-700 hover:bg-slate-200/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {p.v} {p.u}
              </button>
            ))}
          </div>
        </div>
      )}

      {modeHint && (
        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
          {modeHint}
        </p>
      )}

      {/* Interactive Image + SVG Overlay Surface */}
      <div
        ref={containerRef}
        style={{ aspectRatio: String(aspect) }}
        className="relative mx-auto max-h-[42vh] w-full overflow-hidden rounded-xl border border-slate-300 bg-black dark:border-slate-700"
      >
        <img
          src={imageSrc}
          alt="Vista previa de captura"
          referrerPolicy="no-referrer"
          className="h-full w-full select-none object-contain pointer-events-none"
        />

        {/* SVG Interactive Layer matching image bounds */}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`absolute inset-0 h-full w-full touch-none ${
            toolMode === 'none' ? 'pointer-events-none' : 'cursor-crosshair'
          }`}
        >
          <defs>
            <marker
              id="arrowhead-amber"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 8 3.5, 0 7" fill="#F59E0B" stroke="#0B0E14" strokeWidth="0.6" />
            </marker>
          </defs>

          {/* Existing Calibration Line */}
          {annotations.calibration && (
            <g>
              <line
                x1={annotations.calibration.x1 * 1000}
                y1={annotations.calibration.y1 * 1000}
                x2={annotations.calibration.x2 * 1000}
                y2={annotations.calibration.y2 * 1000}
                stroke="#38BDF8"
                strokeWidth="5"
                strokeDasharray="12 8"
              />
              <circle
                cx={annotations.calibration.x1 * 1000}
                cy={annotations.calibration.y1 * 1000}
                r="7"
                fill="#38BDF8"
                stroke="#0B0E14"
                strokeWidth="2"
              />
              <circle
                cx={annotations.calibration.x2 * 1000}
                cy={annotations.calibration.y2 * 1000}
                r="7"
                fill="#38BDF8"
                stroke="#0B0E14"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Existing Measurement Lines */}
          {annotations.measurements.map((seg) => {
            const mx = ((seg.x1 + seg.x2) / 2) * 1000;
            const my = ((seg.y1 + seg.y2) / 2) * 1000;
            return (
              <g key={seg.id}>
                <line
                  x1={seg.x1 * 1000}
                  y1={seg.y1 * 1000}
                  x2={seg.x2 * 1000}
                  y2={seg.y2 * 1000}
                  stroke="#0B0E14"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <line
                  x1={seg.x1 * 1000}
                  y1={seg.y1 * 1000}
                  x2={seg.x2 * 1000}
                  y2={seg.y2 * 1000}
                  stroke="#34D399"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <rect
                  x={mx - 58}
                  y={my - 18}
                  width="116"
                  height="34"
                  rx="8"
                  fill="rgba(6, 78, 59, 0.94)"
                  stroke="#34D399"
                  strokeWidth="2"
                />
                <text
                  x={mx}
                  y={my + 4}
                  textAnchor="middle"
                  fill="#ECFDF5"
                  fontSize="20"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {seg.computedText}
                </text>
              </g>
            );
          })}

          {/* Existing Arrow Annotations */}
          {annotations.arrows.map((arr) => {
            const x1 = arr.fromX * 1000;
            const y1 = arr.fromY * 1000;
            const x2 = arr.toX * 1000;
            const y2 = arr.toY * 1000;
            const labelW = Math.max(96, arr.label.length * 13 + 28);
            const clampedX = Math.max(labelW / 2 + 10, Math.min(990 - labelW / 2, x1));
            const clampedY = Math.max(24, Math.min(976, y1));

            return (
              <g key={arr.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#0B0E14"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#F59E0B"
                  strokeWidth="5"
                  strokeLinecap="round"
                  markerEnd="url(#arrowhead-amber)"
                />
                {arr.label && (
                  <>
                    <rect
                      x={clampedX - labelW / 2}
                      y={clampedY - 19}
                      width={labelW}
                      height="38"
                      rx="8"
                      fill="rgba(11, 14, 20, 0.92)"
                      stroke="#F59E0B"
                      strokeWidth="2.5"
                    />
                    <text
                      x={clampedX}
                      y={clampedY + 5}
                      textAnchor="middle"
                      fill="#FEF3C7"
                      fontSize="20"
                      fontWeight="700"
                    >
                      {arr.label}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Active Dragging Preview */}
          {dragState && (
            <line
              x1={dragState.x1 * 1000}
              y1={dragState.y1 * 1000}
              x2={dragState.x2 * 1000}
              y2={dragState.y2 * 1000}
              stroke={
                toolMode === 'calibrate'
                  ? '#38BDF8'
                  : toolMode === 'measure'
                  ? '#34D399'
                  : '#F59E0B'
              }
              strokeWidth="5"
              strokeDasharray={toolMode === 'calibrate' ? '10 6' : undefined}
              strokeLinecap="round"
            />
          )}
        </svg>

        {stampOverlay}
      </div>
    </div>
  );
};
