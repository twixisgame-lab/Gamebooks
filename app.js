(function () {
  const STORAGE_KEY = "gamebookCompanionState";
  const MAX_LOG_ROWS = 80;
  const MAX_UNDO = 30;

  const {
    CHANCE_TABLE,
    MAGIC_ITEMS,
    calculateInitialStrength,
    calculateInitialLife,
    calculateMagicItemCount,
    rollRandomCell,
    resolveCombatRound,
  } = window.GamebookLogic;

  let gameState = loadState();
  let undoStack = [];

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", () => {
    bindStaticEvents();
    render();
  });

  function createDefaultState() {
    return {
      version: 1,
      player: {
        baseStrength: 0,
        initialLife: 0,
        currentLife: 0,
        money: 0,
        equipment: [],
        magicItemLimit: 0,
        temporaryStrengthBonus: false,
      },
      items: MAGIC_ITEMS.map((item) => ({
        ...item,
        owned: false,
        used: false,
        note: "",
      })),
      enemies: [],
      activeEnemy: createEnemy(),
      lifeLog: [],
      combatLog: [],
      rollHistory: [],
      notes: "",
      newGameRolls: null,
      lastRoll: null,
      lastCombatResult: null,
    };
  }

  function createEnemy(overrides = {}) {
    return {
      id: overrides.id || createId("enemy"),
      name: overrides.name || "Soupeř",
      strength: toNumber(overrides.strength, 8),
      initialLife: toNumber(overrides.initialLife, 10),
      currentLife: toNumber(overrides.currentLife, 10),
      createdAt: overrides.createdAt || new Date().toISOString(),
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? normalizeState(JSON.parse(raw)) : createDefaultState();
    } catch (error) {
      console.warn("Nepodařilo se načíst uloženou hru.", error);
      return createDefaultState();
    }
  }

  function normalizeState(input) {
    const fallback = createDefaultState();
    const source = input && typeof input === "object" ? input : {};
    const player = source.player && typeof source.player === "object" ? source.player : {};
    const activeEnemy =
      source.activeEnemy && typeof source.activeEnemy === "object"
        ? createEnemy(source.activeEnemy)
        : fallback.activeEnemy;
    const savedItems = Array.isArray(source.items) ? source.items : [];

    return {
      version: 1,
      player: {
        baseStrength: toNumber(player.baseStrength, fallback.player.baseStrength),
        initialLife: toNumber(player.initialLife, fallback.player.initialLife),
        currentLife: toNumber(player.currentLife, fallback.player.currentLife),
        money: toNumber(player.money, fallback.player.money),
        equipment: Array.isArray(player.equipment) ? player.equipment : [],
        magicItemLimit: toNumber(player.magicItemLimit, fallback.player.magicItemLimit),
        temporaryStrengthBonus: Boolean(player.temporaryStrengthBonus),
      },
      items: MAGIC_ITEMS.map((baseItem) => {
        const savedItem = savedItems.find((item) => item && item.id === baseItem.id) || {};
        return {
          ...baseItem,
          owned: Boolean(savedItem.owned),
          used: Boolean(savedItem.used),
          note: typeof savedItem.note === "string" ? savedItem.note : "",
        };
      }),
      enemies: Array.isArray(source.enemies)
        ? source.enemies
            .filter((enemy) => enemy && typeof enemy === "object")
            .map((enemy) => createEnemy(enemy))
        : [],
      activeEnemy,
      lifeLog: Array.isArray(source.lifeLog) ? source.lifeLog.slice(0, MAX_LOG_ROWS) : [],
      combatLog: Array.isArray(source.combatLog) ? source.combatLog.slice(0, MAX_LOG_ROWS) : [],
      rollHistory: Array.isArray(source.rollHistory) ? source.rollHistory.slice(0, MAX_LOG_ROWS) : [],
      notes: typeof source.notes === "string" ? source.notes : "",
      newGameRolls: source.newGameRolls || null,
      lastRoll: source.lastRoll || null,
      lastCombatResult: source.lastCombatResult || null,
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gameState));
    } catch (error) {
      console.warn("Nepodařilo se uložit hru.", error);
    }
  }

  function bindStaticEvents() {
    document.querySelectorAll(".tab").forEach((button) => {
      button.addEventListener("click", () => activateTab(button.dataset.tab));
    });

    $("undoTopButton").addEventListener("click", restoreUndo);
    $("undoSettingsButton").addEventListener("click", restoreUndo);
    $("newGameButton").addEventListener("click", startNewGame);

    bindNumberChange("strengthInput", (value) => {
      gameState.player.baseStrength = value;
    });
    bindNumberChange("currentLifeInput", (value) => {
      gameState.player.currentLife = value;
    });
    bindNumberChange("initialLifeInput", (value) => {
      gameState.player.initialLife = value;
    });
    bindNumberChange("moneyInput", (value) => {
      gameState.player.money = value;
    });

    $("notesInput").addEventListener("change", (event) => {
      withUndo(() => {
        gameState.notes = event.target.value;
      });
    });

    document.querySelectorAll("[data-life-delta]").forEach((button) => {
      button.addEventListener("click", () => {
        adjustLife(toNumber(button.dataset.lifeDelta, 0), "Ruční změna");
      });
    });

    $("restoreLifeButton").addEventListener("click", () => {
      withUndo(() => {
        const previous = gameState.player.currentLife;
        gameState.player.currentLife = gameState.player.initialLife;
        appendLifeLog(gameState.player.currentLife - previous, "Obnovení života");
      });
    });

    $("addMoneyButton").addEventListener("click", () => adjustMoney(getMoneyDelta()));
    $("subtractMoneyButton").addEventListener("click", () => adjustMoney(-getMoneyDelta()));

    $("randomRollButton").addEventListener("click", () => {
      withUndo(() => {
        recordRandomRoll(getRollContext(), $("recordRollCheckbox").checked);
      });
    });

    $("chanceTable").addEventListener("click", (event) => {
      const button = event.target.closest("[data-row][data-column]");
      if (!button) {
        return;
      }
      withUndo(() => {
        recordChosenCell(
          toNumber(button.dataset.row, 0),
          toNumber(button.dataset.column, 0),
          getRollContext(),
          $("recordRollCheckbox").checked,
        );
      });
    });

    bindEnemyInput("enemyNameInput", (value) => {
      gameState.activeEnemy.name = value || "Soupeř";
    });
    bindEnemyInput("enemyStrengthInput", (value) => {
      gameState.activeEnemy.strength = toNumber(value, gameState.activeEnemy.strength);
    });
    bindEnemyInput("enemyCurrentLifeInput", (value) => {
      gameState.activeEnemy.currentLife = toNumber(value, gameState.activeEnemy.currentLife);
    });
    bindEnemyInput("enemyInitialLifeInput", (value) => {
      gameState.activeEnemy.initialLife = toNumber(value, gameState.activeEnemy.initialLife);
    });

    $("newEnemyButton").addEventListener("click", () => {
      withUndo(() => {
        const enemy = enemyFromInputs();
        gameState.activeEnemy = enemy;
        gameState.enemies.unshift({ ...enemy });
        trimLogs();
        gameState.lastCombatResult = null;
      });
    });

    $("normalAttackButton").addEventListener("click", () => runCombatRound(false));
    $("doubleAttackButton").addEventListener("click", () => runCombatRound(true));
    $("resetEnemyButton").addEventListener("click", () => {
      withUndo(() => {
        gameState.activeEnemy.currentLife = gameState.activeEnemy.initialLife;
        gameState.lastCombatResult = {
          timestamp: new Date().toISOString(),
          text: "Soupeř resetován.",
        };
      });
    });
    $("endCombatButton").addEventListener("click", () => {
      withUndo(() => {
        gameState.player.temporaryStrengthBonus = false;
        gameState.lastCombatResult = {
          timestamp: new Date().toISOString(),
          text: "Boj ukončen.",
        };
      });
    });

    $("itemList").addEventListener("change", handleItemChange);

    $("exportButton").addEventListener("click", exportGame);
    $("importButton").addEventListener("click", importGameFromTextarea);
    $("importFileInput").addEventListener("change", importGameFromFile);
    $("resetGameButton").addEventListener("click", resetGame);
  }

  function bindNumberChange(inputId, applyValue) {
    $(inputId).addEventListener("change", (event) => {
      withUndo(() => {
        applyValue(toNumber(event.target.value, 0));
      });
    });
  }

  function bindEnemyInput(inputId, applyValue) {
    $(inputId).addEventListener("change", (event) => {
      withUndo(() => {
        applyValue(event.target.value);
      });
    });
  }

  function activateTab(tabName) {
    document.querySelectorAll(".tab").forEach((button) => {
      button.classList.toggle("active", button.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `panel-${tabName}`);
    });
  }

  function withUndo(mutator) {
    undoStack.push(clone(gameState));
    if (undoStack.length > MAX_UNDO) {
      undoStack.shift();
    }
    const nextState = mutator();
    if (nextState) {
      gameState = normalizeState(nextState);
    }
    trimLogs();
    saveState();
    render();
  }

  function restoreUndo() {
    if (!undoStack.length) {
      return;
    }
    gameState = normalizeState(undoStack.pop());
    saveState();
    render();
  }

  function startNewGame() {
    const hasExistingGame =
      gameState.player.baseStrength ||
      gameState.player.initialLife ||
      gameState.player.currentLife ||
      gameState.player.money ||
      gameState.items.some((item) => item.owned || item.used || item.note);

    if (hasExistingGame && !window.confirm("Začít novou hru a přepsat současné hodnoty?")) {
      return;
    }

    withUndo(() => {
      const freshState = createDefaultState();
      const strengthRoll = buildRandomRoll("Nová hra - síla");
      const lifeRoll = buildRandomRoll("Nová hra - život");
      const itemRoll = buildRandomRoll("Nová hra - předměty");

      freshState.player.baseStrength = calculateInitialStrength(strengthRoll.value);
      freshState.player.initialLife = calculateInitialLife(lifeRoll.value);
      freshState.player.currentLife = freshState.player.initialLife;
      freshState.player.money = 30;
      freshState.player.equipment = ["Meč"];
      freshState.player.magicItemLimit = calculateMagicItemCount(itemRoll.value);
      freshState.newGameRolls = {
        strengthRoll,
        lifeRoll,
        itemRoll,
      };
      freshState.rollHistory = [itemRoll, lifeRoll, strengthRoll];
      freshState.lastRoll = itemRoll;
      return freshState;
    });
  }

  function recordRandomRoll(context, shouldRecord) {
    const entry = buildRandomRoll(context);
    gameState.lastRoll = entry;
    if (shouldRecord) {
      gameState.rollHistory.unshift(entry);
    }
    return entry;
  }

  function recordChosenCell(row, column, context, shouldRecord) {
    const entry = {
      context: context || "Výběr z tabulky",
      row,
      column,
      value: CHANCE_TABLE[row][column],
      timestamp: new Date().toISOString(),
      source: "table",
    };
    gameState.lastRoll = entry;
    if (shouldRecord) {
      gameState.rollHistory.unshift(entry);
    }
    return entry;
  }

  function buildRandomRoll(context) {
    const cell = rollRandomCell();
    return {
      context: context || "Hod",
      row: cell.row,
      column: cell.column,
      value: cell.value,
      timestamp: new Date().toISOString(),
      source: "random-cell",
    };
  }

  function adjustLife(delta, reason) {
    withUndo(() => {
      const previous = gameState.player.currentLife;
      const next = previous + delta;
      gameState.player.currentLife =
        delta > 0 ? Math.min(next, gameState.player.initialLife) : Math.max(0, next);
      appendLifeLog(gameState.player.currentLife - previous, reason);
    });
  }

  function appendLifeLog(delta, reason) {
    if (!delta) {
      return;
    }
    gameState.lifeLog.unshift({
      delta,
      reason,
      timestamp: new Date().toISOString(),
      currentLife: gameState.player.currentLife,
    });
  }

  function adjustMoney(delta) {
    if (!delta) {
      return;
    }
    withUndo(() => {
      gameState.player.money += delta;
    });
  }

  function getMoneyDelta() {
    return Math.abs(toNumber($("moneyDeltaInput").value, 1));
  }

  function getRollContext() {
    return $("rollContextInput").value.trim() || "Volný hod";
  }

  function enemyFromInputs() {
    const initialLife = toNumber($("enemyInitialLifeInput").value, gameState.activeEnemy.initialLife);
    return createEnemy({
      name: $("enemyNameInput").value.trim() || "Soupeř",
      strength: toNumber($("enemyStrengthInput").value, gameState.activeEnemy.strength),
      initialLife,
      currentLife: toNumber($("enemyCurrentLifeInput").value, initialLife),
    });
  }

  function syncActiveEnemyFromInputs() {
    const enemy = enemyFromInputs();
    gameState.activeEnemy.name = enemy.name;
    gameState.activeEnemy.strength = enemy.strength;
    gameState.activeEnemy.initialLife = enemy.initialLife;
    gameState.activeEnemy.currentLife = enemy.currentLife;
  }

  function runCombatRound(doubleAttack) {
    withUndo(() => {
      syncActiveEnemyFromInputs();

      const playerRoll = buildRandomRoll(doubleAttack ? "Boj - hráč 1" : "Boj - hráč");
      const playerSecondRoll = doubleAttack ? buildRandomRoll("Boj - hráč 2") : null;
      const enemyRoll = buildRandomRoll("Boj - soupeř");
      const playerStrength =
        gameState.player.baseStrength + (gameState.player.temporaryStrengthBonus ? 2 : 0);

      const result = resolveCombatRound({
        playerStrength,
        enemyStrength: gameState.activeEnemy.strength,
        playerRoll: playerRoll.value,
        playerSecondRoll: playerSecondRoll ? playerSecondRoll.value : null,
        enemyRoll: enemyRoll.value,
      });

      const previousPlayerLife = gameState.player.currentLife;
      const previousEnemyLife = gameState.activeEnemy.currentLife;
      gameState.player.currentLife = Math.max(
        0,
        gameState.player.currentLife + result.playerLifeDelta,
      );
      gameState.activeEnemy.currentLife = Math.max(
        0,
        gameState.activeEnemy.currentLife + result.enemyLifeDelta,
      );

      if (result.playerLifeDelta) {
        appendLifeLog(result.playerLifeDelta, `Boj: ${gameState.activeEnemy.name}`);
      }

      const roundLog = {
        ...result,
        doubleAttack,
        enemyName: gameState.activeEnemy.name,
        playerStrength,
        enemyStrength: gameState.activeEnemy.strength,
        playerLifeBefore: previousPlayerLife,
        playerLifeAfter: gameState.player.currentLife,
        enemyLifeBefore: previousEnemyLife,
        enemyLifeAfter: gameState.activeEnemy.currentLife,
        playerDefeated: gameState.player.currentLife <= 0,
        enemyDefeated: gameState.activeEnemy.currentLife <= 0,
        timestamp: new Date().toISOString(),
      };

      gameState.rollHistory.unshift(enemyRoll);
      if (playerSecondRoll) {
        gameState.rollHistory.unshift(playerSecondRoll);
      }
      gameState.rollHistory.unshift(playerRoll);
      gameState.lastRoll = enemyRoll;
      gameState.lastCombatResult = roundLog;
      gameState.combatLog.unshift(roundLog);
    });
  }

  function handleItemChange(event) {
    const field = event.target.dataset.field;
    const itemId = event.target.dataset.itemId;
    if (!field || !itemId) {
      return;
    }

    if (field === "used" && event.target.checked && !isItemUsed(itemId)) {
      const item = gameState.items.find((candidate) => candidate.id === itemId);
      if (!window.confirm(`Použít předmět ${item.name}?`)) {
        render();
        return;
      }
    }

    withUndo(() => {
      const item = gameState.items.find((candidate) => candidate.id === itemId);
      if (!item) {
        return;
      }

      if (field === "owned") {
        item.owned = event.target.checked;
        if (!item.owned) {
          item.used = false;
          if (item.id === "elixir-sily") {
            gameState.player.temporaryStrengthBonus = false;
          }
        }
      }

      if (field === "used") {
        applyUsedItemChange(item, event.target.checked);
      }

      if (field === "note") {
        item.note = event.target.value;
      }
    });
  }

  function isItemUsed(itemId) {
    const item = gameState.items.find((candidate) => candidate.id === itemId);
    return item ? item.used : false;
  }

  function applyUsedItemChange(item, used) {
    const wasUsed = item.used;
    item.used = used;
    if (used) {
      item.owned = true;
    }

    if (!used && item.id === "elixir-sily") {
      gameState.player.temporaryStrengthBonus = false;
      return;
    }

    if (!used || wasUsed) {
      return;
    }

    if (item.id === "vacek-s-deseti-dukaty") {
      gameState.player.money += 10;
    }

    if (item.id === "elixir-sily") {
      gameState.player.temporaryStrengthBonus = true;
    }

    if (item.id === "elixir-zivota") {
      const previous = gameState.player.currentLife;
      gameState.player.currentLife = gameState.player.initialLife;
      appendLifeLog(gameState.player.currentLife - previous, "Elixír života");
    }
  }

  function exportGame() {
    const json = JSON.stringify(gameState, null, 2);
    $("transferJsonInput").value = json;

    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `gamebook-denik-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function importGameFromTextarea() {
    const raw = $("transferJsonInput").value.trim();
    if (!raw) {
      return;
    }
    try {
      const importedState = normalizeState(JSON.parse(raw));
      withUndo(() => importedState);
    } catch (error) {
      window.alert("Import selhal: JSON není platný.");
      console.warn(error);
    }
  }

  function importGameFromFile(event) {
    const file = event.target.files[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      $("transferJsonInput").value = String(reader.result || "");
      importGameFromTextarea();
      event.target.value = "";
    });
    reader.readAsText(file);
  }

  function resetGame() {
    if (!window.confirm("Resetovat celou hru?")) {
      return;
    }
    withUndo(() => createDefaultState());
  }

  function render() {
    renderSummary();
    renderNewGameRolls();
    renderDiary();
    renderChanceTable();
    renderLastRoll();
    renderLogs();
    renderCombat();
    renderItems();
    renderUndoButtons();
  }

  function renderSummary() {
    const ownedCount = gameState.items.filter((item) => item.owned).length;
    const usedCount = gameState.items.filter((item) => item.used).length;
    $("summaryGrid").innerHTML = [
      summaryCard("Síla", getPlayerCombatStrengthLabel()),
      summaryCard("Život", `${gameState.player.currentLife} / ${gameState.player.initialLife}`),
      summaryCard("Peníze", `${gameState.player.money}`),
      summaryCard("Vlastněné", `${ownedCount} / ${gameState.player.magicItemLimit || "?"}`),
      summaryCard("Použité", `${usedCount}`),
    ].join("");
  }

  function summaryCard(label, value) {
    return `<div class="summary-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(
      String(value),
    )}</strong></div>`;
  }

  function getPlayerCombatStrengthLabel() {
    if (!gameState.player.temporaryStrengthBonus) {
      return String(gameState.player.baseStrength);
    }
    return `${gameState.player.baseStrength + 2} (${gameState.player.baseStrength}+2)`;
  }

  function renderNewGameRolls() {
    const rolls = gameState.newGameRolls;
    if (!rolls) {
      $("newGameRolls").innerHTML = [
        rollPill("Síla", "—"),
        rollPill("Život", "—"),
        rollPill("Předměty", "—"),
      ].join("");
      return;
    }

    $("newGameRolls").innerHTML = [
      rollPill(
        "Síla",
        `${rolls.strengthRoll.value} → ${calculateInitialStrength(rolls.strengthRoll.value)}`,
      ),
      rollPill(
        "Život",
        `${rolls.lifeRoll.value} → ${calculateInitialLife(rolls.lifeRoll.value)}`,
      ),
      rollPill(
        "Předměty",
        `${rolls.itemRoll.value} → ${calculateMagicItemCount(rolls.itemRoll.value)}`,
      ),
    ].join("");
  }

  function rollPill(label, value) {
    return `<div class="roll-pill"><span>${escapeHtml(label)}</span><strong>${escapeHtml(
      value,
    )}</strong></div>`;
  }

  function renderDiary() {
    $("strengthInput").value = gameState.player.baseStrength;
    $("currentLifeInput").value = gameState.player.currentLife;
    $("initialLifeInput").value = gameState.player.initialLife;
    $("moneyInput").value = gameState.player.money;
    $("notesInput").value = gameState.notes;
  }

  function renderChanceTable() {
    const selected = gameState.lastRoll;
    $("chanceTable").innerHTML = CHANCE_TABLE.map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => {
          const selectedClass =
            selected && selected.row === rowIndex && selected.column === columnIndex
              ? " selected"
              : "";
          return `<td><button class="chance-cell${selectedClass}" type="button" data-row="${rowIndex}" data-column="${columnIndex}">${value}</button></td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    }).join("");
  }

  function renderLastRoll() {
    if (!gameState.lastRoll) {
      $("lastRollBox").innerHTML = '<span class="empty-state">Žádný hod.</span>';
      return;
    }

    $("lastRollBox").innerHTML = `
      <div><strong>${gameState.lastRoll.value}</strong></div>
      <div>${escapeHtml(gameState.lastRoll.context)} · řádek ${gameState.lastRoll.row + 1}, sloupec ${
        gameState.lastRoll.column + 1
      }</div>
      <div>${formatDate(gameState.lastRoll.timestamp)}</div>
    `;
  }

  function renderLogs() {
    $("lifeLogList").innerHTML = renderCompactLog(
      gameState.lifeLog,
      (entry) =>
        `<strong>${entry.delta > 0 ? "+" : ""}${entry.delta} život</strong><span>${escapeHtml(
          entry.reason,
        )} · stav ${entry.currentLife} · ${formatDate(entry.timestamp)}</span>`,
    );

    $("rollHistoryList").innerHTML = renderCompactLog(
      gameState.rollHistory,
      (entry) =>
        `<strong>${entry.value}</strong><span>${escapeHtml(entry.context)} · řádek ${
          entry.row + 1
        }, sloupec ${entry.column + 1} · ${formatDate(entry.timestamp)}</span>`,
    );

    $("combatLogList").innerHTML = renderCompactLog(gameState.combatLog, renderCombatLogEntry);
  }

  function renderCompactLog(entries, mapEntry) {
    if (!entries.length) {
      return '<span class="empty-state">Zatím bez záznamu.</span>';
    }
    return entries
      .slice(0, 12)
      .map((entry) => `<div class="log-row">${mapEntry(entry)}</div>`)
      .join("");
  }

  function renderCombat() {
    $("enemyNameInput").value = gameState.activeEnemy.name;
    $("enemyStrengthInput").value = gameState.activeEnemy.strength;
    $("enemyCurrentLifeInput").value = gameState.activeEnemy.currentLife;
    $("enemyInitialLifeInput").value = gameState.activeEnemy.initialLife;

    $("combatStrengthLine").textContent = gameState.player.temporaryStrengthBonus
      ? `Síla hráče pro boj: ${gameState.player.baseStrength + 2} (elixír síly)`
      : `Síla hráče pro boj: ${gameState.player.baseStrength}`;

    if (!gameState.lastCombatResult) {
      $("combatResultBox").innerHTML = '<span class="empty-state">Žádné kolo boje.</span>';
      return;
    }

    if (gameState.lastCombatResult.text) {
      $("combatResultBox").innerHTML = `<strong>${escapeHtml(
        gameState.lastCombatResult.text,
      )}</strong>`;
      return;
    }

    const result = gameState.lastCombatResult;
    $("combatResultBox").innerHTML = `
      <div><strong>${combatOutcomeText(result)}</strong></div>
      <div>Hráč: hod ${result.playerRolls.join(" / ")} → útok ${result.playerAttack}</div>
      <div>${escapeHtml(result.enemyName)}: hod ${result.enemyRoll} → útok ${result.enemyAttack}</div>
      <div>Život hráče: ${result.playerLifeAfter}; soupeř: ${result.enemyLifeAfter}</div>
      <div>${defeatText(result)}</div>
    `;
  }

  function renderCombatLogEntry(entry) {
    return `<strong>${combatOutcomeText(entry)}</strong><span>${escapeHtml(
      entry.enemyName,
    )} · hráč ${entry.playerAttack}, soupeř ${entry.enemyAttack} · ${formatDate(
      entry.timestamp,
    )}</span>`;
  }

  function combatOutcomeText(result) {
    if (result.loser === "enemy") {
      return "Soupeř ztratil 2 životy";
    }
    if (result.loser === "player") {
      return "Hráč ztratil 2 životy";
    }
    return "Shoda bez ztráty života";
  }

  function defeatText(result) {
    if (result.playerDefeated && result.enemyDefeated) {
      return "Hráč i soupeř jsou poraženi.";
    }
    if (result.playerDefeated) {
      return "Hráč je poražen.";
    }
    if (result.enemyDefeated) {
      return "Soupeř je poražen.";
    }
    return "Boj pokračuje.";
  }

  function renderItems() {
    const ownedCount = gameState.items.filter((item) => item.owned).length;
    const usedCount = gameState.items.filter((item) => item.used).length;
    const limit = gameState.player.magicItemLimit || 0;
    const overLimit = limit > 0 && ownedCount > limit;
    const status = $("inventoryStatus");
    status.classList.toggle("warning", overLimit);
    status.innerHTML = `
      <div>Vybráno: ${ownedCount} / ${limit || "?"}</div>
      <div>Použito: ${usedCount}</div>
      ${overLimit ? "<div>Překročen povolený počet kouzelných předmětů.</div>" : ""}
    `;

    $("itemList").innerHTML = gameState.items.map(renderItem).join("");
  }

  function renderItem(item, index) {
    return `
      <article class="item-card${item.used ? " used" : ""}">
        <div class="item-title">
          <h3>${index + 1}. ${escapeHtml(item.name)}</h3>
          <span class="badge">${item.used ? "Použito" : item.owned ? "Vlastněno" : "Volné"}</span>
        </div>
        <p class="item-description">${escapeHtml(item.description)}</p>
        <div class="item-controls">
          <label>
            <input type="checkbox" data-field="owned" data-item-id="${item.id}" ${
              item.owned ? "checked" : ""
            } />
            Vlastním
          </label>
          <label>
            <input type="checkbox" data-field="used" data-item-id="${item.id}" ${
              item.used ? "checked" : ""
            } />
            Použito
          </label>
        </div>
        <textarea class="item-note" data-field="note" data-item-id="${item.id}" rows="3">${escapeHtml(
          item.note,
        )}</textarea>
      </article>
    `;
  }

  function renderUndoButtons() {
    const disabled = undoStack.length === 0;
    $("undoTopButton").disabled = disabled;
    $("undoSettingsButton").disabled = disabled;
  }

  function exportSafeState() {
    return clone(gameState);
  }

  function trimLogs() {
    gameState.lifeLog = gameState.lifeLog.slice(0, MAX_LOG_ROWS);
    gameState.combatLog = gameState.combatLog.slice(0, MAX_LOG_ROWS);
    gameState.rollHistory = gameState.rollHistory.slice(0, MAX_LOG_ROWS);
  }

  function toNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function createId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function formatDate(value) {
    if (!value) {
      return "";
    }
    return new Date(value).toLocaleString("cs-CZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  window.GamebookApp = {
    getState: exportSafeState,
  };
})();
