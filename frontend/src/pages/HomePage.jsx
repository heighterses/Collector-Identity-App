import { useEffect, useState } from 'react';
import { analytics } from '../api.js';
import HomeNumbers from './HomeNumbers.jsx';
import { ArtworkImage, Button } from '../components/ui/index.js';
import { chipTraits, includedLabels, isIncluded, paragraphs, slugifyTrait, throughLine, useProfileData, useReflections } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

// Client-chosen role quotes for the Empty Home (0 artworks, derived).
const ROLE_QUOTES = {
  artist: {
    before: 'A canvas is a ',
    accent: 'mirror',
    after: ' that holds its memory.',
  },
  collector: {
    before: 'A collection is a private museum of the ',
    accent: 'soul',
    after: '.',
  },
  enthusiast: {
    before: 'What catches your eye is a whisper from your own ',
    accent: 'depths',
    after: '.',
  },
};

// Copy for the trait maturity groups (Persistent, Strengthening, Emerging, Fading).
const GROUPS = [
  ['persistent', 'Persistent traits', 'A quiet through-line—not fixed, but consistently present.'],
  ['strengthening', 'Strengthening traits', 'Gaining presence across your recent works and feedback.'],
  ['emerging', 'Emerging traits', 'A newer phrase, still gathering meaning through what you add and correct.'],
  ['fading', 'Fading traits', 'Present in earlier works, less so lately.'],
];

const CHAT_PROMPTS = [
  'What patterns are emerging?',
  'Has my taste changed?',
];

const Frame = ({ art, main, onOpen }) => (
  <button type="button" className={`home-frame${main ? ' home-frame--main' : ''}`} onClick={onOpen} aria-label={`Open ${art.title}`}>
    <ArtworkImage artwork={art} eager />
  </button>
);

const EmptyFrame = ({ onAdd }) => (
  <button type="button" className="home-frame home-frame--empty" onClick={onAdd}>
    <span className="home-frame-plus" aria-hidden="true">+</span>
    <span>Add another artwork</span>
    <small>Begin revealing what repeats or what changes.</small>
  </button>
);

const EmptyHome = ({ role, onAdd }) => {
  const quote = ROLE_QUOTES[role] || ROLE_QUOTES.collector;
  return (
    <div className="home">
      <section className="home-empty">
        <div className="home-empty-inner">
          <p className="pg-kicker">Home · your private archive</p>
          <blockquote className="home-role-quote">
            “{quote.before}
            <span className="home-quote-accent">{quote.accent}</span>
            {quote.after}”
          </blockquote>
          <p className="home-empty-sub">
            Begin with a work you made, live with, or cannot stop thinking about. OSCILL reads what you notice—never scoring or ranking.
          </p>
          <div className="home-empty-actions">
            <Button arrow onClick={onAdd}>Add your first artwork</Button>
          </div>
        </div>
      </section>
    </div>
  );
};

