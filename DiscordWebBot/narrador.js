const fs = require("node:fs");
const path = require("node:path");
const { ChannelType, MessageType, PermissionFlagsBits: P } = require("discord.js");

const directorio = path.join(__dirname, ".narrador");
const ocupados = new Set();
const ayuda = [
    "Responde a un mensaje de tu Narrador con `-narrador configurar categoría:#canal-de-rol`. Menciona un canal de cada categoría que quieras incluir. Para añadir un canal suelto, menciónalo sin el prefijo `categoría:`.",
    "Después, escribe `-narrador Tres años después` desde cualquier canal del servidor donde me puedas dar comandos. Conservaré el formato de tu texto.",
    "Usa `-narrador canales` para ver los destinos o `-narrador reintentar` para completar un envío parcial."
].join("\n");

function cargar(ruta) {
    try {
        return JSON.parse(fs.readFileSync(ruta, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
    }
}

function guardar(ruta, datos) {
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta + ".tmp", JSON.stringify(datos));
    fs.renameSync(ruta + ".tmp", ruta);
}

function leerSeleccion(texto, canales) {
    const ids = new Set();
    for (const entrada of texto.split(/\s+/)) {
        const match = /^(categor[ií]a:)?(?:<#(\d{17,20})>|(\d{17,20}))$/i.exec(entrada);
        if (!match) return null;
        const canal = canales.get(match[2] || match[3]);
        if (!canal) return null;
        if (match[1]) {
            if (!canal.parentId || canal.type !== ChannelType.GuildText) return null;
            ids.add(canal.parentId);
        } else {
            if (![ChannelType.GuildCategory, ChannelType.GuildText].includes(canal.type)) return null;
            ids.add(canal.id);
        }
    }
    return [...ids];
}

function destinos(canales, seleccion) {
    const ids = new Set(seleccion);
    return [...canales.values()].filter(canal => canal?.type === ChannelType.GuildText &&
        (ids.has(canal.id) || ids.has(canal.parentId)));
}

async function listarCanales(responder, titulo, ids) {
    let bloque = titulo;
    for (const id of ids) {
        const mencion = ` <#${id}>`;
        if (bloque.length + mencion.length > 2000) {
            await responder(bloque);
            bloque = "";
        }
        bloque += mencion;
    }
    return responder(bloque);
}

const permisosTexto = [[P.ViewChannel, "Ver canal"], [P.SendMessages, "Enviar mensajes"]];
const permisosBot = [...permisosTexto, [P.ManageWebhooks, "Gestionar webhooks"]];

function motivoPermisos(canal, miembro, bot) {
    for (const [quien, sujeto, necesarios] of [["Al bot", bot, permisosBot], ["A tu cuenta", miembro, permisosTexto]]) {
        const efectivos = canal.permissionsFor(sujeto);
        if (!efectivos) return `No se pudieron consultar los permisos ${quien === "Al bot" ? "del bot" : "de tu cuenta"}.`;
        const faltan = necesarios.filter(([permiso]) => !efectivos.has(permiso)).map(([, nombre]) => nombre);
        if (faltan.length) return `${quien} le falta permiso de ${faltan.join(", ")}.`;
    }
    return null;
}

function motivoDiscord(error) {
    switch (error.code) {
        case 50013: return "Discord denegó la operación por falta de permisos (50013).";
        case 50001: return "Discord denegó el acceso al canal (50001).";
        case 30007: return "El canal ha alcanzado el límite de webhooks (30007).";
        case 30058: return "El servidor ha alcanzado el límite de webhooks (30058).";
        case 50035: return "Discord rechazó los datos del mensaje o del webhook (50035).";
        default: return Number.isInteger(error.code) ? `Discord devolvió el error ${error.code}.` : "Falló la comunicación con el webhook. Consulta la consola del bot.";
    }
}

async function publicar(canal, message, perfil, texto) {
    const webhooks = await canal.fetchWebhooks();
    const nombre = "Web-Rol Narrador";
    const webhook = webhooks.find(w => w.isIncoming() && w.owner?.id === message.client.user.id && w.name === nombre)
        || await canal.createWebhook({ name: nombre, reason: "Narración en los canales de rol" });
    await webhook.send({
        username: perfil.nombre,
        avatarURL: perfil.avatar,
        content: texto,
        allowedMentions: { parse: [] }
    });
}

async function comandoNarrador(message, argumentos = "", carpeta = directorio) {
    const responder = content => message.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
    if (!message.inGuild()) return responder("Usa este comando en el servidor de rol.");
    if (!argumentos) return responder(ayuda);
    const servidor = message.guild.id;
    if (ocupados.has(servidor)) return responder("Hay un comando de Narrador en curso en este servidor.");
    ocupados.add(servidor);
    try {
        const ruta = path.join(carpeta, servidor + ".json");
        let config = cargar(ruta);
        const configurar = /^configurar(?:\s+|$)/i.exec(argumentos);
        if (configurar) {
            if (!message.member?.permissions.has(P.ManageGuild)) return responder("Necesitas Gestionar servidor para configurar el Narrador.");
            if (config && config.usuario !== message.author.id && message.guild.ownerId !== message.author.id) {
                return responder("Solo quien configuró este Narrador o el propietario del servidor puede sustituirlo.");
            }
            if (message.type !== MessageType.Reply) return responder(ayuda);
            const original = await message.fetchReference().catch(() => null);
            if (!original?.webhookId || original.guildId !== servidor) {
                return responder("Responde a un mensaje publicado por tu tupper de Narrador en este servidor. Necesito poder leer su historial.");
            }
            const canales = await message.guild.channels.fetch();
            const seleccion = leerSeleccion(argumentos.slice(configurar[0].length), canales);
            if (!seleccion) return responder(ayuda);
            const lista = destinos(canales, seleccion);
            if (!lista.length) return responder("La selección está vacía. Elige una categoría con canales de texto o menciona un canal de rol.");
            config = {
                usuario: message.author.id,
                perfil: { nombre: original.author.username, avatar: original.author.displayAvatarURL({ size: 256 }) },
                seleccion
            };
            guardar(ruta, config);
            return listarCanales(responder, `Narrador configurado. Canales de texto seleccionados (${lista.length}):`, lista.map(c => c.id));
        }
        if (!config) return responder(ayuda);
        if (config.usuario !== message.author.id) return responder("Este Narrador está vinculado a otra cuenta.");
        if (argumentos.length > 2000) return responder("El texto de la narración puede tener hasta 2000 caracteres.");

        const canales = await message.guild.channels.fetch();
        const ids = destinos(canales, config.seleccion).map(c => c.id);
        if (argumentos.toLowerCase() === "canales") return listarCanales(responder, `Canales de rol (${ids.length}):`, ids);
        if (argumentos.toLowerCase() === "reintentar") {
            if (!config.envio?.pendientes.length) return responder("No hay canales pendientes del último envío.");
        } else {
            if (!ids.length) return responder("Ya no hay canales de texto en la selección. Revisa la configuración.");
            if (config.envio?.comando === message.id) return;
            config.envio = { comando: message.id, texto: argumentos, pendientes: ids };
            guardar(ruta, config);
        }

        const envio = config.envio;
        const fueraDeSeleccion = envio.pendientes.filter(id => !ids.includes(id));
        if (fueraDeSeleccion.length) {
            envio.pendientes = envio.pendientes.filter(id => ids.includes(id));
            guardar(ruta, config);
        }
        let enviados = 0;
        const fallos = new Map();
        const miembro = message.member || await message.guild.members.fetch(message.author.id);
        const bot = message.guild.members.me || await message.guild.members.fetchMe();
        for (const id of [...envio.pendientes]) {
            const canal = canales.get(id);
            let motivo = motivoPermisos(canal, miembro, bot);
            if (!motivo) {
                try {
                    await publicar(canal, message, config.perfil, envio.texto);
                } catch (error) {
                    motivo = motivoDiscord(error);
                    console.warn(`Narrador: fallo en el canal ${id}`, error.code || error.name);
                }
            }
            if (motivo) {
                if (!fallos.has(motivo)) fallos.set(motivo, []);
                fallos.get(motivo).push(id);
                continue;
            }
            envio.pendientes = envio.pendientes.filter(pendiente => pendiente !== id);
            guardar(ruta, config);
            enviados++;
        }
        let resumen = `Narración publicada en ${enviados} ${enviados === 1 ? "canal" : "canales"}.`;
        if (fueraDeSeleccion.length) resumen += ` Omitidos por haber salido de la selección: ${fueraDeSeleccion.length}.`;
        if (envio.pendientes.length) {
            let cabecera = `${resumen} Pendientes del último envío: ${envio.pendientes.length}. Usa \`-narrador reintentar\` para retomarlo.\n`;
            for (const [motivo, pendientes] of fallos) {
                await listarCanales(responder, cabecera + motivo, pendientes);
                cabecera = "";
            }
            return;
        }
        return responder(resumen);
    } finally {
        ocupados.delete(servidor);
    }
}

module.exports = { comandoNarrador };
