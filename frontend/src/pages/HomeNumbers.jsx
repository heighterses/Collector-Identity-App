import ProfilePieCharts from '../components/ProfilePieCharts.jsx';
import { computeReflectionMetrics } from '../utils/reflectionMetrics.js';

/**
 * The old dashboard's measures. The design has no frame for them, so they stay
 * here until the Profile area is rebuilt.
 */
const HomeNumbers = ({ artworks, reflections, profile, returnBehavior }) => {
  const { worksCount, totalReflections, reflectedWorksCount, coveragePct } =
    computeReflectionMetrics(reflections.list, artworks);
  const tone = profile?.patterns?.emotions?.[0]?.[0] || null;
  const insight = profile?.insights?.[0] || null;
  const now = new Date();
  const thisMonth = artworks.filter((a) => {
    const d = new Date(a.created_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  const pending = reflections.loading;
  const numbers = [
    ['Works', worksCount, 'in your collection'],
    ['Reflections', pending ? '—' : totalReflections, pending ? 'loading…' : `${reflectedWorksCount} of ${worksCount} works`],
    ['Reflection coverage', pending ? '—' : `${coveragePct}%`, 'of works reflected on'],
    ...(tone ? [['Dominant tone', tone, 'most common emotion']] : []),
    ['This month', `+${thisMonth}`, 'new additions'],
  ];

  return (
    <section className="pg home-section home-numbers" aria-labelledby="home-numbers-title">
      <p className="pg-kicker">Your archive in numbers</p>
      <h2 id="home-numbers-title">Measures, not scores.</h2>
      <dl className="home-metrics">
        {numbers.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            <dd className="home-metric-note">{note}</dd>
          </div>
        ))}
      </dl>
      {(profile?.patterns || insight) && (
        <div className="home-charts">
          {profile?.patterns && <div><ProfilePieCharts patterns={profile.patterns} /></div>}
          {insight && (
            <div>
              <p className="pg-kicker">AI insight</p>
              <p className="home-insight">{insight}</p>
            </div>
          )}
        </div>
      )}
      {returnBehavior?.share_2plus_in_window != null && (
        <p className="home-quiet">
          {(returnBehavior.share_2plus_in_window * 100).toFixed(0)}% of collectors have 2+ artworks within 30 days
        </p>
      )}
    </section>
  );
};

export default HomeNumbers;
