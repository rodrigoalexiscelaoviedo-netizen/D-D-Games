// Imagen de cada criatura según su tipo (Open5e/SRD). Fotos en /public/bestiario.
// Créditos: ver public/bestiario/CREDITOS.md

const BY_TYPE: Record<string, string> = {
  dragon: 'dragon',
  undead: 'no-muerto',
  beast: 'bestia',
  fiend: 'demonio',
  elemental: 'elemental',
  giant: 'gigante',
  monstrosity: 'aberracion',
  aberration: 'aberracion',
  construct: 'constructo',
  celestial: 'celestial',
  humanoid: 'humanoide',
  plant: 'planta',
  fey: 'planta',
  ooze: 'constructo',
  swarm: 'bestia',
};

export function creatureImage(type?: string | null): string {
  const key = (type ?? '').toLowerCase();
  const match = Object.keys(BY_TYPE).find((t) => key.includes(t));
  return `/bestiario/${match ? BY_TYPE[match] : 'bestia'}.jpg`;
}

// Mismo criterio que `monsterLook` (world3d/actors.ts): la cara de la lista es la del mundo 3D.
const BY_NAME: [RegExp, string][] = [
  [/rata|roedor|comadreja/, '/monsters/rata.jpg'],
  [/lobo|perro|huargo|chacal|mast[ií]n|hiena|oso|jabal[ií]|le[oó]n|pantera/, '/monsters/lobo.jpg'],
  [/goblin|trasgo/, '/monsters/goblin.jpg'],
  [/kobold|duende|diablillo/, '/monsters/kobold.jpg'],
  [/esqueleto|huesos/, '/monsters/esqueleto.jpg'],
  [/necr[oó]fago|zombi|ghoul|muerto|vampir|momia|espectro|fantasma/, '/monsters/necrofago.jpg'],
  [/armadura|g[oó]lem|aut[oó]mata|guardi[aá]n/, '/monsters/armadura.jpg'],
  [/drag/, '/bestiario/dragon.jpg'],
  [/demonio|diablo/, '/bestiario/demonio.jpg'],
  [/g[aá]rgola/, '/monsters/gargola.jpg'],
  [/capit|jefe|l[ií]der|rhoswen/, '/npcs/rhoswen-garra.jpg'],
  [/orco|ogro|trol|gigante/, '/monsters/orco.jpg'],
  [/cultista|bruj|hechicer|mago|sacerdot/, '/monsters/cultista.jpg'],
];

/** Retrato de un enemigo por su nombre ("Kobold 2" también vale). */
export const monsterPortrait = (name: string): string =>
  BY_NAME.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? '/monsters/bandido.jpg';
