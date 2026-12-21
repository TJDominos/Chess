import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PlayerProfile } from '../shared/types';
import { LEAGUE_TIERS } from '../shared/league';
import type { TranslationDict } from '../i18n/translations';

interface RanksViewProps {
  leaderboard: PlayerProfile[];
  currentPlayerId: string;
  t: TranslationDict;
}

const ROWS_PER_PAGE = 7;

export const RanksView: React.FC<RanksViewProps> = ({ leaderboard, currentPlayerId, t }) => {
  const [page, setPage] = useState(0);
  const [mobileTab, setMobileTab] = useState<'standings' | 'tiers'>('standings');

  const totalPages = Math.max(1, Math.ceil(leaderboard.length / ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = leaderboard.slice(
    safePage * ROWS_PER_PAGE,
    safePage * ROWS_PER_PAGE + ROWS_PER_PAGE
  );

  return (
    <div className="w-full h-full max-w-[1160px] mx-auto flex flex-col gap-4 overflow-hidden">
      {/* Mobile Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#E9E4DC]">
        <button
          type="button"
          onClick={() => setMobileTab('standings')}
          className={`py-2 text-xs font-semibold rounded-md ${
            mobileTab === 'standings' ? 'bg-white text-[#1F1D1A] shadow-xs' : 'text-[#666057]'
          }`}
        >
          {t.ranks.tabStandings}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('tiers')}
          className={`py-2 text-xs font-semibold rounded-md ${
            mobileTab === 'tiers' ? 'bg-white text-[#1F1D1A] shadow-xs' : 'text-[#666057]'
          }`}
        >
          {t.ranks.tabTiers}
        </button>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Standings Table (Elo-only) */}
        <section
          className={`lg:col-span-7 bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-4 flex flex-col justify-between min-h-0 overflow-hidden ${
            mobileTab === 'tiers' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="shrink-0 mb-3">
            <h1 className="text-lg font-semibold text-[#1F1D1A] leading-tight">{t.ranks.title}</h1>
            <p className="text-xs text-[#666057] mt-1">{t.ranks.subtitle}</p>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="grid grid-cols-12 gap-2 pb-2 border-b border-[#E4E0D8] text-xs font-semibold text-[#666057] shrink-0">
              <span className="col-span-1">#</span>
              <span className="col-span-4">{t.ranks.colPlayer}</span>
              <span className="col-span-2 text-right">{t.ranks.colLevel}</span>
              <span className="col-span-2 text-right">{t.ranks.colElo}</span>
              <span className="col-span-3 text-right">{t.ranks.colWinRate}</span>
            </div>

            <div className="flex-1 min-h-0 divide-y divide-[#EFECE6]">
              {visibleRows.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center px-4 text-xs sm:text-sm text-[#666057]">
                  {t.ranks.emptyStandings}
                </div>
              ) : (
                visibleRows.map((p, idx) => {
                  const rank = safePage * ROWS_PER_PAGE + idx + 1;
                  const isMe = p.playerId === currentPlayerId;
                  const tierLabel = t.tiers[p.level] ?? p.title;
                  return (
                    <div
                      key={p.playerId}
                      className={`grid grid-cols-12 gap-2 py-2.5 items-center text-sm tabular-nums ${
                        isMe ? 'bg-[#3B7A57]/8 -mx-2 px-2 rounded-lg' : ''
                      }`}
                    >
                      <span className="col-span-1 text-xs font-semibold text-[#666057]">{rank}</span>
                      <div className="col-span-4 min-w-0 flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${
                            isMe
                              ? 'bg-[#3B7A57] border-[#2E6346] text-white'
                              : 'bg-[#F4F2EE] border-[#E4E0D8] text-[#1F1D1A]'
                          }`}
                        >
                          {p.displayName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1F1D1A] truncate text-xs sm:text-sm">
                            {p.displayName}
                            {isMe ? ` (${t.common.you})` : ''}
                          </div>
                          <div className="text-[11px] text-[#666057] truncate">{tierLabel}</div>
                        </div>
                      </div>
                      <span className="col-span-2 text-right text-xs sm:text-sm font-bold text-[#6D271C] whitespace-nowrap">
                        Lv.{p.level}
                      </span>
                      <span className="col-span-2 text-right text-xs sm:text-sm font-bold text-[#1F1D1A]">
                        {p.elo}
                      </span>
                      <div className="col-span-3 text-right">
                        <div className="text-xs font-semibold text-[#1F1D1A]">
                          {p.winRate.toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-[#666057]">
                          {p.wins}W-{p.draws}D-{p.losses}L
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="shrink-0 pt-2.5 mt-2 border-t border-[#EFECE6] flex items-center justify-between text-xs text-[#666057] tabular-nums">
            <span>
              {leaderboard.length} {t.ranks.rankedPlayers}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                aria-label={t.common.prev}
                className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center disabled:opacity-40 hover:bg-[#F4F2EE]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2">
                {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                aria-label={t.common.next}
                className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center disabled:opacity-40 hover:bg-[#F4F2EE]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Professional World League Tier Ladder & FIDE Elo Rules (Elo-only) */}
        <section
          className={`lg:col-span-5 bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-4 flex flex-col justify-between gap-3 min-h-0 overflow-hidden ${
            mobileTab === 'standings' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="shrink-0">
            <h2 className="text-lg font-semibold text-[#1F1D1A] leading-tight">
              {t.ranks.systemTitle}
            </h2>
            <p className="text-xs text-[#666057] mt-1">{t.ranks.systemSub}</p>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-2 gap-x-4 gap-y-1 content-start">
            {LEAGUE_TIERS.slice()
              .reverse()
              .map((tier) => (
                <div
                  key={tier.level}
                  className="flex items-center justify-between py-0.5 border-b border-[#EFECE6] text-xs tabular-nums"
                >
                  <span className="font-semibold text-[#1F1D1A] truncate pr-1">
                    Lv.{tier.level} {tier.titleCode}
                  </span>
                  <span className="text-[#666057] shrink-0">
                    {tier.maxElo === null
                      ? `${tier.minElo}+`
                      : tier.minElo === 0
                        ? `< 1000`
                        : `${tier.minElo}–${tier.maxElo}`}
                  </span>
                </div>
              ))}
          </div>

          <div className="shrink-0 pt-2.5 border-t border-[#EFECE6] flex flex-col gap-1.5 text-xs text-[#3F3B35]">
            <div className="font-semibold text-[#1F1D1A]">{t.ranks.scoreBreakdown}</div>
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="text-[#666057]">{t.ranks.challengeRule}</span>
              <span className="text-right font-semibold text-[#6D271C]">
                {t.ranks.challengeRuleVal}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="text-[#666057]">{t.ranks.matchResult}</span>
              <span className="text-right">{t.ranks.matchResultVal}</span>
            </div>
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="text-[#666057]">{t.ranks.upsetBonus}</span>
              <span className="text-right">{t.ranks.upsetBonusVal}</span>
            </div>
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="text-[#666057]">{t.ranks.botCalibration}</span>
              <span className="text-right">{t.ranks.botCalibrationVal}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
