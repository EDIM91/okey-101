(() => {
  if (window.__MABED_BOTS_V15__) return;
  window.__MABED_BOTS_V15__ = true;

  const MODES = [
    { key: "4p_0b", label: "4 kişi", seats: 4, bots: 0 },
    { key: "1p_3b", label: "1 kişi + 3 bot", seats: 4, bots: 3 },
    { key: "2p_2b", label: "2 kişi + 2 bot", seats: 4, bots: 2 },
    { key: "3p_0b", label: "3 kişi", seats: 3, bots: 0 },
    { key: "3p_1b", label: "3 kişi + 1 bot", seats: 4, bots: 1 }
  ];

  window.__botCfg = Object.assign(
    { mode: "4p_0b", seats: 4, bots: 0, autoFillOnDrop: true },
    window.__botCfg || {}
  );

  let tDraw = null;
  let tDisc = null;
  let turnKey = "";
  let handLocked = false;
  let activeSeat = null;

  const clearTimers = () => {
    clearTimeout(tDraw);
    clearTimeout(tDisc);
    tDraw = null;
    tDisc = null;
    activeSeat = null;
  };

  const isScoreOpen = () => {
    const el = document.getElementById("scoreboard-modal");
    return !!(el && getComputedStyle(el).display !== "none");
  };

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

  const rescueDroppedSeats = () => {
    if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return false;
    if (typeof netMode !== "undefined" && netMode && netMode !== "host") return false;

    const cfg = window.__botCfg || { seats: 4, bots: 0, autoFillOnDrop: true };
    const targetSeats = (typeof maxSeats === "number" && maxSeats > 0) ? maxSeats : (cfg.seats || 4);
    const mySeat = (typeof mySeatIndex === "number") ? mySeatIndex : 0;
    let changed = false;

    players.forEach((p, i) => {
      if (!p) return;
      if (typeof p.seatIndex !== "number") p.seatIndex = i;
      const isDisconnected = Boolean(p.disconnected || p.left || p.isOffline || p.connOpen === false);
      if (!p.isBot && p.seatIndex !== mySeat && isDisconnected) {
        p.isBot = true;
        p.disconnected = false;
        p.left = false;
        p.isOffline = false;
        p.peerId = "bot-" + p.seatIndex;
        if (!p.name || !String(p.name).startsWith("Bot ")) {
          p.name = `Bot ${p.seatIndex + 1} (Yedek)`;
        }
        changed = true;
      }
    });

    if (cfg.autoFillOnDrop !== false) {
      const humans = players.filter(p => p && !p.isBot);
      const currentBots = players.filter(p => p && p.isBot).length;
      const neededTotalBots = Math.max(0, targetSeats - humans.length);
      if (neededTotalBots > currentBots) {
        cfg.bots = neededTotalBots;
        changed = true;
      }
    }

    return changed;
  };

  const reconcileLobbyBots = () => {
    if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return;
    if (typeof netMode !== "undefined" && netMode && netMode !== "host") return;

    rescueDroppedSeats();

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

    const used = new Set(players.map(p => p.seatIndex));
    let botNo = currentBots.length + 1;
    while (players.length < cfg.seats && currentBots.length < maxAllowedBots) {
      let s = 0;
      while (used.has(s)) s++;
      used.add(s);
      const bot = {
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
      players.push(bot);
      currentBots.push(bot);
    }

    players.sort((a, b) => (a.seatIndex ?? 0) - (b.seatIndex ?? 0));
  };

  const applyMode = (modeKey) => {
    const m = MODES.find(x => x.key === modeKey) || MODES[0];
    window.__botCfg = {
      mode: m.key,
      seats: m.seats,
      bots: m.bots,
      autoFillOnDrop: window.__botCfg?.autoFillOnDrop !== false
    };
    if (typeof maxSeats !== "undefined") maxSeats = m.seats;
    reconcileLobbyBots();
    if (typeof updateLobbyUI === "function") try { updateLobbyUI(); } catch (_) {}
    if (typeof broadcastLobbyState === "function" && typeof netMode !== "undefined" && netMode === "host") {
      try { broadcastLobbyState(); } catch (_) {}
    }
  };

  const syncSelect = () => {
    const sel = document.getElementById("seat-count-select");
    if (!sel) return;

    const expectedKeys = MODES.map(m => m.key);
    const currentKeys = Array.from(sel.options).map(o => o.value);
    const hasBotOptions = expectedKeys.every(k => currentKeys.includes(k));
    const needsRebuild =
      !hasBotOptions ||
      currentKeys.length !== expectedKeys.length ||
      expectedKeys.some((k, i) => currentKeys[i] !== k);

    if (needsRebuild) {
      const prevMode =
        (window.__botCfg && expectedKeys.includes(window.__botCfg.mode) && window.__botCfg.mode) ||
        (expectedKeys.includes(sel.value) && sel.value) ||
        "1p_3b";

      sel.innerHTML = "";
      for (const m of MODES) {
        const opt = document.createElement("option");
        opt.value = m.key;
        opt.textContent = m.label;
        sel.appendChild(opt);
      }
      sel.value = prevMode;
      applyMode(sel.value);
    }

    if (sel.dataset.botChangeBound !== "1") {
      sel.dataset.botChangeBound = "1";
      sel.addEventListener("change", () => applyMode(sel.value));
    }
    sel.dataset.botReady = "1";
  };

  const stepBot = () => {
    if (handLocked || isScoreOpen()) return clearTimers();
    if (typeof netMode === "undefined" || netMode !== "host") return;
    if (typeof players === "undefined" || !Array.isArray(players) || players.length === 0) return;
    if (typeof currentTurnSeat === "undefined") return;

    const seat = currentTurnSeat;
    const mySeat = (typeof mySeatIndex === "number") ? mySeatIndex : 0;
    const bot = players.find(p => p && p.seatIndex === seat);

    if (!bot || !bot.isBot || seat === mySeat) {
      turnKey = "";
      return clearTimers();
    }

    if (activeSeat === seat && (tDraw || tDisc)) return;

    const drawn = (typeof hostTurnHasDrawn !== "undefined") ? !!hostTurnHasDrawn : false;
    const key = `${seat}:${drawn ? 1 : 0}`;
    if (turnKey === key) return;
    turnKey = key;
    clearTimers();
    activeSeat = seat;

    if (typeof window.hostExecuteBotTurn === "function") {
      if (!drawn) {
        tDraw = setTimeout(() => {
          tDraw = null;
          if (handLocked || isScoreOpen() || currentTurnSeat !== seat) {
            activeSeat = null;
            return;
          }
          window.hostExecuteBotTurn(seat, false, "draw");

          tDisc = setTimeout(() => {
            tDisc = null;
            activeSeat = null;
            turnKey = "";
            if (handLocked || isScoreOpen() || currentTurnSeat !== seat) return;
            window.hostExecuteBotTurn(seat, true, "discard");
          }, 1000);
        }, 1000);
      } else {
        tDisc = setTimeout(() => {
          tDisc = null;
          activeSeat = null;
          turnKey = "";
          if (handLocked || isScoreOpen() || currentTurnSeat !== seat) return;
          window.hostExecuteBotTurn(seat, true, "discard");
        }, 1000);
      }
    } else {
      activeSeat = null;
    }
  };

  const installHooks = () => {
    const wrap = (name, beforeFn, afterFn) => {
      const fn = window[name];
      if (typeof fn !== "function" || fn.__botLiteHook) return;
      const wrapped = function (...args) {
        if (beforeFn) beforeFn.apply(this, args);
        const res = fn.apply(this, args);
        if (afterFn) afterFn.apply(this, args);
        return res;
      };
      wrapped.__botLiteHook = true;
      window[name] = wrapped;
    };

    const lobbyHooks = [
      "createOnlineRoom",
      "populateSeatSelect",
      "renderLobbySeats",
      "updateSeatCountUI",
      "updateLobbyUI"
    ];

    for (const fnName of lobbyHooks) {
      if (fnName === "createOnlineRoom") {
        wrap(fnName, () => {
          const sel = document.getElementById("seat-count-select");
          if (sel) applyMode(sel.value);
        }, () => {
          setTimeout(() => {
            syncSelect();
            reconcileLobbyBots();
            if (typeof updateLobbyUI === "function") try { updateLobbyUI(); } catch (_) {}
            if (typeof broadcastLobbyState === "function" && typeof netMode !== "undefined" && netMode === "host") {
              try { broadcastLobbyState(); } catch (_) {}
            }
          }, 60);
        });
      } else {
        wrap(fnName, null, () => {
          syncSelect();
        });
      }
    }

    [
      "handlePeerDisconnected",
      "handleHostPeerLeft",
      "onPlayerDisconnected",
      "removeLobbyPlayer",
      "handleClientLeave",
      "broadcastLobbyState"
    ].forEach(fnName => {
      wrap(fnName, null, () => {
        const rescued = rescueDroppedSeats();
        reconcileLobbyBots();
        if (rescued && typeof broadcastLobbyState === "function" && typeof netMode !== "undefined" && netMode === "host") {
          try { broadcastLobbyState(); } catch (_) {}
        }
      });
    });

    wrap("handleHostReceivedMessage", (conn, msg) => {
      if (msg && (msg.type === "JOIN" || msg.type === "HELLO" || msg.type === "JOIN_ROOM")) {
        const cfg = window.__botCfg || { seats: 4 };
        if (Array.isArray(players) && players.length >= cfg.seats) evictOneBot();
      }
    }, reconcileLobbyBots);

    wrap("hostStartOnlineHand", () => {
      handLocked = false;
      turnKey = "";
      clearTimers();
      reconcileLobbyBots();
    });

    wrap("openScoreboard", () => {
      if (!Array.isArray(players) || players.length === 0) return;
      handLocked = true;
      turnKey = "";
      clearTimers();
    });

    wrap("requestNextHand", () => {
      handLocked = false;
      turnKey = "";
    });
  };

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
    rescueDroppedSeats();
    stepBot();
  }, 800);
})();


