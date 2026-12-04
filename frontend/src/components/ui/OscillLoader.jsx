import { useEffect, useState } from 'react';
import frame1 from '../../assets/loader/frame-1.svg';
import frame2 from '../../assets/loader/frame-2.svg';
import frame3 from '../../assets/loader/frame-3.svg';
import frame4 from '../../assets/loader/frame-4.svg';
import frame5 from '../../assets/loader/frame-5.svg';
import frame6 from '../../assets/loader/frame-6.svg';
import frame7 from '../../assets/loader/frame-7.svg';
import frame8 from '../../assets/loader/frame-8.svg';

const FRAMES = [frame1, frame2, frame3, frame4, frame5, frame6, frame7, frame8];
// Per-frame durations (ms): brief hold on frame 5 (completed "oscill" wordmark)
// and a longer pause on frame 8 (completed gold "ll" emblem) before looping.
const FRAME_MS = [135, 135, 135, 135, 420, 150, 150, 600];
const FINAL_INDEX = FRAMES.length - 1;

const getReducedMotion = () => (
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

const OscillLoader = ({ size = 'md', label = 'Loading OSCILL', className = '' }) => {
  const [reducedMotion, setReducedMotion] = useState(getReducedMotion);
  const [frameIndex, setFrameIndex] = useState(() => (getReducedMotion() ? FINAL_INDEX : 0));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => {
      setReducedMotion(event.matches);
      if (event.matches) setFrameIndex(FINAL_INDEX);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setFrameIndex(FINAL_INDEX);
      return undefined;
    }
    const timer = setTimeout(() => {
      setFrameIndex((prev) => (prev + 1) % FRAMES.length);
    }, FRAME_MS[frameIndex]);
    return () => clearTimeout(timer);
  }, [frameIndex, reducedMotion]);

  const activeIndex = reducedMotion ? FINAL_INDEX : frameIndex;
  const classes = ['os-loader', `os-loader--${size}`, className].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      {FRAMES.map((src, idx) => (
        <img
          key={idx}
          src={src}
          alt=""
          width="168"
          height="148"
          draggable={false}
          aria-hidden="true"
          className={`os-loader-frame${idx === activeIndex ? ' os-loader-frame--active' : ''}`}
        />
      ))}
    </div>
  );
};

export default OscillLoader;
