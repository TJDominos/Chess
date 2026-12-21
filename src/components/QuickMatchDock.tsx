import React from 'react';
import { Clock, Play, Shuffle } from 'lucide-react';
import {
  TIME_CONTROLS,
  type BotLevel,
  type SidePreference,
  type TimeControlId,
} from '../shared/types';
import { formatTimeControlHuman, type TranslationDict } from '../i18n/translations';
import {
  QUICK_CLOCK_OPTIONS,
  QUICK_OPPONENT_STEPS,
  QUICK_SIDE_OPTIONS,
  clockToOptionIndex,
  formatCompactClockToken,
  opponentToStepIndex,
  sideToOptionIndex,
  stepIndexToOpponent,
  type QuickOpponentId,
} from '../utils/quickMatchOptions';
import { ChessPieceSvg } from './ChessPieceSvg';

export type { QuickOpponentId };

interface QuickMatchDockProps {
  t: TranslationDict;
  selectedOpponent: QuickOpponentId;
  onSelectOpponent: (id: QuickOpponentId) => void;
  selectedSide: SidePreference;
  onSelectSide: (side: SidePreference) => void;
  selectedClock: TimeControlId;
  onSelectClock: (tc: TimeControlId) => void;
  onStartMatch: (opts: {
    botLevel: BotLevel;
    timeControlId: TimeControlId;
    sidePreference: SidePreference;
    rated: boolean;
  }) => void;
  showMoveGuides: boolean;
  onToggleMoveGuides: () => void;
  showThreatAlerts: boolean;
  onToggleThreatAlerts: () => void;
  highlighted?: boolean;
  onInteract?: () => void;
}

const DIFFICULTY_ACCENTS: Record<
  QuickOpponentId,
  { text: string; fill: string; border: string }
> = {
  novice: {
    text: 'text-[#1E6A5E]',
    fill: 'bg-[#267D6F]',
    border: 'border-[#267D6F]',
  },
  club: {
    text: 'text-[#A6600F]',
    fill: 'bg-[#C87A19]',
    border: 'border-[#C87A19]',
  },
  tactician: {
    text: 'text-[#9A252A]',
    fill: 'bg-[#A82C31]',
    border: 'border-[#A82C31]',
  },
};

const SIDE_THUMB_STYLES: Record<SidePreference, string> = {
  white: 'bg-white border border-[#1F1A17]/25 shadow-sm',
  black: 'bg-[#1C1412] border border-[#C89F3C]/75 shadow-sm',
  random: 'bg-[#D4A63B] border border-[#9E7820]/70 shadow-sm',
};

