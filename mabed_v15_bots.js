//*********** BASLANGIC VE AYARLAR **************
(() => {
  if (window.__MABED_BOTS_V15__) return;
  window.__MABED_BOTS_V15__ = true;

  // Masa ve bot secenekleri (varsayilan: 4 kisi)
  const MODES = [
    { key: "4p_0b", label: "4 kişi", seats: 4, bots: 0 },
    { key: "1p_3b", label: "1 kişi + 3 bot", seats: 4, bots: 3 },
    { key: "2p_2b", label: "2 kişi + 2 bot", seats: 4, bots: 2 },
    { key: "3p_0b", label: "3 kişi", seats: 3, bots: 0 },
    { key: "3p_1b", label: "3 kişi + 1 bot", seats: 4, bots: 1 }
  ];

  // Aktif masa ayari ve zamanlayici degiskenleri
  window.__botCfg = window.__botCfg || { mode: "4p_0b", seats: 4, bots: 0 };

  let tDraw = null;
  let tDisc = null;
  let turnKey = "";
  let handLocked = false;
  let lastDiscardedInfo = null;

//*********** ZAMANLAYICI TEMIZLEME **************
  const clearTimers = () => {
    clearTimeout(tDraw);
    clearTimeout(tDisc);
    tDraw = null;
    tDisc = null;
  };

//*********** SKOR TABLOSU KONTROLU **************
  const isScoreOpen = () => {
    const el = document.getElementById("scoreboard-modal");
    return !!(el && getComputedStyle(el).display !== "none");
  };

//*********** GERCEK OKEY KONTROLU **************
  const isActualOkey = (t) => {
    if (!t || t.isFakeOkey || typeof okeyTile === "undefined" || !okeyTile) return false;
    return t.color === okeyTile.color && t.number === okeyTile.number;
  };

//*********** CEZA MODU KONTROLU **************
  const isPenaltyEnabled = () => {
    if (typeof isCezali === "boolean") return isCezali;
    if (typeof window.isCezali === "boolean") return window.isCezali;
    if (typeof window.penaltyEnabled === "boolean") return window.penaltyEnabled;
    if (typeof penaltyEnabled === "boolean") return penaltyEnabled;
    const el = document.getElementById("penalty-toggle") || document.getElementById("cezali-toggle");
    if (el && typeof el.checked === "boolean") return el.checked;
    return true;
  };

//*********** IKI TASIN AYNI OLMA KONTROLU **************
  const sameTile = (a, b) => {
    if (!a || !b) return false;
    if (a.id && b.id) return a.id === b.id;
    return a.color === b.color && Number(a.number) === Number(b.number) && !!a.isFakeOkey === !!b.isFakeOkey;
  };

//*********** OYUNCUYA CEZA YAZMA **************
  const applyPenaltyToPlayer = (targetSeat, points, reasonText) => {
    if (!isPenaltyEnabled()) return;
    if (typeof players === "undefined" || !Array.isArray(players)) return;
    const pts = Math.max(0, Number(points) || 0);
    if (pts === 0) return;

    if (typeof window.applyPenalty === "function") {
      try {
        window.applyPenalty(targetSeat, pts, reasonText, true);
        if (typeof broadcastGameState === "function" && typeof netMode !== "undefined" && netMode === "host") {
          broadcastGameState();
        }
        return;
      } catch (_) {}
    }

    const p = players.find(pl => pl && pl.seatIndex === targetSeat);
    if (!p) return;

    p.roundDelta = (Number(p.roundDelta) || 0) + pts;
    p.totalScore = (Number(p.totalScore) || 0) + pts;

    if (typeof pushTableNotice === "function") {
      try { pushTableNotice(`${p.name || ("Koltuk " + (targetSeat + 1))} +${pts} ceza (${reasonText}).`); } catch (_) {}
    }
    if (typeof renderScoreboard === "function") {
      try { renderScoreboard(); } catch (_) {}
    }
    if (typeof broadcastGameState === "function" && typeof netMode !== "undefined" && netMode === "host") {
      try { broadcastGameState(); } catch (_) {}
    }
  };

//*********** SOLDAN ALINAN TAS CEZASI KONTROLU **************
  const checkLeftDiscardMeldPenalty = (takerSeat, takenTile, wasOpenedBefore) => {
    const shared = (typeof window !== "undefined") ? window.__lastLeftTake : null;
    if (shared && (shared.consumed || shared.meldPenaltyApplied || shared.revertedDiscardPenalty)) {
      if (lastDiscardedInfo) lastDiscardedInfo.consumed = true;
      return;
    }

    if (!lastDiscardedInfo || !takenTile) return;
    if (lastDiscardedInfo.consumed) return;
    if (!sameTile(lastDiscardedInfo.tile, takenTile)) return;

    const throwerSeat = lastDiscardedInfo.seat;
    if (typeof throwerSeat !== "number" || throwerSeat === takerSeat) return;

    const taker = Array.isArray(players) ? players.find(p => p && p.seatIndex === takerSeat) : null;
    const alreadyOpened = wasOpenedBefore || !!(taker && taker.opened);
    if (!alreadyOpened) return;

    const tileNum = isActualOkey(takenTile)
      ? (Number(okeyTile?.number) || 0)
      : (Number(takenTile.number) || 0);
    const penalty = tileNum * 10;

    lastDiscardedInfo.consumed = true;
    if (shared) {
      shared.consumed = true;
      shared.meldPenaltyApplied = true;
    }
    applyPenaltyToPlayer(throwerSeat, penalty, `soldan alınıp işlenen taş (${tileNum}x10)`);
  };

//*********** MASA MODUNU UYGULAMA **************
  const applyMode = (modeKey) => {
    const m = MODES.find(x => x.key === modeKey) || MODES[0];
    window.__botCfg = { mode: m.key, seats: m.seats, bots: m.bots };
    if (typeof maxSeats !== "undefined") maxSeats = m.seats;
    reconcileLobbyBots();
    if (typeof updateLobbyUI === "function") {
      try { updateLobbyUI(); } catch (_) {}
    }
    if (typeof broadcastLobbyState === "function" && typeof netMode !== "undefined" && netMode === "host") {
      try { broadcastLobbyState(); } catch (_) {}
    }
  };

//*********** MOD SECIM KUTUSUNU ESITLEME **************
  const syncSelect = () => {
    const sel = document.getElementById("seat-count-select");
    if (!sel) return;

    const expectedKeys = MODES.map(m => m.key);
    const currentKeys = Array.from(sel.options).map(o => o.value);
    const needsRebuild =
      sel.dataset.botReady !== "1" ||
      currentKeys.length !== expectedKeys.length ||
      expectedKeys.some((k, i) => currentKeys[i] !== k);

    if (needsRebuild) {
      const prevMode = (window.__botCfg && window.__botCfg.mode) || sel.value || MODES[0].key;
      sel.innerHTML = "";
      for (const m of MODES) {
        const opt = document.createElement("option");
        opt.value = m.key;
        opt.textContent = m.label;
        opt.dataset.seats = String(m.seats);
        opt.dataset.bots = String(m.bots);
        sel.appendChild(opt);
      }
      sel.value = expectedKeys.includes(prevMode) ? prevMode : MODES[0].key;
      applyMode(sel.value);
    }

    if (sel.dataset.botChangeBound !== "1") {
      sel.dataset.botChangeBound = "1";
      sel.addEventListener("change", () => applyMode(sel.value));
    }
    sel.dataset.botReady = "1";
  };

//*********** MASADAN BIR BOT CIKARMA **************
  const evictOneBot = () => {
    if (typeof players === "undefined" || !Array.isArray(players)) return false;
    for (let i = players.length - 1; i >= 0; i--) {
      if (players[i] && players[i].isBot) {
        players.splice(i, 1);
        return true;
      }
    }
    return false;
  };

//*********** LOBIDEKI BOTLARI DENGLEME **************
  const reconcileLobbyBots = () => {
    if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return;
    if (typeof netMode !== "undefined" && netMode !== "host") return;

    const cfg = window.__botCfg || { seats: 4, bots: 3 };
    const mySeat = (typeof mySeatIndex === "number") ? mySeatIndex : 0;

    players.forEach((p, i) => {
      if (!p) return;
      if (typeof p.seatIndex !== "number") p.seatIndex = i;
      if (p.seatIndex === mySeat) p.isBot = false;
    });

    const humans = players.filter(p => p && !p.isBot);
    const maxAllowedBots = Math.max(0, Math.min(cfg.bots, cfg.seats - humans.length));
    let currentBots = players.filter(p => p && p.isBot);

    while (currentBots.length > maxAllowedBots) {
      if (!evictOneBot()) break;
      currentBots = players.filter(p => p && p.isBot);
    }

    let botNo = currentBots.length + 1;
    while (players.length < cfg.seats && currentBots.length < maxAllowedBots) {
      const used = new Set(players.map(p => p.seatIndex));
      let s = 0;
      while (used.has(s)) s++;
      const botObj = {
        seatIndex: s,
        peerId: "bot-" + s,
        name: "Bot " + botNo++,
        isBot: true,
        tileCount: 0,
        hand: [],
        opened: false,
        openedByPairs: false,
        discardPile: [],
        roundDelta: 0,
        totalScore: 0
      };
      players.push(botObj);
      currentBots.push(botObj);
    }

    players.sort((a, b) => (a.seatIndex || 0) - (b.seatIndex || 0));
    players.forEach((p, idx) => { p.seatIndex = idx; });
  };

//*********** BOTUN ATACAGI TASI SECMESI **************
  const pickBotDiscard = (bot) => {
    if (!bot || !Array.isArray(bot.hand)) return null;
    bot.hand = bot.hand.filter(Boolean);
    if (bot.hand.length <= 1) return null;

    const safeIdx = bot.hand.findIndex(t => t && !isActualOkey(t) && !t.isFakeOkey);
    if (safeIdx >= 0) return bot.hand.splice(safeIdx, 1)[0];
    return bot.hand.pop();
  };

//*********** TAS PUANI HESABI **************
  const getTilePoints = (t) => {
    if (!t) return 0;
    if (isActualOkey(t)) return Number(okeyTile?.number) || 0;
    return Number(t.number) || 0;
  };

//*********** getActiveOpenThreshold fonksiyonu **************
  const getActiveOpenThreshold = () => {
    const base = (typeof currentMinSeriesThreshold === "number" && currentMinSeriesThreshold > 0)
      ? currentMinSeriesThreshold
      : 101;

    let maxTablePoints = 0;
    if (typeof tableMelds !== "undefined" && Array.isArray(tableMelds)) {
      const byOwner = new Map();
      for (const m of tableMelds) {
        if (!m || m.type === "pairs" || !Array.isArray(m.tiles)) continue;
        const key = m.ownerSeat ?? m.ownerName ?? "table";
        const sum = m.tiles.reduce((acc, t) => acc + getTilePoints(t), 0);
        byOwner.set(key, (byOwner.get(key) || 0) + sum);
      }
      for (const v of byOwner.values()) {
        if (v > maxTablePoints) maxTablePoints = v;
      }
    }

    const lastOpenerMatch = (typeof lastOpenerText === "string")
      ? lastOpenerText.match(/\((\d+)\)/)
      : null;
    const lastPts = lastOpenerMatch ? Number(lastOpenerMatch[1]) : 0;

    const highestOpened = Math.max(maxTablePoints, lastPts);
    if (highestOpened >= base) {
      return highestOpened + 1;
    }
    return base;
  };

//*********** getActivePairsThreshold fonksiyonu **************
  const getActivePairsThreshold = () => {
    const base = (typeof currentMinPairsThreshold === "number" && currentMinPairsThreshold > 0)
      ? currentMinPairsThreshold
      : 5;

    let maxOpenedPairs = 0;
    if (typeof tableMelds !== "undefined" && Array.isArray(tableMelds)) {
      const byOwner = new Map();
      for (const m of tableMelds) {
        if (!m || m.type !== "pairs") continue;
        const key = m.ownerSeat ?? m.ownerName ?? "table";
        byOwner.set(key, (byOwner.get(key) || 0) + 1);
      }
      for (const v of byOwner.values()) {
        if (v > maxOpenedPairs) maxOpenedPairs = v;
      }
    }

    const pairMatch = (typeof lastOpenerText === "string")
      ? lastOpenerText.match(/(\d+)\s*Çift/i)
      : null;
    const lastPairs = pairMatch ? Number(pairMatch[1]) : 0;

    const highestPairs = Math.max(maxOpenedPairs, lastPairs);
    if (highestPairs >= base) {
      return Math.min(7, highestPairs + 1);
    }
    return base;
  };

//*********** tryBotOpenPairs fonksiyonu **************
  const tryBotOpenPairs = (bot, seat, hand, realOkeys, normalTiles) => {
    const minPairs = getActivePairsThreshold();

    const tileKey = (t) => `${t.color}|${Number(t.number) || 0}`;
    const buckets = new Map();
    for (const t of normalTiles) {
      if (!t || !t.color) continue;
      const k = tileKey(t);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(t);
    }

    const usedNormal = new Set();
    const usedOkeys = new Set();
    const pairMelds = [];

    for (const list of buckets.values()) {
      while (list.length >= 2) {
        const a = list.shift();
        const b = list.shift();
        usedNormal.add(a);
        usedNormal.add(b);
        pairMelds.push({ type: "pairs", tiles: [a, b] });
      }
    }

    const leftovers = [];
    for (const list of buckets.values()) {
      while (list.length > 0) leftovers.push(list.shift());
    }

    for (const t of leftovers) {
      const freeOkey = realOkeys.find(o => !usedOkeys.has(o));
      if (!freeOkey) break;
      usedNormal.add(t);
      usedOkeys.add(freeOkey);
      pairMelds.push({ type: "pairs", tiles: [t, freeOkey] });
    }

    if (pairMelds.length < minPairs) return false;

    const meldsToPlace = pairMelds.map(m => ({
      ownerSeat: seat,
      ownerName: bot.name || ("Bot " + (seat + 1)),
      type: m.type,
      tiles: m.tiles
    }));

    bot.hand = hand.filter(t => !usedNormal.has(t) && !usedOkeys.has(t));
    bot.opened = true;
    bot.openedByPairs = true;
    bot.tileCount = Math.max(1, bot.hand.length);

    if (typeof tableMelds !== "undefined" && Array.isArray(tableMelds)) {
      meldsToPlace.forEach(m => tableMelds.push(m));
    }

    const pairStep = (typeof OKEY101_RULES !== "undefined" && typeof OKEY101_RULES.dynamicPairStep === "number")
      ? OKEY101_RULES.dynamicPairStep
      : 1;
    const maxPair = (typeof OKEY101_RULES !== "undefined" && OKEY101_RULES.maxPairThreshold)
      ? OKEY101_RULES.maxPairThreshold
      : 7;

    if (typeof currentMinPairsThreshold !== "undefined") {
      const nextPair = Math.max(Number(currentMinPairsThreshold) || 5, pairMelds.length + pairStep);
      currentMinPairsThreshold = Math.min(nextPair, maxPair);
    }

    if (typeof lastOpenerText !== "undefined") {
      lastOpenerText = `${bot.name} (${pairMelds.length} Çift)`;
    }
    if (typeof pushTableNotice === "function") {
      pushTableNotice(`${bot.name} çift açtı (${pairMelds.length} çift).`);
    }
    if (typeof renderMeldsBoard === "function") {
      try { renderMeldsBoard(); } catch (_) {}
    }
    if (typeof updateThresholdBadge === "function") {
      try { updateThresholdBadge(); } catch (_) {}
    }
    if (typeof broadcastGameState === "function" && typeof netMode !== "undefined" && netMode === "host") {
      try {
        const nextBaraj = (typeof currentMinPairsThreshold !== "undefined") ? currentMinPairsThreshold : (pairMelds.length + 1);
        broadcastGameState(`${bot.name}, ${pairMelds.length} çift ile el açtı! (Yeni baraj: ${nextBaraj} Çift)`);
      } catch (_) {}
    }
    return true;
  };

//*********** BOTUN SERI/GRUP ILE EL ACMA DENEMESI **************
  const tryBotOpenHand = (bot, seat) => {
    if (!bot || bot.opened) return false;
    const hand = Array.isArray(bot.hand) ? bot.hand.filter(Boolean) : [];
    if (hand.length < 11) return false;

    const okeyVal = Number(okeyTile?.number) || 0;
    const realOkeys = hand.filter(t => isActualOkey(t));
    const normalTiles = hand.filter(t => !isActualOkey(t));

    const usedNormal = new Set();
    const usedOkeys = new Set();
    const melds = [];
    let totalPoints = 0;

    const getFreeOkey = () => realOkeys.find(o => !usedOkeys.has(o)) || null;

    // Renk bazli seriler
    const byColor = {};
    for (const t of normalTiles) {
      if (!t || !t.color) continue;
      byColor[t.color] = byColor[t.color] || [];
      byColor[t.color].push(t);
    }

    for (const col of Object.keys(byColor)) {
      const arr = byColor[col]
        .slice()
        .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));

      let seq = [];

      const flushSeq = () => {
        if (seq.length < 3) return;
        const tiles = seq.map(x => x.tile);
        const pts = seq.reduce((s, x) => s + (x.isOkey ? okeyVal : (Number(x.tile.number) || 0)), 0);
        melds.push({ type: "series", tiles });
        totalPoints += pts;
        for (const x of seq) {
          if (x.isOkey) usedOkeys.add(x.tile);
          else usedNormal.add(x.tile);
        }
      };

      for (const t of arr) {
        const num = Number(t.number) || 0;
        if (num < 1 || num > 13) continue;

        if (seq.length === 0) {
          seq.push({ tile: t, num, isOkey: false });
          continue;
        }

        const prev = seq[seq.length - 1];
        if (num === prev.num) continue;

        const gap = num - prev.num - 1;
        if (gap === 0) {
          seq.push({ tile: t, num, isOkey: false });
          continue;
        }

        const freeCount = realOkeys.filter(o => !usedOkeys.has(o)).length;
        if (gap > 0 && gap <= freeCount) {
          const picked = [];
          for (let g = 1; g <= gap; g++) {
            const oTile = getFreeOkey();
            if (!oTile) break;
            usedOkeys.add(oTile);
            picked.push({ tile: oTile, num: prev.num + g, isOkey: true });
          }
          if (picked.length === gap) {
            seq.push(...picked, { tile: t, num, isOkey: false });
            continue;
          }
          for (const p of picked) usedOkeys.delete(p.tile);
        }

        if (seq.length === 2) {
          const oTile = getFreeOkey();
          if (oTile) {
            const tailNum = seq[seq.length - 1].num;
            const headNum = seq[0].num;
            if (tailNum < 13) {
              usedOkeys.add(oTile);
              seq.push({ tile: oTile, num: tailNum + 1, isOkey: true });
            } else if (headNum > 1) {
              usedOkeys.add(oTile);
              seq.unshift({ tile: oTile, num: headNum - 1, isOkey: true });
            }
          }
        }

        flushSeq();
        seq = [{ tile: t, num, isOkey: false }];
      }

      if (seq.length === 2) {
        const oTile = getFreeOkey();
        if (oTile) {
          const tailNum = seq[seq.length - 1].num;
          const headNum = seq[0].num;
          if (tailNum < 13) {
            usedOkeys.add(oTile);
            seq.push({ tile: oTile, num: tailNum + 1, isOkey: true });
          } else if (headNum > 1) {
            usedOkeys.add(oTile);
            seq.unshift({ tile: oTile, num: headNum - 1, isOkey: true });
          }
        }
      }
      flushSeq();
    }

    // Sayi bazli uclu/dortlu gruplar
    const byNum = {};
    for (const t of normalTiles) {
      if (!t || usedNormal.has(t)) continue;
      byNum[t.number] = byNum[t.number] || [];
      byNum[t.number].push(t);
    }

    for (const num of Object.keys(byNum)) {
      const uniq = [];
      const seenCols = new Set();
      for (const t of byNum[num]) {
        if (!seenCols.has(t.color)) {
          seenCols.add(t.color);
          uniq.push(t);
        }
      }
      if (uniq.length >= 3) {
        melds.push({ type: "group", tiles: uniq.slice() });
        totalPoints += uniq.reduce((s, x) => s + (Number(x.number) || 0), 0);
        uniq.forEach(x => usedNormal.add(x));
      }
    }

    const threshold = getActiveOpenThreshold();
    if (melds.length > 0 && totalPoints >= threshold) {
      bot.hand = hand.filter(t => !usedNormal.has(t) && !usedOkeys.has(t));
      bot.opened = true;
      bot.openedByPairs = false;
      bot.tileCount = Math.max(1, bot.hand.length);

      if (typeof tableMelds !== "undefined" && Array.isArray(tableMelds)) {
        melds.forEach(m => {
          tableMelds.push({
            ownerSeat: seat,
            ownerName: bot.name || ("Bot " + (seat + 1)),
            type: m.type,
            tiles: m.tiles
          });
        });
      }

      const seriesStep = (typeof OKEY101_RULES !== "undefined" && typeof OKEY101_RULES.dynamicSeriesStep === "number")
        ? OKEY101_RULES.dynamicSeriesStep
        : 1;

      if (typeof currentMinSeriesThreshold !== "undefined") {
        currentMinSeriesThreshold = Math.max(Number(currentMinSeriesThreshold) || 101, totalPoints + seriesStep);
      }

      if (typeof lastOpenerText !== "undefined") lastOpenerText = `${bot.name} (${totalPoints})`;
      if (typeof pushTableNotice === "function") pushTableNotice(`${bot.name} elini açtı (${totalPoints}).`);
      if (typeof renderMeldsBoard === "function") {
        try { renderMeldsBoard(); } catch (_) {}
      }
      if (typeof updateThresholdBadge === "function") {
        try { updateThresholdBadge(); } catch (_) {}
      }
      if (typeof broadcastGameState === "function" && typeof netMode !== "undefined" && netMode === "host") {
        try {
          const nextSeries = (typeof currentMinSeriesThreshold !== "undefined") ? currentMinSeriesThreshold : (totalPoints + 1);
          broadcastGameState(`${bot.name}, ${totalPoints} puanla el açtı! (Yeni baraj: ${nextSeries} Seri)`);
        } catch (_) {}
      }
      return true;
    }

    return tryBotOpenPairs(bot, seat, hand, realOkeys, normalTiles);
  };

