// "El hierro del cielo": la saga que une las tres aventuras en una sola historia.
// Hilo común: el badajo negro de Valdehierro, la fiebre gris y la Lágrima Estelar son
// fragmentos de la misma estrella. Cada capítulo se juega en una o dos sesiones y se
// guarda al terminar; los interludios recuerdan lo que decidió el grupo.

import { MODULES } from '../modules';
import type { AdventureModule } from '../modules/types';

export interface ChapterRecord {
  slug: string;
  ending: 'victory' | 'defeat' | 'neutral';
  flags: Record<string, boolean>;
}

export interface Story {
  id: string;
  title: string;
  tagline: string;
  /** Explicación para quien nunca jugó. */
  pitch: string;
  cover?: string;
  players: { min: number; max: number };
  /** Duración total estimada. */
  duration: string;
  themes: string[];
  difficulty: 'Para empezar' | 'Media' | 'Exigente';
  /** Héroes sugeridos, en orden de prioridad (ids de premade-heroes). */
  heroes: string[];
  chapters: AdventureModule[];
}

export const SAGA: Story = {
  id: 'hierro-del-cielo',
  title: 'El hierro del cielo',
  tagline: 'Una estrella rota. Tres pedazos. Un hambre que llama.',
  pitch:
    'Unas campanas suenan solas en un pueblo minero. Una fiebre gris vacía una ciudad. Una torre brilla de noche. ' +
    'Parecen tres problemas distintos, pero el mismo metal negro está detrás de todos. Vas a seguir su rastro en tres capítulos, y lo que decidas en uno se recuerda en el siguiente.',
  cover: '/modules/campanas-valdehierro/portada.jpg',
  players: { min: 1, max: 5 },
  duration: '3 a 6 sesiones',
  themes: ['Misterio', 'Mazmorras', 'Decisiones difíciles'],
  difficulty: 'Para empezar',
  heroes: ['lyra', 'brannoc', 'elowen', 'pip', 'sylva'],
  chapters: MODULES,
};

const last = (h: ChapterRecord[], slug: string) => [...h].reverse().find((r) => r.slug === slug);

/** Texto que abre un capítulo: enlaza con lo que pasó antes. */
export function chapterIntro(index: number, history: ChapterRecord[]): { title: string; text: string } {
  const c1 = last(history, 'campanas-valdehierro');
  const c2 = last(history, 'camino-ahorcados');
  if (index === 0) {
    return {
      title: 'Prólogo · La noche de la estrella',
      text:
        'Hace trescientos años cayó una estrella sobre el norte. Los que la vieron contaron que se rompió antes de tocar el suelo, y que los pedazos cantaban.\n\n' +
        'Uno se hundió en un monte, y encima construyeron un pueblo minero. Otro envenenó un manantial, y el manantial se tapó y se olvidó. Del más grande no se supo nada.\n\n' +
        'Esta semana, en el pueblo minero de Valdehierro, unas campanas han empezado a sonar solas.',
    };
  }
  if (index === 1) {
    const won = c1?.ending !== 'defeat';
    return {
      title: 'Polvo negro',
      text:
        (won
          ? 'El badajo negro se deshizo en sus manos, pero no del todo: quedó una esquirla, fría como el primer día. Dunia, la herrera, la puso sobre el yunque y negó con la cabeza. "Esto no ha salido de ninguna mina. Esto ha caído."'
          : 'Las campanas siguen sonando a su espalda. Antes de que el carro doble el monte, Dunia los alcanza corriendo y les pone en la palma una esquirla negra, helada. "La encontré en el yunque robado. No ha salido de ninguna mina. Averigüen de dónde viene y quizá puedan volver a callarlas."') +
        (c1?.flags.aliados_kobold
          ? '\n\nSsnik el Remendador la olió y retrocedió. "Hermana de la que canta. Hay otra en el agua, camino norte. El agua gris. La gente que la bebe tose."'
          : '') +
        '\n\nPor eso, cuando Ilsabet Corvo habla de una fiebre gris que nadie sabe curar, y de un manantial que volvió a brotar al cerrarse la mina del Paso, la esquirla tiembla en su bolsillo.',
    };
  }
  const ally = c2?.flags.pacto_rhoswen;
  return {
    title: 'La tercera voz',
    text:
      (c2?.ending === 'defeat'
        ? 'La medicina no llegó a tiempo para todos. Lo poco que se salvó lo repartieron entre Ilsabet y la gente de la colina, y fue una niña del campamento la que encontró la causa: en el fondo del manantial del Paso brillaba una piedra negra.'
        : 'Con la medicina llegó también la respuesta. En el fondo del manantial del que bebía toda la comarca, los buzos encontraron una piedra negra del tamaño de un puño. La sacaron con tenazas y la fiebre dejó de extenderse esa misma tarde.') +
      (ally
        ? '\n\nRhoswen se la entrega envuelta en su vieja capa de sargento. "En el Paso la llamábamos la Llorona. De noche apunta sola hacia el norte, como una aguja. Hacia la Torre de Oriel."'
        : '\n\nEl Señor de Fuenteclara se la entrega sin querer tocarla. Puesta sobre una mesa, gira sola y apunta siempre al mismo sitio: la Torre de Oriel, donde hace un mes se vio caer una luz.') +
      '\n\nDos pedazos. Los dos señalan al tercero.',
  };
}

