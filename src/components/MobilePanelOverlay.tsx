import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, PanelRightOpen } from 'lucide-react';

interface MobilePanelOverlayProps {
  open: boolean;
  label: string;
  closeLabel: string;
  badgeCount?: number;
  highlightAlert?: boolean;
  capToViewportWidth?: boolean;
  onOpen: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Retractable Right-Edge Control Drawer for narrow & medium viewports (<lg).
 * - When `capToViewportWidth` is true (active match / replay Moves panel), strictly caps expanded
 *   panel height to `min(calc(100dvh - 16px), 100vw)` so it never exceeds one page's width or viewport height.
 * - Click anywhere outside the expanded panel, click the collapse tab, or press Escape to close.
 */
export const MobilePanelOverlay: React.FC<MobilePanelOverlayProps> = ({
  open,
  label,
  closeLabel,
  badgeCount = 0,
  highlightAlert = false,
  capToViewportWidth = false,
  onOpen,
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      {/* Collapsed State: Retractable Right-Edge Pull Tab */}
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          aria-label={label}
          aria-expanded={false}
          aria-controls="mobile-floating-panel"
          className="lg:hidden fixed right-0 top-2 sm:top-1/2 sm:-translate-y-1/2 z-30 py-2 sm:py-3 pl-2.5 pr-2 rounded-l-2xl bg-[#6D271C] hover:bg-[#531C13] active:scale-[0.97] text-[#FBF4E4] border border-r-0 border-[#D8B048] shadow-[-4px_6px_20px_rgba(30,21,19,0.26)] flex sm:flex-col items-center gap-1.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B048]"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#F3D27A] shrink-0 hidden sm:block" />
          <PanelRightOpen className="w-4 h-4 text-[#F3D27A] shrink-0 sm:hidden" />
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap sm:leading-tight">
            {label}
          </span>
          {(badgeCount > 0 || highlightAlert) && (
            <span
              className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center ${
                highlightAlert
                  ? 'bg-[#D8B048] text-[#1E1513]'
                  : 'bg-[#FBF4E4]/18 text-[#FBF4E4]'
              }`}
            >
              {badgeCount > 0 ? badgeCount : '!'}
            </span>
          )}
        </button>
      )}

      {/* Expanded State: Right-Anchored Retractable Panel + Click-Outside Backdrop */}
      {open && (
        <div
          role="presentation"
          onClick={onClose}
          data-testid="mobile-panel-backdrop"
          className="lg:hidden fixed inset-0 z-40 bg-[#1E1513]/34 backdrop-blur-[1.5px] flex justify-end items-start sm:items-center py-2 pr-0 pl-10"
        >
          <div
            id="mobile-floating-panel"
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-[360px] min-h-0 flex flex-col shadow-[-10px_12px_40px_rgba(30,21,19,0.32)] rounded-l-2xl ${
              capToViewportWidth
                ? 'h-[min(calc(100dvh-16px),100vw)] max-h-[min(calc(100dvh-16px),100vw)]'
                : 'h-full max-h-[min(calc(100dvh-16px),560px)]'
            }`}
          >
            {/* Attached Left-Edge Collapse Handle */}
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              title={closeLabel}
              className="absolute -left-8 top-3 sm:top-1/2 sm:-translate-y-1/2 z-20 w-8 h-12 rounded-l-xl bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] border border-r-0 border-[#D8B048]/90 shadow-md flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B048]"
            >
              <ChevronRight className="w-4 h-4 text-[#F3D27A]" />
            </button>

            <div className="w-full h-full min-h-0 overflow-hidden rounded-l-2xl">{children}</div>
          </div>
        </div>
      )}
    </>
  );
};
