const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('calendario.html');
const script = html.split('<script>')[1].split('</script>')[0];
const data = read('calendario-datos.js');
// El bot también lee este array directamente como JSON.
const records = JSON.parse(data.slice(data.indexOf('['), data.lastIndexOf(']') + 1));
const characters = records.filter(e => e.universe === 'dragonball' && e.type === 'birthday');
const character = name => characters.find(e => e.title === name);
assert.equal(new Set(records.map(e => e.id)).size, records.length);
for (const item of characters) {
  const date = new Date(Date.UTC(2028, item.month - 1, item.day));
  assert.equal(date.getUTCMonth() + 1, item.month, item.title);
  assert.equal(date.getUTCDate(), item.day, item.title);
  for (const age of [item.age, item.mentalAge]) {
    assert.ok(age == null || (Number.isInteger(age) && age >= 0), item.title);
  }
}

// Probar el script de la página sin utilizar el almacenamiento real del navegador.
function calendar(storage = new Map()) {
  const elements = new Map();
  function get(id) {
    if (!elements.has(id)) {
      assert.ok(html.includes('id="' + id + '"'), 'Control inexistente: ' + id);
      let value = ['universeFilter', 'typeFilter'].includes(id) ? 'all' : '';
      elements.set(id, {
        get value() { return value; },
        set value(input) { value = String(input); },
        checked: false, listeners: {}, classList: { toggle() {}, add() {}, remove() {} },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, fn) { this.listeners[name] = fn; },
        fire(name) { this.listeners[name]({ target: this, preventDefault() {} }); },
        querySelectorAll: () => [], reset() {}, showModal() {}, close() {}
      });
    }
    return elements.get(id);
  }
  const context = {
    window: {}, document: { getElementById: get, querySelectorAll: () => [] },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    setTimeout() {}, clearTimeout() {}
  };
  vm.createContext(context);
  const run = text => vm.runInContext(text, context);
  run(data);
  run(script);
  return { get, run };
}

const storage = new Map();
const { get, run } = calendar(storage);
assert.equal(get('metricEvents').textContent, records.length);
get('dbToggle').onclick();
assert.equal(get('metricEvents').textContent, characters.length);
assert.equal(get('metricAnniversaries').textContent, 0);
assert.equal(get('dbOptions').hidden, false);
assert.equal(get('dbCharacterFilter').innerHTML.match(/<option /g).length, characters.length + 1);
run('renderAgenda()');
assert.equal(get('content').innerHTML.match(/class="agenda-event"/g).length, characters.length);
assert.ok(!get('content').innerHTML.includes('Inazuma Eleven'));
assert.match(get('content').innerHTML, /Mental · sin confirmar/);
assert.equal(run('ageText(1)'), '1 año');
assert.equal(run('ageText(0)'), '0 años');
assert.equal(run('ageText(null)'), '');

function choose(name) {
  const filter = get('dbCharacterFilter');
  filter.value = character(name).id;
  filter.fire('change');
  assert.equal(get('metricEvents').textContent, 1);
  assert.equal(run('displayMonth'), character(name).month - 1);
}
choose('Rin Drayton');
assert.match(get('nextMeta').textContent, /19 años/);
assert.match(get('content').innerHTML, /Rin Drayton · 19 años/);
for (const view of ['renderYear', 'renderAgenda']) {
  run(view + '()');
  assert.match(get('content').innerHTML, /Rin Drayton/);
  assert.match(get('content').innerHTML, /19 años/);
}
get('searchInput').value = 'aya tademaru';
get('searchInput').fire('input');
assert.equal(get('nextTitle').textContent, 'Aya Midori');
choose('Kurumi Tokisaki');
run('openDetail(dbCharacter.value)');
assert.match(get('detailBody').innerHTML, /Física · 25 años/);
assert.match(get('detailBody').innerHTML, /Mental · 60 años/);
get('editDetail').onclick();
assert.equal(get('hasMentalAge').checked, true);
get('eventMentalAge').value = '61';
get('eventForm').fire('submit');
const again = calendar(storage);
const kurumi = again.run("events.find(e=>isDbBirthday(e)&&e.title==='Kurumi Tokisaki')");
assert.equal(kurumi.mentalAge, 61);
assert.equal(kurumi.age, 25);
assert.equal(again.run("events.find(e=>e.universe==='inazuma'&&e.title==='Kurumi Tokisaki').mentalAge"), undefined);
get('clearDb').onclick();
assert.equal(get('dbOptions').hidden, true);
assert.equal(get('metricEvents').textContent, records.length);

const old = { ...character('Rin Drayton'), age: 15, note: 'Cumpleaños de Rin Drayton. Cumple 15 años.' };
const edited = { ...character('Eula Lawrence'), age: 33, note: 'Nota personal' };
const legacy = calendar(new Map([['rpCalendarDraftV2', JSON.stringify([old, edited])]]));
assert.equal(legacy.run('events[0].age'), 19);
assert.equal(legacy.run('events[1].age'), 33);
assert.equal(legacy.run('events[1].note'), edited.note);
assert.equal(legacy.run('events.length'), records.length);
console.log('OK: datos, filtros, tres vistas, alias, edades físicas y mentales, edición y borradores.');
