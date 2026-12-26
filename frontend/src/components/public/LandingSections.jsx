import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/index.js';
import llLogo from '../../assets/ll.svg';
import heroImg from '../../assets/images/hero.webp';
import aboutImg from '../../assets/images/section-2-landing.webp';
import beginImg from '../../assets/images/immersive-background.webp';
import art1 from '../../assets/images/art-1.webp';
import art2 from '../../assets/images/art-2.webp';
import art3 from '../../assets/images/art-3.webp';
import art4 from '../../assets/images/art-4.webp';
import art5 from '../../assets/images/art-5.webp';
import art6 from '../../assets/images/art-6.webp';
import art7 from '../../assets/images/art-7.webp';
import art8 from '../../assets/images/art-8.webp';
import art9 from '../../assets/images/art-9.webp';
import art10 from '../../assets/images/art-10.webp';
import art11 from '../../assets/images/art-11.webp';
import art12 from '../../assets/images/art-12.webp';
import forArtist from '../../assets/images/for-artist.webp';
import forArtistColor from '../../assets/images/for-artist-color.webp';
import forCollector from '../../assets/images/for-collector.webp';
import forCollectorColor from '../../assets/images/for-collector-color.webp';
import forEnthusiast from '../../assets/images/for-enthusiast.webp';
import forEnthusiastColor from '../../assets/images/for-enthusiast-color.webp';

// All 12 hi-res mosaic tiles (the first six are the phone layout).
const MOSAIC = [
  ['art-1', art1],
  ['art-2', art2],
  ['art-3', art3],
  ['art-4', art4],
  ['art-5', art5],
  ['art-6', art6],
  ['art-7', art7],
  ['art-8', art8],
  ['art-9', art9],
  ['art-10', art10],
  ['art-11', art11],
  ['art-12', art12],
];

const STEPS = [
  ['Artwork', 'Begin with one work that holds your attention.'],
  ['Reflection', 'OSCILL proposes visual, emotional and thematic readings.'],
  ['Feedback', 'Agree, reject, or refine. Every correction shapes the next reading.'],
  ['Identity', 'Patterns gather gradually across works and responses — never a permanent label.'],
];

const AUDIENCES = [
  ['artist', 'Artist', 'What is my work revealing about my creative identity?', forArtist, forArtistColor],
  ['collector', 'Collector', 'What does my collection say about me?', forCollector, forCollectorColor],
  ['enthusiast', 'Enthusiast', 'Why do I like what I like?', forEnthusiast, forEnthusiastColor],
];

