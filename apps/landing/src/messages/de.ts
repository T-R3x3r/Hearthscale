import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale – Kostenlose lokale KI-App für Windows und Linux',
      description:
        'Die kostenlose lokale KI-App für Windows und Linux, für alle, nicht nur für Entwickler. Text-, Sprach-, Bild-, Video- und Musikmodelle, privat auf deinem Gerät.',
    },
    pricing: {
      title: 'Preise – Hearthscale',
      description:
        'Hearthscale und die Apps von Hearthscale sind kostenlos, ohne Account. Early Access ist für alle kostenlos. Supporter-Plan und Enterprise-Lizenz folgen später.',
    },
    download: {
      title: 'Hearthscale für Windows und Linux herunterladen',
      description:
        'Hearthscale für Windows und Linux, Hearthscale Server und Installation per Befehl für Geräte ohne Desktop. Kostenlos. Die macOS-Version folgt noch.',
    },
    enterprise: {
      title: 'Private, lokale KI für Unternehmen – Hearthscale',
      description:
        'Private LLMs und KI-Apps für Unternehmen, auf eigener Hardware. Ein Server versorgt das ganze Team, mit oder ohne Internet. 20 USD pro Nutzer und Monat.',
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
      title: 'KI offline nutzen: App für Windows und Linux – Hearthscale',
      description:
        'Nutze KI ohne Internetverbindung. Hearthscale führt Modelle für Chat, Sprache, Bild, Video und Musik auf deinem Gerät aus. Kostenlos, für Windows und Linux.',
    },
    private: {
      title: 'Privater KI-Chat auf deinem eigenen Gerät – Hearthscale',
      description:
        'Private KI für Chat, Sprache, Bilder und Musik. Die Modelle laufen auf deinem Gerät, deine Unterhaltungen und Dateien bleiben dort. Kostenlos, ohne Account.',
    },
    airGapped: {
      title: 'Air-Gap-KI und LLMs auf eigener Hardware – Hearthscale',
      description:
        'KI für air-gapped und On-Premises-Netzwerke. Hearthscale funktioniert ohne Internetverbindung, und ein einziger Server versorgt ein ganzes Team mit Modellen.',
    },
    server: {
      title: 'KI-Server zuhause für alle deine Geräte – Hearthscale',
      description:
        'Führe KI-Modelle auf einem Gerät aus und nutze sie auf allen anderen. Kostenloser, selbst gehosteter LLM-Server, Ende-zu-Ende-verschlüsselt, ohne Portfreigabe.',
    },
    agent: {
      title: 'Lokaler KI-Agent für Windows und Linux – Hearthscale',
      description:
        'Ash ist ein kostenloser lokaler KI-Agent und persönlicher Assistent für dein Gerät. Lass Ash mit einem lokalen Modell an Dateien, Dokumenten und Code arbeiten.',
    },
    codingTools: {
      title: 'Claude Code und Codex lokal und kostenlos – Hearthscale',
      description:
        'Nutze Claude Code oder Codex kostenlos mit einem lokalen Modell auf einem deiner Geräte. Ein Befehl unter Windows und Linux; die Tools bleiben unverändert.',
    },
    dictation: {
      title: 'Offline-Spracherkennung für Windows und Linux – Hearthscale',
      description:
        'Diktiersoftware für Windows und Linux: Taste halten, sprechen, und sauberer Text erscheint in jedem Programm. Sprache zu Text lokal, kostenlos, ohne Account.',
    },
    meetingNotes: {
      title: 'Kostenloses KI-Meeting-Protokoll ohne Bot – Hearthscale',
      description:
        'KI-Notizen für Meetings ohne Bot: ein Live-Transkript beider Seiten eines Gesprächs und klare Notizen, auf deinem Gerät. Kostenlos, für Windows und Linux.',
    },
    imageGenerator: {
      title: 'Lokaler KI-Bildgenerator für Windows und Linux – Hearthscale',
      description:
        'Erstelle und bearbeite KI-Bilder auf deinem Gerät, mit Image studio und Modellen wie FLUX, Qwen-Image und Stable Diffusion. Kostenlos, offline, ohne Account.',
    },
    imageEditor: {
      title: 'KI-Bildbearbeitung, lokal und kostenlos – Hearthscale',
      description:
        'Bearbeite Fotos mit KI auf deinem Gerät: Objekte, Text oder Hintergrund entfernen, Teile ändern, erweitern, hochskalieren. Kostenlos, offline, ohne Account.',
    },
    musicGenerator: {
      title: 'Kostenloser KI-Musikgenerator für dein Gerät – Hearthscale',
      description:
        'Erstelle mit Music studio Songs aus wenigen Worten, mische sie auf Spuren und zerlege jeden Song in Stems. Kostenlos und offline, für Windows und Linux.',
    },
    files: {
      title: 'Mit PDFs und Dokumenten offline chatten – Hearthscale',
      description:
        'Stell Fragen zu deinen PDF-, Word-, Excel- und PowerPoint-Dateien, auf deinem eigenen Gerät. Jede Antwort nennt Datei und Seite. Kostenlos und privat.',
    },
    run: {
      title: 'Welche KI-Modelle laufen auf meinem Gerät? – Hearthscale',
      description:
        'Wähle VRAM und Arbeitsspeicher und sieh, welche lokalen KI-Modelle für dein Gerät empfohlen sind, mit ihrer auf echten Geräten gemessenen Geschwindigkeit.',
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
      dictation: {
        app: 'Dictation',
        line: 'Halte in jedem Programm eine Taste gedrückt und sprich, und die Wörter erscheinen dort, wo du tippst. Wähle das Spracherkennungsmodell, etwa {0} oder {1}.',
        alt: 'Dictation im Einsatz: Die gesprochenen Wörter erscheinen in einem kleinen Fenster unten auf dem Bildschirm und landen dann dort, wo du tippst',
      },
      ash: {
        app: 'Ash',
        line: 'Chatte, plane und arbeite mit Ash an deinen Dateien. Ash funktioniert mit jedem Chatmodell deiner Wahl: {0} und {1} auf einem Gerät mit Grafikkarte oder {2} auf einem {3}.',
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
        question: 'Was ist lokale KI?',
        answer:
          'Lokale KI bedeutet, dass KI-Modelle auf deinem eigenen Gerät laufen statt auf den Servern eines Unternehmens. Deine Prompts und Dateien bleiben bei dir, und die Modelle funktionieren ohne Internetverbindung. Hearthscale Server lädt lokale Modelle für dich herunter, führt sie aus und zeigt dir, welche davon auf deinem Gerät laufen können.',
      },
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
          'Ein 64-Bit-Gerät mit Windows 10 oder 11 oder mit Linux. Eine Grafikkarte macht Modelle schneller, ist aber nicht nötig. Der Server zeigt dir, welche Modelle auf deinem Gerät laufen können, bevor du eines herunterlädst.',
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
  landingApp: '{0} im Marketplace ansehen',
  landingGuide: 'Vollständige Anleitung lesen',
  pictures: {
    modelApi:
      'Settings → Model API in Hearthscale: Die Modell-API ist eingeschaltet, mit Adresse und Token, zwei Modellen dieses Geräts sowie Claude Code und Codex, beide auf Qwen 3.5 9B eingestellt',
    imageEditor:
      'Image studio mit einem geöffneten Bild: darüber die Werkzeuge zum Markieren und Erweitern, darunter die Worte, die sagen, was sich ändern soll',
  },
  sources: 'Quellen',
  footer: {
    product: 'Produkt',
    server: 'Hearthscale Server',
    models: 'Modelle',
    uses: 'Anwendungsfälle',
    dictation: 'Diktieren',
    meetingNotes: 'KI-Meeting-Notizen',
    imageGenerator: 'KI-Bildgenerator',
    imageEditor: 'KI-Bildbearbeitung',
    musicGenerator: 'KI-Musikgenerator',
    agent: 'Lokaler KI-Agent',
    codingTools: 'Claude Code lokal',
    files: 'Mit Dateien chatten',
    offline: 'Offline-KI',
    private: 'Private KI',
    airGapped: 'Air-Gap-KI',
    compare: 'Vergleiche',
    run: 'Was läuft auf meinem Gerät?',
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
      title: '100 % nutzerfinanziert.',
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
    body: 'Hearthscale ist eine Desktop-App für Windows und Linux, mit der du KI-Modelle auf deinem eigenen Gerät ausführst, und die Plattform für die Apps und Agenten, die sie nutzen. Hearthscale ist kostenlos und braucht keinen Account. Apps kommen aus dem Marketplace, jede läuft in einer Sandbox mit der Berechtigungsstufe, die du festlegst, und mit Hearthscale Server läuft ein Modell auf einem einzigen Gerät für alle deine Geräte. Hinter Hearthscale steht {0}.',
  },
  contact: {
    title: 'Kontakt',
    body: 'Hearthscale wird von {0} betrieben. Du findest uns auf {1}. Organisationen können ihre Anforderungen über die Seite {2} senden.',
  },
  enterprise: {
    h1: 'Nur lokal ist wirklich privat.',
    lead: 'Deine Daten sind wertvoll und sollten bei dir bleiben. Mit Hearthscale kann eine Organisation lokale KI-Anwendungen ganz einfach entwickeln, nutzen und bereitstellen: Agenten und die KI in alltäglichen Werkzeugen wie E-Mail, Autovervollständigung und Diktierfunktion. Hearthscale ist auf Datenschutz, Nachvollziehbarkeit und die Anforderungen von Organisationen ausgelegt. Ein leistungsstarkes Gerät mit Hearthscale Server kann ein ganzes Team mit Inferenz versorgen. Alles läuft auf deiner eigenen Hardware, On-Premises, mit oder ohne Internetzugang.',
    supporting: {
      title: 'Organisationen als Unterstützer',
      note: [
        'Organisationen sorgen dafür, dass Hearthscale zu 100 % nutzerfinanziert bleibt. Der Early Access ist kostenlos, auch für die berufliche Nutzung. Die Enterprise-Lizenz folgt später.',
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
    points: [
      {
        title: 'Private LLMs für das ganze Team.',
        body: 'Führe Hearthscale Server auf deinem leistungsstärksten Gerät aus, und jedes Windows- oder Linux-Gerät mit Hearthscale nutzt die Modelle dort. Alle arbeiten mit Ash und den anderen Apps auf lokalen Modellen, und nichts geht an einen Cloud-Dienst, solange du keinen hinzufügst.',
      },
      {
        title: 'On-Premises, mit oder ohne Internet.',
        body: 'Im selben Netzwerk finden Geräte den Server über lokale Erkennung und verbinden sich direkt mit ihm, ohne Account und ohne Internetzugang. Aus einem anderen Netzwerk verbinden sie sich über die Endpoint-ID des Servers.',
      },
      {
        title: 'Verschlüsselt und freigegeben, Gerät für Gerät.',
        body: 'Verbindungen sind mit iroh Ende-zu-Ende-verschlüsselt, und ein Gerät ohne deinen Account braucht deine Zustimmung auf dem Server. Ein verbundenes Gerät kann die Modelle nutzen, erhält aber nie Zugriff auf Dateien, Prozesse oder Zugangsdaten des Geräts, auf dem der Server läuft.',
      },
      {
        title: 'Deine Daten bleiben im Unternehmen.',
        body: 'Mit lokalen Modellen bleiben Prompts, Dateien und Aufnahmen auf deinen eigenen Geräten, und wir sehen sie nie. Nutzungsdaten enthalten keine Inhalte, und jedes Gerät kann sie unter Settings → Privacy abschalten.',
      },
      {
        title: 'Installation ganz nach Bedarf.',
        body: 'Nutze den Installer auf jedem Desktop, die Installation per Befehl auf einem Server ohne Bildschirm oder das Docker-Image mit einer Grafikkarte von NVIDIA, AMD oder Intel.',
      },
      {
        title: 'Jede App in einer Sandbox.',
        body: 'Agenten und Apps arbeiten auf dem Gerät der jeweiligen Person, in einer Sandbox, nur mit Zugriff auf die Ordner, die diese Person freigibt, und mit der Berechtigungsstufe, die für jede App festgelegt ist. Unter Windows braucht die Sandbox Windows 11 24H2 mit dem Update vom August 2026.',
      },
    ],
    faqNote: 'Häufige Fragen zu Hearthscale für Unternehmen.',
    faq: [
      {
        question: 'Können wir Hearthscale On-Premises ohne Internetzugang betreiben?',
        answer:
          'Ja. Installiere Hearthscale, starte Hearthscale Server einmal mit Verbindung, damit der Server die Runtimes herunterlädt, und lade deine Modelle herunter. Danach braucht nichts mehr das Internet, und Geräte im selben Netzwerk finden den Server über lokale Erkennung.',
      },
      {
        question: 'Welche Modelle können wir nutzen?',
        answer:
          'Jedes Modell, das eine Runtime von Hearthscale Server ausführen kann, von Hugging Face oder aus deinen eigenen Dateien: Chatmodelle wie Qwen und Gemma sowie Modelle für Transkription, Sprache, Bilder und Musik.',
      },
      {
        question: 'Ist Hearthscale DSGVO-konform?',
        answer:
          'Das hängt davon ab, wie deine Organisation Hearthscale nutzt. Mit lokalen Modellen bleiben Prompts, Dateien und Aufnahmen auf deinen eigenen Geräten, und wir erhalten sie nie. Nutzungsdaten enthalten keine Inhalte und lassen sich auf jedem Gerät unter Settings → Privacy abschalten.',
      },
      {
        question: 'Läuft Hearthscale auf dem Mac?',
        answer:
          'Noch nicht. Hearthscale läuft unter Windows 10 und 11 und unter Linux, jeweils 64 Bit. macOS folgt.',
      },
      {
        question: 'Was kostet die Enterprise-Lizenz?',
        answer:
          'Der Early Access ist kostenlos, auch für die berufliche Nutzung. Die Enterprise-Lizenz folgt später: 20 USD pro Nutzer und Monat oder 200 USD pro Nutzer und Jahr.',
      },
    ],
  },
  run: {
    h1: 'Welche KI-Modelle laufen auf deinem Gerät?',
    lead: 'Wähle den Speicher deiner Grafikkarte und deines Geräts, um die empfohlenen Modelle mit ihrer Größe und ihrer gemessenen Geschwindigkeit zu sehen.',
    form: {
      label: 'Dein Gerät',
      graphics: 'Grafikspeicher',
      none: 'Keine oder integrierte Grafik',
      memory: 'Speicher',
      cards: 'Grafikkarten',
      gigabytes: '{0} GB',
      card: '{0}, {1}',
      system: 'Arbeitsspeicher',
    },
    kinds: {
      chat: 'Chatmodelle',
      transcription: 'Transkriptionsmodelle',
      speech: 'Sprachausgabemodelle',
      image: 'Bildmodelle',
      music: 'Musikmodelle',
      video: 'Videomodelle',
    },
    fit: {
      whole: {
        label: 'Ganz auf der Grafikkarte',
        tip: 'Deine Grafikkarte fasst das ganze Modell und hat Platz für seine Arbeit.',
      },
      part: {
        label: 'Teils auf der Grafikkarte',
        tip: 'Deine Grafikkarte fasst einen Teil des Modells, und der Rest liegt im Arbeitsspeicher, der langsamer ist.',
      },
      processor: {
        label: 'Auf dem Prozessor',
        tip: 'Das Modell liegt im Arbeitsspeicher, und der Prozessor übernimmt die Arbeit.',
      },
    },
    speed: '{0} Tokens pro Sekunde',
    measured: 'Gemessen auf {0} Geräten',
    open: 'In Hearthscale öffnen',
    failed: 'Die empfohlenen Modelle konnten nicht geladen werden. Versuche es später noch einmal.',
    explain: {
      title: 'Was bestimmt, welche Modelle auf deinem Gerät laufen',
      body: [
        'Der Speicher. Solange du ein Modell nutzt, bleiben seine Gewichte, also die Dateien, die du herunterlädst, im Speicher. Ein Chatmodell hält dort auch seinen Kontext: die Unterhaltung und die Dateien, die du ihm gibst.',
        'Am schnellsten arbeitet eine Grafikkarte aus ihrem eigenen Speicher, auch VRAM genannt. Hearthscale Server hält davon 512 MB für andere Programme frei, und der Kontext eines Chatmodells belegt 15 % der Größe seiner Dateien, mindestens 1,5 GB. Kann die Grafikkarte nicht das ganze Modell aufnehmen, kommt der Rest in den Arbeitsspeicher, der langsamer ist.',
        'Ohne Grafikkarte übernimmt der Prozessor die Arbeit, und Hearthscale empfiehlt nur Modelle, für die die Hälfte des Arbeitsspeichers ausreicht. Integrierte Grafik nutzt den Arbeitsspeicher mit, deshalb zählt sie nicht als Grafikkarte.',
        'Die Quantisierung speichert die Gewichte mit geringerer Genauigkeit. Eine kleinere Quantisierung braucht weniger Speicher und Platz auf der Festplatte, bei etwas Qualitätsverlust.',
        'Die Modelle werden nach derselben Schätzung empfohlen wie in der Liste Recommended von Hearthscale Server. Bevor der Server ein Modell lädt, plant er den Speicher anhand dessen, was in diesem Moment frei ist.',
      ],
      more: 'Wie der Server das Laden plant',
    },
    sections: {
      '8-gb': {
        title: 'Chatmodelle für 8 GB VRAM',
        body: 'Diese lokalen LLMs sind für eine Grafikkarte mit 8 GB Speicher und 16 GB Arbeitsspeicher empfohlen. Die Karte fasst ein Chatmodell bis 6 GB vollständig, mit Platz für seinen Kontext.',
      },
      '12-gb': {
        title: 'Chatmodelle für 12 GB VRAM',
        body: 'Diese lokalen LLMs sind für eine Grafikkarte mit 12 GB Speicher und 32 GB Arbeitsspeicher empfohlen. Die Karte fasst ein Chatmodell bis 10 GB vollständig, mit Platz für seinen Kontext.',
      },
      '16-gb': {
        title: 'Chatmodelle für 16 GB VRAM',
        body: 'Diese lokalen LLMs sind für eine Grafikkarte mit 16 GB Speicher und 32 GB Arbeitsspeicher empfohlen. Die Karte fasst ein Chatmodell bis etwa 13 GB vollständig, mit Platz für seinen Kontext.',
      },
      '24-gb': {
        title: 'Chatmodelle für 24 GB VRAM',
        body: 'Diese lokalen LLMs sind für eine Grafikkarte mit 24 GB Speicher und 64 GB Arbeitsspeicher empfohlen. Die Karte fasst ein Chatmodell bis etwa 20 GB vollständig, mit Platz für seinen Kontext.',
      },
      'no-graphics-card': {
        title: 'Chatmodelle ohne Grafikkarte',
        body: 'Diese lokalen LLMs sind für ein Gerät ohne Grafikkarte oder mit integrierter Grafik und 16 GB Arbeitsspeicher empfohlen. Die Hälfte des Arbeitsspeichers, 8 GB, nimmt das Modell auf, und der Prozessor übernimmt die Arbeit.',
      },
    },
    speeds: {
      title: 'So werden die Geschwindigkeiten gemessen',
      body: [
        'Hearthscale Server misst die Ausgabegeschwindigkeit jedes Chatmodells und sendet den Median des Tages in einem täglichen Leistungsbericht, solange Share usage data eingeschaltet ist.',
        'Eine Geschwindigkeit wird angezeigt, wenn mindestens fünf Geräte das Modell in den letzten 30 Tagen gemeldet haben, alle ohne Grafikkarte, alle mit Grafikspeicher im selben Bereich (bis 8, 12, 16 oder 24 GB, oder mehr als 24 GB) oder alle mit derselben Grafikkarte. Sie ist der Median ihrer Geschwindigkeiten. Ein Bericht nennt kein Gerät, deshalb zählen zwei Geräte als verschieden, wenn sich ihr Prozessor, ihr Arbeitsspeicher oder ihr größter Grafikprozessor unterscheidet. Haben weniger Geräte ein Modell gemeldet, wird noch keine Geschwindigkeit angezeigt.',
      ],
      more: 'Was ein täglicher Bericht enthält',
    },
    faqNote: 'Häufige Fragen zum Ausführen von KI auf deinem Gerät.',
    faq: [
      {
        question: 'Läuft lokale KI auch ohne Grafikkarte?',
        answer:
          'Ja. Ohne Grafikkarte übernimmt der Prozessor die Arbeit im Arbeitsspeicher, und das ist langsamer. Wähle im Formular auf dieser Seite „Keine oder integrierte Grafik“, um die Modelle zu sehen, die für deinen Arbeitsspeicher empfohlen sind.',
      },
      {
        question: 'Wie viel VRAM brauche ich für ein lokales LLM?',
        answer:
          'Deine Grafikkarte muss die Dateien des Modells und seinen Kontext fassen, der 15 % der Größe der Dateien belegt, mindestens aber 1,5 GB. Hearthscale Server hält außerdem 512 MB der Karte für andere Programme frei. Eine Karte mit 8 GB fasst also ein Chatmodell bis 6 GB vollständig, eine Karte mit 24 GB eines bis etwa 20 GB. Fasst die Karte weniger, kommt der Rest in den Arbeitsspeicher, der langsamer ist.',
      },
      {
        question: 'Funktioniert das mit AMD-Grafikkarten?',
        answer:
          'Ja. Unter Windows und Linux führt Hearthscale Server Modelle auf Grafikkarten von AMD und Intel aus, mit dem Vulkan-Build jeder Runtime, die einen hat. Unter Linux kann der Server für AMD-Grafikkarten auch den ROCm-Build von llama.cpp installieren.',
      },
      {
        question: 'Läuft lokale KI auch auf einem Laptop?',
        answer:
          'Ja. Integrierte Grafik nutzt den Arbeitsspeicher mit, deshalb gelten für einen Laptop mit integrierter Grafik die Empfehlungen ohne Grafikkarte. Für einen Laptop mit eigener Grafikkarte gelten die Empfehlungen für den Speicher dieser Karte.',
      },
      {
        question: 'Was bedeutet Tokens pro Sekunde?',
        answer:
          'Ein Token ist ein kurzes Stück Text, oft ein Teil eines Worts. Eine Antwort wird Token für Token geschrieben, deshalb zeigen die Tokens pro Sekunde, wie schnell sie erscheint.',
      },
      {
        question: 'Kann ich ein Modell ausführen, das nicht auf dieser Seite steht?',
        answer:
          'Ja. Explore in Hearthscale Server durchsucht ganz Hugging Face, und die Markierung unter jeder Datei zeigt, ob deine Grafikkarte sie aufnehmen kann. Jedes Modell, das eine Runtime von Hearthscale Server ausführen kann, wird unterstützt.',
      },
      {
        question: 'Auf welchen Systemen läuft Hearthscale?',
        answer:
          'Auf einem 64-Bit-Gerät mit Windows 10 oder 11 oder mit Linux. macOS folgt in Kürze.',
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
      h1: 'Offline-KI auf deinem Gerät.',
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
          title: 'Sieh, was dein Gerät ausführen kann.',
          body: 'Bevor du ein Modell herunterlädst, zeigt Hearthscale Server, wie viel Speicher es braucht und ob deine Grafikkarte es vollständig fasst. Grafikkarten von NVIDIA, AMD und Intel werden unterstützt, und ohne Grafikkarte übernimmt der Prozessor die Arbeit.',
        },
        {
          title: 'Modelle im Netzwerk teilen.',
          body: 'Führe Hearthscale Server auf deinem leistungsstärksten Gerät aus, und deine anderen Geräte können die Modelle dort nutzen. Im selben Netzwerk brauchst du weder Account noch Internetzugang.',
        },
      ],
      steps: {
        title: 'Vom Download zur Offline-KI.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale herunter und installiere es auf deinem Gerät mit Windows oder Linux. Hearthscale Server, der die Modelle ausführt, ist enthalten.',
          },
          {
            title: 'Lade deine Modelle herunter.',
            body: 'Installiere Ash aus dem Marketplace, um zu chatten, und jede weitere App, die du möchtest, etwa Dictation oder Image studio. Wähle die Modelle, die für dein Gerät empfohlen sind, und lade sie herunter, solange du noch online bist.',
          },
          {
            title: 'Trenne die Verbindung.',
            body: 'Schalte das WLAN aus oder zieh das Netzwerkkabel ab und stell Ash dann eine Frage. Die Antwort kommt vom Modell auf deinem Gerät.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zu Offline-KI.',
      faq: [
        {
          question: 'Funktioniert Hearthscale ohne Internetverbindung?',
          answer:
            'Ja. Sobald Hearthscale und ein Modell installiert sind, kannst du die Verbindung trennen. Deine Chats, Apps und Modelle funktionieren weiter.',
        },
        {
          question: 'Gibt es eine Offline-KI-App für Windows?',
          answer:
            'Ja. Hearthscale läuft unter Windows 10 und 11 und unter 64-Bit-Linux. Sobald deine Modelle heruntergeladen sind, kannst du ohne Internetverbindung chatten, diktieren, Aufnahmen transkribieren und Bilder und Musik erstellen.',
        },
        {
          question: 'Kann ich ChatGPT offline nutzen?',
          answer:
            'Nein. ChatGPT läuft auf den Servern von OpenAI und braucht eine Internetverbindung. Mit Hearthscale chattest du mit einem Modell wie Qwen oder Gemma auf deinem eigenen Gerät, ganz ohne Verbindung.',
        },
        {
          question: 'Wofür brauche ich eine Internetverbindung?',
          answer:
            'Für die Installation und den ersten Start von Hearthscale sowie zum Herunterladen von Modellen, Apps und Updates. Auch das Surfen im Web, Connectors und Cloud-Dienste brauchen eine Verbindung.',
        },
        {
          question: 'Welche Modelle kann ich offline nutzen?',
          answer:
            'Jedes Modell, das eine Runtime von Hearthscale Server ausführen kann: Chatmodelle wie Qwen und Gemma sowie Modelle für Sprache, Bilder, Musik und Video. Der Server zeigt dir, welche Modelle auf deinem Gerät laufen können, bevor du eines herunterlädst.',
        },
        {
          question: 'Wie viel Speicher braucht ein Offline-KI-Modell?',
          answer:
            'Ein Chatmodell braucht Speicher für seine Dateien und für die Unterhaltung. Bei 4 Bit belegen die Dateien etwa 0,6 GB pro Milliarde Parameter, eine Grafikkarte mit 8 GB fasst also ein Chatmodell mit etwa 9 Milliarden Parametern vollständig. Ohne Grafikkarte und mit 16 GB Arbeitsspeicher führt der Prozessor ein Modell bis 8 GB aus.',
        },
        {
          question: 'Brauche ich ein leistungsstarkes Gerät?',
          answer:
            'Nein. Eine Grafikkarte macht Modelle schneller, ist aber nicht nötig. Kleinere Modelle laufen auch auf einem gewöhnlichen Laptop.',
        },
        {
          question: 'Kann ich offline Bilder und Musik erstellen?',
          answer:
            'Ja. Installiere Image studio oder Music studio aus dem Marketplace und lade für jede App ein Modell herunter, solange du online bist. Danach erstellst und bearbeitest du Bilder und Songs auf deinem Gerät, ganz ohne Verbindung.',
        },
        {
          question: 'Ist Hearthscale kostenlos?',
          answer: 'Ja. Hearthscale und die Apps von Hearthscale sind kostenlos, ganz ohne Account.',
        },
      ],
    },
    private: {
      h1: 'Privater KI-Chat auf deinem eigenen Gerät.',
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
          question: 'Ist lokale KI sicher?',
          answer:
            'Deine Daten bleiben auf deinem Gerät, und Hearthscale begrenzt, was Apps tun können. Jede App läuft in einer Sandbox und hat nur Zugriff auf die Dateien und Ordner, die du freigibst, und für jede App legst du eine Berechtigungsstufe fest. Unter Windows braucht die Sandbox Windows 11 24H2 mit dem Update vom August 2026. Ein Gerät, das die Modelle deines Servers nutzt, erhält nie Zugriff auf die Dateien auf dem Gerät des Servers.',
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
          body: 'Führe Hearthscale Server auf deinem leistungsstärksten Gerät aus. Andere Geräte finden ihn im lokalen Netzwerk und verbinden sich direkt mit ihm, ohne Account und ohne Internetzugang. Bevor sich ein neues Gerät verbindet, fragt der Server bei dir nach.',
        },
        {
          title: 'Verschlüsselt zwischen Geräten.',
          body: 'Verbindungen zwischen Geräten sind mit iroh, einer Open-Source-Netzwerkbibliothek, Ende-zu-Ende-verschlüsselt. Ein verbundenes Gerät kann die Modelle des Servers nutzen, erhält aber nie Zugriff auf die Dateien auf dem Gerät des Servers.',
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
            'Für die Installation von Hearthscale, den ersten Start von Hearthscale Server, bei dem er die passenden Runtimes für deine Hardware herunterlädt, und zum Herunterladen von Modellen, Apps und Updates. Danach funktioniert Hearthscale ohne Verbindung.',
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
          question: 'Kann der Server auf einem Gerät ohne Bildschirm laufen?',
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
    server: {
      h1: 'Ein KI-Server zuhause für alle deine Geräte.',
      lead: [
        'Führe KI-Modelle auf deinem stärksten Gerät aus und nutze sie auf allen anderen.',
        'Kostenlos, Ende-zu-Ende-verschlüsselt und ohne Portfreigabe.',
      ],
      points: [
        {
          title: 'Keine Portfreigabe nötig.',
          body: 'Deine Geräte verbinden sich Ende-zu-Ende-verschlüsselt mit dem Server, sodass nur diese beiden Geräte lesen können, was sie senden. An deinem Router gibst du keinen Port frei. Zuhause findet ein Gerät den Server im lokalen Netzwerk, ohne Account und ohne Internetverbindung. Von anderswo verbinden sich Geräte über ein öffentliches Relay, das nicht lesen kann, was darüber läuft.',
        },
        {
          title: 'Du gibst jedes neue Gerät frei.',
          body: 'Jedes Gerät, auf dem du dich mit deinem Hearthscale-Account anmeldest, gibst du einmal in deinem Browser frei. Danach nutzt es den Server ohne weitere Einrichtung. Jedes andere Gerät muss zuerst anfragen: Das Server-Fenster zeigt den Namen des Geräts sowie Anfang und Ende seiner ID, und du wählst Allow oder Deny. Mit Revoke endet der Zugriff eines Geräts sofort.',
        },
        {
          title: 'Deine Modelle, nie deine Dateien.',
          body: 'Ein verbundenes Gerät kann die Modelle des Servers auflisten und ihnen Prompts senden. Es hat keinen Zugriff auf Dateien, Befehle, Passwörter oder andere Zugangsdaten auf dem Gerät des Servers. Apps und die Tools ihrer Agenten laufen immer auf dem Gerät, an dem du arbeitest.',
        },
        {
          title: 'Jede Art von Modell an einem Ort.',
          body: 'Hearthscale Server lädt die Modelle für alle deine Apps herunter, lädt sie in den Speicher und führt sie aus: Chat, Bildverständnis, Transkription, Sprachausgabe, Bilder, Musik und Video. Explore durchsucht Hugging Face und zeigt bei jeder Datei, ob deine Grafikkarte sie fassen kann. Von jeder Runtime, dem Programm, das ein Modell ausführt, installiert der Server den Build, der zu deiner Hardware passt.',
        },
        {
          title: 'Ein Homeserver ohne Bildschirm.',
          body: 'Unter Linux oder Windows installiert ein einziger Befehl den Server mit hearthd, dem Terminalbefehl, der den Server auch bei jeder Anmeldung starten kann. Auf einem Homeserver oder NAS führst du den Server in Docker aus, mit einer Grafikkarte von NVIDIA, AMD oder Intel oder nur mit dem Prozessor. Eingerichtet wird er einmal im Browser.',
        },
        {
          title: 'Von jedem Gerät aus verwalten.',
          body: 'Öffne das Server-Fenster deines Homeservers in Hearthscale auf deinem Laptop. Es funktioniert genau wie das Fenster auf dem Gerät des Servers: Modelle herunterladen, in den Speicher laden und löschen und Runtime-Builds wechseln. Braucht eine App auf einem anderen Gerät ein Modell, wird nichts heruntergeladen, bis du die Anfrage im Server-Fenster bestätigst.',
        },
      ],
      steps: {
        title: 'So richtest du deinen KI-Server zuhause ein.',
        items: [
          {
            title: 'Installiere den Server.',
            body: 'Installiere Hearthscale oder nur Hearthscale Server auf dem Gerät mit der stärksten Grafikkarte und dem meisten Speicher. Auf einem Gerät ohne Bildschirm nutzt du die Installation per Befehl oder Docker. Beim ersten Start werden die Runtimes für dieses Gerät heruntergeladen, deshalb braucht er einmal eine Internetverbindung.',
          },
          {
            title: 'Lade ein Modell herunter.',
            body: 'Öffne Explore im Server-Fenster. Recommended listet zuerst die Modelle für dieses Gerät. Wähle ein Modell und eine Datei und dann Download.',
          },
          {
            title: 'Verbinde deine anderen Geräte.',
            body: 'Melde dich auf jedem Gerät mit demselben Hearthscale-Account an, oder füge den Server unter Settings → Providers → Add a device hinzu und wähle auf dem Server Allow. In der Modellauswahl stehen die Modelle des Servers mit On und dem Namen des Geräts, etwa On homelab.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zu Hearthscale Server.',
      faq: [
        {
          question: 'Was ist ein KI-Server für zuhause?',
          answer:
            'Ein KI-Server für zuhause ist ein Gerät bei dir zuhause, das KI-Modelle für deine anderen Geräte ausführt. So kann ein Laptop Modelle nutzen, die größer sind, als er selbst ausführen könnte. Man nennt ihn auch selbst gehosteten LLM-Server: Ein LLM, ein großes Sprachmodell, ist die Art von Modell hinter einem Chat. Mit Hearthscale kann jedes 64-Bit-Gerät mit Windows oder Linux und Hearthscale Server einer sein, etwa ein Desktop mit starker Grafikkarte, ein Mini-PC oder ein NAS.',
        },
        {
          question: 'Wie nutze ich ein lokales LLM von einem anderen Gerät aus?',
          answer:
            'Installiere Hearthscale auf dem anderen Gerät. Melde dich auf beiden mit demselben Hearthscale-Account an, oder füge den Server mit der Endpoint-ID aus dem Server-Fenster hinzu und lass das neue Gerät dort zu. Wähle dann in einer Unterhaltung eines der Modelle des Servers, und die Antworten kommen vom Server.',
        },
        {
          question: 'Kann ich meinen KI-Server auch unterwegs nutzen?',
          answer:
            'Ja. Ein Gerät, auf dem du mit deinem Account angemeldet bist, erreicht den Server aus jedem Netzwerk, ohne Portfreigabe und ohne VPN. Ein Gerät ohne deinen Account braucht die Endpoint-ID des Servers, Adresse und Schlüssel in einem, aus API & access im Server-Fenster. Das Gerät des Servers muss eingeschaltet und online bleiben und darf nicht in den Ruhezustand wechseln.',
        },
        {
          question: 'Hat der Server eine lokale LLM-API?',
          answer:
            'Ja. Andere Programme auf dem Gerät des Servers können die Modelle über eine OpenAI-kompatible API unter http://127.0.0.1:7283/v1 nutzen, mit dem Token aus API & access. Die Adresse funktioniert nur auf diesem Gerät, deshalb nutzen andere Geräte den Server über Hearthscale. Die API unterstützt Chat Completions und die Responses API von OpenAI sowie die Messages API von Anthropic.',
        },
        {
          question: 'Kann ich den Server in Docker ausführen?',
          answer:
            'Ja. Das Image hearthscale/server läuft auf 64-Bit-x86-Geräten (x64) und speichert Modelle und Einstellungen in einem Volume. Für eine NVIDIA-Grafikkarte installierst du auf dem Host das NVIDIA Container Toolkit, für eine Karte von AMD oder Intel gibst du dem Container /dev/dri. Ohne Grafikkarte laufen die Modelle auf dem Prozessor.',
        },
        {
          question: 'Welche Hardware braucht ein KI-Server für zuhause?',
          answer:
            'Ein 64-Bit-Gerät mit Windows 10 oder 11 oder mit Linux, das eingeschaltet bleibt: Ein Gerät im Ruhezustand kann nicht antworten. Je mehr Speicher die Grafikkarte hat, desto größere Modelle kann sie fassen, und Explore zeigt bei jeder Datei vor dem Herunterladen, ob die Grafikkarte sie fassen kann. Ohne Grafikkarte laufen die Modelle auf dem Prozessor.',
        },
        {
          question: 'Läuft Hearthscale Server auf dem Mac?',
          answer:
            'Noch nicht. Hearthscale Server läuft unter Windows 10 und 11 und unter Linux, jeweils 64 Bit.',
        },
        {
          question: 'Ist Hearthscale Server kostenlos?',
          answer:
            'Ja, wie Hearthscale, und ohne Account. Während des Early Access ist der Server auch für die berufliche Nutzung kostenlos.',
        },
      ],
    },
    agent: {
      h1: 'Ein lokaler KI-Agent für dein Gerät.',
      lead: [
        'Lass Ash, einen kostenlosen KI-Agenten, an deinen Dateien, Dokumenten und Code arbeiten.',
        'Privat, mit einem Modell auf deinem eigenen Gerät.',
      ],
      points: [
        {
          title: 'Ein KI-Agent, der lokal läuft.',
          body: 'Ash nutzt ein Chatmodell, das Tools verwenden kann, etwa um eine Datei zu lesen oder einen Befehl auszuführen. Das Modell läuft auf diesem Gerät oder auf einem anderen Gerät mit Hearthscale Server. Mit einem lokalen Modell bleiben deine Prompts und Dateien auf deinen Geräten, und du kannst ohne Internetverbindung arbeiten. Nur Webrecherche und Connectors zu Onlinediensten brauchen eine.',
        },
        {
          title: 'Fragen zu deinen Dateien und Zahlen.',
          body: 'Ash liest die Dateien in deinem Benutzerordner und in den Ordnern, die du einer Unterhaltung hinzufügst. Für eine Summe, einen Durchschnitt oder ein Diagramm schreibt Ash ein kurzes Python-Programm, das die CSV-Datei oder Tabelle liest, und nennt dann das Ergebnis mit dem Zeitraum und der Zahl der Zeilen, auf denen es beruht. Probier es mit „Wie viel habe ich letzten Monat für Lebensmittel ausgegeben? Der Export liegt in Downloads.“',
        },
        {
          title: 'Dokumente erstellen und Ordner aufräumen.',
          body: 'Bitte um eine Word-, Excel- oder PowerPoint-Datei, und Ash erstellt sie und liest die gespeicherte Datei danach noch einmal, um sie mit deiner Anfrage abzugleichen. Beim Aufräumen eines Ordners sortiert Ash die Dateien nach Art, findet Duplikate anhand ihres Inhalts und zählt am Ende die Dateien, damit keine verloren geht. Ein Duplikat löscht Ash nur, wenn du darum bittest. Probier es mit „Sortiere die Rechnungen in meinem Downloads-Ordner in einen Ordner namens Rechnungen.“',
        },
        {
          title: 'Webrecherche mit Quellen.',
          body: 'Mit der Browser-App, die zusammen mit Ash installiert wird, entstehen aus einer Frage zwei bis fünf kleinere, und Ash liest für jede davon Webseiten. Ein Ergebnis bleibt nur dann im Bericht, wenn das Zitat dahinter auf einer Seite steht, die Ash gelesen hat, und jedes Ergebnis verlinkt auf diese Seite. Probier es mit „Recherchiere, wie gut Wärmepumpen in Altbauten mit Heizkörpern funktionieren.“',
        },
        {
          title: 'Ein lokaler Coding-Agent.',
          body: 'Gib Ash einen Repository-Ordner mit Lese- und Schreibzugriff und beschreibe dann die Änderung und wie sie sich prüfen lässt. Sieh dir die Änderungen in Diff an, kommentiere Zeilen für deine nächste Nachricht und führe deine eigenen Befehle in Terminal neben der Unterhaltung aus. Probier es mit „Finde, wo die Timeouts für Anfragen konfiguriert sind, verbessere die Fehlermeldung und zeig mir die geänderten Dateien.“',
        },
        {
          title: 'Eine Sandbox und Berechtigungsstufen nach deiner Wahl.',
          body: 'Befehle laufen in einer Sandbox, die sie auf die Ordner beschränkt, in denen Ash arbeitet. Bei Supervised, der Stufe einer neuen Installation, fragt Ash vor jedem Schritt außerhalb des Zugriffs, den du gewährt hast. Bei Auto wird dieser Schritt geprüft und abgelehnt, wenn er die Prüfung nicht besteht; bei Full access wird der Schritt ausgeführt.',
        },
      ],
      steps: {
        title: 'Von der Installation zur ersten Aufgabe.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale für Windows oder Linux herunter und folge den ersten Schritten. Lade ein empfohlenes Modell herunter, wenn die Einrichtung eines anbietet, oder später über die Modellauswahl.',
          },
          {
            title: 'Installiere Ash.',
            body: 'Wähle Marketplace in der App-Leiste, öffne Ash und wähle Install. Für die Webrecherche wird der Browser mit Ash installiert. Schalte ihn auf der Installationskarte ab, wenn du ihn nicht möchtest.',
          },
          {
            title: 'Gib Ash eine Aufgabe.',
            body: 'Wähle unten rechts im Eingabefeld ein Modell, gib eine Anfrage ein und drücke die Eingabetaste. Beginne mit einer Aufgabe, deren Ergebnis leicht zu prüfen ist, etwa „Hilf mir, drei Abendessen mit Reis, Spinat, Zitronen und Kichererbsen zu planen.“',
          },
        ],
      },
      faqNote: 'Häufige Fragen zu Ash und lokalen KI-Agenten.',
      faq: [
        {
          question: 'Gibt es einen kostenlosen KI-Agenten für Windows?',
          answer:
            'Ja. Ash ist kostenlos, wie Hearthscale und die anderen Apps von Hearthscale, und läuft unter Windows 10 und 11 und unter Linux. Du brauchst keinen Account, und der Early Access ist für alle kostenlos, auch für die berufliche Nutzung.',
        },
        {
          question: 'Welche Modelle kann Ash nutzen?',
          answer:
            'Jedes Chatmodell, das Tools verwenden kann: auf diesem Gerät, auf einem anderen Gerät mit Hearthscale Server, in Ollama oder LM Studio oder bei einem Cloud-Dienst, den du hinzufügst. In Explore im Server-Fenster zeigt ein Symbol an jedem Modell, ob es Tools verwenden kann. Bei einem Cloud-Dienst geht das, was du sendest, an diesen Dienst.',
        },
        {
          question: 'Was brauche ich für einen lokalen KI-Agenten?',
          answer:
            'Windows 10 oder 11 oder Linux auf einem 64-Bit-Gerät. Eine Grafikkarte ist optional; mit einer kommen Antworten schneller. Unter Windows braucht die Sandbox für Befehle Windows 11 24H2 mit dem Update vom August 2026 oder neuer. Bei einer älteren Version zeigt Settings → Permissions Not enforced, und Befehle laufen mit deinen eigenen Rechten.',
        },
        {
          question: 'Funktioniert Ash offline?',
          answer:
            'Ja, mit einem lokalen Modell. Fragen zu deinen Dateien, Zahlen, Dokumenten und Code funktionieren ohne Internetverbindung. Webrecherche braucht eine, ebenso Connectors zu Onlinediensten und Cloud-Modelle.',
        },
        {
          question: 'Kann Ash meine Maus oder andere Programme steuern?',
          answer:
            'Nein. Ash bewegt nicht die Maus und bedient keine Fenster anderer Programme. Ash arbeitet über Dateien, Befehle in der Sandbox und die Browser-App, in der Ash auf Webseiten klicken und tippen kann, in einem Tab, den du neben der Unterhaltung öffnen kannst.',
        },
        {
          question: 'Läuft Ash auf dem Mac?',
          answer:
            'Noch nicht. Hearthscale und Ash laufen unter Windows 10 und 11 und unter Linux, jeweils 64 Bit.',
        },
        {
          question: 'Kann Ash Aufgaben nach Zeitplan ausführen?',
          answer:
            'Ja, mit der kostenlosen App Schedules. Bitte in einer Unterhaltung darum, etwa „Liste jeden Freitag um 17:00 die offenen Aufgaben aus meinen Notizen im Ordner Dokumente auf“, oder lege die Aufgabe in Schedules an. Aufgaben laufen, solange Hearthscale läuft, auch bei geschlossenem Fenster.',
        },
        {
          question: 'Merkt sich Ash Dinge zwischen Unterhaltungen?',
          answer:
            'Ja, in einem Projekt. Ash hält dort Notizen zu deiner Arbeit fest und liest sie zu Beginn jeder Unterhaltung in diesem Projekt. Unter Settings → Memory kannst du die Notizen lesen, bearbeiten oder abschalten.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code und Codex mit lokalen Modellen.',
      lead: [
        'Nutze deinen Coding-Agenten mit einem Modell auf diesem oder einem anderen deiner Geräte.',
        'Kostenlos, mit einem einzigen Befehl, und deine eigene Einrichtung bleibt, wie sie ist.',
      ],
      points: [
        {
          title: 'Ein lokales Modell statt eines Cloud-Modells.',
          body: 'Claude Code und Codex senden ihre Anfragen an ein Modell auf deinem Hearthscale Server, nicht an Anthropic oder OpenAI. Deine Prompts, deine Dateien und die Antworten des Modells bleiben auf deinen Geräten. Das Tool sendet den Token der Modell-API, nicht deine Claude- oder ChatGPT-Anmeldung, deshalb gelten die Nutzungslimits deines Abos nicht.',
        },
        {
          title: 'Das Modell auf einem Gerät, das Tool auf einem anderen.',
          body: 'Lass das Modell auf einem Desktop mit einer starken Grafikkarte laufen und arbeite am Laptop. Das Tool liest und ändert Dateien und führt seine Befehle auf dem Gerät aus, an dem du arbeitest. Nur seine Anfragen an das Modell gehen an das andere Gerät, über die verschlüsselte Verbindung, die Hearthscale bereits zwischen deinen Geräten nutzt, ohne Portfreigabe. Das andere Gerät erhält keinen Zugriff auf deine Dateien, Befehle oder Zugangsdaten.',
        },
        {
          title: 'In Settings oder mit einem Befehl.',
          body: 'Wähle unter Settings → Model API auf der Karte von Claude Code oder Codex ein Modell, dann Open in a folder…, und wähle den Ordner deines Projekts aus. Dort öffnet sich deine Standard-Terminal-App, in der das Tool mit diesem Modell läuft. Im Terminal erreichst du dasselbe mit hearthscale launch claude und hearthscale launch codex.',
        },
        {
          title: 'Deine eigene Einrichtung bleibt, wie sie ist.',
          body: 'Hearthscale ändert keine Datei der beiden Tools und richtet nur das Tool ein, das es startet. Startest du claude oder codex direkt, behalten sie deine gewohnte Einrichtung und deinen Account.',
        },
        {
          title: 'Der Kontext des Modells, bei jedem Start.',
          body: 'Beim Start eines Tools übergibt Hearthscale ihm den Kontext des Modells: den Kontext, mit dem das Modell geladen ist, oder den, den der Server des Modells im freien Speicher einplant. Das Tool komprimiert dann eine lange Unterhaltung, bevor der Server sie ablehnen würde.',
        },
        {
          title: 'Für jedes Programm mit einer Basis-URL.',
          body: 'Die Modell-API unterstützt Chat Completions und die Responses API von OpenAI sowie die Messages API von Anthropic, unter http://127.0.0.1:7286 und mit einem Token. Jedes Programm, in dem du eine Basis-URL für die API von OpenAI oder Anthropic festlegen kannst, kann darüber deine Modelle nutzen, solange Hearthscale läuft.',
        },
      ],
      steps: {
        title: 'Von der Installation zur ersten Aufgabe.',
        items: [
          {
            title: 'Installiere Hearthscale und ein Modell.',
            body: 'Lade Hearthscale für Windows oder Linux herunter und folge den ersten Schritten. Lade dann ein Chatmodell herunter, das Tools verwenden kann: In Explore im Server-Fenster zeigt ein Symbol an einem Ergebnis, dass das Modell Tools verwenden kann.',
          },
          {
            title: 'Installiere Claude Code oder Codex.',
            body: 'Installiere die Tools nach der Anleitung ihres Herstellers. Hearthscale findet sie über ihren Befehl, claude oder codex. Öffne nach der Installation eines Tools ein neues Terminal.',
          },
          {
            title: 'Starte das Tool in deinem Projekt.',
            body: 'Öffne Settings → Model API und schalte Let programs on this device use your models ein. Wähle auf der Karte des Tools ein Modell, dann Open in a folder…, und wähle den Ordner deines Projekts aus. Oder führe in diesem Ordner hearthscale launch claude aus.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zu Claude Code, Codex und lokalen Modellen.',
      faq: [
        {
          question: 'Kann Claude Code ein lokales LLM nutzen?',
          answer:
            'Ja. Hearthscale Server unterstützt die Messages API von Anthropic, die Claude Code nutzt. Schalte die Modell-API unter Settings → Model API ein und starte Claude Code von dieser Seite aus oder mit hearthscale launch claude. Die Anfragen gehen dann an das Modell, das du wählst.',
        },
        {
          question: 'Kann ich Claude Code mit einem lokalen Modell kostenlos nutzen?',
          answer:
            'Hearthscale, Hearthscale Server und die Modell-API sind kostenlos, und ein lokales Modell kostet nichts pro Anfrage. Claude Code sendet den Token der Modell-API, nicht deine Claude-Anmeldung, deshalb gelten die Nutzungslimits deines Abos nicht.',
        },
        {
          question: 'Welches lokale Modell sollte ich mit Claude Code nutzen?',
          answer:
            'Ein Chatmodell, das Tools verwenden kann, mit einem Kontext von etwa 64.000 Tokens oder mehr. Claude Code und Codex arbeiten mit Tool-Aufrufen und senden mit jeder Anfrage lange Anweisungen. Ein kleineres Modell oder eine kleinere Quantisierung davon lässt auf derselben Grafikkarte Platz für einen längeren Kontext.',
        },
        {
          question: 'Kann ich ein Modell auf einem anderen Gerät nutzen?',
          answer:
            'Ja. Die Modell-API stellt die Chatmodelle jedes Hearthscale Servers bereit, den dieses Gerät nutzt: die Server in deinem Account und die Server, die du hinzugefügt hast und die dieses Gerät zugelassen haben. Die ID eines Modells auf einem anderen Gerät enthält den Namen des anderen Geräts, etwa qwen3.6-35b-a3b@desk. Das andere Gerät muss eingeschaltet sein, und sein Server muss laufen.',
        },
        {
          question: 'Funktioniert Codex auch mit lokalen Modellen?',
          answer:
            'Ja. Codex nutzt die Responses API der Modell-API, über einen Provider namens hearthscale, den hearthscale launch codex als --config-Optionen übergibt. Die Optionen gelten nur für diesen Start; startest du codex direkt, gilt deine gewohnte Konfiguration.',
        },
        {
          question: 'Sendet Claude Code trotzdem etwas an Anthropic?',
          answer:
            'Deine Prompts, deine Dateien und die Antworten des Modells gehen nur an deine Server. Claude Code stellt aber weiterhin einige eigene Anfragen, etwa für Nutzungsmetriken und die Suche nach Updates. Die vollständige Anleitung zeigt die zwei Einstellungen, mit denen du sie abschaltest.',
        },
        {
          question: 'Gelten die Berechtigungsabfragen von Claude Code weiterhin?',
          answer:
            'Ja. Claude Code und Codex laufen als deine eigenen Programme, außerhalb der Sandbox und der Berechtigungsstufen von Hearthscale, und es gelten ihre eigenen Berechtigungsabfragen.',
        },
        {
          question: 'Funktioniert das auch auf dem Mac?',
          answer:
            'Noch nicht. Hearthscale läuft unter Windows 10 und 11 und unter Linux, jeweils 64 Bit.',
        },
      ],
    },
    dictation: {
      h1: 'Diktiersoftware, die offline funktioniert.',
      lead: [
        'Halte eine Taste gedrückt und sprich, und der Text erscheint dort, wo du tippst.',
        'Sprache zu Text, kostenlos für Windows und Linux, auf deinem eigenen Gerät.',
      ],
      points: [
        {
          title: 'Sprache zu Text in jedem Programm.',
          body: 'Halte in einem Dokument, einer E-Mail, einem Chat oder einem Terminal Strg+Umschalt+Leertaste gedrückt und sprich. Lass los, und der Text erscheint dort, wo du getippt hast. Unterstützt das Spracherkennungsmodell Streaming, erscheinen die Wörter schon, während du sprichst. Andere Tasten wählst du in Settings, auch eine einzelne Taste wie die rechte Strg-Taste.',
        },
        {
          title: 'Spracherkennung offline.',
          body: 'Hearthscale Server führt das Spracherkennungsmodell auf deinem eigenen Gerät aus, deshalb kannst du ohne Internetverbindung diktieren. Der Ton bleibt im Arbeitsspeicher, bis der nächste Text erscheint. Ein Cloud-Modell wird nur genutzt, wenn du eines für Dictation wählst.',
        },
        {
          title: 'Sauberer Text statt Rohtranskript.',
          body: 'Clean up entfernt Füllwörter und Fehlstarts, behält deine letzte Korrektur bei und korrigiert die Zeichensetzung, mit einem Chatmodell auf deinem Gerät. Der Stil passt zu dem Programm, in dem du schreibst: einem Chat, einer E-Mail oder einem Coding-Tool. Ohne Chatmodell werden Laute wie „äh“ und „ähm“ trotzdem entfernt.',
        },
        {
          title: 'Deine Namen und Begriffe, richtig geschrieben.',
          body: 'Füge die Namen und Begriffe, die du sagst, dem Wörterbuch hinzu. Für ein Wort, das immer wieder falsch herauskommt, schreib eine Zeile wie „Parakeet = para keet“. Mit einem Spracherkennungsmodell, das Übersetzung unterstützt, liefert Translate to English englischen Text aus jeder Sprache.',
        },
        {
          title: 'Wähle dein Modell für die Spracherkennung.',
          body: 'Wähle deine Sprachen, und die Liste zeigt die passenden Spracherkennungsmodelle, etwa Whisper und Parakeet. Jede Zeile zeigt eine Note von A bis F für die Fehlerquote und wie lange 30 Sekunden Sprache auf Referenzhardware gedauert haben. Get more models öffnet Hearthscale Server mit den Spracherkennungsmodellen für deine Sprachen.',
        },
        {
          title: 'Diktieren unter Linux.',
          body: 'Dictation funktioniert unter X11 und Wayland. Beim ersten Mal gibst du dein Passwort ein, damit Hearthscale Zugriff auf die Tastatur erhält. Der Text wird über die Zwischenablage eingefügt, die kurz danach wiederhergestellt wird. In einem Terminal eignet sich die rechte Strg-Taste oder eine Maustaste gut zum Diktieren, weil sie dort keine Zeichen eingibt.',
        },
      ],
      steps: {
        title: 'In drei Schritten zum ersten Diktat.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale für Windows 10 oder 11 oder für Linux herunter. Hearthscale ist kostenlos, braucht keinen Account und enthält Hearthscale Server, der das Spracherkennungsmodell ausführt.',
          },
          {
            title: 'Installiere Dictation.',
            body: 'Öffne in Hearthscale den Marketplace, wähle Dictation und dann Install. Dictation ist kostenlos, und es gibt kein Fenster zu öffnen: Die Tasten funktionieren in jedem Programm.',
          },
          {
            title: 'Lade ein Modell herunter und sprich.',
            body: 'Lade das Spracherkennungsmodell herunter, das die Einführung für deine Sprache anbietet, und bei Bedarf ein Chatmodell für Clean up. Halte dann Strg+Umschalt+Leertaste gedrückt, sprich und lass los.',
          },
        ],
      },
      compare: {
        title: 'Dictation im Vergleich.',
        note: 'Laut den Websites der jeweiligen Anbieter, geprüft am 16. November 2026. Die Spracheingabe ist in Windows enthalten, Wispr Flow läuft auch auf dem Mac und auf Smartphones, und mit Dragon kannst du das Gerät auch per Sprache steuern.',
        columns: ['Dictation', 'Windows-Spracheingabe', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'Wo Sprache zu Text wird',
            cells: [
              'Auf deinem Gerät',
              'Im Onlinedienst von Microsoft',
              'In der Cloud von Wispr',
              'Auf dem Gerät',
            ],
          },
          {
            label: 'Ohne Internetverbindung',
            cells: [
              'Funktioniert',
              'Funktioniert nicht',
              'Funktioniert nicht',
              'Funktioniert nach der Aktivierung',
            ],
          },
          {
            label: 'Systeme',
            cells: ['Windows und Linux', 'Windows', 'Mac, Windows, iPhone und Android', 'Windows'],
          },
          {
            label: 'Preis',
            cells: [
              'Kostenlos',
              'In Windows enthalten',
              'Kostenlos mit Wortlimit pro Woche oder 15 USD im Monat',
              'Kostenpflichtige Lizenz',
            ],
          },
          {
            label: 'Sprachbefehle',
            cells: [
              'Nein',
              'Bearbeiten, etwa „Lösch das“',
              'Markierten Text umschreiben, mit Pro',
              'Befehle und Makros für jedes Programm',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: Spracheingabe statt Tippen am PC',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: Preise', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: Datenkontrolle', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: Command Mode verwenden',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: Datenblatt Dragon Professional v16',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Häufige Fragen zum Diktieren.',
      faq: [
        {
          question: 'Gibt es kostenlose Diktiersoftware für Windows?',
          answer:
            'Ja. Dictation ist kostenlos, ebenso Hearthscale, ohne Account. Beide laufen unter Windows 10 und 11 und unter Linux, jeweils 64 Bit.',
        },
        {
          question: 'Funktioniert die Spracherkennung unter Windows 11 offline?',
          answer:
            'Mit Dictation schon: Sobald das Spracherkennungsmodell heruntergeladen ist, kannst du die Internetverbindung trennen. Die Windows-Spracheingabe, die du mit Windows-Taste+H startest, braucht eine Verbindung, weil sie die Online-Spracherkennung von Microsoft nutzt.',
        },
        {
          question: 'Wie wandle ich auf meinem Gerät Sprache in Text um?',
          answer:
            'Halte Strg+Umschalt+Leertaste überall gedrückt, wo du tippen kannst, vom Textverarbeitungsprogramm bis zum Browser oder Terminal, dann sprich und lass los. Ein Passwortfeld wird nie gelesen, und Wörter, die du hineinsprichst, landen nicht in History.',
        },
        {
          question: 'In welchen Sprachen kann ich diktieren?',
          answer:
            'In den Sprachen des Spracherkennungsmodells, das du wählst. Wähle deine Sprachen unter Models in Settings → Apps → Dictation, und die Liste zeigt die passenden Modelle. Die Hearthscale-App selbst ist auf Englisch.',
        },
        {
          question: 'Brauche ich für Spracherkennung eine Grafikkarte?',
          answer:
            'Nein. Hearthscale Server führt Whisper-Modelle auf dem Prozessor aus. Mit einer Grafikkarte geht Clean up mit einem Chatmodell schneller.',
        },
        {
          question: 'Funktioniert Diktieren unter Wayland?',
          answer:
            'Ja. Die Tasten funktionieren unter X11 und Wayland gleich. Unter Wayland ist das Programm im Vordergrund nicht bekannt, deshalb wird der Stil des Texts nicht an das Programm angepasst.',
        },
        {
          question: 'Wo wird mein Diktatverlauf gespeichert?',
          answer:
            'Auf deinem Gerät. History speichert jedes Diktat, damit du es erneut kopieren kannst, und öffnet sich über Settings oder das Symbol im Infobereich. Schalte Keep history ab, und der Verlauf wird gelöscht.',
        },
        {
          question: 'Gibt es eine Mac-Version?',
          answer:
            'Noch nicht. Hearthscale gibt es für Windows 10 und 11 und für Linux, jeweils 64 Bit.',
        },
      ],
    },
    meetingNotes: {
      h1: 'KI-Notizen für Meetings, ohne Bot im Call.',
      lead: [
        'Jedes Wort, während es gesprochen wird, und klare Notizen, sobald das Meeting endet.',
        'Auf deinem eigenen Gerät, für Windows und Linux. Kostenlos, ohne Account.',
      ],
      points: [
        {
          title: 'Ein KI-Notizassistent ohne Bot.',
          body: 'Beide Seiten eines Calls werden über dein Mikrofon und den Ton erfasst, den dein Gerät abspielt. Nichts tritt dem Meeting bei, deshalb funktioniert jedes Programm für Anrufe, ebenso ein Meeting in einem Raum. Sobald ein Programm für Anrufe dein Mikrofon nutzt, wirst du gefragt, ob du Notizen machen möchtest.',
        },
        {
          title: 'Notizen in der Form deines Meetings.',
          body: 'Schreib unter My notes kurze Punkte, während gesprochen wird, und wähle dann Stop. Aus deinen Punkten und dem Transkript werden Notizen unter den Abschnitten eines Meeting-Typs, etwa eines Einzelgesprächs oder eines Verkaufsgesprächs. Deine eigenen Worte bleiben, wie du sie geschrieben hast, und die Zeitangabe hinter jeder ergänzten Zeile öffnet die passende Stelle im Transkript.',
        },
        {
          title: 'Ein Live-Transkript mit Namen.',
          body: 'Jede Zeile erscheint, während gesprochen wird, und zeigt, wer sie wann gesagt hat. Gib einer Stimme einmal einen Namen, und alle ihre Zeilen übernehmen ihn. Zum Unterscheiden der Stimmen braucht es ein Sprechermodell, auch Diarisierungsmodell genannt, das optional ist.',
        },
        {
          title: 'Fragen zu einem Meeting oder zu allen.',
          body: 'Ask beantwortet Fragen zu einem Meeting oder, von der Startseite aus, zu allen Meetings. Speichere Anfragen, die du oft stellst, etwa eine Follow-up-Mail oder die nächsten Schritte, und tippe /, um eine davon zu nutzen. Search findet Meetings nach Titel, Notizen oder Transkript.',
        },
        {
          title: 'Eine Meeting-Aufnahme transkribieren.',
          body: 'Du hast schon eine Aufnahme? Wähle Transcribe a recording und dann die Audiodatei. Daraus wird ein Meeting wie jedes andere, mit Transkript und Notizen.',
        },
        {
          title: 'Lokale Meeting-Transkription, auch offline.',
          body: 'Mit den Transkriptions- und Chatmodellen auf deinem Gerät brauchen Transkript und Notizen keine Internetverbindung. Der Ton wird nicht gespeichert: Jedes Meeting ist ein Ordner mit Textdateien (Markdown) auf deinem Gerät. Nichts verlässt es, außer du wählst ein Cloud-Modell.',
        },
      ],
      steps: {
        title: 'In drei Schritten zu deinen ersten Notizen.',
        items: [
          {
            title: 'Lade Hearthscale.',
            body: 'Hearthscale ist kostenlos für Windows 10 und 11 und für Linux, ohne Account. Hearthscale Server wird mit installiert und führt die Modelle aus.',
          },
          {
            title: 'Füge Meeting notes hinzu.',
            body: 'Installiere Meeting notes aus dem Marketplace. Die Einführung bietet ein Transkriptionsmodell und ein Chatmodell an, die für dein Gerät empfohlen sind: Lade beide herunter.',
          },
          {
            title: 'Nimm ein Meeting auf.',
            body: 'Öffne Meeting notes über die App-Leiste und wähle Record. Wähle Stop, wenn das Meeting endet, und deine Notizen erscheinen.',
          },
        ],
      },
      compare: {
        title: 'Meeting notes im Vergleich.',
        note: 'Laut den Websites der jeweiligen Anbieter, geprüft am 16. November 2026. Otter, Granola und Fireflies laufen auch auf dem Mac und auf Smartphones, und ein Team kann dort Notizen teilen.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Aufnahme ohne Bot im Call',
            cells: ['Ja', 'Ja, in der Desktop-App', 'Ja', 'Ja, in der Desktop-App'],
          },
          {
            label: 'Wo Sprache zu Text wird',
            cells: ['Auf deinem Gerät', 'In der Cloud', 'In der Cloud', 'In der Cloud'],
          },
          {
            label: 'Ohne Internetverbindung',
            cells: [
              'Funktioniert',
              'Nimmt auf und transkribiert, sobald online',
              'Transkription braucht eine Verbindung',
              'Transkription braucht eine Verbindung',
            ],
          },
          {
            label: 'Systeme',
            cells: [
              'Windows und Linux',
              'Mac, Windows, iPhone, Android und Chrome',
              'Mac, Windows, iPhone und Android',
              'Mac, Windows, iPhone, Android und Chrome',
            ],
          },
          {
            label: 'Kostenloser Plan',
            cells: [
              'Kostenlos, ohne Minutenlimit',
              '300 Minuten im Monat, 30 Minuten pro Meeting',
              'Notizen älter als 30 Tage brauchen einen bezahlten Plan',
              'Begrenzte KI-Zusammenfassungen, 400 Minuten Speicher',
            ],
          },
          { label: 'Account', cells: ['Nicht nötig', 'Nötig', 'Nötig', 'Nötig'] },
        ],
        sources: [
          { label: 'Otter: Preise', url: 'https://otter.ai/pricing' },
          { label: 'Otter: Startseite', url: 'https://otter.ai/' },
          { label: 'Otter: Desktop-App', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter-Hilfe: Offline aufnehmen',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: Startseite', url: 'https://www.granola.ai/' },
          { label: 'Granola: Preise', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: Sicherheit', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: Preise', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: Desktop-App', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: Start der Desktop-App',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies-Anleitung: Dateien in der Mobile-App hochladen',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Häufige Fragen zu KI-Meeting-Notizen.',
      faq: [
        {
          question: 'Tritt meinem Meeting ein Bot bei?',
          answer:
            'Nein. Nichts tritt dem Call bei, deshalb sehen die anderen weder einen Bot noch einen zusätzlichen Teilnehmer. Dein eigenes Gerät nimmt das Meeting auf.',
        },
        {
          question: 'Funktioniert das mit Zoom, Microsoft Teams und Google Meet?',
          answer:
            'Ja, und mit Webex, Zoho Meeting, Jitsi Meet, Slack-Huddles, Discord, WhatsApp und jedem anderen Programm für Anrufe, im Browser oder als App. Der Ton kommt von deinem eigenen Gerät, nicht vom Dienst des Anrufs.',
        },
        {
          question: 'Funktioniert das auch bei Präsenzmeetings, Vorlesungen und Telefonaten?',
          answer:
            'Ja. In einem Raum nimmt das Mikrofon deines Geräts alle auf, die in seiner Nähe sprechen, deshalb funktioniert ein Meeting vor Ort oder eine Vorlesung wie ein Call. Ein Telefonat wird vollständig erfasst, wenn du es mit einem Programm für Anrufe auf deinem Gerät führst. Bei einem Anruf auf einem separaten Telefon wird nur aufgenommen, was das Mikrofon deines Geräts hört.',
        },
        {
          question: 'Brauche ich eine Einwilligung, um ein Meeting aufzunehmen?',
          answer:
            'Frag immer. Sag allen, dass du Notizen aus einer Aufnahme machst, und hol ihre Einwilligung ein, bevor du Record wählst. Weil kein Bot dem Call beitritt, sehen die anderen kein Zeichen der Aufnahme. Die Regeln für Aufnahmen sind von Land zu Land verschieden.',
        },
        {
          question: 'Kann ich Meeting notes für Gespräche mit Patienten oder Klienten nutzen?',
          answer:
            'Mit den Modellen auf deinem Gerät bleiben Ton, Transkript und Notizen darauf, und der Ton wird nicht gespeichert. Mit einem Modell auf einem anderen deiner Geräte geht das, was dieses Modell braucht, über eine verschlüsselte Verbindung dorthin. Mit einem Cloud-Modell geht es an den Anbieter. Nutzungsdaten enthalten nie deine Unterhaltungen oder Dateien, und du kannst sie unter Settings → Privacy abschalten.',
        },
        {
          question: 'Gibt es einen kostenlosen KI-Notizassistenten ohne Limit?',
          answer:
            'Meeting notes ist kostenlos und braucht keinen Account. Es werden keine Minuten gezählt, und es gibt keine Obergrenze für Meetings, weil die Arbeit auf deinem eigenen Gerät stattfindet.',
        },
        {
          question: 'Welche Sprachen lassen sich transkribieren?',
          answer:
            'Die des Transkriptionsmodells, das du wählst. Wähle unter Settings → Apps → Meeting notes bei Models deine Sprachen und dann ein Modell dafür. Die Menüs von Hearthscale sind auf Englisch.',
        },
        {
          question: 'Was brauche ich dafür?',
          answer:
            'Windows 10 oder 11 oder Linux auf einem 64-Bit-Gerät. Die Einführung bietet die für dein Gerät empfohlenen Modelle an. Notizen von einem Chatmodell unter etwa 4 Milliarden Parametern, einem Maß für die Größe eines Modells, wiederholen oft das Transkript. Wähle also ein größeres, wenn dein Gerät es ausführen kann.',
        },
        {
          question: 'Gibt es eine Version für den Mac?',
          answer:
            'Noch nicht. Hearthscale und Meeting notes laufen unter Windows 10 und 11 und unter Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Bilder mit lokaler KI erstellen und bearbeiten.',
      lead: [
        'Beschreibe, was du sehen willst, und das Bild entsteht auf deinem eigenen Gerät.',
        'Kostenlos für Windows und Linux, ohne Credits und ohne Account.',
      ],
      points: [
        {
          title: 'Bilder aus wenigen Worten.',
          body: 'Beschreibe das Bild und wähle Make. Wähle Format und Größe und füge bei Bedarf einen Stil wie Photo, Watercolour oder Pixel art hinzu. Variiere ein Bild dann leicht oder stark, oder erstelle weitere ähnliche Bilder.',
        },
        {
          title: 'Fotos mit Worten bearbeiten.',
          body: 'Öffne ein eigenes Foto oder ein Bild, das du erstellt hast, und sag, was sich ändern soll, etwa die Jahreszeit oder das Licht. Um einen Teil zu ändern, markiere ihn mit dem Pinsel oder einem Rahmen und sag, was dorthin soll; alles außerhalb der Markierungen bleibt, wie es war. Mit einem Modell für die Bildbearbeitung, etwa Qwen-Image-Edit oder FLUX.1 Kontext, entfernt ein Klick den gesamten Text oder den Hintergrund. Du kannst ein Bild auch über seine Ränder hinaus erweitern oder zu einer größeren, schärferen Kopie hochskalieren.',
        },
        {
          title: 'Stable Diffusion und FLUX lokal ausführen.',
          body: 'Hearthscale Server führt unter anderem die Bildmodellfamilien Stable Diffusion, FLUX, Qwen-Image und Z-Image aus, mit Modellen wie FLUX 3 Image Klein und Qwen-Image 2.1. Wähle ein Modell in der Auswahl unter dem Prompt, oder durchsuche vom Server aus Hugging Face, die Website, auf der offene Modelle geteilt werden. Vergleiche zwei bis vier Modelle nebeneinander mit denselben Worten und wähle das, das dir am besten gefällt.',
        },
        {
          title: 'Ein KI-Bildgenerator, der offline funktioniert.',
          body: 'Nach den ersten Downloads braucht Image studio keine Internetverbindung. Deine Worte und Bilder gehen nur an deine eigenen Hearthscale Server, nie an einen Cloud-Dienst, und die Bilder bleiben im eigenen Ordner von Image studio.',
        },
        {
          title: 'Sieh, was auf deinem Gerät läuft.',
          body: 'Ein Modell, das zu groß für dein Gerät ist, wird nie empfohlen. Bevor du im Server eine Datei herunterlädst, zeigt eine Markierung darunter, ob deine Grafikkarte das ganze Modell oder einen Teil davon aufnehmen kann oder ob die Datei wahrscheinlich zu groß für dein Gerät ist.',
        },
        {
          title: 'Nutze die Grafikkarte eines anderen Geräts.',
          body: 'Bilder entstehen auf diesem Gerät oder auf einem Hearthscale Server, den du mit ihm gekoppelt hast. Kopple einen Laptop mit dem Server auf deinem Desktop und erstelle auf dem Laptop Bilder mit der Grafikkarte des Desktops. Die Verbindung zwischen ihnen ist Ende-zu-Ende-verschlüsselt.',
        },
      ],
      steps: {
        title: 'In drei Schritten zum ersten Bild.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale für Windows 10 oder 11 oder für 64-Bit-Linux herunter und öffne es. Hearthscale Server ist enthalten und installiert die Programme, die Bildmodelle ausführen, du musst also nichts einrichten. Der erste Start braucht eine Internetverbindung.',
          },
          {
            title: 'Installiere Image studio.',
            body: 'Öffne Image studio im Marketplace und wähle Install. Image studio ist kostenlos und braucht keinen Account.',
          },
          {
            title: 'Lade ein Modell herunter und wähle Make.',
            body: 'Wenn du Image studio zum ersten Mal öffnest, lade das für dein Gerät empfohlene Bildmodell herunter. Schreib dann, was du sehen willst, und wähle Make.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zum Erstellen von Bildern mit lokaler KI.',
      faq: [
        {
          question: 'Ist dieser KI-Bildgenerator kostenlos?',
          answer:
            'Ja. Hearthscale und Image studio sind kostenlos und brauchen keinen Account. Die Bilder entstehen auf deinem eigenen Gerät, deshalb gibt es keine Credits zu kaufen und keine Grenze dafür, wie viele du erstellst.',
        },
        {
          question: 'Kann ich KI-Bilder offline erstellen?',
          answer:
            'Ja. Eine Internetverbindung brauchst du nur, um Hearthscale und Image studio zu installieren und Modelle herunterzuladen. Danach kannst du die Verbindung trennen: Bilder erstellen und bearbeiten funktioniert weiter.',
        },
        {
          question: 'Brauche ich eine Grafikkarte (GPU)?',
          answer:
            'Nein, aber mit einer geht es schneller. Ohne Grafikkarte entstehen die Bilder auf dem Prozessor. Unter Windows mit einer NVIDIA-Grafikkarte installiert der Server im Hintergrund einen schnelleren Build für diese Karte.',
        },
        {
          question: 'Welche Bildmodelle kann ich nutzen?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL und 3, FLUX.1, FLUX.1 Kontext und FLUX.2, Qwen-Image und Qwen-Image-Edit, Z-Image Turbo sowie die anderen Modellfamilien von stable-diffusion.cpp, dem Programm in Hearthscale Server, das Bildmodelle ausführt. Der Server findet die zusätzlichen Dateien, die ein Modell braucht, etwa einen Text-Encoder, und lädt sie mit herunter.',
        },
        {
          question: 'Wie installiere ich Stable Diffusion lokal unter Windows?',
          answer:
            'Installiere Hearthscale und Image studio. Wähle dann in der Modellauswahl von Image studio Get more models und lade im Server ein Stable-Diffusion-Modell von Hugging Face herunter. Hearthscale Server installiert das Programm, das es ausführt, du musst also nichts von Hand installieren und keinen Node-Graphen bauen. Wähle die .safetensors- oder GGUF-Datei des Modells, denn eine .ckpt-Datei kann nicht gelesen werden.',
        },
        {
          question: 'Darf ich die Bilder kommerziell nutzen?',
          answer:
            'Das hängt von der Lizenz des Modells ab, mit dem du das Bild erstellt hast. Manche Lizenzen erlauben die kommerzielle Nutzung, andere schränken sie ein. Wo die Lizenz eines Modells die kommerzielle Nutzung einschränkt, nennt ein Hinweis in der Modellauswahl diese Lizenz. Lies die Lizenz auf der Hugging-Face-Seite des Modells, bevor du ein Bild verkaufst oder veröffentlichst.',
        },
        {
          question: 'Funktioniert das unter Linux oder auf dem Mac?',
          answer:
            'Unter Linux ja, auf dem Mac noch nicht. Hearthscale läuft unter Windows 10 und 11 und unter 64-Bit-Linux, und Image studio funktioniert auf beiden, außer im Build für Windows on Arm, in dem Bild, Musik und Video deaktiviert sind.',
        },
      ],
    },
    imageEditor: {
      h1: 'Fotos mit KI bearbeiten, auf deinem eigenen Gerät.',
      lead: [
        'Sag, was sich ändern soll, oder markiere einen Teil und sag, was dorthin soll.',
        'Kostenlos für Windows und Linux, ohne Credits und ohne Account.',
      ],
      points: [
        {
          title: 'Fotos mit Worten bearbeiten.',
          body: 'Öffne ein eigenes Foto oder ein Bild, das du erstellt hast, und schreib, was sich ändern soll, etwa „eine stürmische Nacht mit hohen Wellen“. Das geänderte Bild kommt neben dem Original in deine Bibliothek. Wähle Before and after und schieb eine Linie über das Bild, um beide zu vergleichen.',
        },
        {
          title: 'Ändere einen Teil und behalte den Rest.',
          body: 'Markiere einen Teil mit dem Pinsel oder einem Rahmen, in bis zu vier Farben, und sag für jede Farbe, was dorthin soll. Mit einem Klick werden die Bereiche nacheinander geändert, und jeder Pixel außerhalb der Markierungen bleibt, wie er war. Soft edge lässt die Änderung weich ins Bild übergehen, und Invert markiert alles, was du nicht markiert hast.',
        },
        {
          title: 'Objekte, Text und Hintergrund entfernen.',
          body: 'Um etwas zu entfernen, etwa einen Fremden am Strand, markiere es und schreib nichts dazu. Mit einem Modell für die Bildbearbeitung entfernt ein Klick den gesamten Text, die Oberfläche eines Spiels oder einer App oder den Hintergrund, sodass das Hauptmotiv auf reinem Weiß steht.',
        },
        {
          title: 'Füge etwas aus einem anderen Foto ein.',
          body: 'Mit einem Modell für die Bildbearbeitung kannst du Bilder hinzufügen, auf die sich deine Worte beziehen: das Foto eines Hemds für eine markierte Person oder einer Lampe für eine leere Ecke. Füge sie dem ganzen Bild oder einem markierten Bereich hinzu.',
        },
        {
          title: 'Fotos erweitern und hochskalieren.',
          body: 'Erweitere ein Bild an den Seiten, die du wählst, über seine Ränder hinaus, und mach so aus einem Hochformat ein breites Hintergrundbild. Enlarge erstellt eine größere, schärfere Kopie mit einem Upscale-Modell wie Real-ESRGAN. Hast du noch keines, lade das für dein Gerät empfohlene herunter.',
        },
        {
          title: 'Wähle ein Modell für die Bildbearbeitung.',
          body: 'Modelle wie FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit und Qwen-Image 2.1 sind für die Bildbearbeitung gemacht. Wähle eines in der Auswahl unter dem Prompt, oder finde weitere auf Hugging Face, der Website, auf der offene Modelle geteilt werden. Auf einem Laptop kannst du die Grafikkarte eines anderen Geräts nutzen, das du mit ihm gekoppelt hast.',
        },
        {
          title: 'Eine KI-Bildbearbeitung, die offline funktioniert.',
          body: 'Nach den ersten Downloads braucht Image studio keine Internetverbindung. Deine Fotos und Worte gehen nur an deine eigenen Hearthscale Server, nie an einen Cloud-Dienst, deshalb gibt es keine Warteschlange und kein Tageslimit.',
        },
      ],
      steps: {
        title: 'In drei Schritten zum ersten bearbeiteten Foto.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale für Windows 10 oder 11 oder für 64-Bit-Linux herunter und öffne es. Hearthscale Server ist enthalten und installiert die Programme, die Bildmodelle ausführen, du musst also nichts einrichten. Der erste Start braucht eine Internetverbindung.',
          },
          {
            title: 'Installiere Image studio und ein Modell.',
            body: 'Öffne Image studio im Marketplace und wähle Install. Wähle dann in der Modellauswahl Get more models und lade ein Modell für die Bildbearbeitung herunter, etwa FLUX.2 klein 4B.',
          },
          {
            title: 'Öffne ein Foto und sag, was sich ändern soll.',
            body: 'Wähle Open a picture neben dem Prompt. Schreib, was sich ändern soll, etwa „Entferne das Fahrrad an der Wand“, und wähle Change the picture. Mit Save as… speicherst du das Ergebnis, wo du willst.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zur Bildbearbeitung mit lokaler KI.',
      faq: [
        {
          question: 'Ist diese KI-Bildbearbeitung kostenlos?',
          answer:
            'Ja. Hearthscale und Image studio sind kostenlos und brauchen keinen Account. Fotos werden auf deinem eigenen Gerät bearbeitet, deshalb gibt es keine Credits zu kaufen und keine Grenze dafür, wie viel du änderst.',
        },
        {
          question: 'Kann ich Bilder mit KI offline bearbeiten?',
          answer:
            'Ja. Eine Internetverbindung brauchst du nur, um Hearthscale und Image studio zu installieren und Modelle herunterzuladen. Danach kannst du die Verbindung trennen: Die Bearbeitung funktioniert weiter.',
        },
        {
          question: 'Werden meine Fotos hochgeladen?',
          answer:
            'Nein. Ein Foto geht nur an Hearthscale Server auf deinem eigenen Gerät oder, über eine Ende-zu-Ende-verschlüsselte Verbindung, an den Server eines anderen Geräts, das du mit ihm gekoppelt hast. Image studio behält eine Kopie im eigenen Ordner, und das geöffnete Foto bleibt unverändert.',
        },
        {
          question: 'Wie entferne ich eine Person oder ein Objekt aus einem Foto?',
          answer:
            'Öffne das Foto in Image studio und übermale die Person oder das Objekt mit dem Pinsel, oder zieh einen Rahmen darum. Schreib für diesen Bereich nichts und wähle Remove 1 area.',
        },
        {
          question: 'Wie entferne ich den Hintergrund eines Fotos?',
          answer:
            'Öffne das Foto, wähle ein Modell für die Bildbearbeitung wie FLUX.2 klein und dann Remove the background. Das Hauptmotiv bleibt, auf einem rein weißen, nicht auf einem transparenten Hintergrund.',
        },
        {
          question:
            'Gibt es eine kostenlose, lokale Alternative zum generativen Füllen in Photoshop?',
          answer:
            'Ja. Markiere in Image studio einen Teil eines Fotos und sag, was dorthin soll: Nur dieser Teil ändert sich, auf deinem eigenen Gerät. Image studio ist kostenlos, und der Code der App ist Open Source unter der MIT-Lizenz. Bilder werden mit KI-Modellen geändert; Ebenen und Farbwerkzeuge wie in einem vollwertigen Bildbearbeitungsprogramm gibt es nicht.',
        },
        {
          question: 'Welche Bilddateien kann ich öffnen?',
          answer:
            'PNG, JPEG und WebP. Ein Foto wird als Kopie mit höchstens etwa einem Megapixel geöffnet, zum Beispiel 1024 × 1024, der Größe, für die Bildmodelle gemacht sind, und jedes Bild wird als PNG-Datei gespeichert. Mit Enlarge machst du es größer.',
        },
        {
          question: 'Brauche ich eine Grafikkarte (GPU)?',
          answer:
            'Nein, aber mit einer geht es schneller. Ohne Grafikkarte entstehen die Bilder auf dem Prozessor. Unter Windows mit einer NVIDIA-Grafikkarte installiert der Server im Hintergrund einen schnelleren Build für diese Karte.',
        },
        {
          question: 'Funktioniert das unter Linux oder auf dem Mac?',
          answer:
            'Unter Linux ja, auf dem Mac noch nicht. Hearthscale läuft unter Windows 10 und 11 und unter 64-Bit-Linux, und Image studio funktioniert auf beiden, außer im Build für Windows on Arm, in dem Bild, Musik und Video deaktiviert sind.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Musik mit KI erstellen, auf deinem eigenen Gerät.',
      lead: [
        'Beschreibe einen Song in wenigen Worten und gestalte ihn dann auf Spuren in Music studio.',
        'Kostenlos und offline, ohne Account.',
      ],
      points: [
        {
          title: 'Ein kostenloser KI-Song-Generator.',
          body: 'Beschreibe einen Song, wähle einen Stil und dann Make. Von jedem neuen Stück kann es bis zu vier Takes geben: Hör dir jeden an und behalte den, der dir gefällt. Für einen Song mit Gesang schreibst du den Text nach Abschnitten, oder du wählst Write lyrics für einen Entwurf von deinem Chatmodell.',
        },
        {
          title: 'Ändere jeden Teil eines Songs.',
          body: 'Ändere den Stil eines Clips, erzeuge einige seiner Takte neu, verlängere ihn oder füge ein Instrument hinzu. Musikmodelle unterscheiden sich darin, was sie können, und es erscheint nur, was das gewählte Modell kann. Mit einem Chatmodell kannst du neben der Zeitleiste auch eintippen, was sich ändern soll, und jede Änderung in einem Schritt rückgängig machen.',
        },
        {
          title: 'Auf Spuren mischen.',
          body: 'Verschiebe, loope, kürze und schneide Clips und blende sie ein und aus, und stelle für jede Spur Lautstärke und Panorama ein. Importiere eine Aufnahme oder nimm mit Einzähler über dein Mikrofon auf. Speichere einen Clip als Snippet und füge ihn in einen anderen Song ein, angepasst an dessen Tempo und Tonart. Exportiere den Song als WAV-Datei oder jede Spur als eigene Datei.',
        },
        {
          title: 'Einen Song in Stems zerlegen.',
          body: 'Zieh eine WAV-, MP3-, FLAC-, OGG- oder M4A-Datei auf Music studio, öffne das Menü des Clips und wähle Split into stems. Gesang, Schlagzeug, Bass und der Rest landen auf eigenen Spuren, sodass du den Gesang stummschalten oder allein exportieren kannst. Die Trennung findet auf deinem Gerät statt, ohne Minutenlimit, mit dem Trennmodell, das du auf der Seite von Music studio unter Settings → Apps wählst, etwa HTDemucs.',
        },
        {
          title: 'ACE-Step 1.5 und andere Musikmodelle ausführen.',
          body: 'Erstelle Songs mit Modellen wie ACE-Step 1.5, Stable Audio 3 und MiniMax Music 3. In der Auswahl neben Make siehst du, wie viel Speicher jedes Modell braucht, und kannst eines herunterladen, das noch nicht auf deinem Gerät ist.',
        },
        {
          title: 'Ein lokaler KI-Musikgenerator.',
          body: 'Songs entstehen mit Musikmodellen auf deinem eigenen Gerät oder auf einem Hearthscale Server, den du mit ihm gekoppelt hast, nie in einem Cloud-Dienst. Deine Songs, Versionen und Snippets bleiben in der Datenbank von Music studio auf deinem Gerät.',
        },
      ],
      steps: {
        title: 'Vom ersten Wort zum fertigen Song.',
        items: [
          {
            title: 'Installiere Hearthscale.',
            body: 'Lade Hearthscale herunter und installiere es auf deinem Gerät mit Windows oder Linux. Hearthscale Server, der die Musikmodelle ausführt, ist enthalten.',
          },
          {
            title: 'Installiere Music studio.',
            body: 'Such Music studio im Marketplace und wähle Install. Wenn sich Music studio öffnet, wähle Download auf der Karte mit dem Musikmodell, das für dein Gerät empfohlen ist.',
          },
          {
            title: 'Beschreibe einen Song und wähle Make.',
            body: 'Tippe ein paar Worte, etwa „warmer Lo-Fi-Beat mit sanftem Klavier und Regen“, wähle einen Stil und dann Make. Behalte den Take, der dir gefällt, dann mische den Song und exportiere ihn.',
          },
        ],
      },
      compare: {
        title: 'Music studio und Suno im Vergleich.',
        note: 'Suno ist ein Onlinedienst, der im Browser läuft, auch auf dem Mac, und in Apps für iPhone und Android. Mit Music studio entstehen Songs auf deinem eigenen Gerät. Die Angaben zu Suno stammen von suno.com, Stand 1. Dezember 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          {
            label: 'Preis',
            cells: ['Kostenlos', 'Kostenlos', '10 USD im Monat oder 96 USD im Jahr'],
          },
          { label: 'Song-Credits', cells: ['Nicht nötig', '50 pro Tag', '2.500 pro Monat'] },
          { label: 'Song-Downloads', cells: ['Export ohne Limit', 'Keine', '20 pro Monat'] },
          {
            label: 'Wo Songs entstehen',
            cells: ['Auf deinem Gerät', 'Im Onlinedienst von Suno', 'Im Onlinedienst von Suno'],
          },
          { label: 'Funktioniert offline', cells: ['Ja', 'Nein', 'Nein'] },
          {
            label: 'Wo du es nutzt',
            cells: [
              'Windows und Linux',
              'Browser, iPhone und Android',
              'Browser, iPhone und Android',
            ],
          },
          {
            label: 'Kommerzielle Nutzung',
            cells: [
              'Hängt von der Lizenz des Modells ab',
              'Nein',
              'Ja, für heruntergeladene Songs',
            ],
          },
          { label: 'Stem-Trennung', cells: ['Ja', 'Nein', 'Ja'] },
        ],
        sources: [
          { label: 'Suno: Preise', url: 'https://suno.com/pricing' },
          { label: 'Suno: Startseite und Fragen', url: 'https://suno.com/' },
          { label: 'Suno: Nutzungsbedingungen', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Häufige Fragen zum Erstellen von Musik mit lokaler KI.',
      faq: [
        {
          question: 'Ist dieser KI-Musikgenerator kostenlos?',
          answer:
            'Ja. Hearthscale und Music studio kosten nichts und brauchen keinen Account. Es gibt keine Credits zu kaufen: Wie viele Songs du erstellst, begrenzt nur die Zeit, die dein Gerät braucht.',
        },
        {
          question: 'Kann ich KI-Musik offline erstellen?',
          answer:
            'Ja. Sobald Hearthscale, Music studio und deine Modelle heruntergeladen sind, kannst du Songs ohne Internetverbindung erstellen, ändern, zerlegen und mischen.',
        },
        {
          question: 'Sind auch Songs mit Gesang möglich?',
          answer:
            'Ja, mit einem Modell für Gesang, das mehr Speicher braucht, als manche Geräte haben. Für Musik ohne Gesang schalte Instrumental ein.',
        },
        {
          question: 'Darf ich die Songs kommerziell nutzen?',
          answer:
            'Nur so weit, wie die Lizenz des Musikmodells es erlaubt. Die Lizenzen unterscheiden sich von Modell zu Modell, und Modelle, deren Lizenz die kommerzielle Nutzung einschränkt, sind in der Modellauswahl gekennzeichnet. Lies die Lizenz auf der Hugging-Face-Seite des Modells, bevor du einen Song veröffentlichst oder verkaufst.',
        },
        {
          question: 'Gibt es eine kostenlose Open-Source-Alternative zu Suno?',
          answer:
            'Music studio ist kostenlos, und der Code der App ist Open Source unter der MIT-Lizenz. Songs entstehen mit Musikmodellen, die du herunterlädst, etwa ACE-Step 1.5, auf deinem eigenen Gerät statt in einem Onlinedienst. Der Vergleich auf dieser Seite zeigt, wie sich Music studio und Suno unterscheiden.',
        },
        {
          question: 'Kann ich mit Music studio kostenlos den Gesang aus einem Song trennen?',
          answer:
            'Ja. Zerlege einen Song in Stems und exportiere dann nur den Gesang, oder schalte ihn stumm und übe mit dem Rest des Songs. Music studio ist kostenlos, ebenso jede Trennung, ohne Limit bei Minuten oder Songs.',
        },
        {
          question: 'Brauche ich eine Grafikkarte, um Musik zu erstellen?',
          answer:
            'Nein, aber mit einer geht es schneller. Hearthscale Server führt ACE-Step und Stable Audio 3 mit audio.cpp aus, einem Programm für Musikmodelle mit Builds für Grafikkarten und für den Prozessor allein.',
        },
        {
          question: 'Gibt es Music studio für den Mac?',
          answer:
            'Noch nicht. Music studio braucht Hearthscale, das unter Windows 10 und 11 und unter 64-Bit-Linux läuft. Im Build für Windows on Arm ist Musik deaktiviert.',
        },
      ],
    },
    files: {
      h1: 'Mit deinen Dokumenten chatten, auf deinem eigenen Gerät.',
      lead: [
        'Frag, was in deinen PDFs, Word-Dateien und Tabellen steht, und sieh die Seite hinter jeder Antwort.',
        'Kostenlos, privat und offline, sobald deine Modelle heruntergeladen sind.',
      ],
      points: [
        {
          title: 'Frag in deinen eigenen Worten.',
          body: 'Füge einen Ordner zu File search hinzu, der KI-Suche in Hearthscale, und frag dann Ash, den kostenlosen Assistenten von Hearthscale. Ash durchsucht deine Dateien nach ihren Wörtern und nach ihrer Bedeutung, liest die Passagen, die die Frage beantworten, und nennt Datei und Seite. Probier es mit „Was steht in meinem Mietvertrag über Haustiere?“',
        },
        {
          title: 'Jede Antwort zeigt ihre Quellen.',
          body: 'Unter jeder Antwort listet Sources jede Datei auf, die Ash gelesen hat, mit einem Chip für jede Seite. Klicke auf eine Seite, und die Datei öffnet sich an dieser Stelle in der App Files neben der Unterhaltung, sodass du die Antwort selbst prüfen kannst.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint und mehr.',
          body: 'Hearthscale liest den Text von PDF-, Word-, Excel-, PowerPoint- und OpenDocument-Tabellendateien sowie von Textdateien wie Markdown und CSV. Seiten ohne Text, etwa Scans, werden vom Vision-Modell des Servers auf diesem Gerät gelesen, einem Modell, das für Bilder gemacht ist. Fotos und andere Dateien werden nach Name, Ordner, Größe und Datum gefunden.',
        },
        {
          title: 'Ein Ordner oder das ganze Gerät.',
          body: 'Füge einen Ordner hinzu oder alle festen Laufwerke dieses Geräts. Hearthscale lässt System- und Programmordner, versteckte Dateien und die Ordner mit Passwörtern und Browserprofilen aus. Ash durchsucht die Orte in deinem Benutzerordner und in den Ordnern, die du anhängst; für einen Ort auf einem anderen Laufwerk wählst du Attach → Search in.',
        },
        {
          title: 'Suche nach Bedeutung, ganz ohne Einrichtung.',
          body: 'Ein Embedding-Modell wandelt Text in Zahlen um, die für seine Bedeutung stehen. Damit findet eine Suche eine Passage nach dem, was sie aussagt, nicht nur nach ihren genauen Wörtern. Wenn du deinen ersten Ort hinzufügst, lädt dein Server ein empfohlenes Embedding-Modell herunter und auf einem Gerät mit Grafikkarte zusätzlich ein Rerank-Modell, damit die besten Passagen vorn stehen. Du richtest keine Datenbank ein und schreibst keinen Code.',
        },
      ],
      steps: {
        title: 'Stell deine erste Frage.',
        items: [
          {
            title: 'Installiere Hearthscale und Ash.',
            body: 'Lade Hearthscale für Windows oder Linux herunter. Installiere Ash aus dem Marketplace in der App-Leiste und wähle im Eingabefeld ein Chatmodell.',
          },
          {
            title: 'Füge einen Ordner zu File search hinzu.',
            body: 'Öffne Settings → File search, wähle Add → Folder… und dann den Ordner. Eine Suche nach Wörtern funktioniert nach wenigen Minuten, die Suche nach Bedeutung folgt danach.',
          },
          {
            title: 'Frag und prüf die Quellen.',
            body: 'Beginne eine Unterhaltung mit Ash und stell deine Frage. Klicke unter der Antwort in Sources auf eine Seite, um sie in der Datei zu lesen.',
          },
        ],
      },
      faqNote: 'Häufige Fragen zum Chatten mit deinen Dokumenten.',
      faq: [
        {
          question: 'Kann ich offline mit einem PDF chatten?',
          answer:
            'Ja. Hänge das PDF an eine Unterhaltung mit Ash an oder füge den Ordner des PDFs zu File search hinzu, und stell deine Frage. Mit einem lokalen Modell wird das PDF Seite für Seite auf deinem Gerät gelesen, und kein Schritt braucht eine Internetverbindung.',
        },
        {
          question: 'Was ist lokales RAG?',
          answer:
            'RAG, Retrieval-Augmented Generation, bedeutet, dass zuerst die Passagen deiner Dokumente gesucht werden, die zu einer Frage passen, und die Antwort dann daraus geschrieben wird. Bei lokalem RAG laufen Suche und Antwort auf deinen eigenen Geräten, sodass die Dokumente nie an einen Onlinedienst gehen. In Hearthscale findet File search die Passagen, und Ash antwortet auf ihrer Grundlage.',
        },
        {
          question: 'Verlassen meine Dokumente mein Gerät?',
          answer:
            'Nicht mit lokalen Modellen. Der Text deiner Dateien geht nur an die Server, die deine Modelle ausführen, auf diesem Gerät oder einem anderen deiner Geräte, und die Verbindung zwischen Geräten ist verschlüsselt. Wählst du einen Cloud-Dienst als Modell für Ash, gehen die Passagen, die Ash liest, an diesen Dienst.',
        },
        {
          question: 'Welche Dateien werden nicht gelesen?',
          answer:
            'Fotos und andere Dateien ohne Text werden nach Name, Ordner, Größe und Datum gefunden, nicht nach dem, was sie zeigen. Dateien, die OneDrive nur online vorhält, werden nicht heruntergeladen, und Dokumente über 200 MiB und Textdateien über 20 MiB werden übersprungen. Settings → File search listet jede Datei, die nicht vollständig gelesen wurde, mit dem Grund.',
        },
        {
          question: 'Ist Hearthscale eine lokale Alternative zu NotebookLM?',
          answer:
            'Für Fragen zu deinen eigenen Dateien ja. NotebookLM, heute Gemini Notebook, ist ein Onlinedienst von Google, den du mit einem Google-Konto nutzt. Mit Hearthscale liest File search ganze Ordner dort, wo sie liegen, auf deinem Gerät, ohne Account.',
        },
        {
          question: 'Wie lange dauert es, meine Dateien zu lesen?',
          answer:
            'Eine Suche nach Wörtern funktioniert wenige Minuten nach dem Hinzufügen eines Ordners. Das Erfassen der Bedeutungen braucht länger und kann bei einem großen Ordner auf einem Gerät ohne Grafikkarte Stunden dauern. Das Lesen pausiert, während ein Agent eine Antwort schreibt und während das Gerät im Akkubetrieb läuft. Status unter Settings → File search zeigt, wie weit jeder Ort gelesen ist.',
        },
        {
          question: 'Kann ich nur einen Ordner durchsuchen?',
          answer:
            'Ja. Wähle im Eingabefeld Attach → Search in und dann den Ort. Suchen in dieser Unterhaltung beschränken sich dann auf diesen Ort, bis du All places wählst.',
        },
        {
          question: 'Ist das kostenlos?',
          answer: 'Ja. Hearthscale, File search und Ash sind kostenlos, ganz ohne Account.',
        },
      ],
    },
  },
};

export default messages;
