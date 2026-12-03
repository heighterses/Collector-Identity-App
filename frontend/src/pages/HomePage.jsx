import { useEffect, useState } from 'react';
import { analytics } from '../api.js';
import LibraryEmpty from './LibraryEmpty.jsx';
import HomeNumbers from './HomeNumbers.jsx';
import { ArtworkImage, Button } from '../components/ui/index.js';
import { chipTraits, includedLabels, isIncluded, paragraphs, throughLine, useProfileData, useReflections } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

// Copy for the trait groups the backend can already work out.
const GROUPS = [
  ['persistent', 'Persistent traits', 'A quiet through-line—not fixed, but consistently present.'],
  ['emerging', 'Emerging traits', 'A newer phrase, still gathering meaning through what you add and correct.'],
  ['fading', 'Fading traits', 'Present in earlier works, less so lately.'],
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

const HomePage = ({ artworks, currentUser, onNavigate }) => {
  const reflections = useReflections(artworks);
  const profile = useProfileData(artworks);
  const [returnBehavior, setReturnBehavior] = useState(null);

  useEffect(() => {
    analytics.getReturnBehavior().then(setReturnBehavior).catch(() => {});
  }, []);

  const add = () => onNavigate('add-artwork');
  if (!artworks.length) return <LibraryEmpty kicker="Home · your private archive" onAdd={add} />;

  const [latest, second, third] = artworks;
  const first = artworks.length === 1;
  const open = (art) => onNavigate('artwork', art.id);
  const date = (value) => formatDate(value, currentUser?.timezone || 'UTC', currentUser?.language || 'en');

  const identities = profile?.identities || [];
  const latestTraits = identities.find((i) => i.artwork_id === latest.id)?.traits || [];
  const statement = throughLine(latestTraits) || throughLine(identities.flatMap((i) => i.traits));
  const signals = chipTraits(latestTraits).filter(isIncluded).slice(0, 3);
  // The backend's groups also contain excluded traits and model scores;
  // only traits the user has kept may be shown as theirs.
  const kept = includedLabels(identities);
  const keep = (labels = []) => labels.filter((label) => kept.has(label));
  const dynamics = Object.fromEntries(GROUPS.map(([key]) => [key, keep(profile?.dynamics?.[key])]));
  const groups = GROUPS.filter(([key]) => dynamics[key].length);
  const recurring = keep((profile?.patterns?.traits || []).map(([label]) => label)).slice(0, 3);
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
          <Button variant="text" onClick={() => onNavigate('identity', latest.id)}>View broader identity →</Button>
        </div>
        {statement && <blockquote className="home-statement">“{statement}”</blockquote>}

        {first && signals.length > 0 && (
          <ul className="home-signals">
            {signals.map((t) => (
              <li key={t.id}><span className="trait-state">Early signal</span><h3>{t.label}</h3></li>
            ))}
          </ul>
        )}
        {!first && groups.length > 0 && (
          <div className="home-groups">
            {groups.map(([key, title, note]) => (
              <div key={key} className="home-group">
                <h3>{title}</h3>
                <ul>{dynamics[key].slice(0, 3).map((label) => <li key={label}>{label}</li>)}</ul>
                <p>{note}</p>
              </div>
            ))}
          </div>
        )}
        {!first && !groups.length && recurring.length > 0 && (
          <ul className="home-signals">
            {recurring.map((label) => <li key={label}><span className="trait-state">Recurring</span><h3>{label}</h3></li>)}
          </ul>
        )}
        {profile && !statement && !(first ? signals.length : groups.length || recurring.length) && (
          <p className="home-quiet">Traits appear here once a reflection has been read into your identity.</p>
        )}
      </section>

      <section className="home-works">
        <div className="pg home-section">
          <p className="pg-kicker">{first ? 'Recent artwork · 01' : 'Recent artwork'}</p>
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
                <Button onClick={() => open(latest)}>Open artwork</Button>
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
      ) : latestExcerpt && (
        <section className="pg home-section home-split">
          <button type="button" className="home-latest-art" onClick={() => open(latest)} aria-label={`Open ${latest.title}`}>
            <ArtworkImage artwork={latest} />
          </button>
          <div>
            <p className="pg-kicker">Latest reflection</p>
            <h2>{latest.title || 'Untitled'}</h2>
            <p className="home-excerpt">{latestExcerpt}</p>
            <Button variant="text" onClick={() => open(latest)}>Read the full reflection →</Button>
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
