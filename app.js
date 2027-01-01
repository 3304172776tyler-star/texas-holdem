/* Texas Hold'em UI & Game Controller */
(function () {
  const Poker = window.Poker;
  const AI = window.PokerAI;
  const Sound = window.Sound;

  const STORAGE_STATS_KEY = "texas_holdem_stats_v1";
  const STORAGE_CFG_KEY = "texas_holdem_cfg_v1";

  const SEAT_LAYOUTS = {
    2: [0, 3],
    4: [0, 1, 3, 5],
    6: [0, 1, 2, 3, 4, 5],
  };

  const SPEED_DELAYS = {
    slow: { ai: 1150, deal: 260, street: 850, showdown: 1100 },
    normal: { ai: 700, deal: 150, street: 600, showdown: 750 },
    fast: { ai: 340, deal: 80, street: 350, showdown: 450 },
  };

  const BLIND_LEVELS = [
    [10, 20],
    [15, 30],
    [25, 50],
    [50, 100],
    [75, 150],
    [100, 200],
    [150, 300],
    [200, 400],
    [300, 600],
    [500, 1000],
  ];

  const STREET_NAMES = ["翻牌前 PREFLOP", "翻牌圈 FLOP", "转牌圈 TURN", "河牌圈 RIVER"];

  // ==================== State ====================
  const defaultConfig = {
    mode: "cash",      // cash | tournament
    seatCount: 6,      // 2 | 4 | 6
    startStack: 2000,  // 1000 | 2000 | 5000
    speed: "normal",   // slow | normal | fast
    showHints: true,
    sound: true,
  };

  const defaultStats = {
    hands: 0,
    wins: 0,
    biggestPot: 0,
    bestHandCategory: -1,
    bestHandName: "-",
  };

  let config = loadJSON(STORAGE_CFG_KEY, defaultConfig);
  config = { ...defaultConfig, ...config };
  Sound.setEnabled(config.sound);

  let stats = loadJSON(STORAGE_STATS_KEY, defaultStats);
  stats = { ...defaultStats, ...stats };

  let state = {
    players: [],
    deck: [],
    board: [],
    dealerIdx: 0,
    sbIdx: -1,
    bbIdx: -1,
    currentTurnIdx: -1,
    street: 0, // 0=preflop, 1=flop, 2=turn, 3=river, 4=showdown
    handNumber: 0,
    blindLevel: 0,
    sb: 10,
    bb: 20,
    currentBet: 0,
    lastFullRaise: 20,
    fullRaiseSeq: 0,
    raiseCount: 0,
    phase: "lobby", // lobby | playing | waiting | gameover
    revealAll: false,
    winningCardIds: new Set(),
    winnerIds: new Set(),
    handResult: null,
    handToken: 0,
    lastNewCardIds: new Set(),
    heroEquityPct: null,
    potPulse: false,
    winFloats: {},
  };

  // ==================== DOM Refs ====================
  const $ = (id) => document.getElementById(id);

  const elModeBadge = $("modeBadge");
  const elBlindsInfo = $("blindsInfo");
  const elHandCounter = $("handCounter");
  const elBlindTimer = $("blindTimer");
  const elPotMain = $("potMain");
  const elPotChipStack = $("potChipStack");
  const elPotValue = $("potValue");
  const elSidePots = $("sidePots");
  const elCommunityCards = $("communityCards");
  const elStageBanner = $("stageBanner");
  const elResultBanner = $("resultBanner");
  const elResultTitle = $("resultTitle");
  const elResultDetail = $("resultDetail");
  const elSeatsLayer = $("seatsLayer");

  const elHandHint = $("handHint");
  const elHandHintName = $("handHintName");
  const elHandHintDraw = $("handHintDraw");
  const elPlayerEquity = $("playerEquity");
  const elEquityBar = $("equityBar");
  const elEquityValue = $("equityValue");

  const elDockStatus = $("dockStatus");
  const elStatusText = $("statusText");
  const elBtnNextHand = $("btnNextHand");
  const elBtnRebuy = $("btnRebuy");
  const elBtnNewGame = $("btnNewGame");

  const elControlsWrap = $("controlsWrap");
  const elRaisePanel = $("raisePanel");
  const elRaiseSlider = $("raiseSlider");
  const elRaiseInput = $("raiseInput");
  const elBtnFold = $("btnFold");
  const elBtnCall = $("btnCall");
  const elCallTitle = $("callTitle");
  const elCallSub = $("callSub");
  const elBtnRaise = $("btnRaise");
  const elRaiseTitle = $("raiseTitle");
  const elRaiseSub = $("raiseSub");

  const elStatWins = $("statWins");
  const elStatBestPot = $("statBestPot");
  const elStatBestHand = $("statBestHand");

  const elLogDrawer = $("logDrawer");
  const elLogBody = $("logBody");
  const elWelcomeModal = $("welcomeModal");
  const elSettingsModal = $("settingsModal");
  const elRankingsModal = $("rankingsModal");
  const elRankingsList = $("rankingsList");

  const elSoundOn = $("soundOnIcon");
  const elSoundOff = $("soundOffIcon");

  // ==================== Helpers ====================
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore storage errors
    }
  }

  function fmt(num) {
    return Number(num || 0).toLocaleString("en-US");
  }

  function sleep(ms, token) {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(token === state.handToken);
      }, ms);
    });
  }

  function getDelay(kind) {
    return (SPEED_DELAYS[config.speed] || SPEED_DELAYS.normal)[kind] || 500;
  }

  function totalPot() {
    return state.players.reduce((sum, p) => sum + p.totalCommitted, 0);
  }

  function addLog(text, cls = "") {
    const div = document.createElement("div");
    div.className = `log-item ${cls}`.trim();
    div.textContent = text;
    elLogBody.appendChild(div);
    while (elLogBody.children.length > 180) {
      elLogBody.removeChild(elLogBody.firstChild);
    }
    elLogBody.scrollTop = elLogBody.scrollHeight;
  }

  function updateSoundIcons() {
    elSoundOn.hidden = !config.sound;
    elSoundOff.hidden = config.sound;
  }

  function updateStatsUI() {
    elStatWins.textContent = `${stats.wins} / ${stats.hands}`;
    elStatBestPot.textContent = fmt(stats.biggestPot);
    elStatBestHand.textContent = stats.bestHandName || "-";
  }

  function syncSegmented(containerId, val) {
    const container = $(containerId);
    if (!container) return;
    const str = String(val);
    container.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.val === str);
    });
  }

  function bindSegmented(containerId, onChange) {
    const container = $(containerId);
    if (!container) return;
    container.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      Sound.click();
      container.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onChange(btn.dataset.val);
    });
  }

  function getChipClasses(amount) {
    const discs = [];
    let rem = amount;
    const denoms = [
      { v: 1000, cls: "chip-gold" },
      { v: 500, cls: "chip-black" },
      { v: 100, cls: "chip-green" },
      { v: 50, cls: "chip-blue" },
      { v: 20, cls: "chip-red" },
      { v: 10, cls: "chip-white" },
    ];
    for (const d of denoms) {
      while (rem >= d.v && discs.length < 5) {
        discs.push(d.cls);
        rem -= d.v;
      }
    }
    if (discs.length === 0 && amount > 0) discs.push("chip-white");
    return discs;
  }

  function renderChipStackHTML(amount) {
    return getChipClasses(amount)
      .map((cls) => `<span class="chip-disc ${cls}"></span>`)
      .join("");
  }

  function renderCardHTML(card, opts = {}) {
    const { small = false, hero = false, faceDown = false, winner = false, dimmed = false, anim = "" } = opts;
    const sizeCls = hero ? "hero-card" : small ? "small" : "";
    const stateCls = `${winner ? "winner-card" : ""} ${dimmed ? "dimmed-card" : ""} ${anim}`;

    if (faceDown || !card) {
      return `
        <div class="card ${sizeCls} ${stateCls}">
          <div class="card-back"><div class="card-back-inner"></div></div>
        </div>
      `;
    }

    const suitInfo = Poker.SUIT_MAP[card.suit];
    const rankStr = Poker.rankLabel(card.rank);
    return `
      <div class="card ${suitInfo.color} ${sizeCls} ${stateCls}">
        <div class="card-face">
          <div class="card-corner">
            <span class="card-rank">${rankStr}</span>
            <span class="card-suit-sm">${suitInfo.symbol}</span>
          </div>
          <div class="card-center">${suitInfo.symbol}</div>
          <div class="card-corner card-corner-br">
            <span class="card-rank">${rankStr}</span>
            <span class="card-suit-sm">${suitInfo.symbol}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderRankingsGuide() {
    elRankingsList.innerHTML = Poker.HAND_RANKINGS_GUIDE.map((item) => {
      const cardsHtml = item.cards
        .map((code) => {
          const c = Poker.createCardFromCode(code);
          const s = Poker.SUIT_MAP[c.suit];
          return `<span class="ex-card ${s.color === "red" ? "red" : ""}">${Poker.rankLabel(c.rank)}${s.symbol}</span>`;
        })
        .join("");
      return `
        <div class="ranking-item">
          <div class="ranking-info">
            <span class="ranking-title">${10 - item.rank}. ${item.name}</span>
            <span class="ranking-desc">${item.desc}</span>
          </div>
          <div class="ranking-example">${cardsHtml}</div>
        </div>
      `;
    }).join("");
  }

  // ==================== Player & Table Initialization ====================
  function createPlayers() {
    const positions = SEAT_LAYOUTS[config.seatCount] || SEAT_LAYOUTS[6];
    const players = [
      {
        id: "hero",
        seatIndex: 0,
        pos: positions[0],
        name: "你",
        style: "",
        avatarBg: "linear-gradient(135deg, #d9b45b, #8f6b1c)",
        isHero: true,
        profile: null,
        stack: config.startStack,
        cards: [],
        bet: 0,
        totalCommitted: 0,
        folded: false,
        allIn: false,
        busted: false,
        lastActionText: "",
        lastActionType: "",
        lastFullRaiseSeen: -1,
        showdownHand: null,
      },
    ];

    for (let i = 1; i < config.seatCount; i++) {
      const prof = AI.AI_PROFILES[(i - 1) % AI.AI_PROFILES.length];
      players.push({
        id: `ai_${i}`,
        seatIndex: i,
        pos: positions[i],
        name: prof.name,
        style: prof.style,
        avatarBg: prof.avatarBg,
        isHero: false,
        profile: prof,
        stack: config.startStack,
        cards: [],
        bet: 0,
        totalCommitted: 0,
        folded: false,
        allIn: false,
        busted: false,
        lastActionText: "",
        lastActionType: "",
        lastFullRaiseSeen: -1,
        showdownHand: null,
      });
    }
    return players;
  }

  function startNewMatch() {
    state.handToken++;
    state.players = createPlayers();
    state.board = [];
    state.handNumber = 0;
    state.blindLevel = 0;
    state.sb = BLIND_LEVELS[0][0];
    state.bb = BLIND_LEVELS[0][1];
    state.dealerIdx = Math.floor(Math.random() * state.players.length);
    state.phase = "playing";
    state.handResult = null;
    state.winnerIds = new Set();
    state.winningCardIds = new Set();
    state.winFloats = {};
    elLogBody.innerHTML = "";
    addLog(`新牌局开始 · ${config.mode === "cash" ? "现金局" : "锦标赛"} · ${config.seatCount}人桌 · 初始筹码 ${fmt(config.startStack)}`, "log-hand");
    updateTopBar();
    startHand();
  }

  function nextActiveIdx(fromIdx, predicate) {
    const n = state.players.length;
    for (let step = 1; step <= n; step++) {
      const idx = (fromIdx + step) % n;
      if (predicate(state.players[idx], idx)) return idx;
    }
    return -1;
  }

  function getAlivePlayers() {
    return state.players.filter((p) => !p.busted);
  }

  function getActiveInHand() {
    return state.players.filter((p) => !p.busted && !p.folded);
  }

  function updateTopBar() {
    elModeBadge.textContent = config.mode === "cash" ? "现金局" : "锦标赛";
    elBlindsInfo.textContent = `盲注 ${state.sb} / ${state.bb}`;
    elHandCounter.textContent = `第 ${state.handNumber} 手`;
    if (config.mode === "tournament") {
      const handsLeft = 5 - (state.handNumber % 5);
      elBlindTimer.hidden = false;
      elBlindTimer.textContent = handsLeft === 5 && state.handNumber > 0 ? "本手已升盲" : `${handsLeft}手后升盲`;
    } else {
      elBlindTimer.hidden = true;
    }
  }

  function resetBustedForCashMode() {
    for (const p of state.players) {
      if (!p.isHero && p.busted) {
        p.busted = false;
        p.stack = config.startStack;
        addLog(`${p.name} 重新买入 ${fmt(config.startStack)} 筹码`);
      }
    }
  }

  function postChips(player, amount) {
    const actual = Math.min(player.stack, Math.max(0, amount));
    player.stack -= actual;
    player.bet += actual;
    player.totalCommitted += actual;
    if (player.stack === 0) {
      player.allIn = true;
    }
    return actual;
  }

  async function startHand() {
    const token = ++state.handToken;

    if (config.mode === "cash") {
      resetBustedForCashMode();
    }

    const hero = state.players[0];
    if (hero.busted || hero.stack <= 0) {
      hero.busted = true;
      handleHeroBusted();
      return;
    }

    const alive = getAlivePlayers();
    if (alive.length < 2) {
      handleTournamentWin();
      return;
    }

    // Blind escalation in tournament mode
    state.handNumber++;
    if (config.mode === "tournament" && state.handNumber > 1 && (state.handNumber - 1) % 5 === 0) {
      if (state.blindLevel < BLIND_LEVELS.length - 1) {
        state.blindLevel++;
        state.sb = BLIND_LEVELS[state.blindLevel][0];
        state.bb = BLIND_LEVELS[state.blindLevel][1];
        addLog(`盲注升级至 ${state.sb} / ${state.bb}`, "log-street");
      }
    }

    // Reset per-hand state
    state.deck = Poker.shuffleDeck(Poker.createDeck());
    state.board = [];
    state.street = 0;
    state.currentBet = 0;
    state.lastFullRaise = state.bb;
    state.fullRaiseSeq = 0;
    state.raiseCount = 0;
    state.revealAll = false;
    state.handResult = null;
    state.winnerIds = new Set();
    state.winningCardIds = new Set();
    state.lastNewCardIds = new Set();
    state.winFloats = {};
    state.phase = "playing";
    state.heroEquityPct = null;

    for (const p of state.players) {
      p.cards = [];
      p.bet = 0;
      p.totalCommitted = 0;
      p.folded = p.busted;
      p.allIn = false;
      p.lastActionText = "";
      p.lastActionType = "";
      p.lastFullRaiseSeen = -1;
      p.showdownHand = null;
    }

    // Advance dealer button to next alive player
    state.dealerIdx = nextActiveIdx(state.dealerIdx, (p) => !p.busted);

    // Assign SB / BB (heads-up: dealer is SB)
    if (alive.length === 2) {
      state.sbIdx = state.dealerIdx;
      state.bbIdx = nextActiveIdx(state.sbIdx, (p) => !p.busted);
    } else {
      state.sbIdx = nextActiveIdx(state.dealerIdx, (p) => !p.busted);
      state.bbIdx = nextActiveIdx(state.sbIdx, (p) => !p.busted);
    }

    // Post blinds
    const sbPlayer = state.players[state.sbIdx];
    const bbPlayer = state.players[state.bbIdx];
    const sbAmt = postChips(sbPlayer, state.sb);
    const bbAmt = postChips(bbPlayer, state.bb);
    sbPlayer.lastActionText = sbPlayer.allIn ? `全下 ${sbAmt}` : `小盲 ${sbAmt}`;
    sbPlayer.lastActionType = sbPlayer.allIn ? "allin" : "call";
    bbPlayer.lastActionText = bbPlayer.allIn ? `全下 ${bbAmt}` : `大盲 ${bbAmt}`;
    bbPlayer.lastActionType = bbPlayer.allIn ? "allin" : "call";

    state.currentBet = Math.max(sbPlayer.bet, bbPlayer.bet);
    state.lastFullRaise = state.bb;

    addLog(`── 第 ${state.handNumber} 手（盲注 ${state.sb}/${state.bb}）──`, "log-hand");
    addLog(`${sbPlayer.name} 下小盲 ${sbAmt}，${bbPlayer.name} 下大盲 ${bbAmt}`);

    // Deal 2 hole cards to each alive player
    for (let round = 0; round < 2; round++) {
      for (const p of alive) {
        p.cards.push(state.deck.pop());
      }
    }
    Sound.cardDeal();

    updateTopBar();
    updateHeroHints();
    renderAll();

    if (!(await sleep(getDelay("deal") + 150, token))) return;

    // Determine first to act preflop
    // Heads-up: SB (dealer) acts first preflop. 3+: UTG (left of BB) acts first.
    const startIdx = alive.length === 2
      ? state.sbIdx
      : nextActiveIdx(state.bbIdx, (p) => !p.busted && !p.folded && !p.allIn);

    if (startIdx === -1 || state.players[startIdx].allIn) {
      // Everyone except maybe one is already all-in from blinds
      await advanceStreetOrShowdown(token);
      return;
    }

    state.currentTurnIdx = startIdx;
    await runTurnLoop(token);
  }

  function isBettingRoundComplete() {
    const active = getActiveInHand();
    if (active.length <= 1) return true;

    for (const p of active) {
      if (p.allIn) continue;
      // Player hasn't acted since the last full raise?
      if (p.lastFullRaiseSeen < state.fullRaiseSeq) return false;
      // Player hasn't matched current bet? (e.g., short all-in occurred)
      if (p.bet < state.currentBet) return false;
    }
    return true;
  }

  function shouldAutoRunout() {
    const active = getActiveInHand();
    if (active.length <= 1) return false;
    const canAct = active.filter((p) => !p.allIn);
    if (canAct.length === 0) return true;
    if (canAct.length === 1 && canAct[0].bet >= state.currentBet) return true;
    return false;
  }

  function getNextActorIdx(fromIdx) {
    return nextActiveIdx(fromIdx, (p) => {
      if (p.busted || p.folded || p.allIn) return false;
      return p.lastFullRaiseSeen < state.fullRaiseSeq || p.bet < state.currentBet;
    });
  }

  async function runTurnLoop(token) {
    while (token === state.handToken && state.phase === "playing") {
      const active = getActiveInHand();
      if (active.length <= 1) {
        await finishHand(token);
        return;
      }

      if (isBettingRoundComplete()) {
        await advanceStreetOrShowdown(token);
        return;
      }

      const actor = state.players[state.currentTurnIdx];
      if (!actor || actor.busted || actor.folded || actor.allIn) {
        const nextIdx = getNextActorIdx(state.currentTurnIdx);
        if (nextIdx === -1) {
          await advanceStreetOrShowdown(token);
          return;
        }
        state.currentTurnIdx = nextIdx;
        continue;
      }

      renderAll();

      if (actor.isHero) {
        Sound.turnNotify();
        showHeroControls(actor);
        return; // wait for user input
      }

      // AI turn
      hideHeroControls(`等待 ${actor.name} 行动…`);
      actor.lastActionText = "思考中…";
      actor.lastActionType = "think";
      renderSeats();

      if (!(await sleep(getDelay("ai"), token))) return;

      const toCall = Math.max(0, state.currentBet - actor.bet);
      const canRaise = actor.stack > toCall && actor.lastFullRaiseSeen < state.fullRaiseSeq;
      const minRaiseTo = state.currentBet + state.lastFullRaise;
      const activeOpponents = active.length - 1;

      const decision = AI.decideAction({
        player: actor,
        board: state.board,
        pot: totalPot(),
        currentBet: state.currentBet,
        minRaiseTo,
        bb: state.bb,
        street: state.street,
        activeOpponents,
        canRaise,
        raiseCount: state.raiseCount,
      });

      applyAction(actor, decision);
      renderAll();

      const nextIdx = getNextActorIdx(state.currentTurnIdx);
      if (isBettingRoundComplete() || nextIdx === -1) {
        if (!(await sleep(Math.min(350, getDelay("ai")), token))) return;
        await advanceStreetOrShowdown(token);
        return;
      }
      state.currentTurnIdx = nextIdx;
    }
  }

  function applyAction(player, decision) {
    const toCall = Math.max(0, state.currentBet - player.bet);

    if (decision.type === "fold" && toCall > 0) {
      player.folded = true;
      player.lastActionText = "弃牌";
      player.lastActionType = "fold";
      player.lastFullRaiseSeen = state.fullRaiseSeq;
      Sound.fold();
      addLog(`${player.name} 弃牌`);
      return;
    }

    if (decision.type === "check" || (decision.type === "fold" && toCall === 0)) {
      player.lastActionText = "过牌";
      player.lastActionType = "check";
      player.lastFullRaiseSeen = state.fullRaiseSeq;
      Sound.check();
      addLog(`${player.name} 过牌`);
      return;
    }

    if (decision.type === "call") {
      const paid = postChips(player, toCall);
      player.lastFullRaiseSeen = state.fullRaiseSeq;
      if (player.allIn) {
        player.lastActionText = `全下 ${player.bet}`;
        player.lastActionType = "allin";
        Sound.allIn();
        addLog(`${player.name} 跟注全下（投入 ${paid}）`);
      } else {
        player.lastActionText = `跟注 ${paid}`;
        player.lastActionType = "call";
        Sound.chip();
        addLog(`${player.name} 跟注 ${paid}`);
      }
      return;
    }

    if (decision.type === "raise") {
      const maxTotal = player.bet + player.stack;
      const target = Math.min(maxTotal, Math.max(player.bet + toCall, Math.round(decision.raiseTo || 0)));
      const addAmt = target - player.bet;
      const prevBet = state.currentBet;
      const isBet = prevBet === 0;

      postChips(player, addAmt);
      const newBet = player.bet;

      if (newBet > prevBet) {
        const inc = newBet - prevBet;
        state.currentBet = newBet;
        if (inc >= state.lastFullRaise) {
          state.lastFullRaise = inc;
          state.fullRaiseSeq++;
          state.raiseCount++;
        }
      }
      player.lastFullRaiseSeen = state.fullRaiseSeq;

      if (player.allIn) {
        player.lastActionText = `全下 ${newBet}`;
        player.lastActionType = "allin";
        Sound.allIn();
        addLog(`${player.name} 全下至 ${newBet}`);
      } else {
        player.lastActionText = isBet ? `下注 ${newBet}` : `加注至 ${newBet}`;
        player.lastActionType = "raise";
        Sound.chipRaise();
        addLog(`${player.name} ${isBet ? "下注" : "加注至"} ${newBet}`);
      }
    }
  }

  function dealBoardCards(count) {
    state.lastNewCardIds = new Set();
    // Burn card
    if (state.deck.length > 0) state.deck.pop();
    for (let i = 0; i < count; i++) {
      const card = state.deck.pop();
      if (card) {
        state.board.push(card);
        state.lastNewCardIds.add(card.id);
      }
    }
    Sound.cardFlip();
  }

  async function advanceStreetOrShowdown(token) {
    const active = getActiveInHand();
    if (active.length <= 1) {
      await finishHand(token);
      return;
    }

    // Pulse pot when collecting round bets
    const hadRoundBets = state.players.some((p) => p.bet > 0);
    for (const p of state.players) {
      p.bet = 0;
      p.lastFullRaiseSeen = -1;
      if (!p.folded && !p.allIn && !p.busted) {
        p.lastActionText = "";
        p.lastActionType = "";
      }
    }
    state.currentBet = 0;
    state.lastFullRaise = state.bb;
    state.fullRaiseSeq = 0;
    state.raiseCount = 0;
    state.currentTurnIdx = -1;

    if (hadRoundBets) {
      state.potPulse = true;
      renderPot();
      setTimeout(() => { state.potPulse = false; }, 500);
    }

    if (state.street >= 3) {
      await finishHand(token);
      return;
    }

    const autoRun = shouldAutoRunout();
    if (autoRun && !state.revealAll) {
      state.revealAll = true;
      renderSeats();
      addLog("所有玩家已全下，亮牌发完公共牌！", "log-street");
      if (!(await sleep(getDelay("street"), token))) return;
    }

    state.street++;
    if (state.street === 1) {
      dealBoardCards(3);
      addLog(`翻牌：${state.board.map(Poker.cardText).join(" ")}`, "log-street");
    } else if (state.street === 2) {
      dealBoardCards(1);
      addLog(`转牌：${Poker.cardText(state.board[3])}`, "log-street");
    } else if (state.street === 3) {
      dealBoardCards(1);
      addLog(`河牌：${Poker.cardText(state.board[4])}`, "log-street");
    }

    updateHeroHints();
    renderAll();

    if (autoRun || shouldAutoRunout()) {
      if (!(await sleep(getDelay("showdown"), token))) return;
      await advanceStreetOrShowdown(token);
      return;
    }

    if (!(await sleep(getDelay("street") * 0.65, token))) return;

    const firstActor = nextActiveIdx(state.dealerIdx, (p) => !p.busted && !p.folded && !p.allIn);
    if (firstActor === -1) {
      await advanceStreetOrShowdown(token);
      return;
    }
    state.currentTurnIdx = firstActor;
    await runTurnLoop(token);
  }

  async function finishHand(token) {
    state.currentTurnIdx = -1;
    state.phase = "waiting";
    hideHeroControls("");

    const result = Poker.settleShowdown(state.players, state.board, state.dealerIdx);
    state.handResult = result;
    state.revealAll = !result.uncontested;

    // Apply payouts
    state.winnerIds = new Set();
    state.winningCardIds = new Set();
    state.winFloats = {};

    const winnerNames = [];
    for (const p of state.players) {
      const won = result.payouts[p.id] || 0;
      if (result.evaluations[p.id]) {
        p.showdownHand = result.evaluations[p.id];
      }
      if (won > 0) {
        p.stack += won;
        state.winnerIds.add(p.id);
        state.winFloats[p.id] = `+${fmt(won)}`;
        winnerNames.push(`${p.name} +${fmt(won)}`);
        p.lastActionText = result.uncontested ? `赢得 ${fmt(won)}` : `${p.showdownHand.name}`;
        p.lastActionType = "win";

        if (!result.uncontested && p.showdownHand) {
          for (const c of p.showdownHand.cards) {
            state.winningCardIds.add(c.id);
          }
        }
      }
    }

    // Update hero stats
    const hero = state.players[0];
    const heroWon = result.payouts[hero.id] || 0;
    const potSum = totalPot();
    stats.hands++;
    if (heroWon > 0) {
      stats.wins++;
      if (potSum > stats.biggestPot) stats.biggestPot = potSum;
      Sound.win();
    } else if (!hero.folded) {
      Sound.lose();
    } else {
      Sound.check();
    }

    if (!hero.folded && state.board.length === 5) {
      const heroEval = Poker.evaluateBestHand(hero.cards.concat(state.board));
      if (heroEval && heroEval.category > stats.bestHandCategory) {
        stats.bestHandCategory = heroEval.category;
        stats.bestHandName = heroEval.name;
      }
    }
    saveJSON(STORAGE_STATS_KEY, stats);
    updateStatsUI();

    // Mark busted players
    for (const p of state.players) {
      if (p.stack <= 0) {
        p.busted = true;
      }
    }

    // Clear round bets for clean display
    for (const p of state.players) {
      p.bet = 0;
    }

    // Build banner & log message
    if (result.uncontested) {
      const mainWinner = state.players.find((p) => state.winnerIds.has(p.id));
      elResultTitle.textContent = `${mainWinner.name} 赢得底池 ${fmt(potSum)}`;
      elResultDetail.textContent = "其他玩家均已弃牌";
      addLog(`结果：${mainWinner.name} 赢得底池 ${fmt(potSum)}（对手弃牌）`, "log-win");
    } else {
      const primaryPot = result.pots[0];
      const names = primaryPot.winnerIds.map((id) => state.players.find((p) => p.id === id).name).join(" / ");
      const detailText = primaryPot.hand ? primaryPot.hand.detail : "";
      elResultTitle.textContent = `${names} 获胜（${detailText}）`;
      if (result.pots.length > 1) {
        const potDesc = result.pots
          .map((pt) => {
            const wn = pt.winnerIds.map((id) => state.players.find((p) => p.id === id).name).join("、");
            return `${pt.name} ${fmt(pt.amount)} → ${wn}`;
          })
          .join(" ｜ ");
        elResultDetail.textContent = potDesc;
      } else {
        elResultDetail.textContent = `底池 ${fmt(potSum)}（${winnerNames.join("，")}）`;
      }
      addLog(`摊牌：${elResultTitle.textContent} · ${elResultDetail.textContent}`, "log-win");
    }

    elResultBanner.hidden = false;
    state.heroEquityPct = null;
    updateHeroHints();
    renderAll();

    if (token !== state.handToken) return;

    // Check busted / tournament completion
    const alive = getAlivePlayers();
    if (hero.busted) {
      handleHeroBusted();
    } else if (alive.length === 1) {
      handleTournamentWin();
    } else {
      elStatusText.textContent = heroWon > 0 ? "漂亮！赢下这一手" : "本手结束";
      elBtnNextHand.hidden = false;
      elBtnRebuy.hidden = true;
      elBtnNewGame.hidden = true;
    }
  }

  function handleHeroBusted() {
    state.phase = "gameover";
    hideHeroControls("");
    if (config.mode === "cash") {
      elStatusText.textContent = "筹码已输光，可以补充筹码继续";
      elBtnRebuy.textContent = `补充筹码 (${fmt(config.startStack)})`;
      elBtnRebuy.hidden = false;
      elBtnNewGame.hidden = false;
      elBtnNextHand.hidden = true;
    } else {
      elStatusText.textContent = "很遗憾，你在锦标赛中被淘汰了";
      elBtnRebuy.hidden = true;
      elBtnNewGame.hidden = false;
      elBtnNextHand.hidden = true;
    }
  }

  function handleTournamentWin() {
    state.phase = "gameover";
    hideHeroControls("");
    Sound.win();
    elResultTitle.textContent = "恭喜夺冠！";
    elResultDetail.textContent = `你赢得了所有对手的筹码，总筹码 ${fmt(state.players[0].stack)}`;
    elResultBanner.hidden = false;
    renderPot();
    elStatusText.textContent = "锦标赛冠军！";
    elBtnNextHand.hidden = true;
    elBtnRebuy.hidden = true;
    elBtnNewGame.hidden = false;
    addLog("恭喜你赢得锦标赛冠军！", "log-win");
  }

  // ==================== Hero Controls ====================
  function showHeroControls(hero) {
    const toCall = Math.max(0, state.currentBet - hero.bet);
    const canRaise = hero.stack > toCall && hero.lastFullRaiseSeen < state.fullRaiseSeq;
    const minRaiseTo = Math.min(hero.bet + hero.stack, state.currentBet + state.lastFullRaise);
    const maxRaiseTo = hero.bet + hero.stack;

    elDockStatus.hidden = true;
    elControlsWrap.hidden = false;

    elBtnFold.disabled = toCall === 0;
    if (toCall === 0) {
      elCallTitle.textContent = "过牌";
      elCallSub.textContent = "C";
    } else if (toCall >= hero.stack) {
      elCallTitle.textContent = "全下跟注";
      elCallSub.textContent = `$${fmt(hero.stack)} · C`;
    } else {
      elCallTitle.textContent = "跟注";
      elCallSub.textContent = `$${fmt(toCall)} · C`;
    }

    elRaisePanel.hidden = !canRaise;
    elBtnRaise.disabled = !canRaise;

    if (canRaise) {
      const step = state.bb >= 20 ? 10 : 5;
      elRaiseSlider.min = minRaiseTo;
      elRaiseSlider.max = maxRaiseTo;
      elRaiseSlider.step = step;
      elRaiseSlider.value = minRaiseTo;

      elRaiseInput.min = minRaiseTo;
      elRaiseInput.max = maxRaiseTo;
      elRaiseInput.step = step;
      elRaiseInput.value = minRaiseTo;

      updateRaiseButtonText(minRaiseTo, maxRaiseTo);
    } else {
      elRaiseTitle.textContent = "加注";
      elRaiseSub.textContent = "不可加注";
    }
  }

  function updateRaiseButtonText(val, maxRaiseTo) {
    const isAllIn = val >= maxRaiseTo;
    const isBet = state.currentBet === 0;
    if (isAllIn) {
      elRaiseTitle.textContent = "全下 ALL-IN";
      elRaiseSub.textContent = `$${fmt(maxRaiseTo)} · R`;
    } else {
      elRaiseTitle.textContent = isBet ? "下注" : "加注至";
      elRaiseSub.textContent = `$${fmt(val)} · R`;
    }
  }

  function hideHeroControls(statusMsg) {
    elControlsWrap.hidden = true;
    elDockStatus.hidden = false;
    elBtnNextHand.hidden = true;
    elBtnRebuy.hidden = true;
    elBtnNewGame.hidden = true;
    if (statusMsg !== undefined) elStatusText.textContent = statusMsg;
  }

  function setRaiseValue(val) {
    const hero = state.players[0];
    if (!hero) return;
    const minVal = parseInt(elRaiseSlider.min, 10);
    const maxVal = parseInt(elRaiseSlider.max, 10);
    const clamped = Math.min(maxVal, Math.max(minVal, Math.round(val)));
    elRaiseSlider.value = clamped;
    elRaiseInput.value = clamped;
    updateRaiseButtonText(clamped, maxVal);
  }

  function applyRaisePreset(preset) {
    const hero = state.players[0];
    if (!hero) return;
    const minVal = parseInt(elRaiseSlider.min, 10);
    const maxVal = parseInt(elRaiseSlider.max, 10);
    const toCall = Math.max(0, state.currentBet - hero.bet);
    const potAfterCall = totalPot() + toCall;
    const step = state.bb >= 20 ? 10 : 5;

    let target = minVal;
    if (preset === "min") target = minVal;
    else if (preset === "half") target = state.currentBet + potAfterCall * 0.5;
    else if (preset === "twoThird") target = state.currentBet + potAfterCall * 0.67;
    else if (preset === "pot") target = state.currentBet + potAfterCall;
    else if (preset === "allin") target = maxVal;

    if (preset !== "allin" && preset !== "min") {
      target = Math.round(target / step) * step;
    }
    setRaiseValue(target);
  }

  async function submitHeroAction(type) {
    if (state.phase !== "playing") return;
    const hero = state.players[0];
    if (!hero || state.currentTurnIdx !== hero.seatIndex) return;

    const toCall = Math.max(0, state.currentBet - hero.bet);
    if (type === "fold" && toCall === 0) return;

    let decision = { type };
    if (type === "call") {
      decision.type = toCall === 0 ? "check" : "call";
    } else if (type === "raise") {
      const canRaise = hero.stack > toCall && hero.lastFullRaiseSeen < state.fullRaiseSeq;
      if (!canRaise) return;
      decision.raiseTo = parseInt(elRaiseInput.value, 10) || parseInt(elRaiseSlider.value, 10);
    }

    hideHeroControls("");
    applyAction(hero, decision);
    renderAll();

    const token = state.handToken;
    const nextIdx = getNextActorIdx(state.currentTurnIdx);
    if (isBettingRoundComplete() || nextIdx === -1) {
      if (!(await sleep(260, token))) return;
      await advanceStreetOrShowdown(token);
      return;
    }
    state.currentTurnIdx = nextIdx;
    await runTurnLoop(token);
  }

  // ==================== Hints & Equity ====================
  function updateHeroHints() {
    const hero = state.players[0];
    if (!hero || hero.cards.length < 2 || hero.folded) {
      elHandHint.hidden = true;
      elPlayerEquity.hidden = true;
      return;
    }

    const evalHand = Poker.evaluateBestHand(hero.cards.concat(state.board));
    elHandHint.hidden = false;
    elHandHintName.textContent = evalHand ? evalHand.detail : "-";

    if (config.showHints && state.board.length >= 3 && state.board.length < 5) {
      const d = Poker.analyzeDraws(hero.cards, state.board);
      if (d.draws.length > 0) {
        elHandHintDraw.hidden = false;
        elHandHintDraw.textContent = `听牌：${d.draws.join("、")}`;
      } else {
        elHandHintDraw.hidden = true;
      }
    } else {
      elHandHintDraw.hidden = true;
    }

    if (config.showHints && state.phase === "playing") {
      const opps = Math.max(1, getActiveInHand().length - 1);
      const eq = Poker.estimateEquity(hero.cards, state.board, opps, 220);
      const pct = Math.round(eq * 100);
      state.heroEquityPct = pct;
      elPlayerEquity.hidden = false;
      elEquityBar.style.width = `${pct}%`;
      elEquityValue.textContent = `${pct}%`;
    } else {
      elPlayerEquity.hidden = true;
    }
  }

  // ==================== Rendering ====================
  function renderPot() {
    const sum = totalPot();
    if (sum <= 0) {
      elPotMain.hidden = true;
      elSidePots.innerHTML = "";
      return;
    }
    // At showdown, resultBanner takes the pot-area spot cleanly without overlapping hero cards
    if (!elResultBanner.hidden && state.phase !== "playing") {
      elPotMain.hidden = true;
      elSidePots.innerHTML = "";
      return;
    }
    elPotMain.hidden = false;
    elPotValue.textContent = fmt(sum);
    elPotChipStack.innerHTML = renderChipStackHTML(sum);
    elPotMain.classList.toggle("pulse", state.potPulse);

    // Only display side pots when at least one non-folded player is actually all-in
    const hasAllIn = state.players.some((p) => !p.folded && !p.busted && p.allIn);
    if (hasAllIn) {
      const pots = Poker.calculateSidePots(state.players);
      if (pots.length > 1) {
        elSidePots.innerHTML = pots
          .map((pt, i) => `<span class="side-pot-chip">${i === 0 ? "主池" : `边池${i}`}: ${fmt(pt.amount)}</span>`)
          .join("");
      } else {
        elSidePots.innerHTML = "";
      }
    } else {
      elSidePots.innerHTML = "";
    }
  }

  function renderBoard() {
    const slots = [];
    for (let i = 0; i < 5; i++) {
      if (i < state.board.length) {
        const c = state.board[i];
        const isWin = state.phase === "waiting" && !state.handResult?.uncontested && state.winningCardIds.has(c.id);
        const isDim = state.phase === "waiting" && !state.handResult?.uncontested && state.winningCardIds.size > 0 && !isWin;
        const anim = state.lastNewCardIds.has(c.id) ? "flip-in" : "";
        slots.push(renderCardHTML(c, { winner: isWin, dimmed: isDim, anim }));
      } else {
        slots.push(`<div class="board-slot"></div>`);
      }
    }
    elCommunityCards.innerHTML = slots.join("");
    elStageBanner.textContent = state.phase === "playing" ? STREET_NAMES[Math.min(3, state.street)] : "";
  }

  function renderSeats() {
    const hasShowdown = state.phase === "waiting" && state.handResult && !state.handResult.uncontested;

    elSeatsLayer.innerHTML = state.players
      .map((p) => {
        const isActive = state.phase === "playing" && state.currentTurnIdx === p.seatIndex;
        const isWinner = state.winnerIds.has(p.id);
        const isDealer = state.dealerIdx === p.seatIndex && !p.busted;
        const isSB = state.sbIdx === p.seatIndex && !p.busted && state.phase === "playing";
        const isBB = state.bbIdx === p.seatIndex && !p.busted && state.phase === "playing";

        const classes = [
          "seat",
          isActive ? "is-active" : "",
          isWinner ? "is-winner" : "",
          p.folded && !p.busted ? "is-folded" : "",
          p.busted ? "is-busted" : "",
        ]
          .filter(Boolean)
          .join(" ");

        // Hole cards
        let cardsHtml = "";
        if (!p.busted && p.cards.length > 0 && !p.folded) {
          const showFace = p.isHero || state.revealAll;
          cardsHtml = p.cards
            .map((c) => {
              const isWinCard = hasShowdown && isWinner && state.winningCardIds.has(c.id);
              const isDimCard = hasShowdown && !isWinCard;
              return renderCardHTML(c, {
                hero: p.isHero,
                small: !p.isHero,
                faceDown: !showFace,
                winner: isWinCard,
                dimmed: isDimCard,
              });
            })
            .join("");
        }

        // Badges
        let badgesHtml = "";
        if (isDealer) badgesHtml += `<span class="badge-dealer" title="庄家">D</span>`;
        if (isSB) badgesHtml += `<span class="badge-blind badge-sb">SB</span>`;
        if (isBB) badgesHtml += `<span class="badge-blind badge-bb">BB</span>`;

        // Action tag
        let actionHtml = "";
        if (p.lastActionText && !p.busted) {
          actionHtml = `<div class="seat-action act-tag-${p.lastActionType || "check"}">${p.lastActionText}</div>`;
        } else if (p.busted) {
          actionHtml = `<div class="seat-action act-tag-fold">已出局</div>`;
        }

        // Bet chips in front
        let betHtml = "";
        if (p.bet > 0 && state.phase === "playing") {
          betHtml = `
            <div class="seat-bet">
              <div class="chip-stack-inline">${renderChipStackHTML(p.bet)}</div>
              <span>${fmt(p.bet)}</span>
            </div>
          `;
        }

        // Floating win amount
        const winFloat = state.winFloats[p.id] ? `<div class="win-float">${state.winFloats[p.id]}</div>` : "";

        const styleBadge = p.style ? `<span class="seat-style">${p.style}</span>` : "";

        return `
          <div class="${classes}" data-pos="${p.pos}">
            ${winFloat}
            <div class="seat-cards">${cardsHtml}</div>
            <div class="seat-card-box">
              <div class="seat-badges">${badgesHtml}</div>
              <div class="seat-avatar" style="background: ${p.avatarBg}">${p.name.slice(0, 1)}</div>
              <div class="seat-info">
                <div class="seat-name-row">
                  <span class="seat-name">${p.name}</span>
                  ${styleBadge}
                </div>
                <div class="seat-stack">$${fmt(p.stack)}</div>
              </div>
            </div>
            ${actionHtml}
            ${betHtml}
          </div>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderPot();
    renderBoard();
    renderSeats();
    if (state.phase === "playing") {
      elResultBanner.hidden = true;
    }
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    // Unlock audio on first gesture
    document.addEventListener("pointerdown", () => Sound.unlock(), { once: true });

    // Welcome modal segmented controls
    bindSegmented("setupMode", (v) => { config.mode = v; syncSegmented("cfgMode", v); });
    bindSegmented("setupSeats", (v) => { config.seatCount = Number(v); syncSegmented("cfgSeats", v); });
    bindSegmented("setupStack", (v) => { config.startStack = Number(v); syncSegmented("cfgStack", v); });
    bindSegmented("setupSpeed", (v) => { config.speed = v; syncSegmented("cfgSpeed", v); });
    $("setupShowHints").addEventListener("change", (e) => {
      config.showHints = e.target.checked;
      $("cfgShowHints").checked = config.showHints;
    });

    // Settings modal controls
    bindSegmented("cfgMode", (v) => { config.mode = v; syncSegmented("setupMode", v); });
    bindSegmented("cfgSeats", (v) => { config.seatCount = Number(v); syncSegmented("setupSeats", v); });
    bindSegmented("cfgStack", (v) => { config.startStack = Number(v); syncSegmented("setupStack", v); });
    bindSegmented("cfgSpeed", (v) => { config.speed = v; syncSegmented("setupSpeed", v); });
    $("cfgShowHints").addEventListener("change", (e) => {
      config.showHints = e.target.checked;
      $("setupShowHints").checked = config.showHints;
      saveJSON(STORAGE_CFG_KEY, config);
      updateHeroHints();
    });
    $("cfgSound").addEventListener("change", (e) => {
      config.sound = e.target.checked;
      Sound.setEnabled(config.sound);
      updateSoundIcons();
      saveJSON(STORAGE_CFG_KEY, config);
    });

    $("btnStartGame").addEventListener("click", () => {
      Sound.unlock();
      Sound.click();
      saveJSON(STORAGE_CFG_KEY, config);
      elWelcomeModal.hidden = true;
      startNewMatch();
    });

    // Top bar
    $("btnLogToggle").addEventListener("click", () => {
      Sound.click();
      elLogDrawer.classList.toggle("open");
    });
    $("btnLogClose").addEventListener("click", () => {
      elLogDrawer.classList.remove("open");
    });

    $("btnRankings").addEventListener("click", () => {
      Sound.click();
      elRankingsModal.hidden = false;
    });
    $("btnRankingsClose").addEventListener("click", () => {
      elRankingsModal.hidden = true;
    });
    elRankingsModal.addEventListener("click", (e) => {
      if (e.target === elRankingsModal) elRankingsModal.hidden = true;
    });

    $("btnSound").addEventListener("click", () => {
      config.sound = !config.sound;
      Sound.setEnabled(config.sound);
      $("cfgSound").checked = config.sound;
      updateSoundIcons();
      saveJSON(STORAGE_CFG_KEY, config);
      if (config.sound) Sound.click();
    });

    $("btnSettings").addEventListener("click", () => {
      Sound.click();
      syncSegmented("cfgMode", config.mode);
      syncSegmented("cfgSeats", config.seatCount);
      syncSegmented("cfgStack", config.startStack);
      syncSegmented("cfgSpeed", config.speed);
      $("cfgShowHints").checked = config.showHints;
      $("cfgSound").checked = config.sound;
      elSettingsModal.hidden = false;
    });
    $("btnSettingsClose").addEventListener("click", () => {
      elSettingsModal.hidden = true;
    });
    elSettingsModal.addEventListener("click", (e) => {
      if (e.target === elSettingsModal) elSettingsModal.hidden = true;
    });

    $("btnApplyRestart").addEventListener("click", () => {
      Sound.click();
      saveJSON(STORAGE_CFG_KEY, config);
      elSettingsModal.hidden = true;
      startNewMatch();
    });

    $("btnResetStats").addEventListener("click", () => {
      stats = { ...defaultStats };
      saveJSON(STORAGE_STATS_KEY, stats);
      updateStatsUI();
      Sound.click();
    });

    // Action buttons
    elBtnFold.addEventListener("click", () => submitHeroAction("fold"));
    elBtnCall.addEventListener("click", () => submitHeroAction("call"));
    elBtnRaise.addEventListener("click", () => submitHeroAction("raise"));

    elRaiseSlider.addEventListener("input", () => {
      const val = parseInt(elRaiseSlider.value, 10);
      elRaiseInput.value = val;
      updateRaiseButtonText(val, parseInt(elRaiseSlider.max, 10));
    });

    elRaiseInput.addEventListener("input", () => {
      const raw = parseInt(elRaiseInput.value, 10);
      if (!isNaN(raw)) {
        const minVal = parseInt(elRaiseSlider.min, 10);
        const maxVal = parseInt(elRaiseSlider.max, 10);
        const clamped = Math.min(maxVal, Math.max(minVal, raw));
        elRaiseSlider.value = clamped;
        updateRaiseButtonText(clamped, maxVal);
      }
    });

    elRaiseInput.addEventListener("blur", () => {
      const raw = parseInt(elRaiseInput.value, 10);
      setRaiseValue(isNaN(raw) ? parseInt(elRaiseSlider.min, 10) : raw);
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        Sound.click();
        applyRaisePreset(btn.dataset.preset);
      });
    });

    // Next hand / Rebuy / New game
    elBtnNextHand.addEventListener("click", () => {
      Sound.click();
      startHand();
    });

    elBtnRebuy.addEventListener("click", () => {
      Sound.chipRaise();
      const hero = state.players[0];
      hero.busted = false;
      hero.stack = config.startStack;
      addLog(`你补充了 ${fmt(config.startStack)} 筹码，继续牌局！`, "log-hand");
      startHand();
    });

    elBtnNewGame.addEventListener("click", () => {
      Sound.click();
      startNewMatch();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" && e.key !== "Enter" && e.key !== "Escape") return;

      if (e.key === "Escape") {
        elSettingsModal.hidden = true;
        elRankingsModal.hidden = true;
        elLogDrawer.classList.remove("open");
        return;
      }

      if (state.phase === "playing" && state.currentTurnIdx === 0) {
        const k = e.key.toLowerCase();
        if (k === "f") {
          e.preventDefault();
          submitHeroAction("fold");
        } else if (k === "c") {
          e.preventDefault();
          submitHeroAction("call");
        } else if (k === "r" || e.key === "Enter") {
          e.preventDefault();
          submitHeroAction("raise");
        }
      } else if (state.phase === "waiting" && !elBtnNextHand.hidden && e.code === "Space") {
        e.preventDefault();
        startHand();
      }
    });
  }

  // ==================== Boot ====================
  function init() {
    syncSegmented("setupMode", config.mode);
    syncSegmented("setupSeats", config.seatCount);
    syncSegmented("setupStack", config.startStack);
    syncSegmented("setupSpeed", config.speed);
    $("setupShowHints").checked = config.showHints;

    syncSegmented("cfgMode", config.mode);
    syncSegmented("cfgSeats", config.seatCount);
    syncSegmented("cfgStack", config.startStack);
    syncSegmented("cfgSpeed", config.speed);
    $("cfgShowHints").checked = config.showHints;
    $("cfgSound").checked = config.sound;

    updateSoundIcons();
    updateStatsUI();
    renderRankingsGuide();

    // Show an inviting preview table behind the welcome modal
    state.players = createPlayers();
    state.board = [
      Poker.createCardFromCode("As"),
      Poker.createCardFromCode("Kh"),
      Poker.createCardFromCode("Qd"),
    ];
    state.dealerIdx = 0;
    renderAll();

    bindEvents();
  }

  init();
})();