export const QuickMatchDock: React.FC<QuickMatchDockProps> = ({
  t,
  selectedOpponent,
  onSelectOpponent,
  selectedSide,
  onSelectSide,
  selectedClock,
  onSelectClock,
  onStartMatch,
  showMoveGuides,
  onToggleMoveGuides,
  showThreatAlerts,
  onToggleThreatAlerts,
  highlighted = false,
  onInteract,
}) => {
  const stepIdx = opponentToStepIndex(selectedOpponent);
  const stepPct = stepIdx * 50;
  const activeAccent = DIFFICULTY_ACCENTS[selectedOpponent];

  const sideIdx = sideToOptionIndex(selectedSide);
  const clockIdx = clockToOptionIndex(selectedClock);

  const difficultyLabels: Record<QuickOpponentId, string> = {
    novice: t.playPanel.novice,
    club: t.playPanel.club,
    tactician: t.playPanel.tactician,
  };

  const handlePlay = () => {
    onInteract?.();
    onStartMatch({
      botLevel: selectedOpponent,
      timeControlId: selectedClock,
      sidePreference: selectedSide,
      rated: true,
    });
  };

  return (
    <div
      data-highlighted={highlighted ? 'true' : 'false'}
      onPointerDown={() => {
        if (highlighted) onInteract?.();
      }}
      className={`w-full shrink-0 rounded-2xl overflow-hidden transition-all duration-300 ${
        highlighted
          ? 'bg-[#FFFDF8] border-2 border-[#216342] ring-4 ring-[#D8B048]/45 shadow-[0_0_28px_rgba(216,176,72,0.45),0_10px_24px_rgba(33,99,66,0.22)] -translate-y-0.5'
          : 'bg-[#FDFBF7] border border-[#D8CEBD] shadow-[0_6px_18px_rgba(30,21,19,0.08)]'
      }`}
    >
      {/* Band 1: Tactile Match Controls — Distinct UI Metaphors per Control Group */}
      <div className="px-2.5 py-1.5 sm:px-3 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2.5">
        {/* Top Row on Narrow Mobile / Left Half on Medium+Desktop: Difficulty Slider + Side Disc Switch */}
        <div className="flex items-center gap-2 md:flex-[1.35] min-w-0">
          {/* 1. Difficulty Stepped Range Slider (滑条 + 滑块) */}
          <div className="flex-1 min-w-[116px] flex flex-col gap-0.5">
            <div className="flex items-center justify-between px-0.5">
              {QUICK_OPPONENT_STEPS.map((id) => {
                const isActive = selectedOpponent === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectOpponent(id)}
                    aria-pressed={isActive}
                    className={`text-[11px] leading-none py-0.5 px-1 rounded transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/35 ${
                      isActive
                        ? `font-bold ${DIFFICULTY_ACCENTS[id].text}`
                        : 'font-medium text-[#7D7267] hover:text-[#1F1A17]'
                    }`}
                  >
                    {difficultyLabels[id]}
                  </button>
                );
              })}
            </div>

            <div className="relative h-5 flex items-center px-2">
              {/* Recessed Track */}
              <div className="w-full h-1.5 rounded-full bg-[#E5DCCD] relative overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ease-out ${activeAccent.fill}`}
                  style={{ width: `${Math.max(8, stepPct)}%` }}
                />
              </div>

              {/* 3 Stop Detents */}
              <div
                className="absolute inset-x-2 flex items-center justify-between pointer-events-none"
                aria-hidden="true"
              >
                {QUICK_OPPONENT_STEPS.map((id, idx) => (
                  <span
                    key={id}
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      idx <= stepIdx ? 'bg-white/90' : 'bg-[#C4B8A5]'
                    }`}
                  />
                ))}
              </div>

              {/* Tactile Sliding Thumb */}
              <span
                aria-hidden="true"
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 shadow-[0_2px_6px_rgba(30,21,19,0.22)] pointer-events-none transition-all duration-200 ease-out ${activeAccent.border}`}
                style={{ left: `calc(8px + (100% - 16px) * ${stepIdx / 2})` }}
              />

              {/* Native Accessible Range Input (Supports Drag, Touch Scrub & Keyboard Arrows) */}
              <input
                type="range"
                min={0}
                max={2}
                step={1}
                value={stepIdx}
                aria-label={t.playPanel.opponentLabel}
                aria-valuetext={difficultyLabels[selectedOpponent]}
                onChange={(e) => onSelectOpponent(stepIndexToOpponent(Number(e.target.value)))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
              />
            </div>
          </div>

          <div className="hidden md:block w-px h-7 bg-[#E2D8C7] shrink-0" aria-hidden="true" />

          {/* 2. Side Icon-Only Sliding Disc Switch (棋子滑动圆盘开关) */}
          <div
            role="group"
            aria-label={t.modal.side}
            className="relative w-[108px] h-8 sm:h-9 shrink-0 rounded-full bg-[#ECE3D4] border border-[#D4C7B4] p-0.5 grid grid-cols-3 items-center"
          >
            {/* Animated Sliding Disc */}
            <span
              aria-hidden="true"
              className={`absolute top-0.5 left-0.5 bottom-0.5 w-[34px] rounded-full transition-transform duration-200 ease-out pointer-events-none ${SIDE_THUMB_STYLES[selectedSide]}`}
              style={{ transform: `translateX(${sideIdx * 34}px)` }}
            />

            {QUICK_SIDE_OPTIONS.map((sideOpt) => {
              const active = selectedSide === sideOpt;
              const label =
                sideOpt === 'white'
                  ? t.common.white
                  : sideOpt === 'black'
                    ? t.common.black
                    : t.common.auto;
              return (
                <button
                  key={sideOpt}
                  type="button"
                  onClick={() => onSelectSide(sideOpt)}
                  aria-label={label}
                  title={label}
                  aria-pressed={active}
                  className="relative z-10 h-full w-full rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C89F3C]/60"
                >
                  {sideOpt === 'random' ? (
                    <Shuffle
                      className={`w-3.5 h-3.5 transition-colors ${
                        active ? 'text-[#1E1513]' : 'text-[#6A573B] hover:text-[#1E1513]'
                      }`}
                    />
                  ) : (
                    <span className="w-4 h-4 inline-flex items-center justify-center">
                      <ChessPieceSvg type="k" color={sideOpt === 'white' ? 'w' : 'b'} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden md:block w-px h-7 bg-[#E2D8C7] shrink-0" aria-hidden="true" />

        {/* Bottom Row on Narrow Mobile / Right Half on Medium+Desktop: Segmented Clock Rail + Dominant Play CTA */}
        <div className="flex items-center gap-2 md:flex-1 min-w-0">
          {/* 3. Clock Recessed Sliding Segmented Rail (时钟刻度分段滑块) */}
          <div className="flex items-center gap-1.5 flex-[1.25] min-w-0">
            <Clock className="w-3.5 h-3.5 text-[#786D62] shrink-0 hidden sm:block" aria-hidden="true" />
            <div
              role="group"
              aria-label={t.playPanel.timeLabel}
              className="relative flex-1 min-w-[108px] h-8 sm:h-9 rounded-xl bg-[#EFE7DA] border border-[#DBD0BE] p-0.5 grid grid-cols-3 items-center"
            >
              {/* Animated Sliding White Pill */}
              <span
                aria-hidden="true"
                className="absolute top-0.5 left-0.5 bottom-0.5 w-[calc((100%-4px)/3)] rounded-[9px] bg-white border border-[#D4C7B4]/75 shadow-xs transition-transform duration-200 ease-out pointer-events-none"
                style={{ transform: `translateX(${clockIdx * 100}%)` }}
              />

              {QUICK_CLOCK_OPTIONS.map((tcId) => {
                const tc = TIME_CONTROLS[tcId];
                const fullLabel = formatTimeControlHuman(tc.initialMs, tc.incrementMs, t);
                const compactLabel = formatCompactClockToken(tcId);
                const active = selectedClock === tcId;
                return (
                  <button
                    key={tcId}
                    type="button"
                    onClick={() => onSelectClock(tcId)}
                    aria-label={fullLabel}
                    title={fullLabel}
                    aria-pressed={active}
                    className={`relative z-10 h-full px-1 rounded-[9px] text-xs tabular-nums transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E6F4E]/45 ${
                      active ? 'font-bold text-[#1F1A17]' : 'font-medium text-[#6B6055] hover:text-[#1F1A17]'
                    }`}
                  >
                    {compactLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Dominant Elevated Emerald Play CTA (唯一实心主按钮) */}
          <button
            type="button"
            data-testid="quick-match-play-btn"
            onClick={handlePlay}
            className="flex-1 md:flex-none md:min-w-[88px] h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl bg-[#216342] hover:bg-[#184D32] active:scale-[0.98] text-[#FDFBF7] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all shadow-[0_3px_10px_rgba(33,99,66,0.25)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#216342]/50"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>{t.playPanel.startPlayBtn}</span>
          </button>
        </div>
      </div>

      {/* Band 2: Tactile Rocker Toggle Switches for Beginner Assist (拨动开关条) */}
      <div className="px-2.5 sm:px-3 py-1 sm:py-1.5 bg-[#F4EDE1] border-t border-[#E0D5C3] flex items-center justify-between gap-2">
        <span className="hidden sm:inline text-[11px] font-semibold text-[#5B5248] whitespace-nowrap">
          {t.assist.title}
        </span>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-4 w-full sm:w-auto">
          <button
            type="button"
            role="switch"
            aria-checked={showMoveGuides}
            title={t.assist.moveGuidesTip}
            onClick={onToggleMoveGuides}
            className="flex items-center gap-2 py-0.5 text-[11px] font-semibold text-[#3A322C] hover:text-[#1F1A17] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E6F4E]/40 rounded"
          >
            <span>{t.assist.moveGuides}</span>
            <span
              aria-hidden="true"
              className={`w-8 h-[18px] rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                showMoveGuides ? 'bg-[#2E6F4E]' : 'bg-[#C9BEB0]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  showMoveGuides ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={showThreatAlerts}
            title={t.assist.threatAlertsTip}
            onClick={onToggleThreatAlerts}
            className="flex items-center gap-2 py-0.5 text-[11px] font-semibold text-[#3A322C] hover:text-[#1F1A17] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B83A32]/40 rounded"
          >
            <span>{t.assist.threatAlerts}</span>
            <span
              aria-hidden="true"
              className={`w-8 h-[18px] rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                showThreatAlerts ? 'bg-[#B83A32]' : 'bg-[#C9BEB0]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  showThreatAlerts ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
