'use client';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Label } from 'recharts';
import RatingTooltip from './RatingTooltip';
import { DateTime } from 'luxon';
import { dedupData } from '@/utils/getDedupData';
import { useEffect, useState } from 'react';

interface Props {
  data: { snapshot_time: string; rating: number }[];
  playerName: string;
  placements: number[];
  calibrationStart: string | null | undefined;
}

interface CalibrationDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: { snapshot_time: string };
}

function useIsSmallScreen() {
  const [isSmall, setIsSmall] = useState(false);

  useEffect(() => {
    function handleResize() {
      setIsSmall(window.innerWidth <= 640);
    }
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return isSmall;
}

export default function PlayerGraph({ data, playerName, placements, calibrationStart }: Props) {
  data = dedupData(data);
  const linkColor = 'var(--link)';
  const mutedForegroundColor = 'var(--muted-foreground)';
  // Check if all ratings are the same
  const allSameRating = data.every(d => d.rating === data[0].rating);
  const isSmallScreen = useIsSmallScreen();
  
  if (allSameRating) {
    // Find the earliest timestamp with this rating
    const earliestEntry = data.reduce((earliest, current) => {
      return DateTime.fromISO(current.snapshot_time) < DateTime.fromISO(earliest.snapshot_time) 
        ? current 
        : earliest;
    }, data[0]);

    const formattedDate = DateTime.fromISO(earliestEntry.snapshot_time).toLocaleString({
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    });

    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-center px-4">
        {playerName} didn&apos;t play any games during this period but they achieved rating {earliestEntry.rating} on {formattedDate}
      </div>
    );
  }

  const uniqueDatesLength = (new Set(data.map((d) => new Date(d.snapshot_time).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric'}) ))).size;

  // Determine if the first two snapshots span different days
  const twoDaysOnlyAndDifferent = uniqueDatesLength <= 2 && data.length >= 2 &&
    new Date(data[0].snapshot_time).toDateString() !== new Date(data[1].snapshot_time).toDateString();

  // Determine view mode for labeling
  const viewMode: 'hour' | 'weekday' | 'monthDay' = twoDaysOnlyAndDifferent
    ? 'hour'
    : uniqueDatesLength <= 8
      ? 'weekday'
      : 'monthDay';

  const formattedData = data.map((d, i) => {
    const dt = new Date(d.snapshot_time);
    let dateLabel: string;

    switch (viewMode) {
      case 'hour':
        dateLabel = dt.toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
        });
        break;
      case 'weekday':
        dateLabel = dt.toLocaleDateString('en-US', {
          weekday: 'short',
        });
        break;
      default: // monthDay
        dateLabel = dt.toLocaleDateString('en-US', {
          month: 'numeric',
          day: 'numeric',
        });
    }

    return {
      date: dateLabel,
      rating: d.rating,
      snapshot_time: d.snapshot_time,
      prevRating: i > 0 ? data[i - 1].rating : null,
      placement: i > 0 && placements[i - 1] !== undefined ? placements[i - 1] : null,
    };
  });

  const tickInterval = Math.ceil(formattedData.length / 10); // Show ~10 ticks max

  // Determine X-axis label based on the span
  const axisLabel = viewMode === 'hour'
    ? 'Time(HH) in PT'
    : ''

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart
        data={formattedData}
        margin={{ right: 10, bottom: 10, top: 10 }}
      >
        <XAxis
          dataKey="date"
          tick={{ fill: mutedForegroundColor }}
          axisLine={{ stroke: mutedForegroundColor }}
          tickLine={{ stroke: mutedForegroundColor }}
          tickFormatter={(value, index) => {
            if (viewMode === 'hour') {
              return (index > 0 && formattedData[index - 1].date !== value) ? value : '';
            } else if (viewMode === 'weekday') {
              return (index > 0 && formattedData[index - 1].date !== value) ? value : '';
            } else {
              return (index === 0 || formattedData[index - 1].date !== value) ? value : '';
            }
          }}
          interval={viewMode === 'monthDay' ? tickInterval : 0}
          angle={isSmallScreen ? -30 : 0}
        >
          <Label value={axisLabel} position="insideBottom" dy={10} fill={mutedForegroundColor} />
        </XAxis>
        <YAxis
          domain={['dataMin', 'dataMax']}
          tick={{ fill: mutedForegroundColor }}
          axisLine={{ stroke: mutedForegroundColor }}
          tickLine={{ stroke: mutedForegroundColor }}
          tickFormatter={(value) => Math.round(value).toString()}
        />
        <Tooltip content={<RatingTooltip />} />
        <Line
          type="monotone"
          dataKey="rating"
          stroke={linkColor}
          dot={(props: CalibrationDotProps) => {
            const isCalibrationPoint = props.payload?.snapshot_time === calibrationStart;
            return (
              <circle
                key={props.index}
                cx={props.cx}
                cy={props.cy}
                r={isCalibrationPoint ? 5 : 3}
                fill={isCalibrationPoint ? '#a855f7' : linkColor}
                stroke={isCalibrationPoint ? '#a855f7' : linkColor}
              />
            );
          }}
          activeDot={{ fill: linkColor, stroke: linkColor }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
