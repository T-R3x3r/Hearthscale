import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - App di AI locale gratuita per Windows e Linux',
      description:
        'App di AI locale gratis per Windows e Linux, per tutti, non solo per sviluppatori. Modelli di testo, voce, immagini, video e musica, privati sul dispositivo.',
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
      title: 'AI privata e on-premise per le aziende - Hearthscale',
      description:
        'LLM privati e app di AI per le aziende, sul tuo hardware. Un solo Server per tutto il team, con o senza internet. 20 USD per utente al mese.',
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
      title: 'App di AI offline per Windows e Linux - Hearthscale',
      description:
        'Usa l’AI senza internet. Hearthscale esegue sul tuo dispositivo modelli di chat, voce, immagini, video e musica. Gratis, per Windows e Linux.',
    },
    private: {
      title: 'Chat AI privata sul tuo dispositivo - Hearthscale',
      description:
        'AI privata per chat, voce, immagini e musica. I modelli vengono eseguiti sul tuo dispositivo, dove restano conversazioni e file. Gratis, senza account.',
    },
    airGapped: {
      title: 'AI e LLM air-gapped sul tuo hardware - Hearthscale',
      description:
        'AI per reti isolate, air-gapped e on-premise. Hearthscale funziona senza connessione a internet, e un solo Server fornisce i modelli a un intero team.',
    },
    server: {
      title: 'Server AI domestico per tutti i dispositivi - Hearthscale',
      description:
        'Esegui i modelli di AI su un dispositivo e usali da tutti gli altri. Un server LLM self-hosted e gratuito, crittografato end-to-end, senza porte da aprire.',
    },
    agent: {
      title: 'Agente AI locale per Windows e Linux - Hearthscale',
      description:
        'Ash è un agente AI locale e un assistente personale gratuito per il tuo dispositivo. Chiedigli di lavorare su file, documenti e codice, con un modello locale.',
    },
    codingTools: {
      title: 'Claude Code e Codex con modelli locali - Hearthscale',
      description:
        'Usa Claude Code o Codex in locale, gratis, con un modello di questo o di un altro tuo dispositivo. Un comando su Windows e Linux, senza modificare i loro file.',
    },
    dictation: {
      title: 'Dettatura vocale offline per Windows e Linux - Hearthscale',
      description:
        'Dettatura per Windows e Linux: tieni premuto un tasto, parla, e il testo pulito appare in qualsiasi programma. Da voce a testo in locale. Gratis, senza account.',
    },
    meetingNotes: {
      title: 'Trascrizione riunioni AI, gratis e senza bot - Hearthscale',
      description:
        'Appunti delle riunioni con l’AI, senza bot: trascrizione dal vivo di entrambe le parti della chiamata e note chiare, in locale. Gratis, per Windows e Linux.',
    },
    imageGenerator: {
      title: 'Generatore immagini AI locale, Windows e Linux - Hearthscale',
      description:
        'Crea e modifica immagini sul tuo dispositivo con Image studio e modelli come FLUX, Qwen-Image e Stable Diffusion. Gratis, offline, senza account.',
    },
    imageEditor: {
      title: 'Editor di immagini AI gratis e offline - Hearthscale',
      description:
        'Modifica le foto con l’AI sul tuo dispositivo: rimuovi oggetti, testo o sfondo, cambia una parte, estendi e ingrandisci. Gratis, offline, senza account.',
    },
    musicGenerator: {
      title: 'Generatore musica AI gratis su Windows e Linux - Hearthscale',
      description:
        'Crea canzoni da poche parole con Music studio, poi mixale sulle tracce e separa in stem qualsiasi brano. Gratis e offline, su Windows e Linux.',
    },
    files: {
      title: 'Chatta con i tuoi documenti e PDF offline - Hearthscale',
      description:
        'Fai domande sui tuoi file PDF, Word, Excel e PowerPoint sul tuo dispositivo. Ogni risposta indica il file e la pagina. Gratis e privato.',
    },
    run: {
      title: 'Quale AI può eseguire il mio dispositivo? - Hearthscale',
      description:
        'Scegli la memoria video e di sistema per vedere i modelli di AI in locale consigliati per il tuo dispositivo, con la velocità misurata su dispositivi reali.',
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
    labelFor: 'Scarica per {0}',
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
      dictation: {
        app: 'Dictation',
        line: 'Tieni premuto un tasto e parla in qualsiasi programma: le parole appaiono dove stai scrivendo. Scegli il modello vocale, ad esempio {0} o {1}.',
        alt: 'Dictation al lavoro: le parole pronunciate appaiono in una piccola finestra nella parte inferiore dello schermo, poi vanno dove stai scrivendo',
      },
      ash: {
        app: 'Ash',
        line: 'Chatta, pianifica e porta a termine il lavoro sui tuoi file con Ash. Funziona con qualsiasi modello di chat tu scelga: {0} e {1} su un dispositivo con scheda grafica, oppure {2} su un {3}.',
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
        question: 'Che cos’è l’AI locale?',
        answer:
          'Per AI locale si intendono modelli di AI eseguiti sul tuo dispositivo invece che sui server di un’azienda. Prompt e file restano con te, e i modelli funzionano senza connessione a internet. Hearthscale Server scarica ed esegue i modelli locali per te, e mostra quali può eseguire il tuo dispositivo.',
      },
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
          'Un dispositivo a 64 bit con Windows 10 o 11, oppure Linux. Una scheda grafica rende i modelli più veloci, ma non è indispensabile. Prima di scaricare un modello, il Server mostra quali modelli può eseguire il tuo dispositivo.',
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
  landingApp: 'Vedi {0} nel Marketplace',
  landingGuide: 'Leggi la guida completa',
  pictures: {
    modelApi:
      'Settings → Model API in Hearthscale: l’API dei modelli è attiva, con indirizzo e token, due modelli di questo dispositivo, e Claude Code e Codex, entrambi impostati su Qwen 3.5 9B',
    imageEditor:
      'Image studio con un’immagine aperta: sopra, gli strumenti per segnarla o estenderla, e sotto, le parole che dicono cosa cambiare',
  },
  sources: 'Fonti',
  footer: {
    product: 'Prodotto',
    server: 'Hearthscale Server',
    models: 'Modelli',
    uses: 'Casi d’uso',
    dictation: 'Dettatura vocale',
    meetingNotes: 'AI per le riunioni',
    imageGenerator: 'Generatore di immagini AI',
    imageEditor: 'Editor di immagini AI',
    musicGenerator: 'Generatore di musica AI',
    agent: 'Agente AI locale',
    codingTools: 'Claude Code con modelli locali',
    files: 'Chatta con i tuoi file',
    offline: 'AI offline',
    private: 'AI privata',
    airGapped: 'AI air-gapped',
    compare: 'Confronti',
    run: 'Cosa posso eseguire?',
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
    points: [
      {
        title: 'LLM privati per tutto il team.',
        body: 'Esegui Hearthscale Server sulla tua macchina più potente, e ogni dispositivo Windows o Linux con Hearthscale ne usa i modelli. Ognuno lavora con Ash e le altre app su modelli locali, e nulla va a un servizio cloud, a meno che tu non ne aggiunga uno.',
      },
      {
        title: 'On-premise, con o senza internet.',
        body: 'Sulla stessa rete, i dispositivi trovano il Server tramite il rilevamento locale e vi si collegano direttamente, senza account e senza accesso a internet. Da un’altra rete, si collegano con l’endpoint id del Server.',
      },
      {
        title: 'Crittografia e approvazione, dispositivo per dispositivo.',
        body: 'Le connessioni sono crittografate end-to-end con iroh, e un dispositivo che non è nel tuo account ha bisogno della tua approvazione sul Server. Un dispositivo collegato può usare i modelli, ma non ha mai accesso a file, processi o credenziali della macchina del Server.',
      },
      {
        title: 'I tuoi dati restano in azienda.',
        body: 'Con i modelli locali, prompt, file e registrazioni restano sui tuoi dispositivi, e noi non li vediamo mai. I dati di utilizzo non includono alcun contenuto, e su ogni dispositivo puoi disattivarne l’invio in Settings → Privacy.',
      },
      {
        title: 'Installalo come preferisci.',
        body: 'Usa il programma di installazione su ogni postazione, l’installazione con un comando su un server senza schermo, oppure l’immagine Docker con una scheda grafica NVIDIA, AMD o Intel.',
      },
      {
        title: 'Ogni app in una sandbox.',
        body: 'Agenti e app agiscono sul dispositivo di ciascuna persona, in una sandbox, con accesso solo alle cartelle che quella persona concede e con il livello di autorizzazione impostato per ogni app. Su Windows, la sandbox richiede Windows 11 24H2 con l’aggiornamento di agosto 2026.',
      },
    ],
    faqNote: 'Domande frequenti su Hearthscale per le aziende.',
    faq: [
      {
        question: 'Possiamo usare Hearthscale on-premise senza accesso a internet?',
        answer:
          'Sì. Installa Hearthscale, avvia Hearthscale Server una volta con una connessione, in modo che il Server scarichi i runtime, e scarica i tuoi modelli. Dopodiché nulla richiede internet, e i dispositivi sulla stessa rete trovano il Server tramite il rilevamento locale.',
      },
      {
        question: 'Quali modelli possiamo usare?',
        answer:
          'Qualsiasi modello che un runtime di Hearthscale Server può eseguire, da Hugging Face o dai tuoi file: modelli di chat come Qwen e Gemma, e modelli per trascrizione, voce, immagini e musica.',
      },
      {
        question: 'Hearthscale è conforme al GDPR?',
        answer:
          'La conformità dipende da come la tua organizzazione usa Hearthscale. Con i modelli locali, prompt, file e registrazioni restano sui tuoi dispositivi, e noi non li riceviamo mai. I dati di utilizzo non includono alcun contenuto, e puoi disattivarne l’invio su ogni dispositivo in Settings → Privacy.',
      },
      {
        question: 'Hearthscale funziona su Mac?',
        answer:
          'Non ancora. Hearthscale funziona su Windows 10 e 11 e su Linux, a 64 bit. La versione per macOS è in arrivo.',
      },
      {
        question: 'Quanto costa la licenza Enterprise?',
        answer:
          'L’accesso anticipato è gratuito, anche al lavoro. La licenza Enterprise arriverà più avanti: 20 USD per utente al mese, o 200 USD per utente all’anno.',
      },
    ],
  },
  run: {
    h1: 'Quali modelli di AI può eseguire il tuo dispositivo?',
    lead: 'Scegli la memoria della scheda grafica e quella del dispositivo per vedere i modelli consigliati, con dimensioni e velocità misurata.',
    form: {
      label: 'Il tuo dispositivo',
      graphics: 'Memoria video',
      none: 'Nessuna o grafica integrata',
      memory: 'Memoria',
      cards: 'Schede grafiche',
      gigabytes: '{0} GB',
      card: '{0}, {1}',
      system: 'Memoria di sistema',
    },
    kinds: {
      chat: 'Modelli di chat',
      transcription: 'Modelli di trascrizione',
      speech: 'Modelli di sintesi vocale',
      image: 'Modelli di immagini',
      music: 'Modelli musicali',
      video: 'Modelli video',
    },
    fit: {
      whole: {
        label: 'Tutto sulla scheda grafica',
        tip: 'La tua scheda grafica contiene l’intero modello, con lo spazio per il suo lavoro.',
      },
      part: {
        label: 'In parte sulla scheda grafica',
        tip: 'La tua scheda grafica contiene una parte del modello, e il resto è nella memoria di sistema, che è più lenta.',
      },
      processor: {
        label: 'Sul processore',
        tip: 'Il modello è nella memoria di sistema, e il lavoro lo fa il processore.',
      },
    },
    speed: '{0} token al secondo',
    measured: 'Misurata su {0} dispositivi',
    open: 'Apri in Hearthscale',
    failed: 'Non è stato possibile caricare i modelli consigliati. Riprova più tardi.',
    explain: {
      title: 'Cosa determina quali modelli può eseguire il tuo dispositivo',
      body: [
        'La memoria. Mentre usi un modello, i suoi pesi, cioè i file che scarichi, restano in memoria. Un modello di chat vi tiene anche il suo contesto: la conversazione e i file che gli dai.',
        'Una scheda grafica lavora più velocemente con la propria memoria, detta anche VRAM. Hearthscale Server ne tiene liberi 512 MB per gli altri programmi, e il contesto di un modello di chat occupa il 15% della dimensione dei suoi file, almeno 1,5 GB. Se la scheda grafica non può contenere l’intero modello, il resto va nella memoria di sistema, che è più lenta.',
        'Senza scheda grafica, il lavoro lo fa il processore, e Hearthscale consiglia solo modelli che metà della memoria di sistema può contenere. La grafica integrata condivide la memoria di sistema, quindi vale come se non ci fosse una scheda grafica.',
        'La quantizzazione memorizza i pesi con una precisione inferiore. Una quantizzazione più bassa richiede meno memoria e meno spazio su disco, con una certa perdita di qualità.',
        'I modelli sono consigliati in base alla stessa stima dell’elenco Recommended di Hearthscale Server. Prima di caricare un modello, il Server pianifica la memoria in base a quella libera in quel momento.',
      ],
      more: 'Come il Server pianifica un caricamento',
    },
    sections: {
      '8-gb': {
        title: 'Modelli di chat per 8 GB di VRAM',
        body: 'Gli LLM locali consigliati per una scheda grafica con 8 GB di memoria e 16 GB di memoria di sistema. La scheda contiene per intero un modello di chat fino a 6 GB, con lo spazio per il suo contesto.',
      },
      '12-gb': {
        title: 'Modelli di chat per 12 GB di VRAM',
        body: 'Gli LLM locali consigliati per una scheda grafica con 12 GB di memoria e 32 GB di memoria di sistema. La scheda contiene per intero un modello di chat fino a 10 GB, con lo spazio per il suo contesto.',
      },
      '16-gb': {
        title: 'Modelli di chat per 16 GB di VRAM',
        body: 'Gli LLM locali consigliati per una scheda grafica con 16 GB di memoria e 32 GB di memoria di sistema. La scheda contiene per intero un modello di chat fino a circa 13 GB, con lo spazio per il suo contesto.',
      },
      '24-gb': {
        title: 'Modelli di chat per 24 GB di VRAM',
        body: 'Gli LLM locali consigliati per una scheda grafica con 24 GB di memoria e 64 GB di memoria di sistema. La scheda contiene per intero un modello di chat fino a circa 20 GB, con lo spazio per il suo contesto.',
      },
      'no-graphics-card': {
        title: 'Modelli di chat senza scheda grafica',
        body: 'Gli LLM locali consigliati per un dispositivo senza scheda grafica, o con grafica integrata, e 16 GB di memoria di sistema. Metà della memoria di sistema, 8 GB, contiene il modello, e il lavoro lo fa il processore.',
      },
    },
    speeds: {
      title: 'Come vengono misurate le velocità',
      body: [
        'Hearthscale Server misura la velocità di scrittura di ogni modello di chat, e invia la mediana del giorno in un report giornaliero sulle prestazioni finché Share usage data è attivo.',
        'Una velocità è indicata quando almeno cinque dispositivi hanno segnalato il modello negli ultimi 30 giorni, tutti senza scheda grafica, tutti con memoria video nella stessa fascia (fino a 8, 12, 16 o 24 GB, o più) oppure tutti con la stessa scheda grafica. È la mediana delle loro velocità. Un report non identifica alcun dispositivo, quindi due dispositivi contano come diversi quando differiscono per processore, memoria di sistema o dispositivo grafico più grande. Quando un modello è stato segnalato da meno dispositivi, la velocità non è ancora indicata.',
      ],
      more: 'Cosa contiene un report giornaliero',
    },
    faqNote: 'Domande frequenti su come eseguire l’AI sul tuo dispositivo.',
    faq: [
      {
        question: 'Posso usare l’AI in locale senza scheda grafica?',
        answer:
          'Sì. Senza scheda grafica, il lavoro lo fa il processore, nella memoria di sistema, ed è più lento. Nel modulo di questa pagina, scegli “Nessuna o grafica integrata” per vedere i modelli consigliati per la tua memoria.',
      },
      {
        question: 'Quanta VRAM serve per un LLM locale?',
        answer:
          'La tua scheda grafica deve contenere i file del modello e il suo contesto, che occupa il 15% della dimensione dei file e almeno 1,5 GB. Hearthscale Server tiene inoltre liberi 512 MB della scheda per gli altri programmi. Quindi una scheda da 8 GB contiene per intero un modello di chat fino a 6 GB, e una scheda da 24 GB uno di circa 20 GB. Se la scheda non lo contiene tutto, il resto va nella memoria di sistema, che è più lenta.',
      },
      {
        question: 'Funziona con le schede grafiche AMD?',
        answer:
          'Sì. Su Windows e Linux, Hearthscale Server esegue i modelli su schede grafiche AMD e Intel con la versione Vulkan di ogni runtime che ne ha una. Su Linux, il Server può anche installare la versione ROCm di llama.cpp per le schede grafiche AMD.',
      },
      {
        question: 'Posso usare l’AI in locale su un portatile?',
        answer:
          'Sì. La grafica integrata condivide la memoria di sistema, quindi un portatile con grafica integrata riceve gli stessi consigli di un dispositivo senza scheda grafica. Un portatile con una propria scheda grafica riceve quelli per la memoria di quella scheda.',
      },
      {
        question: 'Che cosa significa “token al secondo”?',
        answer:
          'Un token è un breve frammento di testo, spesso una parte di una parola. Una risposta viene scritta un token alla volta, quindi i token al secondo indicano la velocità con cui appare.',
      },
      {
        question: 'Posso eseguire un modello che non è in questa pagina?',
        answer:
          'Sì. Explore in Hearthscale Server cerca in tutto Hugging Face, e l’indicatore sotto ogni file mostra se la tua scheda grafica può contenerlo. È supportato qualsiasi modello che un runtime di Hearthscale Server può eseguire.',
      },
      {
        question: 'Su quali sistemi funziona Hearthscale?',
        answer:
          'Un dispositivo a 64 bit con Windows 10 o 11, oppure Linux. La versione per macOS arriverà presto.',
      },
    ],
  },
  missing: {
    title: 'Pagina non trovata - Hearthscale',
    h1: 'Pagina non trovata.',
    body: 'A questo indirizzo non c’è nulla.',
    back: 'Torna alla pagina iniziale',
  },
  landing: {
    offline: {
      h1: 'AI offline sul tuo dispositivo.',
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
          title: 'Scopri cosa può eseguire il tuo dispositivo.',
          body: 'Prima di scaricare un modello, Hearthscale Server mostra quanta memoria richiede e se la tua scheda grafica può contenerlo per intero. Le schede grafiche NVIDIA, AMD e Intel sono compatibili, e senza scheda grafica il lavoro lo fa il processore.',
        },
        {
          title: 'Condividi i modelli sulla tua rete.',
          body: 'Esegui Hearthscale Server sul tuo dispositivo più potente, e gli altri tuoi dispositivi potranno usarne i modelli. Sulla stessa rete non servono né un account né l’accesso a internet.',
        },
      ],
      steps: {
        title: 'Dal download all’AI offline.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale e installalo sul tuo dispositivo Windows o Linux. Hearthscale Server, che esegue i modelli, è incluso.',
          },
          {
            title: 'Scarica i tuoi modelli.',
            body: 'Installa Ash dal Marketplace per chattare, e qualsiasi altra app tu voglia, come Dictation o Image studio. Scegli i modelli consigliati per il tuo dispositivo e scaricali mentre sei ancora online.',
          },
          {
            title: 'Disattiva la connessione.',
            body: 'Disattiva il Wi-Fi o scollega il cavo di rete, poi fai una domanda ad Ash. La risposta arriva dal modello sul tuo dispositivo.',
          },
        ],
      },
      faqNote: 'Domande frequenti sull’AI offline.',
      faq: [
        {
          question: 'Hearthscale funziona senza connessione a internet?',
          answer:
            'Sì. Dopo aver installato Hearthscale e un modello, puoi disattivare la connessione. Chat, app e modelli continuano a funzionare.',
        },
        {
          question: 'Esiste un’app di AI offline per Windows?',
          answer:
            'Sì. Hearthscale funziona su Windows 10 e 11 e su Linux a 64 bit. Una volta scaricati i modelli, puoi chattare, dettare testi, trascrivere registrazioni e creare immagini e musica senza connessione a internet.',
        },
        {
          question: 'Posso usare ChatGPT offline?',
          answer:
            'No. ChatGPT funziona sui server di OpenAI e richiede una connessione a internet. Con Hearthscale chatti con un modello come Qwen o Gemma sul tuo dispositivo, senza alcuna connessione.',
        },
        {
          question: 'Che cosa richiede una connessione a internet?',
          answer:
            'L’installazione e il primo avvio di Hearthscale, e il download di modelli, app e aggiornamenti. Anche la navigazione web, i connettori e i servizi cloud richiedono una connessione.',
        },
        {
          question: 'Quali modelli posso usare offline?',
          answer:
            'Qualsiasi modello che un runtime di Hearthscale Server può eseguire: modelli di chat come Qwen e Gemma, e modelli per voce, immagini, musica e video. Prima di scaricare un modello, il Server mostra quali modelli può eseguire il tuo dispositivo.',
        },
        {
          question: 'Quanta memoria serve per un modello di AI offline?',
          answer:
            'Un modello di chat ha bisogno di memoria per i suoi file e per la conversazione. A 4 bit, i file occupano circa 0,6 GB per ogni miliardo di parametri, quindi una scheda grafica da 8 GB contiene per intero un modello di chat di circa 9 miliardi di parametri. Senza scheda grafica e con 16 GB di memoria di sistema, il processore esegue un modello fino a 8 GB.',
        },
        {
          question: 'Mi serve un dispositivo potente?',
          answer:
            'No. Una scheda grafica rende i modelli più veloci, ma non è indispensabile. I modelli più piccoli funzionano su un normale portatile.',
        },
        {
          question: 'Posso creare immagini e musica offline?',
          answer:
            'Sì. Installa Image studio o Music studio dal Marketplace e scarica un modello per ciascuna mentre sei online. Dopodiché crei e modifichi immagini e canzoni sul tuo dispositivo, senza connessione.',
        },
        {
          question: 'Hearthscale è gratuito?',
          answer:
            'Sì. Hearthscale e le app create da Hearthscale sono gratuiti e non richiedono un account.',
        },
      ],
    },
    private: {
      h1: 'Chat AI privata, sul tuo dispositivo.',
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
          question: 'L’AI locale è sicura?',
          answer:
            'I tuoi dati restano sul tuo dispositivo, e Hearthscale limita ciò che le app possono fare. Ogni app viene eseguita in una sandbox e accede solo ai file e alle cartelle che le concedi, e per ogni app imposti un livello di autorizzazione. Su Windows, la sandbox richiede Windows 11 24H2 con l’aggiornamento di agosto 2026. Un dispositivo che usa i modelli del tuo Server non ha mai accesso ai file su quella macchina.',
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
            'L’installazione di Hearthscale, il primo avvio di Hearthscale Server, quando scarica i runtime adatti al tuo hardware, e il download di modelli, app e aggiornamenti. Dopodiché, Hearthscale funziona senza connessione.',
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
    server: {
      h1: 'Un server AI domestico per tutti i tuoi dispositivi.',
      lead: [
        'Esegui i modelli di AI sul tuo dispositivo più potente, e usali da tutti gli altri.',
        'Gratis, crittografato end-to-end, senza porte da aprire.',
      ],
      points: [
        {
          title: 'Nessuna porta da aprire.',
          body: 'I tuoi dispositivi si collegano al Server con la crittografia end-to-end, quindi solo i due dispositivi possono leggere ciò che si inviano. Non devi aprire alcuna porta sul router. A casa, un dispositivo trova il Server sulla rete locale senza account e senza connessione a internet. Altrove, i dispositivi si collegano tramite un relay pubblico che non può leggere ciò che vi transita.',
        },
        {
          title: 'Ogni nuovo dispositivo lo approvi tu.',
          body: 'Ogni dispositivo su cui accedi al tuo account Hearthscale viene approvato una volta, nel browser, e poi usa il Server senza nient’altro da configurare. Qualsiasi altro dispositivo deve prima chiedere: la finestra del Server mostra il nome del dispositivo e l’inizio e la fine del suo id, e tu scegli Allow o Deny. Con Revoke, l’accesso di un dispositivo termina subito.',
        },
        {
          title: 'I tuoi modelli, mai i tuoi file.',
          body: 'Un dispositivo collegato può vedere l’elenco dei modelli del Server e inviare loro dei prompt. Non può raggiungere file, comandi, password o altre credenziali sul dispositivo del Server. Le app e gli strumenti dei loro agenti vengono sempre eseguiti sul dispositivo su cui lavori.',
        },
        {
          title: 'Ogni tipo di modello in un unico posto.',
          body: 'Hearthscale Server scarica, carica ed esegue i modelli per tutte le tue app: chat, visione, trascrizione, voce, immagini, musica e video. Explore cerca su Hugging Face e indica se la tua scheda grafica può contenere ogni file. Per ogni runtime, il programma che esegue un modello, il Server installa la versione adatta al tuo hardware.',
        },
        {
          title: 'Un server domestico senza schermo.',
          body: 'Su Linux o Windows, un solo comando installa il Server con hearthd, il comando da terminale, che può anche avviare il Server ogni volta che accedi. Su un server domestico o un NAS, esegui il Server in Docker, con una scheda grafica NVIDIA, AMD o Intel oppure solo sul processore. Lo configuri una volta in un browser.',
        },
        {
          title: 'Gestiscilo da qualsiasi dispositivo.',
          body: 'Sul tuo portatile, apri in Hearthscale la finestra del Server del tuo server domestico. Funziona proprio come la finestra sul dispositivo del Server: scarica, carica ed elimina modelli, e cambia le versioni dei runtime. Quando un’app su un altro dispositivo ha bisogno di un modello, non viene scaricato nulla finché non approvi la richiesta nella finestra del Server.',
        },
      ],
      steps: {
        title: 'Configura il tuo server AI domestico.',
        items: [
          {
            title: 'Installa il Server.',
            body: 'Sul dispositivo con la scheda grafica più potente e più memoria, installa Hearthscale, oppure solo Hearthscale Server. Su un dispositivo senza schermo, usa l’installazione con un comando o Docker. Al primo avvio vengono scaricati i runtime per questo dispositivo, quindi una volta serve una connessione a internet.',
          },
          {
            title: 'Scarica un modello.',
            body: 'Apri Explore nella finestra del Server. Recommended mostra per primi i modelli per questo dispositivo. Scegli un modello e un file, poi scegli Download.',
          },
          {
            title: 'Collega gli altri tuoi dispositivi.',
            body: 'Accedi allo stesso account Hearthscale su ogni dispositivo, oppure aggiungi il Server in Settings → Providers → Add a device e scegli Allow sul Server. Nel selettore dei modelli, i modelli del Server mostrano On e il nome del dispositivo, come On homelab.',
          },
        ],
      },
      faqNote: 'Domande frequenti su Hearthscale Server.',
      faq: [
        {
          question: 'Che cos’è un server AI domestico?',
          answer:
            'Un server AI domestico è un dispositivo di casa che esegue modelli di AI per gli altri tuoi dispositivi, così un portatile può usare modelli più grandi di quelli che potrebbe eseguire da solo. Si chiama anche server LLM self-hosted: un LLM, un modello linguistico di grandi dimensioni, è il tipo di modello alla base di una chat. Con Hearthscale, può esserlo qualsiasi dispositivo Windows o Linux a 64 bit con Hearthscale Server, come un desktop con una scheda grafica potente, un mini PC o un NAS.',
        },
        {
          question: 'Come uso un LLM locale da un altro dispositivo?',
          answer:
            'Installa Hearthscale sull’altro dispositivo. Accedi allo stesso account Hearthscale su entrambi, oppure aggiungi il Server con l’endpoint id che trovi nella finestra del Server e consenti lì il nuovo dispositivo. Poi scegli uno dei modelli del Server in una conversazione, e le risposte arrivano dal Server.',
        },
        {
          question: 'Posso usare il mio server AI domestico fuori casa?',
          answer:
            'Sì. Un dispositivo del tuo account raggiunge il Server da qualsiasi rete, senza porte da aprire né VPN da configurare. Un dispositivo che non è nel tuo account ha bisogno dell’endpoint id del Server, indirizzo e chiave in uno, che trovi in API & access nella finestra del Server. Il dispositivo del Server deve restare acceso, non in sospensione e connesso.',
        },
        {
          question: 'Il Server ha un’API per LLM locali?',
          answer:
            'Sì. Altri programmi sul dispositivo del Server possono usare i modelli tramite un’API compatibile con OpenAI all’indirizzo http://127.0.0.1:7283/v1, con il token di API & access. L’indirizzo funziona solo su quel dispositivo, quindi gli altri dispositivi usano il Server tramite Hearthscale. L’API risponde alle API Chat Completions e Responses di OpenAI e alla Messages API di Anthropic.',
        },
        {
          question: 'Posso eseguire il Server in Docker?',
          answer:
            'Sì. L’immagine hearthscale/server funziona su dispositivi x86 a 64 bit (x64) e conserva modelli e impostazioni in un unico volume. Per una scheda grafica NVIDIA, installa NVIDIA Container Toolkit sull’host; per una scheda AMD o Intel, dai al container /dev/dri. Senza scheda grafica, i modelli vengono eseguiti sul processore.',
        },
        {
          question: 'Di quale hardware ha bisogno un server AI domestico?',
          answer:
            'Un dispositivo a 64 bit con Windows 10 o 11, oppure Linux, che resti acceso: un dispositivo in sospensione non può rispondere. Più memoria ha la scheda grafica, più grandi sono i modelli che può contenere, ed Explore indica se la scheda può contenere ogni file prima che tu lo scarichi. Senza scheda grafica, i modelli vengono eseguiti sul processore.',
        },
        {
          question: 'Hearthscale Server funziona su Mac?',
          answer:
            'Non ancora. Hearthscale Server funziona su Windows 10 e 11 e su Linux, a 64 bit.',
        },
        {
          question: 'Hearthscale Server è gratuito?',
          answer:
            'Sì, come Hearthscale, e non richiede un account. Durante l’accesso anticipato, il Server è gratuito anche al lavoro.',
        },
      ],
    },
    agent: {
      h1: 'Un agente AI locale per il tuo dispositivo.',
      lead: [
        'Chiedi ad Ash, un agente AI gratuito, di lavorare su file, documenti e codice.',
        'In privato, con un modello sul tuo dispositivo.',
      ],
      points: [
        {
          title: 'Un agente AI che funziona in locale.',
          body: 'Ash usa un modello di chat in grado di usare strumenti, come leggere un file o eseguire un comando, su questo dispositivo o su un altro con Hearthscale Server. Con un modello locale, prompt e file restano sui tuoi dispositivi, e puoi lavorare senza connessione a internet. La connessione serve solo per le ricerche sul web e per i connettori ai servizi online.',
        },
        {
          title: 'Fai domande sui tuoi file e sui tuoi numeri.',
          body: 'Ash legge i file nella tua cartella home e nelle cartelle che alleghi a una conversazione. Per un totale, una media o un grafico, Ash scrive un breve programma Python che legge il file CSV o il foglio di calcolo, poi indica il risultato con il periodo e il numero di righe da cui deriva. Prova “Quanto ho speso al supermercato il mese scorso? Il file esportato è in Download.”',
        },
        {
          title: 'Crea documenti e riordina le cartelle.',
          body: 'Chiedi un file Word, Excel o PowerPoint, e Ash lo crea, poi rilegge il file salvato per confrontarlo con la tua richiesta. Per riordinare una cartella, Ash ordina i file per tipo, trova i duplicati in base al contenuto e alla fine conta i file, così non se ne perde nessuno. Ash elimina un duplicato solo se glielo chiedi. Prova “Sposta le fatture che sono in Download in una cartella chiamata Fatture.”',
        },
        {
          title: 'Ricerche sul web, con le fonti.',
          body: 'Con l’app Browser, che si installa insieme ad Ash, una domanda diventa da due a cinque domande più piccole, e Ash legge pagine web per ciascuna. Un risultato resta nel report solo se la citazione su cui si basa si trova in una pagina letta da Ash, e ogni risultato rimanda alla sua pagina. Prova “Fai una ricerca su quanto funzionano bene le pompe di calore nelle case vecchie con i termosifoni.”',
        },
        {
          title: 'Un agente locale per il coding.',
          body: 'Dai ad Ash la cartella di un repository con accesso in lettura e scrittura, poi descrivi la modifica e come verificarla. Rivedi le modifiche in Diff, commenta le righe per il tuo prossimo messaggio, ed esegui i tuoi comandi in Terminal accanto alla conversazione. Prova “Trova dove sono configurati i timeout delle richieste, migliora il messaggio di errore e mostrami i file modificati.”',
        },
        {
          title: 'Una sandbox, e livelli di autorizzazione a tua scelta.',
          body: 'I comandi vengono eseguiti in una sandbox che li limita alle cartelle in cui lavora Ash. Con Supervised, il livello da cui parte una nuova installazione, Ash chiede conferma prima di ogni passo al di fuori dell’accesso che hai concesso. Con Auto, una revisione controlla quel passo e rifiuta ciò che non la supera; con Full access, il passo viene eseguito.',
        },
      ],
      steps: {
        title: 'Dall’installazione al primo compito.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale per Windows o Linux e segui i primi passaggi. Scarica un modello consigliato quando la configurazione iniziale ne propone uno, oppure più tardi dal selettore dei modelli.',
          },
          {
            title: 'Installa Ash.',
            body: 'Scegli Marketplace nella barra laterale, apri Ash e scegli Install. Il Browser arriva insieme ad Ash per le ricerche sul web; se non lo vuoi, disattivalo nella scheda di installazione.',
          },
          {
            title: 'Assegna un compito ad Ash.',
            body: 'Scegli un modello in basso a destra nel campo del messaggio, scrivi una richiesta e premi Invio. Inizia con un compito il cui risultato sia facile da verificare, come “Aiutami a pianificare tre cene con riso, spinaci, limoni e ceci.”',
          },
        ],
      },
      faqNote: 'Domande frequenti su Ash e sugli agenti AI locali.',
      faq: [
        {
          question: 'Esiste un agente AI gratuito per Windows?',
          answer:
            'Sì. Ash è gratuito, come Hearthscale e le altre app create da Hearthscale, e funziona su Windows 10 e 11 e su Linux. Non serve un account, e l’accesso anticipato è gratuito per tutti, anche al lavoro.',
        },
        {
          question: 'Quali modelli può usare Ash?',
          answer:
            'Qualsiasi modello di chat in grado di usare strumenti: su questo dispositivo, su un altro con Hearthscale Server, in Ollama o LM Studio, oppure presso un servizio cloud che aggiungi. In Explore, nella finestra del Server, un’icona su ogni modello indica se può usare strumenti. Con un servizio cloud, ciò che invii va a quel servizio.',
        },
        {
          question: 'Che cosa serve per usare un agente AI locale?',
          answer:
            'Windows 10 o 11, oppure Linux, su un dispositivo a 64 bit. La scheda grafica è facoltativa; con una scheda grafica, le risposte arrivano più velocemente. Su Windows, la sandbox dei comandi richiede Windows 11 24H2 con l’aggiornamento di agosto 2026 o successivo. Su una versione precedente, Settings → Permissions mostra Not enforced, e i comandi vengono eseguiti con i tuoi stessi permessi.',
        },
        {
          question: 'Ash funziona offline?',
          answer:
            'Sì, con un modello locale. Le domande su file, numeri, documenti e codice funzionano senza connessione a internet. Le ricerche sul web richiedono una connessione, e lo stesso vale per i connettori ai servizi online e per i modelli cloud.',
        },
        {
          question: 'Ash può controllare il mouse o altri programmi?',
          answer:
            'No. Ash non muove il mouse e non usa le finestre di altri programmi. Ash lavora tramite i file, i comandi nella sandbox e l’app Browser, dove Ash può fare clic e scrivere nelle pagine web, in una scheda che puoi aprire accanto alla conversazione.',
        },
        {
          question: 'Ash funziona su Mac?',
          answer:
            'Non ancora. Hearthscale e Ash funzionano su Windows 10 e 11 e su Linux, a 64 bit.',
        },
        {
          question: 'Ash può eseguire attività programmate?',
          answer:
            'Sì, con l’app gratuita Schedules. Chiedilo in una conversazione, per esempio “Ogni venerdì alle 17:00, elenca le attività non completate dalle mie note in Documenti”, oppure crea l’attività in Schedules. Le attività vengono eseguite mentre Hearthscale è in esecuzione, anche con la finestra chiusa.',
        },
        {
          question: 'Ash ricorda le cose tra una conversazione e l’altra?',
          answer:
            'Sì, in un progetto. Lì Ash tiene delle note sul tuo lavoro e le legge all’inizio di ogni conversazione del progetto. Leggi, modifica o disattiva le note in Settings → Memory.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code e Codex con modelli locali.',
      lead: [
        'Usa il tuo agente di coding con un modello di questo dispositivo, o di un altro dei tuoi.',
        'Gratis, con un solo comando, e la tua configurazione resta com’è.',
      ],
      points: [
        {
          title: 'Un modello locale al posto di un modello cloud.',
          body: 'Claude Code e Codex inviano le richieste a un modello del tuo Hearthscale Server, non ad Anthropic o a OpenAI. I tuoi prompt, i tuoi file e le risposte del modello restano sui tuoi dispositivi. Lo strumento invia il token dell’API dei modelli, non le credenziali del tuo account Claude o ChatGPT, quindi i limiti di utilizzo del tuo piano non si applicano.',
        },
        {
          title: 'Il modello su un dispositivo, lo strumento su un altro.',
          body: 'Tieni il modello su un desktop con una scheda grafica dotata di molta memoria e lavora su un portatile. Lo strumento legge e modifica i file ed esegue i suoi comandi sul dispositivo su cui lavori. All’altro dispositivo vanno solo le sue richieste al modello, tramite la connessione crittografata che Hearthscale usa già tra i tuoi dispositivi, senza porte da aprire. Quel dispositivo non ha accesso ai tuoi file, ai tuoi comandi o alle tue credenziali.',
        },
        {
          title: 'Da Settings, o con un solo comando.',
          body: 'In Settings → Model API, scegli un modello nella scheda di Claude Code o di Codex, poi scegli Open in a folder… e seleziona la cartella del tuo progetto. Lì si apre la tua app di terminale predefinita, con lo strumento che usa quel modello. In un terminale, hearthscale launch claude e hearthscale launch codex fanno lo stesso.',
        },
        {
          title: 'La tua configurazione resta com’è.',
          body: 'Hearthscale non modifica alcun file dei due strumenti e configura solo lo strumento che avvia. Se avvii claude o codex direttamente, usano la configurazione e l’account di sempre.',
        },
        {
          title: 'Il contesto del modello, a ogni avvio.',
          body: 'Quando uno strumento si avvia, Hearthscale gli passa il contesto del modello: quello con cui il modello è caricato, oppure quello che il suo Server pianifica in base alla memoria libera. Così lo strumento compatta una conversazione lunga prima che il Server la rifiuti.',
        },
        {
          title: 'Per qualsiasi programma con un URL di base.',
          body: 'L’API dei modelli risponde alle API Chat Completions e Responses di OpenAI e alla Messages API di Anthropic all’indirizzo http://127.0.0.1:7286, con un token. Qualsiasi programma che ti permetta di impostare un URL di base per l’API di OpenAI o per quella di Anthropic può usare i tuoi modelli attraverso di essa, mentre Hearthscale è in esecuzione.',
        },
      ],
      steps: {
        title: 'Dall’installazione al primo compito.',
        items: [
          {
            title: 'Installa Hearthscale e un modello.',
            body: 'Scarica Hearthscale per Windows o Linux e segui i primi passaggi. Poi scarica un modello di chat in grado di usare strumenti: in Explore, nella finestra del Server, un’icona su un risultato indica che il modello può usare strumenti.',
          },
          {
            title: 'Installa Claude Code o Codex.',
            body: 'Installa ciascuno strumento seguendo le istruzioni del suo sviluppatore. Hearthscale trova ognuno tramite il suo comando, claude o codex. Dopo averne installato uno, apri un nuovo terminale.',
          },
          {
            title: 'Avvia lo strumento nel tuo progetto.',
            body: 'Apri Settings → Model API e attiva Let programs on this device use your models. Scegli un modello nella scheda dello strumento, poi Open in a folder…, e seleziona la cartella del tuo progetto. Oppure esegui hearthscale launch claude in quella cartella.',
          },
        ],
      },
      faqNote: 'Domande frequenti su Claude Code, Codex e i modelli locali.',
      faq: [
        {
          question: 'Claude Code può usare un modello locale?',
          answer:
            'Sì. Hearthscale Server risponde alla Messages API di Anthropic, quella che usa Claude Code. Attiva Settings → Model API, poi avvia Claude Code da quella pagina o con hearthscale launch claude, e le sue richieste vanno al modello che scegli.',
        },
        {
          question: 'Claude Code è gratis con un modello locale?',
          answer:
            'Hearthscale, Hearthscale Server e l’API dei modelli sono gratuiti, e un modello locale non costa nulla per richiesta. Claude Code invia il token dell’API dei modelli, non le credenziali del tuo account Claude, quindi i limiti di utilizzo del tuo piano non si applicano.',
        },
        {
          question: 'Quale modello locale usare con Claude Code?',
          answer:
            'Un modello di chat in grado di usare strumenti, con un contesto di circa 64.000 token o più. Claude Code e Codex lavorano tramite chiamate agli strumenti e inviano istruzioni lunghe a ogni richiesta. Un modello più piccolo, o una sua quantizzazione più bassa, lascia spazio a un contesto più lungo sulla stessa scheda grafica.',
        },
        {
          question: 'Posso usare un modello su un altro dispositivo?',
          answer:
            'Sì. L’API dei modelli offre i modelli di chat di ogni Hearthscale Server che questo dispositivo usa: i Server del tuo account e quelli che hai aggiunto e che hanno autorizzato questo dispositivo. Un modello su un altro dispositivo ha un id con il nome di quel dispositivo, come qwen3.6-35b-a3b@desk. Quel dispositivo deve essere acceso, con il suo Server in esecuzione.',
        },
        {
          question: 'Anche Codex funziona con i modelli locali?',
          answer:
            'Sì. Codex usa la Responses API dell’API dei modelli, tramite un provider chiamato hearthscale che hearthscale launch codex passa come opzioni --config. Le opzioni valgono solo per quell’esecuzione, e codex avviato direttamente mantiene la tua configurazione di sempre.',
        },
        {
          question: 'Claude Code invia ancora qualcosa ad Anthropic?',
          answer:
            'I tuoi prompt, i tuoi file e le risposte del modello vanno solo ai tuoi Server. Claude Code fa comunque alcune richieste proprie, come le metriche di utilizzo e il controllo degli aggiornamenti. La guida completa indica le due impostazioni che le disattivano.',
        },
        {
          question: 'Le richieste di autorizzazione di Claude Code restano attive?',
          answer:
            'Sì. Claude Code e Codex vengono eseguiti come programmi tuoi, fuori dalla sandbox e dai livelli di autorizzazione di Hearthscale, e restano attive le loro richieste di autorizzazione.',
        },
        {
          question: 'Funziona su Mac?',
          answer: 'Non ancora. Hearthscale funziona su Windows 10 e 11 e su Linux, a 64 bit.',
        },
      ],
    },
    dictation: {
      h1: 'Dettatura vocale che funziona offline.',
      lead: [
        'Tieni premuto un tasto e parla: il testo appare ovunque tu stia scrivendo.',
        'Da voce a testo gratis per Windows e Linux, sul tuo dispositivo.',
      ],
      points: [
        {
          title: 'Da voce a testo in qualsiasi programma.',
          body: 'Tieni premuto Ctrl+Shift+Space in un documento, un’email, una chat o un terminale, e parla. Rilascia i tasti, e il testo appare dove stavi scrivendo. Con un modello vocale in streaming, le parole appaiono mentre parli. Scegli altri tasti in Settings, oppure un tasto solo, come Right Ctrl.',
        },
        {
          title: 'Riconoscimento vocale offline.',
          body: 'Hearthscale Server esegue il modello di riconoscimento vocale sul tuo dispositivo, così puoi dettare senza connessione a internet. L’audio resta in memoria finché non appare il testo successivo. Un modello cloud viene usato solo se ne scegli uno per Dictation.',
        },
        {
          title: 'Testo pulito, non una trascrizione grezza.',
          body: 'Clean up elimina gli intercalari e le false partenze, mantiene la tua ultima correzione e sistema la punteggiatura, con un modello di chat sul tuo dispositivo. Lo stile si adatta al programma in cui scrivi: una chat, un’email o uno strumento di programmazione. Senza un modello di chat, suoni come “ehm” e “uhm” vengono comunque tolti.',
        },
        {
          title: 'I tuoi nomi e termini, scritti correttamente.',
          body: 'Aggiungi al dizionario i nomi e i termini che pronunci. Per una parola che continua a uscire sbagliata, scrivi una riga come “Parakeet = para keet”. Con un modello vocale che supporta la traduzione, Translate to English ti dà un testo in inglese da qualsiasi lingua.',
        },
        {
          title: 'Scegli il tuo modello vocale.',
          body: 'Scegli le tue lingue, e l’elenco mostra i modelli vocali per quelle lingue, come Whisper e Parakeet. Ogni riga mostra un voto da A a F per gli errori, e il tempo richiesto da 30 secondi di parlato su un hardware di riferimento. Get more models apre Hearthscale Server, con i modelli vocali per le tue lingue.',
        },
        {
          title: 'Dettatura vocale su Linux.',
          body: 'Dictation funziona su X11 e Wayland. La prima volta, inserisci la tua password per dare a Hearthscale l’accesso alla tastiera. Il testo viene inserito tramite gli appunti, che vengono ripristinati poco dopo. In un terminale, Right Ctrl o un tasto del mouse funziona bene come tasto, perché lì non scrive nulla.',
        },
      ],
      steps: {
        title: 'Inizia a dettare in tre passaggi.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale per Windows 10 o 11, oppure Linux. È gratis, non richiede un account e include Hearthscale Server, che esegue il modello vocale.',
          },
          {
            title: 'Installa Dictation.',
            body: 'In Hearthscale, apri il Marketplace, scegli Dictation, poi Install. Dictation è gratis, e non c’è nessuna finestra da aprire: i tasti funzionano in ogni programma.',
          },
          {
            title: 'Scarica un modello e parla.',
            body: 'Scarica il modello vocale che l’introduzione propone per la tua lingua e, se vuoi, un modello di chat per Clean up. Poi tieni premuto Ctrl+Shift+Space, parla e rilascia i tasti.',
          },
        ],
      },
      compare: {
        title: 'Dictation a confronto.',
        note: 'Dalle pagine di ciascun produttore, verificate il 16 novembre 2026. La digitazione vocale è inclusa in Windows, Wispr Flow funziona anche su Mac e smartphone, e con Dragon puoi anche controllare il dispositivo con la voce.',
        columns: [
          'Dictation',
          'Digitazione vocale di Windows',
          'Wispr Flow',
          'Dragon Professional',
        ],
        rows: [
          {
            label: 'Dove la voce diventa testo',
            cells: [
              'Sul tuo dispositivo',
              'Nel servizio online di Microsoft',
              'Nel cloud di Wispr',
              'Sul dispositivo',
            ],
          },
          {
            label: 'Senza connessione a internet',
            cells: ['Funziona', 'Non funziona', 'Non funziona', 'Funziona dopo l’attivazione'],
          },
          {
            label: 'Sistemi',
            cells: ['Windows e Linux', 'Windows', 'Mac, Windows, iPhone e Android', 'Windows'],
          },
          {
            label: 'Prezzo',
            cells: [
              'Gratis',
              'Inclusa in Windows',
              'Gratis con un limite settimanale di parole, o 15 USD al mese',
              'Licenza a pagamento',
            ],
          },
          {
            label: 'Comandi vocali',
            cells: [
              'No',
              'Modifiche, come “elimina elemento”',
              'Riscrive il testo selezionato, con Pro',
              'Comandi e macro per qualsiasi programma',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: usare la digitazione vocale sul PC',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: prezzi', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: controllo dei dati', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: come usare Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: scheda tecnica di Dragon Professional v16',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Domande frequenti sulla dettatura vocale.',
      faq: [
        {
          question: 'Esiste un programma di dettatura vocale gratis per Windows?',
          answer:
            'Sì. Dictation è gratis, e lo è anche Hearthscale, senza account. Entrambi funzionano su Windows 10 e 11 e su Linux, a 64 bit.',
        },
        {
          question: 'Il riconoscimento vocale funziona offline su Windows 11?',
          answer:
            'Con Dictation, sì: una volta scaricato il modello vocale, puoi disattivare la connessione a internet. La digitazione vocale di Windows, che si avvia con il tasto Windows+H, richiede una connessione, perché usa il riconoscimento vocale online di Microsoft.',
        },
        {
          question: 'Come faccio a scrivere con la voce sul mio dispositivo?',
          answer:
            'Tieni premuto Ctrl+Shift+Space ovunque tu possa scrivere, da un programma di videoscrittura a un browser o un terminale, poi parla e rilascia i tasti. Un campo password non viene mai letto, e le parole pronunciate in un campo password restano fuori da History.',
        },
        {
          question: 'In quali lingue posso dettare?',
          answer:
            'Nelle lingue del modello vocale che scegli. Scegli le tue lingue in Models, in Settings → Apps → Dictation, e l’elenco mostra i modelli per quelle lingue. L’app Hearthscale è in inglese.',
        },
        {
          question: 'Serve una scheda grafica per il riconoscimento vocale?',
          answer:
            'No. Hearthscale Server esegue i modelli Whisper sul processore. Una scheda grafica rende più veloce Clean up con un modello di chat.',
        },
        {
          question: 'La dettatura vocale funziona su Wayland?',
          answer:
            'Sì. I tasti funzionano allo stesso modo su X11 e su Wayland. Su Wayland, il programma in primo piano non è noto, quindi lo stile del testo non si adatta a quel programma.',
        },
        {
          question: 'Dove viene conservata la cronologia delle dettature?',
          answer:
            'Sul tuo dispositivo. History conserva ogni dettatura, così puoi copiarla di nuovo, e si apre da Settings o dall’icona nell’area di notifica. Se disattivi Keep history, la cronologia viene eliminata.',
        },
        {
          question: 'Esiste una versione per Mac?',
          answer:
            'Non ancora. Hearthscale è disponibile per Windows 10 e 11 e per Linux, a 64 bit.',
        },
      ],
    },
    meetingNotes: {
      h1: 'Appunti delle riunioni con l’AI, senza bot nella chiamata.',
      lead: [
        'Ogni parola mentre le persone parlano, e note chiare alla fine della riunione.',
        'Sul tuo dispositivo, per Windows e Linux. Gratis, senza account.',
      ],
      points: [
        {
          title: 'Un AI note taker senza bot.',
          body: 'Entrambe le parti di una chiamata vengono ascoltate tramite il tuo microfono e l’audio riprodotto dal tuo dispositivo. Nulla si unisce alla riunione, quindi funziona qualsiasi programma per chiamate, e anche una riunione in presenza. Quando un programma per chiamate inizia a usare il microfono, ti viene chiesto se vuoi prendere appunti.',
        },
        {
          title: 'Note con la struttura della tua riunione.',
          body: 'Scrivi brevi punti in My notes mentre le persone parlano, poi scegli Stop. I tuoi punti e la trascrizione diventano note ordinate nelle sezioni di un tipo di riunione, come un colloquio individuale o una chiamata commerciale. Le tue parole restano come le hai scritte, e l’orario dopo ogni riga aggiunta apre quel momento della trascrizione.',
        },
        {
          title: 'Trascrizione dal vivo, con i nomi.',
          body: 'Ogni riga appare mentre le persone parlano, con chi l’ha detta e quando. Dai un nome a un interlocutore una volta, e tutte le sue righe prendono quel nome. Per distinguere le voci serve un modello di riconoscimento degli interlocutori, detto modello di diarizzazione, che è facoltativo.',
        },
        {
          title: 'Fai domande su una riunione, o su tutte.',
          body: 'Ask risponde a domande su una riunione, oppure su tutte le riunioni dalla pagina iniziale. Salva le richieste che fai spesso, come un’email di follow-up o i prossimi passi, e digita / per usarne una. Search trova le riunioni per titolo, note o trascrizione.',
        },
        {
          title: 'Trascrivi la registrazione di una riunione.',
          body: 'Hai già una registrazione? Scegli Transcribe a recording e seleziona il file audio. Diventa una riunione come le altre, con trascrizione e note.',
        },
        {
          title: 'Trascrizione delle riunioni in locale e offline.',
          body: 'Con i modelli di trascrizione e di chat sul tuo dispositivo, trascrizione e note non richiedono una connessione a internet. L’audio non viene conservato: ogni riunione è una cartella di file di testo (Markdown) sul tuo dispositivo. Nulla esce dal dispositivo, a meno che tu non scelga un modello cloud.',
        },
      ],
      steps: {
        title: 'I tuoi primi appunti in tre passaggi.',
        items: [
          {
            title: 'Scarica Hearthscale.',
            body: 'Hearthscale è gratuito per Windows 10 e 11 e per Linux, e non richiede un account. Hearthscale Server, che si installa insieme, esegue i modelli.',
          },
          {
            title: 'Aggiungi Meeting notes.',
            body: 'Installa Meeting notes dal Marketplace. L’introduzione propone un modello di trascrizione e un modello di chat consigliati per il tuo dispositivo: scaricali entrambi.',
          },
          {
            title: 'Registra una riunione.',
            body: 'Apri Meeting notes dalla barra laterale e scegli Record. Scegli Stop quando la riunione finisce, e appaiono le tue note.',
          },
        ],
      },
      compare: {
        title: 'Meeting notes a confronto.',
        note: 'Dalle pagine di ciascun produttore, verificate il 16 novembre 2026. Otter, Granola e Fireflies funzionano anche su Mac e smartphone, e permettono a un team di condividere le note.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Registra senza bot nella chiamata',
            cells: ['Sì', 'Sì, nell’app desktop', 'Sì', 'Sì, nell’app desktop'],
          },
          {
            label: 'Dove la voce diventa testo',
            cells: ['Sul tuo dispositivo', 'Nel cloud', 'Nel cloud', 'Nel cloud'],
          },
          {
            label: 'Senza connessione a internet',
            cells: [
              'Funziona',
              'Registra, e trascrive al ritorno della connessione',
              'La trascrizione richiede una connessione',
              'La trascrizione richiede una connessione',
            ],
          },
          {
            label: 'Sistemi',
            cells: [
              'Windows e Linux',
              'Mac, Windows, iPhone, Android e Chrome',
              'Mac, Windows, iPhone e Android',
              'Mac, Windows, iPhone, Android e Chrome',
            ],
          },
          {
            label: 'Piano gratuito',
            cells: [
              'Gratis, senza limiti di minuti',
              '300 minuti al mese, 30 minuti a riunione',
              'Per le note più vecchie di 30 giorni serve un piano a pagamento',
              'Riepiloghi AI limitati, 400 minuti di archiviazione',
            ],
          },
          { label: 'Account', cells: ['Non necessario', 'Necessario', 'Necessario', 'Necessario'] },
        ],
        sources: [
          { label: 'Otter: prezzi', url: 'https://otter.ai/pricing' },
          { label: 'Otter: home page', url: 'https://otter.ai/' },
          { label: 'Otter: app desktop', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter Help: registrare offline',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: home page', url: 'https://www.granola.ai/' },
          { label: 'Granola: prezzi', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: sicurezza', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: prezzi', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: app desktop', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: lancio dell’app desktop',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies Guide: caricare file nell’app mobile',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Domande frequenti sugli appunti delle riunioni con l’AI.',
      faq: [
        {
          question: 'Un bot partecipa alla mia riunione?',
          answer:
            'No. Nulla si unisce alla chiamata, quindi gli altri non vedono nessun bot né un partecipante in più. È il tuo dispositivo a registrare la riunione.',
        },
        {
          question: 'Funziona con Zoom, Microsoft Teams e Google Meet?',
          answer:
            'Sì, e con Webex, Zoho Meeting, Jitsi Meet, gli huddle di Slack, Discord, WhatsApp e qualsiasi altro programma per chiamate, nel browser o come app. L’audio viene preso dal tuo dispositivo, non dal servizio di chiamata.',
        },
        {
          question: 'Funziona anche per riunioni in presenza, lezioni e telefonate?',
          answer:
            'Sì. In una stanza, il microfono del tuo dispositivo registra tutte le persone che parlano vicino, quindi una riunione in presenza o una lezione funziona come una chiamata. Una telefonata viene acquisita per intero quando la fai con un programma per chiamate sul tuo dispositivo. Con una chiamata su un telefono separato, viene registrato solo ciò che sente il microfono del tuo dispositivo.',
        },
        {
          question: 'Serve il consenso per registrare una riunione?',
          answer:
            'Chiedilo sempre. Informa tutti che prendi appunti da una registrazione, e ottieni il loro consenso prima di scegliere Record. Poiché nessun bot si unisce alla chiamata, gli altri non vedono alcun segno della registrazione. Le norme sulla registrazione variano da paese a paese.',
        },
        {
          question: 'Posso usarlo per incontri con pazienti o clienti?',
          answer:
            'Con i modelli sul tuo dispositivo, audio, trascrizione e note restano lì, e l’audio non viene conservato. Con un modello su un altro dei tuoi dispositivi, ciò che serve a quel modello va lì tramite una connessione crittografata. Con un modello cloud, va al fornitore. I dati di utilizzo non contengono mai conversazioni o file, e puoi disattivarne l’invio in Settings → Privacy.',
        },
        {
          question: 'Esiste un’app gratis per trascrivere le riunioni, senza limiti?',
          answer:
            'Meeting notes è gratis e non richiede un account. Non ci sono minuti da contare né limiti al numero di riunioni, perché il lavoro avviene sul tuo dispositivo.',
        },
        {
          question: 'Quali lingue può trascrivere?',
          answer:
            'Quelle del modello di trascrizione che scegli. In Settings → Apps → Meeting notes, scegli le tue lingue in Models, poi un modello per quelle lingue. I menu di Hearthscale sono in inglese.',
        },
        {
          question: 'Che cosa serve per usarlo?',
          answer:
            'Windows 10 o 11, oppure Linux, su un dispositivo a 64 bit. L’introduzione propone i modelli consigliati per il tuo dispositivo. Le note scritte da un modello di chat sotto i 4 miliardi di parametri circa, una misura della dimensione di un modello, spesso ripetono la trascrizione, quindi scegline uno più grande se il tuo dispositivo può eseguirlo.',
        },
        {
          question: 'Esiste una versione per Mac?',
          answer:
            'Non ancora. Hearthscale e Meeting notes funzionano su Windows 10 e 11 e su Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Crea e modifica immagini con l’AI in locale.',
      lead: [
        'Scrivi cosa vuoi vedere, e l’immagine viene creata sul tuo dispositivo.',
        'Gratis per Windows e Linux, senza crediti e senza account.',
      ],
      points: [
        {
          title: 'Immagini da poche parole.',
          body: 'Descrivi l’immagine e scegli Make. Scegli forma e dimensioni, e se vuoi aggiungi uno stile come Photo, Watercolour o Pixel art. Poi crea varianti di un’immagine, poco o molto diverse, oppure altre immagini simili.',
        },
        {
          title: 'Modifica le tue foto a parole.',
          body: 'Apri una tua foto, o un’immagine che hai creato, e di’ cosa cambiare, come la stagione o la luce. Per cambiare solo una parte, segnala quella parte con il pennello o con un riquadro e di’ cosa ci va; tutto ciò che è fuori dai segni resta com’era. Con un modello pensato per la modifica, come Qwen-Image-Edit o FLUX.1 Kontext, basta un clic per rimuovere tutto il testo o lo sfondo. Puoi anche estendere un’immagine oltre i bordi, o ingrandirla in una copia più grande e nitida.',
        },
        {
          title: 'Esegui Stable Diffusion e FLUX in locale.',
          body: 'Hearthscale Server esegue, tra le altre, le famiglie di modelli di immagini Stable Diffusion, FLUX, Qwen-Image e Z-Image, con modelli come FLUX 3 Image Klein e Qwen-Image 2.1. Scegli un modello nel selettore sotto il prompt, oppure cerca dal Server su Hugging Face, il sito dove si condividono i modelli aperti. Confronta da due a quattro modelli con le stesse parole, uno accanto all’altro, per scegliere quello che preferisci.',
        },
        {
          title: 'Un generatore di immagini AI offline.',
          body: 'Dopo i primi download, Image studio non richiede una connessione a internet. Le tue parole e le tue immagini vanno solo ai tuoi Hearthscale Server, mai a un servizio cloud, e le immagini restano nella cartella di Image studio.',
        },
        {
          title: 'Scopri cosa può eseguire il tuo dispositivo.',
          body: 'Un modello troppo grande per il tuo dispositivo non viene mai consigliato. Prima di scaricare un file nel Server, un indicatore sotto il file mostra se la scheda grafica può contenere tutto il modello o una parte, oppure se il file è probabilmente troppo grande per il tuo dispositivo.',
        },
        {
          title: 'Usa la scheda grafica di un altro dispositivo.',
          body: 'Le immagini vengono create su questo dispositivo o su un Hearthscale Server associato. Associa un portatile al Server sul tuo desktop, e crea immagini sul portatile con la scheda grafica del desktop. La connessione tra i due è crittografata end-to-end.',
        },
      ],
      steps: {
        title: 'La tua prima immagine in tre passaggi.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale per Windows 10 o 11, oppure Linux a 64 bit, e aprilo. Hearthscale Server è incluso e installa i programmi che eseguono i modelli di immagini, quindi non c’è nulla da configurare. Il primo avvio richiede una connessione a internet.',
          },
          {
            title: 'Installa Image studio.',
            body: 'Apri Image studio nel Marketplace e scegli Install. Image studio è gratis e non richiede un account.',
          },
          {
            title: 'Scarica un modello e scegli Make.',
            body: 'Quando apri Image studio per la prima volta, scarica il modello di immagini consigliato per il tuo dispositivo. Poi scrivi cosa vuoi vedere e scegli Make.',
          },
        ],
      },
      faqNote: 'Domande frequenti sulla creazione di immagini con l’AI in locale.',
      faq: [
        {
          question: 'Questo generatore di immagini AI è gratis?',
          answer:
            'Sì. Hearthscale e Image studio sono gratuiti e non richiedono un account. Le immagini vengono create sul tuo dispositivo, quindi non ci sono crediti da acquistare né limiti al numero di immagini che crei.',
        },
        {
          question: 'Posso generare immagini con l’AI offline?',
          answer:
            'Sì. La connessione a internet serve solo per installare Hearthscale e Image studio e per scaricare i modelli. Poi puoi disattivarla: la creazione e la modifica delle immagini continuano a funzionare.',
        },
        {
          question: 'Serve una scheda grafica (GPU)?',
          answer:
            'No, ma con una scheda grafica le immagini richiedono meno tempo. Senza scheda grafica, le immagini vengono create sul processore. Su Windows con una scheda grafica NVIDIA, il Server installa in background una versione più veloce per quella scheda.',
        },
        {
          question: 'Quali modelli di immagini posso usare?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL e 3, FLUX.1, FLUX.1 Kontext e FLUX.2, Qwen-Image e Qwen-Image-Edit, Z-Image Turbo, e le altre famiglie di stable-diffusion.cpp, il programma di Hearthscale Server che esegue i modelli di immagini. Il Server trova i file aggiuntivi di cui ogni modello ha bisogno, come un text encoder, e li scarica insieme al modello.',
        },
        {
          question: 'Come installare Stable Diffusion in locale su Windows?',
          answer:
            'Installa Hearthscale e Image studio. Poi scegli Get more models nel selettore dei modelli di Image studio, e scarica un modello Stable Diffusion da Hugging Face nel Server. Hearthscale Server installa il programma che lo esegue, quindi non c’è nulla da installare a mano né un grafo di nodi da costruire. Scegli il file .safetensors o GGUF del modello, perché un file .ckpt non può essere letto.',
        },
        {
          question: 'Posso usare le immagini a scopo commerciale?',
          answer:
            'Dipende dalla licenza del modello con cui hai creato l’immagine. Alcune licenze consentono l’uso commerciale e altre lo limitano. Se la licenza di un modello limita l’uso commerciale, una nota nel selettore dei modelli indica quella licenza. Leggi la licenza nella pagina Hugging Face del modello prima di vendere o pubblicare un’immagine.',
        },
        {
          question: 'Funziona su Linux o su Mac?',
          answer:
            'Su Linux sì. Su Mac, non ancora. Hearthscale funziona su Windows 10 e 11 e su Linux a 64 bit, e Image studio funziona su entrambi, tranne nella versione per Windows on Arm, dove immagini, musica e video sono disattivati.',
        },
      ],
    },
    imageEditor: {
      h1: 'Modifica le foto con l’AI, sul tuo dispositivo.',
      lead: [
        'Di’ cosa cambiare, oppure segna una parte e di’ cosa ci va.',
        'Gratis per Windows e Linux, senza crediti e senza account.',
      ],
      points: [
        {
          title: 'Modifica una foto a parole.',
          body: 'Apri una tua foto, o un’immagine che hai creato, e scrivi cosa cambiare, come “una notte di tempesta con onde alte”. L’immagine modificata si aggiunge alla tua libreria, accanto all’originale. Scegli Before and after e fai scorrere una linea sull’immagine per confrontare le due.',
        },
        {
          title: 'Cambia una parte e lascia il resto.',
          body: 'Segna una parte con il pennello o con un riquadro, in quattro colori al massimo, e di’ cosa va in ogni colore. Con un clic le aree cambiano una dopo l’altra, e ogni pixel fuori dai segni resta com’era. Soft edge sfuma la modifica nell’immagine, e Invert segna tutto ciò che non hai segnato.',
        },
        {
          title: 'Rimuovi oggetti, testo e sfondo.',
          body: 'Per rimuovere qualcosa, come un estraneo sulla spiaggia, segna quella parte e non scrivere nulla. Con un modello pensato per la modifica, basta un clic per rimuovere tutto il testo, l’interfaccia di un gioco o di un’app, oppure lo sfondo, lasciando il soggetto principale su un bianco uniforme.',
        },
        {
          title: 'Aggiungi qualcosa da un’altra foto.',
          body: 'Con un modello pensato per la modifica, aggiungi immagini a cui le tue parole fanno riferimento: la foto di una camicia per una persona che hai segnato, o di una lampada per un angolo vuoto. Aggiungile a tutta l’immagine o a una sola area segnata.',
        },
        {
          title: 'Estendi e ingrandisci una foto.',
          body: 'Estendi un’immagine oltre i bordi, sui lati che scegli, per trasformare un ritratto in un ampio sfondo per il desktop. Enlarge crea una copia più grande e nitida con un modello di upscaling come Real-ESRGAN. Se non ne hai, scarica quello consigliato per il tuo dispositivo.',
        },
        {
          title: 'Scegli un modello pensato per la modifica.',
          body: 'Modelli come FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit e Qwen-Image 2.1 sono pensati per la modifica. Scegline uno nel selettore sotto il prompt, oppure trovane altri su Hugging Face, il sito dove si condividono i modelli aperti. Su un portatile, puoi usare la scheda grafica di un altro dispositivo associato.',
        },
        {
          title: 'Un editor di foto AI offline.',
          body: 'Dopo i primi download, Image studio non richiede una connessione a internet. Le tue foto e le tue parole vanno solo ai tuoi Hearthscale Server, mai a un servizio cloud, quindi non ci sono code né limiti giornalieri.',
        },
      ],
      steps: {
        title: 'La tua prima modifica in tre passaggi.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale per Windows 10 o 11, oppure Linux a 64 bit, e aprilo. Hearthscale Server è incluso e installa i programmi che eseguono i modelli di immagini, quindi non c’è nulla da configurare. Il primo avvio richiede una connessione a internet.',
          },
          {
            title: 'Installa Image studio e un modello.',
            body: 'Apri Image studio nel Marketplace e scegli Install. Poi scegli Get more models nel selettore dei modelli, e scarica un modello pensato per la modifica, come FLUX.2 klein 4B.',
          },
          {
            title: 'Apri una foto e di’ cosa cambiare.',
            body: 'Scegli Open a picture accanto al prompt. Scrivi cosa cambiare, come “Togli la bicicletta vicino al muro”, e scegli Change the picture. Con Save as… salvi il risultato dove vuoi.',
          },
        ],
      },
      faqNote: 'Domande frequenti sulla modifica delle foto con l’AI in locale.',
      faq: [
        {
          question: 'Questo editor di immagini AI è gratis?',
          answer:
            'Sì. Hearthscale e Image studio sono gratuiti e non richiedono un account. Le foto vengono modificate sul tuo dispositivo, quindi non ci sono crediti da acquistare né limiti al numero di modifiche.',
        },
        {
          question: 'Posso modificare le foto con l’AI offline?',
          answer:
            'Sì. La connessione a internet serve solo per installare Hearthscale e Image studio e per scaricare i modelli. Poi puoi disattivarla: la modifica delle foto continua a funzionare.',
        },
        {
          question: 'Le mie foto vengono caricate su internet?',
          answer:
            'No. Una foto va solo a Hearthscale Server sul tuo dispositivo, oppure al Server di un altro dispositivo associato, con una connessione crittografata end-to-end. Image studio ne conserva una copia nella propria cartella, e la foto che hai aperto non cambia.',
        },
        {
          question: 'Come si rimuove una persona o un oggetto da una foto?',
          answer:
            'Apri la foto in Image studio e passa il pennello sulla persona o sull’oggetto, oppure traccia un riquadro intorno. Non scrivere nulla per quell’area e scegli Remove 1 area.',
        },
        {
          question: 'Come si rimuove lo sfondo da una foto?',
          answer:
            'Apri la foto, scegli un modello pensato per la modifica, come FLUX.2 klein, e poi Remove the background. Il soggetto principale resta, su uno sfondo bianco uniforme, non trasparente.',
        },
        {
          question:
            'Esiste un’alternativa gratuita e locale al riempimento generativo di Photoshop?',
          answer:
            'Sì. In Image studio, segna una parte di una foto e di’ cosa ci va: cambia solo quella parte, sul tuo dispositivo. Image studio è gratis, e il codice dell’app è open source con licenza MIT. Le modifiche si fanno con modelli AI: non ci sono livelli né strumenti per il colore, come in un editor di foto completo.',
        },
        {
          question: 'Quali file di immagine posso aprire?',
          answer:
            'PNG, JPEG e WebP. Una foto si apre come copia di circa un megapixel al massimo, per esempio 1024 × 1024, la dimensione per cui sono pensati i modelli di immagini, e ogni immagine viene salvata come file PNG. Per ingrandirla, scegli Enlarge.',
        },
        {
          question: 'Serve una scheda grafica (GPU)?',
          answer:
            'No, ma con una scheda grafica le immagini richiedono meno tempo. Senza scheda grafica, le immagini vengono create sul processore. Su Windows con una scheda grafica NVIDIA, il Server installa in background una versione più veloce per quella scheda.',
        },
        {
          question: 'Funziona su Linux o su Mac?',
          answer:
            'Su Linux sì. Su Mac, non ancora. Hearthscale funziona su Windows 10 e 11 e su Linux a 64 bit, e Image studio funziona su entrambi, tranne nella versione per Windows on Arm, dove immagini, musica e video sono disattivati.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Crea canzoni con l’AI, sul tuo dispositivo.',
      lead: [
        'Descrivi una canzone in poche parole, poi modellala sulle tracce in Music studio.',
        'Gratis e offline, senza bisogno di un account.',
      ],
      points: [
        {
          title: 'Un generatore di canzoni AI gratis.',
          body: 'Descrivi una canzone, scegli uno stile e scegli Make. Ogni nuovo brano può arrivare in un massimo di quattro take: ascoltale e tieni quella che preferisci. Per una canzone con voce, scrivi il testo per sezioni, oppure scegli Write lyrics per una bozza dal tuo modello di chat.',
        },
        {
          title: 'Cambia qualsiasi parte di una canzone.',
          body: 'Cambia lo stile di una clip, rifai alcune battute, estendila o aggiungi uno strumento. Ogni modello musicale fa cose diverse, e appare solo ciò che il modello scelto può fare. Con un modello di chat, puoi anche scrivere cosa cambiare accanto alla timeline, e annullare ogni modifica in un solo passaggio.',
        },
        {
          title: 'Mixa la canzone sulle tracce.',
          body: 'Sposta, ripeti in loop, accorcia, taglia e applica dissolvenze alle clip, e regola volume e pan di ogni traccia. Importa una registrazione, o registra dal microfono con il conteggio iniziale. Salva una clip come frammento e inseriscila in un’altra canzone, nel tempo e nella tonalità di quella canzone. Esporta la canzone come file WAV, o ogni traccia come file a sé.',
        },
        {
          title: 'Separa la voce e gli strumenti di una canzone.',
          body: 'Trascina un file WAV, MP3, FLAC, OGG o M4A su Music studio, apri il menu della clip e scegli Split into stems. Voce, batteria, basso e il resto finiscono su tracce separate, così puoi silenziare la voce o esportarla da sola. La separazione avviene sul tuo dispositivo senza limiti di minuti, con il modello di separazione che scegli nella pagina di Music studio in Settings → Apps, come HTDemucs.',
        },
        {
          title: 'Usa ACE-Step 1.5 e altri modelli musicali.',
          body: 'Crea canzoni con modelli come ACE-Step 1.5, Stable Audio 3 e MiniMax Music 3. Nel selettore accanto a Make, vedi quanta memoria richiede ogni modello, e scaricane uno che non hai ancora sul dispositivo.',
        },
        {
          title: 'Un generatore di musica AI in locale.',
          body: 'Le canzoni vengono create con modelli musicali sul tuo dispositivo, o su un Hearthscale Server associato, mai in un servizio cloud. Canzoni, versioni e frammenti restano nel database di Music studio sul tuo dispositivo.',
        },
      ],
      steps: {
        title: 'Da zero a una canzone finita.',
        items: [
          {
            title: 'Installa Hearthscale.',
            body: 'Scarica Hearthscale e installalo sul tuo dispositivo Windows o Linux. Hearthscale Server, che esegue i modelli musicali, è incluso.',
          },
          {
            title: 'Installa Music studio.',
            body: 'Trova Music studio nel Marketplace e scegli Install. Quando si apre, scegli Download sulla scheda con il modello musicale consigliato per il tuo dispositivo.',
          },
          {
            title: 'Descrivi una canzone e scegli Make.',
            body: 'Scrivi qualche parola, come “beat lo-fi caldo con pianoforte delicato e pioggia”, scegli uno stile e scegli Make. Tieni la take che preferisci, poi mixa la canzone ed esportala.',
          },
        ],
      },
      compare: {
        title: 'Music studio e Suno a confronto.',
        note: 'Suno è un servizio online che funziona nel browser, anche su Mac, e nelle app per iPhone e Android. Con Music studio, le canzoni vengono create sul tuo dispositivo. I dati su Suno provengono da suno.com, al 1° dicembre 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'Prezzo', cells: ['Gratis', 'Gratis', '10 USD al mese, o 96 USD all’anno'] },
          {
            label: 'Crediti per le canzoni',
            cells: ['Non servono', '50 al giorno', '2.500 al mese'],
          },
          {
            label: 'Download delle canzoni',
            cells: ['Esportazione senza limiti', 'Nessuno', '20 al mese'],
          },
          {
            label: 'Dove vengono create',
            cells: [
              'Sul tuo dispositivo',
              'Nel servizio online di Suno',
              'Nel servizio online di Suno',
            ],
          },
          { label: 'Funziona offline', cells: ['Sì', 'No', 'No'] },
          {
            label: 'Dove si usa',
            cells: ['Windows e Linux', 'Browser, iPhone e Android', 'Browser, iPhone e Android'],
          },
          {
            label: 'Uso commerciale',
            cells: ['Dipende dalla licenza del modello', 'No', 'Sì, per le canzoni scaricate'],
          },
          { label: 'Separazione in stem', cells: ['Sì', 'No', 'Sì'] },
        ],
        sources: [
          { label: 'Suno: prezzi', url: 'https://suno.com/pricing' },
          { label: 'Suno: home page e domande', url: 'https://suno.com/' },
          { label: 'Suno: termini di servizio', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Domande frequenti sulla creazione di musica con l’AI in locale.',
      faq: [
        {
          question: 'Questo generatore di musica AI è gratis?',
          answer:
            'Sì. Hearthscale e Music studio non costano nulla e non richiedono un account. Non ci sono crediti da acquistare: l’unico limite al numero di canzoni che crei è il tempo che impiega il tuo dispositivo.',
        },
        {
          question: 'Posso creare musica con l’AI offline?',
          answer:
            'Sì. Una volta scaricati Hearthscale, Music studio e i tuoi modelli, puoi creare, modificare, separare e mixare canzoni senza connessione a internet.',
        },
        {
          question: 'Si possono creare canzoni con la voce?',
          answer:
            'Sì, con un modello pensato per il canto, che richiede più memoria di quella che hanno alcuni dispositivi. Per musica senza voce, attiva Instrumental.',
        },
        {
          question: 'Posso usare le canzoni a scopo commerciale?',
          answer:
            'Solo nei limiti consentiti dalla licenza del modello musicale. Le licenze variano da modello a modello, e i modelli la cui licenza limita l’uso commerciale sono segnalati nel selettore dei modelli. Leggi la licenza nella pagina Hugging Face del modello prima di pubblicare o vendere una canzone.',
        },
        {
          question: 'Esiste un’alternativa a Suno gratuita e open source?',
          answer:
            'Music studio è gratis, e il codice dell’app è open source con licenza MIT. Le canzoni vengono create con modelli musicali che scarichi, come ACE-Step 1.5, sul tuo dispositivo invece che in un servizio online. Il confronto in questa pagina mostra in cosa differiscono Music studio e Suno.',
        },
        {
          question: 'Posso usare Music studio per separare la voce dalla musica gratis?',
          answer:
            'Sì. Separa una canzone in stem, poi esporta solo la voce, oppure silenziala ed esercitati sul resto. Music studio è gratis, e lo è anche ogni separazione, senza limiti di minuti o di canzoni.',
        },
        {
          question: 'Serve una scheda grafica per creare musica?',
          answer:
            'No, ma con una scheda grafica le canzoni richiedono meno tempo. Hearthscale Server esegue ACE-Step e Stable Audio 3 con audio.cpp, un programma per modelli musicali con versioni per schede grafiche e per il solo processore.',
        },
        {
          question: 'Music studio è disponibile per Mac?',
          answer:
            'Non ancora. Music studio richiede Hearthscale, che funziona su Windows 10 e 11 e su Linux a 64 bit. Nella versione per Windows on Arm la musica è disattivata.',
        },
      ],
    },
    files: {
      h1: 'Chatta con i tuoi documenti, sul tuo dispositivo.',
      lead: [
        'Chiedi cosa dicono i tuoi PDF, file Word e fogli di calcolo, e vedi la pagina da cui viene ogni risposta.',
        'Gratis, privato e offline, una volta scaricati i modelli.',
      ],
      points: [
        {
          title: 'Chiedi con parole tue.',
          body: 'Aggiungi una cartella a File search, la ricerca AI integrata in Hearthscale, poi fai la tua domanda ad Ash, l’assistente gratuito di Hearthscale. Ash cerca nei tuoi file in base alle parole e al significato, legge i passaggi che rispondono alla domanda, e indica il file e la pagina. Prova “Che cosa dice il mio contratto d’affitto sugli animali domestici?”',
        },
        {
          title: 'Ogni risposta mostra le sue fonti.',
          body: 'Sotto ogni risposta, Sources elenca tutti i file letti da Ash, con un’etichetta per ogni pagina. Fai clic su una pagina, e il file si apre a quella pagina nell’app Files accanto alla conversazione, così puoi verificare tu stesso la risposta.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint e altro.',
          body: 'Hearthscale legge il testo dei file PDF, Word, Excel, PowerPoint e dei fogli di calcolo OpenDocument, e dei file di testo come Markdown e CSV. Le pagine senza testo, come le scansioni, vengono lette dal modello di visione del Server su questo dispositivo, un modello pensato per le immagini. Foto e altri file vengono trovati per nome, cartella, dimensione e data.',
        },
        {
          title: 'Una cartella, o tutto il dispositivo.',
          body: 'Aggiungi una cartella, oppure tutte le unità fisse di questo dispositivo. Hearthscale esclude le cartelle di sistema e dei programmi, i file nascosti, e le cartelle che contengono password e profili del browser. Ash cerca nelle posizioni della tua cartella home e nelle cartelle che alleghi; per una posizione su un’altra unità, scegli Attach → Search in.',
        },
        {
          title: 'Ricerca per significato, senza nulla da configurare.',
          body: 'Un modello di embedding, un modello che trasforma il testo in numeri che ne rappresentano il significato, permette a una ricerca di trovare un passaggio per ciò che dice, non solo per le parole esatte. Quando aggiungi la prima posizione, il tuo Server scarica un modello di embedding consigliato e, su un dispositivo con scheda grafica, anche un modello di rerank, in modo che i passaggi migliori compaiano per primi. Non devi configurare alcun database né scrivere codice.',
        },
      ],
      steps: {
        title: 'Fai la tua prima domanda.',
        items: [
          {
            title: 'Installa Hearthscale e Ash.',
            body: 'Scarica Hearthscale per Windows o Linux. Installa Ash dal Marketplace nella barra laterale, e scegli un modello di chat nel campo del messaggio.',
          },
          {
            title: 'Aggiungi una cartella a File search.',
            body: 'Apri Settings → File search, scegli Add → Folder… e seleziona la cartella. La ricerca per parole funziona nel giro di pochi minuti, e i significati arrivano dopo.',
          },
          {
            title: 'Chiedi, poi controlla le fonti.',
            body: 'Avvia una conversazione con Ash e fai la tua domanda. Sotto la risposta, fai clic su una pagina in Sources per leggerla nel file.',
          },
        ],
      },
      faqNote: 'Domande frequenti sulla chat con i tuoi documenti.',
      faq: [
        {
          question: 'Posso chattare con un PDF offline?',
          answer:
            'Sì. Allega il PDF a una conversazione con Ash, oppure aggiungi la cartella del PDF a File search, e fai la tua domanda. Con un modello locale, il PDF viene letto pagina per pagina sul tuo dispositivo, e nessun passaggio richiede una connessione a internet.',
        },
        {
          question: 'Che cos’è la RAG locale?',
          answer:
            'RAG, retrieval-augmented generation, significa che prima vengono trovati i passaggi dei tuoi documenti pertinenti a una domanda, e poi la risposta viene scritta a partire da quelli. La RAG locale esegue la ricerca e la risposta sui tuoi dispositivi, quindi i documenti non vanno mai a un servizio online. In Hearthscale, File search trova i passaggi e Ash risponde in base a quelli.',
        },
        {
          question: 'I miei documenti escono dal mio dispositivo?',
          answer:
            'Non con i modelli locali. Il testo dei tuoi file va solo ai Server che eseguono i tuoi modelli, su questo dispositivo o su un altro dei tuoi dispositivi, e la connessione tra i dispositivi è crittografata. Se scegli un servizio cloud come modello di Ash, i passaggi letti da Ash vanno a quel servizio.',
        },
        {
          question: 'Quali file non vengono letti?',
          answer:
            'Foto e altri file senza testo vengono trovati per nome, cartella, dimensione e data, non per ciò che mostrano. I file che OneDrive conserva solo online non vengono scaricati, e i documenti oltre 200 MiB e i file di testo oltre 20 MiB vengono saltati. Settings → File search elenca ogni file non letto per intero, con il motivo.',
        },
        {
          question: 'Hearthscale è un’alternativa locale a NotebookLM?',
          answer:
            'Per le domande sui tuoi file, sì. NotebookLM, ora chiamato Gemini Notebook, è un servizio online di Google che usi con un Account Google. Con Hearthscale, File search legge cartelle intere dove si trovano, sul tuo dispositivo, senza account.',
        },
        {
          question: 'Quanto tempo serve per leggere i miei file?',
          answer:
            'La ricerca per parole funziona entro pochi minuti dall’aggiunta di una cartella. I significati richiedono più tempo e, per una cartella grande su un dispositivo senza scheda grafica, possono richiedere ore. La lettura si mette in pausa mentre un agente scrive una risposta e mentre il dispositivo va a batteria. Status in Settings → File search mostra a che punto è la lettura di ogni posizione.',
        },
        {
          question: 'Posso cercare in una sola cartella?',
          answer:
            'Sì. Nel campo del messaggio, scegli Attach → Search in, poi la posizione. Le ricerche in quella conversazione leggono solo quella posizione finché non scegli All places.',
        },
        {
          question: 'È gratis?',
          answer: 'Sì. Hearthscale, File search e Ash sono gratuiti e non richiedono un account.',
        },
      ],
    },
  },
};

export default messages;
