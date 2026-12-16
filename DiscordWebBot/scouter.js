const fs = require("node:fs");
const path = require("node:path");
const { ActionRowBuilder, EmbedBuilder, MessageFlags, StringSelectMenuBuilder } = require("discord.js");

const raiz = path.resolve(__dirname, "..");
const rutaDatos = path.join(raiz, "assets/js/poder-datos.js");
const web = "https://yisusschrist.github.io/Web-Rol/";
const prefijoMenu = "scouter:";
const prefijoComparar = "scouter-vs:";
const ediciones = new Map();
const formato = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
let ultimaModificacion;

function leerPersonajesPoder() {
    // El archivo puede actualizarse mientras el bot sigue conectado.
    try {
        const modificado = fs.statSync(rutaDatos).mtimeMs;
        if (modificado !== ultimaModificacion) delete require.cache[rutaDatos];
        const personajes = require(rutaDatos);
        ultimaModificacion = modificado;
        return personajes;
    } catch (error) {
        console.error("No se pudo cargar el archivo de fuerza:", error.message);
        return [];
    }
}

function valorPoder(forma) {
    const { power } = require("../assets/js/poder-cambios");
    return power(forma.strength ?? forma.strenght);
}

function fotoPublica(foto) {
    if (!foto) return null;
    if (/^https?:\/\//i.test(foto)) return foto;
    if (!fs.existsSync(path.join(raiz, foto))) return null;
    return new URL(foto.split("/").map(encodeURIComponent).join("/"), web).href;
}

function menuFormas(personaje, forma, id, comparar = false) {
    const opciones = [personaje, ...personaje.transformations].map(f => {
        const lectura = valorPoder(f);
        const nombre = f === personaje ? "Forma base" : f.name;
        return {
            label: comparar ? `${personaje.name} · ${nombre}`.slice(0, 100) : nombre,
            value: f === personaje ? "base" : f.name,
            description: lectura === null ? "Poder sin registrar" : formato.format(lectura) + " unidades",
            default: f === forma
        };
    });
    const menu = new StringSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(comparar ? `Forma de ${personaje.name}` : "Elegir transformación")
        .addOptions(opciones);
    return new ActionRowBuilder().addComponents(menu);
}

function embedLectura(personaje, forma) {
    const esBase = forma === personaje;
    const poder = valorPoder(forma);
    return new EmbedBuilder()
        .setColor(0x55DE80)
        .setTitle(personaje.name)
        .setDescription([
            `**${esBase ? "Forma base" : forma.name}**`,
            poder === null ? "Poder sin registrar" : `# ${formato.format(poder)}\nUnidades de poder`,
            forma.disabled ? "Forma deshabilitada" : null
        ].filter(Boolean).join("\n"));

}

function crearTarjetaScouter(personaje, autorId, forma = personaje) {
    const embed = embedLectura(personaje, forma)
        .setURL(web + "poder.html")
        .setAuthor({ name: "Scouter · Archivo de fuerza", iconURL: web + "assets/img/poder/scouter-transparent.png" });
    const foto = fotoPublica(forma.photo);
    if (foto) embed.setImage(foto);
    const components = personaje.transformations?.length
        ? [menuFormas(personaje, forma, prefijoMenu + autorId + ":" + personaje.name)]
        : [];
    return { embeds: [embed], components };
}

function resultadoComparacion(personajes, formas) {
    const lecturas = formas.map(valorPoder);
    if (lecturas.includes(null)) return "Falta una lectura de poder para calcular la diferencia.";
    if (lecturas[0] === lecturas[1]) return "Empate de poder · **0** unidades de diferencia.";

    const mayor = lecturas[0] > lecturas[1] ? 0 : 1;
    const menor = 1 - mayor;
    const nombres = personajes.map((p, i) => personajes[0].name === personajes[1].name
        ? `${p.name} (${p === formas[i] ? "base" : formas[i].name})` : p.name);
    const diferencia = formato.format(lecturas[mayor] - lecturas[menor]);
    const ventaja = `**${diferencia}** unidades a favor de **${nombres[mayor]}**.`;
    if (lecturas[menor] === 0) return ventaja;
    const factor = lecturas[mayor] / lecturas[menor];
    const redondeado = Math.round(factor * 100) / 100;
    return ventaja + `\n${nombres[mayor]} tiene **${redondeado === factor ? "" : "≈ "}${formato.format(redondeado)} veces** el poder de ${nombres[menor]}.`;
}

function crearComparacionScouter(personajes, autorId, formas = personajes) {
    const components = [];
    const embeds = personajes.map((personaje, i) => {
        const embed = embedLectura(personaje, formas[i]);
        if (i === 0) embed.setAuthor({ name: "Scouter · Frente a frente", iconURL: web + "assets/img/poder/scouter-transparent.png" });
        else embed.setColor(0x38BDF8);
        const foto = fotoPublica(formas[i].photo);
        if (foto) embed.setThumbnail(foto);
        if (personaje.transformations?.length) {
            components.push(menuFormas(personaje, formas[i], prefijoComparar + autorId + ":" + i, true));
        }
        return embed;
    });
    embeds[1].addFields({ name: "Diferencia de poder", value: resultadoComparacion(personajes, formas) });
    return { embeds, components };
}

function buscarForma(personaje, seleccion) {
    return seleccion === "base" ? personaje : personaje?.transformations?.find(f => f.name === seleccion);
}

async function cambiarComparacion(interaction, autorId, lado) {
    const mensaje = await interaction.fetchReply();
    const catalogo = leerPersonajesPoder();
    const personajes = mensaje.embeds.map(embed => catalogo.find(p => p.name === embed.title));
    const menus = mensaje.components.flatMap(fila => fila.components);
    const formas = personajes.map((personaje, i) => {
        const menu = menus.find(m => m.customId === prefijoComparar + autorId + ":" + i);
        const seleccion = i === lado ? interaction.values[0] : menu?.options.find(o => o.default)?.value ?? "base";
        return buscarForma(personaje, seleccion);
    });
    if (formas.length !== 2 || formas.some(f => !f)) {
        return interaction.followUp({ content: "El archivo de fuerza ha cambiado. Abre una nueva comparación con `-comparar nombre, nombre`.", flags: MessageFlags.Ephemeral });
    }
    return interaction.editReply(crearComparacionScouter(personajes, autorId, formas));
}

async function gestionarMenuScouter(interaction) {
    if (!interaction.isStringSelectMenu()) return;
    if (interaction.customId.startsWith(prefijoComparar)) {
        const [, autorId, lado] = interaction.customId.split(":");
        if (interaction.user.id !== autorId) {
            return interaction.reply({ content: "Abre tu comparación con `-comparar nombre, nombre`.", flags: MessageFlags.Ephemeral });
        }
        // Cada cambio parte del último mensaje editado, incluso con dos clics seguidos.
        const id = interaction.message.id;
        const anterior = ediciones.get(id) || Promise.resolve();
        const edicion = Promise.all([interaction.deferUpdate(), anterior.catch(() => {})])
            .then(() => cambiarComparacion(interaction, autorId, Number(lado)));
        ediciones.set(id, edicion);
        try {
            return await edicion;
        } finally {
            if (ediciones.get(id) === edicion) ediciones.delete(id);
        }
    }
    if (!interaction.customId.startsWith(prefijoMenu)) return;
    const [, autorId, nombre] = interaction.customId.split(":");
    if (interaction.user.id !== autorId) {
        return interaction.reply({ content: `Abre tu propio Scouter con \`-poder ${nombre}\`.`, flags: MessageFlags.Ephemeral });
    }
    const personaje = leerPersonajesPoder().find(p => p.name === nombre);
    const seleccion = interaction.values[0];
    const forma = buscarForma(personaje, seleccion);
    if (!forma) {
        return interaction.reply({ content: "La ficha ha cambiado. Vuelve a abrirla con `-poder nombre`.", flags: MessageFlags.Ephemeral });
    }
    return interaction.update(crearTarjetaScouter(personaje, autorId, forma));
}

module.exports = { leerPersonajesPoder, valorPoder, crearTarjetaScouter, crearComparacionScouter, gestionarMenuScouter };
