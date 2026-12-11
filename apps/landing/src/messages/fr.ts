import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - App d’IA locale gratuite pour Windows et Linux',
      description:
        'L’app d’IA locale gratuite pour Windows et Linux, pas seulement pour les développeurs. Modèles texte, voix, image, vidéo et musique, privés sur votre appareil.',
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
      title: 'IA privée sur site pour les entreprises - Hearthscale',
      description:
        'LLM privés et apps d’IA pour les entreprises, sur votre matériel. Un seul Server pour toute l’équipe, avec ou sans internet. 20 USD par utilisateur et par mois.',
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
      title: 'App d’IA hors ligne pour Windows et Linux - Hearthscale',
      description:
        'Utilisez l’IA sans internet. Hearthscale exécute les modèles de chat, voix, image, vidéo et musique sur votre appareil. Gratuit, pour Windows et Linux.',
    },
    private: {
      title: 'Chat IA privé sur votre propre appareil - Hearthscale',
      description:
        'IA privée pour le chat, la voix, l’image et la musique. Les modèles tournent sur votre appareil, où restent vos conversations et fichiers. Gratuit, sans compte.',
    },
    airGapped: {
      title: 'IA et LLM en réseau isolé (air gap) sur site - Hearthscale',
      description:
        'L’IA pour les réseaux isolés (air gap) et sur site. Hearthscale fonctionne sans connexion internet, et un seul Server fournit les modèles à toute une équipe.',
    },
    server: {
      title: 'Serveur IA maison pour tous vos appareils - Hearthscale',
      description:
        'Exécutez des modèles d’IA sur un appareil et utilisez-les sur tous les autres. Un serveur LLM auto-hébergé gratuit, chiffré de bout en bout, sans port à ouvrir.',
    },
    agent: {
      title: 'Agent IA local pour Windows et Linux - Hearthscale',
      description:
        'Ash est un agent IA local et un assistant personnel gratuit pour votre appareil. Demandez-lui de traiter vos fichiers, documents et code, avec un modèle local.',
    },
    codingTools: {
      title: 'Claude Code et Codex en local, gratuitement - Hearthscale',
      description:
        'Utilisez Claude Code ou Codex gratuitement avec un modèle local, sur l’un de vos appareils. Une commande sous Windows et Linux, sans modifier les outils.',
    },
    dictation: {
      title: 'Dictée vocale hors ligne pour Windows et Linux - Hearthscale',
      description:
        'Dictée vocale pour Windows et Linux : maintenez une touche, parlez, et un texte propre s’écrit dans tout programme, sur votre appareil. Gratuit, sans compte.',
    },
    meetingNotes: {
      title: 'Prise de notes IA gratuite en réunion sans bot - Hearthscale',
      description:
        'Prise de notes IA en réunion, sans bot : transcription en direct des deux côtés d’un appel et notes claires, sur votre appareil. Gratuit, pour Windows et Linux.',
    },
    imageGenerator: {
      title: 'Générateur d’image IA local, Windows et Linux - Hearthscale',
      description:
        'Créez et retouchez des images sur votre appareil avec Image studio et des modèles comme FLUX, Qwen-Image et Stable Diffusion. Gratuit, hors ligne, sans compte.',
    },
    imageEditor: {
      title: 'Retouche photo IA gratuite et hors ligne - Hearthscale',
      description:
        'Retouchez vos photos avec l’IA sur votre appareil : supprimez un objet, du texte ou l’arrière-plan, modifiez une partie, agrandissez. Gratuit, hors ligne.',
    },
    musicGenerator: {
      title: 'Générateur de musique IA gratuit - Hearthscale',
      description:
        'Créez des chansons en quelques mots avec Music studio, mixez-les sur des pistes et séparez tout morceau en stems. Gratuit et hors ligne, sous Windows et Linux.',
    },
    files: {
      title: 'Discutez avec vos documents et PDF hors ligne - Hearthscale',
      description:
        'Posez des questions sur vos fichiers PDF, Word, Excel et PowerPoint, sur votre appareil. Chaque réponse indique le fichier et la page. Gratuit et privé.',
    },
    run: {
      title: 'Quelle IA mon appareil peut-il faire tourner ? - Hearthscale',
      description:
        'Choisissez la VRAM et la mémoire vive de votre appareil pour voir les modèles d’IA locale recommandés, avec leur vitesse mesurée sur de vrais appareils.',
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
      dictation: {
        app: 'Dictation',
        line: 'Maintenez une touche enfoncée et parlez dans n’importe quel programme : les mots s’affichent là où vous écrivez. Choisissez le modèle de reconnaissance vocale, par exemple {0} ou {1}.',
        alt: 'Dictation en action : les mots prononcés s’affichent dans une petite fenêtre en bas de l’écran, puis là où vous écrivez',
      },
      ash: {
        app: 'Ash',
        line: 'Discutez, planifiez et travaillez sur vos fichiers avec Ash. Ash fonctionne avec le modèle de chat de votre choix : {0} et {1} sur un appareil équipé d’une carte graphique, ou {2} sur un {3}.',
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
        question: 'Qu’est-ce que l’IA locale ?',
        answer:
          'L’IA locale désigne des modèles d’IA qui s’exécutent sur votre propre appareil, et non sur les serveurs d’une entreprise. Vos prompts et vos fichiers restent chez vous, et les modèles fonctionnent sans connexion internet. Hearthscale Server télécharge et exécute des modèles locaux pour vous, et indique ceux que votre appareil peut exécuter.',
      },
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
          'Un appareil 64 bits sous Windows 10 ou 11, ou sous Linux. Une carte graphique accélère les modèles, mais elle n’est pas indispensable. Avant tout téléchargement, le Server indique quels modèles votre appareil peut exécuter.',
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
  landingApp: 'Voir {0} dans le Marketplace',
  landingGuide: 'Lire le guide complet',
  pictures: {
    modelApi:
      'Settings → Model API dans Hearthscale : l’API de modèles est activée, avec son adresse et son jeton, deux modèles de cet appareil, et Claude Code et Codex, chacun réglé sur Qwen 3.5 9B',
    imageEditor:
      'Image studio avec une image ouverte : au-dessus, les outils pour la marquer ou la prolonger, et en dessous, les mots qui disent ce qui doit changer',
  },
  sources: 'Sources',
  footer: {
    product: 'Produit',
    server: 'Hearthscale Server',
    models: 'Modèles',
    uses: 'Cas d’usage',
    dictation: 'Dictée vocale',
    meetingNotes: 'Notes de réunion IA',
    imageGenerator: 'Générateur d’image IA',
    imageEditor: 'Retouche photo IA',
    musicGenerator: 'Générateur de musique IA',
    agent: 'Agent IA local',
    codingTools: 'Claude Code en local',
    files: 'Discuter avec vos fichiers',
    offline: 'IA hors ligne',
    private: 'IA privée',
    airGapped: 'IA en réseau isolé',
    compare: 'Comparatifs',
    run: 'Quelle IA pour mon appareil ?',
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
    points: [
      {
        title: 'Des LLM privés pour toute l’équipe.',
        body: 'Exécutez Hearthscale Server sur votre machine la plus puissante, et chaque appareil Windows ou Linux équipé de Hearthscale utilise ses modèles. Chacun travaille avec Ash et les autres apps sur des modèles locaux, et rien n’est envoyé à un service cloud, sauf si vous en ajoutez un.',
      },
      {
        title: 'Sur site, avec ou sans internet.',
        body: 'Sur un même réseau, les appareils trouvent le Server par découverte locale et s’y connectent directement, sans compte ni accès à internet. Depuis un autre réseau, ils se connectent avec l’identifiant du Server (endpoint id).',
      },
      {
        title: 'Chiffré et approuvé, appareil par appareil.',
        body: 'Les connexions sont chiffrées de bout en bout avec iroh, et un appareil qui n’est pas connecté à votre compte nécessite votre accord sur le Server. Un appareil connecté peut utiliser les modèles, sans jamais accéder aux fichiers, aux processus ni aux identifiants de la machine qui héberge le Server.',
      },
      {
        title: 'Vos données restent en interne.',
        body: 'Avec des modèles locaux, les prompts, les fichiers et les enregistrements restent sur vos propres appareils, et nous ne les voyons jamais. Les données d’utilisation ne contiennent aucun contenu, et chaque appareil peut désactiver leur envoi dans Settings → Privacy.',
      },
      {
        title: 'Installez à votre façon.',
        body: 'Utilisez le programme d’installation sur chaque poste de travail, l’installation en une ligne sur un serveur sans écran, ou l’image Docker avec une carte graphique NVIDIA, AMD ou Intel.',
      },
      {
        title: 'Chaque app dans un bac à sable.',
        body: 'Les agents et les apps agissent sur l’appareil de chaque personne, dans un bac à sable, avec accès aux seuls dossiers que cette personne autorise, et au niveau d’autorisation défini pour chaque app. Sous Windows, le bac à sable nécessite Windows 11 24H2 avec la mise à jour d’août 2026.',
      },
    ],
    faqNote: 'Questions fréquentes sur Hearthscale pour les entreprises.',
    faq: [
      {
        question: 'Peut-on utiliser Hearthscale sur site, sans accès à internet ?',
        answer:
          'Oui. Installez Hearthscale, démarrez Hearthscale Server une fois avec une connexion pour que le Server télécharge les moteurs d’inférence, puis téléchargez vos modèles. Ensuite, plus rien n’a besoin d’internet, et les appareils d’un même réseau trouvent le Server par découverte locale.',
      },
      {
        question: 'Quels modèles peut-on utiliser ?',
        answer:
          'Tout modèle qu’un moteur d’inférence de Hearthscale Server peut exécuter, depuis Hugging Face ou vos propres fichiers : des modèles de chat comme Qwen et Gemma, et des modèles de transcription, de parole, d’image et de musique.',
      },
      {
        question: 'Hearthscale est-il conforme au RGPD ?',
        answer:
          'La conformité dépend de l’usage que votre organisation fait de Hearthscale. Avec des modèles locaux, les prompts, les fichiers et les enregistrements restent sur vos propres appareils, et nous ne les recevons jamais. Les données d’utilisation ne contiennent aucun contenu, et leur envoi peut être désactivé sur chaque appareil dans Settings → Privacy.',
      },
      {
        question: 'Hearthscale fonctionne-t-il sur Mac ?',
        answer:
          'Pas encore. Hearthscale fonctionne sous Windows 10 et 11 et sous Linux, en 64 bits. La version macOS arrive bientôt.',
      },
      {
        question: 'Combien coûte la licence Enterprise ?',
        answer:
          'L’accès anticipé est gratuit, y compris au travail. La licence Enterprise arrivera plus tard : 20 USD par utilisateur et par mois, ou 200 USD par utilisateur et par an.',
      },
    ],
  },
  run: {
    h1: 'Quels modèles d’IA votre appareil peut-il faire tourner ?',
    lead: 'Choisissez la mémoire de votre carte graphique et celle de votre appareil pour voir les modèles recommandés, avec leur taille et leur vitesse mesurée.',
    form: {
      label: 'Votre appareil',
      graphics: 'Mémoire graphique',
      none: 'Aucune ou puce graphique intégrée',
      memory: 'Mémoire',
      cards: 'Cartes graphiques',
      gigabytes: '{0} Go',
      card: '{0}, {1}',
      system: 'Mémoire vive',
    },
    kinds: {
      chat: 'Modèles de chat',
      transcription: 'Modèles de transcription',
      speech: 'Modèles de synthèse vocale',
      image: 'Modèles d’image',
      music: 'Modèles de musique',
      video: 'Modèles de vidéo',
    },
    fit: {
      whole: {
        label: 'Entièrement sur la carte graphique',
        tip: 'Votre carte graphique contient tout le modèle, avec la place nécessaire à son travail.',
      },
      part: {
        label: 'En partie sur la carte graphique',
        tip: 'Votre carte graphique contient une partie du modèle, et le reste est en mémoire vive, qui est plus lente.',
      },
      processor: {
        label: 'Sur le processeur',
        tip: 'Le modèle est en mémoire vive, et le processeur fait le travail.',
      },
    },
    speed: '{0} tokens par seconde',
    measured: 'Mesuré sur {0} appareils',
    open: 'Ouvrir dans Hearthscale',
    failed: 'Impossible de charger les modèles recommandés. Réessayez plus tard.',
    explain: {
      title: 'Ce qui détermine les modèles que votre appareil peut faire tourner',
      body: [
        'La mémoire. Pendant que vous utilisez un modèle, ses poids, c’est-à-dire les fichiers que vous téléchargez, restent en mémoire. Un modèle de chat y garde aussi son contexte : la conversation et les fichiers que vous lui donnez.',
        'Une carte graphique travaille le plus vite à partir de sa propre mémoire, aussi appelée VRAM. Hearthscale Server en réserve 512 Mo aux autres programmes, et le contexte d’un modèle de chat occupe 15 % de la taille de ses fichiers, au moins 1,5 Go. Lorsque la carte graphique ne peut pas contenir tout le modèle, le reste va en mémoire vive, qui est plus lente.',
        'Sans carte graphique, le processeur fait le travail, et Hearthscale ne recommande que des modèles que la moitié de la mémoire vive peut contenir. Une puce graphique intégrée partage la mémoire vive : c’est donc comme s’il n’y avait pas de carte graphique.',
        'La quantification stocke les poids avec une précision moindre. Une quantification plus basse demande moins de mémoire et d’espace disque, avec une certaine perte de qualité.',
        'Les modèles sont recommandés selon la même estimation que la liste Recommended de Hearthscale Server. Avant de charger un modèle, le Server planifie la mémoire d’après ce qui est libre à ce moment-là.',
      ],
      more: 'Comment le Server planifie un chargement',
    },
    sections: {
      '8-gb': {
        title: 'Modèles de chat pour 8 Go de VRAM',
        body: 'Les LLM locaux recommandés pour une carte graphique de 8 Go, avec 16 Go de mémoire vive. La carte peut contenir entièrement un modèle de chat de 6 Go au plus, avec la place nécessaire à son contexte.',
      },
      '12-gb': {
        title: 'Modèles de chat pour 12 Go de VRAM',
        body: 'Les LLM locaux recommandés pour une carte graphique de 12 Go, avec 32 Go de mémoire vive. La carte peut contenir entièrement un modèle de chat de 10 Go au plus, avec la place nécessaire à son contexte.',
      },
      '16-gb': {
        title: 'Modèles de chat pour 16 Go de VRAM',
        body: 'Les LLM locaux recommandés pour une carte graphique de 16 Go, avec 32 Go de mémoire vive. La carte peut contenir entièrement un modèle de chat d’environ 13 Go au plus, avec la place nécessaire à son contexte.',
      },
      '24-gb': {
        title: 'Modèles de chat pour 24 Go de VRAM',
        body: 'Les LLM locaux recommandés pour une carte graphique de 24 Go, avec 64 Go de mémoire vive. La carte peut contenir entièrement un modèle de chat d’environ 20 Go au plus, avec la place nécessaire à son contexte.',
      },
      'no-graphics-card': {
        title: 'Modèles de chat sans carte graphique',
        body: 'Les LLM locaux recommandés pour un appareil sans carte graphique, ou avec une puce graphique intégrée, et 16 Go de mémoire vive. La moitié de la mémoire vive, soit 8 Go, contient le modèle, et le processeur fait le travail.',
      },
    },
    speeds: {
      title: 'Comment les vitesses sont mesurées',
      body: [
        'Hearthscale Server mesure la vitesse d’écriture de chaque modèle de chat, et envoie la médiane du jour dans un rapport de performances quotidien tant que Share usage data est activé.',
        'Une vitesse est affichée lorsqu’au moins cinq appareils ont transmis des rapports sur ce modèle au cours des 30 derniers jours, tous sans carte graphique, tous avec une mémoire graphique dans la même tranche (jusqu’à 8, 12, 16 ou 24 Go, ou plus), ou tous avec la même carte graphique. Il s’agit de la médiane de leurs vitesses. Un rapport n’identifie aucun appareil : deux appareils comptent donc comme différents lorsque leur processeur, leur mémoire vive ou leur plus gros processeur graphique diffèrent. Si moins d’appareils ont transmis des rapports sur un modèle, aucune vitesse n’est encore affichée.',
      ],
      more: 'Ce que contient un rapport quotidien',
    },
    faqNote: 'Questions fréquentes sur l’IA locale et votre appareil.',
    faq: [
      {
        question: 'Puis-je faire tourner une IA sans carte graphique ?',
        answer:
          'Oui. Sans carte graphique, le processeur fait le travail en mémoire vive, ce qui est plus lent. Dans le formulaire de cette page, choisissez « Aucune ou puce graphique intégrée » pour voir les modèles recommandés pour votre mémoire.',
      },
      {
        question: 'Combien de VRAM faut-il pour un LLM local ?',
        answer:
          'Votre carte graphique doit contenir les fichiers du modèle et son contexte, qui occupe 15 % de la taille des fichiers et au moins 1,5 Go. Hearthscale Server réserve aussi 512 Mo de la carte aux autres programmes. Une carte de 8 Go peut donc contenir entièrement un modèle de chat de 6 Go au plus, et une carte de 24 Go, un modèle d’environ 20 Go. Lorsque la carte ne peut pas tout contenir, le reste va en mémoire vive, qui est plus lente.',
      },
      {
        question: 'Est-ce compatible avec les cartes graphiques AMD ?',
        answer:
          'Oui. Sous Windows et Linux, Hearthscale Server exécute les modèles sur les cartes graphiques AMD et Intel avec la version Vulkan de chaque moteur d’inférence qui en propose une. Sous Linux, le Server peut aussi installer la version ROCm de llama.cpp pour les cartes graphiques AMD.',
      },
      {
        question: 'Puis-je faire tourner une IA sur un ordinateur portable ?',
        answer:
          'Oui. Une puce graphique intégrée partage la mémoire vive : un portable qui en est équipé reçoit donc les recommandations pour un appareil sans carte graphique. Un portable doté de sa propre carte graphique reçoit celles qui correspondent à la mémoire de cette carte.',
      },
      {
        question: 'Que signifie « tokens par seconde » ?',
        answer:
          'Un token est un court fragment de texte, souvent une partie de mot. Une réponse s’écrit un token à la fois : le nombre de tokens par seconde indique donc la vitesse à laquelle elle s’affiche.',
      },
      {
        question: 'Puis-je exécuter un modèle qui ne figure pas sur cette page ?',
        answer:
          'Oui. Explore, dans Hearthscale Server, effectue des recherches dans tout Hugging Face, et l’indication sous chaque fichier montre si votre carte graphique peut le contenir. Tout modèle qu’un moteur d’inférence de Hearthscale Server peut exécuter est pris en charge.',
      },
      {
        question: 'Sur quels systèmes Hearthscale fonctionne-t-il ?',
        answer:
          'Un appareil 64 bits sous Windows 10 ou 11, ou sous Linux. La version macOS arrive bientôt.',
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
      h1: 'L’IA hors ligne sur votre appareil.',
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
          title: 'Découvrez ce que votre appareil peut exécuter.',
          body: 'Avant que vous téléchargiez un modèle, Hearthscale Server indique la mémoire qu’il nécessite et si votre carte graphique peut le contenir entièrement. Les cartes graphiques NVIDIA, AMD et Intel sont prises en charge, et sans carte graphique, le processeur fait le travail.',
        },
        {
          title: 'Partagez vos modèles sur votre réseau.',
          body: 'Exécutez Hearthscale Server sur votre appareil le plus puissant, et vos autres appareils pourront utiliser ses modèles. Sur un même réseau, aucun compte ni accès à internet n’est nécessaire.',
        },
      ],
      steps: {
        title: 'Du téléchargement à l’IA hors ligne.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale et installez-le sur votre appareil Windows ou Linux. Hearthscale Server, qui exécute les modèles, est inclus.',
          },
          {
            title: 'Téléchargez vos modèles.',
            body: 'Installez Ash depuis le Marketplace pour discuter, ainsi que toute autre app de votre choix, comme Dictation ou Image studio. Choisissez les modèles recommandés pour votre appareil et téléchargez-les tant que vous êtes encore en ligne.',
          },
          {
            title: 'Coupez la connexion.',
            body: 'Désactivez le Wi-Fi ou débranchez le câble réseau, puis posez une question à Ash. La réponse vient du modèle présent sur votre appareil.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur l’IA hors ligne.',
      faq: [
        {
          question: 'Hearthscale fonctionne-t-il sans connexion internet ?',
          answer:
            'Oui. Une fois Hearthscale et un modèle installés, vous pouvez couper la connexion. Vos conversations, vos apps et vos modèles continuent de fonctionner.',
        },
        {
          question: 'Existe-t-il une application d’IA hors ligne pour Windows ?',
          answer:
            'Oui. Hearthscale fonctionne sous Windows 10 et 11 et sous Linux 64 bits. Une fois vos modèles téléchargés, vous pouvez discuter, dicter, transcrire des enregistrements et créer des images et de la musique sans connexion internet.',
        },
        {
          question: 'Peut-on utiliser ChatGPT hors ligne ?',
          answer:
            'Non. ChatGPT s’exécute sur les serveurs d’OpenAI et nécessite une connexion internet. Avec Hearthscale, vous discutez avec un modèle comme Qwen ou Gemma sur votre propre appareil, sans aucune connexion.',
        },
        {
          question: 'Qu’est-ce qui nécessite une connexion internet ?',
          answer:
            'L’installation de Hearthscale et son premier démarrage, ainsi que le téléchargement des modèles, des apps et des mises à jour. La navigation web, les connecteurs et les services cloud en nécessitent une également.',
        },
        {
          question: 'Quels modèles puis-je utiliser hors ligne ?',
          answer:
            'Tout modèle pris en charge par un moteur d’inférence de Hearthscale Server : des modèles de chat comme Qwen et Gemma, et des modèles de parole, d’image, de musique et de vidéo. Avant tout téléchargement, le Server indique quels modèles votre appareil peut exécuter.',
        },
        {
          question: 'Combien de mémoire faut-il pour un modèle d’IA hors ligne ?',
          answer:
            'Un modèle de chat a besoin de mémoire pour ses fichiers et pour la conversation. En 4 bits, les fichiers occupent environ 0,6 Go par milliard de paramètres : une carte graphique de 8 Go peut donc contenir entièrement un modèle de chat d’environ 9 milliards de paramètres. Sans carte graphique, avec 16 Go de mémoire vive, le processeur exécute un modèle de 8 Go au plus.',
        },
        {
          question: 'Faut-il un appareil puissant ?',
          answer:
            'Non. Une carte graphique accélère les modèles, mais elle n’est pas indispensable. Les petits modèles fonctionnent sur un ordinateur portable ordinaire.',
        },
        {
          question: 'Peut-on créer des images et de la musique hors ligne ?',
          answer:
            'Oui. Installez Image studio ou Music studio depuis le Marketplace, et téléchargez un modèle pour chacune tant que vous êtes en ligne. Ensuite, vous créez et modifiez des images et des chansons sur votre appareil, sans connexion.',
        },
        {
          question: 'Hearthscale est-il gratuit ?',
          answer:
            'Oui. Hearthscale et les apps créées par Hearthscale sont gratuits, sans compte requis.',
        },
      ],
    },
    private: {
      h1: 'Un chat IA privé, sur votre propre appareil.',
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
          question: 'L’IA locale est-elle sûre ?',
          answer:
            'Vos données restent sur votre appareil, et Hearthscale limite ce que les apps peuvent faire. Chaque app s’exécute dans un bac à sable et n’a accès qu’aux fichiers et dossiers que vous lui confiez, et vous choisissez un niveau d’autorisation pour chaque app. Sous Windows, le bac à sable nécessite Windows 11 24H2 avec la mise à jour d’août 2026. Un appareil qui utilise les modèles de votre Server n’a jamais accès aux fichiers de cette machine.',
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
            'L’installation de Hearthscale, le premier démarrage de Hearthscale Server, qui télécharge alors les moteurs d’inférence adaptés à votre matériel, et le téléchargement des modèles, des apps et des mises à jour. Ensuite, Hearthscale fonctionne sans connexion.',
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
    server: {
      h1: 'Un serveur IA maison pour tous vos appareils.',
      lead: [
        'Exécutez des modèles d’IA sur votre appareil le plus puissant, et utilisez-les depuis tous les autres.',
        'Gratuit, chiffré de bout en bout, sans port à ouvrir.',
      ],
      points: [
        {
          title: 'Aucun port à ouvrir.',
          body: 'Vos appareils se connectent au Server avec un chiffrement de bout en bout : seuls ces deux appareils peuvent lire ce qu’ils s’envoient. Vous n’ouvrez aucun port sur votre box ou votre routeur. À la maison, un appareil trouve le Server sur le réseau local, sans compte ni connexion internet. Depuis n’importe quel autre endroit, les appareils se connectent via un relais public qui ne peut pas lire ce qui y transite.',
        },
        {
          title: 'Vous approuvez chaque nouvel appareil.',
          body: 'Chaque appareil sur lequel vous vous connectez à votre compte Hearthscale est approuvé une fois, dans votre navigateur, puis utilise le Server sans autre réglage. Tout autre appareil doit d’abord en faire la demande : la fenêtre du Server affiche le nom de l’appareil ainsi que le début et la fin de son identifiant, et vous choisissez Allow ou Deny. Revoke met fin immédiatement à l’accès d’un appareil.',
        },
        {
          title: 'Vos modèles, jamais vos fichiers.',
          body: 'Un appareil connecté peut lister les modèles du Server et leur envoyer des prompts. Il n’a accès ni aux fichiers, ni aux commandes, ni aux mots de passe ou autres identifiants de l’appareil qui héberge le Server. Les apps et les outils de leurs agents s’exécutent toujours sur l’appareil que vous utilisez.',
        },
        {
          title: 'Tous les types de modèles au même endroit.',
          body: 'Hearthscale Server télécharge, charge et exécute les modèles de toutes vos apps : chat, vision, transcription, parole, image, musique et vidéo. Explore effectue des recherches sur Hugging Face et indique si votre carte graphique peut contenir chaque fichier. Le Server installe la version de chaque moteur d’inférence, le programme qui exécute un modèle, adaptée à votre matériel.',
        },
        {
          title: 'Un serveur maison sans écran.',
          body: 'Sous Linux ou Windows, une seule commande installe le Server avec hearthd, la commande du terminal, qui peut aussi démarrer le Server à chaque ouverture de session. Sur un serveur maison ou un NAS, exécutez le Server dans Docker, avec une carte graphique NVIDIA, AMD ou Intel, ou sur le processeur seul. Vous le configurez une fois, dans un navigateur.',
        },
        {
          title: 'Gérez-le depuis n’importe quel appareil.',
          body: 'Ouvrez la fenêtre du Server de votre serveur maison dans Hearthscale, sur votre ordinateur portable. Elle fonctionne exactement comme celle de l’appareil du Server : téléchargez, chargez et supprimez des modèles, et changez de version de moteur d’inférence. Lorsqu’une app d’un autre appareil a besoin d’un modèle, rien n’est téléchargé avant que vous approuviez la demande dans la fenêtre du Server.',
        },
      ],
      steps: {
        title: 'Configurez votre serveur IA maison.',
        items: [
          {
            title: 'Installez le Server.',
            body: 'Sur l’appareil qui a la carte graphique la plus puissante et le plus de mémoire, installez Hearthscale, ou Hearthscale Server seul. Sur un appareil sans écran, utilisez l’installation en une ligne ou Docker. Le premier démarrage télécharge les moteurs d’inférence de cet appareil : une connexion internet est donc nécessaire une fois.',
          },
          {
            title: 'Téléchargez un modèle.',
            body: 'Ouvrez Explore dans la fenêtre du Server. Recommended affiche d’abord les modèles adaptés à cet appareil. Choisissez un modèle et un fichier, puis Download.',
          },
          {
            title: 'Connectez vos autres appareils.',
            body: 'Connectez-vous au même compte Hearthscale sur chaque appareil, ou ajoutez le Server dans Settings → Providers → Add a device et choisissez Allow sur le Server. Dans le sélecteur de modèle, les modèles du Server affichent On suivi du nom de l’appareil, par exemple On homelab.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur Hearthscale Server.',
      faq: [
        {
          question: 'Qu’est-ce qu’un serveur IA maison ?',
          answer:
            'Un serveur IA maison est un appareil, chez vous, qui exécute des modèles d’IA pour vos autres appareils : un ordinateur portable peut ainsi utiliser des modèles plus grands que ceux qu’il pourrait exécuter lui-même. On parle aussi de serveur LLM auto-hébergé : un LLM, ou grand modèle de langage, est le type de modèle qui se trouve derrière un chat. Avec Hearthscale, tout appareil Windows ou Linux 64 bits équipé de Hearthscale Server peut jouer ce rôle, comme un ordinateur de bureau doté d’une carte graphique puissante, un mini PC ou un NAS.',
        },
        {
          question: 'Comment utiliser un LLM local depuis un autre appareil ?',
          answer:
            'Installez Hearthscale sur l’autre appareil. Connectez-vous au même compte Hearthscale sur les deux, ou ajoutez le Server avec l’identifiant (endpoint id) affiché dans la fenêtre du Server, puis autorisez-y le nouvel appareil. Choisissez ensuite l’un des modèles du Server dans une conversation : les réponses viennent du Server.',
        },
        {
          question: 'Puis-je utiliser mon serveur IA maison hors de chez moi ?',
          answer:
            'Oui. Un appareil connecté à votre compte accède au Server depuis n’importe quel réseau, sans port à ouvrir ni VPN à configurer. Un appareil qui n’est pas connecté à votre compte a besoin de l’identifiant du Server (endpoint id), qui réunit l’adresse et la clé, à retrouver dans API & access, dans la fenêtre du Server. L’appareil du Server doit rester allumé, éveillé et connecté.',
        },
        {
          question: 'Le Server propose-t-il une API LLM locale ?',
          answer:
            'Oui. Les autres programmes de l’appareil du Server peuvent utiliser les modèles via une API compatible OpenAI, à l’adresse http://127.0.0.1:7283/v1, avec le jeton indiqué dans API & access. Cette adresse ne fonctionne que sur cet appareil : les autres appareils utilisent le Server via Hearthscale. L’API prend en charge Chat Completions et la Responses API d’OpenAI, ainsi que la Messages API d’Anthropic.',
        },
        {
          question: 'Puis-je exécuter le Server dans Docker ?',
          answer:
            'Oui. L’image hearthscale/server fonctionne sur les appareils x86 64 bits (x64) et conserve les modèles et les réglages dans un seul volume. Pour une carte graphique NVIDIA, installez NVIDIA Container Toolkit sur l’hôte ; pour une carte AMD ou Intel, donnez au conteneur l’accès à /dev/dri. Sans carte graphique, les modèles s’exécutent sur le processeur.',
        },
        {
          question: 'De quel matériel un serveur IA maison a-t-il besoin ?',
          answer:
            'Un appareil 64 bits sous Windows 10 ou 11, ou sous Linux, qui reste allumé : un appareil en veille ne peut pas répondre. Plus la carte graphique a de mémoire, plus les modèles qu’elle peut contenir sont grands, et Explore indique si elle peut contenir chaque fichier avant que vous le téléchargiez. Sans carte graphique, les modèles s’exécutent sur le processeur.',
        },
        {
          question: 'Hearthscale Server fonctionne-t-il sur Mac ?',
          answer:
            'Pas encore. Hearthscale Server fonctionne sous Windows 10 et 11 et sous Linux, en 64 bits.',
        },
        {
          question: 'Hearthscale Server est-il gratuit ?',
          answer:
            'Oui, comme Hearthscale, et sans compte. Pendant l’accès anticipé, le Server est gratuit, y compris au travail.',
        },
      ],
    },
    agent: {
      h1: 'Un agent IA local pour votre appareil.',
      lead: [
        'Demandez à Ash, un agent IA gratuit, de travailler sur vos fichiers, vos documents et votre code.',
        'En toute confidentialité, avec un modèle sur votre propre appareil.',
      ],
      points: [
        {
          title: 'Un agent IA qui s’exécute en local.',
          body: 'Ash utilise un modèle de chat capable d’utiliser des outils, par exemple pour lire un fichier ou exécuter une commande, sur cet appareil ou sur un autre appareil équipé de Hearthscale Server. Avec un modèle local, vos prompts et vos fichiers restent sur vos appareils, et vous pouvez travailler sans connexion internet. Seules la recherche web et les connecteurs vers des services en ligne en ont besoin.',
        },
        {
          title: 'Interrogez vos fichiers et vos chiffres.',
          body: 'Ash lit les fichiers de votre dossier personnel et des dossiers que vous joignez à une conversation. Pour un total, une moyenne ou un graphique, Ash écrit un court programme Python qui lit le fichier CSV ou la feuille de calcul, puis donne le chiffre avec la période et le nombre de lignes sur lesquels il repose. Essayez « Combien ai-je dépensé en courses le mois dernier ? L’export est dans Téléchargements. »',
        },
        {
          title: 'Créez des documents et rangez vos dossiers.',
          body: 'Demandez un fichier Word, Excel ou PowerPoint : Ash le crée, puis relit le fichier enregistré pour le comparer à votre demande. Pour ranger un dossier, Ash trie les fichiers par type, repère les doublons d’après leur contenu et compte les fichiers à la fin, pour qu’aucun ne se perde. Ash ne supprime un doublon que si vous le demandez. Essayez « Range les factures de mon dossier Téléchargements dans un dossier nommé Factures. »',
        },
        {
          title: 'Des recherches sur le web, avec leurs sources.',
          body: 'Avec l’app Browser, installée avec Ash, une question se divise en deux à cinq sous-questions, et Ash lit des pages web pour chacune. Un résultat ne figure dans le rapport que si la citation qui l’appuie se trouve sur une page lue par Ash, et chaque résultat renvoie vers cette page. Essayez « Fais une recherche sur l’efficacité des pompes à chaleur dans les maisons anciennes équipées de radiateurs. »',
        },
        {
          title: 'Un agent de code local.',
          body: 'Donnez à Ash un dossier de dépôt avec un accès en lecture et en écriture, puis décrivez la modification et la façon de la vérifier. Examinez les changements dans Diff, commentez des lignes pour votre prochain message, et lancez vos propres commandes dans Terminal, à côté de la conversation. Essayez « Trouve où sont configurés les délais d’expiration des requêtes, améliore le message d’erreur et montre les fichiers modifiés. »',
        },
        {
          title: 'Un bac à sable, et des niveaux d’autorisation à votre choix.',
          body: 'Les commandes s’exécutent dans un bac à sable qui les limite aux dossiers dans lesquels Ash travaille. Au niveau Supervised, celui d’une nouvelle installation, Ash vous demande votre accord avant chaque étape qui sort de l’accès que vous avez donné. Au niveau Auto, une vérification examine cette étape et la refuse si elle n’est pas validée ; au niveau Full access, l’étape s’exécute.',
        },
      ],
      steps: {
        title: 'De l’installation à une première tâche.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale pour Windows ou Linux et suivez les premières étapes. Téléchargez un modèle recommandé lorsque la configuration vous en propose un, ou plus tard depuis le sélecteur de modèle.',
          },
          {
            title: 'Installez Ash.',
            body: 'Choisissez Marketplace dans la barre latérale, ouvrez Ash et choisissez Install. Le Browser est fourni avec Ash pour la recherche web ; désactivez-le sur la fiche d’installation si vous n’en voulez pas.',
          },
          {
            title: 'Confiez une tâche à Ash.',
            body: 'Choisissez un modèle en bas à droite du champ de saisie, tapez une demande et appuyez sur Entrée. Commencez par une tâche dont le résultat est facile à vérifier, comme « Aide-moi à prévoir trois dîners avec du riz, des épinards, des citrons et des pois chiches. »',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur Ash et les agents IA locaux.',
      faq: [
        {
          question: 'Existe-t-il un agent IA gratuit pour Windows ?',
          answer:
            'Oui. Ash est gratuit, comme Hearthscale et les autres apps créées par Hearthscale, et fonctionne sous Windows 10 et 11 et sous Linux. Aucun compte n’est nécessaire, et l’accès anticipé est gratuit pour tous, y compris au travail.',
        },
        {
          question: 'Quels modèles Ash peut-il utiliser ?',
          answer:
            'Tout modèle de chat capable d’utiliser des outils : sur cet appareil, sur un autre appareil équipé de Hearthscale Server, dans Ollama ou LM Studio, ou chez un service cloud que vous ajoutez. Dans Explore, dans la fenêtre du Server, une icône sur chaque modèle indique s’il peut utiliser des outils. Avec un service cloud, ce que vous envoyez est transmis à ce service.',
        },
        {
          question: 'De quoi ai-je besoin pour utiliser un agent IA local ?',
          answer:
            'Windows 10 ou 11, ou Linux, sur un appareil 64 bits. Une carte graphique est facultative ; avec une carte graphique, les réponses arrivent plus vite. Sous Windows, le bac à sable des commandes nécessite Windows 11 24H2 avec la mise à jour d’août 2026 ou une version ultérieure. Sur une version plus ancienne, Settings → Permissions affiche Not enforced, et les commandes s’exécutent avec vos propres droits d’accès.',
        },
        {
          question: 'Ash fonctionne-t-il hors ligne ?',
          answer:
            'Oui, avec un modèle local. Les questions sur vos fichiers, vos chiffres, vos documents et votre code fonctionnent sans connexion internet. La recherche web en nécessite une, tout comme les connecteurs vers des services en ligne et les modèles cloud.',
        },
        {
          question: 'Ash peut-il contrôler ma souris ou d’autres programmes ?',
          answer:
            'Non. Ash ne déplace pas la souris et n’utilise pas les fenêtres des autres programmes. Ash travaille avec des fichiers, des commandes dans le bac à sable et l’app Browser, où Ash peut cliquer et saisir du texte dans des pages web, dans un onglet que vous pouvez ouvrir à côté de la conversation.',
        },
        {
          question: 'Ash fonctionne-t-il sur Mac ?',
          answer:
            'Pas encore. Hearthscale et Ash fonctionnent sous Windows 10 et 11 et sous Linux, en 64 bits.',
        },
        {
          question: 'Ash peut-il exécuter des tâches planifiées ?',
          answer:
            'Oui, avec l’app gratuite Schedules. Demandez-le dans une conversation, par exemple « Tous les vendredis à 17 h, liste les tâches non terminées de mes notes dans Documents », ou créez la tâche dans Schedules. Les tâches s’exécutent tant que Hearthscale est lancé, même lorsque la fenêtre est fermée.',
        },
        {
          question: 'Ash se souvient-il des choses d’une conversation à l’autre ?',
          answer:
            'Oui, dans un projet. Ash y garde des notes sur votre travail et les lit au début de chaque conversation de ce projet. Consultez, modifiez ou désactivez ces notes dans Settings → Memory.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code et Codex avec des modèles locaux.',
      lead: [
        'Utilisez votre agent de code avec un modèle de cet appareil ou de l’un de vos autres appareils.',
        'Gratuit, en une seule commande, et votre propre configuration reste inchangée.',
      ],
      points: [
        {
          title: 'Un modèle local à la place d’un modèle cloud.',
          body: 'Claude Code et Codex envoient leurs requêtes à un modèle de votre Hearthscale Server, et non à Anthropic ou à OpenAI. Vos prompts, vos fichiers et les réponses du modèle restent sur vos appareils. L’outil envoie le jeton de l’API de modèles, et non vos identifiants Claude ou ChatGPT : les limites d’utilisation de votre abonnement ne s’appliquent donc pas.',
        },
        {
          title: 'Le modèle sur un appareil, l’outil sur un autre.',
          body: 'Gardez le modèle sur un ordinateur de bureau doté d’une carte graphique puissante, et travaillez sur un ordinateur portable. L’outil lit et modifie les fichiers, et exécute ses commandes, sur l’appareil que vous utilisez. Seules ses requêtes au modèle partent vers l’autre appareil, par la connexion chiffrée que Hearthscale utilise déjà entre vos appareils, sans port à ouvrir. Cet autre appareil n’obtient aucun accès à vos fichiers, à vos commandes ni à vos identifiants.',
        },
        {
          title: 'Depuis Settings, ou en une commande.',
          body: 'Dans Settings → Model API, choisissez un modèle sur la fiche de Claude Code ou de Codex, puis Open in a folder…, et sélectionnez le dossier de votre projet. Votre application de terminal par défaut s’ouvre dans ce dossier, et l’outil y fonctionne avec ce modèle. Dans un terminal, hearthscale launch claude et hearthscale launch codex font la même chose.',
        },
        {
          title: 'Votre configuration reste inchangée.',
          body: 'Hearthscale ne modifie aucun fichier de ces deux outils et ne configure que l’outil qu’il lance. Si vous lancez claude ou codex directement, ils conservent votre configuration et votre compte habituels.',
        },
        {
          title: 'Le contexte du modèle, à chaque lancement.',
          body: 'Au lancement d’un outil, Hearthscale lui transmet le contexte du modèle : celui avec lequel le modèle est chargé, ou celui que le Server du modèle prévoit dans la mémoire libre. L’outil compacte alors une longue conversation avant que le Server ne la refuse.',
        },
        {
          title: 'Pour tout programme qui accepte une URL de base.',
          body: 'L’API de modèles prend en charge Chat Completions et la Responses API d’OpenAI, ainsi que la Messages API d’Anthropic, à l’adresse http://127.0.0.1:7286, avec un jeton. Tout programme qui vous permet de définir une URL de base pour l’API d’OpenAI ou celle d’Anthropic peut ainsi utiliser vos modèles, tant que Hearthscale est lancé.',
        },
      ],
      steps: {
        title: 'De l’installation à une première tâche.',
        items: [
          {
            title: 'Installez Hearthscale et un modèle.',
            body: 'Téléchargez Hearthscale pour Windows ou Linux et suivez les premières étapes. Téléchargez ensuite un modèle de chat capable d’utiliser des outils : dans Explore, dans la fenêtre du Server, une icône sur un résultat indique que le modèle peut utiliser des outils.',
          },
          {
            title: 'Installez Claude Code ou Codex.',
            body: 'Installez chaque outil en suivant les instructions de son éditeur. Hearthscale trouve chacun d’eux par sa commande, claude ou codex. Après l’installation d’un outil, ouvrez un nouveau terminal.',
          },
          {
            title: 'Lancez l’outil dans votre projet.',
            body: 'Ouvrez Settings → Model API et activez Let programs on this device use your models. Choisissez un modèle sur la fiche de l’outil, puis Open in a folder…, et sélectionnez le dossier de votre projet. Vous pouvez aussi exécuter hearthscale launch claude dans ce dossier.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur Claude Code, Codex et les modèles locaux.',
      faq: [
        {
          question: 'Puis-je utiliser Claude Code avec un modèle local ?',
          answer:
            'Oui. Hearthscale Server prend en charge la Messages API d’Anthropic, celle qu’utilise Claude Code. Activez l’API de modèles dans Settings → Model API, puis lancez Claude Code depuis cette page ou avec hearthscale launch claude : ses requêtes sont alors envoyées au modèle que vous choisissez.',
        },
        {
          question: 'Claude Code est-il gratuit avec un modèle local ?',
          answer:
            'Hearthscale, Hearthscale Server et l’API de modèles sont gratuits, et un modèle local ne coûte rien par requête. Claude Code envoie le jeton de l’API de modèles, et non vos identifiants Claude : les limites d’utilisation de votre abonnement ne s’appliquent donc pas.',
        },
        {
          question: 'Quel modèle local utiliser avec Claude Code ?',
          answer:
            'Un modèle de chat capable d’utiliser des outils, avec un contexte d’environ 64 000 tokens ou plus. Claude Code et Codex fonctionnent par appels d’outils et envoient de longues instructions à chaque requête. Un modèle plus petit, ou une quantification plus légère de ce modèle, laisse de la place pour un contexte plus long sur la même carte graphique.',
        },
        {
          question: 'Puis-je utiliser un modèle d’un autre appareil ?',
          answer:
            'Oui. L’API de modèles sert les modèles de chat de chaque Hearthscale Server qu’utilise cet appareil : les Servers de votre compte, et les Servers que vous avez ajoutés et qui ont autorisé cet appareil. L’identifiant d’un modèle situé sur un autre appareil contient le nom de celui-ci, par exemple qwen3.6-35b-a3b@desk. Cet autre appareil doit être allumé, et son Server lancé.',
        },
        {
          question: 'Codex fonctionne-t-il aussi avec des modèles locaux ?',
          answer:
            'Oui. Codex utilise la Responses API de l’API de modèles, via un fournisseur nommé hearthscale que hearthscale launch codex transmet sous forme d’options --config. Ces options ne valent que pour ce lancement, et codex lancé directement conserve votre configuration habituelle.',
        },
        {
          question: 'Claude Code envoie-t-il encore quelque chose à Anthropic ?',
          answer:
            'Vos prompts, vos fichiers et les réponses du modèle ne sont envoyés qu’à vos Servers. Claude Code effectue toutefois encore quelques requêtes qui lui sont propres, comme les métriques d’utilisation et la recherche de mises à jour. Le guide complet indique les deux réglages qui les désactivent.',
        },
        {
          question: 'Les demandes d’autorisation de Claude Code s’appliquent-elles toujours ?',
          answer:
            'Oui. Claude Code et Codex s’exécutent comme vos propres programmes, en dehors du bac à sable et des niveaux d’autorisation de Hearthscale, et leurs propres demandes d’autorisation s’appliquent.',
        },
        {
          question: 'Cela fonctionne-t-il sur Mac ?',
          answer:
            'Pas encore. Hearthscale fonctionne sous Windows 10 et 11 et sous Linux, en 64 bits.',
        },
      ],
    },
    dictation: {
      h1: 'La dictée vocale qui fonctionne hors ligne.',
      lead: [
        'Maintenez une touche enfoncée et parlez : le texte s’affiche là où vous écrivez.',
        'Convertissez votre voix en texte gratuitement, sous Windows et Linux, sur votre appareil.',
      ],
      points: [
        {
          title: 'De la voix au texte, dans tout programme.',
          body: 'Maintenez Ctrl+Shift+Space dans un document, un e-mail, une messagerie ou un terminal, et parlez. Relâchez : le texte s’affiche là où vous écriviez. Avec un modèle de reconnaissance vocale en streaming, les mots s’affichent pendant que vous parlez. Choisissez d’autres touches dans Settings, ou une seule touche, comme Right Ctrl.',
        },
        {
          title: 'Reconnaissance vocale hors ligne.',
          body: 'Hearthscale Server exécute le modèle de reconnaissance vocale sur votre appareil : vous pouvez dicter sans connexion internet. Le son reste en mémoire jusqu’à l’affichage du texte suivant. Un modèle cloud n’est utilisé que si vous en choisissez un pour Dictation.',
        },
        {
          title: 'Un texte propre, pas une transcription brute.',
          body: 'Clean up supprime les mots de remplissage et les faux départs, conserve votre dernière correction et rectifie la ponctuation, avec un modèle de chat sur votre appareil. Le style s’adapte au programme dans lequel vous écrivez : une messagerie, un e-mail ou un outil de développement. Sans modèle de chat, les sons comme « euh » et « hmm » sont tout de même supprimés.',
        },
        {
          title: 'Vos noms et vos termes, bien orthographiés.',
          body: 'Ajoutez au dictionnaire les noms et les termes que vous prononcez. Pour un mot toujours mal transcrit, écrivez une ligne comme « Parakeet = para keet ». Avec un modèle de reconnaissance vocale qui prend en charge la traduction, Translate to English vous donne un texte en anglais à partir de n’importe quelle langue.',
        },
        {
          title: 'Choisissez votre modèle de reconnaissance vocale.',
          body: 'Choisissez vos langues, et la liste affiche les modèles de reconnaissance vocale correspondants, comme Whisper et Parakeet. Chaque ligne indique une note de A à F pour les erreurs, et le temps qu’ont pris 30 secondes de parole sur un matériel de référence. Get more models ouvre Hearthscale Server, avec les modèles de reconnaissance vocale de vos langues.',
        },
        {
          title: 'La dictée vocale sous Linux.',
          body: 'Dictation fonctionne sous X11 et Wayland. La première fois, saisissez votre mot de passe pour donner à Hearthscale l’accès au clavier. Le texte est inséré via le presse-papiers, qui est rétabli un instant plus tard. Dans un terminal, Right Ctrl ou un bouton de la souris convient bien comme touche, car il n’y tape rien.',
        },
      ],
      steps: {
        title: 'Commencez à dicter en trois étapes.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale pour Windows 10 ou 11, ou pour Linux. Hearthscale est gratuit, ne nécessite aucun compte et inclut Hearthscale Server, qui exécute le modèle de reconnaissance vocale.',
          },
          {
            title: 'Installez Dictation.',
            body: 'Dans Hearthscale, ouvrez le Marketplace, choisissez Dictation, puis Install. Dictation est gratuit, et il n’y a aucune fenêtre à ouvrir : les touches fonctionnent dans tous les programmes.',
          },
          {
            title: 'Téléchargez un modèle et parlez.',
            body: 'Téléchargez le modèle de reconnaissance vocale que l’introduction propose pour votre langue, et un modèle de chat pour Clean up si vous le souhaitez. Maintenez ensuite Ctrl+Shift+Space, parlez, puis relâchez.',
          },
        ],
      },
      compare: {
        title: 'Dictation face aux autres outils.',
        note: 'D’après les pages de chaque éditeur, consultées le 16 novembre 2026. La saisie vocale est fournie avec Windows, Wispr Flow fonctionne aussi sur Mac et sur téléphone, et Dragon permet aussi de piloter l’appareil à la voix.',
        columns: ['Dictation', 'Saisie vocale de Windows', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'Où la parole devient texte',
            cells: [
              'Sur votre appareil',
              'Sur le service en ligne de Microsoft',
              'Dans le cloud de Wispr',
              'Sur l’appareil',
            ],
          },
          {
            label: 'Sans connexion internet',
            cells: [
              'Fonctionne',
              'Ne fonctionne pas',
              'Ne fonctionne pas',
              'Fonctionne une fois activé',
            ],
          },
          {
            label: 'Systèmes',
            cells: ['Windows et Linux', 'Windows', 'Mac, Windows, iPhone et Android', 'Windows'],
          },
          {
            label: 'Prix',
            cells: [
              'Gratuit',
              'Inclus dans Windows',
              'Gratuit avec une limite de mots par semaine, ou 15 USD par mois',
              'Licence payante',
            ],
          },
          {
            label: 'Commandes vocales',
            cells: [
              'Non',
              'Corrections, comme « supprimer ceci »',
              'Réécriture du texte sélectionné, avec Pro',
              'Commandes et macros pour tout programme',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft : utiliser la saisie vocale sur votre PC',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow : tarifs', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow : contrôle des données', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow : utiliser Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance : Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance : fiche technique de Dragon Professional v16',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur la dictée vocale.',
      faq: [
        {
          question: 'Existe-t-il un logiciel de dictée vocale gratuit pour Windows ?',
          answer:
            'Oui. Dictation est gratuit, tout comme Hearthscale, et sans compte. Les deux fonctionnent sous Windows 10 et 11 et sous Linux, en 64 bits.',
        },
        {
          question: 'La reconnaissance vocale fonctionne-t-elle hors ligne sous Windows 11 ?',
          answer:
            'Avec Dictation, oui : une fois le modèle de reconnaissance vocale téléchargé, vous pouvez couper la connexion internet. La saisie vocale de Windows, qui s’ouvre avec les touches Windows+H, nécessite une connexion, car elle utilise la reconnaissance vocale en ligne de Microsoft.',
        },
        {
          question: 'Comment dicter du texte sur mon appareil ?',
          answer:
            'Maintenez Ctrl+Shift+Space partout où vous pouvez écrire, d’un traitement de texte à un navigateur ou un terminal, puis parlez et relâchez. Un champ de mot de passe n’est jamais lu, et les mots que vous y dictez n’apparaissent pas dans History.',
        },
        {
          question: 'Dans quelles langues puis-je dicter ?',
          answer:
            'Dans les langues du modèle de reconnaissance vocale que vous choisissez. Choisissez vos langues sous Models dans Settings → Apps → Dictation, et la liste affiche les modèles correspondants. L’app Hearthscale elle-même est en anglais.',
        },
        {
          question: 'Faut-il une carte graphique pour la reconnaissance vocale ?',
          answer:
            'Non. Hearthscale Server exécute les modèles Whisper sur le processeur. Une carte graphique accélère le nettoyage du texte par un modèle de chat.',
        },
        {
          question: 'La dictée vocale fonctionne-t-elle sous Wayland ?',
          answer:
            'Oui. Les touches fonctionnent de la même façon sous X11 et Wayland. Sous Wayland, le programme au premier plan n’est pas connu : le style du texte n’est donc pas adapté à ce programme.',
        },
        {
          question: 'Où est conservé l’historique de mes dictées ?',
          answer:
            'Sur votre appareil. History conserve chaque dictée pour que vous puissiez la copier à nouveau, et s’ouvre depuis Settings ou l’icône de la zone de notification. Désactivez Keep history, et l’historique est supprimé.',
        },
        {
          question: 'Existe-t-il une version pour Mac ?',
          answer:
            'Pas encore. Hearthscale est disponible pour Windows 10 et 11 et pour Linux, en 64 bits.',
        },
      ],
    },
    meetingNotes: {
      h1: 'Prise de notes IA en réunion, sans bot dans l’appel.',
      lead: [
        'Chaque mot transcrit au fil de la parole, et des notes claires à la fin de la réunion.',
        'Sur votre appareil, pour Windows et Linux. Gratuit, sans compte.',
      ],
      points: [
        {
          title: 'Une prise de notes IA sans bot.',
          body: 'Les deux côtés d’un appel sont captés via votre microphone et le son que diffuse votre appareil. Rien ne rejoint la réunion : toute application d’appel fonctionne, tout comme une réunion en salle. Lorsqu’une application d’appel commence à utiliser votre microphone, il vous est proposé de prendre des notes.',
        },
        {
          title: 'Des notes à l’image de votre réunion.',
          body: 'Notez de courts points sous My notes pendant que les participants parlent, puis choisissez Stop. Vos points et la transcription deviennent des notes organisées selon les sections d’un type de réunion, comme un tête-à-tête ou un appel commercial. Vos propres mots restent tels que vous les avez écrits, et l’heure indiquée après chaque ligne ajoutée ouvre ce moment de la transcription.',
        },
        {
          title: 'Une transcription en direct, avec les noms.',
          body: 'Chaque ligne s’affiche au fil de la parole, avec qui l’a prononcée et quand. Nommez un intervenant une fois, et toutes ses lignes prennent ce nom. Distinguer les voix nécessite un modèle d’identification des intervenants, appelé modèle de diarisation, qui est facultatif.',
        },
        {
          title: 'Interrogez une réunion, ou toutes vos réunions.',
          body: 'Ask répond aux questions sur une réunion, ou sur toutes vos réunions depuis la page d’accueil. Enregistrez les demandes que vous faites souvent, comme un e-mail de suivi ou les prochaines étapes, et tapez / pour en utiliser une. Search retrouve les réunions par leur titre, leurs notes ou leur transcription.',
        },
        {
          title: 'Transcrivez l’enregistrement d’une réunion.',
          body: 'Vous avez déjà un enregistrement ? Choisissez Transcribe a recording et sélectionnez le fichier audio. Il devient une réunion comme les autres, avec une transcription et des notes.',
        },
        {
          title: 'Transcription de réunion locale et hors ligne.',
          body: 'Avec les modèles de transcription et de chat sur votre appareil, la transcription et les notes ne nécessitent aucune connexion internet. Le son n’est pas conservé : chaque réunion est un dossier de fichiers texte (Markdown) sur votre appareil. Rien n’en sort, sauf si vous choisissez un modèle cloud.',
        },
      ],
      steps: {
        title: 'Vos premières notes en trois étapes.',
        items: [
          {
            title: 'Téléchargez Hearthscale.',
            body: 'Hearthscale est gratuit pour Windows 10 et 11 et pour Linux, sans compte. Hearthscale Server, installé avec Hearthscale, exécute les modèles.',
          },
          {
            title: 'Ajoutez Meeting notes.',
            body: 'Installez Meeting notes depuis le Marketplace. L’introduction propose un modèle de transcription et un modèle de chat recommandés pour votre appareil : téléchargez les deux.',
          },
          {
            title: 'Enregistrez une réunion.',
            body: 'Ouvrez Meeting notes depuis la barre latérale et choisissez Record. Choisissez Stop à la fin de la réunion, et vos notes s’affichent.',
          },
        ],
      },
      compare: {
        title: 'Meeting notes face aux autres outils.',
        note: 'D’après les pages de chaque éditeur, consultées le 16 novembre 2026. Otter, Granola et Fireflies fonctionnent aussi sur Mac et sur téléphone, et permettent de partager des notes au sein d’une équipe.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Enregistre sans bot dans l’appel',
            cells: ['Oui', 'Oui, dans l’app de bureau', 'Oui', 'Oui, dans l’app de bureau'],
          },
          {
            label: 'Où la parole devient texte',
            cells: ['Sur votre appareil', 'Dans le cloud', 'Dans le cloud', 'Dans le cloud'],
          },
          {
            label: 'Sans connexion internet',
            cells: [
              'Fonctionne',
              'Enregistre, puis transcrit une fois en ligne',
              'La transcription nécessite une connexion',
              'La transcription nécessite une connexion',
            ],
          },
          {
            label: 'Systèmes',
            cells: [
              'Windows et Linux',
              'Mac, Windows, iPhone, Android et Chrome',
              'Mac, Windows, iPhone et Android',
              'Mac, Windows, iPhone, Android et Chrome',
            ],
          },
          {
            label: 'Offre gratuite',
            cells: [
              'Gratuit, sans limite de minutes',
              '300 minutes par mois, 30 minutes par réunion',
              'Les notes de plus de 30 jours nécessitent une offre payante',
              'Résumés IA limités, 400 minutes de stockage',
            ],
          },
          { label: 'Compte', cells: ['Non requis', 'Requis', 'Requis', 'Requis'] },
        ],
        sources: [
          { label: 'Otter : tarifs', url: 'https://otter.ai/pricing' },
          { label: 'Otter : page d’accueil', url: 'https://otter.ai/' },
          { label: 'Otter : app de bureau', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Aide Otter : enregistrer hors ligne',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola : page d’accueil', url: 'https://www.granola.ai/' },
          { label: 'Granola : tarifs', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola : sécurité', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies : tarifs', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies : app de bureau', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies : lancement de l’app de bureau',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Guide Fireflies : importer des fichiers dans l’app mobile',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur la prise de notes IA en réunion.',
      faq: [
        {
          question: 'Un bot rejoint-il ma réunion ?',
          answer:
            'Non. Rien ne rejoint l’appel : les autres participants ne voient ni bot ni participant supplémentaire. C’est votre propre appareil qui enregistre la réunion.',
        },
        {
          question: 'Est-ce compatible avec Zoom, Microsoft Teams et Google Meet ?',
          answer:
            'Oui, ainsi qu’avec Webex, Zoho Meeting, Jitsi Meet, les huddles Slack, Discord, WhatsApp et toute autre application d’appel, dans un navigateur ou en tant qu’app. Le son est capté sur votre propre appareil, et non depuis le service d’appel.',
        },
        {
          question:
            'Est-ce adapté aux réunions en présentiel, aux cours et aux appels téléphoniques ?',
          answer:
            'Oui. Dans une salle, le microphone de votre appareil enregistre toutes les personnes qui parlent à proximité : une réunion en présentiel ou un cours fonctionne donc comme un appel. Un appel téléphonique est capté en entier lorsque vous le passez avec une application d’appel sur votre appareil. Pour un appel sur un téléphone séparé, seul ce qu’entend le microphone de votre appareil est enregistré.',
        },
        {
          question: 'Faut-il un consentement pour enregistrer une réunion ?',
          answer:
            'Demandez-le toujours. Prévenez tout le monde que vous prenez des notes à partir d’un enregistrement, et obtenez l’accord de chacun avant de choisir Record. Comme aucun bot ne rejoint l’appel, les autres participants ne voient aucun signe de l’enregistrement. Les règles sur l’enregistrement varient d’un pays à l’autre.',
        },
        {
          question: 'Puis-je l’utiliser pour des rendez-vous avec des patients ou des clients ?',
          answer:
            'Avec les modèles sur votre appareil, le son, la transcription et les notes y restent, et le son n’est pas conservé. Avec un modèle sur un autre de vos appareils, ce dont ce modèle a besoin y est envoyé via une connexion chiffrée. Avec un modèle cloud, ces données sont envoyées au fournisseur. Les données d’utilisation ne contiennent jamais vos conversations ni vos fichiers, et vous pouvez désactiver leur envoi dans Settings → Privacy.',
        },
        {
          question: 'Existe-t-il un outil de prise de notes IA gratuit et sans limite ?',
          answer:
            'Meeting notes est gratuit et ne nécessite aucun compte. Il n’y a ni minutes à décompter ni plafond de réunions, car le travail se fait sur votre propre appareil.',
        },
        {
          question: 'Dans quelles langues la transcription fonctionne-t-elle ?',
          answer:
            'Dans celles du modèle de transcription que vous choisissez. Dans Settings → Apps → Meeting notes, choisissez vos langues sous Models, puis un modèle correspondant. Les menus de Hearthscale sont en anglais.',
        },
        {
          question: 'De quoi ai-je besoin pour l’utiliser ?',
          answer:
            'Windows 10 ou 11, ou Linux, sur un appareil 64 bits. L’introduction propose les modèles recommandés pour votre appareil. Les notes rédigées par un modèle de chat de moins de 4 milliards de paramètres environ, une mesure de la taille d’un modèle, reprennent souvent la transcription : choisissez un modèle plus grand si votre appareil peut l’exécuter.',
        },
        {
          question: 'Existe-t-il une version pour Mac ?',
          answer:
            'Pas encore. Hearthscale et Meeting notes fonctionnent sous Windows 10 et 11 et sous Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Créez et retouchez des images avec l’IA locale.',
      lead: [
        'Décrivez ce que vous voulez voir : l’image est créée sur votre propre appareil.',
        'Gratuit pour Windows et Linux, sans crédits ni compte.',
      ],
      points: [
        {
          title: 'Des images à partir de quelques mots.',
          body: 'Décrivez l’image et choisissez Make. Choisissez le format et la taille, et ajoutez un style comme Photo, Watercolour ou Pixel art si vous le souhaitez. Créez ensuite des variantes plus ou moins marquées d’une image, ou d’autres images dans le même esprit.',
        },
        {
          title: 'Retouchez vos photos avec des mots.',
          body: 'Ouvrez l’une de vos photos, ou une image que vous avez créée, et décrivez ce qui doit changer, comme la saison ou la lumière. Pour modifier une seule partie, marquez-la au pinceau ou avec un cadre et décrivez ce qui doit y figurer ; tout ce qui est hors des marques reste inchangé. Avec un modèle conçu pour la retouche, comme Qwen-Image-Edit ou FLUX.1 Kontext, un seul clic supprime tout le texte ou l’arrière-plan. Vous pouvez aussi prolonger une image au-delà de ses bords, ou l’agrandir en une copie plus grande et plus nette.',
        },
        {
          title: 'Exécutez Stable Diffusion et FLUX en local.',
          body: 'Hearthscale Server exécute notamment les familles de modèles d’image Stable Diffusion, FLUX, Qwen-Image et Z-Image, avec des modèles comme FLUX 3 Image Klein et Qwen-Image 2.1. Choisissez un modèle dans le sélecteur sous le prompt, ou faites une recherche depuis le Server sur Hugging Face, le site où sont partagés les modèles ouverts. Comparez deux à quatre modèles côte à côte, avec la même description, pour choisir celui qui vous plaît.',
        },
        {
          title: 'Un générateur d’image IA hors ligne.',
          body: 'Après les premiers téléchargements, Image studio n’a plus besoin de connexion internet. Vos descriptions et vos images ne sont envoyées qu’à vos propres Hearthscale Servers, jamais à un service cloud, et les images restent dans le dossier d’Image studio.',
        },
        {
          title: 'Voyez ce que votre appareil peut exécuter.',
          body: 'Un modèle trop grand pour votre appareil n’est jamais recommandé. Avant que vous téléchargiez un fichier dans le Server, une indication sous ce fichier montre si votre carte graphique peut contenir tout le modèle ou une partie seulement, ou si le fichier est probablement trop grand pour votre appareil.',
        },
        {
          title: 'Utilisez la carte graphique d’un autre appareil.',
          body: 'Les images sont créées sur cet appareil ou sur un Hearthscale Server que vous lui avez associé. Associez un ordinateur portable au Server de votre ordinateur de bureau, et créez des images sur le portable avec la carte graphique de l’ordinateur de bureau. La connexion entre les deux est chiffrée de bout en bout.',
        },
      ],
      steps: {
        title: 'Votre première image en trois étapes.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale pour Windows 10 ou 11, ou pour Linux 64 bits, et ouvrez-le. Hearthscale Server est inclus et installe les programmes qui exécutent les modèles d’image : aucune configuration n’est à suivre. Le premier démarrage nécessite une connexion internet.',
          },
          {
            title: 'Installez Image studio.',
            body: 'Ouvrez Image studio dans le Marketplace et choisissez Install. Image studio est gratuit et ne nécessite aucun compte.',
          },
          {
            title: 'Téléchargez un modèle et choisissez Make.',
            body: 'À la première ouverture d’Image studio, téléchargez le modèle d’image recommandé pour votre appareil. Décrivez ensuite ce que vous voulez voir et choisissez Make.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur la création d’images avec l’IA locale.',
      faq: [
        {
          question: 'Ce générateur d’image IA est-il gratuit ?',
          answer:
            'Oui. Hearthscale et Image studio sont gratuits et ne nécessitent aucun compte. Les images sont créées sur votre propre appareil : il n’y a aucun crédit à acheter et aucune limite au nombre d’images.',
        },
        {
          question: 'Peut-on générer des images par IA hors ligne ?',
          answer:
            'Oui. Une connexion internet n’est nécessaire que pour installer Hearthscale et Image studio, et pour télécharger des modèles. Coupez ensuite la connexion : la création et la retouche d’images continuent de fonctionner.',
        },
        {
          question: 'Faut-il une carte graphique (GPU) ?',
          answer:
            'Non, mais les images sont plus rapides à créer avec une carte graphique. Sans carte graphique, les images sont créées sur le processeur. Sous Windows, avec une carte graphique NVIDIA, le Server installe en arrière-plan une version plus rapide pour cette carte.',
        },
        {
          question: 'Quels modèles d’image puis-je utiliser ?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL et 3, FLUX.1, FLUX.1 Kontext et FLUX.2, Qwen-Image et Qwen-Image-Edit, Z-Image Turbo, et les autres familles prises en charge par stable-diffusion.cpp, le programme de Hearthscale Server qui exécute les modèles d’image. Le Server trouve les fichiers supplémentaires dont chaque modèle a besoin, comme un encodeur de texte, et les télécharge avec lui.',
        },
        {
          question: 'Comment utiliser Stable Diffusion en local sous Windows ?',
          answer:
            'Installez Hearthscale et Image studio. Choisissez ensuite Get more models dans le sélecteur de modèle d’Image studio, et téléchargez un modèle Stable Diffusion depuis Hugging Face dans le Server. Hearthscale Server installe le programme qui l’exécute : rien à installer à la main, et aucun graphe de nœuds à construire. Choisissez le fichier .safetensors ou GGUF du modèle, car un fichier .ckpt ne peut pas être lu.',
        },
        {
          question: 'Puis-je utiliser les images à des fins commerciales ?',
          answer:
            'Cela dépend de la licence du modèle avec lequel vous avez créé l’image. Certaines licences autorisent l’usage commercial, d’autres le limitent. Lorsque la licence d’un modèle limite l’usage commercial, une note dans le sélecteur de modèle indique cette licence. Lisez la licence sur la page Hugging Face du modèle avant de vendre ou de publier une image.',
        },
        {
          question: 'Est-ce que cela fonctionne sous Linux ou sur Mac ?',
          answer:
            'Sous Linux, oui. Sur Mac, pas encore. Hearthscale fonctionne sous Windows 10 et 11 et sous Linux 64 bits, et Image studio fonctionne sur les deux, sauf dans la version Windows on Arm, où l’image, la musique et la vidéo sont désactivées.',
        },
      ],
    },
    imageEditor: {
      h1: 'Retouchez vos photos avec l’IA, sur votre appareil.',
      lead: [
        'Dites ce qui doit changer, ou marquez une partie et dites ce qui doit y figurer.',
        'Gratuit pour Windows et Linux, sans crédits ni compte.',
      ],
      points: [
        {
          title: 'Retouchez une photo avec des mots.',
          body: 'Ouvrez l’une de vos photos, ou une image que vous avez créée, et décrivez ce qui doit changer, par exemple « une nuit de tempête avec de hautes vagues ». L’image modifiée rejoint votre bibliothèque, à côté de l’original. Choisissez Before and after et faites glisser une ligne sur l’image pour comparer les deux.',
        },
        {
          title: 'Modifiez une partie, gardez le reste.',
          body: 'Marquez une partie au pinceau ou avec un cadre, en quatre couleurs au maximum, et dites ce qui doit figurer dans chaque couleur. Un seul clic modifie les zones l’une après l’autre, et chaque pixel hors des marques reste inchangé. Soft edge fond la modification dans l’image, et Invert marque tout ce que vous n’avez pas marqué.',
        },
        {
          title: 'Supprimez un objet, du texte ou l’arrière-plan.',
          body: 'Pour supprimer un élément, comme un inconnu sur la plage, marquez-le et n’écrivez rien. Avec un modèle conçu pour la retouche, un seul clic supprime tout le texte, l’interface d’un jeu ou d’une app, ou l’arrière-plan, pour ne garder que le sujet principal sur un fond blanc uni.',
        },
        {
          title: 'Ajoutez un élément d’une autre photo.',
          body: 'Avec un modèle conçu pour la retouche, ajoutez des images auxquelles votre description se réfère : la photo d’une chemise pour une personne que vous avez marquée, ou d’une lampe pour un coin vide. Ajoutez-les à toute l’image ou à une seule zone marquée.',
        },
        {
          title: 'Prolongez et agrandissez une photo.',
          body: 'Prolongez une image au-delà de ses bords, des côtés que vous choisissez, pour faire d’un portrait un large fond d’écran. Enlarge crée une copie plus grande et plus nette avec un modèle d’agrandissement comme Real-ESRGAN. Si vous n’en avez pas, téléchargez celui qui est recommandé pour votre appareil.',
        },
        {
          title: 'Choisissez un modèle conçu pour la retouche.',
          body: 'Des modèles comme FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit et Qwen-Image 2.1 sont conçus pour la retouche. Choisissez-en un dans le sélecteur sous le prompt, ou trouvez-en d’autres sur Hugging Face, le site où sont partagés les modèles ouverts. Sur un portable, vous pouvez utiliser la carte graphique d’un autre appareil que vous lui avez associé.',
        },
        {
          title: 'Un éditeur d’image IA hors ligne.',
          body: 'Après les premiers téléchargements, Image studio n’a plus besoin de connexion internet. Vos photos et vos descriptions ne sont envoyées qu’à vos propres Hearthscale Servers, jamais à un service cloud : il n’y a ni file d’attente ni limite quotidienne.',
        },
      ],
      steps: {
        title: 'Votre première retouche en trois étapes.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale pour Windows 10 ou 11, ou pour Linux 64 bits, et ouvrez-le. Hearthscale Server est inclus et installe les programmes qui exécutent les modèles d’image : aucune configuration n’est à suivre. Le premier démarrage nécessite une connexion internet.',
          },
          {
            title: 'Installez Image studio et un modèle.',
            body: 'Ouvrez Image studio dans le Marketplace et choisissez Install. Choisissez ensuite Get more models dans le sélecteur de modèle, et téléchargez un modèle conçu pour la retouche, comme FLUX.2 klein 4B.',
          },
          {
            title: 'Ouvrez une photo et dites ce qui doit changer.',
            body: 'Choisissez Open a picture à côté du prompt. Décrivez ce qui doit changer, par exemple « Supprime le vélo contre le mur », puis choisissez Change the picture. Save as… enregistre le résultat où vous voulez.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur la retouche photo avec l’IA locale.',
      faq: [
        {
          question: 'Cet éditeur d’image IA est-il gratuit ?',
          answer:
            'Oui. Hearthscale et Image studio sont gratuits et ne nécessitent aucun compte. Les photos sont retouchées sur votre propre appareil : il n’y a aucun crédit à acheter et aucune limite au nombre de retouches.',
        },
        {
          question: 'Peut-on retoucher des photos avec l’IA hors ligne ?',
          answer:
            'Oui. Une connexion internet n’est nécessaire que pour installer Hearthscale et Image studio, et pour télécharger des modèles. Coupez ensuite la connexion : la retouche continue de fonctionner.',
        },
        {
          question: 'Mes photos sont-elles envoyées sur internet ?',
          answer:
            'Non. Une photo n’est envoyée qu’à Hearthscale Server sur votre propre appareil, ou au Server d’un autre appareil que vous lui avez associé, par une connexion chiffrée de bout en bout. Image studio en garde une copie dans son propre dossier, et la photo que vous avez ouverte reste inchangée.',
        },
        {
          question: 'Comment supprimer une personne ou un objet d’une photo ?',
          answer:
            'Ouvrez la photo dans Image studio et peignez sur la personne ou l’objet avec le pinceau, ou tracez un cadre autour. N’écrivez rien pour cette zone et choisissez Remove 1 area.',
        },
        {
          question: 'Comment supprimer l’arrière-plan d’une photo ?',
          answer:
            'Ouvrez la photo, choisissez un modèle conçu pour la retouche, comme FLUX.2 klein, puis choisissez Remove the background. Le sujet principal reste, sur un fond blanc uni et non transparent.',
        },
        {
          question:
            'Existe-t-il une alternative gratuite et locale au remplissage génératif de Photoshop ?',
          answer:
            'Oui. Dans Image studio, marquez une partie d’une photo et dites ce qui doit y figurer : seule cette partie change, sur votre propre appareil. Image studio est gratuit, et le code de l’app est open source sous licence MIT. Les retouches sont faites avec des modèles d’IA ; il n’y a ni calques ni outils de couleur, comme dans un éditeur photo complet.',
        },
        {
          question: 'Quels fichiers image puis-je ouvrir ?',
          answer:
            'PNG, JPEG et WebP. Une photo s’ouvre sous forme de copie d’environ un mégapixel au maximum, par exemple 1024 × 1024, la taille pour laquelle les modèles d’image sont conçus, et chaque image est enregistrée au format PNG. Pour l’agrandir, choisissez Enlarge.',
        },
        {
          question: 'Faut-il une carte graphique (GPU) ?',
          answer:
            'Non, mais les images sont plus rapides à créer avec une carte graphique. Sans carte graphique, les images sont créées sur le processeur. Sous Windows, avec une carte graphique NVIDIA, le Server installe en arrière-plan une version plus rapide pour cette carte.',
        },
        {
          question: 'Est-ce que cela fonctionne sous Linux ou sur Mac ?',
          answer:
            'Sous Linux, oui. Sur Mac, pas encore. Hearthscale fonctionne sous Windows 10 et 11 et sous Linux 64 bits, et Image studio fonctionne sur les deux, sauf dans la version Windows on Arm, où l’image, la musique et la vidéo sont désactivées.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Créez des chansons avec l’IA, sur votre appareil.',
      lead: [
        'Décrivez une chanson en quelques mots, puis façonnez-la sur des pistes dans Music studio.',
        'Gratuit et hors ligne, sans compte.',
      ],
      points: [
        {
          title: 'Un générateur de chansons IA gratuit.',
          body: 'Décrivez une chanson, sélectionnez un style et choisissez Make. Chaque nouveau morceau peut arriver en quatre prises au maximum : écoutez-les et gardez celle qui vous plaît. Pour une chanson avec chant, écrivez les paroles par section, ou choisissez Write lyrics pour obtenir un premier jet de votre modèle de chat.',
        },
        {
          title: 'Modifiez n’importe quelle partie d’une chanson.',
          body: 'Changez le style d’un clip, refaites certaines de ses mesures, prolongez-le ou ajoutez un instrument. Les possibilités varient d’un modèle de musique à l’autre, et seules celles du modèle choisi s’affichent. Avec un modèle de chat, vous pouvez aussi décrire par écrit ce qu’il faut changer, à côté de la timeline, et annuler chaque modification en une étape.',
        },
        {
          title: 'Mixez sur des pistes.',
          body: 'Déplacez, bouclez, raccourcissez et coupez les clips, ajoutez des fondus, et réglez le volume et le panoramique de chaque piste. Importez un enregistrement, ou enregistrez depuis votre microphone avec un décompte. Gardez un clip comme extrait et déposez-le dans une autre chanson, au tempo et dans la tonalité de cette chanson. Exportez la chanson en fichier WAV, ou chaque piste dans un fichier distinct.',
        },
        {
          title: 'Séparez une chanson en stems.',
          body: 'Déposez un fichier WAV, MP3, FLAC, OGG ou M4A sur Music studio, ouvrez le menu du clip et choisissez Split into stems. La voix, la batterie, la basse et le reste vont chacun sur leur propre piste : vous pouvez mettre la voix en sourdine ou l’exporter seule. La séparation se fait sur votre appareil, sans limite de minutes, avec le modèle de séparation que vous choisissez sur la page de Music studio dans Settings → Apps, comme HTDemucs.',
        },
        {
          title: 'Exécutez ACE-Step 1.5 et d’autres modèles de musique.',
          body: 'Créez des chansons avec des modèles comme ACE-Step 1.5, Stable Audio 3 et MiniMax Music 3. Dans le sélecteur à côté de Make, voyez la mémoire nécessaire à chaque modèle, et téléchargez-en un qui n’est pas encore sur votre appareil.',
        },
        {
          title: 'Un générateur de musique IA local.',
          body: 'Les chansons sont créées avec des modèles de musique sur votre propre appareil, ou sur un Hearthscale Server que vous lui avez associé, jamais dans un service cloud. Vos chansons, versions et extraits restent dans la base de données de Music studio, sur votre appareil.',
        },
      ],
      steps: {
        title: 'De l’idée à la chanson terminée.',
        items: [
          {
            title: 'Installez Hearthscale.',
            body: 'Téléchargez Hearthscale et installez-le sur votre appareil Windows ou Linux. Hearthscale Server, qui exécute les modèles de musique, est inclus.',
          },
          {
            title: 'Installez Music studio.',
            body: 'Trouvez Music studio dans le Marketplace et choisissez Install. À l’ouverture, choisissez Download sur la fiche du modèle de musique recommandé pour votre appareil.',
          },
          {
            title: 'Décrivez une chanson et choisissez Make.',
            body: 'Tapez quelques mots, comme « beat lo-fi chaleureux avec piano doux et pluie », sélectionnez un style et choisissez Make. Gardez la prise qui vous plaît, puis mixez la chanson et exportez-la.',
          },
        ],
      },
      compare: {
        title: 'Music studio face à Suno.',
        note: 'Suno est un service en ligne qui fonctionne dans un navigateur, y compris sur Mac, et dans des apps pour iPhone et Android. Avec Music studio, les chansons sont créées sur votre propre appareil. Les informations sur Suno proviennent de suno.com, au 1er décembre 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'Prix', cells: ['Gratuit', 'Gratuit', '10 USD par mois, ou 96 USD par an'] },
          {
            label: 'Crédits de chansons',
            cells: ['Aucun crédit nécessaire', '50 par jour', '2 500 par mois'],
          },
          {
            label: 'Téléchargements de chansons',
            cells: ['Export sans limite', 'Aucun', '20 par mois'],
          },
          {
            label: 'Où les chansons sont créées',
            cells: [
              'Sur votre appareil',
              'Dans le service en ligne de Suno',
              'Dans le service en ligne de Suno',
            ],
          },
          { label: 'Fonctionne hors ligne', cells: ['Oui', 'Non', 'Non'] },
          {
            label: 'Où l’utiliser',
            cells: [
              'Windows et Linux',
              'Navigateur, iPhone et Android',
              'Navigateur, iPhone et Android',
            ],
          },
          {
            label: 'Usage commercial',
            cells: ['Selon la licence du modèle', 'Non', 'Oui, pour les chansons téléchargées'],
          },
          { label: 'Séparation en stems', cells: ['Oui', 'Non', 'Oui'] },
        ],
        sources: [
          { label: 'Suno : tarifs', url: 'https://suno.com/pricing' },
          { label: 'Suno : accueil et questions', url: 'https://suno.com/' },
          { label: 'Suno : conditions d’utilisation', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Questions fréquentes sur la création musicale avec l’IA locale.',
      faq: [
        {
          question: 'Ce générateur de musique IA est-il gratuit ?',
          answer:
            'Oui. Hearthscale et Music studio ne coûtent rien et ne nécessitent aucun compte. Il n’y a aucun crédit à acheter : la seule limite au nombre de chansons est le temps que prend votre appareil.',
        },
        {
          question: 'Peut-on créer de la musique avec l’IA hors ligne ?',
          answer:
            'Oui. Une fois Hearthscale, Music studio et vos modèles téléchargés, vous pouvez créer, modifier, séparer et mixer des chansons sans connexion internet.',
        },
        {
          question: 'Peut-on créer des chansons avec paroles ?',
          answer:
            'Oui, avec un modèle conçu pour le chant, qui demande plus de mémoire que n’en ont certains appareils. Pour une musique sans chant, activez Instrumental.',
        },
        {
          question: 'Puis-je utiliser les chansons à des fins commerciales ?',
          answer:
            'Seulement dans la mesure où la licence du modèle de musique le permet. Les licences varient d’un modèle à l’autre, et les modèles dont la licence limite l’usage commercial sont signalés dans le sélecteur de modèle. Lisez la licence sur la page Hugging Face du modèle avant de publier ou de vendre une chanson.',
        },
        {
          question: 'Existe-t-il une alternative gratuite et open source à Suno ?',
          answer:
            'Music studio est gratuit, et le code de l’app est open source, sous licence MIT. Les chansons sont créées avec des modèles de musique que vous téléchargez, comme ACE-Step 1.5, sur votre propre appareil plutôt que dans un service en ligne. Le comparatif de cette page montre ce qui distingue Music studio de Suno.',
        },
        {
          question: 'Puis-je l’utiliser pour séparer gratuitement la voix de la musique ?',
          answer:
            'Oui. Séparez une chanson en stems, puis exportez la voix seule, ou mettez-la en sourdine pour vous entraîner sur le reste. Music studio est gratuit, tout comme chaque séparation, sans limite de minutes ni de chansons.',
        },
        {
          question: 'Faut-il une carte graphique pour créer de la musique ?',
          answer:
            'Non, mais les chansons sont plus rapides à créer avec une carte graphique. Hearthscale Server exécute ACE-Step et Stable Audio 3 avec audio.cpp, un programme pour les modèles de musique qui existe en versions pour cartes graphiques et pour processeur seul.',
        },
        {
          question: 'Music studio est-il disponible sur Mac ?',
          answer:
            'Pas encore. Music studio nécessite Hearthscale, qui fonctionne sous Windows 10 et 11 et sous Linux 64 bits. Dans la version Windows on Arm, la musique est désactivée.',
        },
      ],
    },
    files: {
      h1: 'Discutez avec vos documents, sur votre appareil.',
      lead: [
        'Demandez ce que disent vos PDF, vos fichiers Word et vos feuilles de calcul, et retrouvez la page sur laquelle repose chaque réponse.',
        'Gratuit, privé, et hors ligne une fois vos modèles téléchargés.',
      ],
      points: [
        {
          title: 'Posez vos questions avec vos propres mots.',
          body: 'Ajoutez un dossier à File search, la recherche IA intégrée à Hearthscale, puis posez votre question à Ash, l’assistant gratuit de Hearthscale. Ash recherche dans vos fichiers par mots et par sens, lit les passages qui répondent à la question, et indique le fichier et la page. Essayez « Que dit mon bail au sujet des animaux de compagnie ? »',
        },
        {
          title: 'Chaque réponse affiche ses sources.',
          body: 'Sous chaque réponse, Sources liste tous les fichiers lus par Ash, avec une pastille pour chaque page. Cliquez sur une page : le fichier s’ouvre à cette page dans l’app Files, à côté de la conversation, pour que vous puissiez vérifier la réponse vous-même.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint et plus encore.',
          body: 'Hearthscale lit le texte des fichiers PDF, Word, Excel, PowerPoint et des feuilles de calcul OpenDocument, ainsi que des fichiers texte comme Markdown et CSV. Les pages sans texte, comme les documents numérisés, sont lues par le modèle de vision du Server de cet appareil, un modèle conçu pour les images. Les photos et les autres fichiers sont retrouvés par leur nom, leur dossier, leur taille et leur date.',
        },
        {
          title: 'Un dossier, ou tout l’appareil.',
          body: 'Ajoutez un dossier, ou tous les disques fixes de cet appareil. Hearthscale exclut les dossiers système et de programmes, les fichiers cachés et les dossiers qui contiennent des mots de passe et des profils de navigateur. Ash recherche dans les emplacements de votre dossier personnel et dans les dossiers que vous joignez ; pour un emplacement sur un autre disque, choisissez Attach → Search in.',
        },
        {
          title: 'Une recherche par le sens, sans rien à configurer.',
          body: 'Un modèle d’embedding, qui transforme un texte en nombres représentant son sens, permet de trouver un passage d’après ce qu’il dit, et pas seulement d’après ses mots exacts. Lorsque vous ajoutez votre premier emplacement, votre Server télécharge un modèle d’embedding recommandé et, sur un appareil doté d’une carte graphique, un modèle de reranking, pour que les meilleurs passages apparaissent en premier. Vous ne configurez aucune base de données et n’écrivez aucun code.',
        },
      ],
      steps: {
        title: 'Posez votre première question.',
        items: [
          {
            title: 'Installez Hearthscale et Ash.',
            body: 'Téléchargez Hearthscale pour Windows ou Linux. Installez Ash depuis le Marketplace, dans la barre latérale, et choisissez un modèle de chat dans le champ de saisie.',
          },
          {
            title: 'Ajoutez un dossier à File search.',
            body: 'Ouvrez Settings → File search, choisissez Add → Folder… et sélectionnez le dossier. La recherche par mots fonctionne en quelques minutes, et la recherche par le sens suit.',
          },
          {
            title: 'Posez votre question, puis vérifiez les sources.',
            body: 'Démarrez une conversation avec Ash et posez votre question. Sous la réponse, cliquez sur une page dans Sources pour la lire dans le fichier.',
          },
        ],
      },
      faqNote: 'Questions fréquentes sur la discussion avec vos documents.',
      faq: [
        {
          question: 'Peut-on discuter avec un PDF hors ligne ?',
          answer:
            'Oui. Joignez le PDF à une conversation avec Ash, ou ajoutez son dossier à File search, et posez votre question. Avec un modèle local, le PDF est lu page par page sur votre appareil, et aucune étape ne nécessite de connexion internet.',
        },
        {
          question: 'Qu’est-ce que le RAG local ?',
          answer:
            'Le RAG (retrieval-augmented generation, ou génération augmentée par récupération) consiste à trouver d’abord les passages de vos documents qui correspondent à une question, puis à rédiger la réponse à partir de ces passages. Le RAG local effectue la recherche et la réponse sur vos propres appareils : les documents ne sont jamais envoyés à un service en ligne. Dans Hearthscale, File search trouve les passages et Ash répond à partir de ceux-ci.',
        },
        {
          question: 'Mes documents quittent-ils mon appareil ?',
          answer:
            'Pas avec des modèles locaux. Le texte de vos fichiers n’est envoyé qu’aux Servers qui exécutent vos modèles, sur cet appareil ou sur un autre de vos appareils, et la connexion entre appareils est chiffrée. Si vous choisissez un service cloud comme modèle d’Ash, les passages lus par Ash sont envoyés à ce service.',
        },
        {
          question: 'Quels fichiers ne sont pas lus ?',
          answer:
            'Les photos et les autres fichiers sans texte sont retrouvés par leur nom, leur dossier, leur taille et leur date, et non par ce qu’ils montrent. Les fichiers que OneDrive conserve uniquement en ligne ne sont pas téléchargés, et les documents de plus de 200 Mio et les fichiers texte de plus de 20 Mio sont ignorés. Settings → File search liste chaque fichier qui n’est pas lu entièrement, avec la raison.',
        },
        {
          question: 'Hearthscale est-il une alternative locale à NotebookLM ?',
          answer:
            'Pour les questions sur vos propres fichiers, oui. NotebookLM, désormais appelé Gemini Notebook, est un service en ligne de Google que vous utilisez avec un compte Google. Avec Hearthscale, File search lit des dossiers entiers là où ils se trouvent, sur votre appareil, sans compte.',
        },
        {
          question: 'Combien de temps la lecture de mes fichiers prend-elle ?',
          answer:
            'La recherche par mots fonctionne quelques minutes après l’ajout d’un dossier. La recherche par le sens demande plus de temps : pour un grand dossier, sur un appareil sans carte graphique, elle peut prendre des heures. La lecture se met en pause pendant qu’un agent rédige une réponse et lorsque l’appareil fonctionne sur batterie. Status, dans Settings → File search, indique où en est la lecture de chaque emplacement.',
        },
        {
          question: 'Puis-je limiter la recherche à un seul dossier ?',
          answer:
            'Oui. Dans le champ de saisie, choisissez Attach → Search in, puis l’emplacement. Les recherches de cette conversation ne lisent que cet emplacement, jusqu’à ce que vous choisissiez All places.',
        },
        {
          question: 'Est-ce gratuit ?',
          answer: 'Oui. Hearthscale, File search et Ash sont gratuits, sans compte.',
        },
      ],
    },
  },
};

export default messages;
