import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArtworkImage } from './ui/index.js';

const MIN_RATIO = 0.65;
const MAX_RATIO = 1.65;
const DRIFT_PX_PER_SEC_DESKTOP = 52;
const DRIFT_PX_PER_SEC_MOBILE = 42;
const COOLDOWN_MS = 1600;
const MAX_CAROUSEL_ITEMS = 12;

const clampRatio = (ratio) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));

const wrapSigned = (value, length) => (
  ((((value % length) + length + length / 2) % length) - length / 2)
);

const computeFrameSize = (ratio, stageW, stageH, count) => {
  const isMobile = stageW <= 900;
  const maxH = isMobile
    ? Math.max(150, Math.min(stageH * 0.9, 320))
    : Math.max(180, Math.min(stageH * 0.9, 420));
  const maxW = isMobile
    ? (count === 1 ? Math.min(stageW * 0.8, 320) : Math.min(stageW * 0.68, 290))
    : Math.max(200, Math.min(stageW * 0.42, 500));

  const areaBalance = ratio > 1 ? Math.pow(ratio, isMobile ? -0.18 : -0.2) : 1;
  let h = maxH * areaBalance;
  let w = h * ratio;

  if (w > maxW) {
    w = maxW;
    h = w / ratio;
  }
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }

  return { w: Math.round(w), h: Math.round(h) };
};

