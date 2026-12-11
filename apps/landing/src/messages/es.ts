import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - App de IA local gratis para Windows y Linux',
      description:
        'La app de IA local gratis para Windows y Linux, para todos, no solo desarrolladores. Modelos de texto, voz, imagen, video y música, privados en tu dispositivo.',
    },
    pricing: {
      title: 'Precios - Hearthscale',
      description:
        'Hearthscale y sus apps propias son gratis, sin cuenta. El acceso anticipado es gratis para todos; el plan Supporter y la licencia Enterprise llegarán después.',
    },
    download: {
      title: 'Descargar Hearthscale para Windows y Linux',
      description:
        'Hearthscale para Windows y Linux, Hearthscale Server e instalación con un solo comando para dispositivos sin escritorio. Gratis. Aún no hay versión para macOS.',
    },
    enterprise: {
      title: 'IA privada y on-premise para empresas - Hearthscale',
      description:
        'LLM privados y apps de IA para empresas, en tu propio hardware. Un solo Server da servicio a todo el equipo, con o sin internet. 20 USD por usuario al mes.',
    },
    about: {
      title: 'Acerca de Hearthscale',
      description:
        'Qué es Hearthscale: una app de escritorio gratuita para ejecutar modelos de IA en tu propio dispositivo, y la plataforma de las apps y los agentes que los usan.',
    },
    contact: {
      title: 'Contacto - Hearthscale',
      description: 'Cómo ponerte en contacto con Hearthscale.',
    },
    offline: {
      title: 'App de IA sin internet para Windows y Linux - Hearthscale',
      description:
        'Usa la IA sin conexión a internet. Hearthscale ejecuta modelos de chat, voz, imagen, video y música en tu propio dispositivo. Gratis, para Windows y Linux.',
    },
    private: {
      title: 'Chat con IA privada en tu propio dispositivo - Hearthscale',
      description:
        'IA privada para chat, voz, imágenes y música. Los modelos se ejecutan en tu dispositivo y tus conversaciones y archivos no salen de él. Gratis y sin cuenta.',
    },
    airGapped: {
      title: 'IA y LLM air-gapped en tu propio hardware - Hearthscale',
      description:
        'IA para redes aisladas (air-gapped) y entornos on-premise. Hearthscale funciona sin conexión a internet y un solo Server sirve modelos a todo un equipo.',
    },
    server: {
      title: 'Servidor de IA en casa para tus dispositivos - Hearthscale',
      description:
        'Ejecuta modelos de IA en un dispositivo y úsalos desde los demás. Un servidor LLM autoalojado y gratuito, con cifrado de extremo a extremo y sin abrir puertos.',
    },
    agent: {
      title: 'Agente de IA local para Windows y Linux - Hearthscale',
      description:
        'Ash es un agente de IA local y asistente personal gratuito para tu dispositivo. Pídele que trabaje con tus archivos, documentos y código, con un modelo local.',
    },
    codingTools: {
      title: 'Claude Code y Codex en local y gratis - Hearthscale',
      description:
        'Usa Claude Code o Codex gratis con un modelo local, en este dispositivo o en otro de los tuyos. Un comando en Windows y Linux, sin modificar las herramientas.',
    },
    dictation: {
      title: 'Voz a texto sin internet para Windows y Linux - Hearthscale',
      description:
        'Dictado por voz para Windows y Linux: mantén pulsada una tecla, habla y aparece texto limpio en cualquier programa, en tu dispositivo. Gratis y sin cuenta.',
    },
    meetingNotes: {
      title: 'Notas de reuniones con IA, gratis y sin bot - Hearthscale',
      description:
        'IA para tomar notas de reuniones sin bot: transcripción en directo de las dos partes de la llamada y notas claras en tu dispositivo. Gratis, en Windows y Linux.',
    },
    imageGenerator: {
      title: 'Generador de imágenes con IA local - Hearthscale',
      description:
        'Crea y edita imágenes en tu propio dispositivo con Image studio y modelos como FLUX, Qwen-Image y Stable Diffusion. Gratis, sin internet y sin cuenta.',
    },
    imageEditor: {
      title: 'Editor de imágenes IA gratis y sin internet - Hearthscale',
      description:
        'Edita fotos con IA en tu propio dispositivo: elimina objetos, texto o el fondo, cambia una parte, extiende y amplía. Gratis, sin internet y sin cuenta.',
    },
    musicGenerator: {
      title: 'Generador de música con IA gratis - Hearthscale',
      description:
        'Crea canciones con unas pocas palabras en Music studio, mézclalas en pistas y separa cualquier canción en stems. Gratis y sin internet, en Windows y Linux.',
    },
    files: {
      title: 'Chatea con tus PDF y documentos sin internet - Hearthscale',
      description:
        'Haz preguntas sobre tus archivos PDF, Word, Excel y PowerPoint en tu propio dispositivo. Cada respuesta indica el archivo y la página. Gratis y privado.',
    },
    run: {
      title: '¿Qué IA puede ejecutar mi dispositivo? - Hearthscale',
      description:
        'Elige la VRAM y la memoria del sistema para ver los modelos de IA local recomendados para tu dispositivo, con su velocidad medida en dispositivos reales.',
    },
  },
  nav: {
    label: 'Sitio',
    openMenu: 'Abrir el menú',
    closeMenu: 'Cerrar el menú',
    download: 'Descargar',
    pricing: 'Precios',
    marketplace: 'Marketplace',
    resources: 'Recursos',
    docs: 'Documentación',
    changelog: 'Novedades',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Cuenta',
  },
  get: {
    label: 'Descargar Hearthscale',
    labelFor: 'Descargar para {0}',
    more: 'Más plataformas',
  },
  home: {
    h1: 'Tu inteligencia, en tus manos.',
    lead: [
      'La plataforma de IA local hecha para todos, no solo para desarrolladores.',
      'Modelos de texto, voz, imagen, video y música. Gratis, privada y sin nada que configurar.',
    ],
    carousel: 'Apps en acción',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Crea canciones a partir de unas pocas palabras en Music studio, con modelos musicales como {0}, {1} y {2}.',
        alt: 'Music studio con una canción creada a partir de una descripción, con la batería y las demás partes separadas, cada una en su propia pista',
      },
      sideBySide: {
        app: 'Ash y el Browser',
        line: 'Coloca hasta cuatro apps una al lado de otra: haz clic en Split o arrastra una pestaña hasta un borde. Ash trabaja con las apps que tiene al lado; aquí lee la página del Browser con {0}.',
        alt: 'Ash y el Browser uno al lado del otro: ante la pregunta “where are these from? could I make them at home?”, Ash responde a partir de la página de Wikipedia sobre el pastel de nata que muestra el Browser de al lado',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Convierte cada reunión en una transcripción y unas notas claras. Elige los modelos con los que Meeting notes escucha y escribe, como {0} para escuchar y {1} para escribir.',
        alt: 'Meeting notes con las notas de una reunión sobre la apertura de una cafetería, escritas a partir de su grabación, junto a la transcripción de Tom y Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Crea y edita imágenes en Image studio. Prueba {0}, {1} o cualquier otro modelo de imagen que instales.',
        alt: 'Image studio con una imagen del Harbour Street Café creada a partir de una descripción, junto a las demás imágenes del día',
      },
      dictation: {
        app: 'Dictation',
        line: 'Mantén pulsada una tecla y habla en cualquier programa, y las palabras aparecen donde escribes. Elige el modelo de voz, como {0} o {1}.',
        alt: 'Dictation en acción: las palabras dictadas aparecen en una ventana pequeña en la parte inferior de la pantalla y luego van a donde escribes',
      },
      ash: {
        app: 'Ash',
        line: 'Chatea, planifica y trabaja con tus archivos en Ash. Funciona con cualquier modelo de chat que elijas: {0} y {1} en un dispositivo con tarjeta gráfica, o {2} en un {3}.',
        alt: 'Ash con una lista de tareas para el día de la apertura, creada a partir de las notas de la carpeta Café opening, junto a los proyectos y las conversaciones',
      },
    },
    statement: ['Funciona aquí.', 'Se queda aquí.'],
    rows: {
      apps: {
        title: 'Apps, no un simple chat.',
        body: 'Instala apps del Marketplace o crea las tuyas sobre modelos locales: un asistente de IA que toma notas en tus reuniones, un editor de música o de video, un cliente de correo con IA integrada. Con las apps es fácil probar modelos abiertos de todo tipo, y tus datos siguen siendo privados en tu dispositivo.',
        alt: 'El Marketplace en la app Hearthscale: Music studio en una portada grande y, debajo, la lista de apps',
      },
      server: {
        title: 'Escala con Hearthscale Server.',
        body: 'Ejecuta Hearthscale Server en tu dispositivo más potente, y cualquier otro dispositivo con Hearthscale podrá usar sus modelos. Las conexiones tienen cifrado de extremo a extremo y funcionan en una red local sin acceso a internet. Un solo dispositivo puede servir modelos a toda una organización.',
        alt: 'Hearthscale Server con modelos de chat, visión, transcripción, música, embeddings, síntesis de voz y generación de imágenes',
      },
      secure: {
        title: 'Seguro por defecto.',
        body: 'Cada app se ejecuta en un entorno aislado, con acceso solo a los archivos y carpetas que le concedas. Tú eliges el nivel de permisos de cada app y, en Auto, un clasificador revisa las llamadas a herramientas y bloquea las que suponen un riesgo.',
        alt: 'Ash, al que se le pide convertir el menú en un PDF: el entorno aislado retiene un comando que necesita pypi.org para instalar reportlab, con las respuestas Not now y Allow',
      },
      yours: {
        title: 'Hazlo tuyo.',
        body: 'Personaliza Hearthscale con los modos claro y oscuro, gamas de color, temas y tipos de letra. Crea tus propios temas o descárgalos del Marketplace, por ejemplo, para adaptarlo a la identidad corporativa de una organización.',
        alt: 'Los ajustes de Appearance: el esquema de colores, los temas Hearthscale, Compact y Cupertino, y las gamas de color',
      },
    },
    faqNote: 'Preguntas frecuentes sobre Hearthscale.',
    faq: [
      {
        question: '¿Qué es la IA local?',
        answer:
          'La IA local consiste en modelos de IA que se ejecutan en tu propio dispositivo, y no en los servidores de una empresa. Tus prompts y archivos se quedan contigo, y los modelos funcionan sin conexión a internet. Hearthscale Server descarga y ejecuta los modelos locales por ti, y te muestra cuáles puede ejecutar tu dispositivo.',
      },
      {
        question: '¿Qué es Hearthscale?',
        answer:
          'Hearthscale es una app gratuita para Windows y Linux con la que puedes ejecutar modelos de IA en tu propio dispositivo. La versión para macOS llegará pronto. Instala apps para chatear, tomar notas de reuniones, hacer música, crear imágenes y más. No necesitas saber nada de IA.',
      },
      {
        question: '¿Es seguro Hearthscale?',
        answer:
          'Sí. Tus modelos de IA se ejecutan en Hearthscale Server, en el dispositivo con el que trabajas o en uno más potente al que se conectan tus otros dispositivos. Entre dispositivos, la conexión tiene cifrado de extremo a extremo con iroh, una biblioteca de red de código abierto, así que solo esos dos dispositivos pueden leerla. Solo se pueden conectar los dispositivos que tú apruebes, y nunca tienen acceso a los archivos del dispositivo del Server.',
      },
      {
        question: '¿Hearthscale funciona sin conexión?',
        answer:
          'Sí. Una vez descargado un modelo, puedes usarlo sin conexión a internet. Solo necesitas conexión para descargar modelos, apps y actualizaciones.',
      },
      {
        question: '¿Qué necesito para usarlo?',
        answer:
          'Un dispositivo de 64 bits con Windows 10 u 11, o Linux. Con una tarjeta gráfica los modelos van más rápido, pero no es imprescindible. El Server te muestra qué modelos puede ejecutar tu dispositivo antes de que descargues ninguno.',
      },
      {
        question: '¿Puedo usar cualquier modelo?',
        answer:
          'Sí, siempre que algún runtime de Hearthscale Server pueda ejecutarlo. Busca en Hugging Face desde el Server o importa un archivo GGUF que ya tengas. También puedes conectar Ollama, LM Studio o un servicio en la nube.',
      },
      {
        question: '¿Hearthscale depende de un solo runtime?',
        answer:
          'No. Hearthscale Server incluye varios, como llama.cpp, stable-diffusion.cpp y whisper.cpp, e instala las compilaciones adecuadas para tu dispositivo. Los nuevos runtimes llegan con las actualizaciones.',
      },
      {
        question: '¿Qué hace Hearthscale Server?',
        answer:
          'Ejecuta los modelos de todas tus apps. Cada app indica los modelos que necesita, y el Server los descarga, los carga y los ejecuta. Viene con Hearthscale y también se puede instalar por separado.',
      },
      {
        question: '¿Puede el Server funcionar en otro dispositivo?',
        answer:
          'Sí. Ejecútalo en tu dispositivo más potente y tus otros dispositivos podrán usar sus modelos. En la misma red no necesitas cuenta ni internet. El Server te pide confirmación antes de que se conecte cada dispositivo nuevo.',
      },
      {
        question: '¿Mis datos salen de mi dispositivo?',
        answer:
          'Con modelos locales, tus conversaciones y archivos se quedan en tu dispositivo, y nosotros nunca los vemos. De forma predeterminada, se nos envían datos de uso, y puedes desactivar su envío en Settings → Privacy. La navegación web y los conectores envían a cada sitio o servicio que usan los datos que necesita.',
      },
      {
        question: '¿Es gratis Hearthscale?',
        answer:
          'Sí. Hearthscale y las apps creadas por Hearthscale son gratis y no requieren cuenta. El acceso anticipado es gratis para todos; el plan Supporter, que es opcional, y la licencia Enterprise para organizaciones llegarán más adelante.',
      },
      {
        question: '¿Qué apps puedo usar?',
        answer:
          'Instalas las apps que quieras desde el Marketplace. Las apps propias de Hearthscale son gratis: Ash, un asistente de IA para tus archivos, y Browser, Files, Diff, Terminal, Schedules y Artifacts.',
      },
      {
        question: '¿Para qué sirven los niveles de permisos?',
        answer:
          'En Supervised, el nivel predeterminado, una app pregunta antes de hacer cualquier cosa que no hayas permitido. En Auto, un modelo revisa esas acciones y rechaza las que no aprueba. En Full access, se ejecutan sin revisión. Bypass all permissions desactiva todas las comprobaciones de una app, tras una advertencia.',
      },
      {
        question: '¿Puedo crear apps para Hearthscale?',
        answer:
          'Sí. Crea apps, conectores y temas con la documentación para desarrolladores y el SDK disponible en npm, y publícalos desde GitHub. Las apps creadas con el Apps SDK de OpenAI también funcionan, y el Server ofrece una API compatible con OpenAI.',
      },
      {
        question: '¿Hearthscale está disponible en español?',
        answer:
          'La app Hearthscale está en inglés. Puedes escribir en español a la mayoría de los modelos de chat.',
      },
    ],
    close: 'Llévate la IA a casa.',
  },
  faq: 'Preguntas frecuentes',
  landingApp: 'Ver {0} en el Marketplace',
  landingGuide: 'Leer la guía completa',
  pictures: {
    modelApi:
      'Settings → Model API en Hearthscale: la API de modelos está activada, con su dirección y su token, dos modelos de este dispositivo, y Claude Code y Codex, cada uno con Qwen 3.5 9B',
    imageEditor:
      'Image studio con una imagen abierta: encima, las herramientas para marcarla o extenderla, y debajo, las palabras que dicen qué cambiar',
  },
  sources: 'Fuentes',
  footer: {
    product: 'Producto',
    server: 'Hearthscale Server',
    models: 'Modelos',
    uses: 'Casos de uso',
    dictation: 'Dictado por voz',
    meetingNotes: 'Notas de reuniones con IA',
    imageGenerator: 'Imágenes con IA',
    imageEditor: 'Editor de imágenes con IA',
    musicGenerator: 'Música con IA',
    agent: 'Agente de IA local',
    codingTools: 'Claude Code en local',
    files: 'Chatea con tus archivos',
    offline: 'IA sin conexión',
    private: 'IA privada',
    airGapped: 'IA air-gapped',
    compare: 'Comparativas',
    run: '¿Qué puedo ejecutar?',
    developers: 'Desarrolladores',
    build: 'Crear una app',
    publish: 'Publicar',
    company: 'Empresa',
    about: 'Acerca de',
    contact: 'Contacto',
    legal: 'Legal',
    privacy: 'Privacidad',
    terms: 'Términos',
    language: 'Idioma',
    scheme: 'Cambiar entre claro y oscuro',
  },
  pricing: {
    h1: 'Gratis.',
    lead: ['Sin letra pequeña.', 'No necesitas cuenta.'],
    market: {
      title: 'App Marketplace',
      body: 'Las apps propias de Hearthscale son gratis: Ash, un potente agente de uso general creado para Hearthscale y los modelos locales, y Browser, Files, Diff, Terminal, Schedules y Artifacts. Otras apps se pueden descargar o comprar en el App Marketplace. Cada desarrollador fija el precio, y las compras apoyan a los desarrolladores externos.',
      browse: 'Explorar el Marketplace',
    },
    plans: {
      title: '100 % financiado por sus usuarios.',
      note: 'El acceso anticipado es gratis. El plan Supporter y la licencia Enterprise llegarán más adelante.',
      soon: 'Próximamente',
      supporter: {
        name: 'Supporter',
        unit: 'Al mes',
        points: [
          'Financia el desarrollo independiente',
          'Acceso anticipado a nuevas versiones',
          'Cancela cuando quieras',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Por usuario y año',
        perMonth: 'Por usuario y mes',
        points: [
          'Necesaria para uso comercial',
          'Aparece como organización destacada',
          'Soporte prioritario',
          'Pago mediante factura',
        ],
      },
      billing: 'Periodo de facturación',
      yearly: 'Anual',
      monthly: 'Mensual',
    },
    faqNote: 'Preguntas frecuentes sobre los precios.',
    faq: [
      {
        question: '¿Tengo que pagar por el uso comercial?',
        answer:
          'Durante el acceso anticipado, no: Hearthscale es gratis para todos, también en el trabajo. Cuando llegue la licencia Enterprise, será necesaria para usar Hearthscale en el trabajo a largo plazo: 20 USD por usuario al mes o 200 USD por usuario al año.',
      },
      {
        question: '¿Qué obtengo con el plan Supporter?',
        answer:
          'Ayuda a que Hearthscale siga siendo independiente. Quienes se suscriben tienen acceso anticipado a las nuevas versiones. El plan es opcional y puedes cancelarlo cuando quieras.',
      },
      {
        question: '¿Las apps del Marketplace son gratis?',
        answer:
          'Algunas sí, y las apps propias de Hearthscale lo son siempre: Ash, Browser, Files, Diff, Terminal, Schedules y Artifacts. Cada desarrollador fija el precio de su app, y el importe de cada compra va a ese desarrollador.',
      },
      {
        question: '¿Hearthscale almacena, consulta o procesa mis datos?',
        answer:
          'Nunca vemos tus conversaciones, prompts ni archivos: Hearthscale se ejecuta en tus dispositivos, y todo eso se queda en ellos. De forma predeterminada, la app y el Server nos envían datos de uso: qué funciones usas, cómo rinden los modelos y en qué hardware se ejecutan. Puedes leer cada evento antes de que se envíe y desactivar el envío en Settings → Privacy. Para apoyar a Hearthscale o comprar una licencia sí necesitas una cuenta, y no guardamos sobre ti más datos de los que exigen nuestro proveedor de pagos y la ley. Eso no cambia dónde se ejecutan los modelos ni lo que podemos ver. Tus sesiones siguen siendo privadas.',
      },
    ],
  },
  download: {
    title: 'Descargar Hearthscale',
    lead: 'Todo en una sola instalación. Gratis.',
    row: '{0} para {1}',
    otherBuilds: 'Otras versiones de {0} para {1}',
    beta: 'Beta',
    armBeta: 'En esta versión, la imagen, la música y el video están desactivados.',
    soon: 'Próximamente',
    systems: 'Windows 10 u 11 y Linux, de 64 bits. macOS llegará más adelante.',
    server: {
      title: 'Descargar Hearthscale Server',
      lead: 'La instalación independiente de Hearthscale Server.* Convierte cualquier dispositivo en un servidor de Hearthscale que ofrece modelos de IA a los clientes de Hearthscale.',
      name: 'Server',
      note: '* No es necesario para usar Hearthscale.',
    },
    commandLine: {
      title: 'Instalar desde la línea de comandos',
      lead: 'Para usuarios técnicos: instalaciones headless (sin interfaz gráfica) del servidor (hearthd) y del backend del cliente (hearthp), para servidores y despliegues en instancias en la nube.',
      server: 'Servidor headless (hearthd)',
      client: 'Backend headless del cliente (hearthp)',
      macAndLinux: 'macOS y Linux',
    },
  },
  about: {
    title: 'Acerca de Hearthscale',
    body: 'Hearthscale es una app de escritorio para Windows y Linux con la que puedes ejecutar modelos de IA en tu propio dispositivo, y la plataforma de las apps y los agentes que los usan. Es gratis y no requiere cuenta. Las apps se obtienen del Marketplace, cada una se ejecuta en un entorno aislado con el nivel de permisos que tú elijas y, con Hearthscale Server, un modelo se ejecuta en una sola máquina para todos tus dispositivos. Hearthscale lo desarrolla {0}.',
  },
  contact: {
    title: 'Contacto',
    body: 'Hearthscale está gestionado por {0}. Encuéntranos en {1}. Las organizaciones pueden contarnos qué necesitan desde la página {2}.',
  },
  enterprise: {
    h1: 'Solo lo local es privado de verdad.',
    lead: 'Tus datos son valiosos y merecen seguir siendo tuyos. Con Hearthscale, una organización puede crear, usar y servir aplicaciones de IA local con facilidad: agentes y la IA de las herramientas de cada día, como el correo, el autocompletado y el dictado por voz. Está diseñado pensando en la privacidad de los datos, la auditabilidad y las organizaciones. Una sola máquina potente con Hearthscale Server puede ofrecer inferencia a todo un equipo. Todo se ejecuta en tu propio hardware, on-premise, con o sin acceso a internet.',
    supporting: {
      title: 'Organizaciones que apoyan a Hearthscale',
      note: [
        'Las organizaciones ayudan a que Hearthscale siga 100 % financiado por sus usuarios. El acceso anticipado es gratis, también en el trabajo; la licencia Enterprise llegará más adelante.',
        '20 USD por usuario al mes o 200 USD por usuario al año.',
      ],
      licence: 'Ver la licencia',
    },
    request: {
      title: 'Cuéntanos qué necesitas.',
      note: 'Una función, un despliegue, una duda sobre la licencia: escríbenos.',
      thanks: 'Gracias. Te escribiremos a {0}.',
      firstName: 'Nombre',
      lastName: 'Apellidos',
      email: 'Correo de trabajo',
      organisation: 'Organización',
      teamSize: '¿Cuántas personas usarán Hearthscale?',
      sizes: [
        'De 1 a 10',
        'De 11 a 50',
        'De 51 a 200',
        'De 201 a 1000',
        'Más de 1000',
        'Aún no lo sé',
      ],
      message: 'Mensaje',
      placeholder: '¿Qué necesita tu organización?',
      send: 'Enviar',
      failed: 'No se pudo enviar la solicitud.',
    },
    points: [
      {
        title: 'LLM privados para todo el equipo.',
        body: 'Ejecuta Hearthscale Server en tu máquina más potente, y todos los dispositivos con Windows o Linux que tengan Hearthscale usarán sus modelos. Cada persona trabaja con Ash y las demás apps sobre modelos locales, y nada se envía a un servicio en la nube a menos que añadas uno.',
      },
      {
        title: 'On-premise, con o sin internet.',
        body: 'En la misma red, los dispositivos encuentran el Server mediante detección local y se conectan a él directamente, sin cuenta y sin acceso a internet. Desde otra red, se conectan con el ID de endpoint del Server.',
      },
      {
        title: 'Cifrado y aprobado, dispositivo a dispositivo.',
        body: 'Las conexiones tienen cifrado de extremo a extremo con iroh, y un dispositivo que no está en tu cuenta necesita tu aprobación en el Server. Un dispositivo conectado puede usar los modelos y nunca tiene acceso a los archivos, procesos ni credenciales de la máquina del Server.',
      },
      {
        title: 'Tus datos no salen de la empresa.',
        body: 'Con modelos locales, los prompts, los archivos y las grabaciones se quedan en tus propios dispositivos, y nosotros nunca los vemos. Los datos de uso no incluyen ningún contenido, y cada dispositivo puede desactivar su envío en Settings → Privacy.',
      },
      {
        title: 'Instálalo a tu manera.',
        body: 'Usa el instalador en cada equipo de escritorio, la instalación con un solo comando en un servidor sin pantalla o la imagen de Docker con una tarjeta gráfica NVIDIA, AMD o Intel.',
      },
      {
        title: 'Cada app, en un entorno aislado.',
        body: 'Los agentes y las apps actúan en el propio dispositivo de cada persona, en un entorno aislado, con acceso solo a las carpetas que esa persona conceda y con el nivel de permisos fijado para cada app. En Windows, el entorno aislado necesita Windows 11 24H2 con la actualización de agosto de 2026.',
      },
    ],
    faqNote: 'Preguntas frecuentes sobre Hearthscale para empresas.',
    faq: [
      {
        question: '¿Podemos ejecutar Hearthscale on-premise sin acceso a internet?',
        answer:
          'Sí. Instala Hearthscale, inicia Hearthscale Server una vez con conexión para que el Server descargue los runtimes y descarga tus modelos. Después, nada necesita internet, y los dispositivos de la misma red encuentran el Server mediante detección local.',
      },
      {
        question: '¿Qué modelos podemos usar?',
        answer:
          'Cualquier modelo que pueda ejecutar un runtime de Hearthscale Server, de Hugging Face o de tus propios archivos: modelos de chat como Qwen y Gemma, y modelos de transcripción, voz, imagen y música.',
      },
      {
        question: '¿Hearthscale cumple el RGPD?',
        answer:
          'El cumplimiento depende de cómo use Hearthscale tu organización. Con modelos locales, los prompts, los archivos y las grabaciones se quedan en tus propios dispositivos, y nosotros nunca los recibimos. Los datos de uso no incluyen ningún contenido y se pueden desactivar en cada dispositivo en Settings → Privacy.',
      },
      {
        question: '¿Hearthscale funciona en Mac?',
        answer:
          'Todavía no. Hearthscale funciona en Windows 10 y 11 y en Linux, de 64 bits. macOS llegará más adelante.',
      },
      {
        question: '¿Cuánto cuesta la licencia Enterprise?',
        answer:
          'El acceso anticipado es gratis, también en el trabajo. La licencia Enterprise llegará más adelante: 20 USD por usuario al mes o 200 USD por usuario al año.',
      },
    ],
  },
  run: {
    h1: '¿Qué modelos de IA puede ejecutar tu dispositivo?',
    lead: 'Elige la memoria de tu tarjeta gráfica y la de tu dispositivo para ver los modelos recomendados, con su tamaño y su velocidad medida.',
    form: {
      label: 'Tu dispositivo',
      graphics: 'Memoria gráfica',
      none: 'Ninguna o gráficos integrados',
      memory: 'Memoria',
      cards: 'Tarjetas gráficas',
      gigabytes: '{0} GB',
      card: '{0}, {1}',
      system: 'Memoria del sistema',
    },
    kinds: {
      chat: 'Modelos de chat',
      transcription: 'Modelos de transcripción',
      speech: 'Modelos de voz',
      image: 'Modelos de imagen',
      music: 'Modelos musicales',
      video: 'Modelos de video',
    },
    fit: {
      whole: {
        label: 'Todo en la tarjeta gráfica',
        tip: 'El modelo entero cabe en tu tarjeta gráfica, con espacio para su trabajo.',
      },
      part: {
        label: 'Parte en la tarjeta gráfica',
        tip: 'Una parte del modelo cabe en tu tarjeta gráfica, y el resto está en la memoria del sistema, que es más lenta.',
      },
      processor: {
        label: 'En el procesador',
        tip: 'El modelo está en la memoria del sistema, y el procesador hace el trabajo.',
      },
    },
    speed: '{0} tokens por segundo',
    measured: 'Medido en {0} dispositivos',
    open: 'Abrir en Hearthscale',
    failed: 'No se pudieron cargar los modelos recomendados. Inténtalo de nuevo más tarde.',
    explain: {
      title: 'Qué determina los modelos que puede ejecutar tu dispositivo',
      body: [
        'La memoria. Mientras usas un modelo, sus pesos, los archivos que descargas, se quedan en la memoria. Un modelo de chat también guarda ahí su contexto: la conversación y los archivos que le das.',
        'Una tarjeta gráfica trabaja más rápido con su propia memoria, también llamada VRAM. Hearthscale Server reserva 512 MB de ella para otros programas, y el contexto de un modelo de chat ocupa el 15 % del tamaño de sus archivos, como mínimo 1,5 GB. Si el modelo entero no cabe en la tarjeta gráfica, el resto va a la memoria del sistema, que es más lenta.',
        'Sin tarjeta gráfica, el procesador hace el trabajo, y Hearthscale solo recomienda modelos que quepan en la mitad de la memoria del sistema. Los gráficos integrados comparten la memoria del sistema, así que cuentan como si no hubiera tarjeta gráfica.',
        'La cuantización guarda los pesos con menos precisión. Una cuantización más pequeña necesita menos memoria y espacio en disco, con cierta pérdida de calidad.',
        'Los modelos se recomiendan con la misma estimación que la lista Recommended de Hearthscale Server. Antes de cargar un modelo, el Server planifica la memoria según la que esté libre en ese momento.',
      ],
      more: 'Cómo planifica el Server la carga de un modelo',
    },
    sections: {
      '8-gb': {
        title: 'Modelos de chat para 8 GB de VRAM',
        body: 'Los LLM locales recomendados para una tarjeta gráfica con 8 GB de memoria y 16 GB de memoria del sistema. Un modelo de chat de hasta 6 GB cabe entero en la tarjeta, con espacio para su contexto.',
      },
      '12-gb': {
        title: 'Modelos de chat para 12 GB de VRAM',
        body: 'Los LLM locales recomendados para una tarjeta gráfica con 12 GB de memoria y 32 GB de memoria del sistema. Un modelo de chat de hasta 10 GB cabe entero en la tarjeta, con espacio para su contexto.',
      },
      '16-gb': {
        title: 'Modelos de chat para 16 GB de VRAM',
        body: 'Los LLM locales recomendados para una tarjeta gráfica con 16 GB de memoria y 32 GB de memoria del sistema. Un modelo de chat de hasta unos 13 GB cabe entero en la tarjeta, con espacio para su contexto.',
      },
      '24-gb': {
        title: 'Modelos de chat para 24 GB de VRAM',
        body: 'Los LLM locales recomendados para una tarjeta gráfica con 24 GB de memoria y 64 GB de memoria del sistema. Un modelo de chat de hasta unos 20 GB cabe entero en la tarjeta, con espacio para su contexto.',
      },
      'no-graphics-card': {
        title: 'Modelos de chat sin tarjeta gráfica',
        body: 'Los LLM locales recomendados para un dispositivo sin tarjeta gráfica, o con gráficos integrados, y 16 GB de memoria del sistema. El modelo cabe en la mitad de la memoria del sistema, 8 GB, y el procesador hace el trabajo.',
      },
    },
    speeds: {
      title: 'Cómo se mide la velocidad',
      body: [
        'Hearthscale Server mide la velocidad de escritura de cada modelo de chat y envía la mediana del día en un informe diario de rendimiento mientras Share usage data está activado.',
        'Una velocidad aparece cuando al menos cinco dispositivos han informado del modelo en los últimos 30 días, todos sin tarjeta gráfica, todos con memoria gráfica en el mismo rango (hasta 8, 12, 16 o 24 GB, o más) o todos con la misma tarjeta gráfica. Es la mediana de sus velocidades. Un informe no identifica el dispositivo, así que dos dispositivos cuentan como distintos si se diferencian en el procesador, la memoria del sistema o el mayor dispositivo gráfico. Si menos dispositivos han informado de un modelo, aún no aparece ninguna velocidad.',
      ],
      more: 'Qué contiene un informe diario',
    },
    faqNote: 'Preguntas frecuentes sobre ejecutar IA en tu dispositivo.',
    faq: [
      {
        question: '¿Puedo ejecutar IA local sin tarjeta gráfica?',
        answer:
          'Sí. Sin tarjeta gráfica, el procesador hace el trabajo en la memoria del sistema, que es más lenta. En el formulario de esta página, elige “Ninguna o gráficos integrados” para ver los modelos recomendados para tu memoria.',
      },
      {
        question: '¿Cuánta VRAM necesito para un LLM local?',
        answer:
          'Tu tarjeta gráfica debe contener los archivos del modelo y su contexto, que ocupa el 15 % del tamaño de los archivos y como mínimo 1,5 GB. Hearthscale Server también reserva 512 MB de la tarjeta para otros programas. Así, en una tarjeta de 8 GB cabe entero un modelo de chat de hasta 6 GB, y en una de 24 GB, uno de unos 20 GB. Si en la tarjeta no cabe todo, el resto va a la memoria del sistema, que es más lenta.',
      },
      {
        question: '¿Funciona con tarjetas gráficas AMD?',
        answer:
          'Sí. En Windows y Linux, Hearthscale Server ejecuta modelos en tarjetas gráficas AMD e Intel con la compilación Vulkan de cada runtime que la tenga. En Linux, el Server también puede instalar la compilación ROCm de llama.cpp para tarjetas gráficas AMD.',
      },
      {
        question: '¿Puedo ejecutar IA en un portátil?',
        answer:
          'Sí. Los gráficos integrados comparten la memoria del sistema, así que un portátil con gráficos integrados recibe las recomendaciones para un dispositivo sin tarjeta gráfica. Un portátil con tarjeta gráfica propia recibe las de la memoria de esa tarjeta.',
      },
      {
        question: '¿Qué son los tokens por segundo?',
        answer:
          'Un token es un fragmento corto de texto, a menudo parte de una palabra. Una respuesta se escribe token a token, así que los tokens por segundo indican lo rápido que aparece.',
      },
      {
        question: '¿Puedo ejecutar un modelo que no aparece en esta página?',
        answer:
          'Sí. Explore, en Hearthscale Server, busca en todo Hugging Face, y la marca que hay debajo de cada archivo indica si cabe en tu tarjeta gráfica. Se admite cualquier modelo que pueda ejecutar un runtime de Hearthscale Server.',
      },
      {
        question: '¿En qué sistemas funciona Hearthscale?',
        answer:
          'En un dispositivo de 64 bits con Windows 10 u 11, o Linux. La versión para macOS llegará pronto.',
      },
    ],
  },
  missing: {
    title: 'Página no encontrada - Hearthscale',
    h1: 'Página no encontrada.',
    body: 'No hay nada en esta dirección.',
    back: 'Volver a la página de inicio',
  },
  landing: {
    offline: {
      h1: 'IA sin internet en tu dispositivo.',
      lead: [
        'Descarga un modelo una vez y úsalo sin conexión a internet.',
        'Modelos de chat, voz, imagen, video y música, en tu propio dispositivo.',
      ],
      points: [
        {
          title: 'Sin necesidad de conexión.',
          body: 'Hearthscale ejecuta modelos de IA en tu propio dispositivo, así que puedes usarlos en un avión, en una cabaña o en una red sin acceso a internet. Solo necesitas conexión para descargar modelos, apps y actualizaciones.',
        },
        {
          title: 'Apps que funcionan sin conexión.',
          body: 'Instala apps del Marketplace para chatear, tomar notas de reuniones, dictar y crear imágenes, música y video. Con los modelos en tu dispositivo, las apps también funcionan sin conexión.',
        },
        {
          title: 'Tus datos no salen de tu dispositivo.',
          body: 'Tus conversaciones, archivos y grabaciones nunca se envían a un servicio en la nube para obtener una respuesta. Se quedan en tu dispositivo.',
        },
        {
          title: 'Descubre qué puede ejecutar tu dispositivo.',
          body: 'Antes de que descargues un modelo, Hearthscale Server muestra cuánta memoria necesita y si cabe entero en tu tarjeta gráfica. Las tarjetas gráficas NVIDIA, AMD e Intel son compatibles, y sin tarjeta gráfica, el procesador hace el trabajo.',
        },
        {
          title: 'Comparte modelos en tu red.',
          body: 'Ejecuta Hearthscale Server en tu dispositivo más potente y tus otros dispositivos podrán usar sus modelos. En la misma red no necesitas cuenta ni acceso a internet.',
        },
      ],
      steps: {
        title: 'De la descarga a la IA sin internet.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale e instálalo en tu dispositivo con Windows o Linux. Incluye Hearthscale Server, que ejecuta los modelos.',
          },
          {
            title: 'Descarga tus modelos.',
            body: 'Instala Ash del Marketplace para chatear, y cualquier otra app que quieras, como Dictation o Image studio. Elige los modelos recomendados para tu dispositivo y descárgalos mientras aún estás en línea.',
          },
          {
            title: 'Desactiva la conexión.',
            body: 'Desactiva el Wi-Fi o desconecta el cable de red y hazle una pregunta a Ash. La respuesta viene del modelo de tu dispositivo.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre la IA sin conexión.',
      faq: [
        {
          question: '¿Hearthscale funciona sin conexión a internet?',
          answer:
            'Sí. Una vez instalados Hearthscale y un modelo, puedes desconectarte de internet. Tus chats, apps y modelos siguen funcionando.',
        },
        {
          question: '¿Existe una app de IA sin internet para Windows?',
          answer:
            'Sí. Hearthscale funciona en Windows 10 y 11 y en Linux de 64 bits. Una vez descargados tus modelos, puedes chatear, dictar, transcribir grabaciones y crear imágenes y música sin conexión a internet.',
        },
        {
          question: '¿Puedo usar ChatGPT sin internet?',
          answer:
            'No. ChatGPT se ejecuta en los servidores de OpenAI y necesita conexión a internet. Con Hearthscale, chateas con un modelo como Qwen o Gemma en tu propio dispositivo, sin ninguna conexión.',
        },
        {
          question: '¿Qué necesita conexión a internet?',
          answer:
            'Instalar Hearthscale e iniciarlo por primera vez, y descargar modelos, apps y actualizaciones. Navegar por la web, los conectores y los servicios en la nube también la necesitan.',
        },
        {
          question: '¿Qué modelos puedo usar sin conexión?',
          answer:
            'Cualquier modelo que pueda ejecutar un runtime de Hearthscale Server: modelos de chat como Qwen y Gemma, y modelos de voz, imagen, música y video. El Server te muestra qué modelos puede ejecutar tu dispositivo antes de que descargues ninguno.',
        },
        {
          question: '¿Cuánta memoria necesita un modelo de IA sin conexión?',
          answer:
            'Un modelo de chat necesita memoria para sus archivos y para la conversación. A 4 bits, los archivos ocupan unos 0,6 GB por cada 1000 millones de parámetros, así que en una tarjeta gráfica de 8 GB cabe entero un modelo de chat de unos 9000 millones de parámetros. Sin tarjeta gráfica y con 16 GB de memoria del sistema, el procesador ejecuta un modelo de hasta 8 GB.',
        },
        {
          question: '¿Necesito un dispositivo potente?',
          answer:
            'No. Con una tarjeta gráfica los modelos van más rápido, pero no es imprescindible. Los modelos más pequeños funcionan en un portátil común.',
        },
        {
          question: '¿Puedo crear imágenes y música sin internet?',
          answer:
            'Sí. Instala Image studio o Music studio del Marketplace y descarga un modelo para cada una mientras estás en línea. Después, creas y editas imágenes y canciones en tu dispositivo sin conexión.',
        },
        {
          question: '¿Hearthscale es gratis?',
          answer:
            'Sí. Hearthscale y las apps creadas por Hearthscale son gratis y no requieren cuenta.',
        },
      ],
    },
    private: {
      h1: 'Chat con IA privada, en tu propio dispositivo.',
      lead: [
        'Usa la IA sin enviar tus conversaciones ni tus archivos a nadie.',
        'Gratis y sin necesidad de cuenta.',
      ],
      points: [
        {
          title: 'Nada sale de tu dispositivo.',
          body: 'Con un modelo local, tus prompts, archivos y grabaciones se quedan en tu dispositivo. No hay ningún servicio en la nube al que enviarlos, y nosotros nunca los vemos.',
        },
        {
          title: 'No necesitas cuenta.',
          body: 'Descarga Hearthscale y empieza. La cuenta es opcional: sirve para que tus dispositivos se encuentren entre sí.',
        },
        {
          title: 'Cada app, en un entorno aislado.',
          body: 'Cada app se ejecuta en un entorno aislado, con acceso solo a los archivos y carpetas que le concedas. Tú eliges el nivel de permisos de cada app.',
        },
        {
          title: 'Privacidad también entre tus dispositivos.',
          body: 'Con Hearthscale Server, tus otros dispositivos pueden usar los modelos del más potente. La conexión tiene cifrado de extremo a extremo, y solo se pueden conectar los dispositivos que apruebes.',
        },
      ],
      faqNote: 'Preguntas frecuentes sobre la IA privada.',
      faq: [
        {
          question: '¿Se usan mis datos para entrenar modelos de IA?',
          answer:
            'No. Con modelos locales, tus conversaciones y archivos se quedan en tu dispositivo, y nosotros nunca los vemos.',
        },
        {
          question: '¿Hearthscale envía algún dato?',
          answer:
            'De forma predeterminada, la app y el Server nos envían datos de uso: qué funciones usas, cómo rinden los modelos y en qué hardware se ejecutan. Nunca incluyen tus conversaciones, prompts ni archivos. Puedes leer cada evento antes de que se envíe y desactivar el envío en Settings → Privacy.',
        },
        {
          question: '¿Hearthscale es una alternativa privada a ChatGPT?',
          answer:
            'Sí. Con Ash, el asistente creado para Hearthscale, puedes chatear, planificar y trabajar con tus archivos usando un modelo en tu propio dispositivo.',
        },
        {
          question: '¿Es segura la IA local?',
          answer:
            'Tus datos se quedan en tu dispositivo, y Hearthscale limita lo que pueden hacer las apps. Cada app se ejecuta en un entorno aislado, con acceso solo a los archivos y carpetas que le concedas, y tú eliges el nivel de permisos de cada app. En Windows, el entorno aislado necesita Windows 11 24H2 con la actualización de agosto de 2026. Un dispositivo que usa los modelos de tu Server nunca tiene acceso a los archivos de esa máquina.',
        },
        {
          question: '¿También puedo usar modelos en la nube?',
          answer:
            'Sí, si así lo decides. Puedes conectar un servicio en la nube, y lo que le envíes llega a ese servicio.',
        },
        {
          question: '¿Puedo usar Hearthscale en el trabajo?',
          answer:
            'Sí. El acceso anticipado es gratis para todos, también en el trabajo. La licencia Enterprise para organizaciones llegará más adelante.',
        },
      ],
    },
    airGapped: {
      h1: 'IA para redes aisladas.',
      lead: [
        'Instala tus modelos y desconéctate.',
        'Hearthscale se ejecuta en tu propio hardware y da servicio a todo un equipo sin acceso a internet.',
      ],
      points: [
        {
          title: 'Sin necesidad de internet.',
          body: 'Una vez instalados Hearthscale y tus modelos, nada necesita internet. Los modelos, las apps y las conversaciones se quedan en tus propios dispositivos.',
        },
        {
          title: 'Un solo Server para todo el equipo.',
          body: 'Ejecuta Hearthscale Server en tu máquina más potente. Los demás dispositivos lo encuentran en la red local y se conectan a él directamente, sin cuenta y sin acceso a internet. El Server te pide confirmación antes de que se conecte cada dispositivo nuevo.',
        },
        {
          title: 'Cifrado entre dispositivos.',
          body: 'Las conexiones entre dispositivos tienen cifrado de extremo a extremo con iroh, una biblioteca de red de código abierto. Un dispositivo conectado puede usar los modelos del Server y nunca tiene acceso a los archivos de esa máquina.',
        },
        {
          title: 'Usa tus propios modelos.',
          body: 'Importa un archivo GGUF que ya tengas, desde una unidad o una carpeta compartida. Se admite cualquier modelo que pueda ejecutar un runtime de Hearthscale Server.',
        },
        {
          title: 'La inferencia y la acción, por separado.',
          body: 'Un Server ofrece modelos y nada más: no da acceso a archivos, procesos ni credenciales. Las apps y los agentes actúan en el dispositivo de cada persona, en un entorno aislado, con el nivel de permisos que esa persona elija.',
        },
      ],
      faqNote: 'Preguntas frecuentes sobre la IA para redes aisladas.',
      faq: [
        {
          question: '¿Qué necesita conexión a internet?',
          answer:
            'Instalar Hearthscale, el primer inicio de Hearthscale Server, cuando descarga los runtimes adecuados para tu hardware, y descargar modelos, apps y actualizaciones. Después, Hearthscale funciona sin conexión.',
        },
        {
          question: '¿Cómo encuentran los dispositivos el Server sin acceso a internet?',
          answer:
            'En la misma red, Hearthscale encuentra el Server mediante detección local (mDNS) y se conecta a él directamente. No necesitas cuenta ni acceso a internet.',
        },
        {
          question: '¿Hearthscale envía datos de uso?',
          answer:
            'De forma predeterminada, la app y el Server envían datos de uso cuando tienen conexión. Nunca incluyen conversaciones, prompts ni archivos, y puedes desactivar el envío en Settings → Privacy.',
        },
        {
          question: '¿El Server puede funcionar en una máquina sin pantalla?',
          answer:
            'Sí. Instala Hearthscale Server desde la línea de comandos en Linux o Windows, o ejecútalo con Docker.',
        },
        {
          question: '¿Cuánto cuesta la licencia Enterprise?',
          answer:
            'El acceso anticipado es gratis, también en el trabajo. La licencia Enterprise llegará más adelante: 20 USD por usuario al mes o 200 USD por usuario al año.',
        },
      ],
    },
    server: {
      h1: 'Un servidor de IA en casa para todos tus dispositivos.',
      lead: [
        'Ejecuta modelos de IA en tu dispositivo más potente y úsalos desde todos los demás.',
        'Gratis, con cifrado de extremo a extremo y sin abrir ningún puerto.',
      ],
      points: [
        {
          title: 'Sin abrir puertos.',
          body: 'Tus dispositivos se conectan al Server con cifrado de extremo a extremo, así que solo esos dos dispositivos pueden leer lo que se envían. No abres ningún puerto en el router. En casa, un dispositivo encuentra el Server en la red local sin cuenta y sin conexión a internet. Desde cualquier otro lugar, los dispositivos se conectan a través de un servidor de retransmisión público que no puede leer lo que pasa por él.',
        },
        {
          title: 'Tú apruebas cada dispositivo nuevo.',
          body: 'Cada dispositivo en el que inicias sesión con tu cuenta de Hearthscale se aprueba una vez, en tu navegador, y después usa el Server sin nada más que configurar. Cualquier otro dispositivo debe pedir permiso primero: la ventana del Server muestra el nombre del dispositivo y el principio y el final de su ID, y tú eliges Allow o Deny. Revoke retira al instante el acceso de un dispositivo.',
        },
        {
          title: 'Tus modelos, nunca tus archivos.',
          body: 'Un dispositivo conectado puede ver la lista de modelos del Server y enviarles prompts. No puede acceder a los archivos, los comandos, las contraseñas ni otras credenciales del dispositivo del Server. Las apps y las herramientas de sus agentes siempre se ejecutan en el dispositivo con el que trabajas.',
        },
        {
          title: 'Todo tipo de modelos en un solo lugar.',
          body: 'Hearthscale Server descarga, carga y ejecuta los modelos de todas tus apps: chat, visión, transcripción, voz, imagen, música y video. Explore busca en Hugging Face e indica si tu tarjeta gráfica puede contener cada archivo. El Server instala, para cada runtime (el programa que ejecuta un modelo), la compilación adecuada para tu hardware.',
        },
        {
          title: 'Un servidor doméstico sin pantalla.',
          body: 'En Linux o Windows, un solo comando instala el Server con hearthd, el comando de terminal, que también puede iniciar el Server cada vez que inicias sesión. En un servidor doméstico o un NAS, ejecuta el Server en Docker, con una tarjeta gráfica NVIDIA, AMD o Intel o solo con el procesador. Lo configuras una vez desde un navegador.',
        },
        {
          title: 'Adminístralo desde cualquier dispositivo.',
          body: 'Abre la ventana del Server de tu servidor doméstico en Hearthscale, desde tu portátil. Funciona igual que la ventana en el propio dispositivo del Server: descarga, carga y elimina modelos, y cambia las compilaciones de los runtimes. Cuando una app de otro dispositivo necesita un modelo, no se descarga nada hasta que apruebas la solicitud en la ventana del Server.',
        },
      ],
      steps: {
        title: 'Monta tu servidor de IA en casa.',
        items: [
          {
            title: 'Instala el Server.',
            body: 'En el dispositivo con la tarjeta gráfica más potente y más memoria, instala Hearthscale, o solo Hearthscale Server. En un dispositivo sin pantalla, usa la instalación con un solo comando o Docker. El primer inicio descarga los runtimes para ese dispositivo, así que necesita conexión a internet una vez.',
          },
          {
            title: 'Descarga un modelo.',
            body: 'Abre Explore en la ventana del Server. Recommended muestra primero los modelos para este dispositivo. Elige un modelo y un archivo, y después elige Download.',
          },
          {
            title: 'Conecta tus otros dispositivos.',
            body: 'Inicia sesión con la misma cuenta de Hearthscale en cada dispositivo, o añade el Server en Settings → Providers → Add a device y elige Allow en el Server. En el selector de modelos, los modelos del Server aparecen con On y el nombre del dispositivo, como On homelab.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre Hearthscale Server.',
      faq: [
        {
          question: '¿Qué es un servidor de IA en casa?',
          answer:
            'Un servidor de IA en casa es un dispositivo de tu hogar que ejecuta modelos de IA para tus otros dispositivos, de modo que un portátil puede usar modelos más grandes de los que podría ejecutar por sí solo. También se llama servidor LLM autoalojado: un LLM, un modelo de lenguaje grande, es el tipo de modelo que hay detrás de un chat. Con Hearthscale, cualquier dispositivo de 64 bits con Windows o Linux y Hearthscale Server puede serlo, como un equipo de sobremesa con una tarjeta gráfica potente, un mini PC o un NAS.',
        },
        {
          question: '¿Cómo uso un LLM local desde otro dispositivo?',
          answer:
            'Instala Hearthscale en el otro dispositivo. Inicia sesión con la misma cuenta de Hearthscale en los dos, o añade el Server con el ID de endpoint de la ventana del Server y acepta allí el nuevo dispositivo. Después, elige uno de los modelos del Server en una conversación, y las respuestas llegarán del Server.',
        },
        {
          question: '¿Puedo usar mi servidor de IA fuera de casa?',
          answer:
            'Sí. Un dispositivo de tu cuenta se conecta al Server desde cualquier red, sin abrir puertos ni configurar una VPN. Un dispositivo que no está en tu cuenta necesita el ID de endpoint del Server, que reúne la dirección y la clave, y que encontrarás en API & access, en la ventana del Server. El dispositivo del Server debe seguir encendido, sin entrar en suspensión y conectado.',
        },
        {
          question: '¿El Server tiene una API de LLM local?',
          answer:
            'Sí. Otros programas del dispositivo del Server pueden usar los modelos a través de una API compatible con OpenAI en http://127.0.0.1:7283/v1, con el token de API & access. La dirección solo funciona en ese dispositivo, así que los demás dispositivos usan el Server a través de Hearthscale. La API es compatible con Chat Completions y la Responses API de OpenAI y con la Messages API de Anthropic.',
        },
        {
          question: '¿Puedo ejecutar el Server en Docker?',
          answer:
            'Sí. La imagen hearthscale/server se ejecuta en dispositivos x86 de 64 bits (x64) y guarda los modelos y los ajustes en un solo volumen. Para una tarjeta gráfica NVIDIA, instala NVIDIA Container Toolkit en el host; para una tarjeta AMD o Intel, pasa /dev/dri al contenedor. Sin tarjeta gráfica, los modelos se ejecutan en el procesador.',
        },
        {
          question: '¿Qué hardware necesita un servidor de IA en casa?',
          answer:
            'Un dispositivo de 64 bits con Windows 10 u 11, o Linux, que permanezca encendido: un dispositivo en suspensión no puede responder. Cuanta más memoria tenga la tarjeta gráfica, más grandes son los modelos que puede contener, y Explore indica si la tarjeta puede contener cada archivo antes de que lo descargues. Sin tarjeta gráfica, los modelos se ejecutan en el procesador.',
        },
        {
          question: '¿Hearthscale Server funciona en Mac?',
          answer:
            'Todavía no. Hearthscale Server funciona en Windows 10 y 11 y en Linux, de 64 bits.',
        },
        {
          question: '¿Hearthscale Server es gratis?',
          answer:
            'Sí, igual que Hearthscale, y no requiere cuenta. Durante el acceso anticipado, el Server también es gratis en el trabajo.',
        },
      ],
    },
    agent: {
      h1: 'Un agente de IA local para tu dispositivo.',
      lead: [
        'Pídele a Ash, un agente de IA gratuito, que trabaje con tus archivos, documentos y código.',
        'Privado, con un modelo en tu propio dispositivo.',
      ],
      points: [
        {
          title: 'Un agente de IA que se ejecuta en local.',
          body: 'Ash funciona con un modelo de chat capaz de usar herramientas, como leer un archivo o ejecutar un comando, en este dispositivo o en otro con Hearthscale Server. Con un modelo local, tus prompts y archivos se quedan en tus dispositivos, y puedes trabajar sin conexión a internet. Solo la investigación web y los conectores a servicios en línea la necesitan.',
        },
        {
          title: 'Pregunta por tus archivos y tus cifras.',
          body: 'Ash lee los archivos de tu carpeta personal y de las carpetas que adjuntes a una conversación. Para un total, una media o un gráfico, Ash escribe un pequeño programa en Python que lee el archivo CSV o la hoja de cálculo, y después da la cifra con el periodo y el número de filas en que se basa. Prueba con “¿Cuánto gasté en el supermercado el mes pasado? La exportación está en Descargas.”',
        },
        {
          title: 'Crea documentos y ordena carpetas.',
          body: 'Pide un archivo de Word, Excel o PowerPoint, y Ash lo crea y después vuelve a leer el archivo guardado para comprobarlo con tu petición. Para ordenar una carpeta, Ash clasifica los archivos por tipo, encuentra los duplicados por su contenido y cuenta los archivos al final, para que no se pierda ninguno. Ash solo elimina un duplicado cuando se lo pides. Prueba con “Mueve las facturas de mi carpeta Descargas a una carpeta llamada Facturas.”',
        },
        {
          title: 'Investiga en la web, con fuentes.',
          body: 'Con la app Browser, que se instala con Ash, cada pregunta se divide en otras más pequeñas, de dos a cinco, y Ash lee páginas web para cada una. Un hallazgo solo se queda en el informe si la cita en la que se basa está en una página que Ash ha leído, y cada hallazgo enlaza a esa página. Prueba con “Investiga qué tal funcionan las bombas de calor en casas antiguas con radiadores.”',
        },
        {
          title: 'Un agente de programación local.',
          body: 'Dale a Ash la carpeta de un repositorio con acceso de lectura y escritura, y describe el cambio y cómo comprobarlo. Revisa los cambios en Diff, comenta líneas para tu siguiente mensaje y ejecuta tus propios comandos en Terminal, junto a la conversación. Prueba con “Busca dónde se configuran los tiempos de espera de las solicitudes, mejora el mensaje de error y muéstrame los archivos modificados.”',
        },
        {
          title: 'Un entorno aislado y los niveles de permisos que elijas.',
          body: 'Los comandos se ejecutan en un entorno aislado que los limita a las carpetas con las que trabaja Ash. En Supervised, el nivel con el que empieza una instalación nueva, Ash pregunta antes de cada paso que quede fuera del acceso que diste. En Auto, una revisión comprueba ese paso y rechaza lo que no la supera; en Full access, el paso se ejecuta.',
        },
      ],
      steps: {
        title: 'De la instalación a la primera tarea.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale para Windows o Linux y sigue los primeros pasos. Descarga un modelo recomendado cuando la configuración te lo ofrezca, o más adelante desde el selector de modelos.',
          },
          {
            title: 'Instala Ash.',
            body: 'Elige Marketplace en la barra lateral, abre Ash y elige Install. El Browser viene con Ash para la investigación web; desactívalo en la tarjeta de instalación si no lo quieres.',
          },
          {
            title: 'Dale una tarea a Ash.',
            body: 'Elige un modelo abajo a la derecha del cuadro de mensaje, escribe una petición y pulsa Intro. Empieza con una tarea cuyo resultado sea fácil de comprobar, como “Ayúdame a planificar tres cenas con arroz, espinacas, limones y garbanzos.”',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre Ash y los agentes de IA locales.',
      faq: [
        {
          question: '¿Hay algún agente de IA gratis para Windows?',
          answer:
            'Sí. Ash es gratis, como Hearthscale y las demás apps creadas por Hearthscale, y funciona en Windows 10 y 11 y en Linux. No necesitas cuenta, y el acceso anticipado es gratis para todos, también en el trabajo.',
        },
        {
          question: '¿Qué modelos puede usar Ash?',
          answer:
            'Cualquier modelo de chat capaz de usar herramientas: en este dispositivo, en otro con Hearthscale Server, en Ollama o LM Studio, o en un servicio en la nube que añadas. En Explore, en la ventana del Server, un icono en cada modelo indica si puede usar herramientas. Con un servicio en la nube, lo que envías va a ese servicio.',
        },
        {
          question: '¿Qué necesito para ejecutar un agente de IA local?',
          answer:
            'Windows 10 u 11, o Linux, en un dispositivo de 64 bits. La tarjeta gráfica es opcional; con una, las respuestas llegan más rápido. En Windows, el entorno aislado de los comandos necesita Windows 11 24H2 con la actualización de agosto de 2026 o posterior. En una versión anterior, Settings → Permissions muestra Not enforced, y los comandos se ejecutan con tu propio acceso.',
        },
        {
          question: '¿Ash funciona sin internet?',
          answer:
            'Sí, con un modelo local. Las preguntas sobre tus archivos, cifras, documentos y código funcionan sin conexión a internet. La investigación web sí la necesita, al igual que los conectores a servicios en línea y los modelos en la nube.',
        },
        {
          question: '¿Puede Ash controlar el ratón u otros programas?',
          answer:
            'No. Ash no mueve el ratón ni usa las ventanas de otros programas. Ash trabaja con archivos, con comandos en el entorno aislado y con la app Browser, donde puede hacer clic y escribir en páginas web, en una pestaña que puedes abrir junto a la conversación.',
        },
        {
          question: '¿Ash funciona en Mac?',
          answer:
            'Todavía no. Hearthscale y Ash funcionan en Windows 10 y 11 y en Linux, de 64 bits.',
        },
        {
          question: '¿Ash puede ejecutar tareas programadas?',
          answer:
            'Sí, con la app gratuita Schedules. Pídelo en una conversación, por ejemplo “Cada viernes a las 17:00, haz una lista de las tareas pendientes de mis notas de Documentos”, o crea la tarea en Schedules. Las tareas se ejecutan mientras Hearthscale está en marcha, incluso con la ventana cerrada.',
        },
        {
          question: '¿Ash recuerda cosas entre conversaciones?',
          answer:
            'Sí, dentro de un proyecto. Ash guarda allí notas sobre tu trabajo y las lee al inicio de cada conversación de ese proyecto. Lee, edita o desactiva las notas en Settings → Memory.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code y Codex con modelos locales.',
      lead: [
        'Usa tu agente de programación con un modelo de este dispositivo o de otro de tus dispositivos.',
        'Gratis, con un solo comando, y tu propia configuración se queda como está.',
      ],
      points: [
        {
          title: 'Un modelo local en lugar de uno en la nube.',
          body: 'Claude Code y Codex envían sus solicitudes a un modelo de tu Hearthscale Server, no a Anthropic ni a OpenAI. Tus prompts, tus archivos y las respuestas del modelo se quedan en tus dispositivos. La herramienta envía el token de la API de modelos, no las credenciales de tu cuenta de Claude o ChatGPT, así que no se aplican los límites de uso de tu plan.',
        },
        {
          title: 'El modelo en un dispositivo, la herramienta en otro.',
          body: 'Deja el modelo en un equipo de sobremesa con una tarjeta gráfica potente y trabaja en un portátil. La herramienta lee y modifica archivos y ejecuta sus comandos en el dispositivo con el que trabajas. Solo sus solicitudes al modelo van al otro dispositivo, a través de la conexión cifrada que Hearthscale ya usa entre tus dispositivos, sin abrir puertos. Ese otro dispositivo no tiene acceso a tus archivos, tus comandos ni tus credenciales.',
        },
        {
          title: 'Desde Settings o con un comando.',
          body: 'En Settings → Model API, elige un modelo en la tarjeta de Claude Code o de Codex, después Open in a folder… y selecciona la carpeta de tu proyecto. Tu aplicación de terminal predeterminada se abre en esa carpeta y la herramienta se ejecuta allí con ese modelo. En un terminal, hearthscale launch claude y hearthscale launch codex hacen lo mismo.',
        },
        {
          title: 'Tu propia configuración se queda como está.',
          body: 'Hearthscale no cambia ningún archivo de ninguna de las dos herramientas y solo configura la herramienta que inicia. Si inicias claude o codex directamente, mantienen tu configuración y tu cuenta de siempre.',
        },
        {
          title: 'El contexto del modelo, en cada inicio.',
          body: 'Cuando se inicia una herramienta, Hearthscale le pasa el contexto del modelo: el contexto con el que está cargado el modelo, o el que el Server del modelo prevé en la memoria libre. Así, la herramienta compacta una conversación larga antes de que el Server la rechace.',
        },
        {
          title: 'Para cualquier programa con una URL base.',
          body: 'La API de modelos es compatible con Chat Completions y la Responses API de OpenAI y con la Messages API de Anthropic, en http://127.0.0.1:7286, con un token. Cualquier programa que te permita configurar una URL base para la API de OpenAI o la de Anthropic puede usar tus modelos a través de ella mientras Hearthscale está en marcha.',
        },
      ],
      steps: {
        title: 'De la instalación a la primera tarea.',
        items: [
          {
            title: 'Instala Hearthscale y un modelo.',
            body: 'Descarga Hearthscale para Windows o Linux y sigue los primeros pasos. Después, descarga un modelo de chat capaz de usar herramientas: en Explore, en la ventana del Server, un icono en un resultado indica que el modelo puede usar herramientas.',
          },
          {
            title: 'Instala Claude Code o Codex.',
            body: 'Instala cada herramienta según las instrucciones de su desarrollador. Hearthscale encuentra cada una por su comando, claude o codex. Después de instalar una, abre un terminal nuevo.',
          },
          {
            title: 'Inicia la herramienta en tu proyecto.',
            body: 'Abre Settings → Model API y activa Let programs on this device use your models. Elige un modelo en la tarjeta de la herramienta, después Open in a folder… y selecciona la carpeta de tu proyecto. O ejecuta hearthscale launch claude en esa carpeta.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre Claude Code, Codex y los modelos locales.',
      faq: [
        {
          question: '¿Puedo usar Claude Code con un modelo local?',
          answer:
            'Sí. Hearthscale Server es compatible con la Messages API de Anthropic, la que usa Claude Code. Activa la API de modelos en Settings → Model API e inicia Claude Code desde esa página o con hearthscale launch claude, y sus solicitudes irán al modelo que elijas.',
        },
        {
          question: '¿Claude Code es gratis con un modelo local?',
          answer:
            'Hearthscale, Hearthscale Server y la API de modelos son gratis, y un modelo local no cuesta nada por solicitud. Claude Code envía el token de la API de modelos, no las credenciales de tu cuenta de Claude, así que no se aplican los límites de uso de tu plan.',
        },
        {
          question: '¿Qué modelo local debo usar con Claude Code?',
          answer:
            'Un modelo de chat capaz de usar herramientas, con un contexto de unos 64 000 tokens o más. Claude Code y Codex trabajan mediante llamadas a herramientas y envían instrucciones largas con cada solicitud. Un modelo más pequeño, o una cuantización más pequeña de ese modelo, deja espacio para un contexto más largo en la misma tarjeta gráfica.',
        },
        {
          question: '¿Puedo usar un modelo de otro dispositivo?',
          answer:
            'Sí. La API de modelos ofrece los modelos de chat de cada Hearthscale Server que usa este dispositivo: los Server de tu cuenta y los Server que añadiste y que aceptaron este dispositivo. El ID de un modelo de otro dispositivo incluye el nombre de ese dispositivo, como qwen3.6-35b-a3b@desk. Ese dispositivo debe estar encendido y con su Server en marcha.',
        },
        {
          question: '¿Codex también funciona con modelos locales?',
          answer:
            'Sí. Codex usa la Responses API de la API de modelos, a través de un proveedor llamado hearthscale que hearthscale launch codex pasa como opciones de --config. Las opciones solo se aplican a esa ejecución, y si inicias codex directamente, mantiene tu configuración habitual.',
        },
        {
          question: '¿Claude Code sigue enviando algo a Anthropic?',
          answer:
            'Tus prompts, tus archivos y las respuestas del modelo solo van a tus Server. Claude Code sigue haciendo algunas solicitudes propias, como las métricas de uso y la búsqueda de actualizaciones. La guía completa muestra los dos ajustes que las desactivan.',
        },
        {
          question: '¿Se siguen aplicando las solicitudes de permiso de Claude Code?',
          answer:
            'Sí. Claude Code y Codex se ejecutan como tus propios programas, fuera del entorno aislado y de los niveles de permisos de Hearthscale, y se aplican sus propias solicitudes de permiso.',
        },
        {
          question: '¿Funciona en Mac?',
          answer: 'Todavía no. Hearthscale funciona en Windows 10 y 11 y en Linux, de 64 bits.',
        },
      ],
    },
    dictation: {
      h1: 'Dictado por voz, sin internet.',
      lead: [
        'Mantén pulsada una tecla y habla, y el texto aparece donde estés escribiendo.',
        'Voz a texto gratis para Windows y Linux, en tu propio dispositivo.',
      ],
      points: [
        {
          title: 'De voz a texto en cualquier programa.',
          body: 'Mantén pulsadas las teclas Ctrl+Shift+Space en un documento, un correo, un chat o un terminal, y habla. Suelta, y el texto aparece donde estabas escribiendo. Con un modelo de voz en streaming, las palabras aparecen mientras hablas. Elige otras teclas en Settings, o una sola tecla, como Right Ctrl.',
        },
        {
          title: 'Voz a texto sin conexión.',
          body: 'Hearthscale Server ejecuta el modelo de voz en tu propio dispositivo, así que puedes dictar sin conexión a internet. El audio se queda en la memoria hasta que aparece el siguiente texto. Solo se usa un modelo en la nube si eliges uno para Dictation.',
        },
        {
          title: 'Texto limpio, no una transcripción en bruto.',
          body: 'Clean up elimina las muletillas y los falsos comienzos, conserva tu última corrección y arregla la puntuación, con un modelo de chat en tu dispositivo. El estilo se adapta al programa en el que escribes: un chat, un correo o una herramienta de programación. Sin modelo de chat, los sonidos como “mmm” y “ehm” se eliminan igualmente.',
        },
        {
          title: 'Tus nombres y términos, bien escritos.',
          body: 'Añade al diccionario los nombres y términos que dices. Para una palabra que siempre sale mal, escribe una línea como “Parakeet = para keet”. Con un modelo de voz que tenga traducción, Translate to English te da el texto en inglés desde cualquier idioma.',
        },
        {
          title: 'Elige tu modelo de voz.',
          body: 'Elige tus idiomas, y la lista muestra los modelos de voz para ellos, como Whisper y Parakeet. Cada fila muestra una nota de la A a la F según los errores, y cuánto se tardó en procesar 30 segundos de voz en un hardware de referencia. Get more models abre Hearthscale Server, con los modelos de voz para tus idiomas.',
        },
        {
          title: 'Dictado por voz en Linux.',
          body: 'Dictation funciona en X11 y Wayland. La primera vez, escribe tu contraseña para dar a Hearthscale acceso al teclado. El texto entra a través del portapapeles, que se restaura un momento después. En un terminal, Right Ctrl o un botón del ratón funcionan bien como tecla, porque allí no escriben nada.',
        },
      ],
      steps: {
        title: 'Empieza a dictar en tres pasos.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale para Windows 10 u 11, o Linux. Es gratis, no requiere cuenta e incluye Hearthscale Server, que ejecuta el modelo de voz.',
          },
          {
            title: 'Instala Dictation.',
            body: 'En Hearthscale, abre el Marketplace, elige Dictation y después Install. Dictation es gratis y no tiene ninguna ventana que abrir: las teclas funcionan en todos los programas.',
          },
          {
            title: 'Descarga un modelo y habla.',
            body: 'Descarga el modelo de voz que la introducción te ofrece para tu idioma y, si quieres, un modelo de chat para limpiar el texto. Después, mantén pulsadas Ctrl+Shift+Space, habla y suelta.',
          },
        ],
      },
      compare: {
        title: 'Dictation frente a otras opciones.',
        note: 'Según las páginas de cada fabricante, consultadas el 16 de noviembre de 2026. La escritura por voz viene con Windows, Wispr Flow también funciona en Mac y en móviles, y con Dragon también puedes controlar el dispositivo con la voz.',
        columns: ['Dictation', 'Escritura por voz de Windows', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'Dónde se convierte la voz en texto',
            cells: [
              'En tu dispositivo',
              'En el servicio en línea de Microsoft',
              'En la nube de Wispr',
              'En el dispositivo',
            ],
          },
          {
            label: 'Sin conexión a internet',
            cells: ['Funciona', 'No funciona', 'No funciona', 'Funciona una vez activado'],
          },
          {
            label: 'Sistemas',
            cells: ['Windows y Linux', 'Windows', 'Mac, Windows, iPhone y Android', 'Windows'],
          },
          {
            label: 'Precio',
            cells: [
              'Gratis',
              'Incluida en Windows',
              'Gratis con un límite semanal de palabras, o 15 USD al mes',
              'Licencia de pago',
            ],
          },
          {
            label: 'Comandos de voz',
            cells: [
              'No',
              'Ediciones, como “elimina eso”',
              'Reescribe el texto seleccionado, en Pro',
              'Comandos y macros para cualquier programa',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: Escritura por voz en Windows',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: Precios', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: Control de datos', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: Cómo usar Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: Ficha técnica de Dragon Professional v16',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre el dictado por voz.',
      faq: [
        {
          question: '¿Hay algún software de dictado por voz gratis para Windows?',
          answer:
            'Sí. Dictation es gratis, igual que Hearthscale, y no requiere cuenta. Los dos funcionan en Windows 10 y 11 y en Linux, de 64 bits.',
        },
        {
          question: '¿Funciona la voz a texto sin internet en Windows 11?',
          answer:
            'Con Dictation, sí: una vez descargado el modelo de voz, puedes desconectarte de internet. La escritura por voz de Windows, que se abre con la tecla Windows+H, necesita conexión, porque usa el reconocimiento de voz en línea de Microsoft.',
        },
        {
          question: '¿Cómo paso de voz a texto en mi dispositivo?',
          answer:
            'Mantén pulsadas Ctrl+Shift+Space en cualquier lugar donde puedas escribir, desde un procesador de textos hasta un navegador o un terminal; después, habla y suelta. Un campo de contraseña nunca se lee, y lo que dictes en uno no se guarda en History.',
        },
        {
          question: '¿En qué idiomas puedo dictar?',
          answer:
            'En los idiomas del modelo de voz que elijas. Elige tus idiomas en Models, en Settings → Apps → Dictation, y la lista muestra los modelos para ellos. La propia app Hearthscale está en inglés.',
        },
        {
          question: '¿Necesito una tarjeta gráfica para pasar de voz a texto?',
          answer:
            'No. Hearthscale Server ejecuta los modelos Whisper en el procesador. Con una tarjeta gráfica, la limpieza del texto con un modelo de chat es más rápida.',
        },
        {
          question: '¿El dictado por voz funciona en Wayland?',
          answer:
            'Sí. Las teclas funcionan igual en X11 y en Wayland. En Wayland no se sabe qué programa está en primer plano, así que el texto no se adapta a él.',
        },
        {
          question: '¿Dónde se guarda mi historial de dictado?',
          answer:
            'En tu dispositivo. History guarda cada dictado para que puedas volver a copiarlo, y se abre desde Settings o desde el icono de la bandeja del sistema. Si desactivas Keep history, el historial se elimina.',
        },
        {
          question: '¿Hay una versión para Mac?',
          answer:
            'Todavía no. Hearthscale está disponible para Windows 10 y 11 y para Linux, de 64 bits.',
        },
      ],
    },
    meetingNotes: {
      h1: 'Notas de reuniones con IA, sin bot en la llamada.',
      lead: [
        'Cada palabra mientras se habla, y notas claras cuando termina la reunión.',
        'En tu propio dispositivo, para Windows y Linux. Gratis y sin cuenta.',
      ],
      points: [
        {
          title: 'Una IA que toma notas, sin bot.',
          body: 'Las dos partes de la llamada se escuchan a través de tu micrófono y del sonido que reproduce tu dispositivo. Nada se une a la reunión, así que funciona con cualquier programa de llamadas, y también en una reunión presencial. Cuando un programa de llamadas empieza a usar tu micrófono, se te pregunta si quieres tomar notas.',
        },
        {
          title: 'Notas con la forma de tu reunión.',
          body: 'Escribe puntos breves en My notes mientras la gente habla y después elige Stop. Tus puntos y la transcripción se convierten en notas ordenadas en las secciones de un tipo de reunión, como una reunión uno a uno o una llamada de ventas. Tus propias palabras se quedan tal como las escribiste, y la hora que aparece tras cada línea añadida abre ese momento de la transcripción.',
        },
        {
          title: 'Transcripción en directo, con nombres.',
          body: 'Cada línea aparece mientras la gente habla, con quién la dijo y cuándo. Pon nombre a un interlocutor una vez, y todas sus líneas lo llevarán. Para distinguir las voces hace falta un modelo de hablantes, llamado modelo de diarización, que es opcional.',
        },
        {
          title: 'Pregunta por una reunión o por todas.',
          body: 'Ask responde preguntas sobre una reunión, o sobre todas desde la página de inicio. Guarda las peticiones que haces a menudo, como un correo de seguimiento o los próximos pasos, y escribe / para usar una. Search encuentra reuniones por su título, sus notas o su transcripción.',
        },
        {
          title: 'Transcribe la grabación de una reunión.',
          body: '¿Ya tienes una grabación? Elige Transcribe a recording y selecciona el archivo de audio. Se convierte en una reunión como cualquier otra, con transcripción y notas.',
        },
        {
          title: 'Transcripción de reuniones local y sin internet.',
          body: 'Con los modelos de transcripción y de chat en tu dispositivo, la transcripción y las notas no necesitan conexión a internet. El audio no se guarda: cada reunión es una carpeta de archivos de texto (Markdown) en tu dispositivo. Nada sale de él a menos que elijas un modelo en la nube.',
        },
      ],
      steps: {
        title: 'Tus primeras notas en tres pasos.',
        items: [
          {
            title: 'Descarga Hearthscale.',
            body: 'Hearthscale es gratis para Windows 10 y 11 y para Linux, y no requiere cuenta. Hearthscale Server, que se instala con él, ejecuta los modelos.',
          },
          {
            title: 'Añade Meeting notes.',
            body: 'Instala Meeting notes desde el Marketplace. La introducción te ofrece un modelo de transcripción y un modelo de chat recomendados para tu dispositivo: descarga los dos.',
          },
          {
            title: 'Graba una reunión.',
            body: 'Abre Meeting notes desde la barra lateral y elige Record. Elige Stop cuando termine la reunión, y aparecerán tus notas.',
          },
        ],
      },
      compare: {
        title: 'Meeting notes frente a otras opciones.',
        note: 'Según las páginas de cada fabricante, consultadas el 16 de noviembre de 2026. Otter, Granola y Fireflies también funcionan en Mac y en móviles, y permiten compartir notas con un equipo.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Graba sin bot en la llamada',
            cells: ['Sí', 'Sí, en la app de escritorio', 'Sí', 'Sí, en la app de escritorio'],
          },
          {
            label: 'Dónde se convierte la voz en texto',
            cells: ['En tu dispositivo', 'En la nube', 'En la nube', 'En la nube'],
          },
          {
            label: 'Sin conexión a internet',
            cells: [
              'Funciona',
              'Graba, y transcribe al recuperar la conexión',
              'La transcripción necesita conexión',
              'La transcripción necesita conexión',
            ],
          },
          {
            label: 'Sistemas',
            cells: [
              'Windows y Linux',
              'Mac, Windows, iPhone, Android y Chrome',
              'Mac, Windows, iPhone y Android',
              'Mac, Windows, iPhone, Android y Chrome',
            ],
          },
          {
            label: 'Plan gratuito',
            cells: [
              'Gratis, sin límite de minutos',
              '300 minutos al mes, 30 minutos por reunión',
              'Las notas de más de 30 días requieren un plan de pago',
              'Resúmenes con IA limitados, 400 minutos de almacenamiento',
            ],
          },
          { label: 'Cuenta', cells: ['No es necesaria', 'Necesaria', 'Necesaria', 'Necesaria'] },
        ],
        sources: [
          { label: 'Otter: Precios', url: 'https://otter.ai/pricing' },
          { label: 'Otter: Página de inicio', url: 'https://otter.ai/' },
          { label: 'Otter: App de escritorio', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Ayuda de Otter: Grabar sin conexión',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: Página de inicio', url: 'https://www.granola.ai/' },
          { label: 'Granola: Precios', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: Seguridad', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: Precios', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: App de escritorio', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: Lanzamiento de la app de escritorio',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Guía de Fireflies: Subir archivos en la app móvil',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre las notas de reuniones con IA.',
      faq: [
        {
          question: '¿Se une un bot a mi reunión?',
          answer:
            'No. Nada se une a la llamada, así que los demás no ven ningún bot ni ningún participante de más. Tu propio dispositivo graba la reunión.',
        },
        {
          question: '¿Funciona con Zoom, Microsoft Teams y Google Meet?',
          answer:
            'Sí, y con Webex, Zoho Meeting, Jitsi Meet, las huddles de Slack, Discord, WhatsApp y cualquier otro programa de llamadas, en un navegador o como app. El audio se toma de tu propio dispositivo, no del servicio de llamadas.',
        },
        {
          question: '¿Funciona en reuniones presenciales, clases y llamadas telefónicas?',
          answer:
            'Sí. En una sala, el micrófono de tu dispositivo graba a todas las personas que hablan cerca, así que una reunión presencial o una clase funciona como una llamada. Una llamada telefónica se capta completa cuando la haces con un programa de llamadas en tu dispositivo. Si la llamada es en otro teléfono, solo se graba lo que oye el micrófono de tu dispositivo.',
        },
        {
          question: '¿Necesito consentimiento para grabar una reunión?',
          answer:
            'Pregunta siempre. Avisa a todos de que tomas notas a partir de una grabación y obtén su consentimiento antes de elegir Record. Como no se une ningún bot a la llamada, los demás no ven ninguna señal de la grabación. Las normas sobre grabaciones varían de un país a otro.',
        },
        {
          question: '¿Puedo usarlo en reuniones con pacientes o clientes?',
          answer:
            'Con los modelos en tu dispositivo, el audio, la transcripción y las notas se quedan en él, y el audio no se guarda. Con un modelo en otro de tus dispositivos, lo que ese modelo necesita va allí mediante una conexión cifrada. Con un modelo en la nube, va al proveedor. Los datos de uso nunca contienen tus conversaciones ni tus archivos, y puedes desactivar su envío en Settings → Privacy.',
        },
        {
          question: '¿Hay alguna IA gratis para tomar notas de reuniones sin límites?',
          answer:
            'Meeting notes es gratis y no requiere cuenta. No hay minutos que contar ni límite de reuniones, porque todo el trabajo se hace en tu propio dispositivo.',
        },
        {
          question: '¿Qué idiomas puede transcribir?',
          answer:
            'Los del modelo de transcripción que elijas. En Settings → Apps → Meeting notes, elige tus idiomas en Models y, después, un modelo para ellos. Los menús de Hearthscale están en inglés.',
        },
        {
          question: '¿Qué necesito para usarlo?',
          answer:
            'Windows 10 u 11, o Linux, en un dispositivo de 64 bits. La introducción te ofrece los modelos recomendados para tu dispositivo. Las notas de un modelo de chat de menos de unos 4000 millones de parámetros, una medida del tamaño de un modelo, suelen repetir la transcripción, así que elige uno más grande si tu dispositivo puede ejecutarlo.',
        },
        {
          question: '¿Hay una versión para Mac?',
          answer:
            'Todavía no. Hearthscale y Meeting notes funcionan en Windows 10 y 11 y en Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Crea y edita imágenes con IA local.',
      lead: [
        'Escribe lo que quieres ver, y la imagen se crea en tu propio dispositivo.',
        'Gratis para Windows y Linux, sin créditos y sin cuenta.',
      ],
      points: [
        {
          title: 'Imágenes a partir de unas pocas palabras.',
          body: 'Describe la imagen y elige Make. Elige el formato y el tamaño y, si quieres, añade un estilo como Photo, Watercolour o Pixel art. Después, cambia una imagen un poco o mucho, o crea otras parecidas.',
        },
        {
          title: 'Edita tus fotos con palabras.',
          body: 'Abre una foto tuya, o una imagen que hayas creado, y di qué quieres cambiar, como la estación del año o la luz. Para cambiar una parte, márcala con el pincel o con un recuadro y di qué va ahí; todo lo que queda fuera de las marcas se queda como estaba. Con un modelo hecho para editar, como Qwen-Image-Edit o FLUX.1 Kontext, una sola pulsación elimina todo el texto o el fondo. También puedes ampliar una imagen más allá de sus bordes, o escalarla a una copia más grande y nítida.',
        },
        {
          title: 'Ejecuta Stable Diffusion y FLUX en local.',
          body: 'Hearthscale Server ejecuta, entre otras, las familias de modelos de imagen Stable Diffusion, FLUX, Qwen-Image y Z-Image, con modelos como FLUX 3 Image Klein y Qwen-Image 2.1. Elige un modelo en el selector que hay bajo el prompt, o busca desde el Server en Hugging Face, el sitio donde se comparten los modelos abiertos. Compara de dos a cuatro modelos con las mismas palabras, uno al lado de otro, para elegir el que más te guste.',
        },
        {
          title: 'Un generador de imágenes con IA sin internet.',
          body: 'Después de las primeras descargas, Image studio no necesita conexión a internet. Tus palabras e imágenes solo van a tus propios Hearthscale Server, nunca a un servicio en la nube, y las imágenes se quedan en la carpeta de Image studio.',
        },
        {
          title: 'Comprueba qué puede ejecutar tu dispositivo.',
          body: 'Nunca se recomienda un modelo demasiado grande para tu dispositivo. Antes de descargar un archivo en el Server, una marca debajo de él indica si tu tarjeta gráfica puede contener el modelo entero o solo una parte, o si el archivo probablemente es demasiado grande para tu dispositivo.',
        },
        {
          title: 'Usa la tarjeta gráfica de otro dispositivo.',
          body: 'Las imágenes se crean en este dispositivo o en un Hearthscale Server que hayas vinculado con él. Vincula un portátil con el Server de tu equipo de sobremesa y crea imágenes en el portátil con la tarjeta gráfica del sobremesa. La conexión entre ellos tiene cifrado de extremo a extremo.',
        },
      ],
      steps: {
        title: 'Tu primera imagen en tres pasos.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale para Windows 10 u 11, o Linux de 64 bits, y ábrelo. Hearthscale Server viene incluido e instala los programas que ejecutan los modelos de imagen, así que no hay nada que configurar. El primer inicio necesita conexión a internet.',
          },
          {
            title: 'Instala Image studio.',
            body: 'Abre Image studio en el Marketplace y elige Install. Image studio es gratis y no requiere cuenta.',
          },
          {
            title: 'Descarga un modelo y elige Make.',
            body: 'La primera vez que abras Image studio, descarga el modelo de imagen recomendado para tu dispositivo. Después, escribe lo que quieres ver y elige Make.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre crear imágenes con IA local.',
      faq: [
        {
          question: '¿Este generador de imágenes con IA es gratis?',
          answer:
            'Sí. Hearthscale e Image studio son gratis y no requieren cuenta. Las imágenes se crean en tu propio dispositivo, así que no hay créditos que comprar ni límite de imágenes.',
        },
        {
          question: '¿Puedo generar imágenes con IA sin internet?',
          answer:
            'Sí. Solo necesitas conexión a internet para instalar Hearthscale e Image studio y para descargar modelos. Después, desconéctate: crear y editar imágenes sigue funcionando.',
        },
        {
          question: '¿Necesito una tarjeta gráfica (GPU)?',
          answer:
            'No, pero con una las imágenes tardan menos. Sin tarjeta gráfica, las imágenes se crean en el procesador. En Windows con una tarjeta gráfica NVIDIA, el Server instala en segundo plano una compilación más rápida para esa tarjeta.',
        },
        {
          question: '¿Qué modelos de imagen puedo usar?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL y 3, FLUX.1, FLUX.1 Kontext y FLUX.2, Qwen-Image y Qwen-Image-Edit, Z-Image Turbo y las demás familias de stable-diffusion.cpp, el programa de Hearthscale Server que ejecuta los modelos de imagen. El Server encuentra los archivos adicionales que necesita cada modelo, como un codificador de texto, y los descarga con él.',
        },
        {
          question: '¿Cómo ejecuto Stable Diffusion en local en Windows?',
          answer:
            'Instala Hearthscale e Image studio. Después, elige Get more models en el selector de modelos de Image studio y descarga en el Server un modelo de Stable Diffusion de Hugging Face. Hearthscale Server instala el programa que lo ejecuta, así que no hay nada que instalar a mano ni ningún grafo de nodos que montar. Elige el archivo .safetensors o GGUF del modelo, porque un archivo .ckpt no se puede leer.',
        },
        {
          question: '¿Puedo usar las imágenes con fines comerciales?',
          answer:
            'Depende de la licencia del modelo con el que creaste la imagen. Algunas licencias permiten el uso comercial y otras lo limitan. Cuando la licencia de un modelo limita el uso comercial, una nota en el selector de modelos indica esa licencia. Lee la licencia en la página del modelo en Hugging Face antes de vender o publicar una imagen.',
        },
        {
          question: '¿Funciona en Linux o en Mac?',
          answer:
            'En Linux, sí. En Mac, todavía no. Hearthscale funciona en Windows 10 y 11 y en Linux de 64 bits, e Image studio funciona en ambos, salvo en la versión de Windows on Arm, donde la imagen, la música y el video están desactivados.',
        },
      ],
    },
    imageEditor: {
      h1: 'Edita fotos con IA, en tu propio dispositivo.',
      lead: [
        'Di qué quieres cambiar, o marca una parte y di qué va ahí.',
        'Gratis para Windows y Linux, sin créditos y sin cuenta.',
      ],
      points: [
        {
          title: 'Edita una foto con palabras.',
          body: 'Abre una foto tuya, o una imagen que hayas creado, y escribe qué quieres cambiar, como «una noche de tormenta con olas altas». La imagen cambiada se guarda en tu biblioteca junto a la original. Elige Before and after y desliza una línea sobre la imagen para comparar las dos.',
        },
        {
          title: 'Cambia una parte y conserva el resto.',
          body: 'Marca una parte con el pincel o con un recuadro, en hasta cuatro colores, y di qué va en cada color. Una sola pulsación cambia las zonas una tras otra, y cada píxel fuera de las marcas se queda como estaba. Soft edge funde el cambio con la imagen, e Invert marca todo lo que no has marcado.',
        },
        {
          title: 'Elimina objetos, texto y fondos.',
          body: 'Para eliminar algo, como un desconocido en la playa, márcalo y no escribas nada. Con un modelo hecho para editar, una sola pulsación elimina todo el texto, la interfaz de un juego o de una app, o el fondo, y deja el motivo principal sobre un blanco liso.',
        },
        {
          title: 'Añade algo de otra foto.',
          body: 'Con un modelo hecho para editar, añade imágenes a las que se refieran tus palabras: la foto de una camisa para una persona que has marcado, o de una lámpara para un rincón vacío. Añádelas a toda la imagen o a una sola zona marcada.',
        },
        {
          title: 'Extiende y amplía una foto.',
          body: 'Extiende una imagen más allá de sus bordes, por los lados que elijas, para convertir un retrato en un fondo de pantalla ancho. Enlarge crea una copia más grande y nítida con un modelo de escalado como Real-ESRGAN. Si no tienes ninguno, descarga el recomendado para tu dispositivo.',
        },
        {
          title: 'Elige un modelo hecho para editar.',
          body: 'Modelos como FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit y Qwen-Image 2.1 están hechos para editar. Elige uno en el selector que hay bajo el prompt, o busca más en Hugging Face, el sitio donde se comparten los modelos abiertos. En un portátil, puedes usar la tarjeta gráfica de otro dispositivo que hayas vinculado con él.',
        },
        {
          title: 'Un editor de fotos con IA sin internet.',
          body: 'Después de las primeras descargas, Image studio no necesita conexión a internet. Tus fotos y tus palabras solo van a tus propios Hearthscale Server, nunca a un servicio en la nube, así que no hay colas ni límite diario.',
        },
      ],
      steps: {
        title: 'Tu primera edición en tres pasos.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale para Windows 10 u 11, o Linux de 64 bits, y ábrelo. Hearthscale Server viene incluido e instala los programas que ejecutan los modelos de imagen, así que no hay nada que configurar. El primer inicio necesita conexión a internet.',
          },
          {
            title: 'Instala Image studio y un modelo.',
            body: 'Abre Image studio en el Marketplace y elige Install. Después, elige Get more models en el selector de modelos y descarga un modelo hecho para editar, como FLUX.2 klein 4B.',
          },
          {
            title: 'Abre una foto y di qué quieres cambiar.',
            body: 'Elige Open a picture junto al prompt. Escribe qué quieres cambiar, como «Quita la bicicleta de la pared», y elige Change the picture. Con Save as… guardas el resultado donde quieras.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre editar fotos con IA local.',
      faq: [
        {
          question: '¿Este editor de imágenes con IA es gratis?',
          answer:
            'Sí. Hearthscale e Image studio son gratis y no requieren cuenta. Las fotos se editan en tu propio dispositivo, así que no hay créditos que comprar ni límite de cambios.',
        },
        {
          question: '¿Puedo editar fotos con IA sin internet?',
          answer:
            'Sí. Solo necesitas conexión a internet para instalar Hearthscale e Image studio y para descargar modelos. Después, desconéctate: la edición sigue funcionando.',
        },
        {
          question: '¿Se suben mis fotos a internet?',
          answer:
            'No. Una foto solo va a Hearthscale Server en tu propio dispositivo, o al Server de otro dispositivo que hayas vinculado con él, a través de una conexión con cifrado de extremo a extremo. Image studio guarda una copia en su propia carpeta, y la foto que abriste no cambia.',
        },
        {
          question: '¿Cómo elimino una persona o un objeto de una foto?',
          answer:
            'Abre la foto en Image studio y pinta sobre la persona o el objeto con el pincel, o traza un recuadro alrededor. No escribas nada para esa zona y elige Remove 1 area.',
        },
        {
          question: '¿Cómo quito el fondo de una foto?',
          answer:
            'Abre la foto, elige un modelo hecho para editar, como FLUX.2 klein, y después Remove the background. El motivo principal se queda, sobre un fondo blanco liso, no transparente.',
        },
        {
          question: '¿Hay una alternativa gratuita y local al relleno generativo de Photoshop?',
          answer:
            'Sí. En Image studio, marca una parte de una foto y di qué va ahí: solo cambia esa parte, en tu propio dispositivo. Image studio es gratis, y el código de la app es abierto, con licencia MIT. Los cambios se hacen con modelos de IA; no hay capas ni herramientas de color, como en un editor de fotos completo.',
        },
        {
          question: '¿Qué archivos de imagen puedo abrir?',
          answer:
            'PNG, JPEG y WebP. Una foto se abre como una copia de un megapíxel aproximadamente como máximo, por ejemplo de 1024 × 1024, el tamaño para el que están hechos los modelos de imagen, y cada imagen se guarda como archivo PNG. Para ampliarla, elige Enlarge.',
        },
        {
          question: '¿Necesito una tarjeta gráfica (GPU)?',
          answer:
            'No, pero con una las imágenes tardan menos. Sin tarjeta gráfica, las imágenes se crean en el procesador. En Windows con una tarjeta gráfica NVIDIA, el Server instala en segundo plano una compilación más rápida para esa tarjeta.',
        },
        {
          question: '¿Funciona en Linux o en Mac?',
          answer:
            'En Linux, sí. En Mac, todavía no. Hearthscale funciona en Windows 10 y 11 y en Linux de 64 bits, e Image studio funciona en ambos, salvo en la versión de Windows on Arm, donde la imagen, la música y el video están desactivados.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Crea canciones con IA en tu propio dispositivo.',
      lead: [
        'Describe una canción con unas pocas palabras y dale forma en las pistas de Music studio.',
        'Gratis, sin internet y sin cuenta.',
      ],
      points: [
        {
          title: 'Un generador de canciones con IA gratis.',
          body: 'Describe una canción, elige un estilo y elige Make. Cada pieza nueva puede llegar en hasta cuatro tomas: escucha cada una y quédate con la que te guste. Para una canción con voz, escribe la letra por secciones, o elige Write lyrics para obtener un borrador de tu modelo de chat.',
        },
        {
          title: 'Cambia cualquier parte de una canción.',
          body: 'Cambia el estilo de un clip, rehaz algunos de sus compases, alárgalo o añade un instrumento. Cada modelo musical hace cosas distintas, y solo aparece lo que puede hacer el modelo elegido. Con un modelo de chat, también puedes escribir qué cambiar junto a la línea de tiempo, y deshacer cada cambio en un solo paso.',
        },
        {
          title: 'Mézclala en pistas.',
          body: 'Mueve, repite en bucle, recorta, corta y aplica fundidos a los clips, y ajusta el volumen y el panorama de cada pista. Importa una grabación o graba desde tu micrófono con cuenta atrás. Guarda un clip como fragmento y suéltalo en otra canción, con el tempo y la tonalidad de esa canción. Exporta la canción como archivo WAV, o cada pista como un archivo independiente.',
        },
        {
          title: 'Separa una canción en stems.',
          body: 'Arrastra un archivo WAV, MP3, FLAC, OGG o M4A a Music studio, abre el menú del clip y elige Split into stems. La voz, la batería, el bajo y el resto van a pistas propias, así que puedes silenciar la voz o exportarla sola. La separación se hace en tu dispositivo sin límite de minutos, con el modelo de separación que elijas en la página de Music studio, en Settings → Apps, como HTDemucs.',
        },
        {
          title: 'Ejecuta ACE-Step 1.5 y otros modelos musicales.',
          body: 'Crea canciones con modelos como ACE-Step 1.5, Stable Audio 3 y MiniMax Music 3. En el selector junto a Make, consulta cuánta memoria necesita cada modelo y descarga uno que aún no esté en tu dispositivo.',
        },
        {
          title: 'Un generador de música con IA local.',
          body: 'Las canciones se crean con modelos musicales en tu propio dispositivo, o en un Hearthscale Server que hayas vinculado con él, nunca en un servicio en la nube. Tus canciones, versiones y fragmentos se quedan en la base de datos de Music studio, en tu dispositivo.',
        },
      ],
      steps: {
        title: 'De cero a una canción terminada.',
        items: [
          {
            title: 'Instala Hearthscale.',
            body: 'Descarga Hearthscale e instálalo en tu dispositivo con Windows o Linux. Incluye Hearthscale Server, que ejecuta los modelos musicales.',
          },
          {
            title: 'Instala Music studio.',
            body: 'Busca Music studio en el Marketplace y elige Install. Cuando se abra, elige Download en la tarjeta del modelo musical recomendado para tu dispositivo.',
          },
          {
            title: 'Describe una canción y elige Make.',
            body: 'Escribe unas pocas palabras, como “ritmo lo-fi cálido con piano suave y lluvia”, elige un estilo y elige Make. Quédate con la toma que te guste, y después mezcla la canción y expórtala.',
          },
        ],
      },
      compare: {
        title: 'Music studio frente a Suno.',
        note: 'Suno es un servicio en línea que funciona en un navegador, también en Mac, y en apps para iPhone y Android. Con Music studio, las canciones se crean en tu propio dispositivo. Los datos sobre Suno proceden de suno.com, consultado el 1 de diciembre de 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'Precio', cells: ['Gratis', 'Gratis', '10 USD al mes o 96 USD al año'] },
          {
            label: 'Créditos para canciones',
            cells: ['No se necesitan', '50 al día', '2500 al mes'],
          },
          {
            label: 'Descargas de canciones',
            cells: ['Exportación sin límite', 'Ninguna', '20 al mes'],
          },
          {
            label: 'Dónde se crean las canciones',
            cells: [
              'En tu dispositivo',
              'En el servicio en línea de Suno',
              'En el servicio en línea de Suno',
            ],
          },
          { label: 'Funciona sin internet', cells: ['Sí', 'No', 'No'] },
          {
            label: 'Dónde se usa',
            cells: [
              'Windows y Linux',
              'Navegador, iPhone y Android',
              'Navegador, iPhone y Android',
            ],
          },
          {
            label: 'Uso comercial',
            cells: [
              'Depende de la licencia del modelo',
              'No',
              'Sí, para las canciones descargadas',
            ],
          },
          { label: 'Separación de stems', cells: ['Sí', 'No', 'Sí'] },
        ],
        sources: [
          { label: 'Precios de Suno', url: 'https://suno.com/pricing' },
          { label: 'Suno: Inicio y preguntas', url: 'https://suno.com/' },
          { label: 'Condiciones del servicio de Suno', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre crear música con IA local.',
      faq: [
        {
          question: '¿Este generador de música con IA es gratis?',
          answer:
            'Sí. Hearthscale y Music studio no cuestan nada y no requieren cuenta. No hay créditos que comprar: el único límite de canciones es el tiempo que tarda tu dispositivo.',
        },
        {
          question: '¿Puedo crear música con IA sin internet?',
          answer:
            'Sí. Una vez descargados Hearthscale, Music studio y tus modelos, puedes crear, cambiar, separar y mezclar canciones sin conexión a internet.',
        },
        {
          question: '¿Puede crear canciones con voz?',
          answer:
            'Sí, con un modelo hecho para cantar, que necesita más memoria de la que tienen algunos dispositivos. Para música sin voz, activa Instrumental.',
        },
        {
          question: '¿Puedo usar las canciones con fines comerciales?',
          answer:
            'Solo en la medida en que lo permita la licencia del modelo musical. Las licencias varían de un modelo a otro, y los modelos cuya licencia limita el uso comercial están marcados en el selector de modelos. Lee la licencia en la página del modelo en Hugging Face antes de publicar o vender una canción.',
        },
        {
          question: '¿Hay alguna alternativa a Suno gratis y de código abierto?',
          answer:
            'Music studio es gratis, y su código es abierto, con licencia MIT. Las canciones se crean con modelos musicales que descargas, como ACE-Step 1.5, en tu propio dispositivo y no en un servicio en línea. La comparativa de esta página muestra en qué se diferencian Music studio y Suno.',
        },
        {
          question: '¿Puedo usarlo para separar la voz de una canción gratis?',
          answer:
            'Sí. Separa una canción en stems y después exporta solo la voz, o silénciala y practica con el resto. Music studio es gratis, igual que cada separación, sin límite de minutos ni de canciones.',
        },
        {
          question: '¿Necesito una tarjeta gráfica para crear música?',
          answer:
            'No, pero con una las canciones tardan menos. Hearthscale Server ejecuta ACE-Step y Stable Audio 3 con audio.cpp, un programa para modelos musicales con compilaciones para tarjetas gráficas y para usar solo el procesador.',
        },
        {
          question: '¿Music studio está disponible para Mac?',
          answer:
            'Todavía no. Music studio necesita Hearthscale, que funciona en Windows 10 y 11 y en Linux de 64 bits. La versión de Windows on Arm tiene la música desactivada.',
        },
      ],
    },
    files: {
      h1: 'Chatea con tus documentos, en tu propio dispositivo.',
      lead: [
        'Pregunta qué dicen tus PDF, archivos de Word y hojas de cálculo, y consulta la página en la que se basa cada respuesta.',
        'Gratis, privado y sin internet una vez descargados tus modelos.',
      ],
      points: [
        {
          title: 'Pregunta con tus propias palabras.',
          body: 'Añade una carpeta a File search, la búsqueda con IA integrada en Hearthscale, y pregunta a Ash, el asistente gratuito de Hearthscale. Ash busca en tus archivos por sus palabras y por su significado, lee los fragmentos que responden a la pregunta e indica el archivo y la página. Prueba con “¿Qué dice mi contrato de alquiler sobre las mascotas?”',
        },
        {
          title: 'Cada respuesta muestra sus fuentes.',
          body: 'Debajo de cada respuesta, Sources muestra todos los archivos que Ash ha leído, con una etiqueta para cada página. Haz clic en una página, y el archivo se abre por esa página en la app Files, junto a la conversación, para que puedas comprobar la respuesta por tu cuenta.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint y más.',
          body: 'Hearthscale lee el texto de los archivos PDF, Word, Excel, PowerPoint y de hojas de cálculo OpenDocument, y de archivos de texto como Markdown y CSV. Las páginas sin texto, como los escaneos, las lee el modelo de visión del Server en este dispositivo, un modelo diseñado para imágenes. Las fotos y otros archivos se encuentran por su nombre, carpeta, tamaño y fecha.',
        },
        {
          title: 'Una carpeta o todo el dispositivo.',
          body: 'Añade una carpeta, o todas las unidades fijas de este dispositivo. Hearthscale deja fuera las carpetas del sistema y de programas, los archivos ocultos y las carpetas que guardan contraseñas y perfiles de navegador. Ash busca en los lugares de tu carpeta personal y de las carpetas que adjuntes; para un lugar de otra unidad, elige Attach → Search in.',
        },
        {
          title: 'Búsqueda por significado, sin nada que configurar.',
          body: 'Un modelo de embeddings, un modelo que convierte el texto en números que representan su significado, permite que una búsqueda encuentre un fragmento por lo que dice, no solo por sus palabras exactas. Cuando añades tu primer lugar, tu Server descarga un modelo de embeddings recomendado y, en un dispositivo con tarjeta gráfica, también un modelo de reordenación (rerank), para que los mejores fragmentos aparezcan primero. No configuras ninguna base de datos ni escribes código.',
        },
      ],
      steps: {
        title: 'Haz tu primera pregunta.',
        items: [
          {
            title: 'Instala Hearthscale y Ash.',
            body: 'Descarga Hearthscale para Windows o Linux. Instala Ash desde el Marketplace de la barra lateral y elige un modelo de chat en el cuadro de mensaje.',
          },
          {
            title: 'Añade una carpeta a File search.',
            body: 'Abre Settings → File search, elige Add → Folder… y selecciona la carpeta. La búsqueda por palabras funciona en pocos minutos, y los significados llegan después.',
          },
          {
            title: 'Pregunta y comprueba las fuentes.',
            body: 'Empieza una conversación con Ash y haz tu pregunta. Debajo de la respuesta, haz clic en una página de Sources para leerla en el archivo.',
          },
        ],
      },
      faqNote: 'Preguntas frecuentes sobre chatear con tus documentos.',
      faq: [
        {
          question: '¿Puedo chatear con un PDF sin internet?',
          answer:
            'Sí. Adjunta el PDF a una conversación con Ash, o añade la carpeta del PDF a File search, y pregunta. Con un modelo local, el PDF se lee página a página en tu dispositivo, y ningún paso necesita conexión a internet.',
        },
        {
          question: '¿Qué es el RAG local?',
          answer:
            'RAG, generación aumentada por recuperación (retrieval-augmented generation), significa que primero se buscan los fragmentos de tus documentos que corresponden a una pregunta, y después se escribe la respuesta a partir de ellos. El RAG local hace la búsqueda y la respuesta en tus propios dispositivos, así que los documentos nunca van a un servicio en línea. En Hearthscale, File search encuentra los fragmentos y Ash responde a partir de ellos.',
        },
        {
          question: '¿Mis documentos salen de mi dispositivo?',
          answer:
            'No con modelos locales. El texto de tus archivos solo va a los Server que ejecutan tus modelos, en este dispositivo o en otro de tus dispositivos, y la conexión entre dispositivos está cifrada. Si eliges un servicio en la nube como modelo de Ash, los fragmentos que lee Ash van a ese servicio.',
        },
        {
          question: '¿Qué archivos no se leen?',
          answer:
            'Las fotos y otros archivos sin texto se encuentran por su nombre, carpeta, tamaño y fecha, no por lo que muestran. Los archivos que OneDrive guarda solo en línea no se descargan, y se omiten los documentos de más de 200 MiB y los archivos de texto de más de 20 MiB. Settings → File search muestra cada archivo que no se ha leído por completo, con el motivo.',
        },
        {
          question: '¿Hearthscale es una alternativa local a NotebookLM?',
          answer:
            'Para preguntas sobre tus propios archivos, sí. NotebookLM, que ahora se llama Gemini Notebook, es un servicio en línea de Google que usas con tu cuenta de Google. Con Hearthscale, File search lee carpetas enteras donde están, en tu dispositivo, sin cuenta.',
        },
        {
          question: '¿Cuánto se tarda en leer mis archivos?',
          answer:
            'La búsqueda por palabras funciona a los pocos minutos de añadir una carpeta. Los significados tardan más y, para una carpeta grande en un dispositivo sin tarjeta gráfica, pueden tardar horas. La lectura se pausa mientras un agente escribe una respuesta y mientras el dispositivo funciona con batería. Status, en Settings → File search, muestra cuánto se ha leído de cada lugar.',
        },
        {
          question: '¿Puedo buscar solo en una carpeta?',
          answer:
            'Sí. En el cuadro de mensaje, elige Attach → Search in y después el lugar. Las búsquedas de esa conversación solo leen ese lugar hasta que elijas All places.',
        },
        {
          question: '¿Es gratis?',
          answer: 'Sí. Hearthscale, File search y Ash son gratis y no requieren cuenta.',
        },
      ],
    },
  },
};

export default messages;
