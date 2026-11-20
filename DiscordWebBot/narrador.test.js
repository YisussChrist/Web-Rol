const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ChannelType, Collection, MessageType, PermissionFlagsBits: P } = require("discord.js");
const { comandoNarrador } = require("./narrador");

function escenario(t) {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "web-rol-narrador-"));
    t.after(() => {
        for (const archivo of fs.readdirSync(carpeta)) fs.unlinkSync(path.join(carpeta, archivo));
        fs.rmdirSync(carpeta);
    });
    const canales = new Collection();
    const enviados = [];
    const respuestas = [];
    const perfil = { username: "Narrador", displayAvatarURL: () => "https://example.org/narrador.png" };
    const message = {
        inGuild: () => true,
        client: { user: { id: "bot" } },
        author: { id: "director" },
        member: { permissions: { has: () => true } },
        guild: { id: "servidor", members: { me: { id: "bot" } }, channels: { fetch: async () => canales } },
        type: MessageType.Reply,
        fetchReference: async () => ({ webhookId: "tupperbox", guildId: "servidor", author: perfil }),
        reply: async ({ content }) => {
            respuestas.push(content);
            return content;
        }
    };
    function canal(id, type, parentId = null) {
        const hooks = new Collection();
        const c = {
            id, type, parentId,
            permissionsFor: () => ({ has: () => true }),
            fetchWebhooks: async () => hooks,
            createWebhook: async ({ name }) => {
                assert.equal(hooks.size, 0, "Debe reutilizar el webhook que creó en este canal");
                const w = { name, owner: message.client.user, isIncoming: () => true,
                    send: async datos => enviados.push({ id, ...datos }) };
                hooks.set("propio", w);
                return w;
            }
        };
        canales.set(id, c);
        return c;
    }
    let orden = 0;
    function ejecutar(texto) {
        message.id = String(++orden);
        return comandoNarrador(message, texto, carpeta);
    }
    return { canal, message, ejecutar, enviados, respuestas };
}

test("selecciona categorías y canales una vez, conserva el perfil y el formato, y reintenta solo los fallos", async t => {
    t.mock.method(console, "warn", () => {});
    const { canal, message, ejecutar, enviados, respuestas } = escenario(t);
    const categoria = canal("100000000000000001", ChannelType.GuildCategory);
    const plaza = canal("100000000000000002", ChannelType.GuildText, categoria.id);
    const bosque = canal("100000000000000003", ChannelType.GuildText, categoria.id);
    const torneo = canal("100000000000000004", ChannelType.GuildText);
    canal("100000000000000005", ChannelType.GuildText);
    canal("100000000000000006", ChannelType.GuildVoice, categoria.id);
    const configurar = `configurar categoría:<#${plaza.id}> <#${torneo.id}> <#${plaza.id}>`;
    assert.match(await ejecutar(configurar), /seleccionados \(3\)/);
    assert.equal(enviados.length, 0);
    const casa = canal("100000000000000007", ChannelType.GuildText, categoria.id);
    assert.match(await ejecutar("canales"), /rol \(4\)/);

    message.author.id = "otra cuenta";
    assert.match(await ejecutar("Tres años después"), /otra cuenta/);
    assert.match(await ejecutar(configurar), /Solo quien/);
    assert.equal(enviados.length, 0);
    message.author.id = "director";
    bosque.permissionsFor = sujeto => ({ has: permiso => sujeto.id !== "bot" || permiso !== P.ManageWebhooks });
    const texto = ["```", "Tres años después", "```"].join("\n");
    await ejecutar(texto);
    assert.match(respuestas.at(-1), /3 canales.*Pendientes/);
    assert.ok(respuestas.at(-1).includes(`Al bot le falta permiso de Gestionar webhooks. <#${bosque.id}>`));
    assert.deepEqual(enviados.map(e => e.id), [plaza.id, torneo.id, casa.id]);
    bosque.permissionsFor = () => ({ has: () => true });
    assert.match(await ejecutar("reintentar"), /en 1 canal\./);
    assert.deepEqual(enviados.map(e => e.id), [plaza.id, torneo.id, casa.id, bosque.id]);
    for (const envio of enviados) {
        assert.equal(envio.content, texto);
        assert.equal(envio.username, "Narrador");
        assert.equal(envio.avatarURL, "https://example.org/narrador.png");
        assert.deepEqual(envio.allowedMentions, { parse: [] });
    }
    assert.match(await ejecutar("reintentar"), /No hay canales pendientes/);
    assert.match(await ejecutar("Al día siguiente"), /en 4 canales/);
});

test("requiere permiso de configuración, un mensaje de tupper y destinos válidos", async t => {
    const { canal, message, ejecutar, enviados } = escenario(t);
    const unico = canal("200000000000000001", ChannelType.GuildText);
    const configurar = `configurar <#${unico.id}>`;
    message.member.permissions.has = () => false;
    assert.match(await ejecutar(configurar), /Necesitas Gestionar/);
    message.member.permissions.has = () => true;
    assert.match(await ejecutar("configurar #general"), /Responde a un mensaje/);
    message.fetchReference = async () => ({ author: message.author, guildId: message.guild.id });
    assert.match(await ejecutar(configurar), /publicado por tu tupper/);
    assert.match(await ejecutar("Tres años después"), /Responde a un mensaje/);
    assert.deepEqual(enviados, []);
});

test("distingue los permisos del usuario de un rechazo de la API en otro canal", async t => {
    t.mock.method(console, "warn", () => {});
    const { canal, message, ejecutar, respuestas, enviados } = escenario(t);
    const privado = canal("300000000000000001", ChannelType.GuildText);
    const lleno = canal("300000000000000002", ChannelType.GuildText);
    await ejecutar(`configurar <#${privado.id}> <#${lleno.id}>`);
    privado.permissionsFor = sujeto => ({ has: permiso => sujeto !== message.member || permiso !== P.SendMessages });
    lleno.createWebhook = async () => { throw Object.assign(new Error(), { code: 30007 }); };
    await ejecutar("Tres años después");
    assert.ok(respuestas.at(-2).includes(`A tu cuenta le falta permiso de Enviar mensajes. <#${privado.id}>`));
    assert.ok(respuestas.at(-1).includes(`límite de webhooks (30007). <#${lleno.id}>`));
    assert.equal(enviados.length, 0);
});
