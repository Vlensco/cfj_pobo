import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export type LightboxPhoto = { src: string; label: string; detail?: string };

type Props = {
  photos: LightboxPhoto[];
  /** The photo shown, or null when the lightbox is closed. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const STEP = 1.4;
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/**
 * Full-screen photo viewer on the same page: zoom with the buttons, the mouse wheel or a double click,
 * drag to look around a zoomed photo, arrows to step through the piece's photos, Esc to close.
 */
export function PhotoLightbox({ photos, index, onIndexChange }: Props) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setDragging] = useState(false);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  const photo = index === null ? null : photos[index];
  const hasMany = photos.length > 1;

  const applyZoom = (next: number) => {
    const zoomTo = clampZoom(next);
    setZoom(zoomTo);
    if (zoomTo === 1) setOffset({ x: 0, y: 0 });
  };
  const reset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };
  const step = (direction: 1 | -1) => {
    if (index === null || !hasMany) return;
    reset();
    onIndexChange((index + direction + photos.length) % photos.length);
  };

  // Each newly opened photo starts unzoomed.
  useEffect(reset, [index]);

  // React's wheel listener is passive, so the page would scroll too; listen natively instead.
  useEffect(() => {
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom(current => {
        const next = clampZoom(event.deltaY < 0 ? current * 1.15 : current / 1.15);
        if (next === 1) setOffset({ x: 0, y: 0 });
        return next;
      });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stage]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "+" || event.key === "=") applyZoom(zoom * STEP);
    else if (event.key === "-") applyZoom(zoom / STEP);
    else if (event.key === "0") reset();
    else if (event.key === "ArrowRight") step(1);
    else if (event.key === "ArrowLeft") step(-1);
    else return;
    event.preventDefault();
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (zoom === 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: offset.x, y: offset.y, startX: event.clientX, startY: event.clientY };
    setDragging(true);
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (!drag.current) return;
    setOffset({
      x: drag.current.x + (event.clientX - drag.current.startX) / zoom,
      y: drag.current.y + (event.clientY - drag.current.startY) / zoom,
    });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <DialogPrimitive.Root open={photo !== null} onOpenChange={open => !open && onIndexChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="photo-lightbox-overlay" />
        <DialogPrimitive.Content className="photo-lightbox" onKeyDown={onKeyDown} aria-describedby={undefined}>
          {photo && (
            <>
              <header className="photo-lightbox-bar">
                <DialogPrimitive.Title className="photo-lightbox-title">
                  {photo.label}
                  {photo.detail && <small>{photo.detail}</small>}
                </DialogPrimitive.Title>
                <div className="photo-lightbox-tools">
                  <button type="button" onClick={() => applyZoom(zoom / STEP)} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out">
                    <ZoomOut size={18} />
                  </button>
                  <output aria-live="polite">{Math.round(zoom * 100)}%</output>
                  <button type="button" onClick={() => applyZoom(zoom * STEP)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in">
                    <ZoomIn size={18} />
                  </button>
                  <button type="button" onClick={reset} disabled={zoom === 1} aria-label="Reset zoom">
                    <RotateCcw size={16} />
                  </button>
                  <DialogPrimitive.Close className="photo-lightbox-close" aria-label="Close">
                    <X size={20} />
                  </DialogPrimitive.Close>
                </div>
              </header>

              <div
                ref={setStage}
                className={`photo-lightbox-stage${zoom > 1 ? " is-zoomed" : ""}${isDragging ? " is-dragging" : ""}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onDoubleClick={() => (zoom > 1 ? reset() : applyZoom(2.5))}
              >
                <img
                  src={photo.src}
                  alt={photo.detail ? `${photo.label}: ${photo.detail}` : photo.label}
                  draggable={false}
                  style={{ transform: `scale(${zoom}) translate(${offset.x}px, ${offset.y}px)` }}
                />
              </div>

              {hasMany && (
                <>
                  <button type="button" className="photo-lightbox-nav is-prev" onClick={() => step(-1)} aria-label="Previous photo">
                    <ChevronLeft size={26} />
                  </button>
                  <button type="button" className="photo-lightbox-nav is-next" onClick={() => step(1)} aria-label="Next photo">
                    <ChevronRight size={26} />
                  </button>
                  <p className="photo-lightbox-count">
                    {(index ?? 0) + 1} / {photos.length}
                  </p>
                </>
              )}
              <p className="photo-lightbox-hint">Scroll or use + / − to zoom · drag to move · double-click to zoom</p>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
