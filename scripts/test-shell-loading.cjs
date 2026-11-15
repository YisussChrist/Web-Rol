const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const shell = fs.readFileSync('resonance-shell.js', 'utf8');
const watcher = shell.slice(shell.indexOf('  function watchFrameReady('), shell.indexOf('  function loadRoute('));

function documentMock(url, readyState = 'loading') {
  const listeners = new Set();
  return { URL: url, readyState,
    addEventListener(type, callback) { listeners.add(callback); },
    removeEventListener(type, callback) { listeners.delete(callback); },
    domReady() { this.readyState = 'interactive'; [...listeners].forEach(fn => fn()); },
    listeners
  };
}
function setup() {
  let tick, clears = 0, finishes = 0, domEnd = 0;
  const previous = documentMock('https://example.test/poder.html', 'complete');
  const frame = { contentDocument: previous, contentWindow: {
    performance: { getEntriesByType: () => [{ domContentLoadedEventEnd: domEnd }] }
  } };
  const context = vm.createContext({ frame,
    window: { setInterval(fn) { tick = fn; return 1; }, clearInterval() { clears++; } },
    finishFrameLoad() { finishes++; }
  });
  vm.runInContext(watcher, context);
  const cancel = context.watchFrameReady(previous, previous.URL);
  return { frame, previous, cancel, tick: () => tick(),
    domEnd(value) { domEnd = value; },
    get finishes() { return finishes; }, get clears() { return clears; } };
}

// A retry must not expose the old document, even when its URL matches.
{
  const s = setup(); s.domEnd(123); s.tick();
  assert.equal(s.finishes, 0);
  const doc = documentMock(s.previous.URL);
  s.frame.contentDocument = doc; s.domEnd(0); s.tick();
  assert.equal(s.finishes, 0);
  doc.domReady(); // Images still loading: readyState remains interactive.
  assert.equal(s.finishes, 1); assert.equal(s.clears, 1);
  assert.equal(doc.listeners.size, 0);
}
// If DOMContentLoaded was missed, navigation timing detects it.
{
  const s = setup();
  s.frame.contentDocument = documentMock(s.previous.URL, 'interactive');
  s.domEnd(42); s.tick(); assert.equal(s.finishes, 1);
}
// Cancelled/obsolete navigations must not dismiss the next loading screen.
{
  const s = setup(), doc = documentMock(s.previous.URL);
  s.frame.contentDocument = doc; s.tick(); s.cancel(); doc.domReady();
  assert.equal(s.finishes, 0); assert.equal(doc.listeners.size, 0);
}
{
  const s = setup(); s.frame.contentDocument = documentMock('about:blank', 'complete');
  s.tick(); assert.equal(s.finishes, 0);
}
// A fully loaded document remains supported without timing entries.
{
  const s = setup(); s.frame.contentDocument = documentMock(s.previous.URL, 'complete');
  s.tick(); assert.equal(s.finishes, 1);
}
// Restricted frames keep the existing load-event fallback.
{
  const s = setup();
  Object.defineProperty(s.frame, 'contentDocument', { get() { throw new Error('SecurityError'); } });
  assert.doesNotThrow(s.tick); assert.equal(s.finishes, 0); s.cancel();
}
console.log('Shell loading: slow images, retries, missed DOM event, cancellation and fallback passed.');

const resources = shell.slice(shell.indexOf('  function watchSlowResources('), shell.indexOf('  function loadRoute('));
function resourceSetup(images = [], readyState = 'complete') {
  let now = 0, tick, stopped = false;
  const notice = { hidden: true, textContent: '' };
  const doc = { images, readyState };
  const frame = { contentDocument: doc, clientHeight: 800, clientWidth: 1000 };
  const context = vm.createContext({ frame, nodes: { resourceNotice: notice }, Date: { now: () => now },
    window: { setInterval(fn) { tick = fn; return 1; }, clearInterval() { stopped = true; } }
  });
  vm.runInContext(resources, context);
  const cancel = context.watchSlowResources(doc);
  return { notice, doc, frame, cancel, at(time) { now = time; if (!stopped) tick(); } };
}
function imageMock(loading = 'eager', top = 0) {
  return { complete: false, currentSrc: 'photo.jpg', loading,
    getAttribute: () => '', getBoundingClientRect: () => ({ top, bottom: top + 200, left: 0, right: 200, width: 200, height: 200 }) };
}
// Images may be pending even after the page's load event (lazy/dynamic images).
{
  const img = imageMock(), s = resourceSetup([img]);
  s.at(7999); assert.equal(s.notice.hidden, true);
  s.at(8000); assert.equal(s.notice.hidden, false); assert.match(s.notice.textContent, /imágenes/);
  img.complete = true; s.at(9000); assert.equal(s.notice.hidden, true);
  // A newly requested image gets its own eight-second grace period.
  img.complete = false; img.currentSrc = 'next.jpg'; s.at(10000);
  s.at(17999); assert.equal(s.notice.hidden, true);
  s.at(18000); assert.equal(s.notice.hidden, false);
  s.cancel(); assert.equal(s.notice.hidden, true);
}
{
  const img = imageMock('lazy', 2000), s = resourceSetup([img]);
  s.at(9000); assert.equal(s.notice.hidden, true); // Offscreen lazy images aren't stalled downloads.
  img.getBoundingClientRect = () => ({ top: 0, bottom: 200, left: 0, right: 200, width: 200, height: 200 });
  s.at(10000); s.at(18000); assert.equal(s.notice.hidden, false);
  s.frame.contentDocument = {}; s.at(19000); assert.equal(s.notice.hidden, true);
}
{
  const s = resourceSetup([], 'interactive');
  s.at(8000); assert.match(s.notice.textContent, /recursos/);
  s.doc.readyState = 'complete'; s.at(9000); assert.equal(s.notice.hidden, true);
}
{
  const img = imageMock(); img.complete = true; // Failed images also become complete.
  const s = resourceSetup([img]); s.at(9000); assert.equal(s.notice.hidden, true);
}
console.log('Resource notice: delay, completion, new images, lazy visibility, navigation and failures passed.');