const usePrefersReducedMotion = () => {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReduced(event.matches);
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

export const Hero = ({ onBegin }) => (
  <section className="lp-hero">
    <div className="lp-hero-photo">
      <img src={heroImg} alt="" />
    </div>
    <div className="lp-hero-copy">
      <h1 className="lp-hero-title">
        <span>The <em>Art</em> of </span>
        <span>Knowing <em>Yourself</em></span>
      </h1>
      <p className="lp-hero-text">Begin with one artwork. Discover the patterns beneath your attention.</p>
      <Button onClick={onBegin}>Begin your identity</Button>
    </div>
  </section>
);

export const About = () => (
  <section id="about" className="lp-section lp-about">
    <p className="lp-kicker lp-about-kicker">What it is</p>
    <h2 className="lp-about-title">Understanding begins with the art you cannot stop thinking about.</h2>
    <p className="lp-about-note">Not a questionnaire. Not a personality test.</p>
    <img
      className="lp-about-photo"
      src={aboutImg}
      alt="Visitors looking at framed photographs in a gallery"
      loading="lazy"
    />
    <p className="lp-about-text">
      Add a work that stays with you. OSCILL reflects on its visual qualities, emotions, themes and
      atmosphere; then offers possible reasons for the attraction. Your responses create language for
      recurring patterns. You remain the authority on what feels true.
    </p>
  </section>
);

export const Mosaic = () => {
  const sectionRef = useRef(null);
  const stageRef = useRef(null);
  const gridRef = useRef(null);
  const tileRefs = useRef([]);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const grid = gridRef.current;
    const tiles = tileRefs.current;
    if (!section || !stage || !grid) return undefined;

    if (reducedMotion) {
      tiles.forEach((el) => {
        if (!el) return;
        el.style.transform = '';
        el.style.opacity = '';
        el.style.zIndex = '';
      });
      return undefined;
    }

    let metrics = [];
    let currentP = 0;
    let targetP = 0;
    let rafId = null;
    let lastTime = 0;

    const measure = () => {
      const gridW = grid.clientWidth;
      const gridH = grid.clientHeight;
      let minDist = Infinity;
      let maxDist = 0;

      const raw = tiles.map((el, i) => {
        if (!el || el.offsetWidth === 0) return { hidden: true };
        const cx = el.offsetLeft + el.offsetWidth / 2;
        const cy = el.offsetTop + el.offsetHeight / 2;
        const tx = gridW / 2 - cx;
        const ty = gridH / 2 - cy;
        const dist = Math.hypot(tx, ty);
        const isMiddleRow = Math.abs(ty) < el.offsetHeight * 0.5;
        el.style.zIndex = isMiddleRow ? '2' : '1';
        if (dist < minDist) minDist = dist;
        if (dist > maxDist) maxDist = dist;
        return { hidden: false, el, tx, ty, dist, i };
      });

      const distRange = maxDist - minDist;
      metrics = raw.map((item) => {
        if (item.hidden) return item;
        const radialRank = distRange > 0 ? (item.dist - minDist) / distRange : 0;
        const delay = Math.min(0.28, radialRank * 0.25 + (item.i % 3) * 0.015);
        return { hidden: false, el: item.el, tx: item.tx, ty: item.ty, delay };
      });
    };

    const computeTargetProgress = () => {
      const vh = window.innerHeight || 1;
      if (window.innerWidth > 900) {
        const sectionRect = section.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        const stickyTop = parseFloat(window.getComputedStyle(stage).top) || 84;
        const pinnedTravel = Math.max(1, sectionRect.height - stageRect.height);
        const leadIn = vh * 0.16;
        const leadOut = vh * 0.10;
        const scrolled = stickyTop + leadIn - sectionRect.top;
        const runwayP = Math.max(0, Math.min(1, scrolled / (pinnedTravel + leadIn + leadOut)));

        if (runwayP <= 0.45) {
          const u = runwayP / 0.45;
          return u * u * (3 - 2 * u);
        }
        if (runwayP <= 0.72) {
          return 1;
        }
        const u = (1 - runwayP) / 0.28;
        return u * u * (3 - 2 * u);
      }

      const rect = grid.getBoundingClientRect();
      const gridCenter = rect.top + rect.height / 2;
      const distFromCenter = Math.abs(gridCenter - vh * 0.5);
      const dwellRadius = vh * 0.11;
      const travelRange = Math.max(vh * 0.43, rect.height * 0.42);
      const raw = 1 - Math.max(0, Math.min(1, (distFromCenter - dwellRadius) / travelRange));
      return raw * raw * (3 - 2 * raw);
    };

    const applyProgress = (p) => {
      const pullX = 0.92;
      const pullY = 0.94;
      const minScale = 0.35;
      const minOpacity = 0.20;

      for (let i = 0; i < metrics.length; i += 1) {
        const m = metrics[i];
        if (!m || m.hidden) continue;
        const t = p <= m.delay ? 0 : Math.min(1, (p - m.delay) / (1 - m.delay));
        const e = 1 - Math.pow(1 - t, 3);
        const x = m.tx * pullX * (1 - e);
        const y = m.ty * pullY * (1 - e);
        const scale = minScale + (1 - minScale) * e;
        const opacity = minOpacity + (1 - minOpacity) * Math.min(1, t / 0.75);

        m.el.style.transform = t >= 0.999
          ? 'translate3d(0px, 0px, 0px) scale(1)'
          : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`;
        m.el.style.opacity = t >= 0.999 ? '1' : opacity.toFixed(3);
      }
    };

    const tick = (now) => {
      const dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;
      const diff = targetP - currentP;

      if (Math.abs(diff) < 0.0005) {
        currentP = targetP;
        applyProgress(currentP);
        rafId = null;
        lastTime = 0;
        return;
      }

      const alpha = 1 - Math.exp(-18 * dt);
      currentP += diff * alpha;
      applyProgress(currentP);
      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (rafId === null) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onScroll = () => {
      targetP = computeTargetProgress();
      scheduleTick();
    };

    const onResize = () => {
      measure();
      targetP = computeTargetProgress();
      currentP = targetP;
      applyProgress(currentP);
    };

    measure();
    targetP = computeTargetProgress();
    currentP = targetP;
    applyProgress(currentP);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(grid);
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <section className="lp-mosaic" ref={sectionRef} aria-labelledby="lp-mosaic-title">
      <div className="lp-mosaic-stage" ref={stageRef}>
        <div className="lp-mosaic-grid" ref={gridRef} aria-hidden="true">
          {MOSAIC.map(([id, src], index) => (
            <div
              className="lp-tile"
              key={id}
              ref={(el) => { tileRefs.current[index] = el; }}
            >
              <img src={src} alt="" decoding="async" />
            </div>
          ))}
        </div>
        <div className="lp-mosaic-copy">
          <h2 id="lp-mosaic-title" className="lp-mosaic-title"><span>Identity </span><span>Expressions</span></h2>
          <span className="lp-mosaic-badge" aria-hidden="true">
            <img src={llLogo} alt="" />
          </span>
        </div>
      </div>
    </section>
  );
};

export const HowItWorks = () => (
  <section id="how-it-works" className="lp-section lp-how">
    <div className="lp-lead">
      <p className="lp-kicker">How it works</p>
      <h2 className="lp-how-title">The longer you look, the more precise the reflection becomes.</h2>
    </div>
    <ol className="lp-steps">
      {STEPS.map(([title, text], i) => (
        <li className="lp-step" key={title}>
          <span className="lp-step-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <h3 className="lp-step-title">{title} <span aria-hidden="true">→</span></h3>
          <p className="lp-step-text">{text}</p>
        </li>
      ))}
    </ol>
    <p className="lp-how-foot">
      Every response shapes what OSCILL remembers. Identity is an evolving conversation
      <span className="only-wide">, never a permanent label after one artwork</span>.
    </p>
  </section>
);

export const ForCreatives = () => {
  const reducedMotion = usePrefersReducedMotion();
  const audiencesRef = useRef(null);
  const cardRefs = useRef([]);
  const mediaRefs = useRef([]);
  const baseImgRefs = useRef([]);
  const colorImgRefs = useRef([]);
  const titleRefs = useRef([]);
  const textRefs = useRef([]);

  useEffect(() => {
    const clearCardStyles = () => {
      for (let i = 0; i < AUDIENCES.length; i += 1) {
        if (mediaRefs.current[i]) mediaRefs.current[i].style.clipPath = '';
        if (baseImgRefs.current[i]) baseImgRefs.current[i].style.transform = '';
        if (colorImgRefs.current[i]) colorImgRefs.current[i].style.transform = '';
        if (titleRefs.current[i]) {
          titleRefs.current[i].style.opacity = '';
          titleRefs.current[i].style.transform = '';
        }
        if (textRefs.current[i]) {
          textRefs.current[i].style.opacity = '';
          textRefs.current[i].style.transform = '';
        }
      }
    };

    if (reducedMotion) {
      clearCardStyles();
      return undefined;
    }

    const currentP = AUDIENCES.map(() => 0);
    const targetP = AUDIENCES.map(() => 0);
    let rafId = null;
    let lastTime = 0;

    const computeTargets = () => {
      const vh = window.innerHeight || 1;
      const startY = vh * 0.85;
      const span = vh * 0.50;
      const isDesktop = window.innerWidth > 900;

      if (isDesktop && audiencesRef.current) {
        const rect = audiencesRef.current.getBoundingClientRect();
        const baseP = Math.max(0, Math.min(1, (startY - rect.top) / span));
        for (let i = 0; i < AUDIENCES.length; i += 1) {
          const offset = i * 0.08;
          targetP[i] = Math.max(0, Math.min(1, (baseP - offset) / (1 - 0.16)));
        }
      } else {
        for (let i = 0; i < AUDIENCES.length; i += 1) {
          const cardEl = cardRefs.current[i];
          if (!cardEl) continue;
          const rect = cardEl.getBoundingClientRect();
          targetP[i] = Math.max(0, Math.min(1, (startY - rect.top) / span));
        }
      }
    };

    const applyCard = (i, p) => {
      const e = 1 - Math.pow(1 - p, 2.2);
      const clipBottom = (1 - e) * 100;
      const media = mediaRefs.current[i];
      if (media) {
        media.style.clipPath = e >= 0.999 ? 'inset(0 0 0% 0)' : `inset(0 0 ${clipBottom.toFixed(2)}% 0)`;
      }

      const scaleVal = 1.12 - 0.12 * e;
      const imgTransform = e >= 0.999 ? 'scale(1)' : `scale(${scaleVal.toFixed(4)})`;
      if (baseImgRefs.current[i]) baseImgRefs.current[i].style.transform = imgTransform;
      if (colorImgRefs.current[i]) colorImgRefs.current[i].style.transform = imgTransform;

      const cp = Math.max(0, Math.min(1, (p - 0.20) / 0.80));
      const ce = 1 - Math.pow(1 - cp, 2.2);
      const ty = (1 - ce) * 14;
      const captionOpacity = ce >= 0.999 ? '1' : ce.toFixed(3);
      const captionTransform = ce >= 0.999 ? 'translate3d(0, 0px, 0)' : `translate3d(0, ${ty.toFixed(2)}px, 0)`;

      if (titleRefs.current[i]) {
        titleRefs.current[i].style.opacity = captionOpacity;
        titleRefs.current[i].style.transform = captionTransform;
      }
      if (textRefs.current[i]) {
        textRefs.current[i].style.opacity = captionOpacity;
        textRefs.current[i].style.transform = captionTransform;
      }
    };

    const tick = (now) => {
      const dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;
      const alpha = 1 - Math.exp(-14 * dt);
      let active = false;

      for (let i = 0; i < AUDIENCES.length; i += 1) {
        const diff = targetP[i] - currentP[i];
        if (Math.abs(diff) < 0.0005) {
          currentP[i] = targetP[i];
        } else {
          currentP[i] += diff * alpha;
          active = true;
        }
        applyCard(i, currentP[i]);
      }

      if (active) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        lastTime = 0;
      }
    };

    const scheduleTick = () => {
      if (rafId === null) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onScroll = () => {
      computeTargets();
      scheduleTick();
    };

    const onResize = () => {
      computeTargets();
      for (let i = 0; i < AUDIENCES.length; i += 1) {
        currentP[i] = targetP[i];
        applyCard(i, currentP[i]);
      }
    };

    computeTargets();
    for (let i = 0; i < AUDIENCES.length; i += 1) {
      currentP[i] = targetP[i];
      applyCard(i, currentP[i]);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <section id="for-creatives" className="lp-section lp-for">
      <div className="lp-lead">
        <p className="lp-kicker">Who it&rsquo;s for</p>
        <h2 className="lp-for-title">Different relationships with art. The same instinct to look closer.</h2>
      </div>
      <div className="lp-audiences" ref={audiencesRef}>
        {AUDIENCES.map(([id, title, question, defaultSrc, colorSrc], index) => (
          <article
            className="lp-audience"
            key={id}
            tabIndex={0}
            ref={(el) => { cardRefs.current[index] = el; }}
          >
            <div className="lp-audience-media" ref={(el) => { mediaRefs.current[index] = el; }}>
              <img
                className="lp-audience-img"
                src={defaultSrc}
                alt=""
                decoding="async"
                ref={(el) => { baseImgRefs.current[index] = el; }}
              />
              <img
                className="lp-audience-img lp-audience-img--color"
                src={colorSrc}
                alt=""
                decoding="async"
                aria-hidden="true"
                ref={(el) => { colorImgRefs.current[index] = el; }}
              />
            </div>
            <h3 className="lp-audience-title" ref={(el) => { titleRefs.current[index] = el; }}>{title}</h3>
            <p className="lp-audience-text" ref={(el) => { textRefs.current[index] = el; }}>{question}</p>
          </article>
        ))}
      </div>
    </section>
  );
};

export const BeginClosing = ({ onBegin, onHow }) => (
  <section className="lp-begin">
    <div className="lp-begin-photo">
      <img src={beginImg} alt="" loading="lazy" />
    </div>
    <div className="lp-begin-copy">
      <p className="lp-kicker">The pattern beneath your attention</p>
      <h2 className="lp-begin-title"><span>Begin with </span><span>one <em>Artwork</em></span></h2>
      <p className="lp-begin-text">
        No finished collection or art expertise needed. Only a work that makes you pause.
      </p>
      <div className="lp-begin-actions">
        <Button onClick={onBegin}>Begin your identity</Button>
        <Button variant="outline" onClick={onHow}>See how it works</Button>
      </div>
    </div>
  </section>
);
