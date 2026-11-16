import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale – Lokale KI auf deinem eigenen Gerät',
      description:
        'Die Plattform für lokale KI, gemacht für alle, nicht nur für Entwickler. Modelle für Text, Sprache, Bild, Video und Musik. Kostenlos, privat, ohne Einrichtung.',
    },
    pricing: {
      title: 'Preise – Hearthscale',
      description:
        'Hearthscale und die Apps von Hearthscale sind kostenlos, ohne Account. Early Access ist für alle kostenlos. Supporter-Plan und Enterprise-Lizenz folgen später.',
    },
    download: {
      title: 'Hearthscale für Windows und Linux herunterladen',
      description:
        'Hearthscale für Windows und Linux, Hearthscale Server und Installation per Befehl für Rechner ohne Desktop. Kostenlos. Die macOS-Version folgt noch.',
    },
    enterprise: {
      title: 'Hearthscale für Unternehmen – Private On-Premises-KI',
      description:
        'Private On-Premises-KI für Organisationen: lokale Modelle an jedem Arbeitsplatz. Die Enterprise-Lizenz kostet pro Nutzer 20 USD im Monat oder 200 USD im Jahr.',
    },
    about: {
      title: 'Über Hearthscale',
      description:
        'Was Hearthscale ist: eine kostenlose Desktop-App zum Ausführen von KI-Modellen auf deinem Gerät und die Plattform für die Apps und Agenten, die sie nutzen.',
    },
    contact: {
      title: 'Kontakt – Hearthscale',
      description: 'So erreichst du Hearthscale.',
    },
    offline: {
      title: 'Offline-KI auf deinem eigenen Gerät – Hearthscale',
      description:
        'Nutze KI ohne Internetverbindung. Hearthscale führt Modelle für Chat, Sprache, Bild, Video und Musik auf deinem Gerät aus. Kostenlos, für Windows und Linux.',
    },
    private: {
      title: 'Private KI auf deinem eigenen Gerät – Hearthscale',
      description:
        'Private KI für Chat, Sprache, Bilder und Musik. Die Modelle laufen auf deinem Gerät, deine Unterhaltungen und Dateien bleiben dort. Kostenlos, ohne Account.',
    },
    airGapped: {
      title: 'Air-Gap-KI auf deiner eigenen Hardware – Hearthscale',
      description:
        'KI für air-gapped und On-Premises-Netzwerke. Hearthscale funktioniert ohne Internetverbindung, und ein einziger Server versorgt ein ganzes Team mit Modellen.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'Website',
    openMenu: 'Menü öffnen',
    closeMenu: 'Menü schließen',
    download: 'Download',
    pricing: 'Preise',
    marketplace: 'Marketplace',
    resources: 'Ressourcen',
    docs: 'Dokumentation',
    changelog: 'Versionshinweise',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Account',
  },
  get: {
    label: 'Hearthscale laden',
    labelFor: 'Hearthscale für {0} laden',
    more: 'Weitere Plattformen',
  },
  home: {
    h1: 'KI, die dir gehört.',
    lead: [
      'Die Plattform für lokale KI, gemacht für alle, nicht nur für Entwickler.',
      'Modelle für Text, Sprache, Bild, Video und Musik. Kostenlos, privat, ganz ohne Einrichtung.',
    ],
    carousel: 'Apps im Einsatz',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Mach in Music studio aus wenigen Worten einen Song, mit Musikmodellen wie {0}, {1} und {2}.',
        alt: 'Music studio mit einem Song, der aus einer Beschreibung entstanden ist, aufgeteilt in Schlagzeug und die übrigen Instrumente auf eigenen Spuren',
      },
      sideBySide: {
        app: 'Ash und der Browser',
        line: 'Ordne bis zu vier Apps nebeneinander an: Klicke auf Split oder zieh einen Tab an einen Rand. Ash arbeitet mit den Apps daneben zusammen. Hier liest Ash mit {0} die Seite im Browser.',
        alt: 'Ash und der Browser nebeneinander: Auf die Frage „where are these from? could I make them at home?“ antwortet Ash anhand des Wikipedia-Artikels über Pastel de Nata, den der Browser daneben zeigt',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Mach aus jedem Meeting ein Transkript und übersichtliche Notizen. Wähle die Modelle, mit denen Meeting notes zuhört und schreibt, etwa {0} zum Zuhören und {1} zum Schreiben.',
        alt: 'Meeting notes mit den Notizen zu einem Meeting über eine Café-Eröffnung, erstellt aus der Aufnahme, neben dem Transkript von Tom und Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Erstelle und bearbeite Bilder in Image studio. Probier {0}, {1} oder jedes andere Bildmodell aus, das du installierst.',
        alt: 'Image studio mit einem Bild des Harbour Street Café, erstellt aus einer Beschreibung, und den übrigen Bildern des Tages',
      },
      ash: {
        app: 'Ash',
        line: 'Chatte, plane und arbeite mit Ash an deinen Dateien. Ash funktioniert mit jedem Chatmodell deiner Wahl: {0} und {1} auf einem PC mit Grafikkarte oder {2} auf einem {3}.',
        alt: 'Ash mit einer Checkliste für den Eröffnungstag, erstellt aus den Notizen im Ordner Café opening, neben den Projekten und Unterhaltungen',
      },
    },
    statement: ['Läuft hier.', 'Bleibt hier.'],
    rows: {
      apps: {
        title: 'Apps statt Chatfenster.',
        body: 'Installiere Apps aus dem Marketplace oder entwickle eigene auf Basis lokaler Modelle: einen KI-Notizassistenten für Meetings, einen Musik- oder Videoeditor, ein E-Mail-Programm mit integrierter KI. Mit Apps probierst du offene Modelle jeder Art ganz einfach aus, und deine Daten bleiben privat auf deinem Gerät.',
        alt: 'Der Marketplace in der Hearthscale-App: Music studio auf einem großen Cover, darunter weitere Apps',
      },
      server: {
        title: 'Mit Hearthscale Server skalieren.',
        body: 'Führe Hearthscale Server auf deinem leistungsstärksten Gerät aus, und alle anderen Geräte mit Hearthscale können die Modelle dort nutzen. Die Verbindungen sind Ende-zu-Ende-verschlüsselt und funktionieren auch in einem lokalen Netzwerk ohne Internetzugang. Ein einziges Gerät kann eine ganze Organisation mit Modellen versorgen.',
        alt: 'Hearthscale Server mit Modellen für Chat, Bildverständnis, Transkription, Musik, Embeddings, Sprachausgabe und Bildgenerierung',
      },
      secure: {
        title: 'Von Haus aus sicher.',
        body: 'Jede App läuft in einer Sandbox und hat nur Zugriff auf die Dateien und Ordner, die du freigibst. Für jede App legst du eine Berechtigungsstufe fest. Bei Auto prüft ein Klassifikator die Tool-Aufrufe und blockiert riskante Aufrufe.',
        alt: 'Ash soll aus der Speisekarte ein PDF machen: Die Sandbox hält einen Befehl zurück, der pypi.org braucht, um reportlab zu installieren, mit den Antworten Not now und Allow',
      },
      yours: {
        title: 'Ganz nach deinem Stil.',
        body: 'Passe Hearthscale mit hellem und dunklem Modus, Farbvarianten, Themes und Schriften an. Erstelle eigene Themes oder lade sie aus dem Marketplace, etwa passend zum Corporate Design einer Organisation.',
        alt: 'Die Einstellungen unter Appearance: das Farbschema, die Themes Hearthscale, Compact und Cupertino sowie die Farbvarianten',
      },
    },
    faqNote: 'Häufige Fragen zu Hearthscale.',
    faq: [
      {
        question: 'Was ist Hearthscale?',
        answer:
          'Hearthscale ist eine kostenlose App für Windows und Linux, mit der du KI-Modelle auf deinem eigenen Gerät ausführst. macOS folgt in Kürze. Installiere Apps, um zu chatten, Meeting-Notizen zu erstellen, Musik zu machen, Bilder zu gestalten und vieles mehr. Vorwissen über KI brauchst du nicht.',
      },
      {
        question: 'Ist Hearthscale sicher?',
        answer:
          'Ja. Deine KI-Modelle laufen in Hearthscale Server, entweder auf dem Gerät, an dem du arbeitest, oder auf einem leistungsstärkeren, mit dem sich deine anderen Geräte verbinden. Zwischen Geräten ist die Verbindung mit iroh, einer Open-Source-Netzwerkbibliothek, Ende-zu-Ende-verschlüsselt, sodass nur diese beiden Geräte sie lesen können. Nur Geräte, die du zulässt, können sich verbinden, und sie erhalten nie Zugriff auf die Dateien auf dem Gerät des Servers.',
      },
      {
        question: 'Funktioniert Hearthscale offline?',
        answer:
          'Ja. Sobald ein Modell heruntergeladen ist, kannst du es ohne Internetverbindung nutzen. Eine Verbindung brauchst du nur, um Modelle, Apps und Updates herunterzuladen.',
      },
      {
        question: 'Was brauche ich dafür?',
        answer:
          'Einen 64-Bit-Computer mit Windows 10 oder 11 oder mit Linux. Eine Grafikkarte macht Modelle schneller, ist aber nicht nötig. Der Server zeigt dir, welche Modelle auf deinem Gerät laufen können, bevor du eines herunterlädst.',
      },
      {
        question: 'Kann ich jedes Modell ausführen?',
        answer:
          'Ja, sofern eine Runtime von Hearthscale Server es ausführen kann. Durchsuche Hugging Face direkt im Server oder importiere eine GGUF-Datei, die du schon hast. Du kannst auch Ollama, LM Studio oder einen Cloud-Dienst anbinden.',
      },
      {
        question: 'Ist Hearthscale an eine Runtime gebunden?',
        answer:
          'Nein. Hearthscale Server bringt mehrere mit, etwa llama.cpp, stable-diffusion.cpp und whisper.cpp, und installiert die Builds, die zu deinem Gerät passen. Neue Runtimes kommen mit Updates hinzu.',
      },
      {
        question: 'Was macht Hearthscale Server?',
        answer:
          'Er führt die Modelle für alle deine Apps aus. Apps geben an, welche Modelle sie brauchen, und der Server lädt sie herunter, lädt sie in den Speicher und führt sie aus. Er ist in Hearthscale enthalten und lässt sich auch eigenständig installieren.',
      },
      {
        question: 'Kann der Server auf einem anderen Gerät laufen?',
        answer:
          'Ja. Führe ihn auf deinem leistungsstärksten Gerät aus, und deine anderen Geräte können die Modelle dort nutzen. Im selben Netzwerk brauchst du weder Account noch Internet. Bevor sich ein neues Gerät verbindet, fragt der Server bei dir nach.',
      },
      {
        question: 'Verlassen meine Daten mein Gerät?',
        answer:
          'Mit lokalen Modellen bleiben deine Unterhaltungen und Dateien auf deinem Gerät, und wir sehen sie nie. Standardmäßig werden Nutzungsdaten an uns gesendet. Du kannst das unter Settings → Privacy abschalten. Beim Surfen im Web und bei Connectors gehen die Daten, die eine Anfrage braucht, an die jeweiligen Websites und Dienste.',
      },
      {
        question: 'Ist Hearthscale kostenlos?',
        answer:
          'Ja. Hearthscale und die Apps von Hearthscale sind kostenlos, ganz ohne Account. Der Early Access ist für alle kostenlos. Der optionale Supporter-Plan und die Enterprise-Lizenz für Organisationen folgen später.',
      },
      {
        question: 'Welche Apps kann ich nutzen?',
        answer:
          'Die Apps, die du möchtest, installierst du aus dem Marketplace. Die Apps von Hearthscale sind kostenlos: Ash, ein KI-Assistent für deine Dateien, sowie Browser, Files, Diff, Terminal, Schedules und Artifacts.',
      },
      {
        question: 'Was bewirken die Berechtigungsstufen?',
        answer:
          'Bei Supervised, der Standardeinstellung, fragt eine App nach, bevor sie etwas tut, das du nicht erlaubt hast. Bei Auto prüft ein Modell diese Aktionen und lehnt alle ab, die es nicht billigt. Bei Full access laufen sie ohne Prüfung. Bypass all permissions schaltet nach einer Warnung jede Prüfung für eine App ab.',
      },
      {
        question: 'Kann ich Apps für Hearthscale entwickeln?',
        answer:
          'Ja. Entwickle Apps, Connectors und Themes mit der Entwicklerdokumentation und dem SDK auf npm, und veröffentliche sie über GitHub. Apps, die mit dem Apps SDK von OpenAI entwickelt wurden, laufen ebenfalls, und der Server bietet eine OpenAI-kompatible API.',
      },
      {
        question: 'Gibt es Hearthscale in meiner Sprache?',
        answer:
          'Die Hearthscale-App ist auf Englisch. Mit den meisten Chatmodellen kannst du in deiner eigenen Sprache schreiben.',
      },
    ],
    close: 'Hol dir deine KI nach Hause.',
  },
  faq: 'FAQ',
  footer: {
    product: 'Produkt',
    models: 'Modelle',
    offline: 'Offline-KI',
    private: 'Private KI',
    airGapped: 'Air-Gap-KI',
    run: 'What can I run?',
    developers: 'Entwickler',
    build: 'App entwickeln',
    publish: 'Veröffentlichen',
    company: 'Unternehmen',
    about: 'Über uns',
    contact: 'Kontakt',
    legal: 'Rechtliches',
    privacy: 'Datenschutz',
    terms: 'Nutzungsbedingungen',
    language: 'Sprache',
    scheme: 'Zwischen hell und dunkel wechseln',
  },
  pricing: {
    h1: 'Kostenlos.',
    lead: ['Ohne Haken.', 'Ohne Account.'],
    market: {
      title: 'App Marketplace',
      body: 'Die Apps von Hearthscale sind kostenlos: Ash, ein leistungsstarker Allzweck-Agent, entwickelt für Hearthscale und lokale Modelle, sowie Browser, Files, Diff, Terminal, Schedules und Artifacts. Weitere Apps kannst du im App Marketplace herunterladen oder kaufen. Den Preis legen die Entwickler fest, und jeder Kauf unterstützt Drittentwickler.',
      browse: 'Marketplace ansehen',
    },
    plans: {
      title: '100 % nutzerfinanziert.',
      note: 'Der Early Access ist kostenlos. Der Supporter-Plan und die Enterprise-Lizenz folgen später.',
      soon: 'Demnächst',
      supporter: {
        name: 'Supporter',
        unit: 'Pro Monat',
        points: [
          'Finanziert unabhängige Entwicklung',
          'Vorabzugang zu neuen Versionen',
          'Jederzeit kündbar',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Pro Nutzer und Jahr',
        perMonth: 'Pro Nutzer und Monat',
        points: [
          'Erforderlich für die gewerbliche Nutzung',
          'Nennung als unterstützende Organisation',
          'Bevorzugter Support',
          'Zahlung auf Rechnung',
        ],
      },
      billing: 'Abrechnungszeitraum',
      yearly: 'Jährlich',
      monthly: 'Monatlich',
    },
    faqNote: 'Häufige Fragen zu den Preisen.',
    faq: [
      {
        question: 'Muss ich für die gewerbliche Nutzung bezahlen?',
        answer:
          'Nicht während des Early Access: Hearthscale ist für alle kostenlos, auch für die berufliche Nutzung. Sobald die Enterprise-Lizenz verfügbar ist, ist sie für die dauerhafte berufliche Nutzung von Hearthscale erforderlich: 20 USD pro Nutzer und Monat oder 200 USD pro Nutzer und Jahr.',
      },
      {
        question: 'Was bringt mir der Supporter-Plan?',
        answer:
          'Er hält Hearthscale unabhängig. Supporter erhalten vorab Zugang zu neuen Versionen. Der Plan ist optional und jederzeit kündbar.',
      },
      {
        question: 'Sind die Apps im Marketplace kostenlos?',
        answer:
          'Manche ja, die Apps von Hearthscale immer: Ash, Browser, Files, Diff, Terminal, Schedules und Artifacts. Jeder Entwickler legt den Preis für die eigene App selbst fest, und der Erlös eines Kaufs geht an diesen Entwickler.',
      },
      {
        question: 'Speichert ihr meine Daten, greift ihr darauf zu oder verarbeitet ihr sie?',
        answer:
          'Wir sehen deine Unterhaltungen, Prompts und Dateien nie: Hearthscale läuft auf deinen Geräten, und dort bleiben sie auch. Standardmäßig senden die App und der Server uns Nutzungsdaten: welche Funktionen du nutzt, wie Modelle laufen und auf welcher Hardware. Du kannst jedes Ereignis lesen, bevor es gesendet wird, und das Senden unter Settings → Privacy abschalten. Um Hearthscale zu unterstützen oder eine Lizenz zu kaufen, brauchst du allerdings einen Account, und wir speichern über dich nicht mehr, als unser Zahlungsdienstleister und das Gesetz verlangen. Daran, wo Modelle laufen und was wir sehen können, ändert das nichts. Deine Sitzungen bleiben privat.',
      },
    ],
  },
  download: {
    title: 'Hearthscale herunterladen',
    lead: 'Alles in einer Installation. Kostenlos.',
    row: '{0} für {1}',
    otherBuilds: 'Weitere Builds von {0} für {1}',
    beta: 'Beta',
    armBeta: 'Bild, Musik und Video sind in diesem Build deaktiviert.',
    soon: 'Demnächst',
    systems: 'Windows 10 oder 11 und Linux, jeweils 64 Bit. macOS folgt.',
    server: {
      title: 'Hearthscale Server herunterladen',
      lead: 'Die eigenständige Installation von Hearthscale Server.* Damit wird jedes Gerät zu einem Hearthscale-Server, der Hearthscale-Clients mit KI-Modellen versorgt.',
      name: 'Server',
      note: '* Für Hearthscale nicht erforderlich.',
    },
    commandLine: {
      title: 'Über die Befehlszeile installieren',
      lead: 'Für technisch versierte Nutzer: Headless-Installationen des Servers (hearthd) und des Client-Backends (hearthp), für Server und Cloud-Instanzen.',
      server: 'Headless-Server (hearthd)',
      client: 'Headless-Client-Backend (hearthp)',
      macAndLinux: 'macOS und Linux',
    },
  },
  about: {
    title: 'Über Hearthscale',
    body: 'Hearthscale ist eine Desktop-App für Windows und Linux, mit der du KI-Modelle auf deinem eigenen Gerät ausführst, und die Plattform für die Apps und Agenten, die sie nutzen. Hearthscale ist kostenlos und braucht keinen Account. Apps kommen aus dem Marketplace, jede läuft in einer Sandbox mit der Berechtigungsstufe, die du festlegst, und mit Hearthscale Server läuft ein Modell auf einem einzigen Rechner für alle deine Geräte. Hinter Hearthscale steht {0}.',
  },
  contact: {
    title: 'Kontakt',
    body: 'Hearthscale wird von {0} betrieben. Du findest uns auf {1}. Organisationen können ihre Anforderungen über die Seite {2} senden.',
  },
  enterprise: {
    h1: 'Nur lokal ist wirklich privat.',
    lead: 'Deine Daten sind wertvoll und sollten bei dir bleiben. Mit Hearthscale kann eine Organisation lokale KI-Anwendungen ganz einfach entwickeln, nutzen und bereitstellen: Agenten und die KI in alltäglichen Werkzeugen wie E-Mail, Autovervollständigung und Diktierfunktion. Hearthscale ist auf Datenschutz, Nachvollziehbarkeit und die Anforderungen von Organisationen ausgelegt. Ein leistungsstarker Rechner mit Hearthscale Server kann ein ganzes Team mit Inferenz versorgen. Alles läuft auf deiner eigenen Hardware, On-Premises, mit oder ohne Internetzugang.',
    supporting: {
      title: 'Organisationen als Unterstützer',
      note: [
        'Organisationen sorgen dafür, dass Hearthscale zu 100 % nutzerfinanziert bleibt. Der Early Access ist kostenlos, auch für die berufliche Nutzung. Die Enterprise-Lizenz folgt später.',
        '20 USD pro Nutzer und Monat oder 200 USD pro Nutzer und Jahr.',
      ],
      licence: 'Zur Lizenz',
    },
    request: {
      title: 'Sag uns, was du brauchst.',
      note: 'Eine Funktion, ein Deployment, eine Frage zur Lizenz: Schreib uns.',
      thanks: 'Danke. Wir antworten dir an {0}.',
      firstName: 'Vorname',
      lastName: 'Nachname',
      email: 'Geschäftliche E-Mail',
      organisation: 'Organisation',
      teamSize: 'Wie viele Personen werden Hearthscale nutzen?',
      sizes: [
        '1 bis 10',
        '11 bis 50',
        '51 bis 200',
        '201 bis 1.000',
        'Mehr als 1.000',
        'Noch unklar',
      ],
      message: 'Nachricht',
      placeholder: 'Was braucht deine Organisation?',
      send: 'Senden',
      failed: 'Die Anfrage wurde nicht gesendet.',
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
    title: 'Seite nicht gefunden – Hearthscale',
    h1: 'Seite nicht gefunden.',
    body: 'Unter dieser Adresse gibt es nichts.',
    back: 'Zurück zur Startseite',
  },
  landing: {
    offline: {
      h1: 'KI, die offline funktioniert.',
      lead: [
        'Lade ein Modell einmal herunter und nutze es dann ohne Internetverbindung.',
        'Modelle für Chat, Sprache, Bild, Video und Musik, auf deinem eigenen Gerät.',
      ],
      points: [
        {
          title: 'Keine Verbindung nötig.',
          body: 'Hearthscale führt KI-Modelle auf deinem eigenen Gerät aus. So nutzt du sie im Flugzeug, in der Berghütte oder in einem Netzwerk ohne Internetzugang. Eine Verbindung brauchst du nur, um Modelle, Apps und Updates herunterzuladen.',
        },
        {
          title: 'Apps, die offline funktionieren.',
          body: 'Installiere Apps aus dem Marketplace, um zu chatten, Meeting-Notizen zu erstellen, zu diktieren und Bilder, Musik und Videos zu machen. Mit den Modellen auf deinem Gerät funktionieren auch die Apps ohne Verbindung.',
        },
        {
          title: 'Deine Daten bleiben auf deinem Gerät.',
          body: 'Für eine Antwort werden deine Unterhaltungen, Dateien und Aufnahmen nie an einen Cloud-Dienst gesendet. Sie bleiben auf deinem Gerät.',
        },
        {
          title: 'Modelle im Netzwerk teilen.',
          body: 'Führe Hearthscale Server auf deinem leistungsstärksten Gerät aus, und deine anderen Geräte können die Modelle dort nutzen. Im selben Netzwerk brauchst du weder Account noch Internetzugang.',
        },
      ],
      faqNote: 'Häufige Fragen zu Offline-KI.',
      faq: [
        {
          question: 'Funktioniert Hearthscale ohne Internetverbindung?',
          answer:
            'Ja. Sobald Hearthscale und ein Modell installiert sind, kannst du die Verbindung trennen. Deine Chats, Apps und Modelle funktionieren weiter.',
        },
        {
          question: 'Wofür brauche ich eine Internetverbindung?',
          answer:
            'Für die Installation von Hearthscale und zum Herunterladen von Modellen, Apps und Updates. Auch das Surfen im Web, Connectors und Cloud-Dienste brauchen eine Verbindung.',
        },
        {
          question: 'Welche Modelle kann ich offline nutzen?',
          answer:
            'Jedes Modell, das eine Runtime von Hearthscale Server ausführen kann: Chatmodelle wie Qwen und Gemma sowie Modelle für Sprache, Bilder, Musik und Video. Der Server zeigt dir, welche Modelle auf deinem Gerät laufen können, bevor du eines herunterlädst.',
        },
        {
          question: 'Brauche ich einen leistungsstarken Computer?',
          answer:
            'Nein. Eine Grafikkarte macht Modelle schneller, ist aber nicht nötig. Kleinere Modelle laufen auch auf einem gewöhnlichen Laptop.',
        },
        {
          question: 'Ist Hearthscale kostenlos?',
          answer: 'Ja. Hearthscale und die Apps von Hearthscale sind kostenlos, ganz ohne Account.',
        },
      ],
    },
    private: {
      h1: 'Private KI auf deinem eigenen Gerät.',
      lead: [
        'Nutze KI, ohne deine Unterhaltungen oder Dateien an andere zu senden.',
        'Kostenlos und ohne Account.',
      ],
      points: [
        {
          title: 'Nichts verlässt dein Gerät.',
          body: 'Mit einem lokalen Modell bleiben deine Prompts, Dateien und Aufnahmen auf deinem Gerät. Es gibt keinen Cloud-Dienst, an den sie gesendet werden, und wir sehen sie nie.',
        },
        {
          title: 'Kein Account nötig.',
          body: 'Lade Hearthscale herunter und leg los. Ein Account ist optional: Damit finden deine Geräte einander.',
        },
        {
          title: 'Jede App in einer Sandbox.',
          body: 'Jede App läuft in einer Sandbox und hat nur Zugriff auf die Dateien und Ordner, die du freigibst. Für jede App legst du eine Berechtigungsstufe fest.',
        },
        {
          title: 'Privat zwischen deinen Geräten.',
          body: 'Mit Hearthscale Server können deine anderen Geräte die Modelle auf deinem leistungsstärksten Gerät nutzen. Die Verbindung ist Ende-zu-Ende-verschlüsselt, und nur Geräte, die du zulässt, können sich verbinden.',
        },
      ],
      faqNote: 'Häufige Fragen zu privater KI.',
      faq: [
        {
          question: 'Werden meine Daten zum Training von KI-Modellen verwendet?',
          answer:
            'Nein. Mit lokalen Modellen bleiben deine Unterhaltungen und Dateien auf deinem Gerät, und wir sehen sie nie.',
        },
        {
          question: 'Sendet Hearthscale Daten?',
          answer:
            'Standardmäßig senden die App und der Server uns Nutzungsdaten: welche Funktionen du nutzt, wie Modelle laufen und auf welcher Hardware. Deine Unterhaltungen, Prompts und Dateien sind nie darin enthalten. Du kannst jedes Ereignis lesen, bevor es gesendet wird, und das Senden unter Settings → Privacy abschalten.',
        },
        {
          question: 'Ist Hearthscale eine private Alternative zu ChatGPT?',
          answer:
            'Ja. Mit Ash, dem Assistenten für Hearthscale, chattest, planst und arbeitest du an deinen Dateien, mit einem Modell auf deinem eigenen Gerät.',
        },
        {
          question: 'Kann ich auch Cloud-Modelle nutzen?',
          answer:
            'Ja, wenn du das möchtest. Du kannst einen Cloud-Dienst anbinden, und was du an ihn sendest, geht an diesen Dienst.',
        },
        {
          question: 'Kann ich Hearthscale beruflich nutzen?',
          answer:
            'Ja. Der Early Access ist für alle kostenlos, auch für die berufliche Nutzung. Die Enterprise-Lizenz für Organisationen folgt später.',
        },
      ],
    },
    airGapped: {
      h1: 'KI für air-gapped Netzwerke.',
      lead: [
        'Installiere deine Modelle und trenne dann die Verbindung.',
        'Hearthscale läuft auf deiner eigenen Hardware und versorgt ein ganzes Team, ganz ohne Internetzugang.',
      ],
      points: [
        {
          title: 'Keine Internetverbindung nötig.',
          body: 'Sobald Hearthscale und deine Modelle installiert sind, braucht nichts mehr das Internet. Modelle, Apps und Unterhaltungen bleiben auf deinen eigenen Geräten.',
        },
        {
          title: 'Ein Server für das ganze Team.',
          body: 'Führe Hearthscale Server auf deinem leistungsstärksten Rechner aus. Andere Geräte finden ihn im lokalen Netzwerk und verbinden sich direkt mit ihm, ohne Account und ohne Internetzugang. Bevor sich ein neues Gerät verbindet, fragt der Server bei dir nach.',
        },
        {
          title: 'Verschlüsselt zwischen Geräten.',
          body: 'Verbindungen zwischen Geräten sind mit iroh, einer Open-Source-Netzwerkbibliothek, Ende-zu-Ende-verschlüsselt. Ein verbundenes Gerät kann die Modelle des Servers nutzen, erhält aber nie Zugriff auf die Dateien auf diesem Rechner.',
        },
        {
          title: 'Eigene Modelle mitbringen.',
          body: 'Importiere eine GGUF-Datei, die du schon hast, von einem Laufwerk oder einer Netzwerkfreigabe. Jedes Modell, das eine Runtime von Hearthscale Server ausführen kann, wird unterstützt.',
        },
        {
          title: 'Inferenz und Aktionen bleiben getrennt.',
          body: 'Ein Server stellt Modelle bereit und sonst nichts: Er gewährt keinen Zugriff auf Dateien, Prozesse oder Zugangsdaten. Apps und Agenten arbeiten auf dem Gerät der jeweiligen Person, in einer Sandbox und mit der Berechtigungsstufe, die diese Person festlegt.',
        },
      ],
      faqNote: 'Häufige Fragen zu KI in air-gapped Netzwerken.',
      faq: [
        {
          question: 'Wofür brauche ich eine Internetverbindung?',
          answer:
            'Für die Installation von Hearthscale und zum Herunterladen von Modellen, Apps und Updates. Danach funktioniert Hearthscale ohne Verbindung.',
        },
        {
          question: 'Wie finden Geräte den Server ohne Internetzugang?',
          answer:
            'Im selben Netzwerk findet Hearthscale den Server über lokale Erkennung (mDNS) und verbindet sich direkt mit ihm. Du brauchst weder Account noch Internetzugang.',
        },
        {
          question: 'Sendet Hearthscale Nutzungsdaten?',
          answer:
            'Standardmäßig senden die App und der Server Nutzungsdaten, wenn sie eine Verbindung haben. Unterhaltungen, Prompts und Dateien sind nie darin enthalten, und du kannst das Senden unter Settings → Privacy abschalten.',
        },
        {
          question: 'Kann der Server auf einem Rechner ohne Bildschirm laufen?',
          answer:
            'Ja. Installiere Hearthscale Server über die Befehlszeile unter Linux oder Windows, oder führe ihn mit Docker aus.',
        },
        {
          question: 'Was kostet die Enterprise-Lizenz?',
          answer:
            'Der Early Access ist kostenlos, auch für die berufliche Nutzung. Die Enterprise-Lizenz folgt später: 20 USD pro Nutzer und Monat oder 200 USD pro Nutzer und Jahr.',
        },
      ],
    },
  },
};

export default messages;
