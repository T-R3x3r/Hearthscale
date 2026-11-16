import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - IA local en tu propio dispositivo',
      description:
        'La plataforma de IA local hecha para todos, no solo para desarrolladores. Modelos de texto, voz, imagen, video y música. Gratis, privada y lista para usar.',
    },
    pricing: {
      title: 'Precios - Hearthscale',
      description:
        'Hearthscale y sus apps propias son gratis, sin cuenta. El acceso anticipado es gratis para todos; el plan Supporter y la licencia Enterprise llegarán después.',
    },
    download: {
      title: 'Descargar Hearthscale para Windows y Linux',
      description:
        'Hearthscale para Windows y Linux, Hearthscale Server e instalación con un solo comando para equipos sin interfaz gráfica. Gratis. Aún no hay versión para macOS.',
    },
    enterprise: {
      title: 'Hearthscale para organizaciones - IA privada y on-premise',
      description:
        'IA privada y on-premise para organizaciones: modelos locales en cada puesto y la licencia Enterprise a 20 USD por usuario al mes o 200 USD por usuario al año.',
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
      title: 'IA sin conexión en tu propio dispositivo - Hearthscale',
      description:
        'Usa la IA sin conexión a internet. Hearthscale ejecuta modelos de chat, voz, imagen, video y música en tu propio dispositivo. Gratis, para Windows y Linux.',
    },
    private: {
      title: 'IA privada en tu propio dispositivo - Hearthscale',
      description:
        'IA privada para chat, voz, imágenes y música. Los modelos se ejecutan en tu dispositivo y tus conversaciones y archivos no salen de él. Gratis y sin cuenta.',
    },
    airGapped: {
      title: 'IA air-gapped en tu propio hardware - Hearthscale',
      description:
        'IA para redes aisladas (air-gapped) y entornos on-premise. Hearthscale funciona sin conexión a internet y un solo Server sirve modelos a todo un equipo.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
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
      ash: {
        app: 'Ash',
        line: 'Chatea, planifica y trabaja con tus archivos en Ash. Funciona con cualquier modelo de chat que elijas: {0} y {1} en un equipo con tarjeta gráfica, o {2} en un {3}.',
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
          'Un equipo de 64 bits con Windows 10 u 11, o Linux. Con una tarjeta gráfica los modelos van más rápido, pero no es imprescindible. El Server te muestra qué modelos puede ejecutar tu dispositivo antes de que descargues ninguno.',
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
  footer: {
    product: 'Producto',
    models: 'Modelos',
    offline: 'IA sin conexión',
    private: 'IA privada',
    airGapped: 'IA air-gapped',
    run: 'What can I run?',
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
  },
  // The page of the models a computer can run: the form and its answer, what
  // decides which models run, the chat models for the usual graphics memory,
  // how the speeds are measured, and the questions of a visitor who searched
  // for it.
  run: {
    h1: 'What AI models can your computer run?',
    lead: 'Choose the memory of your graphics card and of your computer to see the recommended models, with their size and speed.',
    form: {
      label: 'Your computer',
      graphics: 'Graphics memory',
      none: 'None or integrated graphics',
      memory: 'Memory',
      cards: 'Graphics cards',
      // {0} is a number.
      gigabytes: '{0} GB',
      // {0} is the name of a graphics card, {1} its memory in gigabytes.
      card: '{0}, {1}',
      system: 'System memory',
    },
    kinds: {
      chat: 'Chat models',
      transcription: 'Transcription models',
      speech: 'Speech models',
      image: 'Image models',
      music: 'Music models',
      video: 'Video models',
    },
    fit: {
      whole: {
        label: 'All on the graphics card',
        tip: 'Your graphics card holds the whole model and room for its work.',
      },
      part: {
        label: 'Partly on the graphics card',
        tip: 'Your graphics card holds part of the model, and the rest is in system memory, which is slower.',
      },
      processor: {
        label: 'On the processor',
        tip: 'The model is in system memory, and the processor does the work.',
      },
    },
    // {0} is a number.
    speed: '{0} tokens a second',
    // {0} is a number of computers, five or more.
    measured: 'Measured on {0} computers',
    estimated: 'Estimated',
    open: 'Open in Hearthscale',
    failed: 'The recommended models could not be loaded. Try again later.',
    explain: {
      title: 'What decides which models your computer can run',
      body: [
        'Memory. While you use a model, its weights, the files you download, stay in memory. A chat model also keeps its context there: the conversation and the files you give it.',
        'A graphics card does the work fastest from its own memory, also called VRAM. Hearthscale Server keeps 512 MB of it for other programs, and a chat model’s context takes 15% of the size of its files, at least 1.5 GB. Where the graphics card cannot hold the whole model, the rest goes to system memory, which is slower.',
        'With no graphics card, the processor does the work, and half of system memory is the most a model can use. Integrated graphics share system memory, so they count as no graphics card.',
        'Quantization stores the weights at lower precision. A smaller quantization needs less memory and disk space, with some loss of quality.',
        'The models are recommended by the same estimate as the Recommended list of Hearthscale Server. Before it loads a model, the Server plans the memory from what is free at that moment.',
      ],
      more: 'How the Server plans a load',
    },
    // Each section: the chat models recommended for one computer, filled in
    // by the browser under words that state that computer.
    sections: {
      '8-gb': {
        title: 'Chat models for 8 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 8 GB of memory and 16 GB of system memory. The card holds a chat model of up to 6 GB whole, with room for its context.',
      },
      '12-gb': {
        title: 'Chat models for 12 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 12 GB of memory and 32 GB of system memory. The card holds a chat model of up to 10 GB whole, with room for its context.',
      },
      '16-gb': {
        title: 'Chat models for 16 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 16 GB of memory and 32 GB of system memory. The card holds a chat model of up to about 13 GB whole, with room for its context.',
      },
      '24-gb': {
        title: 'Chat models for 24 GB of VRAM',
        body: 'The local LLMs recommended for a graphics card with 24 GB of memory and 64 GB of system memory. The card holds a chat model of up to about 20 GB whole, with room for its context.',
      },
      'no-graphics-card': {
        title: 'Chat models without a graphics card',
        body: 'The local LLMs recommended for a computer with no graphics card, or with integrated graphics, and 16 GB of system memory. Half of system memory, 8 GB, holds the model, and the processor does the work.',
      },
    },
    speeds: {
      title: 'How the speeds are measured',
      body: [
        'Hearthscale Server measures the writing speed of each chat model, and sends the median of the day in a daily performance report while Share usage data is on.',
        'A speed is shown as measured where at least five computers with the same graphics memory, or the same graphics card, reported the model in the last 30 days. It is the median of their speeds. A report names no device, so two computers count as different where their processor, system memory or largest graphics device differ. Elsewhere, the speed is estimated from the size of the model and the memory it is in.',
      ],
      more: 'What a daily report holds',
    },
    faqNote: 'Frequently asked questions about running AI on your computer.',
    faq: [
      {
        question: 'Can I run AI without a graphics card?',
        answer:
          'Yes. Without a graphics card, the processor does the work in system memory, which is slower. Choose None or integrated graphics above to see the models recommended for your memory.',
      },
      {
        question: 'How much VRAM do I need for a local LLM?',
        answer:
          'Your graphics card must hold the model’s files and its context, which takes 15% of the size of the files and at least 1.5 GB. Hearthscale Server also keeps 512 MB of the card for other programs. So an 8 GB card holds a chat model of up to 6 GB whole, and a 24 GB card one of about 20 GB. Where the card holds less, the rest goes to system memory, which is slower.',
      },
      {
        question: 'Does it work with AMD graphics cards?',
        answer:
          'Yes. On Windows and Linux, Hearthscale Server runs models on AMD, Intel and NVIDIA graphics cards with the Vulkan build of each runtime. On Windows with an NVIDIA graphics card, the Server then moves to the faster CUDA builds.',
      },
      {
        question: 'Can I run AI on a laptop?',
        answer:
          'Yes. Integrated graphics share system memory, so a laptop with integrated graphics gets the recommendations for no graphics card. A laptop with a graphics card of its own gets those for the memory of that card.',
      },
      {
        question: 'What does tokens a second mean?',
        answer:
          'A token is a short piece of text, often part of a word. An answer is written one token at a time, so the tokens a second tell you how fast it appears.',
      },
      {
        question: 'Can I run a model that is not on this page?',
        answer:
          'Yes. Explore in Hearthscale Server searches all of Hugging Face, and the mark below each file shows whether your graphics card holds it. Any model that a runtime of Hearthscale Server can run is supported.',
      },
      {
        question: 'Which systems does Hearthscale run on?',
        answer: 'A 64-bit computer with Windows 10 or 11, or Linux. macOS is coming soon.',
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
      h1: 'IA que funciona sin conexión.',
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
          title: 'Comparte modelos en tu red.',
          body: 'Ejecuta Hearthscale Server en tu dispositivo más potente y tus otros dispositivos podrán usar sus modelos. En la misma red no necesitas cuenta ni acceso a internet.',
        },
      ],
      faqNote: 'Preguntas frecuentes sobre la IA sin conexión.',
      faq: [
        {
          question: '¿Hearthscale funciona sin conexión a internet?',
          answer:
            'Sí. Una vez instalados Hearthscale y un modelo, puedes desconectarte de internet. Tus chats, apps y modelos siguen funcionando.',
        },
        {
          question: '¿Qué necesita conexión a internet?',
          answer:
            'Instalar Hearthscale y descargar modelos, apps y actualizaciones. Navegar por la web, los conectores y los servicios en la nube también la necesitan.',
        },
        {
          question: '¿Qué modelos puedo usar sin conexión?',
          answer:
            'Cualquier modelo que pueda ejecutar un runtime de Hearthscale Server: modelos de chat como Qwen y Gemma, y modelos de voz, imagen, música y video. El Server te muestra qué modelos puede ejecutar tu dispositivo antes de que descargues ninguno.',
        },
        {
          question: '¿Necesito un equipo potente?',
          answer:
            'No. Con una tarjeta gráfica los modelos van más rápido, pero no es imprescindible. Los modelos más pequeños funcionan en un equipo portátil común.',
        },
        {
          question: '¿Hearthscale es gratis?',
          answer:
            'Sí. Hearthscale y las apps creadas por Hearthscale son gratis y no requieren cuenta.',
        },
      ],
    },
    private: {
      h1: 'IA privada, en tu propio dispositivo.',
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
            'Instalar Hearthscale y descargar modelos, apps y actualizaciones. Después, Hearthscale funciona sin conexión.',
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
  },
};

export default messages;
