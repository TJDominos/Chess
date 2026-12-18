import React, { useEffect, useRef, useState } from 'react';
import { Globe, History, LayoutGrid, Swords, Trophy } from 'lucide-react';
import { ChessPieceSvg } from './ChessPieceSvg';
import type { NavSection } from './BoardSidePanel';
import { LOCALE_OPTIONS, type Locale, type TranslationDict } from '../i18n/translations';

interface NavRailCommonProps {
  nav: NavSection;
  locale: Locale;
  t: TranslationDict;
  onNavChange: (next: NavSection) => void;
  onChangeLocale: (next: Locale) => void;
}

interface MobileNavBarProps extends NavRailCommonProps {
  isBoardScreen: boolean;
  mobileDrawer: 'board' | 'panel';
  showingMovesOnMobile: boolean;
  onToggleMobileDrawer: () => void;
}

/**
 * Desktop (>=lg) Logo + Vertically Aligned Icon-Only Floating Navigation Rail.
 * Docked directly adjacent to the chessboard inside the centered arena rather than
 * pinned to the far-left edge of the browser viewport.
 */
export const DesktopNavRail: React.FC<NavRailCommonProps> = ({
  nav,
  locale,
  t,
  onNavChange,
  onChangeLocale,
}) => {
  const [langOpen, setLangOpen] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!langOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (railRef.current?.contains(e.target as Node)) return;
      setLangOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [langOpen]);

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Swords }> = [
    { id: 'play', label: t.nav.play, icon: Swords },
    { id: 'ranks', label: t.nav.ranks, icon: Trophy },
    { id: 'history', label: t.nav.history, icon: History },
  ];

  return (
    <div
      ref={railRef}
      className="hidden lg:flex shrink-0 w-11 self-start flex-col items-center gap-2 z-30"
    >
      {/* Top Logo Emblem (44x44px — exact width match with vertical icon rail below) */}
      <button
        type="button"
        onClick={() => onNavChange('play')}
        aria-label="Chess Pro"
        title="Chess Pro"
        className="w-11 h-11 rounded-2xl bg-[#6D271C] border border-[#D8B048] p-2 flex items-center justify-center shadow-[0_6px_18px_rgba(30,21,19,0.14)] hover:brightness-105 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/50"
      >
        <ChessPieceSvg type="n" color="w" />
      </button>

      {/* Vertically Aligned Floating Icon-Only Navigation Bar */}
      <nav
        aria-label="Main navigation"
        className="w-11 p-1.5 rounded-2xl bg-[#E7DFD2]/95 border border-[#CFC2AC] shadow-[0_8px_22px_rgba(30,21,19,0.12)] flex flex-col items-center gap-1.5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavChange(item.id)}
              aria-label={item.label}
              title={item.label}
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/40 ${
                active
                  ? 'bg-[#FDFBF7] text-[#6D271C] border-[#D4C7B4] shadow-xs'
                  : 'border-transparent text-[#665C52] hover:bg-[#DDD3C2] hover:text-[#1E1513]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <div className="w-5 h-px bg-[#D4C7B4] my-0.5" aria-hidden="true" />

        {/* Icon-Only Language Switcher Trigger */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLangOpen((prev) => !prev)}
            aria-label="Language"
            title="Language"
            aria-expanded={langOpen}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/40 ${
              langOpen
                ? 'bg-[#FDFBF7] text-[#6D271C] border-[#D4C7B4] shadow-xs'
                : 'border-transparent text-[#665C52] hover:bg-[#DDD3C2] hover:text-[#1E1513]'
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>

          {langOpen && (
            <div
              role="menu"
              className="absolute left-full bottom-0 ml-2 p-1 rounded-xl bg-[#FDFBF7] border border-[#D8CEBD] shadow-[0_12px_32px_rgba(30,21,19,0.18)] flex flex-col gap-0.5 min-w-[84px]"
            >
              {LOCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onChangeLocale(opt.code);
                    setLangOpen(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left whitespace-nowrap transition-colors ${
                    locale === opt.code
                      ? 'bg-[#1E1513] text-[#FBF4E4]'
                      : 'text-[#3F3832] hover:bg-[#F4EDE1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>
    </div>
  );
};

/**
 * Mobile (<lg) Pinned White Bottom Icon Bar (Zero Top Header Bar).
 */
export const MobileNavBar: React.FC<MobileNavBarProps> = ({
  nav,
  locale,
  t,
  isBoardScreen,
  mobileDrawer,
  showingMovesOnMobile,
  onNavChange,
  onChangeLocale,
  onToggleMobileDrawer,
}) => {
  const [langOpen, setLangOpen] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!langOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (barRef.current?.contains(e.target as Node)) return;
      setLangOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [langOpen]);

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Swords }> = [
    { id: 'play', label: t.nav.play, icon: Swords },
    { id: 'ranks', label: t.nav.ranks, icon: Trophy },
    { id: 'history', label: t.nav.history, icon: History },
  ];

  return (
    <div
      ref={barRef}
      className="lg:hidden h-12 shrink-0 bg-white border-t border-[#E0D5C3] px-4 flex items-center justify-between relative z-30"
    >
      <button
        type="button"
        onClick={() => onNavChange('play')}
        aria-label="Chess Pro"
        title="Chess Pro"
        className="w-8 h-8 rounded-xl bg-[#6D271C] border border-[#D8B048] p-1.5 flex items-center justify-center shrink-0"
      >
        <ChessPieceSvg type="n" color="w" />
      </button>

      <nav aria-label="Mobile navigation" className="flex items-center gap-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavChange(item.id)}
              aria-label={item.label}
              title={item.label}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors border ${
                active
                  ? 'bg-[#FAF3E6] text-[#6D271C] border-[#D4C7B4]'
                  : 'border-transparent text-[#665C52] hover:bg-[#F4EDE1]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        {isBoardScreen && (
          <button
            type="button"
            onClick={onToggleMobileDrawer}
            aria-label={
              mobileDrawer === 'board'
                ? showingMovesOnMobile
                  ? t.common.moves
                  : t.common.lobby
                : t.common.board
            }
            title={
              mobileDrawer === 'board'
                ? showingMovesOnMobile
                  ? t.common.moves
                  : t.common.lobby
                : t.common.board
            }
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors border ${
              mobileDrawer === 'panel'
                ? 'bg-[#6D271C] text-[#FBF4E4] border-[#6D271C]'
                : 'bg-[#FAF7F2] text-[#6D271C] border-[#D4C7B4]'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        )}
      </nav>

      <div className="relative shrink-0">
        <button
          type="button"
          onClick={() => setLangOpen((prev) => !prev)}
          aria-label="Language"
          title="Language"
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#665C52] hover:bg-[#F4EDE1]"
        >
          <Globe className="w-4 h-4" />
        </button>

        {langOpen && (
          <div
            role="menu"
            className="absolute right-0 bottom-full mb-2 p-1 rounded-xl bg-white border border-[#D8CEBD] shadow-lg flex flex-col gap-0.5 min-w-[88px]"
          >
            {LOCALE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                role="menuitem"
                onClick={() => {
                  onChangeLocale(opt.code);
                  setLangOpen(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left whitespace-nowrap ${
                  locale === opt.code
                    ? 'bg-[#1E1513] text-[#FBF4E4]'
                    : 'text-[#3F3832] hover:bg-[#F4EDE1]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
