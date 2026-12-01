import OnboardingShell from './OnboardingShell.jsx';
import { Button, SelectRow } from '../ui/index.js';

/** Wording differs between the desktop and phone frames. */
const Copy = ({ wide, phone }) => (
  <>
    <span className="only-wide">{wide}</span>
    <span className="only-phone">{phone}</span>
  </>
);

// [title, desktop text, phone text]
const PRINCIPLES = [
  ['OSCILL offers reflections',
    'Possible readings of a work’s visual qualities, atmosphere, emotion and themes.',
    'Possible readings of visual qualities, atmosphere, emotion and themes.'],
  ['You remain the authority',
    'Confirm what resonates, reject what does not, or reshape the language in your own words.',
    'Confirm what resonates, reject what does not, or reshape the language.'],
  ['Identity develops over time',
    'Across artworks and responses, patterns gather gradually. Nothing is fixed after one work.',
    'Across artworks and responses, patterns gather gradually. Nothing is fixed.'],
];

export const PERSONAS = [
  { id: 'artist', title: 'Artist', description: 'I create art.' },
  { id: 'collector', title: 'Collector', description: 'I collect art.' },
  { id: 'enthusiast', title: 'Enthusiast', description: 'I simply love art.' },
];

// Fifth option: desktop wording. The phone frame differs (design/QUESTIONS.md).
export const INTENTS = [
  { id: 'taste', title: 'Understand my taste' },
  { id: 'creative-work', title: 'Understand my creative work' },
  { id: 'collection', title: 'Explore my collection' },
  { id: 'patterns', title: 'Discover patterns in what I love' },
  { id: 'change', title: 'See how my taste changes' },
];

const BackForward = ({ onBack, children }) => (
  <>
    <Button variant="outline" className="ob-back" onClick={onBack}>Back</Button>
    {children}
  </>
);

export const WelcomeStep = ({ menuItems, onNext, onLogout }) => (
  <OnboardingShell
    step={1}
    total={4}
    menuItems={menuItems}
    className="ob-split"
    actions={(
      <>
        {/* The frame shows Back here, but there is no earlier step to go to. */}
        <Button variant="text" className="ob-quiet ob-desktop" onClick={onLogout}>Log out</Button>
        <Button onClick={onNext}>Continue</Button>
      </>
    )}
  >
    <div className="ob-intro">
      <h1 className="ob-title">Welcome to <br />OSCILL.</h1>
      <p className="ob-lead">
        You will begin with one artwork. OSCILL learns through the works you respond to—and through{' '}
        <Copy wide="what you say feels true." phone="what you confirm, reject, or reshape." />
      </p>
    </div>
    <ol className="ob-principles">
      {PRINCIPLES.map(([title, wide, phone], i) => (
        <li key={title}>
          <span className="ob-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <div>
            <h2>{title}</h2>
            <p><Copy wide={wide} phone={phone} /></p>
          </div>
        </li>
      ))}
    </ol>
  </OnboardingShell>
);

export const PersonaStep = ({ menuItems, value, onChange, onBack, onNext, saving, error }) => (
  <OnboardingShell
    step={2}
    total={4}
    onBack={onBack}
    menuItems={menuItems}
    className="ob-split"
    actions={(
      <BackForward onBack={onBack}>
        <Button onClick={onNext} disabled={!value || saving}>{saving ? 'Saving…' : 'Continue'}</Button>
      </BackForward>
    )}
  >
    <div className="ob-intro">
      <h1 className="ob-title">How do you <br />engage with art?</h1>
      <p className="ob-lead">Choose the relationship that feels closest today. You can change this later.</p>
      {error && <p className="ob-error" role="alert">{error}</p>}
    </div>
    <div className="ob-options" role="radiogroup" aria-label="How do you engage with art?">
      {PERSONAS.map((p) => (
        <SelectRow
          key={p.id}
          title={p.title}
          description={p.description}
          selected={value === p.id}
          onSelect={() => onChange(p.id)}
        />
      ))}
    </div>
  </OnboardingShell>
);

export const IntentStep = ({ menuItems, values, onToggle, onBack, onNext }) => (
  <OnboardingShell
    step={3}
    total={4}
    onBack={onBack}
    menuItems={menuItems}
    className="ob-split ob-split--intent"
    actions={(
      <BackForward onBack={onBack}>
        <Button onClick={onNext}>Continue</Button>
      </BackForward>
    )}
  >
    <div className="ob-intro">
      <h1 className="ob-title">What are you hoping to understand?</h1>
      <p className="ob-lead">
        Select all that feel relevant. Your answers <Copy wide="simply help" phone="help" /> shape where we look first.
      </p>
      <p className="ob-note">Multiple selections are welcome<span className="only-wide">.</span></p>
    </div>
    <div className="ob-options" role="group" aria-label="What are you hoping to understand?">
      {INTENTS.map((intent) => (
        <SelectRow
          key={intent.id}
          multiple
          title={intent.title}
          selected={values.includes(intent.id)}
          onSelect={() => onToggle(intent.id)}
        />
      ))}
    </div>
  </OnboardingShell>
);

export const FirstArtworkStep = ({ menuItems, onBack, onNext, onSkip }) => (
  <OnboardingShell
    step={4}
    total={4}
    onBack={onBack}
    menuItems={menuItems}
    className="ob-split ob-split--photo"
    actions={(
      <BackForward onBack={onBack}>
        <span className="ob-actions-end">
          <Button variant="text" className="ob-quiet" onClick={onSkip}>Skip for now</Button>
          <Button onClick={onNext}>Add your first artwork</Button>
        </span>
      </BackForward>
    )}
  >
    <div className="ob-intro">
      <h1 className="ob-title">Add something <br />that moves you.</h1>
      <p className="ob-lead">
        It does not need to be artwork you own. It can be something you created, collected,
        encountered, saved—or simply cannot stop thinking about.
      </p>
    </div>
    <div className="ob-photo">
      <img src="/images/placeholders/onboarding-gallery-wall.jpg" alt="Framed photographs on a gallery wall" />
    </div>
    <div className="ob-next">
      <p className="ob-kicker">What happens next</p>
      <p className="ob-statement">OSCILL will look closely, offer a reflection, and invite you to respond.</p>
    </div>
  </OnboardingShell>
);
