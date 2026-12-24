import React from 'react';
import { Bot, Clock, Play, Shuffle } from 'lucide-react';
import {
  TIME_CONTROLS,
  type BotLevel,
  type PlayerProfile,
  type SidePreference,
  type TimeControlId,
} from '../shared/types';
import { previewMatchEloStakes } from '../shared/league';
import {
  getBotAlgorithm,
  listBotProfiles,
  resolveBotProfile,
} from '../shared/bots/botRegistry';
import {
  formatTimeControlHuman,
  type Locale,
  type TranslationDict,
} from '../i18n/translations';
import {
  QUICK_CLOCK_OPTIONS,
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
  locale: Locale;
  t: TranslationDict;
  playerProfile?: PlayerProfile | null;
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

const SIDE_THUMB_STYLES: Record<SidePreference, string> = {
  white: 'bg-white border border-[#1F1A17]/25 shadow-sm',
  black: 'bg-[#1C1412] border border-[#C89F3C]/75 shadow-sm',
  random: 'bg-[#D4A63B] border border-[#9E7820]/70 shadow-sm',
};

export const QuickMatchDock: React.FC<QuickMatchDockProps> = ({
  locale,
  t,
  playerProfile,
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
  const botProfiles = listBotProfiles();
  const maxStep = Math.max(1, botProfiles.length - 1);
  const stepIdx = opponentToStepIndex(selectedOpponent);
  const stepPct = (stepIdx / maxStep) * 100;
  const activeProfile = resolveBotProfile(selectedOpponent);
  const activeAlgorithm = getBotAlgorithm(activeProfile.algorithmId);
  const activeAccent = activeProfile.accent;
  const algorithmLabel = activeAlgorithm?.name[locale] ?? activeProfile.algorithmId;
  const eloStakes = playerProfile
    ? previewMatchEloStakes(playerProfile, activeProfile.elo, true)
    : null;
  const eloStakeShort = eloStakes
    ? `${eloStakes.winDelta >= 0 ? '+' : ''}${eloStakes.winDelta}/${eloStakes.lossDelta}`
    : null;

  const sideIdx = sideToOptionIndex(selectedSide);
  const clockIdx = clockToOptionIndex(selectedClock);

  const handlePlay = () => {
    onInteract?.();
    onStartMatch({
      botLevel: activeProfile.id,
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
      {/* Band 1: Tactile Match Controls — Level Slider + Side Disc + Clock Rail + Play CTA */}
      <div className="px-2.5 py-1.5 sm:px-3 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2.5">
        <div className="flex items-center gap-2 md:flex-[1.45] min-w-0">
          {/* 1. Extensible Bot Level Stepped Range Slider (Lv.0 -> Lv.N) */}
          <div className="flex-1 min-w-[144px] flex flex-col gap-0.5">
            <div className="flex items-center justify-between px-0.5">
              {botProfiles.map((bot) => {
                const isActive = activeProfile.id === bot.id;
                return (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => onSelectOpponent(bot.id)}
                    aria-pressed={isActive}
                    title={`${bot.levelLabel} ${bot.displayName} (${bot.elo} Elo) · ${bot.tagline[locale]}`}
                    className={`text-[11px] leading-none py-0.5 px-1 rounded tabular-nums transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/35 ${
                      isActive
                        ? `font-bold ${bot.accent.text}`
                        : 'font-medium text-[#7D7267] hover:text-[#1F1A17]'
                    }`}
                  >
                    {bot.levelLabel}
                  </button>
                );
              })}
            </div>

            <div className="relative h-5 flex items-center px-2">
              <div className="w-full h-1.5 rounded-full bg-[#E5DCCD] relative overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ease-out ${activeAccent.fill}`}
                  style={{ width: `${Math.max(6, stepPct)}%` }}
                />
              </div>

              <div
                className="absolute inset-x-2 flex items-center justify-between pointer-events-none"
                aria-hidden="true"
              >
                {botProfiles.map((bot, idx) => (
                  <span
                    key={bot.id}
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      idx <= stepIdx ? 'bg-white/90' : 'bg-[#C4B8A5]'
                    }`}
                  />
                ))}
              </div>

              <span
                aria-hidden="true"
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 shadow-[0_2px_6px_rgba(30,21,19,0.22)] pointer-events-none transition-all duration-200 ease-out ${activeAccent.border}`}
                style={{ left: `calc(8px + (100% - 16px) * ${stepIdx / maxStep})` }}
              />

              <input
                type="range"
                min={0}
                max={maxStep}
                step={1}
                value={stepIdx}
                aria-label={t.playPanel.opponentLabel}
                aria-valuetext={`${activeProfile.levelLabel} ${activeProfile.displayName} · ${algorithmLabel}`}
                onChange={(e) => onSelectOpponent(stepIndexToOpponent(Number(e.target.value)))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
              />
            </div>
          </div>

          <div className="hidden md:block w-px h-7 bg-[#E2D8C7] shrink-0" aria-hidden="true" />

          {/* 2. Side Icon-Only Sliding Disc Switch */}
          <div
            role="group"
            aria-label={t.modal.side}
            className="relative w-[108px] h-8 sm:h-9 shrink-0 rounded-full bg-[#ECE3D4] border border-[#D4C7B4] p-0.5 grid grid-cols-3 items-center"
          >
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

        {/* Segmented Clock Rail + Dominant Play CTA */}
        <div className="flex items-center gap-2 md:flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-[1.25] min-w-0">
            <Clock className="w-3.5 h-3.5 text-[#786D62] shrink-0 hidden sm:block" aria-hidden="true" />
            <div
              role="group"
              aria-label={t.playPanel.timeLabel}
              className="relative flex-1 min-w-[108px] h-8 sm:h-9 rounded-xl bg-[#EFE7DA] border border-[#DBD0BE] p-0.5 grid grid-cols-3 items-center"
            >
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

      {/* Band 2: Selected Bot Identity (Name · Level · Elo · Algorithm) + Beginner Assist Switches */}
      <div className="px-2.5 sm:px-3 py-1 sm:py-1.5 bg-[#F4EDE1] border-t border-[#E0D5C3] flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1">
        <div
          className="flex items-center gap-1.5 min-w-0 text-[11px] tabular-nums"
          title={`${activeProfile.tagline[locale]}${eloStakes ? ` · Elo W ${eloStakes.winDelta >= 0 ? '+' : ''}${eloStakes.winDelta} / D ${eloStakes.drawDelta >= 0 ? '+' : ''}${eloStakes.drawDelta} / L ${eloStakes.lossDelta}` : ''}`}
        >
          <Bot className={`w-3.5 h-3.5 shrink-0 ${activeAccent.text}`} aria-hidden="true" />
          <span className={`font-bold shrink-0 ${activeAccent.text}`}>
            {activeProfile.levelLabel}
          </span>
          <span className="font-bold text-[#1F1A17] truncate">{activeProfile.displayName}</span>
          <span className="text-[#786D62] shrink-0">· {activeProfile.elo}</span>
          {eloStakeShort && (
            <span
              data-testid="bot-elo-stake"
              className="font-semibold text-[#2E6F4E] shrink-0"
            >
              ({eloStakeShort})
            </span>
          )}
          <span className="hidden lg:inline text-[#665C52] truncate">· {algorithmLabel}</span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={showMoveGuides}
            title={t.assist.moveGuidesTip}
            onClick={onToggleMoveGuides}
            className="flex items-center gap-1.5 py-0.5 text-[11px] font-semibold text-[#3A322C] hover:text-[#1F1A17] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E6F4E]/40 rounded"
          >
            <span>{t.assist.moveGuides}</span>
            <span
              aria-hidden="true"
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                showMoveGuides ? 'bg-[#2E6F4E]' : 'bg-[#C9BEB0]'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  showMoveGuides ? 'translate-x-3' : 'translate-x-0'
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
            className="flex items-center gap-1.5 py-0.5 text-[11px] font-semibold text-[#3A322C] hover:text-[#1F1A17] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B83A32]/40 rounded"
          >
            <span>{t.assist.threatAlerts}</span>
            <span
              aria-hidden="true"
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                showThreatAlerts ? 'bg-[#B83A32]' : 'bg-[#C9BEB0]'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  showThreatAlerts ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
