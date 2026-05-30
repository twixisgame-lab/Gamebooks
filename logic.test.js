const assert = require("node:assert/strict");
const {
  CHANCE_TABLE,
  calculateInitialStrength,
  calculateInitialLife,
  calculateMagicItemCount,
  rollRandomCell,
  resolveCombatRound,
} = require("./logic.js");

assert.equal(calculateInitialStrength(1), 11);
assert.equal(calculateInitialStrength(2), 11);
assert.equal(calculateInitialStrength(11), 16);
assert.equal(calculateInitialStrength(12), 16);

assert.equal(calculateInitialLife(1), 21);
assert.equal(calculateInitialLife(12), 32);

assert.equal(calculateMagicItemCount(1), 7);
assert.equal(calculateMagicItemCount(12), 18);

assert.deepEqual(rollRandomCell(() => 0), {
  row: 0,
  column: 0,
  value: CHANCE_TABLE[0][0],
});
assert.deepEqual(rollRandomCell(() => 0.999999), {
  row: 11,
  column: 7,
  value: CHANCE_TABLE[11][7],
});

for (let index = 0; index < 96; index += 1) {
  const cell = rollRandomCell(() => index / 96);
  assert.ok(cell.row >= 0 && cell.row < 12);
  assert.ok(cell.column >= 0 && cell.column < 8);
  assert.ok(cell.value >= 1 && cell.value <= 12);
}

assert.equal(
  resolveCombatRound({
    playerStrength: 12,
    enemyStrength: 10,
    playerRoll: 5,
    enemyRoll: 6,
  }).loser,
  "enemy",
);

assert.equal(
  resolveCombatRound({
    playerStrength: 10,
    enemyStrength: 12,
    playerRoll: 4,
    enemyRoll: 5,
  }).loser,
  "player",
);

assert.deepEqual(
  resolveCombatRound({
    playerStrength: 10,
    enemyStrength: 10,
    playerRoll: 6,
    enemyRoll: 6,
  }),
  {
    playerRolls: [6],
    enemyRoll: 6,
    effectivePlayerRoll: 6,
    playerAttack: 16,
    enemyAttack: 16,
    loser: "none",
    playerLifeDelta: 0,
    enemyLifeDelta: 0,
  },
);

const doubleRound = resolveCombatRound({
  playerStrength: 10,
  enemyStrength: 14,
  playerRoll: 2,
  playerSecondRoll: 11,
  enemyRoll: 6,
});
assert.equal(doubleRound.effectivePlayerRoll, 11);
assert.equal(doubleRound.playerAttack, 21);
assert.equal(doubleRound.enemyAttack, 20);
assert.equal(doubleRound.loser, "enemy");

console.log("Logic tests passed.");
