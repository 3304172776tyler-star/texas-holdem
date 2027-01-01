/* Pure Texas Hold'em rules & evaluation engine (browser + Node compatible) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Poker = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const SUITS = [
    { id: "s", symbol: "♠", color: "black", name: "黑桃" },
    { id: "h", symbol: "♥", color: "red", name: "红桃" },
    { id: "d", symbol: "♦", color: "red", name: "方块" },
    { id: "c", symbol: "♣", color: "black", name: "梅花" },
  ];

  const SUIT_MAP = Object.fromEntries(SUITS.map((s) => [s.id, s]));

  const RANK_LABELS = {
    2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
    10: "10", 11: "J", 12: "Q", 13: "K", 14: "A",
  };

  const HAND_NAMES = [
    "高牌",
    "一对",
    "两对",
    "三条",
    "顺子",
    "同花",
    "葫芦",
    "四条",
    "同花顺",
    "皇家同花顺",
  ];

  const HAND_RANKINGS_GUIDE = [
    { rank: 9, name: "皇家同花顺", desc: "同花色的 A-K-Q-J-10", cards: ["As", "Ks", "Qs", "Js", "Ts"] },
    { rank: 8, name: "同花顺", desc: "五张同花色的连续牌", cards: ["9h", "8h", "7h", "6h", "5h"] },
    { rank: 7, name: "四条（金刚）", desc: "四张相同点数的牌 + 一张单牌", cards: ["Qc", "Qd", "Qh", "Qs", "7d"] },
    { rank: 6, name: "葫芦（满堂红）", desc: "三条 + 一对", cards: ["Ks", "Kh", "Kd", "9c", "9s"] },
    { rank: 5, name: "同花", desc: "五张相同花色但不连续的牌", cards: ["Ad", "Jd", "8d", "5d", "3d"] },
    { rank: 4, name: "顺子", desc: "五张连续点数（A可作1或14）", cards: ["8s", "7c", "6d", "5h", "4s"] },
    { rank: 3, name: "三条", desc: "三张相同点数的牌 + 两张单牌", cards: ["Jh", "Jd", "Jc", "8s", "2h"] },
    { rank: 2, name: "两对", desc: "两组对子 + 一张单牌", cards: ["Ac", "As", "9h", "9d", "4c"] },
    { rank: 1, name: "一对", desc: "两张相同点数的牌 + 三张单牌", cards: ["Td", "Ts", "Kh", "7c", "3s"] },
    { rank: 0, name: "高牌", desc: "未构成以上任何牌型，比最大牌", cards: ["As", "Qd", "9c", "6h", "2d"] },
  ];

  function cardId(card) {
    return `${card.rank}${card.suit}`;
  }

  function rankLabel(rank) {
    return RANK_LABELS[rank] || String(rank);
  }

  function cardText(card) {
    return `${rankLabel(card.rank)}${SUIT_MAP[card.suit].symbol}`;
  }

  function createDeck() {
    const deck = [];
    for (const s of SUITS) {
      for (let rank = 2; rank <= 14; rank++) {
        deck.push({ rank, suit: s.id, id: `${rank}${s.id}` });
      }
    }
    return deck;
  }

  function shuffleDeck(deck) {
    const arr = deck.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function createCardFromCode(code) {
    const rCh = code.slice(0, -1).toUpperCase();
    const s = code.slice(-1).toLowerCase();
    const rankMap = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
    const rank = rankMap[rCh] || parseInt(rCh, 10);
    return { rank, suit: s, id: `${rank}${s}` };
  }

  /**
   * Compare two score arrays lexicographically.
   * Returns >0 if a > b, <0 if a < b, 0 if tie.
   */
  function compareScores(a, b) {
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const diff = (a[i] || 0) - (b[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  /**
   * Evaluate exactly 5 cards. Returns { category, score, cards, name, detail }
   */
  function evaluate5(cards) {
    const sorted = cards.slice().sort((a, b) => b.rank - a.rank);
    const ranks = sorted.map((c) => c.rank);

    const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

    // Check straight (including wheel A-2-3-4-5)
    let straightHigh = 0;
    const uniqueRanks = [];
    for (const r of ranks) {
      if (uniqueRanks.length === 0 || uniqueRanks[uniqueRanks.length - 1] !== r) {
        uniqueRanks.push(r);
      }
    }
    if (uniqueRanks.length === 5) {
      if (uniqueRanks[0] - uniqueRanks[4] === 4) {
        straightHigh = uniqueRanks[0];
      } else if (
        uniqueRanks[0] === 14 &&
        uniqueRanks[1] === 5 &&
        uniqueRanks[2] === 4 &&
        uniqueRanks[3] === 3 &&
        uniqueRanks[4] === 2
      ) {
        straightHigh = 5;
      }
    }

    // Frequency groups
    const freq = new Map();
    for (const r of ranks) {
      freq.set(r, (freq.get(r) || 0) + 1);
    }
    const groups = Array.from(freq.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return b[0] - a[0];
    });

    let category = 0;
    let score = [];
    let detail = "";

    if (isFlush && straightHigh > 0) {
      if (straightHigh === 14) {
        category = 9;
        score = [9, 14];
        detail = "皇家同花顺";
      } else {
        category = 8;
        score = [8, straightHigh];
        detail = `同花顺（${rankLabel(straightHigh)}高）`;
      }
    } else if (groups[0][1] === 4) {
      category = 7;
      score = [7, groups[0][0], groups[1][0]];
      detail = `四条（${rankLabel(groups[0][0])}）`;
    } else if (groups[0][1] === 3 && groups[1][1] === 2) {
      category = 6;
      score = [6, groups[0][0], groups[1][0]];
      detail = `葫芦（${rankLabel(groups[0][0])}带${rankLabel(groups[1][0])}）`;
    } else if (isFlush) {
      category = 5;
      score = [5, ...ranks];
      detail = `同花（${rankLabel(ranks[0])}高）`;
    } else if (straightHigh > 0) {
      category = 4;
      score = [4, straightHigh];
      const low = straightHigh === 5 ? "A" : rankLabel(straightHigh - 4);
      detail = `顺子（${low}至${rankLabel(straightHigh)}）`;
    } else if (groups[0][1] === 3) {
      category = 3;
      const kickers = groups.slice(1).map((g) => g[0]);
      score = [3, groups[0][0], ...kickers];
      detail = `三条（${rankLabel(groups[0][0])}）`;
    } else if (groups[0][1] === 2 && groups[1][1] === 2) {
      category = 2;
      const hi = Math.max(groups[0][0], groups[1][0]);
      const lo = Math.min(groups[0][0], groups[1][0]);
      const kicker = groups[2][0];
      score = [2, hi, lo, kicker];
      detail = `两对（${rankLabel(hi)}和${rankLabel(lo)}）`;
    } else if (groups[0][1] === 2) {
      category = 1;
      const kickers = groups.slice(1).map((g) => g[0]);
      score = [1, groups[0][0], ...kickers];
      detail = `一对（${rankLabel(groups[0][0])}）`;
    } else {
      category = 0;
      score = [0, ...ranks];
      detail = `高牌（${rankLabel(ranks[0])}）`;
    }

    return {
      category,
      score,
      cards: sorted,
      name: HAND_NAMES[category],
      detail,
    };
  }

  /**
   * Evaluate best 5-card hand from 2..7 cards.
   * For 2..4 cards (preflop / partial), returns best partial descriptor.
   */
  function evaluateBestHand(cards) {
    if (!cards || cards.length === 0) return null;
    if (cards.length < 5) {
      const sorted = cards.slice().sort((a, b) => b.rank - a.rank);
      const freq = new Map();
      for (const c of sorted) freq.set(c.rank, (freq.get(c.rank) || 0) + 1);
      const groups = Array.from(freq.entries()).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
      if (groups[0][1] === 2) {
        return {
          category: 1,
          score: [1, groups[0][0]],
          cards: sorted,
          name: "一对",
          detail: `口袋对子（${rankLabel(groups[0][0])}）`,
        };
      }
      const suited = cards.length === 2 && cards[0].suit === cards[1].suit;
      const base = `高牌（${rankLabel(sorted[0].rank)}${sorted[1] ? rankLabel(sorted[1].rank) : ""}）`;
      return {
        category: 0,
        score: [0, ...sorted.map((c) => c.rank)],
        cards: sorted,
        name: "高牌",
        detail: suited ? `${base} · 同花` : base,
      };
    }

    const n = cards.length;
    let best = null;
    const combo = new Array(5);

    function choose(start, depth) {
      if (depth === 5) {
        const res = evaluate5(combo);
        if (!best || compareScores(res.score, best.score) > 0) {
          best = res;
        }
        return;
      }
      for (let i = start; i <= n - (5 - depth); i++) {
        combo[depth] = cards[i];
        choose(i + 1, depth + 1);
      }
    }

    choose(0, 0);
    return best;
  }

  /**
   * Detect postflop drawing outs (flush draw, OESD, gutshot, overcards)
   */
  function analyzeDraws(holeCards, board) {
    const draws = [];
    if (!holeCards || holeCards.length < 2 || !board || board.length < 3 || board.length >= 5) {
      return { draws, hasFlushDraw: false, hasOESD: false, hasGutshot: false, outs: 0 };
    }
    const all = holeCards.concat(board);
    const suitCounts = {};
    for (const c of all) suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;

    let hasFlushDraw = false;
    let outs = 0;
    const currentEval = evaluateBestHand(all);

    for (const s of Object.keys(suitCounts)) {
      if (suitCounts[s] === 4 && currentEval.category < 5) {
        hasFlushDraw = true;
        outs += 9;
        draws.push("同花听牌");
        break;
      }
    }

    // Straight draws
    let hasOESD = false;
    let hasGutshot = false;
    if (currentEval.category < 4) {
      const rankSet = new Set(all.map((c) => c.rank));
      if (rankSet.has(14)) rankSet.add(1);
      let completingRanks = 0;
      for (let r = 2; r <= 14; r++) {
        if (rankSet.has(r)) continue;
        // check if adding r forms a 5-rank consecutive run
        const test = new Set(rankSet);
        test.add(r);
        if (r === 14) test.add(1);
        let run = 0;
        let formed = false;
        for (let x = 1; x <= 14; x++) {
          if (test.has(x)) {
            run++;
            if (run >= 5) {
              formed = true;
              break;
            }
          } else {
            run = 0;
          }
        }
        if (formed) completingRanks++;
      }
      if (completingRanks >= 2) {
        hasOESD = true;
        outs += hasFlushDraw ? 6 : 8;
        draws.push("两头顺听牌");
      } else if (completingRanks === 1) {
        hasGutshot = true;
        outs += hasFlushDraw ? 3 : 4;
        draws.push("卡顺听牌");
      }
    }

    // Overcards when currently high card
    if (currentEval.category === 0 && board.length === 3) {
      const boardMax = Math.max(...board.map((c) => c.rank));
      const over = holeCards.filter((c) => c.rank > boardMax).length;
      if (over === 2) {
        draws.push("两张高牌");
        outs += 3;
      }
    }

    return { draws, hasFlushDraw, hasOESD, hasGutshot, outs };
  }

  /**
   * Preflop hand strength score (0..100 scale, inspired by Chen formula)
   */
  function preflopStrength(cardA, cardB) {
    const hi = Math.max(cardA.rank, cardB.rank);
    const lo = Math.min(cardA.rank, cardB.rank);
    const suited = cardA.suit === cardB.suit;
    const isPair = hi === lo;
    const gap = hi - lo - 1;

    const baseMap = {
      14: 10, 13: 8, 12: 7, 11: 6, 10: 5, 9: 4.5, 8: 4, 7: 3.5, 6: 3, 5: 2.5, 4: 2, 3: 1.5, 2: 1,
    };

    let score = baseMap[hi] || 1;
    if (isPair) {
      score = Math.max(5, score * 2);
      if (hi === 5) score = 6;
    } else {
      if (suited) score += 2;
      if (gap === 0) score += 0;
      else if (gap === 1) score -= 1;
      else if (gap === 2) score -= 2;
      else if (gap === 3) score -= 4;
      else score -= 5;

      if (gap <= 1 && hi < 12) score += 1;
    }

    score = Math.ceil(Math.max(0, score));
    // Map Chen (-1..20) cleanly to ~10..99
    return Math.min(99, Math.max(12, Math.round((score / 20) * 100)));
  }

  /**
   * Fast integer encoding for 5..7 card hand comparison (used in Monte Carlo equity)
   */
  function fastScore5(ranks, suits) {
    // Expect length 5..7 arrays of numbers (rank 2..14, suit 0..3)
    const n = ranks.length;
    let bestVal = 0;

    // Count ranks & suits
    const rc = new Int8Array(15);
    const sc = new Int8Array(4);
    for (let i = 0; i < n; i++) {
      rc[ranks[i]]++;
      sc[suits[i]]++;
    }

    // Check flush suit
    let flushSuit = -1;
    for (let s = 0; s < 4; s++) {
      if (sc[s] >= 5) {
        flushSuit = s;
        break;
      }
    }

    if (flushSuit !== -1) {
      const frc = new Int8Array(15);
      for (let i = 0; i < n; i++) {
        if (suits[i] === flushSuit) frc[ranks[i]] = 1;
      }
      // Straight flush check
      let run = 0;
      let sfHigh = 0;
      if (frc[14]) run = 1;
      for (let r = 2; r <= 14; r++) {
        if (frc[r]) {
          run++;
          if (run >= 5) sfHigh = r;
        } else {
          run = 0;
        }
      }
      if (sfHigh > 0) {
        return (8 << 20) | (sfHigh << 16);
      }
      // Regular flush: top 5 ranks
      let val = 5 << 20;
      let picked = 0;
      for (let r = 14; r >= 2 && picked < 5; r--) {
        if (frc[r]) {
          val |= r << (16 - picked * 4);
          picked++;
        }
      }
      bestVal = val;
    }

    // Quads, trips, pairs
    let quad = 0;
    let trip1 = 0;
    let trip2 = 0;
    let pair1 = 0;
    let pair2 = 0;
    for (let r = 14; r >= 2; r--) {
      const c = rc[r];
      if (c === 4) {
        if (!quad) quad = r;
      } else if (c === 3) {
        if (!trip1) trip1 = r;
        else if (!trip2) trip2 = r;
      } else if (c === 2) {
        if (!pair1) pair1 = r;
        else if (!pair2) pair2 = r;
      }
    }

    if (quad) {
      let kicker = 0;
      for (let r = 14; r >= 2; r--) {
        if (r !== quad && rc[r] > 0) {
          kicker = r;
          break;
        }
      }
      return (7 << 20) | (quad << 16) | (kicker << 12);
    }

    if (trip1 && (trip2 || pair1)) {
      const housePair = Math.max(trip2, pair1);
      return (6 << 20) | (trip1 << 16) | (housePair << 12);
    }

    if (bestVal > 0) {
      return bestVal; // Flush beats straight/trips/etc.
    }

    // Straight
    let run = 0;
    let stHigh = 0;
    if (rc[14] > 0) run = 1;
    for (let r = 2; r <= 14; r++) {
      if (rc[r] > 0) {
        run++;
        if (run >= 5) stHigh = r;
      } else {
        run = 0;
      }
    }
    if (stHigh > 0) {
      return (4 << 20) | (stHigh << 16);
    }

    if (trip1) {
      let val = (3 << 20) | (trip1 << 16);
      let shift = 12;
      for (let r = 14; r >= 2 && shift >= 8; r--) {
        if (r !== trip1 && rc[r] > 0) {
          val |= r << shift;
          shift -= 4;
        }
      }
      return val;
    }

    if (pair1 && pair2) {
      let kicker = 0;
      for (let r = 14; r >= 2; r--) {
        if (r !== pair1 && r !== pair2 && rc[r] > 0) {
          kicker = r;
          break;
        }
      }
      return (2 << 20) | (pair1 << 16) | (pair2 << 12) | (kicker << 8);
    }

    if (pair1) {
      let val = (1 << 20) | (pair1 << 16);
      let shift = 12;
      for (let r = 14; r >= 2 && shift >= 4; r--) {
        if (r !== pair1 && rc[r] > 0) {
          val |= r << shift;
          shift -= 4;
        }
      }
      return val;
    }

    // High card
    let val = 0;
    let picked = 0;
    for (let r = 14; r >= 2 && picked < 5; r--) {
      if (rc[r] > 0) {
        val |= r << (16 - picked * 4);
        picked++;
      }
    }
    return val;
  }

  const SUIT_NUM = { s: 0, h: 1, d: 2, c: 3 };

  /**
   * Estimate equity (0..1) via fast Monte Carlo rollouts against numOpponents random hands.
   */
  function estimateEquity(holeCards, board, numOpponents = 1, iterations = 220) {
    if (!holeCards || holeCards.length < 2) return 0;
    const opps = Math.max(1, numOpponents);
    const used = new Set();
    for (const c of holeCards) used.add(c.id);
    for (const c of board) used.add(c.id);

    const remaining = [];
    for (let s = 0; s < 4; s++) {
      const sid = SUITS[s].id;
      for (let r = 2; r <= 14; r++) {
        if (!used.has(`${r}${sid}`)) {
          remaining.push({ rank: r, suit: s });
        }
      }
    }

    const needBoard = 5 - board.length;
    const heroR = new Int8Array(7);
    const heroS = new Int8Array(7);
    const oppR = new Int8Array(7);
    const oppS = new Int8Array(7);

    heroR[0] = holeCards[0].rank;
    heroS[0] = SUIT_NUM[holeCards[0].suit];
    heroR[1] = holeCards[1].rank;
    heroS[1] = SUIT_NUM[holeCards[1].suit];

    for (let i = 0; i < board.length; i++) {
      heroR[2 + i] = board[i].rank;
      heroS[2 + i] = SUIT_NUM[board[i].suit];
      oppR[2 + i] = board[i].rank;
      oppS[2 + i] = SUIT_NUM[board[i].suit];
    }

    let scoreSum = 0;
    const remLen = remaining.length;
    const drawCount = needBoard + opps * 2;

    for (let iter = 0; iter < iterations; iter++) {
      // Partial Fisher-Yates shuffle for drawCount cards
      for (let i = 0; i < drawCount; i++) {
        const j = i + Math.floor(Math.random() * (remLen - i));
        const tmp = remaining[i];
        remaining[i] = remaining[j];
        remaining[j] = tmp;
      }

      for (let b = 0; b < needBoard; b++) {
        const c = remaining[b];
        const idx = 2 + board.length + b;
        heroR[idx] = c.rank;
        heroS[idx] = c.suit;
        oppR[idx] = c.rank;
        oppS[idx] = c.suit;
      }

      const heroScore = fastScore5(heroR, heroS);
      let beaten = false;
      let ties = 0;

      for (let o = 0; o < opps; o++) {
        const c1 = remaining[needBoard + o * 2];
        const c2 = remaining[needBoard + o * 2 + 1];
        oppR[0] = c1.rank;
        oppS[0] = c1.suit;
        oppR[1] = c2.rank;
        oppS[1] = c2.suit;
        const oScore = fastScore5(oppR, oppS);
        if (oScore > heroScore) {
          beaten = true;
          break;
        } else if (oScore === heroScore) {
          ties++;
        }
      }

      if (!beaten) {
        scoreSum += ties === 0 ? 1 : 1 / (ties + 1);
      }
    }

    return scoreSum / iterations;
  }

  /**
   * Compute main pot and side pots from players' totalCommitted amounts.
   * Each player object needs: { id, totalCommitted, folded }
   * Returns array of { amount, eligibleIds } in order (Main pot first, then Side pots).
   */
  function calculateSidePots(players) {
    const levels = Array.from(
      new Set(
        players
          .filter((p) => p.totalCommitted > 0 && !p.folded)
          .map((p) => p.totalCommitted)
      )
    ).sort((a, b) => a - b);

    // Edge case: if all active players folded except 1, single pot of everything
    const pots = [];
    let prev = 0;
    for (const level of levels) {
      let amount = 0;
      for (const p of players) {
        const contrib = Math.max(0, Math.min(p.totalCommitted, level) - Math.min(p.totalCommitted, prev));
        amount += contrib;
      }
      const eligibleIds = players
        .filter((p) => !p.folded && p.totalCommitted >= level)
        .map((p) => p.id);
      if (amount > 0) {
        pots.push({ amount, eligibleIds });
      }
      prev = level;
    }

    // Include any excess chips contributed exclusively by folded players into the last pot
    const maxLevel = levels.length > 0 ? levels[levels.length - 1] : 0;
    let deadExcess = 0;
    for (const p of players) {
      if (p.totalCommitted > maxLevel) {
        deadExcess += p.totalCommitted - maxLevel;
      }
    }
    if (deadExcess > 0 && pots.length > 0) {
      pots[pots.length - 1].amount += deadExcess;
    }

    return pots;
  }

  /**
   * Settle pots at showdown (or uncontested win).
   * players: [{ id, seatIndex, cards, totalCommitted, folded }]
   * board: array of cards
   * dealerSeat: seat index for odd-chip ordering
   */
  function settleShowdown(players, board, dealerSeat = 0) {
    const active = players.filter((p) => !p.folded);
    const totalPot = players.reduce((s, p) => s + p.totalCommitted, 0);

    // Uncontested pot (everyone else folded)
    if (active.length === 1) {
      const winner = active[0];
      return {
        pots: [{ name: "底池", amount: totalPot, winnerIds: [winner.id], hand: null }],
        payouts: { [winner.id]: totalPot },
        evaluations: {},
        uncontested: true,
      };
    }

    const evaluations = {};
    for (const p of active) {
      evaluations[p.id] = evaluateBestHand(p.cards.concat(board));
    }

    const rawPots = calculateSidePots(players);
    const payouts = {};
    const settledPots = [];

    rawPots.forEach((pot, idx) => {
      const eligiblePlayers = active.filter((p) => pot.eligibleIds.includes(p.id));
      let bestScore = null;
      let winners = [];
      for (const p of eligiblePlayers) {
        const sc = evaluations[p.id].score;
        if (!bestScore || compareScores(sc, bestScore) > 0) {
          bestScore = sc;
          winners = [p];
        } else if (compareScores(sc, bestScore) === 0) {
          winners.push(p);
        }
      }

      // Order winners clockwise from left of dealer for odd chip rule
      winners.sort((a, b) => {
        const da = (a.seatIndex - dealerSeat - 1 + 10) % 10;
        const db = (b.seatIndex - dealerSeat - 1 + 10) % 10;
        return da - db;
      });

      const share = Math.floor(pot.amount / winners.length);
      let rem = pot.amount % winners.length;

      for (const w of winners) {
        const won = share + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
        payouts[w.id] = (payouts[w.id] || 0) + won;
      }

      settledPots.push({
        name: idx === 0 ? "主池" : `边池${idx}`,
        amount: pot.amount,
        winnerIds: winners.map((w) => w.id),
        hand: winners.length > 0 ? evaluations[winners[0].id] : null,
      });
    });

    return {
      pots: settledPots,
      payouts,
      evaluations,
      uncontested: false,
    };
  }

  return {
    SUITS,
    SUIT_MAP,
    RANK_LABELS,
    HAND_NAMES,
    HAND_RANKINGS_GUIDE,
    cardId,
    rankLabel,
    cardText,
    createDeck,
    shuffleDeck,
    createCardFromCode,
    compareScores,
    evaluate5,
    evaluateBestHand,
    analyzeDraws,
    preflopStrength,
    estimateEquity,
    calculateSidePots,
    settleShowdown,
  };
});
