const assert = require("node:assert/strict");
const test = require("node:test");
const { ActionRow, Client, Embed, MessageFlags } = require("discord.js");
const { crearComparacionScouter } = require("./scouter");

test("dos selecciones rápidas editan la comparación sin perder la otra forma", async t => {
    let cliente;
    t.mock.method(require("dotenv"), "config", () => ({}));
    t.mock.method(Client.prototype, "login", async function () { cliente = this; });
    require("./index");
    t.after(() => cliente.destroy());
    const [comando] = cliente.listeners("messageCreate");
    const [interaccion] = cliente.listeners("interactionCreate");
    const autor = { id: "123456789012345678" };
    const enviar = content => comando({
        content, author: autor, channel: { send: async datos => datos }, reply: async datos => datos
    });
    const leerMensaje = datos => ({
        id: "comparacion-1",
        embeds: datos.embeds.map(e => new Embed(e.toJSON())),
        components: datos.components.map(fila => new ActionRow(fila.toJSON()))
    });
    let mensaje = leerMensaje(await enviar("-COMPARAR Freyja,   Ares"));
    assert.deepEqual(mensaje.embeds.map(e => e.title), ["Freyja Kane", "Ares Kane"]);
    const [izquierda, derecha] = mensaje.components.map(fila => fila.components[0]);
    const clic = (menu, value, user = autor) => interaccion({
        isStringSelectMenu: () => true, customId: menu.customId, user, message: mensaje, values: [value],
        deferUpdate: async () => {}, fetchReply: async () => mensaje,
        editReply: async datos => { mensaje = leerMensaje(datos); },
        reply: async datos => datos, followUp: async datos => datos
    });
    const ssj2 = izquierda.options.find(o => o.value.includes("2"));
    const ssjAres = derecha.options.find(o => o.value.includes("Super"));
    await Promise.all([clic(izquierda, ssj2.value), clic(derecha, ssjAres.value)]);
    assert.deepEqual(mensaje.components.map(f => f.components[0].options.find(o => o.default).value), [ssj2.value, ssjAres.value]);
    assert.match(mensaje.embeds[0].thumbnail.url, /FreyjaSSJ2/);
    assert.ok(mensaje.embeds[1].description.includes(ssjAres.description.split(" ")[0]));
    assert.match(mensaje.embeds[1].fields[0].value, /a favor de \*\*Freyja/);
    await clic(izquierda, "base");
    assert.match(mensaje.embeds[1].fields[0].value, /a favor de \*\*Ares/);
    assert.equal(mensaje.components[1].components[0].options.find(o => o.default).value, ssjAres.value);
    assert.equal((await clic(derecha, "base", { id: "otro" })).flags, MessageFlags.Ephemeral);
    assert.equal((await clic(derecha, "forma retirada")).flags, MessageFlags.Ephemeral);

    const unMenu = leerMensaje(await enviar("-comparar Garou, Freyja"));
    assert.equal(unMenu.components.length, 1);
    assert.ok(unMenu.components[0].components[0].customId.endsWith(":1"));
    for (const entrada of ["", "Freyja", ", Ares", "Freyja, Ares,", "A, B, C"]) {
        assert.match((await enviar("-comparar " + entrada)).embeds[0].data.title, /Indica dos/);
    }
    assert.match((await enviar("-comparar Freyja, inventado")).embeds[0].data.title, /no encontrado/);
    assert.match((await enviar("-comparar Kane, Ares")).embeds[0].data.title, /varios personajes/);
});

test("informa de empate, cero, lecturas desconocidas y formas del mismo personaje", () => {
    const a = { name: "A", strength: "300" };
    const b = { name: "B", strength: "200" };
    const resumen = (personajes, formas) => crearComparacionScouter(personajes, "123", formas).embeds[1].data.fields[0].value;
    assert.match(resumen([a, b]), /100.*A[\s\S]*1,5 veces/);
    assert.match(resumen([a, a]), /Empate.*0/);
    assert.match(resumen([a, { ...b, strength: "" }]), /Falta una lectura/);
    assert.doesNotMatch(resumen([a, { ...b, strength: "0" }]), /veces|Infinity|NaN/);
    const forma = { name: "SSJ2", strength: "30.000" };
    assert.match(resumen([a, a], [a, forma]), /A \(SSJ2\).*100 veces[\s\S]*A \(base\)/s);
});
