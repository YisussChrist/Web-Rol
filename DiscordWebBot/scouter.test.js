const assert = require("node:assert/strict");
const test = require("node:test");
const { Client, MessageFlags } = require("discord.js");
const { crearTarjetaScouter, leerPersonajesPoder, valorPoder } = require("./scouter");

test("el comando abre la ficha y el selector edita el mensaje entre SSJ2 y base", async t => {
    let cliente;
    t.mock.method(require("dotenv"), "config", () => ({}));
    t.mock.method(Client.prototype, "login", async function () { cliente = this; });
    require("./index");
    t.after(() => cliente.destroy());
    const [mensaje] = cliente.listeners("messageCreate");
    const [seleccionar] = cliente.listeners("interactionCreate");
    const autor = { id: "123456789012345678" };
    const enviar = content => mensaje({
        author: autor, content, channel: { send: async datos => datos }, reply: async datos => datos
    });
    const ficha = await enviar("-PODER Freyja");
    const original = ficha.embeds[0].toJSON();
    const menu = ficha.components[0].toJSON().components[0];
    const ssj2 = menu.options.find(opcion => opcion.label === "Super Saiya-Jin 2");
    assert.equal(original.title, "Freyja Kane");
    assert.match(original.description, /Forma base/);
    assert.ok(original.image.url.endsWith("Freyja%20Kane.jpg"));
    const selector = {
        isStringSelectMenu: () => true, customId: menu.custom_id, user: autor,
        values: [ssj2.value], update: async datos => datos, reply: async datos => datos
    };
    const nueva = await seleccionar(selector);
    assert.ok(nueva.embeds[0].toJSON().description.includes(ssj2.description.split(" ")[0]));
    assert.match(nueva.embeds[0].toJSON().image.url, /FreyjaSSJ2\.png$/);
    assert.equal(nueva.components[0].toJSON().components[0].options.find(o => o.default).value, ssj2.value);
    const base = await seleccionar({ ...selector, values: ["base"] });
    assert.deepEqual(base.embeds[0].toJSON(), original);
    const ajeno = await seleccionar({ ...selector, user: { id: "otra-cuenta" } });
    assert.equal(ajeno.flags, MessageFlags.Ephemeral);
    const obsoleta = await seleccionar({ ...selector, values: ["forma retirada"] });
    assert.equal(obsoleta.flags, MessageFlags.Ephemeral);
    assert.match((await enviar("-poder")).embeds[0].data.title, /Falta el nombre/);
    assert.match((await enviar("-poder Freija Kane")).embeds[0].data.description, /Freyja Kane/);
    const calculo = await enviar("-podercalc Freyja Kane * 100");
    const baseRegistrada = valorPoder(leerPersonajesPoder().find(p => p.name === original.title));
    assert.equal(calculo.embeds[0].data.fields.at(-1).value, "# " + (baseRegistrada * 100).toLocaleString("es-ES"));
    assert.match((await enviar("-podercalc Freyja Kane / 0")).embeds[0].data.title, /finito/);
});

test("respeta el cero, los registros antiguos y las formas sin retrato ni lectura", () => {
    assert.equal(valorPoder({ strenght: "1.200.000" }), 1200000);
    assert.equal(valorPoder({ strength: 0 }), 0);
    assert.equal(valorPoder({ strength: "" }), null);
    const ficha = crearTarjetaScouter({ name: "Piloto", strength: "???", photo: "falta.jpg" }, "123");
    assert.match(ficha.embeds[0].toJSON().description, /sin registrar/);
    assert.equal(ficha.embeds[0].toJSON().image, undefined);
    assert.deepEqual(ficha.components, []);
});
