import { computeReflectionMetrics } from '../utils/reflectionMetrics.js';

/**
 * Factual archive measures for Home (no pie charts or implied personality percentages).
 */
const HomeNumbers = ({ artworks, reflections, profile }) => {
  const { worksCount, totalReflections, reflectedWorksCount, coveragePct } =
    computeReflectionMetrics(reflections.list, artworks);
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
      {insight && (
        <div className="home-charts">
          <div>
            <p className="pg-kicker">Observation</p>
            <p className="home-insight">{insight}</p>
          </div>
        </div>
      )}
    </section>
  );
};

export default HomeNumbers;
