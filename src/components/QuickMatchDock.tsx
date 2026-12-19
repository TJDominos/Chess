import React from 'react';
import { Play, Shuffle } from 'lucide-react';
import {
  TIME_CONTROLS,
  type BotLevel,
  type SidePreference,
  type TimeControlId,
} from '../shared/types';
import { formatTimeControlHuman, type TranslationDict } from '../i18n/translations';
import { ChessPieceSvg } from './ChessPieceSvg';

export type QuickOpponentId = 'novice' | 'club' | 'tactician';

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
}

const PLAY_QUICK_CLOCKS: TimeControlId[] = ['5+0', '10+0', 'unlimited'];

const DIFFICULTY_STYLES: Record<
  QuickOpponentId,
  { active: string; inactive: string; ring: string }
> = {
  novice: {
    active: 'border-[#1E6A5E] bg-[#267D6F] text-[#FDFBF7] shadow-xs',
    inactive: 'border-[#A7D3CB] bg-[#E2F3EF] text-[#1A5A50] hover:bg-[#D2ECE6]',
    ring: 'focus-visible:ring-[#267D6F]/45',
  },
  club: {
    active: 'border-[#9A5B12] bg-[#C87A19] text-[#FDFBF7] shadow-xs',
    inactive: 'border-[#E3C28D] bg-[#FBF0DA] text-[#854D0C] hover:bg-[#F5E3C2]',
    ring: 'focus-visible:ring-[#C87A19]/45',
  },
  tactician: {
    active: 'border-[#7E1F23] bg-[#A82C31] text-[#FDFBF7] shadow-xs',
    inactive: 'border-[#DFB3B5] bg-[#F9E6E7] text-[#7E1F23] hover:bg-[#F2D5D7]',
    ring: 'focus-visible:ring-[#A82C31]/45',
  },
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
}) => {
  const handlePlay = () => {
    onStartMatch({
      botLevel: selectedOpponent,
      timeControlId: selectedClock,
      sidePreference: selectedSide,
      rated: true,
    });
  };

  return (
    <div className="w-full shrink-0 bg-[#FDFBF7] border border-[#D8CEBD] rounded-xl shadow-[0_6px_18px_rgba(30,21,19,0.08)] overflow-hidden">
      {/* Band 1: Full-Width Proportional Zones (Difficulty > Side > Time, Balanced Play CTA, Zero Empty Gaps) */}
      <div className="px-2.5 py-2 sm:px-3">
        <div className="w-full flex flex-wrap lg:flex-nowrap items-center gap-1.5">
          {/* Zone 1: Difficulty Selector (Largest button share among selectors) */}
          <div className="flex-[3.1] min-w-[184px] grid grid-cols-3 gap-1">
            {(
              [
                { id: 'novice', label: t.playPanel.novice },
                { id: 'club', label: t.playPanel.club },
                { id: 'tactician', label: t.playPanel.tactician },
              ] as const
            ).map((opt) => {
              const palette = DIFFICULTY_STYLES[opt.id];
              const isActive = selectedOpponent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectOpponent(opt.id)}
                  aria-pressed={isActive}
                  className={`h-8 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 ${palette.ring} ${
                    isActive ? palette.active : palette.inactive
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Zone 2: White / Black / Auto Side Selector (Fills zone evenly, full labels visible) */}
          <div
            className="flex-[2.45] min-w-[164px] flex items-center gap-1 lg:pl-2 lg:border-l lg:border-[#E2D8C7]"
            role="group"
            aria-label={t.modal.side}
          >
            <button
              type="button"
              onClick={() => onSelectSide('white')}
              title={t.common.white}
              aria-pressed={selectedSide === 'white'}
              className={`flex-1 min-w-[60px] h-8 px-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C89F3C]/50 ${
                selectedSide === 'white'
                  ? 'border-[#1F1A17] bg-[#FFFFFF] text-[#1F1A17] ring-2 ring-[#C89F3C]/55 shadow-xs'
                  : 'border-[#CFC5B4] bg-[#FFFFFF] text-[#3E352D] hover:bg-[#F7F3EA]'
              }`}
            >
              <span className="w-3.5 h-3.5 inline-block shrink-0">
                <ChessPieceSvg type="k" color="w" />
              </span>
              <span>{t.common.white}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSide('black')}
              title={t.common.black}
              aria-pressed={selectedSide === 'black'}
              className={`flex-1 min-w-[60px] h-8 px-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C89F3C]/50 ${
                selectedSide === 'black'
                  ? 'border-[#140E0C] bg-[#1C1412] text-[#FBF4E4] ring-2 ring-[#C89F3C]/75 shadow-xs'
                  : 'border-[#433732] bg-[#3B312C] text-[#EAE2D6] hover:bg-[#2A221F]'
              }`}
            >
              <span className="w-3.5 h-3.5 inline-block shrink-0">
                <ChessPieceSvg type="k" color="b" />
              </span>
              <span>{t.common.black}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSide('random')}
              title={t.common.auto}
              aria-pressed={selectedSide === 'random'}
              className={`w-8 h-8 shrink-0 rounded-lg border text-[11px] font-semibold flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C89F3C]/50 ${
                selectedSide === 'random'
                  ? 'border-[#A67F24] bg-[#D4A63B] text-[#1E1513] shadow-xs'
                  : 'border-[#D6C39E] bg-[#EFE4CC] text-[#6A573B] hover:bg-[#E7D8B8]'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          {/* Zone 3 (Time Controls) + Zone 4 (Balanced Play CTA) */}
          <div className="flex-[3.7] min-w-[252px] flex items-center gap-1.5 lg:pl-2 lg:border-l lg:border-[#E2D8C7]">
            <div className="flex-[2.4] flex items-center gap-1 min-w-0">
              {PLAY_QUICK_CLOCKS.map((tcId) => {
                const tc = TIME_CONTROLS[tcId];
                const isUnlimited = tcId === 'unlimited';
                return (
                  <button
                    key={tcId}
                    type="button"
                    onClick={() => onSelectClock(tcId)}
                    className={`${
                      isUnlimited ? 'flex-[1.55] min-w-[64px]' : 'flex-1 min-w-[44px]'
                    } h-8 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E6F4E]/40 ${
                      selectedClock === tcId
                        ? 'border-[#2E6F4E] bg-[#2E6F4E]/14 text-[#1F1A17]'
                        : 'border-[#D8CEBD] bg-[#F4EDE1]/55 text-[#5B5248] hover:text-[#1F1A17] hover:bg-white'
                    }`}
                  >
                    {formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handlePlay}
              className="shrink-0 min-w-[78px] h-8 px-3 rounded-lg bg-[#216342] hover:bg-[#184D32] text-[#FDFBF7] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#216342]/50"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>{t.playPanel.startPlayBtn}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Band 2: Compact Beginner Assist Strip (Recessed Warm Linen Footer) */}
      <div className="px-2.5 py-1.5 sm:px-3 bg-[#F4EDE1] border-t border-[#E0D5C3] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="hidden sm:inline text-[11px] font-bold text-[#4A4038] whitespace-nowrap mr-0.5">
            {t.assist.title}
          </span>

          <button
            type="button"
            onClick={onToggleMoveGuides}
            title={t.assist.moveGuidesTip}
            aria-pressed={showMoveGuides}
            className={`h-6.5 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
              showMoveGuides
                ? 'border-[#2E6F4E] bg-[#2E6F4E]/12 text-[#1F1A17]'
                : 'border-[#D8CEBD] bg-[#FDFBF7] text-[#665C52]'
            }`}
          >
            <span className="truncate">{t.assist.moveGuides}</span>
            <span className={`font-bold ${showMoveGuides ? 'text-[#2E6F4E]' : 'text-[#8C8176]'}`}>
              {showMoveGuides ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleThreatAlerts}
            title={t.assist.threatAlertsTip}
            aria-pressed={showThreatAlerts}
            className={`h-6.5 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
              showThreatAlerts
                ? 'border-[#B83A32]/70 bg-[#B83A32]/10 text-[#1F1A17]'
                : 'border-[#D8CEBD] bg-[#FDFBF7] text-[#665C52]'
            }`}
          >
            <span className="truncate">{t.assist.threatAlerts}</span>
            <span className={`font-bold ${showThreatAlerts ? 'text-[#B83A32]' : 'text-[#8C8176]'}`}>
              {showThreatAlerts ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
