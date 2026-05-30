(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.GamebookLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const CHANCE_TABLE = Object.freeze([
    Object.freeze([5, 2, 11, 6, 10, 8, 1, 4]),
    Object.freeze([12, 9, 3, 9, 2, 7, 12, 6]),
    Object.freeze([4, 1, 11, 5, 4, 10, 3, 12]),
    Object.freeze([8, 5, 7, 2, 11, 1, 11, 8]),
    Object.freeze([2, 10, 4, 7, 5, 12, 6, 2]),
    Object.freeze([10, 3, 12, 1, 9, 4, 10, 5]),
    Object.freeze([6, 9, 2, 10, 3, 11, 1, 9]),
    Object.freeze([1, 7, 12, 6, 12, 5, 10, 7]),
    Object.freeze([9, 4, 8, 3, 1, 7, 8, 2]),
    Object.freeze([7, 5, 9, 6, 10, 3, 11, 6]),
    Object.freeze([11, 7, 1, 4, 8, 2, 9, 3]),
    Object.freeze([3, 8, 6, 11, 5, 12, 4, 8]),
  ]);

  const MAGIC_ITEMS = Object.freeze([
    {
      id: "bezedna-lahev",
      name: "BEZEDNÁ LÁHEV",
      description:
        "Může pohltit všechnu vodu velkého jezera. Potřebná při cestě Ohnivou pouští.",
    },
    {
      id: "maskovaci-plast",
      name: "MASKOVACÍ PLÁŠŤ",
      description:
        "Neustále mění zabarvení a splývá s okolím. Přikrytého hráče nepřítel nespatří.",
    },
    {
      id: "vacek-s-deseti-dukaty",
      name: "VÁČEK S DESETI DUKÁTY",
      description: "Přidá 10 dukátů.",
    },
    {
      id: "smrtici-popel",
      name: "SMRTÍCÍ POPEL",
      description:
        "Jed s okamžitým smrtícím účinkem ve vzduchu, nápoji nebo potravě.",
    },
    {
      id: "kouzelne-lano",
      name: "KOUZELNÉ LANO",
      description:
        "Na povel se proplazí, kam je třeba, může svázat nepřítele nebo pomoci při lezení.",
    },
    {
      id: "stribrny-kindzal",
      name: "STŘÍBRNÝ KINDŽÁL",
      description: "Bezpečná zbraň při střetu se zlými duchy.",
    },
    {
      id: "recky-ohen",
      name: "ŘECKÝ OHEŇ",
      description:
        "Hnědý prášek, který při doteku se vzduchem vzplane mohutným plamenem.",
    },
    {
      id: "prilnave-rukavice",
      name: "PŘILNAVÉ RUKAVICE",
      description: "Umožňují vyšplhat i po velmi příkré hladké stěně.",
    },
    {
      id: "kamen-pravdy",
      name: "KÁMEN PRAVDY",
      description: "Po doteku čela nutí člověka odpovídat pravdivě.",
    },
    {
      id: "bylina-otevri-dvirka",
      name: "BYLINA „OTEVŘI DVÍŘKA“",
      description: "Dotyk lístkem otevře uzamčené dveře.",
    },
    {
      id: "prolhana-zaba",
      name: "PROLHANÁ ŽÁBA",
      description:
        "Mluví a lže; může být užitečná, ale i dostat hráče do potíží.",
    },
    {
      id: "kourovy-prelud",
      name: "KOUŘOVÝ PŘELUD",
      description:
        "Namodralý dým otupí pozornost protivníka a vyvolá klamné představy.",
    },
    {
      id: "elixir-sily",
      name: "ELIXÍR SÍLY",
      description: "Dočasně zvýší sílu o 2 body pro jeden zápas.",
    },
    {
      id: "elixir-zivota",
      name: "ELIXÍR ŽIVOTA",
      description: "Obnoví život na původní hodnotu.",
    },
    {
      id: "hadi-kamen",
      name: "HADÍ KÁMEN",
      description: "Silný protijed působící i přes kůži.",
    },
    {
      id: "milove-boty",
      name: "MÍLOVÉ BOTY",
      description: "Po obutí umožňují běžet rychleji než nejrychlejší kůň.",
    },
    {
      id: "skalni-slza",
      name: "SKALNÍ SLZA",
      description: "Několik kapek promění pevnou skálu v hromadu písku.",
    },
    {
      id: "bumerang",
      name: "BUMERANG",
      description: "Přesná zbraň v boji na větší vzdálenost.",
    },
  ]);

  function assertRoll(roll) {
    if (!Number.isInteger(roll) || roll < 1 || roll > 12) {
      throw new RangeError("Roll must be an integer from 1 to 12.");
    }
  }

  function calculateInitialStrength(roll) {
    assertRoll(roll);
    return Math.ceil(roll / 2) + 10;
  }

  function calculateInitialLife(roll) {
    assertRoll(roll);
    return roll + 20;
  }

  function calculateMagicItemCount(roll) {
    assertRoll(roll);
    return roll + 6;
  }

  function rollRandomCell(random = Math.random) {
    const rowCount = CHANCE_TABLE.length;
    const columnCount = CHANCE_TABLE[0].length;
    const index = Math.min(
      rowCount * columnCount - 1,
      Math.floor(random() * rowCount * columnCount),
    );
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    return {
      row,
      column,
      value: CHANCE_TABLE[row][column],
    };
  }

  function resolveCombatRound({
    playerStrength,
    enemyStrength,
    playerRoll,
    enemyRoll,
    playerSecondRoll = null,
  }) {
    assertRoll(playerRoll);
    assertRoll(enemyRoll);
    if (playerSecondRoll !== null) {
      assertRoll(playerSecondRoll);
    }

    const effectivePlayerRoll =
      playerSecondRoll === null ? playerRoll : Math.max(playerRoll, playerSecondRoll);
    const playerAttack = playerStrength + effectivePlayerRoll;
    const enemyAttack = enemyStrength + enemyRoll;

    if (playerAttack > enemyAttack) {
      return {
        playerRolls: playerSecondRoll === null ? [playerRoll] : [playerRoll, playerSecondRoll],
        enemyRoll,
        effectivePlayerRoll,
        playerAttack,
        enemyAttack,
        loser: "enemy",
        playerLifeDelta: 0,
        enemyLifeDelta: -2,
      };
    }

    if (enemyAttack > playerAttack) {
      return {
        playerRolls: playerSecondRoll === null ? [playerRoll] : [playerRoll, playerSecondRoll],
        enemyRoll,
        effectivePlayerRoll,
        playerAttack,
        enemyAttack,
        loser: "player",
        playerLifeDelta: -2,
        enemyLifeDelta: 0,
      };
    }

    return {
      playerRolls: playerSecondRoll === null ? [playerRoll] : [playerRoll, playerSecondRoll],
      enemyRoll,
      effectivePlayerRoll,
      playerAttack,
      enemyAttack,
      loser: "none",
      playerLifeDelta: 0,
      enemyLifeDelta: 0,
    };
  }

  return {
    CHANCE_TABLE,
    MAGIC_ITEMS,
    calculateInitialStrength,
    calculateInitialLife,
    calculateMagicItemCount,
    rollRandomCell,
    resolveCombatRound,
  };
});
