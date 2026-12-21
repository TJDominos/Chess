import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe, History, Swords, Trophy } from 'lucide-react';
import { ChessPieceSvg } from './ChessPieceSvg';
import type { NavSection } from './BoardSidePanel';
import { LOCALE_OPTIONS, type Locale, type TranslationDict } from '../i18n/translations';

interface NavRailCommonProps {
  nav: NavSection;
  locale: Locale;
  t: TranslationDict;
  collapsible?: boolean;
  onNavChange: (next: NavSection) => void;
  onChangeLocale: (next: Locale) => void;
}

/**
 * Unified Left Vertical Icon-Only Floating Navigation Rail used on ALL screen sizes.
 * During active matches (`collapsible: true`), collapses by default to a single compact logo toggle
 * and expands on click (collapsing on outside click or Escape).
 */
export const DesktopNavRail: React.FC<NavRailCommonProps> = ({
  nav,
  locale,
  t,
  collapsible = false,
  onNavChange,
  onChangeLocale,
}) => {
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const effectiveCollapsible = collapsible || isMobileViewport;
  const [menuExpanded, setMenuExpanded] = useState(!effectiveCollapsible);
  const [langOpen, setLangOpen] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Auto-collapse on mobile or when entering a match; auto-expand on tablet/desktop lobby/ranks/history
  useEffect(() => {
    setMenuExpanded(!effectiveCollapsible);
    setLangOpen(false);
  }, [effectiveCollapsible]);

  useEffect(() => {
    if (!langOpen && !(effectiveCollapsible && menuExpanded)) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (railRef.current?.contains(e.target as Node)) return;
      setLangOpen(false);
      if (effectiveCollapsible) setMenuExpanded(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangOpen(false);
        if (effectiveCollapsible) setMenuExpanded(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [langOpen, effectiveCollapsible, menuExpanded]);

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Swords }> = [
    { id: 'play', label: t.nav.play, icon: Swords },
    { id: 'ranks', label: t.nav.ranks, icon: Trophy },
    { id: 'history', label: t.nav.history, icon: History },
  ];

  return (
    <div
      ref={railRef}
      className="fixed left-2 top-2 md:static z-30 flex shrink-0 w-9 sm:w-11 self-start flex-col items-center gap-1 sm:gap-2"
    >
      {/* Top Logo Emblem — Click anytime to expand or collapse the menu rail */}
      <button
        type="button"
        onClick={() => {
          setMenuExpanded((prev) => {
            if (prev) setLangOpen(false);
            return !prev;
          });
        }}
        aria-label={menuExpanded ? 'Collapse menu' : 'Expand menu'}
        title={menuExpanded ? 'Collapse menu' : 'Expand menu'}
        aria-expanded={menuExpanded}
        className="relative w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-[#6D271C] border border-[#D8B048] p-1.5 sm:p-2 flex items-center justify-center shadow-[0_6px_18px_rgba(30,21,19,0.16)] hover:brightness-105 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/50"
      >
        <ChessPieceSvg type="n" color="w" />
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#FDFBF7] border border-[#D8B048] text-[#6D271C] flex items-center justify-center shadow-xs"
        >
          <ChevronDown
            className={`w-2.5 h-2.5 transition-transform duration-150 ${
              menuExpanded ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {/* Vertically Aligned Floating Icon-Only Navigation Bar */}
      {menuExpanded && (
        <nav
          aria-label="Main navigation"
          className="w-8 sm:w-11 p-0.5 sm:p-1.5 rounded-xl sm:rounded-2xl bg-[#E7DFD2]/96 border border-[#CFC2AC] shadow-[0_8px_22px_rgba(30,21,19,0.15)] flex flex-col items-center gap-0.5 sm:gap-1.5"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavChange(item.id);
                  if (effectiveCollapsible) setMenuExpanded(false);
                }}
                aria-label={item.label}
                title={item.label}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/40 ${
                  active
                    ? 'bg-[#FDFBF7] text-[#6D271C] border-[#D4C7B4] shadow-xs'
                    : 'border-transparent text-[#665C52] hover:bg-[#DDD3C2] hover:text-[#1E1513]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="w-4 sm:w-5 h-px bg-[#D4C7B4] my-0.5" aria-hidden="true" />

          {/* Icon-Only Language Switcher Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLangOpen((prev) => !prev)}
              aria-label="Language"
              title="Language"
              aria-expanded={langOpen}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D271C]/40 ${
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
                className="absolute left-full top-0 ml-2 z-50 p-1 rounded-xl bg-[#FDFBF7] border border-[#D8CEBD] shadow-[0_12px_32px_rgba(30,21,19,0.18)] flex flex-col gap-0.5 min-w-[84px]"
              >
                {LOCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onChangeLocale(opt.code);
                      setLangOpen(false);
                      if (effectiveCollapsible) setMenuExpanded(false);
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
      )}
    </div>
  );
};
