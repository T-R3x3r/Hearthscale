import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - L’IA locale sur votre appareil',
      description:
        'La plateforme d’IA locale pensée pour tous, pas seulement les développeurs. Modèles texte, voix, image, vidéo et musique. Gratuite, privée, sans configuration.',
    },
    pricing: {
      title: 'Tarifs - Hearthscale',
      description:
        'Hearthscale et ses propres apps sont gratuits, sans compte. L’accès anticipé est gratuit pour tous ; l’abonnement Supporter et la licence Enterprise suivront.',
    },
    download: {
      title: 'Télécharger Hearthscale pour Windows et Linux',
      description:
        'Hearthscale pour Windows et Linux, Hearthscale Server et l’installation en une ligne pour les machines sans interface graphique. Gratuit. Pas encore sur macOS.',
    },
    enterprise: {
      title: 'Hearthscale pour les organisations - IA privée sur site',
      description:
        'IA privée sur site pour les organisations : des modèles locaux sur chaque poste, et la licence Enterprise à 20 USD par mois ou 200 USD par an, par utilisateur.',
    },
    about: {
      title: 'À propos - Hearthscale',
      description:
        'Hearthscale est une application de bureau gratuite pour exécuter des modèles d’IA sur votre appareil, et la plateforme des apps et agents qui s’en servent.',
    },
    contact: {
      title: 'Contact - Hearthscale',
      description: 'Comment contacter Hearthscale.',
    },
    offline: {
      title: 'IA hors ligne sur votre appareil - Hearthscale',
      description:
        'Utilisez l’IA sans internet. Hearthscale exécute les modèles de chat, voix, image, vidéo et musique sur votre appareil. Gratuit, pour Windows et Linux.',
    },
    private: {
      title: 'IA privée sur votre appareil - Hearthscale',
      description:
        'IA privée pour le chat, la voix, l’image et la musique. Les modèles tournent sur votre appareil, où restent vos conversations et fichiers. Gratuit, sans compte.',
    },
    airGapped: {
      title: 'IA en réseau isolé (air gap) sur site - Hearthscale',
      description:
        'L’IA pour les réseaux isolés (air gap) et sur site. Hearthscale fonctionne sans connexion internet, et un seul Server fournit les modèles à toute une équipe.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'Site',
    openMenu: 'Ouvrir le menu',
    closeMenu: 'Fermer le menu',
    download: 'Télécharger',
    pricing: 'Tarifs',
    marketplace: 'Marketplace',
    resources: 'Ressources',
    docs: 'Documentation',
    changelog: 'Nouveautés',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Compte',
  },
  get: {
    label: 'Télécharger Hearthscale',
    labelFor: 'Télécharger pour {0}',
    more: 'Autres plateformes',
  },
  home: {
    h1: 'Votre IA vous appartient.',
    lead: [
      'La plateforme d’IA locale pensée pour tous, pas seulement pour les développeurs.',
      'Modèles de texte, de voix, d’image, de vidéo et de musique. Gratuite, privée et sans configuration.',
    ],
    carousel: 'Les apps en action',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Créez des morceaux à partir de quelques mots dans Music studio, avec des modèles de musique comme {0}, {1} et {2}.',
        alt: 'Music studio avec un morceau créé à partir d’une description, dont la batterie et les autres parties sont séparées sur leurs propres pistes',
      },
      sideBySide: {
        app: 'Ash et le Browser',
        line: 'Placez jusqu’à quatre apps côte à côte : cliquez sur Split ou faites glisser un onglet vers un bord. Ash travaille avec les apps ouvertes à côté ; ici, Ash lit la page du Browser avec {0}.',
        alt: 'Ash et le Browser côte à côte : à la question « where are these from? could I make them at home? », Ash répond à partir de la page Wikipédia sur le pastel de nata affichée dans le Browser à côté',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Transformez chaque réunion en transcription et en notes claires. Choisissez les modèles qu’utilise Meeting notes pour écouter et rédiger, par exemple {0} pour l’écoute et {1} pour la rédaction.',
        alt: 'Meeting notes avec les notes d’une réunion sur l’ouverture d’un café, rédigées à partir de son enregistrement, à côté de la transcription de Tom et Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Créez et retouchez des images dans Image studio. Essayez {0}, {1} ou tout autre modèle d’image que vous installez.',
        alt: 'Image studio avec une image du Harbour Street Café créée à partir d’une description, et les autres images du jour',
      },
      ash: {
        app: 'Ash',
        line: 'Discutez, planifiez et travaillez sur vos fichiers avec Ash. Ash fonctionne avec le modèle de chat de votre choix : {0} et {1} sur un PC équipé d’une carte graphique, ou {2} sur un {3}.',
        alt: 'Ash avec une liste de tâches pour le jour de l’ouverture, créée à partir des notes du dossier Café opening, à côté des projets et des conversations',
      },
    },
    statement: ['Tout se passe ici.', 'Tout reste ici.'],
    rows: {
      apps: {
        title: 'Des apps, pas un simple chat.',
        body: 'Installez des apps depuis le Marketplace ou créez les vôtres sur la base de modèles locaux : un outil de prise de notes IA pour vos réunions, un éditeur de musique ou de vidéo, un client de messagerie avec l’IA intégrée. Grâce aux apps, vous essayez facilement des modèles ouverts de tous types, et vos données restent privées sur votre appareil.',
        alt: 'Le Marketplace dans l’app Hearthscale : Music studio mis en avant en grand format, et les apps répertoriées en dessous',
      },
      server: {
        title: 'Changez d’échelle avec Hearthscale Server.',
        body: 'Exécutez Hearthscale Server sur votre appareil le plus puissant, et tous vos autres appareils équipés de Hearthscale peuvent utiliser ses modèles. Les connexions sont chiffrées de bout en bout et fonctionnent sur un réseau local sans accès à internet. Un seul appareil peut fournir des modèles à toute une organisation.',
        alt: 'Hearthscale Server avec des modèles de chat, de vision, de transcription, de musique, d’embeddings, de synthèse vocale et de génération d’images',
      },
      secure: {
        title: 'Sécurisé par défaut.',
        body: 'Chaque app s’exécute dans un bac à sable et n’a accès qu’aux fichiers et dossiers que vous lui confiez. Vous choisissez un niveau d’autorisation pour chaque app ; au niveau Auto, un classifieur vérifie les appels d’outils et bloque ceux qui présentent un risque.',
        alt: 'Ash, à qui l’on demande de convertir le menu en PDF : le bac à sable met en attente une commande qui doit accéder à pypi.org pour installer reportlab, avec les réponses Not now et Allow',
      },
      yours: {
        title: 'À votre image.',
        body: 'Personnalisez Hearthscale : mode clair ou sombre, coloris, thèmes et polices. Créez vos propres thèmes ou téléchargez-en depuis le Marketplace, par exemple pour reprendre l’identité visuelle d’une organisation.',
        alt: 'Les réglages Appearance : le mode clair ou sombre, les thèmes Hearthscale, Compact et Cupertino, et les coloris',
      },
    },
    faqNote: 'Questions fréquentes sur Hearthscale.',
    faq: [
      {
        question: 'Qu’est-ce que Hearthscale ?',
        answer:
          'Hearthscale est une app gratuite pour Windows et Linux, conçue pour exécuter des modèles d’IA sur votre appareil. La version macOS arrive bientôt. Installez des apps pour discuter, prendre des notes de réunion, faire de la musique, créer des images et bien plus. Vous n’avez besoin d’aucune connaissance en IA.',
      },
      {
        question: 'Hearthscale est-il sécurisé ?',
        answer:
          'Oui. Vos modèles d’IA s’exécutent dans Hearthscale Server, sur l’appareil que vous utilisez ou sur un appareil plus puissant auquel vos autres appareils se connectent. Entre deux appareils, la connexion est chiffrée de bout en bout avec iroh, une bibliothèque réseau open source, si bien que ces deux appareils sont les seuls à pouvoir la lire. Seuls les appareils que vous approuvez peuvent se connecter, et ils n’ont jamais accès aux fichiers de l’appareil qui héberge le Server.',
      },
      {
        question: 'Hearthscale fonctionne-t-il hors ligne ?',
        answer:
          'Oui. Une fois un modèle téléchargé, vous pouvez l’utiliser sans connexion internet. Une connexion n’est nécessaire que pour télécharger des modèles, des apps et des mises à jour.',
      },
      {
        question: 'De quoi ai-je besoin pour l’utiliser ?',
        answer:
          'Un ordinateur 64 bits sous Windows 10 ou 11, ou sous Linux. Une carte graphique accélère les modèles, mais elle n’est pas indispensable. Avant tout téléchargement, le Server indique quels modèles votre appareil peut exécuter.',
      },
      {
        question: 'Puis-je utiliser n’importe quel modèle ?',
        answer:
          'Oui, tant qu’un moteur d’inférence de Hearthscale Server peut l’exécuter. Faites une recherche sur Hugging Face depuis le Server, ou importez un fichier GGUF que vous avez déjà. Vous pouvez aussi connecter Ollama, LM Studio ou un service cloud.',
      },
      {
        question: 'Hearthscale dépend-il d’un seul moteur d’inférence ?',
        answer:
          'Non. Hearthscale Server en intègre plusieurs, comme llama.cpp, stable-diffusion.cpp et whisper.cpp, et installe les versions adaptées à votre appareil. Les nouveaux moteurs arrivent avec les mises à jour.',
      },
      {
        question: 'À quoi sert Hearthscale Server ?',
        answer:
          'Il exécute les modèles de toutes vos apps. Les apps indiquent les modèles dont elles ont besoin, et le Server les télécharge, les charge et les exécute. Il est fourni avec Hearthscale et s’installe aussi séparément.',
      },
      {
        question: 'Le Server peut-il fonctionner sur un autre appareil ?',
        answer:
          'Oui. Exécutez-le sur votre appareil le plus puissant, et vos autres appareils pourront utiliser ses modèles. Sur un même réseau, aucun compte ni connexion internet n’est nécessaire. Le Server vous demande votre accord avant chaque connexion d’un nouvel appareil.',
      },
      {
        question: 'Mes données quittent-elles mon appareil ?',
        answer:
          'Avec des modèles locaux, vos conversations et vos fichiers restent sur votre appareil, et nous ne les voyons jamais. Par défaut, des données d’utilisation nous sont envoyées ; vous pouvez désactiver cet envoi dans Settings → Privacy. La navigation web et les connecteurs transmettent aux sites et services qu’ils contactent les données nécessaires à chaque requête.',
      },
      {
        question: 'Hearthscale est-il gratuit ?',
        answer:
          'Oui. Hearthscale et les apps créées par Hearthscale sont gratuits, sans compte requis. L’accès anticipé est gratuit pour tous ; l’abonnement Supporter, facultatif, et la licence Enterprise pour les organisations arriveront plus tard.',
      },
      {
        question: 'Quelles apps puis-je utiliser ?',
        answer:
          'Installez les apps de votre choix depuis le Marketplace. Les apps créées par Hearthscale sont gratuites : Ash, un assistant IA pour vos fichiers, ainsi que Browser, Files, Diff, Terminal, Schedules et Artifacts.',
      },
      {
        question: 'À quoi servent les niveaux d’autorisation ?',
        answer:
          'Au niveau Supervised, celui par défaut, une app vous demande votre accord avant toute action que vous n’avez pas autorisée. Au niveau Auto, un modèle examine ces actions et refuse celles qu’il n’approuve pas. Au niveau Full access, elles s’exécutent sans examen. Le niveau Bypass all permissions désactive toutes les vérifications pour une app, après un avertissement.',
      },
      {
        question: 'Puis-je créer des apps pour Hearthscale ?',
        answer:
          'Oui. Créez des apps, des connecteurs et des thèmes avec la documentation développeur et le SDK sur npm, puis publiez-les depuis GitHub. Les apps créées avec l’Apps SDK d’OpenAI fonctionnent aussi, et le Server propose une API compatible OpenAI.',
      },
      {
        question: 'Hearthscale est-il disponible en français ?',
        answer:
          'L’app Hearthscale est en anglais. Vous pouvez écrire en français à la plupart des modèles de chat.',
      },
    ],
    close: 'Votre IA, chez vous.',
  },
  faq: 'FAQ',
  footer: {
    product: 'Produit',
    models: 'Modèles',
    offline: 'IA hors ligne',
    private: 'IA privée',
    airGapped: 'IA en réseau isolé',
    run: 'What can I run?',
    developers: 'Développeurs',
    build: 'Créer une app',
    publish: 'Publier',
    company: 'Société',
    about: 'À propos',
    contact: 'Contact',
    legal: 'Juridique',
    privacy: 'Confidentialité',
    terms: 'Conditions',
    language: 'Langue',
    scheme: 'Basculer entre les modes clair et sombre',
  },
  pricing: {
    h1: 'Gratuit.',
    lead: ['Sans contrepartie.', 'Sans compte.'],
    market: {
      title: 'App Marketplace',
      body: 'Les apps créées par Hearthscale sont gratuites : Ash, un agent polyvalent et puissant conçu pour Hearthscale et les modèles locaux, ainsi que Browser, Files, Diff, Terminal, Schedules et Artifacts. Les autres apps se téléchargent ou s’achètent dans l’App Marketplace. Leur prix est fixé par chaque développeur, et vos achats soutiennent les développeurs tiers.',
      browse: 'Parcourir le Marketplace',
    },
    plans: {
      title: 'Financé à 100 % par ses utilisateurs.',
      note: 'L’accès anticipé est gratuit. L’abonnement Supporter et la licence Enterprise arriveront plus tard.',
      soon: 'Bientôt disponible',
      supporter: {
        name: 'Supporter',
        unit: 'Par mois',
        points: [
          'Finance un développement indépendant',
          'Accès anticipé aux nouvelles versions',
          'Résiliable à tout moment',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Par utilisateur et par an',
        perMonth: 'Par utilisateur et par mois',
        points: [
          'Obligatoire pour un usage commercial',
          'Votre organisation mise en avant',
          'Assistance prioritaire',
          'Paiement sur facture',
        ],
      },
      billing: 'Période de facturation',
      yearly: 'Annuelle',
      monthly: 'Mensuelle',
    },
    faqNote: 'Questions fréquentes sur les tarifs.',
    faq: [
      {
        question: 'Dois-je payer pour un usage commercial ?',
        answer:
          'Pas pendant l’accès anticipé : Hearthscale est gratuit pour tous, y compris au travail. Une fois la licence Enterprise disponible, elle sera nécessaire pour utiliser Hearthscale au travail sur la durée : 20 USD par utilisateur et par mois, ou 200 USD par utilisateur et par an.',
      },
      {
        question: 'Que m’apporte l’abonnement Supporter ?',
        answer:
          'Il permet à Hearthscale de rester indépendant. Les Supporters bénéficient d’un accès anticipé aux nouvelles versions. L’abonnement est facultatif et résiliable à tout moment.',
      },
      {
        question: 'Les apps du Marketplace sont-elles gratuites ?',
        answer:
          'Certaines, oui, et celles créées par Hearthscale le sont toujours : Ash, Browser, Files, Diff, Terminal, Schedules et Artifacts. Chaque développeur fixe le prix de son app, et chaque achat rémunère ce développeur.',
      },
      {
        question: 'Stockez-vous, consultez-vous ou traitez-vous mes données ?',
        answer:
          'Nous ne voyons jamais vos conversations, vos prompts ni vos fichiers : Hearthscale s’exécute sur vos appareils, et ces données y restent. Par défaut, l’app et le Server nous envoient des données d’utilisation : les fonctionnalités que vous utilisez, le fonctionnement des modèles et le matériel sur lequel ils tournent. Vous pouvez consulter chaque événement avant son envoi, et désactiver cet envoi dans Settings → Privacy. Soutenir Hearthscale ou acheter une licence nécessite un compte, et nous ne conservons rien de plus à votre sujet que ce qu’exigent notre prestataire de paiement et la loi. Cela ne change rien à l’endroit où les modèles s’exécutent ni à ce que nous pouvons voir. Vos sessions restent privées.',
      },
    ],
  },
  download: {
    title: 'Télécharger Hearthscale',
    lead: 'Tout en une seule installation. Gratuit.',
    row: '{0} pour {1}',
    otherBuilds: 'Autres versions de {0} pour {1}',
    beta: 'Bêta',
    armBeta: 'L’image, la musique et la vidéo sont désactivées dans cette version.',
    soon: 'Bientôt disponible',
    systems: 'Windows 10 ou 11 et Linux, 64 bits. La version macOS arrive bientôt.',
    server: {
      title: 'Télécharger Hearthscale Server',
      lead: 'L’installation autonome de Hearthscale Server.* Elle transforme n’importe quel appareil en serveur Hearthscale qui fournit des modèles d’IA aux clients Hearthscale.',
      name: 'Server',
      note: '* Non requis pour utiliser Hearthscale.',
    },
    commandLine: {
      title: 'Installer en ligne de commande',
      lead: 'Pour les utilisateurs avancés : installations sans interface graphique du serveur (hearthd) et du backend client (hearthp), pour les serveurs et les déploiements sur des instances cloud.',
      server: 'Serveur sans interface (hearthd)',
      client: 'Backend client sans interface (hearthp)',
      macAndLinux: 'macOS et Linux',
    },
  },
  about: {
    title: 'À propos de Hearthscale',
    body: 'Hearthscale est une application de bureau pour Windows et Linux, conçue pour exécuter des modèles d’IA sur votre appareil, et la plateforme des apps et des agents qui s’en servent. Elle est gratuite et ne nécessite aucun compte. Les apps proviennent du Marketplace, chacune s’exécute dans un bac à sable au niveau d’autorisation que vous définissez, et avec Hearthscale Server, un modèle tourne sur une seule machine pour tous vos appareils. Hearthscale est développé par {0}.',
  },
  contact: {
    title: 'Contact',
    body: 'Hearthscale est exploité par {0}. Retrouvez-nous sur {1}. Les organisations peuvent nous faire part de leurs besoins via la page {2}.',
  },
  enterprise: {
    h1: 'Seule l’IA locale est vraiment privée.',
    lead: 'Vos données ont de la valeur et méritent de rester les vôtres. Avec Hearthscale, une organisation peut créer, utiliser et mettre à disposition des applications d’IA locales en toute simplicité : des agents, et l’IA des outils du quotidien comme la messagerie, la saisie semi-automatique et la dictée vocale. Hearthscale est pensé pour la confidentialité des données, l’auditabilité et les besoins des organisations. Une seule machine performante équipée de Hearthscale Server peut fournir l’inférence à toute une équipe. Tout s’exécute sur votre propre matériel, sur site, avec ou sans accès à internet.',
    supporting: {
      title: 'Organisations qui soutiennent Hearthscale',
      note: [
        'Grâce aux organisations, Hearthscale reste financé à 100 % par ses utilisateurs. L’accès anticipé est gratuit, y compris au travail ; la licence Enterprise arrivera plus tard.',
        '20 USD par utilisateur et par mois, ou 200 USD par utilisateur et par an.',
      ],
      licence: 'Voir la licence',
    },
    request: {
      title: 'Dites-nous ce dont vous avez besoin.',
      note: 'Une fonctionnalité, un déploiement, une question sur la licence : écrivez-nous.',
      thanks: 'Merci. Nous vous répondrons à l’adresse {0}.',
      firstName: 'Prénom',
      lastName: 'Nom',
      email: 'E-mail professionnel',
      organisation: 'Organisation',
      teamSize: 'Combien de personnes utiliseront Hearthscale ?',
      sizes: [
        '1 à 10',
        '11 à 50',
        '51 à 200',
        '201 à 1 000',
        'Plus de 1 000',
        'Je ne sais pas encore',
      ],
      message: 'Message',
      placeholder: 'De quoi votre organisation a-t-elle besoin ?',
      send: 'Envoyer',
      failed: 'La demande n’a pas été envoyée.',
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
    title: 'Page introuvable - Hearthscale',
    h1: 'Page introuvable.',
    body: 'Il n’y a rien à cette adresse.',
    back: 'Retour à l’accueil',
  },
  landing: {
    offline: {
      h1: 'L’IA qui fonctionne hors ligne.',
      lead: [
        'Téléchargez un modèle une fois, puis utilisez-le sans connexion internet.',
        'Modèles de chat, de voix, d’image, de vidéo et de musique, sur votre appareil.',
      ],
      points: [
        {
          title: 'Aucune connexion requise.',
          body: 'Hearthscale exécute les modèles d’IA sur votre appareil : vous pouvez les utiliser en avion, dans un chalet ou sur un réseau sans accès à internet. Une connexion n’est nécessaire que pour télécharger des modèles, des apps et des mises à jour.',
        },
        {
          title: 'Des apps qui fonctionnent hors ligne.',
          body: 'Installez des apps depuis le Marketplace pour discuter, prendre des notes de réunion, dicter, et créer des images, de la musique et des vidéos. Avec les modèles sur votre appareil, les apps fonctionnent aussi sans connexion.',
        },
        {
          title: 'Vos données restent sur votre appareil.',
          body: 'Vos conversations, vos fichiers et vos enregistrements ne sont jamais envoyés à un service cloud pour obtenir une réponse. Ils restent sur votre appareil.',
        },
        {
          title: 'Partagez vos modèles sur votre réseau.',
          body: 'Exécutez Hearthscale Server sur votre appareil le plus puissant, et vos autres appareils pourront utiliser ses modèles. Sur un même réseau, aucun compte ni accès à internet n’est nécessaire.',
        },
      ],
      faqNote: 'Questions fréquentes sur l’IA hors ligne.',
      faq: [
        {
          question: 'Hearthscale fonctionne-t-il sans connexion internet ?',
          answer:
            'Oui. Une fois Hearthscale et un modèle installés, vous pouvez couper la connexion. Vos conversations, vos apps et vos modèles continuent de fonctionner.',
        },
        {
          question: 'Qu’est-ce qui nécessite une connexion internet ?',
          answer:
            'L’installation de Hearthscale, et le téléchargement des modèles, des apps et des mises à jour. La navigation web, les connecteurs et les services cloud en nécessitent une également.',
        },
        {
          question: 'Quels modèles puis-je utiliser hors ligne ?',
          answer:
            'Tout modèle pris en charge par un moteur d’inférence de Hearthscale Server : des modèles de chat comme Qwen et Gemma, et des modèles de parole, d’image, de musique et de vidéo. Avant tout téléchargement, le Server indique quels modèles votre appareil peut exécuter.',
        },
        {
          question: 'Faut-il un ordinateur puissant ?',
          answer:
            'Non. Une carte graphique accélère les modèles, mais elle n’est pas indispensable. Les petits modèles fonctionnent sur un ordinateur portable ordinaire.',
        },
        {
          question: 'Hearthscale est-il gratuit ?',
          answer:
            'Oui. Hearthscale et les apps créées par Hearthscale sont gratuits, sans compte requis.',
        },
      ],
    },
    private: {
      h1: 'L’IA privée, sur votre appareil.',
      lead: [
        'Utilisez l’IA sans envoyer vos conversations ni vos fichiers à qui que ce soit.',
        'Gratuit et sans compte.',
      ],
      points: [
        {
          title: 'Rien ne quitte votre appareil.',
          body: 'Avec un modèle local, vos prompts, vos fichiers et vos enregistrements restent sur votre appareil. Aucun service cloud ne les reçoit, et nous ne les voyons jamais.',
        },
        {
          title: 'Aucun compte requis.',
          body: 'Téléchargez Hearthscale et lancez-vous. Le compte est facultatif : il permet à vos appareils de se retrouver.',
        },
        {
          title: 'Chaque app dans un bac à sable.',
          body: 'Chaque app s’exécute dans un bac à sable et n’a accès qu’aux fichiers et dossiers que vous lui confiez. Vous choisissez un niveau d’autorisation pour chaque app.',
        },
        {
          title: 'Privé, d’un appareil à l’autre.',
          body: 'Avec Hearthscale Server, vos autres appareils peuvent utiliser les modèles de votre appareil le plus puissant. La connexion est chiffrée de bout en bout, et seuls les appareils que vous approuvez peuvent se connecter.',
        },
      ],
      faqNote: 'Questions fréquentes sur l’IA privée.',
      faq: [
        {
          question: 'Mes données servent-elles à entraîner des modèles d’IA ?',
          answer:
            'Non. Avec des modèles locaux, vos conversations et vos fichiers restent sur votre appareil, et nous ne les voyons jamais.',
        },
        {
          question: 'Hearthscale envoie-t-il des données ?',
          answer:
            'Par défaut, l’app et le Server nous envoient des données d’utilisation : les fonctionnalités que vous utilisez, le fonctionnement des modèles et le matériel sur lequel ils tournent. Ces données ne contiennent jamais vos conversations, vos prompts ni vos fichiers. Vous pouvez consulter chaque événement avant son envoi, et désactiver cet envoi dans Settings → Privacy.',
        },
        {
          question: 'Hearthscale est-il une alternative privée à ChatGPT ?',
          answer:
            'Oui. Avec Ash, l’assistant conçu pour Hearthscale, vous discutez, planifiez et travaillez sur vos fichiers avec un modèle qui tourne sur votre appareil.',
        },
        {
          question: 'Puis-je aussi utiliser des modèles cloud ?',
          answer:
            'Oui, si vous le souhaitez. Vous pouvez connecter un service cloud ; ce que vous lui envoyez est alors transmis à ce service.',
        },
        {
          question: 'Puis-je utiliser Hearthscale au travail ?',
          answer:
            'Oui. L’accès anticipé est gratuit pour tous, y compris au travail. La licence Enterprise pour les organisations arrivera plus tard.',
        },
      ],
    },
    airGapped: {
      h1: 'L’IA pour les réseaux isolés.',
      lead: [
        'Installez vos modèles, puis coupez la connexion.',
        'Hearthscale s’exécute sur votre propre matériel et sert toute une équipe sans accès à internet.',
      ],
      points: [
        {
          title: 'Aucune connexion internet requise.',
          body: 'Une fois Hearthscale et vos modèles installés, plus rien n’a besoin d’internet. Les modèles, les apps et les conversations restent sur vos propres appareils.',
        },
        {
          title: 'Un seul Server pour toute l’équipe.',
          body: 'Exécutez Hearthscale Server sur votre machine la plus puissante. Les autres appareils le trouvent sur le réseau local et s’y connectent directement, sans compte ni accès à internet. Le Server vous demande votre accord avant chaque connexion d’un nouvel appareil.',
        },
        {
          title: 'Chiffré entre les appareils.',
          body: 'Les connexions entre appareils sont chiffrées de bout en bout avec iroh, une bibliothèque réseau open source. Un appareil connecté peut utiliser les modèles du Server, sans jamais accéder aux fichiers de cette machine.',
        },
        {
          title: 'Apportez vos propres modèles.',
          body: 'Importez un fichier GGUF que vous avez déjà, depuis un disque ou un partage de fichiers. Tout modèle qu’un moteur d’inférence de Hearthscale Server peut exécuter est pris en charge.',
        },
        {
          title: 'Inférence et action restent séparées.',
          body: 'Un Server fournit des modèles, rien d’autre : il ne donne accès à aucun fichier, processus ni identifiant. Les apps et les agents agissent sur l’appareil de chaque personne, dans un bac à sable, au niveau d’autorisation qu’elle définit.',
        },
      ],
      faqNote: 'Questions fréquentes sur l’IA en réseau isolé.',
      faq: [
        {
          question: 'Qu’est-ce qui nécessite une connexion internet ?',
          answer:
            'L’installation de Hearthscale, et le téléchargement des modèles, des apps et des mises à jour. Ensuite, Hearthscale fonctionne sans connexion.',
        },
        {
          question: 'Comment les appareils trouvent-ils le Server sans accès à internet ?',
          answer:
            'Sur un même réseau, Hearthscale trouve le Server par découverte locale (mDNS) et s’y connecte directement. Aucun compte ni accès à internet n’est nécessaire.',
        },
        {
          question: 'Hearthscale envoie-t-il des données d’utilisation ?',
          answer:
            'Par défaut, l’app et le Server envoient des données d’utilisation lorsqu’ils disposent d’une connexion. Ces données ne contiennent jamais de conversations, de prompts ni de fichiers, et vous pouvez désactiver cet envoi dans Settings → Privacy.',
        },
        {
          question: 'Le Server peut-il fonctionner sur une machine sans écran ?',
          answer:
            'Oui. Installez Hearthscale Server en ligne de commande sous Linux ou Windows, ou exécutez-le avec Docker.',
        },
        {
          question: 'Combien coûte la licence Enterprise ?',
          answer:
            'L’accès anticipé est gratuit, y compris au travail. La licence Enterprise arrivera plus tard : 20 USD par utilisateur et par mois, ou 200 USD par utilisateur et par an.',
        },
      ],
    },
  },
};

export default messages;
