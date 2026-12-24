import { BoardSidePanel } from './components/BoardSidePanel';
import {
  DrawInteractionDialog,
  IdleBoardStartDialog,
  PostMatchSettlementDialog,
} from './components/BoardOverlayDialogs';
import { ChallengeModal } from './components/ChallengeModal';
import { ChessBoard3D } from './components/ChessBoard3D';
import { DesktopNavRail } from './components/FloatingNavRail';
import { HistoryView } from './components/HistoryView';
import { MatchPlayerHud } from './components/MatchPlayerHud';
import { MobilePanelOverlay } from './components/MobilePanelOverlay';
import { QuickMatchDock } from './components/QuickMatchDock';
import { RanksView } from './components/RanksView';
import { useChessAppController } from './hooks/useChessAppController';

export default function App() {
  const ctrl = useChessAppController();
  const { client, activeTable, t } = ctrl;

  const renderSidePanel = () => (
    <BoardSidePanel
      nav={ctrl.nav}
      locale={ctrl.locale}
      t={t}
      profile={client.profile}
      playerId={client.playerId}
      lobby={client.lobby}
      activeTable={ctrl.showingActiveTable ? activeTable : null}
      activeRole={client.activeRole}
      viewPly={ctrl.viewPly}
      onSetViewPly={ctrl.setViewPly}
      showMoveGuides={ctrl.showMoveGuides}
      onToggleMoveGuides={ctrl.toggleMoveGuides}
      showThreatAlerts={ctrl.showThreatAlerts}
      onToggleThreatAlerts={ctrl.toggleThreatAlerts}
      onTriggerCoachHint={ctrl.handleTriggerCoachHint}
      onUpdateName={client.updateDisplayName}
      onOpenModal={(mode) => {
        ctrl.setMobileDrawer('board');
        ctrl.openModal(mode);
      }}
      onChallengeOnlinePlayer={(target) => {
        ctrl.setMobileDrawer('board');
        ctrl.openDirectChallengeModal(target);
      }}
      onAcceptChallenge={(challengeId) => {
        ctrl.setMobileDrawer('board');
        client.acceptChallenge(challengeId);
      }}
      onCancelChallenge={client.cancelChallenge}
      onDeclineChallenge={client.declineChallenge}
      onOpenBotTable={(opts) => {
        ctrl.setMobileDrawer('board');
        client.openBotTable(opts);
      }}
      onWatchTable={(tableId) => {
        ctrl.setMobileDrawer('board');
        client.joinTable(tableId);
      }}
      onToggleTableSpectators={client.setTableSpectators}
      actionsDisabled={ctrl.actionsLocked}
      onAction={client.sendTableAction}
      onNavigateRanks={() => ctrl.handleNavChange('ranks')}
      onToast={client.showToast}
      onReturnToPlay={ctrl.handleConfirmReturnToPlay}
      replayRecord={ctrl.replayRecord}
      replayPly={ctrl.replayPly}
      onSetReplayPly={ctrl.setReplayPly}
      onExitReplay={() => {
        ctrl.setReplayRecord(null);
        ctrl.setMobileDrawer('board');
      }}
      endgameExplanation={ctrl.endgameExplanation}
      showEndgameLines={ctrl.showEndgameLines}
      onToggleEndgameLines={ctrl.toggleEndgameLines}
    />
  );

  return (
    <div className="h-full max-h-[100dvh] w-full overflow-hidden flex flex-col bg-[#E7DFD2] text-[#1F1A17] relative">
      <main className="flex-1 min-h-0 overflow-hidden bg-[#E7DFD2] px-0.5 py-1.5 sm:p-3 lg:p-4 relative flex items-center justify-center">
        {client.roomTransitioning && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-[#FDFBF7] border border-[#D8CEBD] shadow-sm rounded-lg px-3 py-1.5 text-xs font-medium text-[#665C52]">
            {t.common.connecting}
          </div>
        )}

        {client.toast && (
          <div
            role="status"
            className="absolute top-3 right-4 z-40 bg-[#1E1513] border border-[#D8B048]/40 text-[#FBF4E4] text-xs font-medium px-3.5 py-2 rounded-lg shadow-md max-w-xs"
          >
            {client.toast}
          </div>
        )}

        <div className="w-full h-full max-w-[1320px] mx-auto flex items-stretch justify-center gap-2 sm:gap-2.5 lg:gap-3 min-h-0 overflow-hidden">
          <DesktopNavRail
            nav={ctrl.nav}
            locale={ctrl.locale}
            t={t}
            collapsible={ctrl.inMatchOrReplay}
            onNavChange={ctrl.handleNavChange}
            onChangeLocale={ctrl.handleChangeLocale}
          />

          {ctrl.nav === 'ranks' ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center pt-10 px-1.5 md:pt-0 md:px-0">
              <RanksView leaderboard={client.leaderboard} currentPlayerId={client.playerId} t={t} />
            </div>
          ) : ctrl.nav === 'history' && !ctrl.replayRecord ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center pt-10 px-1.5 md:pt-0 md:px-0">
              <HistoryView
                history={client.history}
                historyStatus={client.historyStatus}
                historyError={client.historyError}
                profile={client.profile}
                currentPlayerId={client.playerId}
                t={t}
                onReplayMatch={ctrl.handleOpenHistoryReplay}
                onQuickPlay={() => ctrl.handleNavChange('play')}
                onRetryHistory={() => client.requestHistory(40)}
              />
            </div>
          ) : (
            <>
              {ctrl.inMatchOrReplay && ctrl.topHudData && ctrl.bottomHudData && (
                <div className="hidden md:flex w-[158px] xl:w-[172px] shrink-0 h-full flex-col justify-between py-1 min-h-0">
                  <MatchPlayerHud {...ctrl.topHudData} variant="side-card" />
                  <MatchPlayerHud {...ctrl.bottomHudData} variant="side-card" />
                </div>
              )}

              <section
                className={`flex-1 h-full flex flex-col items-center justify-center min-w-0 min-h-0 overflow-hidden ${
                  ctrl.inMatchOrReplay
                    ? 'lg:max-w-[min(800px,calc((100dvh-32px)*1.12))]'
                    : 'lg:max-w-[min(780px,calc((100dvh-116px)*1.18))]'
                }`}
              >
                <div className="w-full h-full flex flex-col items-center gap-1.5 sm:gap-2 min-h-0 justify-start pt-10 md:pt-0 md:justify-between pb-[max(6px,env(safe-area-inset-bottom))] md:pb-0">
                  {ctrl.inMatchOrReplay && ctrl.topHudData && (
                    <div className="md:hidden w-full flex justify-start px-1.5 shrink-0">
                      <MatchPlayerHud {...ctrl.topHudData} variant="compact-pill" />
                    </div>
                  )}

                  <div
                    className={`w-full min-h-0 relative ${
                      ctrl.inMatchOrReplay
                        ? 'aspect-[1/1.16] max-h-[calc(100dvh-154px)] md:aspect-auto md:max-h-none md:flex-1'
                        : 'aspect-[1/1.16] max-h-[calc(100dvh-176px)] md:aspect-auto md:max-h-none md:flex-1'
                    }`}
                  >
                    <ChessBoard3D
                      fen={ctrl.displayedFen}
                      orientation={ctrl.orientation}
                      canInteract={ctrl.canInteractBoard}
                      playerColor={ctrl.boardPlayerColor}
                      lastMove={ctrl.displayedLastMove}
                      showMoveGuides={ctrl.showMoveGuides}
                      threatSquares={ctrl.threatSquares}
                      hintMove={ctrl.activeHintMove}
                      endgameOverlay={ctrl.activeEndgameOverlay}
                      idlePromptMode={ctrl.isIdleHomeBoard}
                      onIdleBoardClick={ctrl.handleIdleBoardClick}
                      countdownMs={ctrl.showingActiveTable && activeTable ? activeTable.countdownMs : 0}
                      countdownLabel={t.match.startingIn}
                      promoteLabel={t.match.promotePawn}
                      cancelLabel={t.common.cancel}
                      onMove={ctrl.handleBoardMove}
                    />

                    {ctrl.drawModalState && (
                      <DrawInteractionDialog
                        modalState={ctrl.drawModalState}
                        actionsDisabled={ctrl.actionsLocked}
                        t={t}
                        onAcceptDraw={ctrl.handleAcceptDraw}
                        onDeclineDraw={ctrl.handleDeclineDraw}
                        onDismissNotice={ctrl.handleDismissDrawNotice}
                      />
                    )}

                    {ctrl.showSettlementModal && activeTable && (
                      <PostMatchSettlementDialog
                        activeTable={activeTable}
                        playerColor={ctrl.playerColor}
                        mySettlement={ctrl.mySettlement}
                        endgameExplanation={ctrl.endgameExplanation}
                        t={t}
                        onReturnToPlay={ctrl.handleConfirmReturnToPlay}
                        onReviewGame={() => ctrl.setDismissedSettlementTableId(activeTable.tableId)}
                      />
                    )}

                    {ctrl.boardStartPromptOpen && ctrl.isIdleHomeBoard && (
                      <IdleBoardStartDialog
                        t={t}
                        onClose={() => ctrl.setBoardStartPromptOpen(false)}
                        onPlayWithBot={() => {
                          ctrl.setBoardStartPromptOpen(false);
                          ctrl.triggerDockHighlight();
                        }}
                        onPostOnlineChallenge={() => ctrl.openModal('challenge')}
                      />
                    )}
                  </div>

                  {ctrl.inMatchOrReplay && ctrl.bottomHudData ? (
                    <div className="md:hidden w-full flex justify-start px-1.5 shrink-0">
                      <MatchPlayerHud {...ctrl.bottomHudData} variant="compact-pill" />
                    </div>
                  ) : ctrl.isIdleHomeBoard ? (
                    <div className="w-full px-1.5 md:px-0 shrink-0">
                      <QuickMatchDock
                        locale={ctrl.locale}
                        t={t}
                        playerProfile={client.profile}
                        selectedOpponent={ctrl.quickOpponent}
                        onSelectOpponent={ctrl.setQuickOpponent}
                        selectedSide={ctrl.quickSide}
                        onSelectSide={ctrl.handleSelectQuickSide}
                        selectedClock={ctrl.quickClock}
                        onSelectClock={ctrl.setQuickClock}
                        onStartMatch={client.openBotTable}
                        showMoveGuides={ctrl.showMoveGuides}
                        onToggleMoveGuides={ctrl.toggleMoveGuides}
                        showThreatAlerts={ctrl.showThreatAlerts}
                        onToggleThreatAlerts={ctrl.toggleThreatAlerts}
                        highlighted={ctrl.dockHighlighted}
                        onInteract={() => ctrl.setDockHighlighted(false)}
                      />
                    </div>
                  ) : null}
                </div>
              </section>

              <div className="hidden lg:flex lg:w-[348px] xl:w-[360px] shrink-0 h-full min-h-0 overflow-hidden">
                {renderSidePanel()}
              </div>
            </>
          )}
        </div>
      </main>

      {ctrl.isBoardScreen && (
        <MobilePanelOverlay
          open={ctrl.mobileDrawer === 'panel'}
          label={ctrl.mobilePanelLabel}
          closeLabel={t.common.board}
          badgeCount={ctrl.mobilePanelBadgeCount}
          highlightAlert={ctrl.incomingDrawOfferAlert}
          capToViewportWidth={ctrl.showingActiveTable || ctrl.showingHistoryReplay}
          onOpen={() => ctrl.setMobileDrawer('panel')}
          onClose={() => ctrl.setMobileDrawer('board')}
        >
          {renderSidePanel()}
        </MobilePanelOverlay>
      )}

      <ChallengeModal
        open={ctrl.modalOpen}
        targetPlayer={ctrl.challengeTarget}
        t={t}
        onClose={() => {
          ctrl.setModalOpen(false);
          ctrl.setChallengeTarget(null);
        }}
        onCreateChallenge={(opts) => client.createChallenge(opts)}
      />
    </div>
  );
}