/** Cierre de la saga, según las decisiones de los tres capítulos. */
export function sagaEpilogue(history: ChapterRecord[]): { title: string; text: string } {
  const c1 = last(history, 'campanas-valdehierro');
  const c2 = last(history, 'camino-ahorcados');
  const c3 = last(history, 'torre-astronomo');
  const parts: string[] = [];
  if (c3?.ending === 'defeat') {
    parts.push('La Lágrima sigue latiendo en la torre. Tienen dos pedazos y saben dónde está el tercero. Mientras tanto, cada noche, los dos fragmentos giran sobre la mesa y apuntan al norte, pacientes. Ella dice que volverán.');
  } else {
    parts.push(
      c3?.ending === 'victory'
        ? 'Cuando Velkan apaga la Lágrima, los otros dos pedazos se callan a la vez. No había hambre en ellos: había soledad. Tres trozos de la misma estrella, llamándose durante trescientos años.'
        : 'Al romperse la Lágrima, los otros dos pedazos se agrietan en sus manos y se vuelven arena gris. La estrella deja de llamarse a sí misma. El silencio que queda es enorme.',
    );
  }
  parts.push(
    c1?.ending === 'defeat'
      ? 'En Valdehierro, las campanas callan por fin una mañana, sin que nadie las toque. Los que se fueron empiezan a volver.'
      : c1?.flags.aliados_kobold
        ? 'En Valdehierro, kobolds y mineros comparten la mina vieja. Ssnik ha colgado en la entrada una campana nueva, hecha de cazos. Suena fatal. Todos la adoran.'
        : 'En Valdehierro, la tumba de Tobías tiene siempre flores frescas, y las campanas solo suenan cuando alguien tira de la cuerda.',
  );
  parts.push(
    c2?.flags.pacto_rhoswen
      ? 'En el Paso, la mina reabre con Rhoswen al frente. Bran aprende a leer con los libros de Ilsabet, y su hermana corre otra vez.'
      : c2?.flags.rhoswen_derrotada
        ? 'En Fuenteclara nadie habla de Rhoswen. Pero alguien deja cada semana una espada de sargento, limpia, en la puerta de la ciudad.'
        : 'En Fuenteclara el agua vuelve a ser agua. En la colina del Paso no queda nadie, y a veces, de noche, se preguntan adónde fueron.',
  );
  parts.push(
    c3?.flags.lagrima_tocada && c3.ending !== 'defeat'
      ? 'Y uno de ustedes, algunas noches, todavía sueña con mañanas que no han pasado. En la última, había otra estrella cayendo.'
      : 'Esa noche, por primera vez en mucho tiempo, miran el cielo sin miedo. Es solo cielo.',
  );
  return { title: c3?.ending === 'defeat' ? 'La historia no ha terminado' : 'Epílogo · Solo cielo', text: parts.join('\n\n') };
}