//*********** BOT TUR YONETIMI **************
  const stepBot = () => {
    if (handLocked || isScoreOpen()) {
      clearTimers();
      return;
    }
    if (typeof netMode === "undefined" || netMode !== "host") return;
    if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return;
    if (typeof currentTurnSeat === "undefined") return;

    const seat = currentTurnSeat;
    const mySeat = (typeof mySeatIndex === "number") ? mySeatIndex : 0;
    const bot = players.find(p => p && p.seatIndex === seat);

    if (!bot || !bot.isBot || seat === mySeat) {
      turnKey = "";
      clearTimers();
      return;
    }

    const drawn = (typeof hostTurnHasDrawn !== "undefined") ? !!hostTurnHasDrawn : false;
    const key = seat + ":" + (drawn ? 1 : 0);
    if (turnKey === key) return;
    turnKey = key;
    clearTimers();

    // Tas atma adimi
    const executeDiscard = () => {
      if (handLocked || isScoreOpen() || currentTurnSeat !== seat) return;
      bot.hand = Array.isArray(bot.hand) ? bot.hand.filter(Boolean) : [];

      tryBotOpenHand(bot, seat);

      const tile = pickBotDiscard(bot);
      const rem = bot.hand.filter(Boolean).length;
      const safeRem = bot.opened ? rem : Math.max(1, rem);
      bot.tileCount = safeRem;

      if (tile) {
        lastDiscardedInfo = { seat, tile, consumed: false };
      }

      let handledByHostDiscard = false;
      try {
        if (tile && typeof window.processDiscard === "function") {
          const prevTurn = currentTurnSeat;
          window.processDiscard(seat, tile, safeRem, 0, false);
          handledByHostDiscard = (currentTurnSeat !== prevTurn);
        }
      } catch (_) {}

      if (!handledByHostDiscard && currentTurnSeat === seat) {
        currentTurnSeat = (seat + 1) % players.length;
        if (typeof hostTurnHasDrawn !== "undefined") hostTurnHasDrawn = false;
        if (typeof renderAllTable === "function") renderAllTable();
        if (typeof broadcastGameState === "function") {
          try { broadcastGameState(); } catch (_) {}
        }
      }
      turnKey = "";
    };

    // Tas cekme adimi
    if (!drawn) {
      tDraw = setTimeout(() => {
        if (handLocked || isScoreOpen() || currentTurnSeat !== seat) return;
        const deckLenBefore = (typeof deck !== "undefined" && Array.isArray(deck)) ? deck.length : 0;
        let drewViaHost = false;
        try {
          if (typeof window.processDrawDeck === "function") {
            window.processDrawDeck(seat);
            drewViaHost = (typeof deck !== "undefined" && Array.isArray(deck)) && deck.length < deckLenBefore;
          }
        } catch (_) {}

        bot.hand = Array.isArray(bot.hand) ? bot.hand.filter(Boolean) : [];
        const handLenBefore = bot.hand.length;

        if (!drewViaHost && typeof deck !== "undefined" && Array.isArray(deck) && deck.length > 0) {
          const t = deck.pop();
          if (t) bot.hand.push(t);
        }

        // Deste azalip el artmadiysa sayaci esitle
        if (drewViaHost && bot.hand.length <= handLenBefore && deckLenBefore > 0) {
          bot.hand.push({ id: `bot-sync-${seat}-${Date.now()}`, synthetic: true });
        }

        bot.hand = bot.hand.filter(Boolean);
        bot.tileCount = bot.hand.length;
        if (typeof updateDeckCount === "function") updateDeckCount();
        if (typeof hostTurnHasDrawn !== "undefined") hostTurnHasDrawn = true;
        tDisc = setTimeout(executeDiscard, 500);
      }, 650);
    } else {
      tDisc = setTimeout(executeDiscard, 500);
    }
  };