const useReducedMotion = () => {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setReduced(e.matches);
    setReduced(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  return reduced;
};

/**
 * Logged-in Home hero gallery stage:
 * - Tight responsive aspect-ratio framing (clamped 0.65..1.65, zero letterboxing)
 * - 1 artwork: single centered responsive frame
 * - 2 artworks: bounded interactive center-focus toggle with drag/swipe
 * - 3+ artworks: seamless looping center-focus carousel with gentle gallery drift,
 *   mouse drag, touch swipe (without hijacking vertical scroll), and click-to-center.
 */
const HomeArtworkCarousel = ({ artworks, onOpen }) => {
  const items = useMemo(() => artworks.slice(0, MAX_CAROUSEL_ITEMS), [artworks]);
  const count = items.length;
  const reducedMotion = useReducedMotion();

  const stageRef = useRef(null);
  const cardRefs = useRef([]);
  const slotDxRef = useRef([]);

  const [stageSize, setStageSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: 360,
  }));
  const [ratios, setRatios] = useState({});
  const [isDraggingUI, setIsDraggingUI] = useState(false);

  const animRef = useRef({
    scrollX: 0,
    snapTargetX: null,
    isHovered: false,
    isFocused: false,
    isDragging: false,
    driftGain: 0,
    cooldownUntil: 0,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastMoveTime: 0,
    velX: 0,
    axis: null,
    didDrag: false,
    lastDragEndTime: 0,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStageSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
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

  const recordNaturalRatio = useCallback((artId, img) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const next = clampRatio(img.naturalWidth / img.naturalHeight);
    setRatios((prev) => {
      const existing = prev[artId];
      if (existing !== undefined && Math.abs(existing - next) < 0.005) return prev;
      return { ...prev, [artId]: next };
    });
  }, []);

  const layout = useMemo(() => {
    const { width: stageW, height: stageH } = stageSize;
    const isMobile = stageW <= 900;
    const gap = isMobile
      ? Math.max(14, Math.min(24, Math.round(stageW * 0.045)))
      : Math.max(24, Math.min(48, Math.round(stageW * 0.032)));

    const baseDims = items.map((art) => {
      const fallback = art.artwork_type === 'text' || !art.image_url ? 0.8 : 1;
      const ratio = ratios[art.id] ?? fallback;
      return computeFrameSize(ratio, stageW, stageH, count);
    });

    if (count === 1) {
      return {
        mode: 'single',
        slots: [{ key: items[0].id, art: items[0], w: baseDims[0].w, h: baseDims[0].h, center: 0 }],
        totalLen: 0,
        maxScroll: 0,
        focusDist: 300,
        slotStride: 300,
        isMobile,
      };
    }

    if (count === 2) {
      const secondCenter = baseDims[0].w / 2 + gap + baseDims[1].w / 2;
      const focusDist = Math.max(180, secondCenter);
      return {
        mode: 'pair',
        slots: [
          { key: items[0].id, art: items[0], w: baseDims[0].w, h: baseDims[0].h, center: 0 },
          { key: items[1].id, art: items[1], w: baseDims[1].w, h: baseDims[1].h, center: secondCenter },
        ],
        totalLen: 0,
        maxScroll: secondCenter,
        focusDist,
        slotStride: focusDist,
        isMobile,
      };
    }

    const cycleLen = baseDims.reduce((sum, d) => sum + d.w + gap, 0);
    const repeats = Math.max(2, Math.ceil((stageW + 900) / Math.max(200, cycleLen)));
    const slots = [];
    let cursor = 0;

    for (let rep = 0; rep < repeats; rep += 1) {
      for (let i = 0; i < count; i += 1) {
        const d = baseDims[i];
        if (slots.length === 0) {
          cursor = 0;
        } else {
          const prev = slots[slots.length - 1];
          cursor = prev.center + prev.w / 2 + gap + d.w / 2;
        }
        slots.push({
          key: `${rep}-${items[i].id}`,
          art: items[i],
          w: d.w,
          h: d.h,
          center: cursor,
        });
      }
    }

    const totalLen = repeats * cycleLen;
    const focusDist = isMobile
      ? Math.max(190, stageW * 0.66)
      : Math.max(280, Math.min(440, stageW * 0.3));
    const slotStride = Math.max(180, totalLen / slots.length);

    return {
      mode: 'loop',
      slots,
      totalLen,
      maxScroll: 0,
      focusDist,
      slotStride,
      isMobile,
    };
  }, [items, count, ratios, stageSize]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Keep pair scroll clamped if stage resizes
  useEffect(() => {
    const s = animRef.current;
    if (layout.mode === 'pair') {
      s.scrollX = Math.max(0, Math.min(layout.maxScroll, s.scrollX));
      if (s.snapTargetX !== null) {
        s.snapTargetX = Math.max(0, Math.min(layout.maxScroll, s.snapTargetX));
      }
    }
  }, [layout.mode, layout.maxScroll]);

  const paintSlots = useCallback((scrollX) => {
    const currentLayout = layoutRef.current;
    if (currentLayout.mode === 'single') return;

    const { slots, mode, totalLen, slotStride } = currentLayout;
    const cards = cardRefs.current;

    for (let i = 0; i < slots.length; i += 1) {
      const el = cards[i];
      if (!el) continue;
      const slot = slots[i];
      const dx = mode === 'loop'
        ? wrapSigned(slot.center - scrollX, totalLen)
        : (slot.center - scrollX);
      slotDxRef.current[i] = dx;

      const slotOffset = Math.abs(dx) / slotStride;
      let scale;
      let opacity;

      if (slotOffset <= 1) {
        const bell = 0.5 * (1 + Math.cos(Math.PI * slotOffset));
        scale = 0.79 + 0.21 * bell;
        opacity = 0.72 + 0.28 * bell;
      } else if (slotOffset <= 1.15) {
        const t1 = (slotOffset - 1) / 0.15;
        scale = 0.79 - 0.02 * t1;
        opacity = 0.72 - 0.1 * t1;
      } else if (slotOffset < 1.52) {
        const t2 = (slotOffset - 1.15) / (1.52 - 1.15);
        const smoothFade = 1 - t2 * t2 * (3 - 2 * t2);
        scale = Math.max(0.72, 0.77 - 0.05 * t2);
        opacity = 0.62 * smoothFade;
      } else {
        scale = 0.72;
        opacity = 0;
      }

      const tx = dx * 0.9;
      const zIndex = Math.max(1, Math.round(20 - slotOffset * 8));
      const visible = opacity > 0.015;

      el.style.transform = `translate3d(calc(-50% + ${tx.toFixed(2)}px), -50%, 0) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
      el.style.zIndex = String(zIndex);
      el.style.visibility = visible ? 'visible' : 'hidden';
      el.style.pointerEvents = visible ? 'auto' : 'none';
      el.dataset.centered = slotOffset < 0.22 ? 'true' : 'false';
    }
  }, []);

  useEffect(() => {
    if (layout.mode === 'single') return undefined;

    let rafId = null;
    let lastTime = 0;

    paintSlots(animRef.current.scrollX);

    const tick = (now) => {
      const s = animRef.current;
      const currentLayout = layoutRef.current;
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;

      if (s.isDragging) {
        s.driftGain = 0;
      } else if (s.snapTargetX !== null) {
        s.driftGain = 0;
        if (reducedMotion) {
          s.scrollX = s.snapTargetX;
          s.snapTargetX = null;
          s.cooldownUntil = now + COOLDOWN_MS;
        } else {
          const alpha = 1 - Math.exp(-9.5 * dt);
          s.scrollX += (s.snapTargetX - s.scrollX) * alpha;
          if (Math.abs(s.snapTargetX - s.scrollX) < 0.35) {
            s.scrollX = s.snapTargetX;
            s.snapTargetX = null;
            s.cooldownUntil = now + COOLDOWN_MS;
          }
        }
      } else if (currentLayout.mode === 'loop' && !reducedMotion) {
        const shouldDrift = !s.isHovered && !s.isFocused && !document.hidden && now >= s.cooldownUntil;
        const targetGain = shouldDrift ? 1 : 0;
        s.driftGain += (targetGain - s.driftGain) * (1 - Math.exp(-3.5 * dt));
        if (s.driftGain > 0.001) {
          const driftSpeed = currentLayout.isMobile ? DRIFT_PX_PER_SEC_MOBILE : DRIFT_PX_PER_SEC_DESKTOP;
          // Decrement scrollX so artworks glide left-to-right (enter left, exit right).
          s.scrollX -= driftSpeed * s.driftGain * dt;
        }
      }

      if (currentLayout.mode === 'loop' && currentLayout.totalLen > 0 && s.snapTargetX === null && !s.isDragging) {
        s.scrollX = ((s.scrollX % currentLayout.totalLen) + currentLayout.totalLen) % currentLayout.totalLen;
      }

      paintSlots(s.scrollX);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [layout.mode, reducedMotion, paintSlots]);

  const snapToNearest = useCallback((projectedX) => {
    const currentLayout = layoutRef.current;
    const s = animRef.current;
    if (currentLayout.mode === 'pair') {
      const midpoint = currentLayout.maxScroll / 2;
      const clamped = Math.max(0, Math.min(currentLayout.maxScroll, projectedX));
      s.snapTargetX = clamped < midpoint ? 0 : currentLayout.maxScroll;
      return;
    }
    if (currentLayout.mode === 'loop') {
      const { slots, totalLen } = currentLayout;
      let bestDx = Infinity;
      for (let i = 0; i < slots.length; i += 1) {
        const d = wrapSigned(slots[i].center - projectedX, totalLen);
        if (Math.abs(d) < Math.abs(bestDx)) bestDx = d;
      }
      s.snapTargetX = projectedX + bestDx;
    }
  }, []);

  const stepFocus = useCallback((direction) => {
    const currentLayout = layoutRef.current;
    const s = animRef.current;
    if (currentLayout.mode === 'pair') {
      s.snapTargetX = direction > 0 ? currentLayout.maxScroll : 0;
      return;
    }
    if (currentLayout.mode === 'loop') {
      const { slots, totalLen } = currentLayout;
      const base = s.snapTargetX !== null ? s.snapTargetX : s.scrollX;
      let best = null;
      for (let i = 0; i < slots.length; i += 1) {
        const d = wrapSigned(slots[i].center - base, totalLen);
        if (direction > 0 && d > 12 && (best === null || d < best)) best = d;
        if (direction < 0 && d < -12 && (best === null || d > best)) best = d;
      }
      if (best !== null) s.snapTargetX = base + best;
    }
  }, []);

  const handlePointerDown = (e) => {
    if (layoutRef.current.mode === 'single') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const s = animRef.current;
    s.pointerId = e.pointerId;
    s.startX = e.clientX;
    s.startY = e.clientY;
    s.lastX = e.clientX;
    s.lastMoveTime = performance.now();
    s.velX = 0;
    s.axis = null;
    s.didDrag = false;
    s.snapTargetX = null;
  };

  const handlePointerMove = (e) => {
    const s = animRef.current;
    if (s.pointerId !== e.pointerId) return;

    const totalDx = e.clientX - s.startX;
    const totalDy = e.clientY - s.startY;

    if (s.axis === null) {
      if (Math.hypot(totalDx, totalDy) < 6) return;
      if (Math.abs(totalDy) > Math.abs(totalDx)) {
        // Vertical gesture on touch: yield to native page scroll.
        s.axis = 'y';
        s.pointerId = null;
        return;
      }
      s.axis = 'x';
      s.isDragging = true;
      s.didDrag = true;
      setIsDraggingUI(true);
      if (e.pointerType === 'mouse' && stageRef.current?.setPointerCapture) {
        try { stageRef.current.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
    }

    if (s.axis !== 'x') return;

    const now = performance.now();
    const stepDx = e.clientX - s.lastX;
    const dt = Math.max(4, now - s.lastMoveTime) / 1000;
    s.lastX = e.clientX;
    s.lastMoveTime = now;

    const currentLayout = layoutRef.current;
    let delta = -stepDx;
    if (currentLayout.mode === 'pair') {
      const outLow = s.scrollX < 0 && delta < 0;
      const outHigh = s.scrollX > currentLayout.maxScroll && delta > 0;
      if (outLow || outHigh) delta *= 0.28;
    }

    s.scrollX += delta;
    const instVel = delta / dt;
    s.velX = s.velX * 0.55 + instVel * 0.45;
  };

  const endDrag = (e) => {
    const s = animRef.current;
    if (s.pointerId !== e.pointerId) return;
    s.pointerId = null;

    if (s.isDragging) {
      s.isDragging = false;
      s.lastDragEndTime = performance.now();
      setIsDraggingUI(false);
      if (stageRef.current?.releasePointerCapture) {
        try { stageRef.current.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      const projected = s.scrollX + Math.max(-900, Math.min(900, s.velX)) * 0.18;
      snapToNearest(projected);
    }
    s.axis = null;
  };

  const handleCardClick = (slot, index) => {
    const s = animRef.current;
    if (s.didDrag || performance.now() - s.lastDragEndTime < 180) {
      s.didDrag = false;
      return;
    }

    if (layoutRef.current.mode === 'single') {
      onOpen(slot.art);
      return;
    }

    const dx = slotDxRef.current[index] ?? 0;
    const centerTolerance = Math.max(28, slot.w * 0.16);
    if (Math.abs(dx) <= centerTolerance) {
      onOpen(slot.art);
      return;
    }

    s.snapTargetX = s.scrollX + dx;
  };

  const handleKeyDown = (e) => {
    if (layoutRef.current.mode === 'single') return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepFocus(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepFocus(-1);
    }
  };

  if (layout.mode === 'single') {
    const slot = layout.slots[0];
    return (
      <div className="home-stage home-stage--single" ref={stageRef}>
        <button
          type="button"
          className="home-frame home-frame--single"
          style={{ width: `${slot.w}px`, height: `${slot.h}px` }}
          onClick={() => onOpen(slot.art)}
          aria-label={`Open ${slot.art.title || 'Untitled'}`}
        >
          <ArtworkImage
            artwork={slot.art}
            eager
            draggable={false}
            imgRef={(el) => { if (el?.complete) recordNaturalRatio(slot.art.id, el); }}
            onLoad={(e) => recordNaturalRatio(slot.art.id, e.currentTarget)}
          />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`home-stage home-stage--carousel${isDraggingUI ? ' home-stage--dragging' : ''}`}
      ref={stageRef}
      role="region"
      aria-roledescription="carousel"
      aria-label="Your artworks"
      onPointerEnter={() => { animRef.current.isHovered = true; }}
      onPointerLeave={(e) => {
        animRef.current.isHovered = false;
        endDrag(e);
      }}
      onFocusCapture={() => { animRef.current.isFocused = true; }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          animRef.current.isFocused = false;
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
    >
      <div className="home-carousel-track">
        {layout.slots.map((slot, index) => (
          <button
            key={slot.key}
            ref={(el) => { cardRefs.current[index] = el; }}
            type="button"
            className="home-frame home-carousel-card"
            style={{ width: `${slot.w}px`, height: `${slot.h}px` }}
            onClick={() => handleCardClick(slot, index)}
            aria-label={`${slot.art.title || 'Untitled'} — select to focus or open`}
          >
            <ArtworkImage
              artwork={slot.art}
              eager={index < count}
              draggable={false}
              imgRef={(el) => { if (el?.complete) recordNaturalRatio(slot.art.id, el); }}
              onLoad={(e) => recordNaturalRatio(slot.art.id, e.currentTarget)}
            />
          </button>
        ))}
      </div>
    </div>
  );
};

export default HomeArtworkCarousel;
