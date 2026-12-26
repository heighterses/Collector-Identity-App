import { useEffect } from 'react';
import Lenis from 'lenis';

let activeLenis = null;

const isReducedMotion = () => (
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

const galleryEasing = (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t));

/**
 * Mounts a single root Lenis smooth-scroll instance across the app.
 * Automatically disables when `prefers-reduced-motion: reduce` is active,
 * and preserves native touch scrolling on mobile (`syncTouch: false`).
 */
export const useLenisSmoothScroll = () => {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lenis = null;
    let rafId = null;

    const stop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (lenis) {
        lenis.destroy();
        if (activeLenis === lenis) activeLenis = null;
        lenis = null;
      }
    };

    const start = () => {
      if (mq.matches || lenis) return;
      lenis = new Lenis({
        duration: 1.15,
        easing: galleryEasing,
        orientation: 'vertical',
        gestureOrientation: 'vertical',
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 1,
      });
      activeLenis = lenis;

      const raf = (time) => {
        if (!lenis) return;
        lenis.raf(time);
        rafId = window.requestAnimationFrame(raf);
      };
      rafId = window.requestAnimationFrame(raf);
    };

    if (!mq.matches) start();

    const onMotionChange = (event) => {
      if (event.matches) stop();
      else start();
    };

    if (mq.addEventListener) mq.addEventListener('change', onMotionChange);
    else mq.addListener(onMotionChange);

    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onMotionChange);
      else mq.removeListener(onMotionChange);
      stop();
    };
  }, []);
};

/** Scroll smoothly (or immediately on route changes) to the top of the page. */
export const scrollToTop = ({ immediate = true } = {}) => {
  if (typeof window === 'undefined') return;
  if (activeLenis) {
    activeLenis.resize();
    activeLenis.scrollTo(0, { immediate });
    if (immediate) window.scrollTo(0, 0);
    window.requestAnimationFrame(() => activeLenis?.resize());
    return;
  }
  window.scrollTo({
    top: 0,
    behavior: immediate || isReducedMotion() ? 'auto' : 'smooth',
  });
};

/**
 * Scroll smoothly to a section element or DOM id, respecting sticky header height
 * (and `scroll-margin-top`) under both Lenis and native reduced-motion fallback.
 */
export const scrollToSection = (target) => {
  if (typeof window === 'undefined' || !target) return;
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;

  if (activeLenis) {
    const header = document.querySelector('.os-header');
    const scrollMargin = parseFloat(window.getComputedStyle(el).scrollMarginTop) || 0;
    const offset = -(header?.offsetHeight || scrollMargin || 0);
    activeLenis.scrollTo(el, { offset });
    return;
  }

  el.scrollIntoView({
    behavior: isReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
};
