import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArtworkImage } from './ui/index.js';

const BASE_MIN_ZOOM = 0.65;
const FIT_ZOOM_MIN = 0.32;
const FIT_ZOOM_MAX = 0.95;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.2;
const MAX_CANVAS_ITEMS = 12;
const DRAG_THRESHOLD_PX = 6;
const DEFAULT_ASPECT_RATIO = 0.85;
const MIN_ASPECT_RATIO = 0.45;
const MAX_ASPECT_RATIO = 2.2;
const MAX_RELAX_ITERS = 24;

// Organic multi-size studio board slots centered around (0, 0),
// inspired by the staggered Figma studio collage.
const DESKTOP_SLOTS = [
  { x: 0,    y: -18,  w: 276 }, // 0: centerpiece focal work
  { x: -320, y: -188, w: 216 }, // 1: upper-left medium-wide
  { x: 324,  y: -168, w: 210 }, // 2: upper-right portrait/medium
  { x: -346, y: 204,  w: 200 }, // 3: lower-left portrait (clears Slot 1 even at 2:3)
  { x: -82,  y: 432,  w: 236 }, // 4: lower-center-left (clears Slot 0 + caption even at 2:3)
  { x: 264,  y: 224,  w: 192 }, // 5: lower-center-right medium
  { x: 534,  y: 74,   w: 164 }, // 6: far-right compact accent
  { x: -608, y: -6,   w: 190 }, // 7: outer left
  { x: 584,  y: -268, w: 182 }, // 8: outer upper-right
  { x: -96,  y: -436, w: 184 }, // 9: outer upper-left (clears Slot 0 & Slot 1)
  { x: 112,  y: -448, w: 176 }, // 10: outer upper-center-right (clears Slot 0 & Slot 2)
  { x: 518,  y: 404,  w: 176 }, // 11: outer lower-right (clears Slot 6 & Slot 5)
];

const MOBILE_SLOTS = [
  { x: 0,    y: -10,  w: 168 },
  { x: -196, y: -116, w: 134 },
  { x: 204,  y: -104, w: 132 },
  { x: -210, y: 126,  w: 126 },
  { x: -48,  y: 272,  w: 146 },
  { x: 164,  y: 138,  w: 124 },
  { x: 340,  y: 46,   w: 108 },
  { x: -372, y: -4,   w: 120 },
  { x: 368,  y: -168, w: 116 },
  { x: -56,  y: -272, w: 114 },
  { x: 72,   y: -280, w: 110 },
  { x: 326,  y: 260,  w: 114 },
];

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

const getInitialArtworkRatio = (art) => {
  if (!art) return DEFAULT_ASPECT_RATIO;
  const direct = Number(art.aspect_ratio ?? art.aspectRatio);
  if (Number.isFinite(direct) && direct > 0) {
    return clamp(direct, MIN_ASPECT_RATIO, MAX_ASPECT_RATIO);
  }
  const w = Number(art.image_width ?? art.width);
  const h = Number(art.image_height ?? art.height);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return clamp(w / h, MIN_ASPECT_RATIO, MAX_ASPECT_RATIO);
  }
  return DEFAULT_ASPECT_RATIO;
};

const buildMetadata = (art, formatDateFn) => {
  const parts = [];
  if (art.artist) parts.push(art.artist);
  if (art.year) parts.push(String(art.year));
  const primary = parts.length ? parts.join(' · ') : (formatDateFn ? formatDateFn(art.created_at) : '');
  const secondary = art.relationship ? art.relationship.toUpperCase() : '';
  return { primary, secondary };
};

/**
 * Interactive Figma-style studio collage canvas for "Works still in conversation."
 * - Click-and-drag panning on desktop, single-finger drag & two-finger pinch-zoom on mobile
 * - Ctrl/Cmd + wheel cursor-anchored zoom without hijacking plain vertical page scroll
 * - Floating bottom-right minimal controls (−, Reset, +)
 * - Inverse-scale clamped captions so typography stays crisp and compact across zoom levels
 */
