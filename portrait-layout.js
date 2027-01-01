(() => {
  function getMeldCategory(groupEl) {
    if (groupEl.classList.contains("pair-meld")) return "pair";
    const tiles = Array.from(groupEl.querySelectorAll(".meld-tile"));
    if (tiles.length === 2) return "pair";

    const nums = [];
    tiles.forEach(t => {
      if (t.classList.contains("fake-okey")) {
        const okeyObj = window.okeyTile || (window.__mabedLab && typeof window.__mabedLab.getOkeyTile === "function" ? window.__mabedLab.getOkeyTile() : null);
        if (okeyObj && typeof okeyObj.number === "number") {
          nums.push(okeyObj.number);
        }
        return;
      }
      const txt = t.textContent.trim();
      const isRealOkey = t.classList.contains("joker") ||
                         t.classList.contains("okey") ||
                         t.classList.contains("is-okey") ||
                         t.dataset.isOkey === "true" ||
                         txt.includes("★") ||
                         txt.includes("O");
      if (isRealOkey) return;

      const n = parseInt(txt, 10);
      if (!isNaN(n)) nums.push(n);
    });

    if (nums.length >= 2 && new Set(nums).size === 1) return "set";
    return "run";
  }

  function distributePortraitMelds() {
    const board = document.getElementById("melds-board");
    if (!board) return;
    const isPortrait = window.innerHeight > window.innerWidth;

    let zRuns = document.getElementById("mabed-zone-runs");
    let zSets = document.getElementById("mabed-zone-sets");
    let zPairs = document.getElementById("mabed-zone-pairs");

    if (!isPortrait) {
      if (zRuns) zRuns.style.display = "none";
      if (zSets) zSets.style.display = "none";
      if (zPairs) zPairs.style.display = "none";
      return;
    }

    if (!zRuns) {
      zRuns = document.createElement("div");
      zRuns.id = "mabed-zone-runs";
      zSets = document.createElement("div");
      zSets.id = "mabed-zone-sets";
      zPairs = document.createElement("div");
      zPairs.id = "mabed-zone-pairs";
      board.append(zRuns, zSets, zPairs);
    }

    zRuns.style.display = "";
    zSets.style.display = "";
    zPairs.style.display = "";

    board.querySelectorAll(".meld-player-col .meld-group").forEach(g => {
      const cat = getMeldCategory(g);
      if (cat === "pair") zPairs.appendChild(g);
      else if (cat === "set") zSets.appendChild(g);
      else zRuns.appendChild(g);
    });

    const topList = document.getElementById("top-openings-list");
    if (topList) {
      topList.querySelectorAll("*").forEach(el => {
        if (el.children.length === 0 && el.textContent.includes(":")) {
          const formatted = el.textContent.replace(/\s*:\s*/g, " : ").replace(/(\d)\(/g, "$1 (");
          if (el.textContent !== formatted) el.textContent = formatted;
        }
      });
    }
  }

  const initZones = () => {
    const board = document.getElementById("melds-board");
    if (!board) return;
    new MutationObserver(distributePortraitMelds).observe(board, { childList: true, subtree: true });

    const topList = document.getElementById("top-openings-list");
    if (topList) {
      new MutationObserver(distributePortraitMelds).observe(topList, { childList: true, subtree: true, characterData: true });
    }

    window.addEventListener("resize", distributePortraitMelds);
    distributePortraitMelds();
  };

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", initZones);
  } else {
    initZones();
  }
})();
