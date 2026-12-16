// Las alineaciones proceden de las supertécnicas compartidas del Centro Inazuma.
// Si las últimas tres cartas completan un trío, prevalece sobre cualquier pareja.
export const COMBINADAS = [
  { name: "Fuego Cruzado Cósmico", members: ["candace-foster", "mavuika-heartless", "norman-heartless"], attack: 4 },
  { name: "Hora Final", members: ["jikan-alonso", "yachiho-azuma", "hikaru-hoshihara"], attack: 4 },
  { name: "Fuego Absoluto", members: ["renzu-ito", "mavuika-heartless"], attack: 2 },
  { name: "Muro Duo-Sen", members: ["lidia-foster", "candace-foster"], guard: 3 },
  { name: "Superrelámpago", members: ["renzu-ito", "pan-walker"], attack: 2 },
  { name: "Kitsunes de Nieve", members: ["riko-wingate", "bronya-wingate"], guard: 3 },
  { name: "Bella y Edward", members: ["shinoa-hiiragi", "yokoya-hitoyoshi"], attack: 2 },
  { name: "Pájaro de Fuego", members: ["rebecca-whitering", "victor-koga"], attack: 2 },
  { name: "Space Invaders", members: ["chiaki-nanami", "miu-iruma"], guard: 3 },
  { name: "Ejecución Sobría", members: ["shiro-harukawa", "lambda-zinaida"], attack: 2 },
  { name: "Rugido Final", members: ["irene-villa", "david-villa"], attack: 2 },
  { name: "Ramen de Metralla", members: ["jikan-alonso", "ryuji-sakamoto"], guard: 3 },
  { name: "Tuya-Mía Doble", members: ["willow-proude", "heaven-heaton"], buff: 2 },
];

export function getCombinada(recentCards = [], cardId) {
  const sequence = [...recentCards, cardId];
  return COMBINADAS.find(({ members }) => {
    const ending = sequence.slice(-members.length);
    return members.every((id) => ending.includes(id));
  });
}

export function combinadaBonus(play) {
  if (play.guard) return `+${play.guard} de defensa`;
  if (play.buff) return `+${play.buff} al próximo ataque`;
  return `+${play.attack} de ataque`;
}
