// Run with: node 'La Ultima Luz/tests/game.test.js'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const gradient = { addColorStop() {} };
const context = new Proxy({}, { get(target, key) {
  if (key in target) return target[key];
  if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
  return () => {};
}, set(target, key, value) { target[key] = value; return true; } });
const elements = new Map();
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    style: {}, hidden: false, textContent: '', innerHTML: '', dataset: {},
    addEventListener() {}, querySelector: element,
    getContext: () => context, width: 1000, height: 650
  });
  return elements.get(selector);
}
const listeners = {};
const sandbox = { console, Math, Set, document: { querySelector: element, querySelectorAll: () => [], addEventListener(type, fn) { listeners[type] = fn; } },
  window: { addEventListener() {} }, requestAnimationFrame() {} };
let source = fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, `globalThis.testGame = {
  generate, distances, begin, update, draw, toggle,
  get state() { return { map, player, monster, fuses, exit, battery, light, running }; },
  setElapsed(value) { elapsed = value; }
}; })();`);
vm.runInNewContext(source, sandbox);
const game = sandbox.testGame;

// Random generation must always produce reachable, distinct objectives and exit.
for (let i = 0; i < 300; i++) {
  game.generate();
  const { map, fuses, exit } = game.state;
  const distances = game.distances(1, 1);
  assert.equal(fuses.length, 3);
  assert.equal(new Set(fuses.map(f => `${f.x},${f.y}`)).size, 3);
  for (const point of [...fuses, exit]) {
    assert.equal(map[point.y][point.x], 0);
    assert.ok(distances[point.y][point.x] >= 0);
  }
}
// The pursuer must actually follow the maze all the way to a stationary player.
for (let i = 0; i < 20; i++) {
  game.begin();
  game.setElapsed(7);
  for (let frame = 0; frame < 12000 && game.state.running; frame++) game.update(.05);
  assert.equal(game.state.running, false, 'creature failed to reach the player');
}
// Collect all objectives, escape, then restart with a clean state.
game.begin();
for (const fuse of game.state.fuses) {
  game.setElapsed(0);
  game.state.player.x = fuse.x + .5;
  game.state.player.y = fuse.y + .5;
  game.update(.01);
}
assert.ok(game.state.fuses.every(f => f.taken));
game.setElapsed(0);
game.state.player.x = game.state.exit.x + .5;
game.state.player.y = game.state.exit.y + .5;
game.update(.01);
assert.equal(game.state.running, false);
assert.match(element('h1').innerHTML, /ESCAPADO/);
game.begin();
assert.equal(game.state.running, true);
assert.equal(game.state.fuses.filter(f => f.taken).length, 0);
assert.equal(game.state.battery, 100);
// Camera controls rotate independently of movement.
const angle = game.state.player.angle;
listeners.keydown({key: 'ArrowRight', preventDefault() {}});
game.update(.1);
listeners.keyup({key: 'ArrowRight'});
assert.ok(game.state.player.angle > angle);
const position = { x: game.state.player.x, y: game.state.player.y };
listeners.keydown({key: 'w', preventDefault() {}});
game.update(.1);
listeners.keyup({key: 'w'});
assert.ok(Math.hypot(game.state.player.x - position.x, game.state.player.y - position.y) > 0);
game.toggle();
assert.equal(game.state.light, false);
game.draw();
console.log('OK: generation, pursuit, victory, restart and flashlight');