//*********** OYUN KANCALARI (BAGLANTILAR) **************
  const installHooks = () => {
    if (typeof window.processDiscard === "function" && !window.processDiscard.__botDiscardHook) {
      const orig = window.processDiscard;
      const fn = function (seat, tile, ...rest) {
        if (tile) {
          lastDiscardedInfo = { seat, tile, consumed: false };
        }
        return orig.apply(this, [seat, tile, ...rest]);
      };
      fn.__botDiscardHook = true;
      window.processDiscard = fn;
    }

    if (typeof window.processDrawDiscard === "function" && !window.processDrawDiscard.__botTakeHook) {
      const orig = window.processDrawDiscard;
      const fn = function (seat, tile, ...rest) {
        const taker = Array.isArray(players) ? players.find(p => p && p.seatIndex === seat) : null;
        const wasOpened = !!(taker && taker.opened);
        const res = orig.apply(this, [seat, tile, ...rest]);
        const taken = tile || (lastDiscardedInfo && lastDiscardedInfo.tile);
        checkLeftDiscardMeldPenalty(seat, taken, wasOpened);
        return res;
      };
      fn.__botTakeHook = true;
      window.processDrawDiscard = fn;
    }

    if (typeof window.createOnlineRoom === "function" && !window.createOnlineRoom.__botHook) {
      const orig = window.createOnlineRoom;
      const fn = function (...args) {
        const sel = document.getElementById("seat-count-select");
        if (sel) applyMode(sel.value);
        const res = orig.apply(this, args);
        setTimeout(() => {
          reconcileLobbyBots();
          if (typeof updateLobbyUI === "function") try { updateLobbyUI(); } catch (_) {}
          if (typeof broadcastLobbyState === "function") try { broadcastLobbyState(); } catch (_) {}
        }, 60);
        return res;
      };
      fn.__botHook = true;
      window.createOnlineRoom = fn;
    }

    if (typeof window.handleHostReceivedMessage === "function" && !window.handleHostReceivedMessage.__botHook) {
      const orig = window.handleHostReceivedMessage;
      const fn = function (conn, msg, ...rest) {
        if (msg && (msg.type === "JOIN" || msg.type === "HELLO" || msg.type === "JOIN_ROOM")) {
          const cfg = window.__botCfg || { seats: 4 };
          if (Array.isArray(players) && players.length >= cfg.seats) {
            evictOneBot();
          }
        }
        const res = orig.apply(this, [conn, msg, ...rest]);
        reconcileLobbyBots();
        return res;
      };
      fn.__botHook = true;
      window.handleHostReceivedMessage = fn;
    }

    if (typeof window.hostStartOnlineHand === "function" && !window.hostStartOnlineHand.__botHook) {
      const orig = window.hostStartOnlineHand;
      const fn = function (...args) {
        handLocked = false;
        turnKey = "";
        lastDiscardedInfo = null;
        if (typeof window !== "undefined") {
          window.__lastLeftTake = null;
          window.__lastDiscardedTile = null;
        }
        clearTimers();
        reconcileLobbyBots();
        const res = orig.apply(this, args);
        if (typeof players !== "undefined" && Array.isArray(players)) {
          players.forEach(p => {
            if (!p || !p.isBot) return;
            p.hand = Array.isArray(p.hand) ? p.hand.filter(Boolean) : [];
            p.tileCount = p.hand.length > 0 ? p.hand.length : (Number(p.tileCount) || 0);
          });
        }
        if (typeof updateDeckCount === "function") updateDeckCount();
        return res;
      };
      fn.__botHook = true;
      window.hostStartOnlineHand = fn;
    }

    if (typeof window.openScoreboard === "function" && !window.openScoreboard.__botHook) {
      const orig = window.openScoreboard;
      const fn = function (...args) {
        if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return;
        handLocked = true;
        turnKey = "";
        clearTimers();
        return orig.apply(this, args);
      };
      fn.__botHook = true;
      window.openScoreboard = fn;
    }

    if (typeof window.requestNextHand === "function" && !window.requestNextHand.__botHook) {
      const orig = window.requestNextHand;
      const fn = function (...args) {
        handLocked = false;
        turnKey = "";
        return orig.apply(this, args);
      };
      fn.__botHook = true;
      window.requestNextHand = fn;
    }
  };

//*********** BASLATMA VE DONGU **************
  const boot = () => {
    syncSelect();
    installHooks();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

  setInterval(() => {
    syncSelect();
    installHooks();
    stepBot();
  }, 800);
})();