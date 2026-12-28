import type { Locale } from './i18n';

/**
 * Ready-made challenges for the problems small and medium companies bring up most. A template fills the form; everything
 * stays editable. Weeks and hours stay under the fair-work limit, so they also work without compensation.
 */
export interface ChallengeTemplate {
  id: 'sales' | 'process' | 'customers' | 'content' | 'inventory' | 'automation';
  tags: string[];
  competencies: [slug: string, level: number][];
  weeks: number;
  hours: number;
  participants: number;
  /** The week each deliverable is due. */
  due: number[];
  text: Record<Locale, { name: string; hint: string; title: string; problem: string; objective: string; description: string; conditions: string; deliverables: { title: string; description: string }[] }>;
}

const WEEKLY = { es: 'Una reunión semanal de 30 minutos con tu supervisor, por videollamada. El resto del trabajo es a tu ritmo.', en: 'A 30-minute weekly video call with your supervisor. The rest of the work is at your own pace.' };

export const CHALLENGE_TEMPLATES: readonly ChallengeTemplate[] = [
  {
    id: 'sales', tags: ['data', 'strategy'], competencies: [['data-analysis', 3], ['business-intelligence', 3], ['communication', 3]], weeks: 6, hours: 40, participants: 2, due: [2, 4, 6],
    text: {
      es: {
        name: 'Tablero de ventas', hint: 'Ver en una pantalla qué se vende, cuándo y a quién', title: 'Tablero de ventas para decidir más rápido',
        problem: 'Las ventas están en varios archivos y armar el reporte del mes toma horas. Cuando el dato llega, ya es tarde para reaccionar.',
        objective: 'Tener un tablero que se actualice con un archivo y muestre ventas por producto, cliente y semana.',
        description: 'Vas a conocer cómo se registran las ventas, ordenar los datos y construir un tablero que el equipo pueda usar sin ayuda.',
        conditions: WEEKLY.es,
        deliverables: [{ title: 'Datos ordenados', description: 'Un solo archivo limpio, con las reglas para mantenerlo.' }, { title: 'Tablero funcionando', description: 'Con los indicadores que eligió la empresa.' }, { title: 'Guía de uso', description: 'Cómo actualizarlo y leerlo, en dos páginas.' }],
      },
      en: {
        name: 'Sales dashboard', hint: 'See on one screen what sells, when and to whom', title: 'A sales dashboard for faster decisions',
        problem: 'Sales are spread over several files and the monthly report takes hours. By the time the number arrives, it is too late to react.',
        objective: 'Have a dashboard that updates from one file and shows sales by product, customer and week.',
        description: 'You will learn how sales are recorded, put the data in order and build a dashboard the team can use without help.',
        conditions: WEEKLY.en,
        deliverables: [{ title: 'Clean data', description: 'One tidy file, with the rules to keep it that way.' }, { title: 'Working dashboard', description: 'With the indicators the company chose.' }, { title: 'User guide', description: 'How to update it and read it, in two pages.' }],
      },
    },
  },
  {
    id: 'process', tags: ['operations'], competencies: [['process-mapping', 3], ['problem-solving', 3], ['communication', 3]], weeks: 6, hours: 45, participants: 2, due: [2, 4, 6],
    text: {
      es: {
        name: 'Mejorar un proceso', hint: 'Encontrar dónde se atora el trabajo y proponer cómo destrabarlo', title: 'Mejora de un proceso que se atora',
        problem: 'Un proceso importante tarda más de lo que debería y cada quien lo hace distinto. Nadie sabe bien en qué paso se pierde el tiempo.',
        objective: 'Saber en qué pasos se pierde tiempo y probar al menos una mejora con resultados medidos.',
        description: 'Vas a hablar con quienes hacen el proceso, dibujarlo paso a paso, medirlo y proponer cambios que se puedan probar en pocas semanas.',
        conditions: WEEKLY.es,
        deliverables: [{ title: 'Mapa del proceso actual', description: 'Pasos, tiempos y responsables.' }, { title: 'Propuesta de mejora', description: 'Qué cambiar, por qué y qué se necesita.' }, { title: 'Resultado de la prueba', description: 'Qué cambió, con números de antes y después.' }],
      },
      en: {
        name: 'Improve a process', hint: 'Find where work gets stuck and propose how to free it', title: 'Improving a process that gets stuck',
        problem: 'An important process takes longer than it should and everyone does it differently. Nobody knows which step wastes the time.',
        objective: 'Know which steps waste time and try at least one improvement with measured results.',
        description: 'You will talk to the people who run the process, draw it step by step, measure it and propose changes that can be tried in a few weeks.',
        conditions: WEEKLY.en,
        deliverables: [{ title: 'Map of the current process', description: 'Steps, times and owners.' }, { title: 'Improvement proposal', description: 'What to change, why and what it takes.' }, { title: 'Result of the trial', description: 'What changed, with before and after numbers.' }],
      },
    },
  },
  {
    id: 'customers', tags: ['marketing', 'strategy'], competencies: [['market-research', 3], ['data-analysis', 3], ['communication', 3]], weeks: 5, hours: 35, participants: 2, due: [1, 3, 5],
    text: {
      es: {
        name: 'Escuchar a los clientes', hint: 'Saber por qué compran, por qué se van y qué esperan', title: 'Qué piensan de verdad nuestros clientes',
        problem: 'La empresa supone lo que quieren sus clientes, pero no se los ha preguntado. No sabe por qué algunos dejaron de comprar.',
        objective: 'Escuchar al menos a 30 clientes y entregar tres acciones concretas para que regresen o compren más.',
        description: 'Vas a preparar una encuesta corta, entrevistar a clientes y convertir sus respuestas en recomendaciones claras.',
        conditions: WEEKLY.es,
        deliverables: [{ title: 'Encuesta y guía de entrevista', description: 'Cortas y revisadas con la empresa.' }, { title: 'Respuestas ordenadas', description: 'Con los temas que más se repiten.' }, { title: 'Tres acciones recomendadas', description: 'Cada una con su porqué y su primer paso.' }],
      },
      en: {
        name: 'Listen to customers', hint: 'Know why they buy, why they leave and what they expect', title: 'What our customers really think',
        problem: 'The company assumes what its customers want but has not asked them. It does not know why some stopped buying.',
        objective: 'Listen to at least 30 customers and deliver three concrete actions so that they come back or buy more.',
        description: 'You will prepare a short survey, interview customers and turn their answers into clear recommendations.',
        conditions: WEEKLY.en,
        deliverables: [{ title: 'Survey and interview guide', description: 'Short, and reviewed with the company.' }, { title: 'Organized answers', description: 'With the topics that come up most.' }, { title: 'Three recommended actions', description: 'Each with its reason and its first step.' }],
      },
    },
  },
  {
    id: 'content', tags: ['marketing', 'design'], competencies: [['digital-marketing', 3], ['communication', 3], ['critical-thinking', 3]], weeks: 6, hours: 40, participants: 2, due: [2, 4, 6],
    text: {
      es: {
        name: 'Redes y contenido', hint: 'Publicar con un plan y saber qué funciona', title: 'Plan de contenido para redes sociales',
        problem: 'Las redes de la empresa se actualizan cuando alguien se acuerda. No hay un plan ni se sabe qué publicaciones traen clientes.',
        objective: 'Publicar cuatro semanas con un plan y saber qué tipo de contenido trae más contactos.',
        description: 'Vas a revisar lo publicado, definir temas y calendario con la empresa, producir el contenido y medir qué funcionó.',
        conditions: WEEKLY.es,
        deliverables: [{ title: 'Calendario de cuatro semanas', description: 'Temas, formatos y fechas.' }, { title: 'Contenido publicado', description: 'Textos, imágenes o videos aprobados por la empresa.' }, { title: 'Reporte de resultados', description: 'Qué funcionó y qué conviene repetir.' }],
      },
      en: {
        name: 'Social media and content', hint: 'Post with a plan and know what works', title: 'A content plan for social media',
        problem: 'The company posts when somebody remembers. There is no plan and nobody knows which posts bring customers.',
        objective: 'Post for four weeks with a plan and know which kind of content brings more contacts.',
        description: 'You will review past posts, define topics and a calendar with the company, produce the content and measure what worked.',
        conditions: WEEKLY.en,
        deliverables: [{ title: 'Four-week calendar', description: 'Topics, formats and dates.' }, { title: 'Published content', description: 'Texts, images or videos approved by the company.' }, { title: 'Results report', description: 'What worked and what is worth repeating.' }],
      },
    },
  },
  {
    id: 'inventory', tags: ['logistics', 'operations'], competencies: [['supply-chain', 3], ['data-analysis', 3], ['problem-solving', 3]], weeks: 6, hours: 45, participants: 2, due: [2, 4, 6],
    text: {
      es: {
        name: 'Ordenar el inventario', hint: 'Que lo que dice el sistema sea lo que hay en el almacén', title: 'Inventario que coincide con la realidad',
        problem: 'Lo que dice el registro no coincide con lo que hay en el almacén. A veces falta producto y otras se compra de más.',
        objective: 'Tener un control de entradas y salidas que coincida con el conteo físico y avise cuándo volver a comprar.',
        description: 'Vas a contar, clasificar los productos y diseñar un registro sencillo con mínimos y máximos que el almacén pueda llevar.',
        conditions: 'Una visita semanal al almacén y una reunión de 30 minutos con tu supervisor.',
        deliverables: [{ title: 'Conteo y clasificación', description: 'Qué hay, cuánto vale y qué se mueve más.' }, { title: 'Registro de entradas y salidas', description: 'Probado durante dos semanas.' }, { title: 'Mínimos y máximos', description: 'Cuándo volver a comprar cada producto.' }],
      },
      en: {
        name: 'Put inventory in order', hint: 'Make the records match what is in the warehouse', title: 'Inventory that matches reality',
        problem: 'The records do not match what is in the warehouse. Sometimes product runs out and other times too much is bought.',
        objective: 'Have a log of ins and outs that matches the physical count and tells when to buy again.',
        description: 'You will count, classify the products and design a simple log with minimums and maximums the warehouse can keep up.',
        conditions: 'A weekly visit to the warehouse and a 30-minute meeting with your supervisor.',
        deliverables: [{ title: 'Count and classification', description: 'What there is, what it is worth and what moves most.' }, { title: 'Log of ins and outs', description: 'Tried for two weeks.' }, { title: 'Minimums and maximums', description: 'When to buy each product again.' }],
      },
    },
  },
  {
    id: 'automation', tags: ['software', 'ai'], competencies: [['process-automation', 3], ['problem-solving', 3], ['communication', 3]], weeks: 8, hours: 55, participants: 2, due: [2, 6, 8],
    text: {
      es: {
        name: 'Automatizar una tarea', hint: 'Dejar de hacer a mano lo que se repite cada semana', title: 'Automatizar una tarea que se repite',
        problem: 'Alguien del equipo repite la misma tarea cada semana: copiar datos, armar un reporte o mandar los mismos correos.',
        objective: 'Que esa tarea se haga sola, o con un clic, y medir cuántas horas al mes se recuperan.',
        description: 'Vas a observar cómo se hace la tarea, elegir una herramienta adecuada y construir una automatización que el equipo pueda mantener.',
        conditions: WEEKLY.es,
        deliverables: [{ title: 'Diagnóstico de la tarea', description: 'Pasos, tiempo que toma y casos especiales.' }, { title: 'Automatización funcionando', description: 'Probada con datos reales.' }, { title: 'Guía y ahorro medido', description: 'Cómo usarla y cuántas horas se recuperaron.' }],
      },
      en: {
        name: 'Automate a task', hint: 'Stop doing by hand what repeats every week', title: 'Automating a task that repeats',
        problem: 'Somebody on the team repeats the same task every week: copying data, building a report or sending the same e-mails.',
        objective: 'Have that task done by itself, or with one click, and measure how many hours a month are recovered.',
        description: 'You will watch how the task is done, choose the right tool and build an automation the team can maintain.',
        conditions: WEEKLY.en,
        deliverables: [{ title: 'Diagnosis of the task', description: 'Steps, time it takes and special cases.' }, { title: 'Working automation', description: 'Tried with real data.' }, { title: 'Guide and measured savings', description: 'How to use it and how many hours were recovered.' }],
      },
    },
  },
];

/** `iso` (YYYY-MM-DD) plus some days. */
export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** A Monday about three weeks ahead: time enough for students to apply. */
export function suggestedStart(today: string) {
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, 21 + ((8 - day) % 7));
}
/** The Friday that ends a challenge of so many weeks. */
export const endOf = (start: string, weeks: number) => addDays(start, weeks * 7 - 3);