/** Pruebas que deciden si una elección sale bien. Si falla, la historia va a la opción `fallback`. */
export interface OptionCheck { skill: string; dc: number; fallback: number; failText: string }
export const OPTION_CHECKS: Record<string, OptionCheck> = {
  'campanas-valdehierro/santuario/0': { skill: 'Persuasión', dc: 13, fallback: 1, failText: 'Ssnik se levanta de un salto. "¡Mentira de cara blanda!" Los kobolds echan mano a las lanzas.' },
  'camino-ahorcados/campamento/0': { skill: 'Persuasión', dc: 12, fallback: 1, failText: 'Ilsabet cierra la caja de golpe. "No. No llega para todos." Rhoswen se pone en pie, despacio.' },
  'camino-ahorcados/puertas/1': { skill: 'Persuasión', dc: 13, fallback: 0, failText: 'El Señor bosteza. "Nos agradecen la medicina, no nuestras decisiones." La audiencia ha terminado.' },
  'torre-astronomo/pie-torre/1': { skill: 'Atletismo', dc: 13, fallback: 0, failText: 'La hiedra quemada cede y caen sobre la hierba, magullados. Solo queda la puerta.' },
  'torre-astronomo/camara/2': { skill: 'Persuasión', dc: 12, fallback: 0, failText: 'Velkan duda, pero la luz late más fuerte y ahoga su voz. La gárgola abre los ojos.' },
};

