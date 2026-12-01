import { Button } from '../ui/index.js';

// Placeholder photography cut from the design exports (design/ASSETS.md).
const IMG = '/images/placeholders';

// null = no clean source in the exports, so the CSS gradient fallback shows.
// The first six are the phone layout.
const MOSAIC = [
  '01-windows', '02-orchestra', '03-roses', '04-figure', '05-crossroads', '06-blossom',
  null, '08-sea', '09-couple', '10-butterfly', '11-lily', '12-candle',
];

const STEPS = [
  ['Artwork', 'Begin with one work that holds your attention.'],
  ['Reflection', 'OSCILL proposes visual, emotional and thematic readings.'],
  ['Feedback', 'Agree, reject, or refine. Every correction shapes the next reading.'],
  ['Identity', 'Patterns gather gradually across works and responses — never a permanent label.'],
];

const AUDIENCES = [
  ['artist', 'Artist', 'What is my work revealing about my creative identity?'],
  ['collector', 'Collector', 'What does my collection say about me?'],
  ['enthusiast', 'Enthusiast', 'Why do I like what I like?'],
];

export const Hero = ({ onBegin }) => (
  <section className="lp-hero">
    <picture className="lp-hero-photo">
      <source media="(max-width: 900px)" srcSet={`${IMG}/landing-hero-gallery-mobile.jpg`} />
      <img src={`${IMG}/landing-hero-gallery.jpg`} alt="" />
    </picture>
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
      src={`${IMG}/landing-about-silhouettes.jpg`}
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

export const Mosaic = () => (
  <section className="lp-mosaic" aria-labelledby="lp-mosaic-title">
    <div className="lp-mosaic-grid" aria-hidden="true">
      {MOSAIC.map((name, i) => (
        <div className="lp-tile" key={name || `fallback-${i}`}>
          {name && <img src={`${IMG}/landing-mosaic-${name}.jpg`} alt="" loading="lazy" />}
        </div>
      ))}
    </div>
    <div className="lp-mosaic-copy">
      <h2 id="lp-mosaic-title" className="lp-mosaic-title"><span>Identity </span><span>Expressions</span></h2>
      <span className="lp-mosaic-badge" aria-hidden="true">
        <img src={`${IMG}/wordmark-ll.png`} alt="" />
      </span>
    </div>
  </section>
);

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

export const ForCreatives = () => (
  <section id="for-creatives" className="lp-section lp-for">
    <div className="lp-lead">
      <p className="lp-kicker">Who it&rsquo;s for</p>
      <h2 className="lp-for-title">Different relationships with art. The same instinct to look closer.</h2>
    </div>
    <div className="lp-audiences">
      {AUDIENCES.map(([id, title, question]) => (
        <article className="lp-audience" key={id}>
          <img src={`${IMG}/landing-for-${id}.jpg`} alt="" loading="lazy" />
          <h3 className="lp-audience-title">{title}</h3>
          <p className="lp-audience-text">{question}</p>
        </article>
      ))}
    </div>
  </section>
);

export const BeginClosing = ({ onBegin, onHow }) => (
  <section className="lp-begin">
    <picture className="lp-begin-photo">
      <source media="(max-width: 900px)" srcSet={`${IMG}/landing-begin-curtain-mobile.jpg`} />
      <img src={`${IMG}/landing-begin-curtain.jpg`} alt="" loading="lazy" />
    </picture>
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
