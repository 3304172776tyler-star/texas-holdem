/* Smart personality-driven Texas Hold'em AI */
(function (global) {
  const Poker = global.Poker;

  const AI_PROFILES = [
    {
      name: "林克",
      style: "紧凶",
      avatarBg: "linear-gradient(135deg, #2b6cb0, #1a365d)",
      tightness: 0.72,
      aggression: 0.76,
      bluffFreq: 0.12,
      callDown: 0.42,
    },
    {
      name: "小梅",
      style: "松凶",
      avatarBg: "linear-gradient(135deg, #c53030, #742a2a)",
      tightness: 0.34,
      aggression: 0.82,
      bluffFreq: 0.24,
      callDown: 0.56,
    },
    {
      name: "老周",
      style: "稳健",
      avatarBg: "linear-gradient(135deg, #2f855a, #1c4532)",
      tightness: 0.66,
      aggression: 0.38,
      bluffFreq: 0.06,
      callDown: 0.64,
    },
    {
      name: "阿杰",
      style: "诈唬",
      avatarBg: "linear-gradient(135deg, #b7791f, #744210)",
      tightness: 0.44,
      aggression: 0.78,
      bluffFreq: 0.32,
      callDown: 0.48,
    },
    {
      name: "苏珊",
      style: "均衡",
      avatarBg: "linear-gradient(135deg, #6b46c1, #44337a)",
      tightness: 0.55,
      aggression: 0.62,
      bluffFreq: 0.16,
      callDown: 0.52,
    },
  ];

  function clampRaise(amount, minRaiseTo, maxRaiseTo, bb) {
    if (amount >= maxRaiseTo) return maxRaiseTo;
    const rounded = Math.round(amount / (bb >= 20 ? 10 : 5)) * (bb >= 20 ? 10 : 5);
    return Math.min(maxRaiseTo, Math.max(minRaiseTo, rounded));
  }

  /**
   * Decide action for an AI player.
   * Returns { type: "fold" | "check" | "call" | "raise", raiseTo?: number }
   */
  function decideAction(ctx) {
    const {
      player,
      board,
      pot,
      currentBet,
      minRaiseTo,
      bb,
      street,
      activeOpponents,
      canRaise,
      raiseCount,
    } = ctx;

    const profile = player.profile || AI_PROFILES[0];
    const toCall = Math.max(0, currentBet - player.bet);
    const maxRaiseTo = player.bet + player.stack;
    const effectiveStack = player.stack;
    const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
    const rand = Math.random();

    // ================= Preflop =================
    if (street === 0) {
      const strength = Poker.preflopStrength(player.cards[0], player.cards[1]) / 100;
      const jitter = (Math.random() - 0.5) * 0.14;
      const eff = Math.max(0.05, Math.min(0.99, strength + jitter));

      const openThreshold = 0.25 + profile.tightness * 0.28;
      const raiseThreshold = 0.50 + profile.tightness * 0.22;
      const bigRaiseThreshold = 0.78;

      if (toCall === 0) {
        if (canRaise && (eff >= raiseThreshold || rand < profile.bluffFreq * 0.5)) {
          const target = clampRaise(bb * (2.5 + Math.random()), minRaiseTo, maxRaiseTo, bb);
          return { type: "raise", raiseTo: target };
        }
        return { type: "check" };
      }

      // Facing a raise/blind
      const betRatio = toCall / Math.max(1, bb);
      const facing3Bet = raiseCount >= 2;
      const callThreshold = facing3Bet
        ? openThreshold + 0.22 + Math.min(0.18, betRatio * 0.015)
        : openThreshold + Math.min(0.24, Math.max(0, betRatio - 1) * 0.025);

      if (canRaise && (eff >= bigRaiseThreshold || (eff >= raiseThreshold && !facing3Bet && rand < profile.aggression * 0.65))) {
        const mult = 2.6 + rand * 1.1;
        const size = currentBet + Math.max(bb * 2, pot * (0.65 + rand * 0.35));
        const target = clampRaise(Math.max(minRaiseTo, Math.min(size, currentBet * mult)), minRaiseTo, maxRaiseTo, bb);
        if (target >= maxRaiseTo * 0.85) {
          return { type: "raise", raiseTo: maxRaiseTo };
        }
        return { type: "raise", raiseTo: target };
      }

      if (eff >= callThreshold || (toCall <= bb && eff >= openThreshold - 0.12)) {
        return { type: "call" };
      }

      // Occasional blind defense
      if (toCall <= bb * 2 && rand < profile.bluffFreq * 0.45 && effectiveStack > bb * 10) {
        return { type: "call" };
      }

      return { type: "fold" };
    }

    // ================= Postflop =================
    const iterations = street === 3 ? 130 : 110;
    const rawEquity = Poker.estimateEquity(player.cards, board, Math.max(1, activeOpponents), iterations);
    const drawInfo = Poker.analyzeDraws(player.cards, board);
    const evalHand = Poker.evaluateBestHand(player.cards.concat(board));

    // Add slight draw/implied odds boost and personality jitter
    const drawBoost = street < 3 ? (drawInfo.hasFlushDraw ? 0.08 : 0) + (drawInfo.hasOESD ? 0.07 : 0) : 0;
    const jitter = (Math.random() - 0.5) * 0.1;
    const equity = Math.max(0.02, Math.min(0.99, rawEquity + drawBoost + jitter));

    // Free to check
    if (toCall === 0) {
      const valueBet = equity >= 0.60;
      const thinValue = equity >= 0.48 && rand < profile.aggression * 0.6;
      const semiBluff = (drawInfo.hasFlushDraw || drawInfo.hasOESD) && rand < profile.aggression * 0.55;
      const pureBluff = rand < profile.bluffFreq * (street === 3 ? 0.55 : 0.7);

      if (canRaise && (valueBet || thinValue || semiBluff || pureBluff)) {
        const potFrac = valueBet ? 0.58 + rand * 0.35 : 0.38 + rand * 0.25;
        let target = currentBet + Math.max(bb, pot * potFrac);
        // Strong made hands on river occasionally shove
        if (evalHand.category >= 4 && street === 3 && effectiveStack <= pot * 1.4 && rand < 0.45) {
          target = maxRaiseTo;
        }
        return { type: "raise", raiseTo: clampRaise(target, minRaiseTo, maxRaiseTo, bb) };
      }
      return { type: "check" };
    }

    // Facing a bet
    const edge = equity - potOdds;
    const bigHand = evalHand.category >= 3 || rawEquity >= 0.76;

    // Raise for value or semi-bluff
    if (canRaise) {
      if (bigHand && rand < profile.aggression * 0.72) {
        const raiseSize = currentBet + Math.max(minRaiseTo - currentBet, (pot + toCall) * (0.6 + rand * 0.4));
        const target = raiseSize >= maxRaiseTo * 0.78 ? maxRaiseTo : clampRaise(raiseSize, minRaiseTo, maxRaiseTo, bb);
        return { type: "raise", raiseTo: target };
      }
      if ((drawInfo.hasFlushDraw || drawInfo.hasOESD) && street < 3 && rand < profile.bluffFreq * 0.5) {
        const target = clampRaise(currentBet + Math.max(bb * 2, pot * 0.75), minRaiseTo, maxRaiseTo, bb);
        return { type: "raise", raiseTo: target };
      }
      if (edge > -0.05 && rand < profile.bluffFreq * 0.22 && raiseCount < 2) {
        const target = clampRaise(currentBet + Math.max(bb * 2, pot * 0.65), minRaiseTo, maxRaiseTo, bb);
        return { type: "raise", raiseTo: target };
      }
    }

    // Call if pot odds justify it or personality likes calling down
    const tolerance = (profile.callDown - 0.5) * 0.14;
    if (edge >= -0.04 - tolerance) {
      return { type: "call" };
    }

    // If pot commit is very high, call down with decent pair/draw
    if (toCall <= player.stack * 0.22 && rawEquity >= 0.28) {
      return { type: "call" };
    }

    return { type: "fold" };
  }

  global.PokerAI = {
    AI_PROFILES,
    decideAction,
  };
})(typeof window !== "undefined" ? window : globalThis);
