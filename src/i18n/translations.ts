export type Locale = 'en' | 'zh' | 'es' | 'fr';

export const LOCALE_OPTIONS: Array<{ code: Locale; short: string; label: string }> = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'zh', short: '中文', label: '中文' },
  { code: 'es', short: 'ES', label: 'Español' },
  { code: 'fr', short: 'FR', label: 'Français' },
];

const LOCALE_STORAGE_KEY = 'rookline_locale_v1';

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

export const TRANSLATIONS: Record<Locale, TranslationDict> = {
  en: {
    nav: { play: 'Play', watch: 'Watch', learn: 'Rules', ranks: 'Ranks', history: 'History' },
    categories: { Bullet: 'Bullet', Blitz: 'Blitz', Rapid: 'Rapid', Casual: 'Casual' },
    tiers: {
      0: 'Beginner',
      1: 'Novice',
      2: 'Class D',
      3: 'Class C',
      4: 'Class B',
      5: 'Class A',
      6: 'Expert',
      7: 'Candidate Master',
      8: 'FIDE Master',
      9: 'International Master',
      10: 'Grandmaster',
    },
    common: {
      playNow: 'Play',
      postChallenge: 'Post Challenge',
      newChallenge: 'New Challenge',
      challenge: 'Challenge',
      agentTable: 'Agent Table',
      agent: 'Agent',
      flipBoard: 'Flip Board',
      flip: 'Flip',
      draw: 'Draw',
      resign: 'Resign',
      confirmResign: 'Confirm Resign',
      cancel: 'Cancel',
      rematch: 'Rematch',
      waiting: 'Waiting...',
      copyPgn: 'Copy PGN',
      copyFen: 'Copy FEN',
      pgnFile: 'PGN File',
      accept: 'Accept',
      joinMatch: 'Join Match',
      decline: 'Decline',
      watch: 'Watch',
      leave: 'Leave',
      home: 'Home',
      rated: 'Rated',
      casual: 'Casual',
      white: 'White',
      black: 'Black',
      auto: 'Auto',
      prev: 'Prev',
      next: 'Next',
      board: 'Board',
      panel: 'Lobby',
      lobby: 'Lobby',
      moves: 'Moves',
      online: 'Online',
      offline: 'Away',
      watching: 'watching',
      connecting: 'Connecting to room server...',
      you: 'You',
      resetBoard: 'Reset Board',
      view3d: '3D Angle',
      viewTop: 'Top View',
      justNow: 'Just now',
      minAgo: 'm ago',
      hrAgo: 'h ago',
      minUnit: ' min',
      secMoveUnit: 's',
      noClock: 'No Timer',
    },
    playPanel: {
      quickPlayTitle: 'Quick Match',
      quickPlaySub: 'Pick difficulty and time to start playing right away.',
      opponentLabel: 'Difficulty',
      timeLabel: 'Match Time',
      startPlayBtn: 'Play',
      openChallengesTitle: 'Challenges',
      openChallengesSub: 'Join a challenger to open an online PvP room on demand.',
      noChallengesTitle: 'No open challenges yet',
      noChallengesSub: 'Post a challenge for online players, or click Play below the board.',
      postCustom: 'Post Challenge',
      matchesTab: 'Matches',
      matchesSub: 'Watch live user vs user and user vs bot matches.',
      noMatchesTitle: 'No live matches right now',
      noMatchesSub: 'Start a game or accept a challenge to open a live table.',
      matchTypePvp: 'User vs User',
      matchTypeBot: 'User vs Bot',
      onlineTab: 'Online',
      onlineSub: 'Select an online player (same Lv. or +1) to send a direct challenge.',
      inMatchTag: 'In Match',
      inLobbyTag: 'In Lobby',
      noOnlineTitle: 'No players online yet',
      challengePlayer: 'Challenge',
      levelRuleShort: 'Same Lv. / +1',
      levelRuleToast: 'Challenge rule: you can only challenge players at your level or +1 level.',
      directForYou: 'Challenged You',
      directToPrefix: 'To',
      clockExplain: 'Each player gets the selected minutes per game.',
      statsHelpTitle: 'World Chess League Ratings',
      statsHelpBody:
        'All players start at Lv.0 (800 Elo). Lv.0–10 scales strictly by FIDE-calibrated Elo rating. Challenge rule: same level or +1 only.',
      viewRankRules: 'Full Elo Rank Rules',
      board3dTitle: 'Royal Mahogany Chessboard',
      board3dSub: 'Click board to start a match · Locked seating view',
      novice: 'Easy',
      club: 'Medium',
      tactician: 'Hard',
      noviceTag: 'Gentle openings for beginners',
      clubTag: 'Solid club fundamentals',
      tacticianTag: 'Sharp 3-ply tactical search',
      boardPromptTitle: 'Choose Match Mode',
      boardPromptSub: 'Select Play with Bot to configure below, or post an online challenge.',
      boardPromptPlayTitle: 'Play with Bot',
      boardPromptPlaySub: 'Pick difficulty, side, and timer in the bottom bar, then press Play.',
      boardPromptOnlineTitle: 'Post Online Challenge',
      boardPromptOnlineSub: 'Post an open challenge or accept a live challenger in the Lobby.',
      boardPromptViewOpen: 'View Open Challenges',
    },
    assist: {
      title: 'Beginner Assist',
      moveGuides: 'Move Guides',
      moveGuidesTip: 'Highlights all legal FIDE moves for your selected piece.',
      threatAlerts: 'Threat Alerts',
      threatAlertsTip: 'Rings friendly pieces currently attacked by enemy pieces.',
      coachHint: 'Coach Hint',
      hintDisabledRatedPvp: 'Hints disabled in Rated PvP',
      learnRulesCta: 'Learn Rules',
      hintToast: 'Suggested move',
    },
    match: {
      whiteToMove: 'White to move',
      blackToMove: 'Black to move',
      checkmate: 'Checkmate',
      timeout: 'Time expired',
      resigned: 'Resignation',
      stalemate: 'Draw by stalemate',
      drawAgreement: 'Draw by agreement',
      drawRepetition: 'Draw by repetition',
      drawFifty: 'Draw by 50-move rule',
      drawInsufficient: 'Draw · insufficient material',
      whiteWins: 'White wins',
      blackWins: 'Black wins',
      spectating: 'Spectating',
      playingWhite: 'Playing White',
      playingBlack: 'Playing Black',
      opponentOfferedDraw: 'Opponent offered a draw',
      reviewingPly: 'Reviewing move',
      jumpToLive: 'Live',
      matchComplete: 'Match Complete',
      promotedTo: 'Promoted to',
      moveHistory: 'Move History',
      noMovesYet: 'No moves played yet.',
      agentBridge: 'Randseed Agent',
      shellConnected: 'Shell Connected',
      bridgeReady: 'Ready',
      recorded: 'recorded',
      autoPlayStep: 'Auto-Play Step',
      promotePawn: 'Promote Pawn',
      startingIn: 'Match Starting',
      victory: 'Victory',
      defeat: 'Defeat',
      drawResult: 'Draw',
      returnToPlay: 'Confirm & Return to Play',
      leaveWatch: 'Back to Matches',
      reviewGame: 'Review Game',
    },
    history: {
      title: 'Match History',
      subtitle: 'Review your past completed matches move-by-move on the Royal board.',
      emptyTitle: 'No completed matches yet',
      emptySub: 'Play a match against a Bot or online opponent to archive your games here.',
      replay: 'Replay',
      backToHistory: 'Back to History',
      win: 'Win',
      loss: 'Loss',
      draw: 'Draw',
      movesCount: 'moves',
      replayingGame: 'Game Replay',
      totalGames: 'archived games',
      asWhite: 'White',
      asBlack: 'Black',
    },
    watch: {
      title: 'Live Room Tables',
      subtitle: 'Click any running table to spectate directly on the 3D board.',
      emptyTitle: 'No live tables running',
      emptySub: 'Start a match or accept a challenge to open a room.',
      liveTablesCount: 'active tables',
      moveLabel: 'Move',
      botRoom: 'Bot Room',
      agentRoom: 'Agent Room',
      onlineRoom: 'Online PvP',
    },
    learn: {
      title: 'Interactive Chess Rules',
      subtitle: 'Practice pieces and special rules directly on the 3D board.',
      completedCount: 'completed',
      showHint: 'Hint',
      resetLesson: 'Reset',
      nextLesson: 'Next Lesson',
      tryAgain: 'Not the target move — check the rule and try again.',
      solved: 'Well done! You mastered this move.',
      stepOf: 'Step',
      allDone: 'All 9 rules mastered! Try a Novice match.',
    },
    ranks: {
      title: 'World Chess League',
      subtitle: 'FIDE-calibrated Elo ratings, tiers, and match win rates.',
      byElo: 'By Elo',
      byScore: 'By Score',
      colPlayer: 'Player',
      colLevel: 'Level',
      colElo: 'Elo',
      colWinRate: 'Win Rate',
      colScore: 'Score',
      rankedPlayers: 'ranked players',
      emptyStandings: 'No server standings yet. Complete a match to join the leaderboard.',
      systemTitle: 'FIDE Elo Rank System',
      systemSub: 'All standings and Lv.0–Lv.10 tiers are determined strictly by Elo rating.',
      scoreBreakdown: 'Elo Rating Rules',
      matchResult: 'Starting Elo',
      matchResultVal: 'Lv.0 · 800 Elo (floor 400)',
      upsetBonus: 'FIDE K-Factor',
      upsetBonusVal: 'K=40 (<15g) · K=20 · K=10 (2400+)',
      winStreak: 'Win Streak',
      winStreakVal: 'Tracked on profile',
      botCalibration: 'Bot Room Cap',
      botCalibrationVal: '0.5× K · capped at 1600 Elo',
      challengeRule: 'Challenge Range',
      challengeRuleVal: 'Same level or +1 level only',
      tabStandings: 'Standings',
      tabTiers: 'Tiers & Rules',
      nextTier: 'Next',
      topTier: 'Top League Tier',
    },
    modal: {
      titleChallenge: 'Post Online Challenge',
      titleDirectChallenge: 'Challenge Online Player',
      titleBot: 'Configure Instant Play',
      subChallenge: 'Room opens on demand when an eligible opponent (same Lv. or +1) accepts.',
      subDirectChallenge: 'Send a direct match invite. Room opens immediately when accepted.',
      subRoom: 'Opens a live Room DO table immediately for play & spectating.',
      tabOnline: 'Online Challenge',
      tabBot: 'Instant Play',
      timeControl: 'Time Control',
      timeControlHint: 'Minutes + seconds added per move (Fischer increment)',
      botStrength: 'Bot Strength',
      side: 'Side',
      leagueMode: 'Mode',
      modeHint: 'Rated updates Elo & Level (no Coach Hint); Casual is unranked practice.',
      spectatingLabel: 'Table Watch',
      watchOpen: 'Open Watch',
      watchClosed: 'Private',
      watchHint: 'Choose whether other players can spectate this live table.',
      postChallengeBtn: 'Post Challenge',
      sendDirectBtn: 'Send Challenge',
      openRoomBtn: 'Start Match',
    },
  },

  zh: {
    nav: { play: '对弈', watch: '观战', learn: '规则', ranks: '排行', history: '历史' },
    categories: { Bullet: '超快棋', Blitz: '闪电战', Rapid: '快棋', Casual: '无计时' },
    tiers: {
      0: '新手',
      1: '入门',
      2: 'D级棋手',
      3: 'C级棋手',
      4: 'B级棋手',
      5: 'A级棋手',
      6: '专家级',
      7: '候补大师 (CM)',
      8: '棋联大师 (FM)',
      9: '国际大师 (IM)',
      10: '特级大师 (GM)',
    },
    common: {
      playNow: '开始对弈',
      postChallenge: '发起挑战',
      newChallenge: '发起挑战',
      challenge: '发起挑战',
      agentTable: 'Agent 桌台',
      agent: 'Agent',
      flipBoard: '翻转棋盘',
      flip: '翻转',
      draw: '提和',
      resign: '认输',
      confirmResign: '确认认输',
      cancel: '取消',
      rematch: '再来一局',
      waiting: '等待中...',
      copyPgn: '复制 PGN',
      copyFen: '复制 FEN',
      pgnFile: '导出 PGN',
      accept: '应战',
      joinMatch: '立即应战',
      decline: '拒绝',
      watch: '观战',
      leave: '离开',
      home: '返回首页',
      rated: '排位赛',
      casual: '友谊赛',
      white: '执白',
      black: '执黑',
      auto: '随机',
      prev: '上一页',
      next: '下一页',
      board: '棋盘',
      panel: '大厅',
      lobby: '大厅',
      moves: '棋谱',
      online: '在线',
      offline: '离开',
      watching: '观战',
      connecting: '正在连接房间服务器...',
      you: '我',
      resetBoard: '重置棋盘',
      view3d: '3D 视角',
      viewTop: '俯视视角',
      justNow: '刚刚',
      minAgo: '分钟前',
      hrAgo: '小时前',
      minUnit: ' 分钟',
      secMoveUnit: '秒',
      noClock: '不限时',
    },
    playPanel: {
      quickPlayTitle: '快速开局',
      quickPlaySub: '选择难度和时长即可立即开始对弈；加入下方挑战为在线对战。',
      opponentLabel: '对手难度',
      timeLabel: '对局时长',
      startPlayBtn: '开始对弈',
      openChallengesTitle: '挑战',
      openChallengesSub: '接受任一挑战后按需创建在线对战房间。',
      noChallengesTitle: '当前暂无公开挑战',
      noChallengesSub: '你可以点击“发起挑战”等待真人应战，或直接在棋盘下方开始对弈。',
      postCustom: '发起挑战',
      matchesTab: '对局',
      matchesSub: '实时观看正在进行的玩家对局与人机对局。',
      noMatchesTitle: '当前暂无进行中的公开对局',
      noMatchesSub: '开始一局对弈或应战即可开启可观战桌台。',
      matchTypePvp: '玩家 vs 玩家',
      matchTypeBot: '玩家 vs Bot',
      onlineTab: '在线',
      onlineSub: '点击在线玩家可发起定向挑战（仅限同级或 +1 级）。',
      inMatchTag: '对局中',
      inLobbyTag: '大厅中',
      noOnlineTitle: '当前暂无在线玩家',
      challengePlayer: '发起挑战',
      levelRuleShort: '仅限同级/+1',
      levelRuleToast: '挑战规则：仅可挑战同级或高一级 (+1) 的玩家。',
      directForYou: '向你发起挑战',
      directToPrefix: '挑战',
      clockExplain: '双方各自拥有所选对局时间，也可选择不限时自由下棋。',
      statsHelpTitle: '世界联赛 Elo 段位说明',
      statsHelpBody:
        '所有新玩家默认从 Lv.0（800 Elo）起步，段位 Lv.0–Lv.10 完全由 FIDE Elo 等级分决定。挑战规则：仅可挑战同级或高一级 (+1) 玩家。',
      viewRankRules: '查看完整 Elo 段位规则',
      board3dTitle: '皇家红木立体棋盘',
      board3dSub: '点击棋盘快速开局 · 视角已锁定本方方位',
      novice: '入门',
      club: '标准',
      tactician: '高手',
      noviceTag: '适合新手熟悉基本走法',
      clubTag: '稳健开局与基础战术',
      tacticianTag: '3层搜索与敏锐战术反击',
      boardPromptTitle: '选择对局方式',
      boardPromptSub: '选择人机对弈前往底部快速开局，或发起在线真人挑战。',
      boardPromptPlayTitle: '人机对弈',
      boardPromptPlaySub: '在底部选择难度、执子与用时，点击开始即可开局。',
      boardPromptOnlineTitle: '发布在线挑战',
      boardPromptOnlineSub: '发布在线挑战等待对手，或前往大厅直接加入他人挑战。',
      boardPromptViewOpen: '查看在线挑战',
    },
    assist: {
      title: '新手辅助',
      moveGuides: '可走位置提示',
      moveGuidesTip: '基于 FIDE 合法走法生成器，高亮当前选中棋子的所有合法落点。',
      threatAlerts: '受威胁高亮',
      threatAlertsTip: '实时扫描己方棋子是否处于敌方攻击范围内，并用红圈警示。',
      coachHint: '教练提示一步',
      hintDisabledRatedPvp: '排位人人对战禁用提示',
      learnRulesCta: '学习规则',
      hintToast: '推荐走法',
    },
    match: {
      whiteToMove: '轮到白方走棋',
      blackToMove: '轮到黑方走棋',
      checkmate: '将杀',
      timeout: '超时判负',
      resigned: '认输',
      stalemate: '逼和（无子可动）',
      drawAgreement: '协议和棋',
      drawRepetition: '三次重复和棋',
      drawFifty: '50步规则和棋',
      drawInsufficient: '子力不足和棋',
      whiteWins: '白方胜',
      blackWins: '黑方胜',
      spectating: '观战中',
      playingWhite: '你执白棋',
      playingBlack: '你执黑棋',
      opponentOfferedDraw: '对手向你提出和棋',
      reviewingPly: '回看第',
      jumpToLive: '回到实时',
      matchComplete: '对局结束',
      promotedTo: '晋升为',
      moveHistory: '招法记录',
      noMovesYet: '尚未落子。',
      agentBridge: 'Randseed Agent',
      shellConnected: '已接入平台',
      bridgeReady: '已就绪',
      recorded: '步已记录',
      autoPlayStep: 'Agent 代走一步',
      promotePawn: '兵升变选择',
      startingIn: '对局即将开始',
      victory: '对局胜利',
      defeat: '对局落败',
      drawResult: '握手言和',
      returnToPlay: '确认并返回首页',
      leaveWatch: '返回对局列表',
      reviewGame: '复盘本局',
    },
    history: {
      title: '历史对局',
      subtitle: '随时在皇家立体棋盘上逐步复盘您完成的每一场对局。',
      emptyTitle: '暂无已完成的对局记录',
      emptySub: '完成一局人机或在线对战后，棋谱将自动归档在这里。',
      replay: '复盘',
      backToHistory: '返回历史列表',
      win: '胜',
      loss: '负',
      draw: '和',
      movesCount: '步',
      replayingGame: '棋局复盘',
      totalGames: '局历史棋谱',
      asWhite: '执白',
      asBlack: '执黑',
    },
    watch: {
      title: '正在进行的房间桌台',
      subtitle: '点击任意对局即可在 3D 主棋盘实时观战。',
      emptyTitle: '当前暂无进行中的桌台',
      emptySub: '开始对弈或应战即可创建实时对局。',
      liveTablesCount: '个活跃桌台',
      moveLabel: '第',
      botRoom: '人机桌台',
      agentRoom: 'Agent 桌台',
      onlineRoom: '在线对战',
    },
    learn: {
      title: '国际象棋交互式规则',
      subtitle: '直接在 3D 主棋盘上手实操，快速掌握棋子走法与特殊规则。',
      completedCount: '已完成',
      showHint: '提示',
      resetLesson: '重置',
      nextLesson: '下一课',
      tryAgain: '还不是目标走法，看看提示再试一次。',
      solved: '太棒了！你已掌握这一规则。',
      stepOf: '步骤',
      allDone: '全部 9 课已通关！去试试入门对局吧。',
    },
    ranks: {
      title: '世界联赛排行榜',
      subtitle: '基于 FIDE 标准 Elo 等级分、段位与胜率排名。',
      byElo: '按等级分',
      byScore: '按积分',
      colPlayer: '棋手',
      colLevel: '等级',
      colElo: 'Elo',
      colWinRate: '胜率',
      colScore: '积分',
      rankedPlayers: '名上榜棋手',
      emptyStandings: '暂无服务端排行数据，完成一局对局即可上榜。',
      systemTitle: 'FIDE Elo 段位体系',
      systemSub: '排行榜与 Lv.0–Lv.10 段位完全由 FIDE Elo 等级分决定。',
      scoreBreakdown: 'Elo 等级分规则',
      matchResult: '初始等级分',
      matchResultVal: 'Lv.0 · 800 Elo（保底 400）',
      upsetBonus: 'FIDE K 系数',
      upsetBonusVal: '新手40（<15局）· 标准20 · 大师10',
      winStreak: '连胜记录',
      winStreakVal: '计入个人战绩',
      botCalibration: '人机房等级分上限',
      botCalibrationVal: '0.5倍 K值 · 人机最高升至 1600',
      challengeRule: '挑战等级规则',
      challengeRuleVal: '仅可挑战同级或高一级 (+1)',
      tabStandings: '排行榜',
      tabTiers: '段位与规则',
      nextTier: '下一段位',
      topTier: '最高大师段位',
    },
    modal: {
      titleChallenge: '发布在线挑战',
      titleDirectChallenge: '向在线玩家发起挑战',
      titleBot: '配置机器人对局',
      subChallenge: '挑战仅在同级或高一级 (+1) 对手应战后按需创建房间。',
      subDirectChallenge: '向选定玩家发送定向挑战，对方应战后立即开启对局房间。',
      subRoom: '立即在房间（Room DO）中开启桌台并支持观战。',
      tabOnline: '在线挑战',
      tabBot: '直接对弈',
      timeControl: '用时规则',
      timeControlHint: '格式：基础分钟 + 每步加秒（费舍尔加时）',
      botStrength: '机器人等级',
      side: '执子方向',
      leagueMode: '计分模式',
      modeHint: '排位赛结算 Elo 与段位（禁用走法提示）；休闲赛不计分、适合练习。',
      spectatingLabel: '观战权限',
      watchOpen: '开放观战',
      watchClosed: '不开放观战',
      watchHint: '控制其他玩家是否可以在观战大厅观看本桌对局。',
      postChallengeBtn: '发布在线挑战',
      sendDirectBtn: '发送挑战',
      openRoomBtn: '开始对弈',
    },
  },

  es: {
    nav: { play: 'Jugar', watch: 'Ver', learn: 'Reglas', ranks: 'Ranking', history: 'Historial' },
    categories: { Bullet: 'Bala', Blitz: 'Relámpago', Rapid: 'Rápida', Casual: 'Libre' },
    tiers: {
      0: 'Principiante',
      1: 'Novato',
      2: 'Clase D',
      3: 'Clase C',
      4: 'Clase B',
      5: 'Clase A',
      6: 'Experto',
      7: 'Candidato a Maestro',
      8: 'Maestro FIDE',
      9: 'Maestro Internacional',
      10: 'Gran Maestro',
    },
    common: {
      playNow: 'Jugar',
      postChallenge: 'Publicar Reto',
      newChallenge: 'Nuevo Reto',
      challenge: 'Retar',
      agentTable: 'Mesa Agente',
      agent: 'Agente',
      flipBoard: 'Girar Tablero',
      flip: 'Girar',
      draw: 'Tablas',
      resign: 'Rendirse',
      confirmResign: 'Confirmar',
      cancel: 'Cancelar',
      rematch: 'Revancha',
      waiting: 'Esperando...',
      copyPgn: 'Copiar PGN',
      copyFen: 'Copiar FEN',
      pgnFile: 'Archivo PGN',
      accept: 'Aceptar',
      joinMatch: 'Unirse',
      decline: 'Rechazar',
      watch: 'Ver',
      leave: 'Salir',
      home: 'Inicio',
      rated: 'Puntuada',
      casual: 'Amistosa',
      white: 'Blancas',
      black: 'Negras',
      auto: 'Auto',
      prev: 'Ant.',
      next: 'Sig.',
      board: 'Tablero',
      panel: 'Sala',
      lobby: 'Sala',
      moves: 'Jugadas',
      online: 'En línea',
      offline: 'Ausente',
      watching: 'viendo',
      connecting: 'Conectando al servidor...',
      you: 'Tú',
      resetBoard: 'Reiniciar',
      view3d: 'Vista 3D',
      viewTop: 'Cenital',
      justNow: 'Ahora',
      minAgo: 'min',
      hrAgo: 'h',
      minUnit: ' min',
      secMoveUnit: 's',
      noClock: 'Sin reloj',
    },
    playPanel: {
      quickPlayTitle: 'Partida Rápida',
      quickPlaySub: 'Elige dificultad y tiempo para empezar de inmediato.',
      opponentLabel: 'Dificultad',
      timeLabel: 'Tiempo',
      startPlayBtn: 'Jugar',
      openChallengesTitle: 'Retos',
      openChallengesSub: 'Acepta un reto para abrir una sala PvP online al instante.',
      noChallengesTitle: 'Sin retos abiertos',
      noChallengesSub: 'Publica un reto para jugar online o pulsa Jugar bajo el tablero.',
      postCustom: 'Publicar Reto',
      matchesTab: 'Partidas',
      matchesSub: 'Observa partidas en vivo de jugador vs jugador o vs Bot.',
      noMatchesTitle: 'Sin partidas en vivo ahora',
      noMatchesSub: 'Inicia una partida o acepta un reto para abrir una mesa.',
      matchTypePvp: 'Jugador vs Jugador',
      matchTypeBot: 'Jugador vs Bot',
      onlineTab: 'En línea',
      onlineSub: 'Selecciona un jugador (mismo nivel o +1) para retar.',
      inMatchTag: 'En partida',
      inLobbyTag: 'En sala',
      noOnlineTitle: 'Sin jugadores en línea',
      challengePlayer: 'Retar',
      levelRuleShort: 'Solo nivel / +1',
      levelRuleToast: 'Regla: solo puedes retar a jugadores de tu mismo nivel o +1.',
      directForYou: 'Te ha retado',
      directToPrefix: 'Para',
      clockExplain: 'Tiempo disponible por jugador en la partida.',
      statsHelpTitle: 'Sistema de Liga Mundial',
      statsHelpBody:
        'Todos empiezan en Lv.0 (800 Elo). Los rangos Lv.0–10 dependen solo del Elo FIDE. Retos: mismo nivel o +1.',
      viewRankRules: 'Ver Reglas de Rango Elo',
      board3dTitle: 'Tablero Real de Caoba',
      board3dSub: 'Pulsa el tablero para jugar · Perspectiva fija',
      novice: 'Fácil',
      club: 'Medio',
      tactician: 'Difícil',
      noviceTag: 'Ideal para aprender',
      clubTag: 'Fundamentos sólidos de club',
      tacticianTag: 'Cálculo táctico de 3 jugadas',
      boardPromptTitle: 'Elige Modo de Partida',
      boardPromptSub: 'Elige jugar contra el Bot abajo o publica un reto online.',
      boardPromptPlayTitle: 'Jugar con Bot',
      boardPromptPlaySub: 'Elige dificultad, bando y reloj abajo y pulsa Jugar.',
      boardPromptOnlineTitle: 'Publicar Reto Online',
      boardPromptOnlineSub: 'Publica un reto abierto o únete a un rival en línea.',
      boardPromptViewOpen: 'Ver Retos Abiertos',
    },
    assist: {
      title: 'Ayuda Principiante',
      moveGuides: 'Guía de Jugadas',
      moveGuidesTip: 'Muestra todos los movimientos legales FIDE de la pieza seleccionada.',
      threatAlerts: 'Alerta de Amenazas',
      threatAlertsTip: 'Marca con anillo rojo tus piezas atacadas por el rival.',
      coachHint: 'Pista del Entrenador',
      hintDisabledRatedPvp: 'Pistas desactivadas en PvP puntuado',
      learnRulesCta: 'Reglas',
      hintToast: 'Jugada sugerida',
    },
    match: {
      whiteToMove: 'Turno de Blancas',
      blackToMove: 'Turno de Negras',
      checkmate: 'Jaque mate',
      timeout: 'Tiempo agotado',
      resigned: 'Rendición',
      stalemate: 'Tablas por ahogado',
      drawAgreement: 'Tablas por acuerdo',
      drawRepetition: 'Tablas por repetición',
      drawFifty: 'Tablas (regla 50 jugadas)',
      drawInsufficient: 'Tablas · material insuficiente',
      whiteWins: 'Ganan Blancas',
      blackWins: 'Ganan Negras',
      spectating: 'Espectador',
      playingWhite: 'Juegas Blancas',
      playingBlack: 'Juegas Negras',
      opponentOfferedDraw: 'Tu rival ofrece tablas',
      reviewingPly: 'Revisando jugada',
      jumpToLive: 'En vivo',
      matchComplete: 'Partida Terminada',
      promotedTo: 'Ascendido a',
      moveHistory: 'Historial',
      noMovesYet: 'Sin jugadas aún.',
      agentBridge: 'Agente Randseed',
      shellConnected: 'Conectado',
      bridgeReady: 'Listo',
      recorded: 'grabadas',
      autoPlayStep: 'Paso del Agente',
      promotePawn: 'Coronar Peón',
      startingIn: 'Iniciando Partida',
      victory: 'Victoria',
      defeat: 'Derrota',
      drawResult: 'Tablas',
      returnToPlay: 'Confirmar y Volver',
      leaveWatch: 'Volver a Partidas',
      reviewGame: 'Revisar Partida',
    },
    history: {
      title: 'Historial de Partidas',
      subtitle: 'Repasa tus partidas terminadas jugada a jugada en el tablero real.',
      emptyTitle: 'Aún no hay partidas guardadas',
      emptySub: 'Termina una partida contra el Bot o en línea para verla aquí.',
      replay: 'Repasar',
      backToHistory: 'Volver al Historial',
      win: 'Victoria',
      loss: 'Derrota',
      draw: 'Tablas',
      movesCount: 'jugadas',
      replayingGame: 'Repetición',
      totalGames: 'partidas guardadas',
      asWhite: 'Blancas',
      asBlack: 'Negras',
    },
    watch: {
      title: 'Mesas en Vivo',
      subtitle: 'Elige cualquier mesa para ver la partida en el tablero 3D.',
      emptyTitle: 'Sin mesas activas',
      emptySub: 'Inicia una partida o acepta un reto.',
      liveTablesCount: 'mesas activas',
      moveLabel: 'Jug.',
      botRoom: 'Sala Bot',
      agentRoom: 'Sala Agente',
      onlineRoom: 'PvP Online',
    },
    learn: {
      title: 'Reglas Interactivas',
      subtitle: 'Practica cada pieza y regla especial directamente en el tablero 3D.',
      completedCount: 'completadas',
      showHint: 'Pista',
      resetLesson: 'Reiniciar',
      nextLesson: 'Siguiente',
      tryAgain: 'No es la jugada objetivo — revisa la regla e intenta otra vez.',
      solved: '¡Excelente! Dominaste esta regla.',
      stepOf: 'Paso',
      allDone: '¡Completaste las 9 lecciones! Prueba contra el nivel Novato.',
    },
    ranks: {
      title: 'Liga Mundial de Ajedrez',
      subtitle: 'Clasificación calibrada por Elo FIDE, niveles y tasa de victorias.',
      byElo: 'Por Elo',
      byScore: 'Por Puntos',
      colPlayer: 'Jugador',
      colLevel: 'Nivel',
      colElo: 'Elo',
      colWinRate: 'Victorias',
      colScore: 'Puntos',
      rankedPlayers: 'jugadores',
      emptyStandings: 'Sin clasificación del servidor aún. Completa una partida para aparecer.',
      systemTitle: 'Sistema de Rango Elo',
      systemSub: 'Todos los niveles Lv.0–Lv.10 se rigen estrictamente por Elo FIDE.',
      scoreBreakdown: 'Reglas Elo',
      matchResult: 'Elo Inicial',
      matchResultVal: 'Lv.0 · 800 Elo (mín. 400)',
      upsetBonus: 'Factor K FIDE',
      upsetBonusVal: 'K=40 (<15) · K=20 · K=10 (2400+)',
      winStreak: 'Racha',
      winStreakVal: 'Registrada en perfil',
      botCalibration: 'Límite Sala Bot',
      botCalibrationVal: '0.5× K · tope 1600 Elo',
      challengeRule: 'Rango de Retos',
      challengeRuleVal: 'Solo mismo nivel o +1',
      tabStandings: 'Clasificación',
      tabTiers: 'Rangos',
      nextTier: 'Siguiente',
      topTier: 'Rango Máximo',
    },
    modal: {
      titleChallenge: 'Publicar Reto Online',
      titleDirectChallenge: 'Retar Jugador Online',
      titleBot: 'Configurar Partida',
      subChallenge: 'La sala se abre bajo demanda cuando acepta un rival (mismo nivel o +1).',
      subDirectChallenge: 'Envía una invitación directa. La sala se abre al aceptar.',
      subRoom: 'Abre una mesa Room DO en vivo para jugar y ver.',
      tabOnline: 'Reto Online',
      tabBot: 'Jugar Ahora',
      timeControl: 'Ritmo de Juego',
      timeControlHint: 'Minutos + segundos extra por jugada (incremento Fischer)',
      botStrength: 'Nivel del Bot',
      side: 'Color',
      leagueMode: 'Modo',
      modeHint: 'Clasificada actualiza Elo y nivel; Casual es práctica sin puntaje.',
      spectatingLabel: 'Espectadores',
      watchOpen: 'Abierta',
      watchClosed: 'Privada',
      watchHint: 'Define si otros jugadores pueden ver esta mesa en vivo.',
      postChallengeBtn: 'Publicar Reto',
      sendDirectBtn: 'Enviar Reto',
      openRoomBtn: 'Empezar Partida',
    },
  },

  fr: {
    nav: { play: 'Jouer', watch: 'Voir', learn: 'Règles', ranks: 'Classement', history: 'Historique' },
    categories: { Bullet: 'Bullet', Blitz: 'Blitz', Rapid: 'Rapide', Casual: 'Libre' },
    tiers: {
      0: 'Débutant',
      1: 'Novice',
      2: 'Classe D',
      3: 'Classe C',
      4: 'Classe B',
      5: 'Classe A',
      6: 'Expert',
      7: 'Candidat Maître',
      8: 'Maître FIDE',
      9: 'Maître International',
      10: 'Grand Maître',
    },
    common: {
      playNow: 'Jouer',
      postChallenge: 'Lancer un Défi',
      newChallenge: 'Nouveau Défi',
      challenge: 'Défier',
      agentTable: 'Table Agent',
      agent: 'Agent',
      flipBoard: 'Retourner',
      flip: 'Pivoter',
      draw: 'Nulle',
      resign: 'Abandonner',
      confirmResign: 'Confirmer',
      cancel: 'Annuler',
      rematch: 'Revanche',
      waiting: 'En attente...',
      copyPgn: 'Copier PGN',
      copyFen: 'Copier FEN',
      pgnFile: 'Fichier PGN',
      accept: 'Accepter',
      joinMatch: 'Rejoindre',
      decline: 'Refuser',
      watch: 'Voir',
      leave: 'Quitter',
      home: 'Accueil',
      rated: 'Classée',
      casual: 'Amicale',
      white: 'Blancs',
      black: 'Noirs',
      auto: 'Auto',
      prev: 'Préc.',
      next: 'Suiv.',
      board: 'Échiquier',
      panel: 'Salon',
      lobby: 'Salon',
      moves: 'Coups',
      online: 'En ligne',
      offline: 'Absent',
      watching: 'spect.',
      connecting: 'Connexion au serveur...',
      you: 'Vous',
      resetBoard: 'Réinitialiser',
      view3d: 'Vue 3D',
      viewTop: 'Vue Haut',
      justNow: 'À l’instant',
      minAgo: 'min',
      hrAgo: 'h',
      minUnit: ' min',
      secMoveUnit: 's',
      noClock: 'Illimité',
    },
    playPanel: {
      quickPlayTitle: 'Partie Rapide',
      quickPlaySub: 'Choisissez la difficulté et la durée pour commencer.',
      opponentLabel: 'Difficulté',
      timeLabel: 'Durée',
      startPlayBtn: 'Jouer',
      openChallengesTitle: 'Défis',
      openChallengesSub: 'Rejoignez un défi pour ouvrir une salle PvP à la demande.',
      noChallengesTitle: 'Aucun défi ouvert',
      noChallengesSub: 'Lancez un défi pour un match en ligne ou cliquez sur Jouer.',
      postCustom: 'Lancer un Défi',
      matchesTab: 'Parties',
      matchesSub: 'Regardez les parties en direct joueur vs joueur ou vs Bot.',
      noMatchesTitle: 'Aucune partie en direct',
      noMatchesSub: 'Lancez une partie ou acceptez un défi pour ouvrir une table.',
      matchTypePvp: 'Joueur vs Joueur',
      matchTypeBot: 'Joueur vs Bot',
      onlineTab: 'En ligne',
      onlineSub: 'Sélectionnez un joueur (même niveau ou +1) pour le défier.',
      inMatchTag: 'En partie',
      inLobbyTag: 'En salon',
      noOnlineTitle: 'Aucun joueur en ligne',
      challengePlayer: 'Défier',
      levelRuleShort: 'Même Lv. / +1',
      levelRuleToast: 'Règle : vous ne pouvez défier qu’un joueur de même niveau ou +1.',
      directForYou: 'Vous a défié',
      directToPrefix: 'À',
      clockExplain: 'Temps accordé à chaque joueur pour la partie.',
      statsHelpTitle: 'Classement Ligue Mondiale',
      statsHelpBody:
        'Départ à Lv.0 (800 Elo). Les rangs Lv.0–10 dépendent uniquement de l’Elo FIDE. Défis : même niveau ou +1.',
      viewRankRules: 'Voir les Règles & Rangs',
      board3dTitle: 'Échiquier Royal Acajou',
      board3dSub: 'Cliquez pour jouer · Vue fixe de votre camp',
      novice: 'Facile',
      club: 'Moyen',
      tactician: 'Difficile',
      noviceTag: 'Idéal pour apprendre les bases',
      clubTag: 'Jeu de club solide',
      tacticianTag: 'Calcul tactique à 3 demi-coups',
      boardPromptTitle: 'Choisir le Mode',
      boardPromptSub: 'Choisissez le Bot ci-dessous ou publiez un défi en ligne.',
      boardPromptPlayTitle: 'Jouer contre le Bot',
      boardPromptPlaySub: 'Choisissez niveau, camp et cadence en bas, puis lancez.',
      boardPromptOnlineTitle: 'Publier un Défi en Ligne',
      boardPromptOnlineSub: 'Publiez un défi ou rejoignez un joueur en ligne.',
      boardPromptViewOpen: 'Voir les Défis',
    },
    assist: {
      title: 'Aide Débutant',
      moveGuides: 'Coups Légaux',
      moveGuidesTip: 'Indique tous les coups légaux FIDE de la pièce sélectionnée.',
      threatAlerts: 'Alerte Menaces',
      threatAlertsTip: 'Entoure en rouge vos pièces attaquées par l’adversaire.',
      coachHint: 'Indice du Coach',
      hintDisabledRatedPvp: 'Indices désactivés en PvP classé',
      learnRulesCta: 'Règles',
      hintToast: 'Coup conseillé',
    },
    match: {
      whiteToMove: 'Aux Blancs de jouer',
      blackToMove: 'Aux Noirs de jouer',
      checkmate: 'Échec et mat',
      timeout: 'Temps écoulé',
      resigned: 'Abandon',
      stalemate: 'Pat (nulle)',
      drawAgreement: 'Nulle par accord',
      drawRepetition: 'Nulle par répétition',
      drawFifty: 'Nulle (règle des 50 coups)',
      drawInsufficient: 'Nulle · matériel insuffisant',
      whiteWins: 'Blancs gagnent',
      blackWins: 'Noirs gagnent',
      spectating: 'Spectateur',
      playingWhite: 'Vous jouez Blancs',
      playingBlack: 'Vous jouez Noirs',
      opponentOfferedDraw: 'Votre adversaire propose nulle',
      reviewingPly: 'Coup',
      jumpToLive: 'Direct',
      matchComplete: 'Partie Terminée',
      promotedTo: 'Promu',
      moveHistory: 'Historique',
      noMovesYet: 'Aucun coup joué.',
      agentBridge: 'Agent Randseed',
      shellConnected: 'Connecté',
      bridgeReady: 'Prêt',
      recorded: 'enregistrés',
      autoPlayStep: 'Coup Auto-Agent',
      promotePawn: 'Promotion du Pion',
      startingIn: 'Début de Partie',
      victory: 'Victoire',
      defeat: 'Défaite',
      drawResult: 'Partie Nulle',
      returnToPlay: 'Confirmer et Retourner',
      leaveWatch: 'Retour aux Parties',
      reviewGame: 'Revoir la Partie',
    },
    history: {
      title: 'Historique des Parties',
      subtitle: 'Rejouez vos parties terminées coup par coup sur l’échiquier royal.',
      emptyTitle: 'Aucune partie archivée',
      emptySub: 'Terminez une partie contre le Bot ou en ligne pour la revoir ici.',
      replay: 'Revoir',
      backToHistory: 'Retour à l’Historique',
      win: 'Victoire',
      loss: 'Défaite',
      draw: 'Nulle',
      movesCount: 'coups',
      replayingGame: 'Replay',
      totalGames: 'parties archivées',
      asWhite: 'Blancs',
      asBlack: 'Noirs',
    },
    watch: {
      title: 'Tables en Direct',
      subtitle: 'Cliquez sur une partie pour la suivre sur l’échiquier 3D.',
      emptyTitle: 'Aucune table active',
      emptySub: 'Lancez une partie ou acceptez un défi.',
      liveTablesCount: 'tables actives',
      moveLabel: 'Coup',
      botRoom: 'Salle Bot',
      agentRoom: 'Salle Agent',
      onlineRoom: 'PvP en ligne',
    },
    learn: {
      title: 'Règles Interactives',
      subtitle: 'Pratiquez chaque pièce et règle spéciale sur l’échiquier 3D.',
      completedCount: 'terminées',
      showHint: 'Indice',
      resetLesson: 'Rejouer',
      nextLesson: 'Leçon Suivante',
      tryAgain: 'Ce n’est pas le coup attendu — consultez la règle et réessayez.',
      solved: 'Bravo ! Vous maîtrisez cette règle.',
      stepOf: 'Étape',
      allDone: 'Les 9 leçons sont terminées ! Essayez le niveau Débutant.',
    },
    ranks: {
      title: 'Ligue Mondiale d’Échecs',
      subtitle: 'Classement Elo FIDE, niveaux et taux de victoire.',
      byElo: 'Par Elo',
      byScore: 'Par Points',
      colPlayer: 'Joueur',
      colLevel: 'Niveau',
      colElo: 'Elo',
      colWinRate: 'Victoires',
      colScore: 'Points',
      rankedPlayers: 'joueurs classés',
      emptyStandings: 'Aucun classement serveur pour le moment. Terminez une partie pour apparaître.',
      systemTitle: 'Système Elo FIDE',
      systemSub: 'Le classement et les rangs Lv.0–Lv.10 reposent uniquement sur l’Elo.',
      scoreBreakdown: 'Règles Elo',
      matchResult: 'Elo de Départ',
      matchResultVal: 'Lv.0 · 800 Elo (plancher 400)',
      upsetBonus: 'Facteur K FIDE',
      upsetBonusVal: 'K=40 (<15) · K=20 · K=10 (2400+)',
      winStreak: 'Série',
      winStreakVal: 'Suivie sur le profil',
      botCalibration: 'Plafond Bot',
      botCalibrationVal: '0.5× K · plafonné à 1600 Elo',
      challengeRule: 'Règle de Défi',
      challengeRuleVal: 'Même niveau ou +1 uniquement',
      tabStandings: 'Classement',
      tabTiers: 'Titres & Règles',
      nextTier: 'Suivant',
      topTier: 'Rang Suprême',
    },
    modal: {
      titleChallenge: 'Créer un Défi en Ligne',
      titleDirectChallenge: 'Défier un Joueur en Ligne',
      titleBot: 'Configurer la Partie',
      subChallenge: 'La salle s’ouvre dès qu’un joueur éligible (même Lv. ou +1) accepte.',
      subDirectChallenge: 'Envoyez une invitation directe. La salle s’ouvre à l’acceptation.',
      subRoom: 'Ouvre immédiatement une table Room DO en direct.',
      tabOnline: 'Défi en Ligne',
      tabBot: 'Jouer',
      timeControl: 'Cadence',
      timeControlHint: 'Minutes + secondes ajoutées par coup (incrément Fischer)',
      botStrength: 'Niveau du Bot',
      side: 'Couleur',
      leagueMode: 'Mode',
      modeHint: 'Classée met à jour l’Elo et le niveau ; Amicale est sans classement.',
      spectatingLabel: 'Spectateurs',
      watchOpen: 'Ouvert',
      watchClosed: 'Privé',
      watchHint: 'Choisissez si d’autres joueurs peuvent regarder cette table.',
      postChallengeBtn: 'Publier le Défi',
      sendDirectBtn: 'Envoyer le Défi',
      openRoomBtn: 'Jouer',
    },
  },
};

export function formatTimeControlHuman(
  initialMs: number,
  incrementMs: number,
  t: TranslationDict
): string {
  if (initialMs <= 0) return t.common.noClock;
  const mins = Math.round(initialMs / 60_000);
  const incSec = Math.round(incrementMs / 1000);
  if (incSec > 0) {
    return `${mins}${t.common.minUnit} + ${incSec}${t.common.secMoveUnit}`;
  }
  return `${mins}${t.common.minUnit}`;
}

export function formatRelativeTime(createdAtMs: number, nowMs: number, t: TranslationDict): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 45) return t.common.justNow;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}${t.common.minAgo}`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}${t.common.hrAgo}`;
}