const HomeConversationCanvas = ({ artworks, formatDateFn, onOpen }) => {
  const items = useMemo(() => artworks.slice(0, MAX_CANVAS_ITEMS), [artworks]);
  const viewportRef = useRef(null);
  const boardRef = useRef(null);

  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: 600,
  }));
  const [aspectRatios, setAspectRatios] = useState({});
  const [transform, setTransform] = useState({ x: 0, y: 0, zoom: 1 });
  const [isDragging, setIsDragging] = useState(false);
  const [isStepping, setIsStepping] = useState(false);

  const recordAspectRatio = useCallback((artId, naturalWidth, naturalHeight) => {
    if (artId === undefined || artId === null || !(naturalWidth > 0) || !(naturalHeight > 0)) return;
    const key = String(artId);
    const nextRatio = clamp(
      Number((naturalWidth / naturalHeight).toFixed(4)),
      MIN_ASPECT_RATIO,
      MAX_ASPECT_RATIO,
    );
    setAspectRatios((prev) => {
      if (prev[key] !== undefined && Math.abs(prev[key] - nextRatio) < 0.002) {
        return prev;
      }
      return { ...prev, [key]: nextRatio };
    });
  }, []);

  const handleMediaLoadCapture = useCallback((artId, e) => {
    const target = e?.target;
    if (target && target.tagName === 'IMG') {
      recordAspectRatio(artId, target.naturalWidth, target.naturalHeight);
    }
  }, [recordAspectRatio]);

  // Capture natural dimensions for already-cached images on mount or item changes.
  useEffect(() => {
    const boardEl = boardRef.current;
    if (!boardEl) return;
    const cardEls = boardEl.querySelectorAll('[data-art-id]');
    if (!cardEls.length) return;
    const measured = {};
    cardEls.forEach((cardEl) => {
      const key = cardEl.getAttribute('data-art-id');
      const img = cardEl.querySelector('img');
      if (key && img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        measured[key] = clamp(
          Number((img.naturalWidth / img.naturalHeight).toFixed(4)),
          MIN_ASPECT_RATIO,
          MAX_ASPECT_RATIO,
        );
      }
    });
    const keys = Object.keys(measured);
    if (!keys.length) return;
    setAspectRatios((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of keys) {
        if (next[key] === undefined || Math.abs(next[key] - measured[key]) >= 0.002) {
          next[key] = measured[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  const transformRef = useRef(transform);
  transformRef.current = transform;

  const gestureRef = useRef({
    pointers: new Map(),
    startX: 0,
    startY: 0,
    lastPanX: 0,
    lastPanY: 0,
    didDrag: false,
    lastDragEndTime: 0,
    pinchDist: 0,
    pinchMidX: 0,
    pinchMidY: 0,
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setViewportSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update, { passive: true });
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isMobile = viewportSize.width <= 900;

  const { placements, bounds } = useMemo(() => {
    if (!items.length) {
      return {
        placements: [],
        bounds: { halfW: 320, halfH: 240, contentW: 640, contentH: 480 },
      };
    }

    const baseSlots = isMobile ? MOBILE_SLOTS : DESKTOP_SLOTS;
    const count = items.length;
    const spread = count <= 2 ? 0.85 : 1;
    const captionReserve = isMobile ? 38 : 46;
    const minGap = isMobile ? 20 : 28;
    const padX = isMobile ? 48 : 88;
    const padY = isMobile ? 56 : 96;

    const boxes = items.map((art, i) => {
      const slot = baseSlots[i % baseSlots.length];
      const key = String(art.id);
      const ratio = aspectRatios[key] ?? getInitialArtworkRatio(art);
      const totalH = Math.round(slot.w / ratio + captionReserve);
      const ax = slot.x * spread;
      const ay = slot.y * spread;
      return {
        art,
        x: ax,
        y: ay,
        anchorX: ax,
        anchorY: ay,
        w: slot.w,
        h: totalH,
        dist: Math.hypot(ax, ay),
      };
    });

    // Synchronous AABB relaxation: keep Slot 0 anchored as the stable focal pivot
    // and push overlapping neighbors apart along the axis of least overlap.
    for (let iter = 0; iter < MAX_RELAX_ITERS; iter += 1) {
      let maxOverlap = 0;
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i];
          const b = boxes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const reqX = (a.w + b.w) / 2 + minGap;
          const reqY = (a.h + b.h) / 2 + minGap;
          const overlapX = reqX - Math.abs(dx);
          if (overlapX <= 0) continue;
          const overlapY = reqY - Math.abs(dy);
          if (overlapY <= 0) continue;

          let weightA = 0.5;
          let weightB = 0.5;
          if (i === 0) {
            weightA = 0;
            weightB = 1;
          } else if (Math.abs(a.dist - b.dist) > 40) {
            weightA = a.dist < b.dist ? 0.35 : 0.65;
            weightB = 1 - weightA;
          }

          if (overlapX < overlapY) {
            maxOverlap = Math.max(maxOverlap, overlapX);
            const dirX = dx > 0 ? 1 : dx < 0 ? -1 : (b.anchorX >= a.anchorX ? 1 : -1);
            const push = overlapX + 0.25;
            a.x -= dirX * push * weightA;
            b.x += dirX * push * weightB;
          } else {
            maxOverlap = Math.max(maxOverlap, overlapY);
            const dirY = dy > 0 ? 1 : dy < 0 ? -1 : (b.anchorY >= a.anchorY ? 1 : -1);
            const push = overlapY + 0.25;
            a.y -= dirY * push * weightA;
            b.y += dirY * push * weightB;
          }
        }
      }
      if (maxOverlap < 0.05) break;
    }

    // Re-center the resolved collision-free cluster around (0, 0).
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const b of boxes) {
      minX = Math.min(minX, b.x - b.w / 2);
      maxX = Math.max(maxX, b.x + b.w / 2);
      minY = Math.min(minY, b.y - b.h / 2);
      maxY = Math.max(maxY, b.y + b.h / 2);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const centered = boxes.map((b) => ({
      art: b.art,
      x: Number((b.x - cx).toFixed(1)),
      y: Number((b.y - cy).toFixed(1)),
      w: b.w,
      h: b.h,
    }));

    let halfCardW = 0;
    let halfCardH = 0;
    for (const p of centered) {
      halfCardW = Math.max(halfCardW, Math.abs(p.x - p.w / 2), Math.abs(p.x + p.w / 2));
      halfCardH = Math.max(halfCardH, Math.abs(p.y - p.h / 2), Math.abs(p.y + p.h / 2));
    }
    const contentW = Math.max(320, halfCardW * 2 + padX * 2);
    const contentH = Math.max(260, halfCardH * 2 + padY * 2);

    return {
      placements: centered,
      bounds: {
        halfW: Math.max(240, halfCardW),
        halfH: Math.max(200, halfCardH),
        contentW,
        contentH,
      },
    };
  }, [items, isMobile, aspectRatios]);

  const fitZoom = useMemo(() => {
    const vw = Math.max(1, viewportSize.width);
    const vh = Math.max(1, viewportSize.height);
    const rawFit = Math.min(vw / bounds.contentW, vh / bounds.contentH);
    const floored = Math.floor(rawFit * 1000) / 1000;
    return clamp(floored, FIT_ZOOM_MIN, FIT_ZOOM_MAX);
  }, [viewportSize.width, viewportSize.height, bounds.contentW, bounds.contentH]);

  const minZoom = useMemo(() => Math.min(BASE_MIN_ZOOM, fitZoom), [fitZoom]);
  const defaultZoom = 1;

  const clampPan = useCallback((x, y, zoom) => {
    const maxPanX = Math.max(96, bounds.halfW * zoom + viewportSize.width * 0.22);
    const maxPanY = Math.max(80, bounds.halfH * zoom + viewportSize.height * 0.22);
    return {
      x: clamp(x, -maxPanX, maxPanX),
      y: clamp(y, -maxPanY, maxPanY),
    };
  }, [bounds.halfW, bounds.halfH, viewportSize.width, viewportSize.height]);

  // Keep pan and zoom inside bounds when viewport resizes or content changes.
  useEffect(() => {
    setTransform((prev) => {
      const nextZoom = clamp(prev.zoom, minZoom, MAX_ZOOM);
      const clamped = clampPan(prev.x, prev.y, nextZoom);
      if (clamped.x === prev.x && clamped.y === prev.y && nextZoom === prev.zoom) return prev;
      return { x: clamped.x, y: clamped.y, zoom: nextZoom };
    });
  }, [clampPan, minZoom]);

  // Native non-passive wheel listener: ONLY Ctrl/Cmd + wheel zooms the canvas;
  // plain wheel passes straight through to Lenis page scrolling.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;

    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      setIsStepping(false);

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - (rect.left + rect.width / 2);
      const cursorY = e.clientY - (rect.top + rect.height / 2);

      const prev = transformRef.current;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextZoom = clamp(prev.zoom * factor, minZoom, MAX_ZOOM);
      if (Math.abs(nextZoom - prev.zoom) < 0.0005) return;

      const scaleRatio = nextZoom / prev.zoom;
      const nextX = cursorX - (cursorX - prev.x) * scaleRatio;
      const nextY = cursorY - (cursorY - prev.y) * scaleRatio;
      const clamped = clampPan(nextX, nextY, nextZoom);
      setTransform({ x: clamped.x, y: clamped.y, zoom: nextZoom });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampPan, minZoom]);

  const zoomByStep = useCallback((delta) => {
    setIsStepping(true);
    setTransform((prev) => {
      const rawCandidate = Number((prev.zoom + delta).toFixed(3));
      const snapped = Math.abs(rawCandidate - defaultZoom) < 0.04 ? defaultZoom : Number(rawCandidate.toFixed(2));
      const nextZoom = clamp(snapped, minZoom, MAX_ZOOM);
      if (nextZoom === prev.zoom) return prev;
      const ratio = nextZoom / prev.zoom;
      const clamped = clampPan(prev.x * ratio, prev.y * ratio, nextZoom);
      return { x: clamped.x, y: clamped.y, zoom: nextZoom };
    });
  }, [clampPan, minZoom, defaultZoom]);

  const resetView = useCallback(() => {
    setIsStepping(true);
    setTransform({ x: 0, y: 0, zoom: defaultZoom });
  }, [defaultZoom]);

  const handlePointerDown = (e) => {
    // Ignore clicks on the floating controls overlay.
    if (e.target.closest?.('.home-canvas-controls')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const g = gestureRef.current;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsStepping(false);

    if (g.pointers.size === 1) {
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.lastPanX = e.clientX;
      g.lastPanY = e.clientY;
      g.didDrag = false;
    } else if (g.pointers.size === 2) {
      const [p1, p2] = Array.from(g.pointers.values());
      g.pinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      g.pinchMidX = (p1.x + p2.x) / 2;
      g.pinchMidY = (p1.y + p2.y) / 2;
      g.didDrag = true;
      setIsDragging(true);
    }
  };

  const handlePointerMove = (e) => {
    const g = gestureRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (g.pointers.size === 1) {
      const totalDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
      if (!g.didDrag && totalDist >= DRAG_THRESHOLD_PX) {
        g.didDrag = true;
        setIsDragging(true);
        if (viewportRef.current?.setPointerCapture) {
          try { viewportRef.current.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
      }
      if (!g.didDrag) return;

      const dx = e.clientX - g.lastPanX;
      const dy = e.clientY - g.lastPanY;
      g.lastPanX = e.clientX;
      g.lastPanY = e.clientY;

      setTransform((prev) => {
        const clamped = clampPan(prev.x + dx, prev.y + dy, prev.zoom);
        return { ...prev, x: clamped.x, y: clamped.y };
      });
      return;
    }

    if (g.pointers.size >= 2) {
      const [p1, p2] = Array.from(g.pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      const el = viewportRef.current;
      const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: viewportSize.width, height: viewportSize.height };
      const anchorX = midX - (rect.left + rect.width / 2);
      const anchorY = midY - (rect.top + rect.height / 2);

      const moveDx = midX - g.pinchMidX;
      const moveDy = midY - g.pinchMidY;
      const zoomFactor = g.pinchDist > 0 ? dist / g.pinchDist : 1;

      g.pinchDist = dist;
      g.pinchMidX = midX;
      g.pinchMidY = midY;

      setTransform((prev) => {
        const nextZoom = clamp(prev.zoom * zoomFactor, minZoom, MAX_ZOOM);
        const ratio = nextZoom / prev.zoom;
        const nextX = anchorX - (anchorX - (prev.x + moveDx)) * ratio;
        const nextY = anchorY - (anchorY - (prev.y + moveDy)) * ratio;
        const clamped = clampPan(nextX, nextY, nextZoom);
        return { x: clamped.x, y: clamped.y, zoom: nextZoom };
      });
    }
  };

  const endPointer = (e) => {
    const g = gestureRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.delete(e.pointerId);

    if (viewportRef.current?.releasePointerCapture) {
      try { viewportRef.current.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }

    if (g.pointers.size === 1) {
      const [remaining] = Array.from(g.pointers.values());
      g.lastPanX = remaining.x;
      g.lastPanY = remaining.y;
      return;
    }

    if (g.pointers.size === 0) {
      if (g.didDrag) {
        g.lastDragEndTime = performance.now();
      }
      setIsDragging(false);
    }
  };

  const handleCardClick = (art) => {
    const g = gestureRef.current;
    if (g.didDrag || performance.now() - g.lastDragEndTime < 180) {
      g.didDrag = false;
      return;
    }
    onOpen(art);
  };

  const handleKeyDown = (e) => {
    if (e.target.closest?.('button')) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomByStep(ZOOM_STEP);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      zoomByStep(-ZOOM_STEP);
    } else if (e.key === '0') {
      e.preventDefault();
      resetView();
    }
  };

  const isDefaultView = Math.abs(transform.zoom - defaultZoom) < 0.01 && Math.abs(transform.x) < 1 && Math.abs(transform.y) < 1;
  const maxHoldScale = 1 / 0.85;
  const rawLabelScale = transform.zoom >= 0.85
    ? 1 / clamp(transform.zoom, 0.85, MAX_ZOOM)
    : transform.zoom >= 0.75
      ? maxHoldScale
      : 1 + (maxHoldScale - 1) * clamp((transform.zoom - FIT_ZOOM_MIN) / (0.75 - FIT_ZOOM_MIN), 0, 1);
  const labelInvScale = Number(rawLabelScale.toFixed(4));
  const labelOpacity = transform.zoom >= 0.52
    ? 1
    : Number(clamp(0.32 + ((transform.zoom - FIT_ZOOM_MIN) / (0.52 - FIT_ZOOM_MIN)) * 0.68, 0.32, 1).toFixed(3));

  return (
    <div
      ref={viewportRef}
      className={`home-canvas-viewport${isDragging ? ' home-canvas-viewport--dragging' : ''}`}
      role="region"
      aria-label="Interactive artworks studio canvas. Drag to pan, use controls or Ctrl/Cmd + scroll to zoom."
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={boardRef}
        className={`home-canvas-board${isStepping ? ' home-canvas-board--stepping' : ''}`}
        style={{
          '--canvas-zoom': transform.zoom,
          '--label-inv-scale': labelInvScale,
          '--label-opacity': labelOpacity,
          transform: `translate3d(${transform.x.toFixed(1)}px, ${transform.y.toFixed(1)}px, 0) scale(${transform.zoom.toFixed(4)})`,
        }}
      >
        {placements.map(({ art, x, y, w }) => {
          const meta = buildMetadata(art, formatDateFn);
          const metaLine = [meta.primary, meta.secondary].filter(Boolean).join(' · ');
          const title = art.title || 'Untitled';
          return (
            <button
              key={art.id}
              data-art-id={String(art.id)}
              type="button"
              className="home-canvas-card"
              style={{
                width: `${w}px`,
                transform: `translate3d(calc(-50% + ${x}px), calc(-50% + ${y}px), 0)`,
              }}
              onClick={() => handleCardClick(art)}
              aria-label={`Open ${title}`}
            >
              <span
                className="home-canvas-media"
                onLoadCapture={(e) => handleMediaLoadCapture(art.id, e)}
              >
                <ArtworkImage
                  artwork={art}
                  draggable={false}
                  onLoad={(e) => handleMediaLoadCapture(art.id, e)}
                />
              </span>
              <span className="home-canvas-caption">
                <span className="home-canvas-title" title={title}>{title}</span>
                {metaLine && <span className="home-canvas-meta">{metaLine}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <p className="home-canvas-hint" aria-hidden="true">
        Drag to explore · Ctrl/⌘ + scroll to zoom
      </p>

      <div className="home-canvas-controls" role="toolbar" aria-label="Canvas zoom controls">
        <button
          type="button"
          className="home-canvas-ctrl"
          onClick={() => zoomByStep(-ZOOM_STEP)}
          disabled={transform.zoom <= minZoom + 0.005}
          aria-label="Zoom out"
          title="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          className="home-canvas-ctrl home-canvas-ctrl--reset"
          onClick={resetView}
          disabled={isDefaultView}
          aria-label="Reset canvas view"
          title="Reset view"
        >
          Reset
        </button>
        <button
          type="button"
          className="home-canvas-ctrl"
          onClick={() => zoomByStep(ZOOM_STEP)}
          disabled={transform.zoom >= MAX_ZOOM - 0.005}
          aria-label="Zoom in"
          title="Zoom in"
        >
          +
        </button>
      </div>
    </div>
  );
};

export default HomeConversationCanvas;