const HomePage = ({ artworks, currentUser, onNavigate }) => {
  const reflections = useReflections(artworks);
  const profile = useProfileData(artworks);
  const [returnBehavior, setReturnBehavior] = useState(null);

  useEffect(() => {
    analytics.getReturnBehavior().then(setReturnBehavior).catch(() => {});
  }, []);

  const add = () => onNavigate('add-artwork');
  if (!artworks.length) return <EmptyHome role={currentUser?.user_role || currentUser?.role} onAdd={add} />;

  const [latest, second, third] = artworks;
  const first = artworks.length === 1;
  const open = (art) => onNavigate('artwork', art.id);
  const openReflection = (art) => onNavigate('artwork-reflection', art.id);
  const date = (value) => formatDate(value, currentUser?.timezone || 'UTC', currentUser?.language || 'en');

  const identities = profile?.identities || [];
  const latestTraits = identities.find((i) => i.artwork_id === latest.id)?.traits || [];
  const statement = throughLine(latestTraits) || throughLine(identities.flatMap((i) => i.traits));
  const signals = chipTraits(latestTraits).filter(isIncluded).slice(0, 3);
  // The backend's groups also contain excluded traits and model scores;
  // only traits the user has kept may be shown as theirs.
  const kept = includedLabels(identities);
  const keep = (labels = []) => labels.filter((label) => kept.has(label));
  const traitStates = profile?.trait_states || [];
  const traitStatesByLabel = profile?.trait_states_by_label || {};
  const dynamics = Object.fromEntries(GROUPS.map(([key]) => {
    const stateMatch = traitStates
      .filter((ts) => ts.state.toLowerCase() === key && (key === 'fading' ? true : ts.is_confirmed !== false))
      .map((ts) => ts.label);
    return [key, stateMatch.length ? stateMatch : keep(profile?.dynamics?.[key])];
  }));
  const groups = GROUPS.filter(([key]) => dynamics[key].length);
  const recurring = keep((profile?.patterns?.traits || []).map(([label]) => label)).slice(0, 3);
  const keptNewTraits = keep(profile?.trend?.new_traits || []).slice(0, 3);
  const latestReflection = reflections.byArtwork[latest.id] || null;
  const latestExcerpt = paragraphs(latestReflection?.content)[0];

  const subtitle = latest.status === 'processing'
    ? 'OSCILL is looking at your latest work.'
    : first
      ? 'Drawn from one artwork and your first reflection.'
      : dynamics.emerging?.[0]
        ? `${dynamics.emerging[0]} has been appearing in your latest works.`
        : 'Each work you add changes the picture a little.';

  const invitations = first
    ? [
      ['Add a work that feels completely different.', add],
      ['Revisit what you wrote about the first artwork.', () => open(latest)],
      ['Describe what made the image difficult to forget.', () => onNavigate('chat', latest.id)],
    ]
    : [
      ['Add an artwork that challenges the current pattern.', add],
      [`Revisit ${latest.title || 'your latest work'}.`, () => open(latest)],
      ['Ask what your recent works have in common.', () => onNavigate('chat')],
    ];

  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-hero-head">
          <h1>Your Identity is <em>{first ? 'Beginning' : 'Evolving'}</em></h1>
          <p>{subtitle}</p>
        </div>
        <div className="home-wall">
          {first ? <EmptyFrame onAdd={add} /> : <Frame art={second} onOpen={() => open(second)} />}
          <Frame art={latest} main onOpen={() => open(latest)} />
          {third ? <Frame art={third} onOpen={() => open(third)} /> : <EmptyFrame onAdd={add} />}
        </div>
        <div className="home-hero-actions">
          <Button arrow onClick={add}>Add artwork</Button>
          <Button variant="outline" onClick={() => onNavigate('identity', latest.id)}>View broader identity</Button>
        </div>
      </section>

      <section className="pg home-section">
        <div className="home-lead">
          <div>
            <p className="pg-kicker">{first ? 'Identity snapshot · early signals' : 'Identity snapshot'}</p>
            <h2>{first ? 'The first language taking shape around you.' : 'The language taking shape around you.'}</h2>
          </div>
          <div className="home-lead-aside">
            {first && <p className="home-quiet">Drawn from one artwork and your first reflection.</p>}
            <Button variant="text" onClick={() => onNavigate('identity', latest.id)}>View broader identity →</Button>
          </div>
        </div>
        {statement && <blockquote className="home-statement">“{statement}”</blockquote>}

        {first && signals.length > 0 && (
          <ul className="home-signals">
            {signals.map((t) => {
              const meta = traitStatesByLabel[(t.label || '').toLowerCase()];
              const slug = meta?.slug || slugifyTrait(t.label);
              const reason = t.reason || meta?.reason;
              return (
                <li key={t.id}>
                  <span className="trait-state">{meta?.state || 'Early'}</span>
                  <h3>
                    <button
                      type="button"
                      className="home-trait-link"
                      onClick={() => onNavigate('identity-trait', slug)}
                    >
                      {t.label}
                    </button>
                  </h3>
                  {reason && <p className="home-trait-reason">{reason}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {!first && groups.length > 0 && (
          <div className="home-groups">
            {groups.map(([key, title, note]) => (
              <div key={key} className="home-group">
                <h3>{title}</h3>
                <ul>
                  {dynamics[key].slice(0, 3).map((label) => {
                    const meta = traitStatesByLabel[label.toLowerCase()];
                    const slug = meta?.slug || slugifyTrait(label);
                    return (
                      <li key={label}>
                        <button
                          type="button"
                          className="home-trait-link"
                          title={meta?.reason || ''}
                          onClick={() => onNavigate('identity-trait', slug)}
                        >
                          {label}
                        </button>
                        {meta?.reason && <span className="home-trait-reason">{meta.reason}</span>}
                      </li>
                    );
                  })}
                </ul>
                <p>{note}</p>
              </div>
            ))}
          </div>
        )}
        {!first && !groups.length && recurring.length > 0 && (
          <ul className="home-signals">
            {recurring.map((label) => {
              const meta = traitStatesByLabel[label.toLowerCase()];
              const slug = meta?.slug || slugifyTrait(label);
              return (
                <li key={label}>
                  <span className="trait-state">{meta?.state || 'Emerging'}</span>
                  <h3>
                    <button
                      type="button"
                      className="home-trait-link"
                      onClick={() => onNavigate('identity-trait', slug)}
                    >
                      {label}
                    </button>
                  </h3>
                  {meta?.reason && <p className="home-trait-reason">{meta.reason}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {profile && !statement && !(first ? signals.length : groups.length || recurring.length) && (
          <p className="home-quiet">Traits appear here once a reflection has been read into your identity.</p>
        )}
      </section>

      <section className="home-works">
        <div className="pg home-section">
          <p className="pg-kicker">
            {first ? 'Recent artwork · 01' : (
              <>
                <span className="home-kicker-desktop">Recent artwork</span>
                <span className="home-kicker-mobile">Your artwork journal</span>
              </>
            )}
          </p>
          <h2>{first ? 'One work, still in conversation.' : 'Works still in conversation.'}</h2>
          <p className="home-quiet">
            {first ? 'Your first artwork remains the source of every current signal.' : 'The most recent additions to your archive, held here without ranking or score.'}
          </p>
          {first ? (
            <div className="home-single">
              <button type="button" className="home-single-art" onClick={() => open(latest)} aria-label={`Open ${latest.title}`}>
                <ArtworkImage artwork={latest} />
              </button>
              <div>
                <p className="pg-kicker">Artwork 01</p>
                <h3>{latest.title || 'Untitled'}</h3>
                <p className="home-quiet">Added {date(latest.created_at)}</p>
                {latest.description && <blockquote>“{latest.description}”</blockquote>}
                <p className="home-state">
                  {latest.status === 'processing' ? 'Reflection in progress' : latestReflection ? 'Reflection complete' : reflections.loading ? '' : 'Awaiting reflection'}
                </p>
                <div className="home-single-actions">
                  <Button onClick={() => open(latest)}>Open artwork</Button>
                  {latestReflection && (
                    <Button variant="text" onClick={() => openReflection(latest)}>Read reflection →</Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <ul className="home-collage">
              {artworks.slice(0, 7).map((art) => (
                <li key={art.id}>
                  <button type="button" onClick={() => open(art)}>
                    <ArtworkImage artwork={art} />
                    <span className="home-collage-title">{art.title || 'Untitled'}</span>
                    <span className="home-collage-date">{date(art.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!first && <Button variant="text" onClick={() => onNavigate('my-artwork')}>View your archive →</Button>}
        </div>
      </section>

      {first ? (
        <section className="pg home-section home-split">
          <div>
            <p className="pg-kicker">Recent identity change</p>
            <h2>No shift yet.</h2>
          </div>
          <div>
            <h2>Identity needs more than one artwork.</h2>
            <p className="home-quiet">
              A shift appears only when a later artwork reinforces, complicates, or challenges an
              earlier reading. This is the beginning—not the conclusion.
            </p>
            <Button onClick={add}>Add a second artwork</Button>
          </div>
        </section>
      ) : (
        <section className="pg home-section home-split">
          <button type="button" className="home-latest-art" onClick={() => open(latest)} aria-label={`Open ${latest.title}`}>
            <ArtworkImage artwork={latest} />
          </button>
          <div>
            <p className="pg-kicker">Latest reflection</p>
            <h2>{latest.title || 'Untitled'}</h2>
            {keptNewTraits.length > 0 && (
              <p className="home-trend-note">
                New in recent works: {keptNewTraits.join(' · ')}
              </p>
            )}
            <p className="home-excerpt">
              {latestExcerpt || (latest.status === 'processing'
                ? 'OSCILL is reading this artwork now.'
                : 'Open this artwork to generate a reflection and read it into your identity.')}
            </p>
            <div className="home-single-actions">
              {latestReflection && (
                <Button variant="text" onClick={() => openReflection(latest)}>Read short reflection →</Button>
              )}
              <Button variant="text" onClick={() => open(latest)}>Open artwork →</Button>
            </div>
          </div>
        </section>
      )}

      <section className="pg home-section home-split">
        <div>
          <p className="pg-kicker">Continue exploring</p>
          <h2>{first ? 'Give the first signal something to meet.' : 'Follow what unsettles the pattern.'}</h2>
          <p className="home-quiet">These are invitations to look again, not tasks to complete.</p>
        </div>
        <ol className="home-invites">
          {invitations.map(([label, go], i) => (
            <li key={label}>
              <button type="button" onClick={go}>
                <span className="home-invite-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span>{label}</span>
                <span aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="pg home-section home-split">
        <div>
          <p className="pg-kicker">Identity chat</p>
          <h2>{first ? 'Ask OSCILL about this first reflection.' : 'Ask OSCILL about what’s changing.'}</h2>
          <p className="home-quiet">Use conversation to refine the language of your Identity.</p>
          {!first && (
            <ul className="home-chat-prompts">
              {CHAT_PROMPTS.map((prompt) => (
                <li key={prompt}>
                  <button type="button" onClick={() => onNavigate('chat', null, prompt)}>
                    <span>{prompt}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" onClick={() => onNavigate('chat', first ? latest.id : null)}>Open chat</Button>
        </div>
        <div>
          <h2>{first ? 'Continue the journal with one more work.' : 'Continue the journal with one work.'}</h2>
          <Button arrow onClick={add}>{first ? 'Add another artwork' : 'Add artwork'}</Button>
        </div>
      </section>

      <HomeNumbers artworks={artworks} reflections={reflections} profile={profile} returnBehavior={returnBehavior} />
    </div>
  );
};

export default HomePage;
