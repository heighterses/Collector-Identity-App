import { useMemo } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { useThemeMode, readSegmentPalette, readToken } from '../utils/useThemeMode.js';

ChartJS.register(ArcElement, Tooltip, Legend);

const buildDonutData = (items, label, palette, borderColor) => {
  if (!items || items.length === 0) return null;
  return {
    labels: items.map(([name]) => name),
    datasets: [{
      label,
      data: items.map(([, count]) => count),
      backgroundColor: items.map((_, i) => palette[i % palette.length]),
      borderColor,
      borderWidth: 2,
    }],
  };
};

const ProfilePieCharts = ({ patterns }) => {
  const mode = useThemeMode();

  const { palette, textSecondary, surface, fontBody } = useMemo(() => ({
    palette: readSegmentPalette(),
    textSecondary: readToken('--text-secondary'),
    surface: readToken('--surface'),
    fontBody: readToken('--font-body') || "'PP Neue Montreal', sans-serif",
  }), [mode]);

  const donutOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: true,
    cutout: '74%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: {
          font: { size: 11, family: fontBody },
          color: textSecondary,
          padding: 14,
          boxWidth: 10,
          boxHeight: 10,
        },
      },
    },
  }), [textSecondary, fontBody]);

  const traitsData = useMemo(
    () => buildDonutData(patterns?.traits, 'Traits', palette, surface),
    [patterns, palette, surface],
  );
  const emotionsData = useMemo(
    () => buildDonutData(patterns?.emotions, 'Emotions', palette, surface),
    [patterns, palette, surface],
  );

  if (!traitsData && !emotionsData) return null;

  return (
    <div className="os-pies">
      {traitsData && (
        <div className="os-pie-card">
          <p className="pg-kicker">Traits distribution</p>
          <div className="os-pie-canvas">
            <Doughnut key={`traits-${mode}`} data={traitsData} options={donutOptions} />
          </div>
        </div>
      )}
      {emotionsData && (
        <div className="os-pie-card">
          <p className="pg-kicker">Emotions distribution</p>
          <div className="os-pie-canvas">
            <Doughnut key={`emotions-${mode}`} data={emotionsData} options={donutOptions} />
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfilePieCharts;
