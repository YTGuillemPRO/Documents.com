// Run with: node 'La Ultima Luz/tests/game.test.js'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const gradient = { addColorStop() {} };
const renderedImages = [];
const images = [];
const context = new Proxy({}, { get(target, key) {
  if (key in target) return target[key];
  if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
  if (key === 'drawImage') return image => renderedImages.push(image.src || 'floor-surface');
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
const floorContext = { drawImage() {}, getImageData() { return { data: new Uint8ClampedArray(256 * 256 * 4).fill(128) }; }, createImageData(w,h) { return { data: new Uint8ClampedArray(w*h*4) }; }, putImageData() {} };
const sandbox = { console, Math, Set, Image: class { constructor() { this.complete = false; images.push(this); } }, document: { querySelector: element, querySelectorAll: () => [], createElement() { return { getContext() { return floorContext; } }; }, addEventListener(type, fn) { listeners[type] = fn; } },
  window: { addEventListener() {} }, requestAnimationFrame() {} };
let source = fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, `globalThis.testGame = {
  generate, distances, begin, update, draw, toggle, interact, guideFor,
  get state() { return { map, player, player2, coop, monster, fuses, exit, generator, powered, battery, light, running, paused }; },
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
  assert.ok(map.flat().filter(cell => cell === 0).length > 100, 'cave should contain open chambers');
  assert.ok(map.some((row, y) => y > 0 && y < map.length - 1 && row.some((cell, x) => x > 0 && x < row.length - 1 && [map[y-1][x], map[y+1][x], row[x-1], row[x+1], cell].every(v => v === 0))), 'cave should not be a one-tile maze');
  assert.equal(new Set(fuses.map(f => `${f.x},${f.y}`)).size, 3);
  const guide = game.guideFor(game.state.player);
  assert.equal(guide.label, 'FUSIBLE');
  assert.ok(guide.distance >= 0);
  assert.equal(map[Math.floor(guide.y)][Math.floor(guide.x)], 0);
  for (const point of [...fuses, exit, game.state.generator]) {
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
// The exit stays locked until the generator has been activated.
game.state.player.x = game.state.exit.x + .5;
game.state.player.y = game.state.exit.y + .5;
game.setElapsed(0); game.update(.01);
assert.equal(game.state.running, true);
game.state.player.x = game.state.generator.x + .5;
game.state.player.y = game.state.generator.y + .5;
game.interact();
assert.equal(game.state.powered, true);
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
assert.equal(game.state.powered, false);
// Pointer-lock mouse look, escape/pause, and keyboard fallback.
sandbox.document.pointerLockElement = element('#game');
listeners.pointerlockchange();
let mouseAngle = game.state.player.angle;
listeners.mousemove({movementX: 80});
assert.ok(game.state.player.angle > mouseAngle);
sandbox.document.pointerLockElement = null;
listeners.pointerlockchange();
assert.equal(game.state.paused, true);
// Start a fresh round to test keyboard controls independently.
game.begin();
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
const stamina = game.state.player.stamina;
listeners.keydown({key: 'Shift', preventDefault() {}});
listeners.keydown({key: 'w', preventDefault() {}});
game.update(.1);
listeners.keyup({key: 'w'}); listeners.keyup({key: 'Shift'});
assert.ok(game.state.player.stamina < stamina, 'sprinting consumes energy');
const spent = game.state.player.stamina; game.update(.1);
assert.ok(game.state.player.stamina > spent, 'energy recovers at rest');
game.toggle();
assert.equal(game.state.light, false);
game.draw();

// Co-op has independent cameras and shares collection, generator and escape.
game.begin(true);
assert.ok(game.state.coop && game.state.player2);
game.state.monster.x = -10; game.state.monster.y = -10;
const p1angle = game.state.player.angle, p2angle = game.state.player2.angle;
listeners.keydown({key: 'ArrowRight', preventDefault() {}}); game.update(.1);
listeners.keyup({key: 'ArrowRight'});
assert.equal(game.state.player.angle, p1angle);
assert.ok(game.state.player2.angle > p2angle);
for (const fuse of game.state.fuses) {
  game.setElapsed(0); game.state.player2.x = fuse.x + .5; game.state.player2.y = fuse.y + .5; game.update(.01);
}
assert.ok(game.state.fuses.every(f => f.taken));
game.state.player2.x = game.state.generator.x + .5; game.state.player2.y = game.state.generator.y + .5;
game.interact(game.state.player2); assert.equal(game.state.powered, true);
game.setElapsed(0); game.state.player.x = game.state.exit.x + .5; game.state.player.y = game.state.exit.y + .5;
game.update(.01); assert.equal(game.state.running, true, 'both players must reach the exit');
game.state.player2.x = game.state.exit.x + .5; game.state.player2.y = game.state.exit.y + .5;
game.update(.01); assert.equal(game.state.running, false);
game.begin(true);
// Render a visible three-dimensional companion and the creature in open space.
for (let y = 1; y < game.state.map.length - 1; y++) for (let x = 1; x < game.state.map[y].length - 1; x++) game.state.map[y][x] = 0;
game.state.player.x=2.5;game.state.player.y=2.5;game.state.player.angle=0;
game.state.player2.x=4.5;game.state.player2.y=2.5;
game.state.monster.x=5.5;game.state.monster.y=2.5;
for (const img of images) { img.complete=true; img.naturalWidth=256; img.naturalHeight=256; }
images.find(img=>img.src==='suelo.png').onload();
images.find(img=>img.src==='roca.png').onload();
game.draw();
assert.ok(renderedImages.includes('criatura.png'), 'creature texture is drawn');
assert.ok(renderedImages.includes('linterna.png'), 'flashlight texture is drawn');
assert.ok(renderedImages.includes('floor-surface'), 'mud floor is drawn');
game.setElapsed(7); game.state.monster.x = game.state.player2.x; game.state.monster.y = game.state.player2.y;
game.update(.01); assert.equal(game.state.running, false, 'either player can be caught');
console.log('OK: solo, co-op, missions, pointer lock, pursuit and restart');