/** Conversaciones con los personajes de la saga: saludo y preguntas posibles. */
export interface Dialogue { greeting: string; topics: { ask: string; answer: string }[] }
export const DIALOGUES: Record<string, Dialogue> = {
  'Mirela Sanz': {
    greeting: '"Hablan ustedes o hablo yo. Pero rápido: a medianoche vuelve a empezar."',
    topics: [
      { ask: '¿Qué le pasó a Tobías?', answer: '"Subía a tocar vísperas todos los días de su vida. Una tarde no bajó. Encontramos la capilla cerrada por dentro y ni rastro. Y esa misma noche, las campanas."' },
      { ask: '¿Quién roba el bronce?', answer: '"Yo digo que los mineros forasteros. Dunia, la herrera, dice que no: que se lo llevan arrastrando, y que las huellas son pequeñas. Preguntadle, tiene la única copia de la llave del campanario."' },
      { ask: '¿Qué hay debajo de la capilla?', answer: 'Mirela mira la torre antes de contestar. "Muertos de antes del pueblo. Mi abuela decía que la capilla no se construyó para rezar, sino para tapar."' },
    ],
  },
  'Dunia Roca': {
    greeting: '"¡Pasen, pasen! Aquí al menos se está caliente. ¿Los manda Mirela?"',
    topics: [
      { ask: '¿Cómo era Tobías?', answer: '"Bueno. Callado. Las últimas semanas venía sin comer y decía que oía cantar bajo el suelo. Me dejó la llave por si perdía la suya. O por si se perdía él."' },
      { ask: '¿Nos ayudas a entrar en la capilla?', answer: '"El altar se mueve, si saben dónde empujar. Llévense esta palanca. Y si encuentran mi yunque, les hago algo digno."' },
      { ask: '¿Qué metal es el del badajo?', answer: '"Tobías me lo describió: negro, y tan frío que quemaba. Llevo treinta años en esto y no conozco ningún metal así. No de este mundo."' },
    ],
  },
  'Ssnik el Remendador': {
    greeting: '"Cara blanda habla. Ssnik escucha. Si mentira, guardia muerde."',
    topics: [
      { ask: '¿Quién canta abajo?', answer: '"Dios dragón. Perdió escamas, perdió fuego. Queda voz. Cada noche pide campana. Nosotros pequeños, traemos bronce pequeño, mucho."' },
      { ask: '¿Por qué odian al pueblo?', answer: '"No odio. Mina era casa. Vinieron con picos y perros. Abuela de Ssnik murió en nieve. Ahora arriba campanas, abajo nosotros."' },
      { ask: '¿Le has visto comer?', answer: 'Ssnik se rasca el cuello, incómodo. "Come... lo que no debe comer dios. Ssnik no mira. Ssnik tiene hijos."' },
    ],
  },
  'Ilsabet Corvo': {
    greeting: '"Treinta cajas, dos mulas, cuatro días. Lo demás es conversación. ¿Qué necesitan saber?"',
    topics: [
      { ask: '¿Qué es la fiebre gris?', answer: '"Tos seca, piel de ceniza y un frío que no se quita ni junto al fuego. Empezó cuando volvió a brotar el manantial del Paso. Nadie quiere oírlo, porque todos beben de ahí."' },
      { ask: '¿Quién es Rhoswen?', answer: '"Una bandida, según el cartel. Una sargento, según los que sirvieron con ella. A mí me ha robado dos carros y no ha herido a nadie. Saquen sus cuentas."' },
      { ask: '¿Por qué lo haces?', answer: 'Ilsabet se limpia la tinta de los dedos. "Porque sé contar. Doscientos es más que cuarenta."' },
    ],
  },
  Bran: {
    greeting: '"Si me van a pegar, peguen ya. Si no, denme agua."',
    topics: [
      { ask: '¿Cuántos son?', answer: '"¿Con armas? Diez, contando a los que no saben usarlas. ¿Sin armas? Cincuenta. Y la mitad tose."' },
      { ask: '¿Dónde está el campamento?', answer: '"En la colina, detrás del bosque. Si van con las espadas fuera, ella saldrá sola a recibirlos. Siempre sale sola."' },
      { ask: '¿Y tu hermana?', answer: 'Se le quiebra la voz. "Se llama Nela. Tiene siete años. Dice que oye cantar al agua."' },
    ],
  },
  'Rhoswen Garra': {
    greeting: '"Siéntense. El suelo está seco, que ya es más de lo que nos dejó el Señor."',
    topics: [
      { ask: '¿Por qué desertaste?', answer: '"Me ordenaron echar a sesenta familias en enero. Las eché. Y luego me fui con ellas. Llámenlo como quieran."' },
      { ask: '¿Qué pasó con la mina?', answer: '"Dimos con una veta negra que helaba los picos. Los hombres empezaron a hablar en sueños, todos lo mismo. La cerraron. Y el agua que bajaba por allí empezó a salir gris."' },
      { ask: '¿Qué aceptarías?', answer: '"La mitad de la corteza. Y que alguien con botas limpias le cuente al Señor lo que han visto."' },
    ],
  },
  'Señor Aldric de Fuenteclara': {
    greeting: '"Nos complace recibirlos. Hablen con brevedad: nos espera el contable."',
    topics: [
      { ask: '¿Por qué cerraste la mina?', answer: '"Nuestros hombres enloquecían y la mina no rendía. Dos buenas razones para un solo sello."' },
      { ask: 'La gente del Paso se muere', answer: 'El Señor aparta la vista. "No teníamos ese dato. No... no en esos términos."' },
      { ask: '¿Qué sabes de la Torre de Oriel?', answer: '"Que le pagamos a un astrónomo para que mirase el cielo, y que el cielo le ha caído encima."' },
    ],
  },
  'Velkan Oriel': {
    greeting: 'La voz sale del tubo de latón, muy cerca. "Los oigo respirar. Son varios. Ella no me había dicho cuántos."',
    topics: [
      { ask: '¿Quién es "ella"?', answer: '"La Lágrima. La hermana mayor. Llora por las otras dos, las que se le perdieron al caer. Ustedes... ustedes huelen a ellas."' },
      { ask: '¿Qué les pasó a tus aprendices?', answer: 'Silencio largo. "Trabajan. Los oigo trabajar. Siguen trabajando, ¿verdad?"' },
      { ask: '¿Podemos entrar sin luchar?', answer: '"Los guardianes no me obedecen a mí. Pero la hiedra llega hasta la ventana del observatorio, y ellos no saben trepar."' },
    ],
  },
};

/** Conversación genérica para personajes de aventuras propias. */
export const genericDialogue = (role: string, voice: string): Dialogue => ({
  greeting: `${role}. ${voice}`,
  topics: [],
});
