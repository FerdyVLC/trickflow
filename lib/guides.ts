// Guías de la sección Recursos. Nombran los botones y pestañas tal como salen en la app:
// si cambia un texto de la interfaz, hay que cambiarlo también aquí (tests/guides.test.ts avisa).
import type { IconName } from '@/components/icons';

/** En los textos, **así** es un botón o pestaña de la app y [así](/ruta) un enlace. */
export interface Step { who?: string; text: string }
export interface Section { title: string; intro?: string; steps?: Step[]; points?: string[]; table?: { head: string[]; rows: string[][] }; note?: string }
export interface Guide { slug: string; title: string; sub: string; icon: IconName; group: 'organiza' | 'juzga'; sections: Section[]; next: string[] }

export const GROUPS: [Guide['group'], string][] = [['organiza', 'Si organizas la competición'], ['juzga', 'Si juzgas']];

const s = (text: string): Step => ({ text });
const w = (who: string, text: string): Step => ({ who, text });
const DIR = 'Director', J1 = 'Juez 1', J2 = 'Juez 2', ALL = 'Jueces';

export const GUIDES: Guide[] = [
  {
    slug: 'ensayo', title: 'Ensayar antes de una competición', icon: 'play', group: 'organiza',
    sub: 'Una prueba completa con tres móviles y cuatro riders inventados, sin que la vea nadie de fuera.',
    sections: [
      {
        title: 'Qué necesitas',
        points: [
          'Tres personas con su móvil: una hace de director y dos hacen de jueces.',
          'Una cuenta distinta para cada persona. Con la misma cuenta en dos móviles, la app los toma por el mismo juez.',
          'Un ordenador o una tele, si quieres probar también la pizarra.',
        ],
        note: 'Cread las cuentas el día antes. Al registrarse puede llegar un email que hay que abrir para confirmar la cuenta.',
      },
      {
        title: '1. Prepara el evento',
        intro: 'Todo esto lo hace el director en su móvil.',
        steps: [
          s('Entra en [Nuevo evento](/nuevo). Ponle de nombre «Ensayo», deja la fecha de hoy, elige la nota de **0 a 100** y pulsa **Crear evento**.'),
          s('En **Gestión**, abre la pestaña **Datos**, desactiva **Evento público** y pulsa **Guardar cambios**. Hazlo lo primero: los eventos nacen públicos y salen en la portada.'),
          s('En la pestaña **Categorías**, pulsa **Categoría**. Llámala «Prueba» y elige el formato **Park / Vert / Bowl**.'),
          s('En **Runs** pon 2, en **Runs que cuentan** deja 1 y en **Duración run (segundos)** pon 45.'),
          s('Pulsa **Añadir ronda previa**. Se crea la Semifinal: en **Pasan** pon 2. Después, pulsa **Guardar categoría**.'),
          s('En la pestaña **Riders** de la categoría, añade a Ana, Bruno, Carla y Dani, en ese orden.'),
          s('En la pestaña **Sorteo**, pulsa **Generar sorteo (orden de inscripción)**.'),
        ],
      },
      {
        title: '2. Entrad los tres',
        steps: [
          w(DIR, 'En **Gestión**, pestaña **Jueces**, invita a los dos jueces con su nombre y el email de su cuenta. Elige **Juez del panel**.'),
          w(DIR, 'En la pestaña **General**, abre **Enlace para el público**, pulsa **Copiar el enlace para los jueces** y mándaselo.'),
          w(ALL, 'Abrid el enlace y entrad con vuestro email. Debe salir «Esperando a que empiece una serie».'),
          w(DIR, 'Abre la pestaña **Juez** del menú. Desde ahí llevarás las series y el cronómetro.'),
        ],
      },
      {
        title: '3. Juzgad la Semifinal',
        steps: [
          w(DIR, 'Pulsa **Iniciar serie**. A los jueces les aparecen los cuatro riders sin recargar nada.'),
          w(DIR, 'Pulsa **Empezar run** con el primer rider. Todos veis la misma cuenta atrás.'),
          w(ALL, 'Tocad **R1** o **R2** de cada rider, escribid la nota de la tabla y pulsad **Enviar nota**.'),
          w(J1, 'Equivócate a propósito en una nota. Vuelve a tocarla y corrígela.'),
          w(J2, 'Bloquea el móvil un minuto y vuelve a la app. Tus notas tienen que seguir ahí.'),
          w(DIR, 'Cuando los dos jueces tengan 8 de 8 notas enviadas, pulsa **Finalizar serie**.'),
        ],
        table: {
          head: ['Rider', 'Run', 'Juez 1', 'Juez 2', 'Media'],
          rows: [['Ana', '1', '80', '84', '82'], ['Ana', '2', '70', '72', '71'], ['Bruno', '1', '75', '77', '76'], ['Bruno', '2', '60', '64', '62'],
            ['Carla', '1', '74', '78', '76'], ['Carla', '2', '62', '62', '62'], ['Dani', '1', '60', '62', '61'], ['Dani', '2', '65', '67', '66']],
        },
        note: 'Tiene que quedar Ana primera con 82, Bruno y Carla empatados con 76 y Dani cuarto con 66. El empate está puesto a propósito.',
      },
      {
        title: '4. Pasad a la Final',
        steps: [
          w(DIR, 'Abre la categoría, pestaña **Sorteo**. Verás «Empate en el corte»: elige a Bruno y pulsa **Generar Final**.'),
          w(DIR, 'Vuelve a **Juez** e inicia la serie de la Final.'),
          w(ALL, 'Poned las notas de la segunda tabla.'),
          w(DIR, 'En la segunda run de Ana, pulsa **DNS**, que significa que no salió. Esa casilla se bloquea en los móviles de los jueces.'),
          w(DIR, 'Pulsa **Finalizar serie**.'),
        ],
        table: { head: ['Rider', 'Run', 'Juez 1', 'Juez 2', 'Media'], rows: [['Bruno', '1', '85', '87', '86'], ['Bruno', '2', '70', '74', '72'], ['Ana', '1', '78', '80', '79'], ['Ana', '2', 'DNS', 'DNS', 'No cuenta']] },
      },
      {
        title: '5. Publica y comprueba',
        steps: [
          w(DIR, 'En la pestaña **Resultado** de la categoría, comprueba el orden: Bruno con 86, Ana con 79, Carla con 76 y Dani con 66.'),
          w(DIR, 'En **Gestión**, pestaña **General**, pulsa **Publicar resultados**.'),
          w(DIR, 'Si algo no ha salido como dice esta guía, apunta en qué paso y en qué móvil.'),
        ],
      },
      {
        title: 'Si quieres probar más',
        points: [
          'La pizarra: abre **Gestión** y **Pizarra** en un ordenador con la cuenta del director, con una serie en marcha.',
          'Sin cobertura: pon un móvil en modo avión. Pon una nota: la casilla sale con el borde verde y un aviso dice que está guardada en el móvil. Cierra la app y ábrela otra vez sin quitar el modo avión: el evento y tu nota siguen ahí. Al quitarlo, la nota se envía sola.',
          'El enlace del público no funciona mientras el evento sea privado. Para probarlo tendrías que hacerlo público un momento, y saldría en la portada.',
        ],
      },
      {
        title: 'Al terminar',
        steps: [s('En **Gestión**, pestaña **Datos**, pulsa **Eliminar evento**. Se borran también los cuatro riders inventados y no queda rastro en tu lista de Riders. No se puede deshacer, así que comprueba que estás en «Ensayo».')],
      },
    ],
    next: ['crear', 'juez', 'problemas'],
  },
  {
    slug: 'crear', title: 'Crear una competición', icon: 'plus', group: 'organiza',
    sub: 'De cero a tenerlo todo listo: categorías, jueces, riders, sorteo y horario.',
    sections: [
      {
        title: '1. Crea el evento',
        steps: [
          s('Entra en [Nuevo evento](/nuevo) y pon nombre, disciplina, fecha, hora de inicio y lugar.'),
          s('Elige la nota máxima, **0 a 10** o **0 a 100**, y pulsa **Crear evento**. Llegas a **Gestión**, desde donde se prepara todo.'),
        ],
        note: 'El evento nace público y sale en la portada. Si aún no quieres enseñarlo, desactiva «Evento público» en la pestaña Datos.',
      },
      {
        title: '2. Decide cómo se evalúa',
        intro: 'En Gestión, pestaña Datos, apartado Evaluación. Pulsa «Guardar cambios» al terminar.',
        points: [
          '**Jueces necesarios:** vacío, cada nota espera a todos los jueces. Si pones 3 y sois 4, cuenta en cuanto puntúan 3.',
          '**Excluir la nota más alta y la más baja:** solo actúa con 4 jueces o más.',
          '**Aprobar cada nota:** el juez principal da el visto bueno, y hasta entonces no cuenta ni la ve el público. Decídelo antes de empezar, porque al activarlo las notas ya puestas también quedan pendientes.',
          '**Ocultar los nombres:** los jueces ven «Rider 1», «Rider 2».',
        ],
      },
      {
        title: '3. Crea las categorías',
        intro: 'En Gestión, pestaña Categorías, pulsa «Categoría». El formato es un punto de partida y puedes cambiar todos los números.',
        table: { head: ['Formato', 'Runs', 'Trucos'], rows: [['Street', '2, cuenta 1', '3, cuenta 1'], ['Park / Vert / Bowl', '3, cuenta 1', 'Ninguno'], ['Best trick', 'Ninguna', '5, cuentan 2'], ['Jam', '1, cuenta 1', 'Ninguno']] },
        steps: [
          s('Pon el nombre, elige el formato y ajusta la duración de la serie. Con **Duración run (segundos)** tendrás cuenta atrás.'),
          s('Empiezas con una sola ronda, la Final. Con **Añadir ronda previa** creas semifinales o clasificatorias. En **Pasan** dices cuántos riders siguen.'),
          s('Pulsa **Guardar categoría**.'),
        ],
      },
      {
        title: '4. Invita a los jueces',
        steps: [
          s('En **Gestión**, pestaña **Jueces**, escribe nombre y email de cada uno, y elige su papel.'),
          s('Al pulsar **Invitar** les llega un email con el enlace. Quien no tiene cuenta sale en **Invitados sin cuenta**: ahí ves si el email ha salido y puedes **Reenviar**. Si prefieres mandarlo tú, está en la pestaña **General**, en **Enlace para el público**, con **Copiar el enlace para los jueces**.'),
          s('Tienen que entrar con el mismo email que has puesto. Pídeles que lo hagan días antes.'),
        ],
        table: { head: ['Papel', 'Qué hace'], rows: [['Juez del panel', 'Pone notas, y son las que hacen la media.'], ['Juez principal', 'Inicia y cierra series, lleva el cronómetro y corrige o aprueba notas. No puntúa.'], ['Director', 'Lo configura todo y también puede hacer de juez principal.']] },
      },
      {
        title: '5. Apunta a los riders',
        points: [
          '**A mano:** en la pestaña **Riders** de cada categoría, de uno en uno o con **Pegar una lista de riders**.',
          '**Inscripción online:** en **Gestión**, abre **Inscripciones** y después **Ajustes**. Eliges plazos, edades, plazas y si confirmas tú cada una. La app no cobra: el pago se marca a mano. Quien se inscribe recibe un email con su enlace, y otro si consigue plaza después.',
          'Si varias categorías compiten juntas, usa una sola y pon a cada rider su subcategoría. Comparten series y cada una tiene su resultado.',
        ],
      },
      {
        title: '6. Haz el sorteo y revisa el horario',
        steps: [
          s('Cuando el formato esté cerrado y los riders apuntados, abre la pestaña **Sorteo** de cada categoría.'),
          s('**Generar sorteo (orden de inscripción)** trata a los primeros de la lista como cabezas de serie. **Sorteo aleatorio** los mezcla.'),
          s('En **Gestión**, abre **Cronograma**. Las horas se calculan solas, y con **Editar cronograma** cambias el orden, fijas horas o añades pausas, días y pistas.'),
        ],
        note: 'Con el sorteo hecho, la inscripción online de esa categoría se cierra. Los cambios de última hora se hacen serie a serie.',
      },
      {
        title: '7. Ligas y campeonatos oficiales',
        intro: 'Solo si los necesitas, en Gestión, pestaña Ranking.',
        points: ['Marca en qué ligas tuyas suma el evento. Las ligas se crean en [Ligas](/rankings).', 'Si es un campeonato oficial, activa los dos rankings: el de la competición, con todos, y el oficial, solo con riders con DNI español.'],
      },
    ],
    next: ['ensayo', 'dia'],
  },
  {
    slug: 'dia', title: 'El día de la competición', icon: 'calendar', group: 'organiza',
    sub: 'Qué hacer antes de abrir, entre rondas y al cerrar los resultados.',
    sections: [
      {
        title: 'Antes de empezar',
        steps: [
          s('Mira los avisos amarillos de **Gestión**. Te dicen qué falta: jueces sin registrar, categorías sin sorteo o riders sin serie.'),
          s('Comprueba que cada juez abre su enlace y ve «Esperando a que empiece una serie».'),
          s('Abre **Pizarra** en el ordenador conectado a la pantalla y pulsa **Pantalla completa**.'),
          s('En **Enlace para el público** tienes el código QR para que la gente siga la competición desde su móvil, sin cuenta.'),
          s('Lleva las hojas de jueces en papel por si se queda un móvil sin batería o sin conexión mucho rato: **Gestión**, **Imprimir y exportar**, **Hojas de jueces**.'),
        ],
      },
      {
        title: 'Cambios de última hora',
        points: [
          '**Un rider no se presenta:** márcalo como DNS en la pestaña **Juez**. No hace falta rehacer el sorteo.',
          '**Llega un rider nuevo:** apúntalo en **Riders**, abre su serie, pulsa **Cambiar riders** y añádelo.',
          '**Falta un juez:** quítalo en **Gestión**, pestaña **Jueces**, antes de empezar. Si ya ha puntuado, no lo quites, porque sus notas dejarían de contar: baja el número de jueces necesarios en la pestaña **Datos**.',
          '**Vais con retraso:** el cronograma se ajusta solo con la hora real de cada serie.',
        ],
      },
      {
        title: 'Pasar de ronda',
        steps: [
          s('Cuando terminen todas las series de una ronda, abre la categoría, pestaña **Sorteo**.'),
          s('Si hay un empate en el corte, elige quién pasa o clasifica a todos los empatados.'),
          s('Pulsa el botón **Generar** con el nombre de la ronda siguiente. Las series nuevas aparecen solas en los móviles de los jueces cuando se inician.'),
        ],
      },
      {
        title: 'Cerrar la competición',
        steps: [
          s('Revisa la pestaña **Resultado** de cada categoría.'),
          s('En **Gestión**, pestaña **General**, pulsa **Publicar resultados**. Desde ese momento cuentan para las ligas y salen en la ficha de cada rider.'),
          s('Si corriges una nota después, verás un aviso para publicarlos otra vez.'),
          s('En **Imprimir y exportar** los puedes guardar en PDF o descargar para Excel.'),
        ],
      },
    ],
    next: ['juez-principal', 'problemas'],
  },
  {
    slug: 'juez', title: 'Puntuar como juez', icon: 'judge', group: 'juzga',
    sub: 'Cómo entrar con tu móvil, poner notas y corregirlas.',
    sections: [
      {
        title: 'Antes del evento',
        steps: [
          s('Abre el enlace del email de invitación, o el que te pase la organización, y entra con el email con el que te han invitado.'),
          s('Si no tienes cuenta, pulsa **Crear cuenta** con ese mismo email. Puede llegarte un mensaje para confirmarla.'),
          s('Tiene que salir «Esperando a que empiece una serie». Si pone que no estás en el panel, avisa al director.'),
          s('Lleva el móvil cargado. En [Cuenta](/cuenta) tienes cómo añadir TrickFlow a la pantalla de inicio.'),
        ],
      },
      {
        title: 'Poner notas',
        steps: [
          s('Cuando el juez principal inicia la serie, los riders aparecen solos, en orden de salida.'),
          s('Arriba ves quién está en pista y su tiempo. Su tarjeta sale recuadrada.'),
          s('Toca la casilla de su run o truco. **R1** es la primera run y **T1** el primer truco.'),
          s('Escribe la nota, con un decimal si quieres, y pulsa **Enviar nota**. La casilla se pone verde.'),
          s('La barra de arriba te dice cuántas notas llevas. Antes de que acabe la serie, tienen que estar todas.'),
        ],
      },
      {
        title: 'Corregir una nota',
        points: [
          'Toca la casilla otra vez y envía la nota nueva, o pulsa **Borrar mi nota**.',
          'Si la casilla tiene ✓, el juez principal ya la ha aprobado y tiene que cambiarla desde su pantalla.',
          'Con la serie finalizada ya no puedes cambiar nada: solo puede el juez principal.',
          'Una casilla con **DNS** es de un rider que no salió. No hay que puntuarla.',
        ],
      },
      {
        title: 'Cómo cuenta tu nota',
        points: ['La nota de cada run o truco es la media de los jueces.', 'Normalmente no cuenta hasta que han puntuado todos, así que si te falta una, paras el resultado.', 'Solo suman las mejores runs y trucos, según el formato que ves bajo el nombre de la categoría.'],
      },
    ],
    next: ['juez-principal', 'problemas'],
  },
  {
    slug: 'juez-principal', title: 'Llevar las series como juez principal', icon: 'clock', group: 'juzga',
    sub: 'Iniciar y cerrar series, cronómetro, aprobar notas y marcar quién no sale.',
    sections: [
      {
        title: 'Tu pantalla',
        intro: 'Está en la pestaña «Juez» del evento. Con cuenta de juez principal o de director ves las notas de todos los jueces, y no pones notas propias.',
      },
      {
        title: 'Cada serie, paso a paso',
        steps: [
          s('Elige la serie en el desplegable. La app te propone la que toca.'),
          s('Pulsa **Iniciar serie**. Hasta entonces los jueces no pueden puntuar.'),
          s('Pulsa **Empezar run**. Tras cada run, la app te propone el rider siguiente. Puedes **Pausar**, **Seguir** o **Reiniciar** el tiempo.'),
          s('Si la categoría no tiene duración de run, el botón se llama **Poner en pista** y no hay cuenta atrás.'),
          s('Comprueba que no quedan casillas vacías y pulsa **Finalizar serie**.'),
        ],
        note: 'Si la cierras antes de tiempo, pulsa «Reabrir serie». No se pierde ninguna nota.',
      },
      {
        title: 'Revisar las notas',
        points: [
          'La app te avisa si falta un juez o si hay mucha diferencia entre las notas.',
          'Toca la nota de cualquier juez para corregirla o para poner la que falta.',
          'Si el evento exige aprobación, pulsa **Aprobar** en cada nota o **Aprobar todas las completas**. Hasta entonces no cuentan.',
        ],
      },
      {
        title: 'Si un rider no sale o no termina',
        table: { head: ['Qué marcar', 'Cuándo'], rows: [['Botón DNS de una run', 'Se salta solo esa run. Las demás le cuentan.'], ['DNS junto a su nombre', 'No sale en toda la serie.'], ['DNF', 'No termina, por ejemplo por una lesión.'], ['DSQ', 'Descalificado.']] },
        note: 'DNS, DNF y DSQ junto al nombre dejan al rider sin puesto en esa serie. Para deshacerlo, vuelve a elegir «Compite».',
      },
    ],
    next: ['juez', 'problemas'],
  },
  {
    slug: 'problemas', title: 'Si algo no funciona', icon: 'alert', group: 'juzga',
    sub: 'Lo que suele pasar en pista y cómo resolverlo, tanto si juzgas como si organizas.',
    sections: [
      { title: 'Un juez ve «No estás en el panel de este evento»', points: ['Ha entrado con un email distinto al de la invitación. El director puede invitar al email que sale en esa pantalla, desde **Gestión**, pestaña **Jueces**.'] },
      { title: 'Un juez no ve ninguna serie', points: ['Es lo normal hasta que el juez principal pulsa **Iniciar serie**.', 'Si ya está iniciada, que cierre la app y la vuelva a abrir.'] },
      { title: 'A alguien no le llega la invitación o la confirmación de su inscripción', points: ['Que mire en la carpeta de correo no deseado.', 'Comprueba que la dirección está bien escrita. En **Gestión** ves si el email ha salido: los de los jueces en la pestaña **Jueces** y los de los riders en **Inscripciones**, al abrir su nombre.', 'La app envía como mucho 80 al día. Los que pasan de ahí salen al día siguiente.'] },
      { title: 'Un juez no recibe el email para confirmar su cuenta', points: ['Que mire en la carpeta de correo no deseado.', 'Si no llega, que avise al director. Conviene comprobarlo días antes del evento.'] },
      { title: 'Una nota no cuenta', points: ['Falta algún juez por puntuar. El juez principal ve quién en la pestaña **Juez**.', 'El evento exige aprobación y nadie la ha aprobado.', 'Hacen falta más jueces de los que hay en el panel. Se cambia en **Gestión**, pestaña **Datos**.'] },
      { title: 'No hay conexión', points: ['Si juzgas, sigue puntuando sin cerrar la app. Las notas se guardan en tu móvil y se envían solas al volver la conexión. Hasta entonces, la casilla tiene solo el borde verde.', 'Puedes cerrar la app y volver a abrirla sin conexión. Para eso, abre antes el evento una vez con conexión en ese móvil y con tu cuenta. Verás los datos de la última vez que hubo conexión, y arriba pone de qué hora son.', 'Si una serie empieza cuando ya no tienes conexión, no te saldrá para puntuar hasta que vuelva.', 'Si la serie se cierra antes de que lleguen, sale un aviso con esas notas. Díselas al juez principal o pídele que la reabra, y se envían solas.', 'Si el juez principal ya ha puesto esa nota por ti, vale la suya y te sale un aviso.', 'Lo demás, como iniciar series, aprobar notas o cambiar el evento, sí necesita conexión.'] },
      { title: 'La serie se cerró sin querer', points: ['El juez principal pulsa **Reabrir serie**. Las notas siguen ahí.'] },
      { title: 'El público no puede ver el directo', points: ['El evento es privado. El director lo cambia en **Gestión**, pestaña **Datos**, con **Evento público**.'] },
      { title: 'No aparece el botón para rehacer el sorteo', points: ['Solo se puede rehacer si no ha empezado ninguna serie ni hay notas. Para mover a alguien, abre su serie y pulsa **Cambiar riders**.'] },
    ],
    next: ['juez', 'dia'],
  },
];

export const guide = (slug: string) => GUIDES.find(g => g.slug === slug);

/** Trozos de un texto: normal, **resaltado** o [enlace](/ruta). */
export function parts(text: string): { t: string; b?: boolean; href?: string }[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map(x => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
    return link ? { t: link[1], href: link[2] } : x.startsWith('**') ? { t: x.slice(2, -2), b: true } : { t: x };
  });
}
