import test from "node:test";
import assert from "node:assert/strict";
import { CARDS_BY_ID, STARTER_DECK, STARTER_UNLOCKS } from "./cards.js";
import { COMBINADAS, getCombinada } from "./combinadas.js";
import { addPlayer, applyAction, createRoom, publicView, validateDeck } from "./engine.js";

function startMatch() {
  const state = createRoom("PRUEBA", { token: "local", name: "Local" });
  addPlayer(state, { token: "rival", name: "Rival" });
  for (const token of ["local", "rival"]) applyAction(state, token, { type: "ready", ready: true });
  return state;
}

function preparePlay(state, cardId, recentCards) {
  const player = state.players[state.turn];
  player.hand = [cardId];
  player.energy = 8;
  player.maxEnergy = 8;
  player.recentCards = recentCards;
  return player;
}

test("el mazo inicial es legal y todas sus cartas están disponibles", () => {
  assert.deepEqual(validateDeck(STARTER_DECK), STARTER_DECK);
  assert.ok(STARTER_DECK.every((id) => STARTER_UNLOCKS.includes(id)));
});

for (const combo of COMBINADAS) {
  test(combo.name + " se resuelve en cualquier orden", () => {
    for (const finisher of combo.members) {
      const others = combo.members.filter((id) => id !== finisher);
      const orders = others.length === 2 ? [others, [...others].reverse()] : [others];
      for (const order of orders) {
        const state = startMatch();
        const player = preparePlay(state, finisher, order);
        const rival = state.players[1 - state.turn];
        const control = structuredClone(state);
        control.players[state.turn].recentCards = [];
        assert.equal(getCombinada(order, finisher), combo);
        const action = { type: "play-card", cardId: finisher };
        applyAction(state, player.token, action);
        applyAction(control, player.token, action);
        const ordinary = control.players[state.turn];
        assert.equal(player.guard - ordinary.guard, combo.guard || 0);
        assert.equal(player.attackBuff - ordinary.attackBuff, combo.buff || 0);
        assert.equal(control.players[1 - state.turn].morale - rival.morale, combo.attack || 0);
        assert.ok(state.log.at(-1).includes(combo.name));
        assert.deepEqual(publicView(state, player.token).me.recentCards, [...order, finisher].slice(-2));
      }
    }
  });
}

test("las cartas intercaladas y las copias del mismo personaje no completan una combinada", () => {
  assert.equal(getCombinada(["renzu-ito", "wang-qing"], "mavuika-heartless"), undefined);
  assert.equal(getCombinada(["candace-foster", "candace-foster"], "norman-heartless"), undefined);
});

test("el turno rival no rompe la preparación y cada equipo solo usa su secuencia", () => {
  const state = startMatch();
  const player = preparePlay(state, "renzu-ito", []);
  const rival = state.players[1 - state.turn];
  applyAction(state, player.token, { type: "play-card", cardId: "renzu-ito" });
  player.hand = ["mavuika-heartless", "irene-villa"];
  applyAction(state, player.token, { type: "end-turn" });
  assert.deepEqual(publicView(state, rival.token).me.recentCards, []);
  assert.deepEqual(publicView(state, rival.token).opponent.hand, []);
  if (rival.pendingChoice) applyAction(state, rival.token, { type: "tactical-draw", role: rival.pendingChoice.roles[0] });
  applyAction(state, rival.token, { type: "end-turn" });
  applyAction(state, player.token, { type: "play-card", cardId: "mavuika-heartless" });
  assert.ok(state.log.at(-1).includes("Fuego Absoluto"));
});

test("una sala anterior puede continuar y una carta rechazada no adelanta la secuencia", () => {
  const state = startMatch();
  const player = preparePlay(state, "lidia-foster", []);
  delete player.recentCards;
  assert.deepEqual(publicView(state, player.token).me.recentCards, []);
  const cost = CARDS_BY_ID["lidia-foster"].cost;
  player.energy = cost - 1;
  assert.throws(() => applyAction(state, player.token, { type: "play-card", cardId: "lidia-foster" }));
  assert.deepEqual(publicView(state, player.token).me.recentCards, []);
  player.energy = cost;
  applyAction(state, player.token, { type: "play-card", cardId: "lidia-foster" });
  assert.deepEqual(player.recentCards, ["lidia-foster"]);
});
