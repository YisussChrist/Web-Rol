const assert = require("node:assert/strict");
const test = require("node:test");
const { Client } = require("discord.js");

test("-cumples reconoce fechas y nombres y muestra la edad del calendario", async t => {
    let cliente;
    t.mock.method(require("dotenv"), "config", () => ({}));
    t.mock.method(Client.prototype, "login", async function () { cliente = this; });
    require("./index");
    t.after(() => cliente.destroy());
    const [comando] = cliente.listeners("messageCreate");
    const consultar = async content => {
        const respuesta = await comando({
            content, author: { bot: false },
            channel: { send: async datos => datos }, reply: async datos => datos
        });
        return respuesta.embeds[0].toJSON();
    };

    // Las 00:00 del 17 de diciembre en Madrid.
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-16T23:00:00Z") });
    const ayer = await consultar("-cumples ayer");
    assert.match(ayer.title, /Eventos del 16\/12$/);
    assert.deepEqual(ayer, await consultar("-cumples 16/12"));
    assert.match((await consultar("-CUMPLES  AYER ")).title, /Eventos del 16\/12$/);
    assert.match((await consultar("-cumples")).title, /Eventos del 17\/12$/);
    assert.match((await consultar("-cumples hoy")).title, /Eventos del 17\/12$/);
    assert.match((await consultar("-cumples mañana")).title, /Eventos del 18\/12$/);
    assert.match((await consultar("-cumples slayer")).description, /Crownslayer/);

    // Los dos cumpleaños de hoy deben conservar su propia edad, sin sumar un año.
    t.mock.timers.setTime(Date.parse("2026-12-27T12:00:00+01:00"));
    const hoy = await consultar("-cumples");
    assert.equal(hoy.fields[0].value,
        "🎉 **Rin Drayton**\n*cumple 19 años*\n\n🎉 **Ochako Uraraka**\n*cumple 9 años*");
    assert.deepEqual(hoy, await consultar("-cumples 27/12"));
    assert.match((await consultar("-cumples Rin Drayton")).description, /27\/12\n\*cumple 19 años\*/);
    const muchasCoincidencias = (await consultar("-cumples a")).description;
    assert.ok(muchasCoincidencias.length <= 4096);
    assert.match(muchasCoincidencias, /\n\n… Prueba con un nombre más concreto\.$/);
    assert.match((await consultar("-cumples proximos 7")).description, /Rin Drayton .*\n\*cumple 19 años\*/);
    assert.match((await consultar("-cumples 17/3")).fields[0].value, /Dahlia Chika\*\*\n\*cumple 1 año\*/);
    assert.doesNotMatch((await consultar("-cumples 22/12")).fields.map(f => f.value).join(""), /cumple|null|undefined/i);

    t.mock.timers.setTime(Date.parse("2027-01-01T00:00:00+01:00"));
    assert.match((await consultar("-cumples ayer")).title, /Eventos del 31\/12$/);
    t.mock.timers.setTime(Date.parse("2028-03-01T00:00:00+01:00"));
    assert.match((await consultar("-cumples ayer")).title, /Eventos del 29\/2$/);
});
