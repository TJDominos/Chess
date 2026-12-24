export type Locale = 'en' | 'zh' | 'es' | 'fr';

export const LOCALE_OPTIONS: Array<{ code: Locale; short: string; label: string }> = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'zh', short: '中文', label: '中文' },
  { code: 'es', short: 'ES', label: 'Español' },
  { code: 'fr', short: 'FR', label: 'Français' },
];

const LOCALE_STORAGE_KEY = 'chess_pro_locale_v1';

export function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'zh' || saved === 'es' || saved === 'fr') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }

  if (typeof navigator !== 'undefined') {
    const candidates = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language,
    ].filter(Boolean);

    for (const lang of candidates) {
      const lower = lang.toLowerCase();
      if (lower.startsWith('zh')) return 'zh';
      if (lower.startsWith('es')) return 'es';
      if (lower.startsWith('fr')) return 'fr';
      if (lower.startsWith('en')) return 'en';
    }
  }
  return 'en';
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

export interface TranslationDict {
  nav: {
    play: string;
    watch: string;
    learn: string;
    ranks: string;
    history: string;
  };
  categories: {
    Bullet: string;
    Blitz: string;
    Rapid: string;
    Casual: string;
  };
  tiers: Record<number, string>;
  common: {
    playNow: string;
    postChallenge: string;
    newChallenge: string;
    challenge: string;
    agentTable: string;
    agent: string;
    flipBoard: string;
    flip: string;
    draw: string;
    resign: string;
    confirmResign: string;
    cancel: string;
    rematch: string;
    waiting: string;
    copyPgn: string;
    copyFen: string;
    pgnFile: string;
    accept: string;
    joinMatch: string;
    decline: string;
    watch: string;
    leave: string;
    home: string;
    rated: string;
    casual: string;
    white: string;
    black: string;
    auto: string;
    prev: string;
    next: string;
    board: string;
    panel: string;
    lobby: string;
    moves: string;
    online: string;
    offline: string;
    watching: string;
    connecting: string;
    you: string;
    resetBoard: string;
    view3d: string;
    viewTop: string;
    justNow: string;
    minAgo: string;
    hrAgo: string;
    minUnit: string;
    secMoveUnit: string;
    noClock: string;
  };
  playPanel: {
    quickPlayTitle: string;
    quickPlaySub: string;
    opponentLabel: string;
    timeLabel: string;
    startPlayBtn: string;
    openChallengesTitle: string;
    openChallengesSub: string;
    noChallengesTitle: string;
    noChallengesSub: string;
    postCustom: string;
    matchesTab: string;
    matchesSub: string;
    noMatchesTitle: string;
    noMatchesSub: string;
    matchTypePvp: string;
    matchTypeBot: string;
    onlineTab: string;
    onlineSub: string;
    inMatchTag: string;
    inLobbyTag: string;
    noOnlineTitle: string;
    challengePlayer: string;
    levelRuleShort: string;
    levelRuleToast: string;
    directForYou: string;
    directToPrefix: string;
    clockExplain: string;
    statsHelpTitle: string;
    statsHelpBody: string;
    viewRankRules: string;
    board3dTitle: string;
    board3dSub: string;
    novice: string;
    club: string;
    tactician: string;
    noviceTag: string;
    clubTag: string;
    tacticianTag: string;
    boardPromptTitle: string;
    boardPromptSub: string;
    boardPromptPlayTitle: string;
    boardPromptPlaySub: string;
    boardPromptOnlineTitle: string;
    boardPromptOnlineSub: string;
    boardPromptViewOpen: string;
  };
  assist: {
    title: string;
    moveGuides: string;
    moveGuidesTip: string;
    threatAlerts: string;
    threatAlertsTip: string;
    coachHint: string;
    hintDisabledRatedPvp: string;
    learnRulesCta: string;
    hintToast: string;
  };
  match: {
    whiteToMove: string;
    blackToMove: string;
    checkmate: string;
    timeout: string;
    resigned: string;
    stalemate: string;
    drawAgreement: string;
    drawRepetition: string;
    drawFifty: string;
    drawInsufficient: string;
    whiteWins: string;
    blackWins: string;
    spectating: string;
    playingWhite: string;
    playingBlack: string;
    opponentOfferedDraw: string;
    reviewingPly: string;
    jumpToLive: string;
    matchComplete: string;
    promotedTo: string;
    moveHistory: string;
    noMovesYet: string;
    agentBridge: string;
    shellConnected: string;
    bridgeReady: string;
    recorded: string;
    autoPlayStep: string;
    promotePawn: string;
    startingIn: string;
    victory: string;
    defeat: string;
    drawResult: string;
    returnToPlay: string;
    leaveWatch: string;
    reviewGame: string;
    drawRequestTitle: string;
    drawRequestHint: string;
    drawOfferSentTitle: string;
    drawOfferSentSub: string;
    drawDeclinedTitle: string;
    drawDeclinedBy: string;
    drawDeclinedHint: string;
    continueMatch: string;
    acceptDraw: string;
    declineDraw: string;
    viewCheckmateLine: string;
    viewBoardReason: string;
    endgameLines: string;
  };
  history: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptySub: string;
    replay: string;
    backToHistory: string;
    win: string;
    loss: string;
    draw: string;
    movesCount: string;
    replayingGame: string;
    totalGames: string;
    asWhite: string;
    asBlack: string;
  };
  watch: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptySub: string;
    liveTablesCount: string;
    moveLabel: string;
    botRoom: string;
    agentRoom: string;
    onlineRoom: string;
  };
  learn: {
    title: string;
    subtitle: string;
    completedCount: string;
    showHint: string;
    resetLesson: string;
    nextLesson: string;
    tryAgain: string;
    solved: string;
    stepOf: string;
    allDone: string;
  };
  ranks: {
    title: string;
    subtitle: string;
    byElo: string;
    byScore: string;
    colPlayer: string;
    colLevel: string;
    colElo: string;
    colWinRate: string;
    colScore: string;
    rankedPlayers: string;
    emptyStandings: string;
    systemTitle: string;
    systemSub: string;
    scoreBreakdown: string;
    matchResult: string;
    matchResultVal: string;
    upsetBonus: string;
    upsetBonusVal: string;
    winStreak: string;
    winStreakVal: string;
    botCalibration: string;
    botCalibrationVal: string;
    challengeRule: string;
    challengeRuleVal: string;
    tabStandings: string;
    tabTiers: string;
    nextTier: string;
    topTier: string;
  };
  modal: {
    titleChallenge: string;
    titleDirectChallenge: string;
    titleBot: string;
    subChallenge: string;
    subDirectChallenge: string;
    subRoom: string;
    tabOnline: string;
    tabBot: string;
    timeControl: string;
    timeControlHint: string;
    botStrength: string;
    side: string;
    leagueMode: string;
    modeHint: string;
    spectatingLabel: string;
    watchOpen: string;
    watchClosed: string;
    watchHint: string;
    postChallengeBtn: string;
    sendDirectBtn: string;
    openRoomBtn: string;
  };
}

