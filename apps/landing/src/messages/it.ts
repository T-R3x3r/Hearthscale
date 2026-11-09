import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - AI locale sul tuo dispositivo',
      description:
        'La piattaforma di AI in locale per tutti, non solo per gli sviluppatori. Modelli di testo, voce, immagini, video e musica. Gratis, privata, pronta all’uso.',
    },
    pricing: {
      title: 'Prezzi - Hearthscale',
      description:
        'Hearthscale e le app di Hearthscale sono gratuiti, senza account. L’accesso anticipato è gratis per tutti; piano Supporter e licenza Enterprise in arrivo.',
    },
    download: {
      title: 'Scarica Hearthscale per Windows e Linux',
      description:
        'Hearthscale per Windows e Linux, Hearthscale Server e installazione con un comando per server headless. Gratis. La versione per macOS non è ancora disponibile.',
    },
    enterprise: {
      title: 'Hearthscale per le aziende - AI privata e on-premise',
      description:
        'AI privata e on-premise per le aziende: modelli locali su ogni postazione e licenza Enterprise a 20 USD per utente al mese o 200 USD per utente all’anno.',
    },
    about: {
      title: 'Informazioni - Hearthscale',
      description:
        'Che cos’è Hearthscale: un’app desktop gratuita per eseguire modelli di AI sul tuo dispositivo, e la piattaforma per le app e gli agenti che li usano.',
    },
    contact: {
      title: 'Contatti - Hearthscale',
      description: 'Come contattare Hearthscale.',
    },
    offline: {
      title: 'AI offline sul tuo dispositivo - Hearthscale',
      description:
        'Usa l’AI senza internet. Hearthscale esegue sul tuo dispositivo modelli di chat, voce, immagini, video e musica. Gratis, per Windows e Linux.',
    },
    private: {
      title: 'AI privata sul tuo dispositivo - Hearthscale',
      description:
        'AI privata per chat, voce, immagini e musica. I modelli vengono eseguiti sul tuo dispositivo, dove restano conversazioni e file. Gratis, senza account.',
    },
    airGapped: {
      title: 'AI air-gapped sul tuo hardware - Hearthscale',
      description:
        'AI per reti isolate, air-gapped e on-premise. Hearthscale funziona senza connessione a internet, e un solo Server fornisce i modelli a un intero team.',
    },
  },
  nav: {
    label: 'Sito',
    openMenu: 'Apri il menu',
    closeMenu: 'Chiudi il menu',
    download: 'Download',
    pricing: 'Prezzi',
    marketplace: 'Marketplace',
    resources: 'Risorse',
    docs: 'Documentazione',
    changelog: 'Note di rilascio',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Account',
  },
  get: {
    label: 'Scarica Hearthscale',
    labelFor: 'Scarica Hearthscale per {0}',
    more: 'Altre piattaforme',
  },
  home: {
    h1: 'Un’intelligenza tutta tua.',
    lead: [
      'La piattaforma di AI in locale pensata per tutti, non solo per gli sviluppatori.',
      'Modelli di testo, voce, immagini, video e musica. Gratis, privata, pronta all’uso.',
    ],
    carousel: 'Le app al lavoro',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Crea canzoni da poche parole in Music studio, con modelli musicali come {0}, {1} e {2}.',
        alt: 'Music studio con una canzone creata da una descrizione, separata in batteria e altre parti, ognuna sulla propria traccia',
      },
      sideBySide: {
        app: 'Ash e il Browser',
        line: 'Affianca fino a quattro app: fai clic su Split o trascina una scheda verso un bordo. Ash lavora con le app che ha accanto; qui legge la pagina aperta nel Browser con {0}.',
        alt: 'Ash e il Browser affiancati: alla domanda “where are these from? could I make them at home?”, Ash risponde in base alla pagina di Wikipedia sul pastel de nata aperta nel Browser accanto',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Trasforma ogni riunione in una trascrizione e in note chiare. Scegli i modelli con cui Meeting notes ascolta e scrive, come {0} per ascoltare e {1} per scrivere.',
        alt: 'Meeting notes con le note di una riunione per l’apertura di un caffè, ricavate dalla registrazione, accanto alla trascrizione di Tom e Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Crea e modifica immagini in Image studio. Prova {0}, {1} o qualsiasi altro modello di immagini che installi.',
        alt: 'Image studio con un’immagine dell’Harbour Street Café creata da una descrizione, e le altre immagini della giornata',
      },
      ash: {
        app: 'Ash',
        line: 'Chatta, pianifica e porta a termine il lavoro sui tuoi file con Ash. Funziona con qualsiasi modello di chat tu scelga: {0} e {1} su un PC con scheda grafica, oppure {2} su un {3}.',
        alt: 'Ash con una checklist per il giorno dell’apertura, creata dalle note nella cartella Café opening, accanto ai progetti e alle conversazioni',
      },
    },
    statement: ['Gira qui.', 'Resta qui.'],
    rows: {
      apps: {
        title: 'App, non una semplice chat.',
        body: 'Installa app dal Marketplace o crea le tue partendo dai modelli locali: un assistente AI che prende appunti durante le riunioni, un editor musicale o video, un client email con l’AI integrata. Con le app è facile provare modelli aperti di ogni tipo, e i tuoi dati restano privati sul tuo dispositivo.',
        alt: 'Il Marketplace nell’app Hearthscale: Music studio in una grande copertina, e sotto l’elenco delle app',
      },
      server: {
        title: 'Hearthscale Server, per tutti i tuoi dispositivi.',
        body: 'Esegui Hearthscale Server sul tuo dispositivo più potente, e tutti gli altri dispositivi con Hearthscale potranno usarne i modelli. Le connessioni sono crittografate end-to-end e funzionano anche su una rete locale senza accesso a internet. Un solo dispositivo può fornire i modelli a un’intera organizzazione.',
        alt: 'Hearthscale Server con modelli per chat, visione, trascrizione, musica, embedding, sintesi vocale e generazione di immagini',
      },
      secure: {
        title: 'Sicuro di serie.',
        body: 'Ogni app viene eseguita in una sandbox e accede solo ai file e alle cartelle che le concedi. Per ogni app imposti un livello di autorizzazione e, con Auto, un classificatore controlla le chiamate agli strumenti e blocca quelle rischiose.',
        alt: 'Ash a cui è stato chiesto di trasformare il menu in un PDF: la sandbox trattiene un comando che ha bisogno di pypi.org per installare reportlab, con le risposte Not now e Allow',
      },
      yours: {
        title: 'Rendilo tuo.',
        body: 'Personalizza Hearthscale con la modalità chiara e scura, varianti di colore, temi e font. Crea i tuoi temi o scaricali dal Marketplace, per esempio per adattarlo all’immagine coordinata di un’organizzazione.',
        alt: 'Le impostazioni Appearance: lo schema di colori, i temi Hearthscale, Compact e Cupertino, e le varianti di colore',
      },
    },
    faqNote: 'Domande frequenti su Hearthscale.',
    faq: [
      {
        question: 'Che cos’è Hearthscale?',
        answer:
          'Hearthscale è un’app gratuita per Windows e Linux con cui esegui modelli di AI sul tuo dispositivo. La versione per macOS arriverà presto. Installa le app per chattare, prendere appunti durante le riunioni, fare musica, creare immagini e altro ancora. Non serve sapere nulla di AI.',
      },
      {
        question: 'Hearthscale è sicuro?',
        answer:
          'Sì. I tuoi modelli di AI vengono eseguiti in Hearthscale Server, sul dispositivo su cui lavori o su uno più potente a cui si collegano gli altri tuoi dispositivi. Tra un dispositivo e l’altro, la connessione è crittografata end-to-end con iroh, una libreria di rete open source, quindi solo quei due dispositivi possono leggerla. Possono collegarsi solo i dispositivi che approvi, e non hanno mai accesso ai file sul dispositivo del Server.',
      },
      {
        question: 'Hearthscale funziona offline?',
        answer:
          'Sì. Una volta scaricato un modello, puoi usarlo senza connessione a internet. La connessione serve solo per scaricare modelli, app e aggiornamenti.',
      },
      {
        question: 'Che cosa serve per usarlo?',
        answer:
          'Un computer a 64 bit con Windows 10 o 11, oppure Linux. Una scheda grafica rende i modelli più veloci, ma non è indispensabile. Prima di scaricare un modello, il Server mostra quali modelli può eseguire il tuo dispositivo.',
      },
      {
        question: 'Posso usare qualsiasi modello?',
        answer:
          'Sì, purché un runtime di Hearthscale Server sia in grado di eseguirlo. Cerca su Hugging Face direttamente dal Server, oppure importa un file GGUF che hai già. Puoi anche collegare Ollama, LM Studio o un servizio cloud.',
      },
      {
        question: 'Hearthscale è legato a un solo runtime?',
        answer:
          'No. Hearthscale Server ne include diversi, come llama.cpp, stable-diffusion.cpp e whisper.cpp, e installa le versioni adatte al tuo dispositivo. I nuovi runtime arrivano con gli aggiornamenti.',
      },
      {
        question: 'Che cosa fa Hearthscale Server?',
        answer:
          'Esegue i modelli per tutte le tue app. Le app indicano i modelli di cui hanno bisogno, e il Server li scarica, li carica e li esegue. È incluso in Hearthscale ed è disponibile anche come installazione autonoma.',
      },
      {
        question: 'Il Server può funzionare su un altro dispositivo?',
        answer:
          'Sì. Eseguilo sul tuo dispositivo più potente, e gli altri tuoi dispositivi potranno usarne i modelli. Sulla stessa rete non servono né un account né internet. Il Server ti chiede conferma prima che ogni nuovo dispositivo si colleghi.',
      },
      {
        question: 'I miei dati escono dal mio dispositivo?',
        answer:
          'Con i modelli locali, conversazioni e file restano sul tuo dispositivo, e noi non li vediamo mai. Per impostazione predefinita ci vengono inviati dati di utilizzo, e puoi disattivarne l’invio in Settings → Privacy. La navigazione web e i connettori inviano ai rispettivi servizi i dati di cui hanno bisogno.',
      },
      {
        question: 'Hearthscale è gratuito?',
        answer:
          'Sì. Hearthscale e le app create da Hearthscale sono gratuiti e non richiedono un account. L’accesso anticipato è gratis per tutti; il piano Supporter facoltativo e la licenza Enterprise per le organizzazioni arriveranno più avanti.',
      },
      {
        question: 'Quali app posso usare?',
        answer:
          'Dal Marketplace installi le app che vuoi. Le app di Hearthscale sono gratuite: Ash, un assistente AI per i tuoi file, e poi il Browser, Files, Diff, Terminal, Schedules e Artifacts.',
      },
      {
        question: 'A cosa servono i livelli di autorizzazione?',
        answer:
          'Con Supervised, l’impostazione predefinita, un’app chiede conferma prima di fare qualsiasi cosa che non hai autorizzato. Con Auto, un modello esamina queste azioni e rifiuta quelle che non approva. Con Full access, vengono eseguite senza verifica. Bypass all permissions disattiva ogni controllo per una singola app, dopo un avviso.',
      },
      {
        question: 'Posso creare app per Hearthscale?',
        answer:
          'Sì. Crea app, connettori e temi con la documentazione per sviluppatori e l’SDK su npm, e pubblicali da GitHub. Funzionano anche le app create con l’Apps SDK di OpenAI, e il Server offre un’API compatibile con OpenAI.',
      },
      {
        question: 'Hearthscale è disponibile in italiano?',
        answer:
          'L’app Hearthscale è in inglese. Con la maggior parte dei modelli di chat puoi comunque scrivere in italiano.',
      },
    ],
    close: 'Porta l’AI a casa tua.',
  },
  faq: 'Domande frequenti',
  footer: {
    product: 'Prodotto',
    models: 'Modelli',
    offline: 'AI offline',
    private: 'AI privata',
    airGapped: 'AI air-gapped',
    developers: 'Sviluppatori',
    build: 'Crea un’app',
    publish: 'Pubblica',
    company: 'Azienda',
    about: 'Informazioni',
    contact: 'Contatti',
    legal: 'Note legali',
    privacy: 'Privacy',
    terms: 'Termini',
    language: 'Lingua',
    scheme: 'Alterna modalità chiara e scura',
  },
  pricing: {
    h1: 'Gratis.',
    lead: ['Senza vincoli.', 'Senza account.'],
    market: {
      title: 'App Marketplace',
      body: 'Le app di Hearthscale sono gratuite: Ash, un agente versatile e potente creato per Hearthscale e per i modelli locali, e poi il Browser, Files, Diff, Terminal, Schedules e Artifacts. Le altre app si possono scaricare o acquistare dall’App Marketplace. Il prezzo lo decide lo sviluppatore, e gli acquisti sostengono gli sviluppatori di terze parti.',
      browse: 'Esplora il Marketplace',
    },
    plans: {
      title: 'Sostenuto al 100% dagli utenti.',
      note: 'L’accesso anticipato è gratuito. Il piano Supporter e la licenza Enterprise arriveranno più avanti.',
      soon: 'Prossimamente',
      supporter: {
        name: 'Supporter',
        unit: 'Al mese',
        points: [
          'Finanzia lo sviluppo indipendente',
          'Accesso anticipato alle nuove versioni',
          'Disdici quando vuoi',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Per utente, all’anno',
        perMonth: 'Per utente, al mese',
        points: [
          'Obbligatoria per l’uso commerciale',
          'La tua organizzazione in evidenza sul sito',
          'Assistenza prioritaria',
          'Pagamento su fattura',
        ],
      },
      billing: 'Periodo di fatturazione',
      yearly: 'Annuale',
      monthly: 'Mensile',
    },
    faqNote: 'Domande frequenti sui prezzi.',
    faq: [
      {
        question: 'Devo pagare per l’uso commerciale?',
        answer:
          'Non durante l’accesso anticipato: Hearthscale è gratuito per tutti, anche al lavoro. Quando arriverà la licenza Enterprise, sarà necessaria per usare Hearthscale al lavoro nel lungo periodo: 20 USD per utente al mese, o 200 USD per utente all’anno.',
      },
      {
        question: 'Che cosa offre il piano Supporter?',
        answer:
          'Mantiene Hearthscale indipendente. I Supporter ottengono l’accesso anticipato alle nuove versioni. Il piano è facoltativo e puoi disdirlo quando vuoi.',
      },
      {
        question: 'Le app del Marketplace sono gratuite?',
        answer:
          'Alcune sì, e le app di Hearthscale lo sono sempre: Ash, Browser, Files, Diff, Terminal, Schedules e Artifacts. Ogni sviluppatore stabilisce il prezzo della propria app, e l’acquisto va a quello sviluppatore.',
      },
      {
        question: 'Conservate, consultate o elaborate i miei dati?',
        answer:
          'Non vediamo mai le tue conversazioni, i tuoi prompt o i tuoi file: Hearthscale funziona sui tuoi dispositivi, ed è lì che restano. Per impostazione predefinita, l’app e il Server ci inviano dati di utilizzo: quali funzioni usi, come vengono eseguiti i modelli e su quale hardware. Puoi leggere ogni evento prima che venga inviato, e disattivarne l’invio in Settings → Privacy. Per sostenere Hearthscale o acquistare una licenza serve un account, e di te conserviamo solo ciò che richiedono il nostro fornitore di servizi di pagamento e la legge. Questo non cambia né dove vengono eseguiti i modelli né ciò che possiamo vedere. Le tue sessioni restano private.',
      },
    ],
  },
  download: {
    title: 'Scarica Hearthscale',
    lead: 'Tutto in un’unica installazione. Gratis.',
    row: '{0} per {1}',
    otherBuilds: 'Altre versioni di {0} per {1}',
    beta: 'Beta',
    armBeta: 'Immagini, musica e video non sono disponibili in questa versione.',
    soon: 'Prossimamente',
    systems: 'Windows 10 o 11 e Linux, a 64 bit. La versione per macOS è in arrivo.',
    server: {
      title: 'Scarica Hearthscale Server',
      lead: 'L’installazione autonoma di Hearthscale Server.* Trasforma qualsiasi dispositivo in un server Hearthscale che fornisce modelli di AI ai client Hearthscale.',
      name: 'Server',
      note: '* Non è necessario per usare Hearthscale.',
    },
    commandLine: {
      title: 'Installa dalla riga di comando',
      lead: 'Per utenti esperti: installazioni headless del server (hearthd) e del backend client (hearthp), per server e deployment su istanze cloud.',
      server: 'Server headless (hearthd)',
      client: 'Backend client headless (hearthp)',
      macAndLinux: 'macOS e Linux',
    },
  },
  about: {
    title: 'Informazioni su Hearthscale',
    body: 'Hearthscale è un’app desktop per Windows e Linux con cui esegui modelli di AI sul tuo dispositivo, ed è la piattaforma per le app e gli agenti che li usano. È gratis e non richiede un account. Le app arrivano dal Marketplace, ognuna viene eseguita in una sandbox con il livello di autorizzazione che imposti, e con Hearthscale Server un modello gira su una sola macchina per tutti i tuoi dispositivi. Hearthscale è sviluppato da {0}.',
  },
  contact: {
    title: 'Contatti',
    body: 'Hearthscale è gestito da {0}. Ci trovi su {1}. Le organizzazioni possono inviarci le proprie esigenze dalla pagina {2}.',
  },
  enterprise: {
    h1: 'Solo l’AI locale è davvero privata.',
    lead: 'I tuoi dati hanno valore e meritano di restare tuoi. Con Hearthscale, un’organizzazione può creare, usare e distribuire con facilità applicazioni di AI in locale: agenti, e l’AI negli strumenti di tutti i giorni come email, completamento automatico e dettatura vocale. È progettato pensando alla privacy dei dati, alla verificabilità e alle organizzazioni. Una sola macchina potente con Hearthscale Server può fornire l’inferenza a un intero team. Tutto funziona sul tuo hardware, on-premise, con o senza accesso a internet.',
    supporting: {
      title: 'Organizzazioni sostenitrici',
      note: [
        'Grazie alle organizzazioni, Hearthscale resta sostenuto al 100% dagli utenti. L’accesso anticipato è gratuito, anche al lavoro; la licenza Enterprise arriverà più avanti.',
        '20 USD per utente al mese, o 200 USD per utente all’anno.',
      ],
      licence: 'Consulta la licenza',
    },
    request: {
      title: 'Dicci di cosa hai bisogno.',
      note: 'Una funzione, un deployment, una domanda sulla licenza: scrivici.',
      thanks: 'Grazie. Ti risponderemo all’indirizzo {0}.',
      firstName: 'Nome',
      lastName: 'Cognome',
      email: 'Email di lavoro',
      organisation: 'Organizzazione',
      teamSize: 'Quante persone useranno Hearthscale?',
      sizes: [
        'Da 1 a 10',
        'Da 11 a 50',
        'Da 51 a 200',
        'Da 201 a 1.000',
        'Più di 1.000',
        'Non lo so ancora',
      ],
      message: 'Messaggio',
      placeholder: 'Di cosa ha bisogno la tua organizzazione?',
      send: 'Invia',
      failed: 'La richiesta non è stata inviata.',
    },
  },
  missing: {
    title: 'Pagina non trovata - Hearthscale',
    h1: 'Pagina non trovata.',
    body: 'A questo indirizzo non c’è nulla.',
    back: 'Torna alla pagina iniziale',
  },
  landing: {
    offline: {
      h1: 'L’AI che funziona offline.',
      lead: [
        'Scarica un modello una volta, poi usalo senza connessione a internet.',
        'Modelli di chat, voce, immagini, video e musica, sul tuo dispositivo.',
      ],
      points: [
        {
          title: 'Nessuna connessione necessaria.',
          body: 'Hearthscale esegue i modelli di AI sul tuo dispositivo, quindi puoi usarli in aereo, in una baita o su una rete senza accesso a internet. La connessione serve solo per scaricare modelli, app e aggiornamenti.',
        },
        {
          title: 'App che funzionano offline.',
          body: 'Installa le app dal Marketplace per chattare, prendere appunti durante le riunioni, dettare testi e creare immagini, musica e video. Con i modelli sul tuo dispositivo, anche le app funzionano senza connessione.',
        },
        {
          title: 'I tuoi dati restano sul tuo dispositivo.',
          body: 'Conversazioni, file e registrazioni non vengono mai inviati a un servizio cloud per ottenere una risposta. Restano sul tuo dispositivo.',
        },
        {
          title: 'Condividi i modelli sulla tua rete.',
          body: 'Esegui Hearthscale Server sul tuo dispositivo più potente, e gli altri tuoi dispositivi potranno usarne i modelli. Sulla stessa rete non servono né un account né l’accesso a internet.',
        },
      ],
      faqNote: 'Domande frequenti sull’AI offline.',
      faq: [
        {
          question: 'Hearthscale funziona senza connessione a internet?',
          answer:
            'Sì. Dopo aver installato Hearthscale e un modello, puoi disattivare la connessione. Chat, app e modelli continuano a funzionare.',
        },
        {
          question: 'Che cosa richiede una connessione a internet?',
          answer:
            'L’installazione di Hearthscale e il download di modelli, app e aggiornamenti. Anche la navigazione web, i connettori e i servizi cloud richiedono una connessione.',
        },
        {
          question: 'Quali modelli posso usare offline?',
          answer:
            'Qualsiasi modello che un runtime di Hearthscale Server può eseguire: modelli di chat come Qwen e Gemma, e modelli per voce, immagini, musica e video. Prima di scaricare un modello, il Server mostra quali modelli può eseguire il tuo dispositivo.',
        },
        {
          question: 'Mi serve un computer potente?',
          answer:
            'No. Una scheda grafica rende i modelli più veloci, ma non è indispensabile. I modelli più piccoli funzionano su un normale portatile.',
        },
        {
          question: 'Hearthscale è gratuito?',
          answer:
            'Sì. Hearthscale e le app create da Hearthscale sono gratuiti e non richiedono un account.',
        },
      ],
    },
    private: {
      h1: 'AI privata, sul tuo dispositivo.',
      lead: [
        'Usa l’AI senza inviare a nessuno le tue conversazioni o i tuoi file.',
        'Gratis, senza bisogno di un account.',
      ],
      points: [
        {
          title: 'Nulla esce dal tuo dispositivo.',
          body: 'Con un modello locale, prompt, file e registrazioni restano sul tuo dispositivo. Non c’è alcun servizio cloud a cui inviarli, e noi non li vediamo mai.',
        },
        {
          title: 'Nessun account necessario.',
          body: 'Scarica Hearthscale e inizia. L’account è facoltativo: permette ai tuoi dispositivi di trovarsi a vicenda.',
        },
        {
          title: 'Ogni app in una sandbox.',
          body: 'Ogni app viene eseguita in una sandbox e accede solo ai file e alle cartelle che le concedi. Per ogni app imposti un livello di autorizzazione.',
        },
        {
          title: 'Privacy anche tra i tuoi dispositivi.',
          body: 'Con Hearthscale Server, gli altri tuoi dispositivi possono usare i modelli di quello più potente. La connessione è crittografata end-to-end, e possono collegarsi solo i dispositivi che approvi.',
        },
      ],
      faqNote: 'Domande frequenti sull’AI privata.',
      faq: [
        {
          question: 'I miei dati vengono usati per addestrare modelli di AI?',
          answer:
            'No. Con i modelli locali, conversazioni e file restano sul tuo dispositivo, e noi non li vediamo mai.',
        },
        {
          question: 'Hearthscale invia dei dati?',
          answer:
            'Per impostazione predefinita, l’app e il Server ci inviano dati di utilizzo: quali funzioni usi, come vengono eseguiti i modelli e su quale hardware. Questi dati non contengono mai conversazioni, prompt o file. Puoi leggere ogni evento prima che venga inviato, e disattivarne l’invio in Settings → Privacy.',
        },
        {
          question: 'Hearthscale è un’alternativa privata a ChatGPT?',
          answer:
            'Sì. Con Ash, l’assistente creato per Hearthscale, chatti, pianifichi e porti a termine il lavoro sui tuoi file con un modello sul tuo dispositivo.',
        },
        {
          question: 'Posso usare anche modelli cloud?',
          answer:
            'Sì, se lo desideri. Puoi collegare un servizio cloud, e ciò che gli invii arriva a quel servizio.',
        },
        {
          question: 'Posso usare Hearthscale al lavoro?',
          answer:
            'Sì. L’accesso anticipato è gratuito per tutti, anche al lavoro. La licenza Enterprise per le organizzazioni arriverà più avanti.',
        },
      ],
    },
    airGapped: {
      h1: 'AI per reti air-gapped.',
      lead: [
        'Installa i tuoi modelli, poi scollegati.',
        'Hearthscale funziona sul tuo hardware ed è al servizio di un intero team, senza accesso a internet.',
      ],
      points: [
        {
          title: 'Nessuna connessione a internet necessaria.',
          body: 'Una volta installati Hearthscale e i tuoi modelli, nulla richiede internet. Modelli, app e conversazioni restano sui tuoi dispositivi.',
        },
        {
          title: 'Un solo Server per tutto il team.',
          body: 'Esegui Hearthscale Server sulla tua macchina più potente. Gli altri dispositivi lo trovano sulla rete locale e vi si collegano direttamente, senza account e senza accesso a internet. Il Server ti chiede conferma prima che ogni nuovo dispositivo si colleghi.',
        },
        {
          title: 'Crittografia tra i dispositivi.',
          body: 'Le connessioni tra i dispositivi sono crittografate end-to-end con iroh, una libreria di rete open source. Un dispositivo collegato può usare i modelli del Server, ma non ha mai accesso ai file su quella macchina.',
        },
        {
          title: 'Usa i tuoi modelli.',
          body: 'Importa un file GGUF che hai già, da un disco o da una cartella condivisa. È supportato qualsiasi modello che un runtime di Hearthscale Server può eseguire.',
        },
        {
          title: 'Inferenza e azioni restano separate.',
          body: 'Un Server fornisce i modelli e nient’altro: non dà accesso a file, processi o credenziali. App e agenti agiscono sul dispositivo di ciascuna persona, in una sandbox, con il livello di autorizzazione che quella persona imposta.',
        },
      ],
      faqNote: 'Domande frequenti sull’AI air-gapped.',
      faq: [
        {
          question: 'Che cosa richiede una connessione a internet?',
          answer:
            'L’installazione di Hearthscale e il download di modelli, app e aggiornamenti. Dopodiché, Hearthscale funziona senza connessione.',
        },
        {
          question: 'Come trovano il Server i dispositivi senza accesso a internet?',
          answer:
            'Sulla stessa rete, Hearthscale trova il Server tramite il rilevamento locale (mDNS) e vi si collega direttamente. Non servono né un account né l’accesso a internet.',
        },
        {
          question: 'Hearthscale invia dati di utilizzo?',
          answer:
            'Per impostazione predefinita, l’app e il Server inviano dati di utilizzo quando sono connessi. Questi dati non contengono mai conversazioni, prompt o file, e puoi disattivarne l’invio in Settings → Privacy.',
        },
        {
          question: 'Il Server può funzionare su una macchina senza schermo?',
          answer:
            'Sì. Installa Hearthscale Server dalla riga di comando su Linux o Windows, oppure eseguilo con Docker.',
        },
        {
          question: 'Quanto costa la licenza Enterprise?',
          answer:
            'L’accesso anticipato è gratuito, anche al lavoro. La licenza Enterprise arriverà più avanti: 20 USD per utente al mese, o 200 USD per utente all’anno.',
        },
      ],
    },
  },
};

export default messages;
