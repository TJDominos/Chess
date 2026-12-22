import React, { useEffect, useState } from 'react';
import type { ChessColor, TableSeat } from '../shared/types';
import { ChessPieceSvg } from './ChessPieceSvg';
import { PlayerAvatar } from './PlayerAvatar';

export interface PlayerHudClockConfig {
  baseMs: number;
  lastTickAtMs: number;
  running: boolean;
  unlimited: boolean;
}

function formatClock(ms: number, unlimited: boolean): string {
  if (unlimited) return '∞';
  const clamped = Math.max(0, ms);
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 10_000 && clamped > 0) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(Math.floor(clamped / 1000)).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const LiveClockBadge: React.FC<PlayerHudClockConfig & { compact?: boolean }> = ({
  baseMs,
  lastTickAtMs,
  running,
  unlimited,
  compact = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!running || unlimited) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [running, unlimited, baseMs, lastTickAtMs]);

  const displayedMs =
    running && !unlimited ? Math.max(0, baseMs - Math.max(0, nowMs - lastTickAtMs)) : baseMs;
  const isLow = !unlimited && displayedMs > 0 && displayedMs <= 20_000;

  return (
    <div
      className={`${
        compact ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm'
      } rounded-lg border font-bold tabular-nums shrink-0 transition-colors ${
        isLow
          ? 'bg-[#FEF2F2] border-[#E89B96] text-[#B83A32]'
          : running
            ? 'bg-[#1E1513] border-[#D8B048] text-[#FBF4E4]'
            : 'bg-[#F4EDE1] border-[#D8CEBD] text-[#3A322C]'
      }`}
    >
      {formatClock(displayedMs, unlimited)}
    </div>
  );
};

interface MatchPlayerHudProps {
  seat: TableSeat;
  color: ChessColor;
  capturedPieces: Array<'p' | 'n' | 'b' | 'r' | 'q' | 'k'>;
  materialAdvantage: number;
  clockConfig: PlayerHudClockConfig | null;
  variant: 'side-card' | 'compact-pill';
}

/**
 * Compact, high-legibility Player & Clock HUD for active matches and replays.
 * - `side-card` (>=md): Enlarged 40px avatar + right-aligned live clock beside the board.
 * - `compact-pill` (<md): Enlarged 32px avatar + right-aligned clock badge anchored snugly to board top/bottom.
 */
export const MatchPlayerHud: React.FC<MatchPlayerHudProps> = ({
  seat,
  color,
  capturedPieces,
  materialAdvantage,
  clockConfig,
  variant,
}) => {
  const capturedColor: ChessColor = color === 'w' ? 'b' : 'w';
  const avatarTone =
    color === 'w'
      ? 'bg-[#FAF4E8] border-[#C8A972] text-[#2A140F]'
      : 'bg-[#2A1713] border-[#6D271C] text-[#FBF4E4]';

  if (variant === 'side-card') {
    return (
      <div className="w-full rounded-xl bg-[#FDFBF7]/95 border border-[#D8CEBD] shadow-[0_4px_14px_rgba(30,21,19,0.07)] p-2.5 flex flex-col gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <PlayerAvatar
            avatarUrl={seat.avatarUrl}
            alt={seat.displayName}
            fallbackText={seat.titleCode}
            className={`w-10 h-10 rounded-full border-2 flex items-center justify-center text-xs font-bold shrink-0 shadow-xs ${avatarTone}`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#1F1A17] truncate leading-tight">
              {seat.displayName}
            </div>
            <div className="text-[11px] text-[#665C52] tabular-nums leading-tight mt-0.5">
              Lv.{seat.level} · {seat.elo}
            </div>
          </div>
        </div>

        {clockConfig !== null && (
          <div className="flex items-center justify-end gap-2">
            {materialAdvantage > 0 && (
              <span className="text-xs font-bold text-[#2E6F4E] tabular-nums mr-auto shrink-0">
                +{materialAdvantage}
              </span>
            )}
            <LiveClockBadge {...clockConfig} />
          </div>
        )}

        {capturedPieces.length > 0 && (
          <div className="flex flex-wrap items-center gap-0.5 pt-1 border-t border-[#ECE4D7]">
            {capturedPieces.slice(0, 10).map((p, idx) => (
              <span key={`${p}-${idx}`} className="w-3 h-3 inline-block">
                <ChessPieceSvg type={p} color={capturedColor} />
              </span>
            ))}
            {clockConfig === null && materialAdvantage > 0 && (
              <span className="text-[11px] font-bold text-[#665C52] tabular-nums ml-auto">
                +{materialAdvantage}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-fit max-w-full flex items-center gap-2.5 px-2.5 py-1 rounded-xl bg-[#FDFBF7]/95 border border-[#D8CEBD] shadow-[0_2px_8px_rgba(30,21,19,0.06)] shrink-0">
      <PlayerAvatar
        avatarUrl={seat.avatarUrl}
        alt={seat.displayName}
        fallbackText={seat.titleCode}
        className={`w-8 h-8 rounded-full border-[1.5px] flex items-center justify-center text-[11px] font-bold shrink-0 shadow-xs ${avatarTone}`}
      />

      <div className="min-w-0 flex flex-col">
        <span className="text-xs font-bold text-[#1F1A17] truncate max-w-[116px] leading-tight">
          {seat.displayName}
        </span>
        <div className="flex items-center gap-1.5 text-[10px] text-[#665C52] tabular-nums leading-tight">
          <span>Lv.{seat.level} · {seat.elo}</span>
          {materialAdvantage > 0 && (
            <span className="font-bold text-[#2E6F4E]">+{materialAdvantage}</span>
          )}
        </div>
      </div>

      {clockConfig !== null && (
        <div className="ml-auto shrink-0">
          <LiveClockBadge {...clockConfig} compact />
        </div>
      )}
    </div>
  );
};
