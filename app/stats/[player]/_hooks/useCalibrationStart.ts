import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabaseClient';
import {
  BIG_GAIN,
  BIG_GAIN_DUO,
  SEASON_START_ISO,
  findCalibrationStart,
} from '@/utils/calculatePlacements';

const PAGE = 50;

export function useCalibrationStart(playerId: string, region: string, mode: 'solo' | 'duo') {
  const key = `calib:v4:${SEASON_START_ISO}:${BIG_GAIN}:${BIG_GAIN_DUO}:${playerId}:${region.toUpperCase()}:${mode}`;
  const [result, setResult] = useState<{ key: string; start: string | null }>();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const saved = localStorage.getItem(key);
        if (saved) return setResult({ key, start: saved });
      } catch {}

      const rows: { rating: number; snapshot_time: string }[] = [];
      for (let offset = 0; !cancelled; offset += PAGE) {
        const { data, error } = await supabase
          .from('leaderboard_snapshots')
          .select('rating, snapshot_time')
          .eq('player_id', playerId)
          .eq('region', region.toUpperCase())
          .eq('game_mode', mode === 'duo' ? '1' : '0')
          .gte('snapshot_time', SEASON_START_ISO)
          .order('snapshot_time', { ascending: true })
          .range(offset, offset + PAGE - 1);
        if (error) return;
        rows.push(...data);
        if (data.length < PAGE) break;
      }
      if (cancelled) return;
      const start = findCalibrationStart(rows, mode);
      if (start) {
        try { localStorage.setItem(key, start); } catch {}
      }
      setResult({ key, start });
    }
    load();
    return () => { cancelled = true; };
  }, [key, playerId, region, mode]);

  return result?.key === key ? result.start : undefined;
}
