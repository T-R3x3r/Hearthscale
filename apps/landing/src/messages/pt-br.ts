import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - IA local no seu dispositivo',
      description:
        'A plataforma de IA local feita para todos, não só para desenvolvedores. Modelos de texto, voz, imagem, vídeo e música. Grátis, privada e sem configuração.',
    },
    pricing: {
      title: 'Preços - Hearthscale',
      description:
        'O Hearthscale e os apps dele são gratuitos e não exigem conta. O acesso antecipado é gratuito para todos; o plano Supporter e a licença Enterprise vêm depois.',
    },
    download: {
      title: 'Baixe o Hearthscale para Windows e Linux',
      description:
        'Hearthscale para Windows e Linux, Hearthscale Server e instalação com um comando para máquinas sem interface gráfica. Grátis. Ainda sem versão para macOS.',
    },
    enterprise: {
      title: 'Hearthscale para empresas - IA privada e on-premise',
      description:
        'IA privada e on-premise para organizações: modelos locais em cada estação de trabalho e licença Enterprise a 20 USD por usuário/mês ou 200 USD por usuário/ano.',
    },
    about: {
      title: 'Sobre - Hearthscale',
      description:
        'O que é o Hearthscale: um app de desktop gratuito para rodar modelos de IA no seu próprio dispositivo, e a plataforma dos apps e agentes que usam esses modelos.',
    },
    contact: {
      title: 'Contato - Hearthscale',
      description: 'Como entrar em contato com o Hearthscale.',
    },
    offline: {
      title: 'IA offline e sem internet no seu dispositivo - Hearthscale',
      description:
        'Use IA sem conexão com a internet. O Hearthscale roda modelos de chat, voz, imagem, vídeo e música no seu próprio dispositivo. Grátis, para Windows e Linux.',
    },
    private: {
      title: 'IA privada no seu dispositivo - Hearthscale',
      description:
        'IA privada para chat, voz, imagens e música. Os modelos rodam no seu próprio dispositivo, e suas conversas e arquivos ficam nele. Grátis, sem precisar de conta.',
    },
    airGapped: {
      title: 'IA air-gapped no seu próprio hardware - Hearthscale',
      description:
        'IA para redes isoladas (air-gapped) e on-premise. O Hearthscale funciona sem conexão com a internet, e um único Server fornece modelos para a equipe inteira.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'Site',
    openMenu: 'Abrir o menu',
    closeMenu: 'Fechar o menu',
    download: 'Baixar',
    pricing: 'Preços',
    marketplace: 'Marketplace',
    resources: 'Recursos',
    docs: 'Documentação',
    changelog: 'Novidades',
    blog: 'Blog',
    enterprise: 'Enterprise',
    account: 'Conta',
  },
  get: {
    label: 'Baixe o Hearthscale',
    labelFor: 'Baixe para {0}',
    more: 'Outras plataformas',
  },
  home: {
    h1: 'Sua inteligência, só sua.',
    lead: [
      'A plataforma de IA local feita para todos, não só para desenvolvedores.',
      'Modelos de texto, voz, imagem, vídeo e música. Grátis, privada e sem nada para configurar.',
    ],
    carousel: 'Apps em ação',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Crie músicas a partir de poucas palavras no Music studio, com modelos de música como {0}, {1} e {2}.',
        alt: 'Music studio com uma música criada a partir de uma descrição, separada em bateria e demais instrumentos, cada um em sua própria faixa',
      },
      sideBySide: {
        app: 'Ash e o Browser',
        line: 'Coloque até quatro apps lado a lado: clique em Split ou arraste uma aba até uma das bordas. O Ash trabalha com os apps ao lado dele; aqui, ele lê a página aberta no Browser com {0}.',
        alt: 'Ash e o Browser lado a lado: diante da pergunta “where are these from? could I make them at home?”, o Ash responde com base na página da Wikipédia sobre o pastel de nata aberta no Browser ao lado',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'Transforme cada reunião em uma transcrição e em notas claras. Escolha os modelos de transcrição e de escrita do Meeting notes, como {0} para ouvir e {1} para escrever.',
        alt: 'Meeting notes com as notas de uma reunião sobre a abertura de um café, escritas a partir da gravação, ao lado da transcrição da conversa entre Tom e Anna',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Crie e edite imagens no Image studio. Experimente {0}, {1} ou qualquer outro modelo de imagem que você instalar.',
        alt: 'Image studio com uma imagem do Harbour Street Café criada a partir de uma descrição, e as outras imagens do dia',
      },
      ash: {
        app: 'Ash',
        line: 'Converse, planeje e trabalhe nos seus arquivos com o Ash. Ele funciona com qualquer modelo de chat que você escolher: {0} e {1} em um PC com placa de vídeo, ou {2} em um {3}.',
        alt: 'Ash com uma lista de tarefas para o dia da inauguração, feita a partir das notas da pasta Café opening, ao lado dos projetos e das conversas',
      },
    },
    statement: ['Roda aqui.', 'Fica aqui.'],
    rows: {
      apps: {
        title: 'Apps, não uma janela de chat.',
        body: 'Instale apps do Marketplace ou crie os seus com base em modelos locais: um app de notas de reunião com IA, um editor de música ou de vídeo, um cliente de e-mail com IA integrada. Com os apps, fica fácil experimentar modelos abertos de todo tipo, e seus dados continuam privados no seu dispositivo.',
        alt: 'O Marketplace no app Hearthscale: o Music studio em destaque com uma capa grande, e os apps listados abaixo',
      },
      server: {
        title: 'Escale com o Hearthscale Server.',
        body: 'Rode o Hearthscale Server no seu dispositivo mais potente, e todos os outros dispositivos com Hearthscale poderão usar os modelos que estão nele. As conexões têm criptografia de ponta a ponta e funcionam em uma rede local sem acesso à internet. Um único dispositivo pode fornecer modelos para uma organização inteira.',
        alt: 'Hearthscale Server com modelos de chat, visão, transcrição, música, embeddings, geração de fala e geração de imagens',
      },
      secure: {
        title: 'Seguro por padrão.',
        body: 'Cada app roda em sandbox, com acesso apenas aos arquivos e pastas que você liberar. Você define um nível de permissão para cada app e, no nível Auto, um classificador verifica as chamadas de ferramentas e bloqueia as arriscadas.',
        alt: 'O Ash recebe o pedido de transformar o cardápio em PDF: a sandbox retém um comando que precisa acessar pypi.org para instalar o reportlab, com as opções Not now e Allow',
      },
      yours: {
        title: 'Do seu jeito.',
        body: 'Personalize o Hearthscale com modo claro e escuro, paletas de cores, temas e fontes. Crie seus próprios temas ou baixe outros no Marketplace, por exemplo, para seguir a identidade visual de uma organização.',
        alt: 'As configurações de Appearance: o esquema de cores, os temas Hearthscale, Compact e Cupertino, e as paletas de cores',
      },
    },
    faqNote: 'Perguntas frequentes sobre o Hearthscale.',
    faq: [
      {
        question: 'O que é o Hearthscale?',
        answer:
          'O Hearthscale é um app gratuito para Windows e Linux que roda modelos de IA no seu próprio dispositivo. A versão para macOS chega em breve. Instale apps para conversar, fazer anotações de reuniões, criar músicas, gerar imagens e muito mais. Você não precisa saber nada sobre IA.',
      },
      {
        question: 'O Hearthscale é seguro?',
        answer:
          'Sim. Seus modelos de IA rodam no Hearthscale Server, no dispositivo em que você trabalha ou em um mais potente ao qual seus outros dispositivos se conectam. Entre dispositivos, a conexão tem criptografia de ponta a ponta com o iroh, uma biblioteca de rede de código aberto, e só esses dois dispositivos conseguem lê-la. Só os dispositivos que você aprovar podem se conectar, e eles nunca têm acesso aos arquivos do dispositivo em que o Server está.',
      },
      {
        question: 'O Hearthscale funciona offline?',
        answer:
          'Sim. Depois de baixar um modelo, você pode usá-lo sem conexão com a internet. A conexão só é necessária para baixar modelos, apps e atualizações.',
      },
      {
        question: 'Do que eu preciso para usar o Hearthscale?',
        answer:
          'Um computador de 64 bits com Windows 10 ou 11, ou com Linux. Uma placa de vídeo deixa os modelos mais rápidos, mas não é obrigatória. O Server mostra quais modelos seu dispositivo consegue rodar antes de você baixar um.',
      },
      {
        question: 'Posso rodar qualquer modelo?',
        answer:
          'Sim, desde que um runtime do Hearthscale Server consiga rodá-lo. Pesquise no Hugging Face direto do Server ou importe um arquivo GGUF que você já tenha. Você também pode conectar o Ollama, o LM Studio ou um serviço na nuvem.',
      },
      {
        question: 'O Hearthscale depende de um único runtime?',
        answer:
          'Não. O Hearthscale Server vem com vários, como llama.cpp, stable-diffusion.cpp e whisper.cpp, e instala as builds compatíveis com o seu dispositivo. Novos runtimes chegam com as atualizações.',
      },
      {
        question: 'O que o Hearthscale Server faz?',
        answer:
          'Ele roda os modelos de todos os seus apps. Os apps indicam os modelos de que precisam, e o Server baixa, carrega e executa esses modelos. Ele vem com o Hearthscale e também pode ser instalado separadamente.',
      },
      {
        question: 'O Server pode rodar em outro dispositivo?',
        answer:
          'Sim. Rode o Server no seu dispositivo mais potente, e seus outros dispositivos poderão usar os modelos que estão nele. Na mesma rede, você não precisa de conta nem de internet. O Server pede sua confirmação antes de cada novo dispositivo se conectar.',
      },
      {
        question: 'Meus dados saem do meu dispositivo?',
        answer:
          'Com modelos locais, suas conversas e arquivos ficam no seu dispositivo, e nós nunca os vemos. Por padrão, dados de uso são enviados para nós, e você pode desativar o envio em Settings → Privacy. A navegação na web e os conectores enviam o que for necessário aos sites e serviços que eles usam.',
      },
      {
        question: 'O Hearthscale é gratuito?',
        answer:
          'Sim. O Hearthscale e os apps próprios dele são gratuitos e não exigem conta. O acesso antecipado é gratuito para todos; o plano Supporter, que é opcional, e a licença Enterprise para organizações chegam depois.',
      },
      {
        question: 'Quais apps posso usar?',
        answer:
          'Você instala os apps que quiser pelo Marketplace. Os apps próprios do Hearthscale são gratuitos: o Ash, um assistente de IA para os seus arquivos, e o Browser, Files, Diff, Terminal, Schedules e Artifacts.',
      },
      {
        question: 'O que fazem os níveis de permissão?',
        answer:
          'No Supervised, o nível padrão, um app pede sua permissão antes de fazer qualquer coisa que você ainda não tenha autorizado. No Auto, um modelo revisa essas ações e recusa as que não passam na revisão. No Full access, elas rodam sem revisão. O Bypass all permissions desativa todas as verificações de um app, depois de um aviso.',
      },
      {
        question: 'Posso criar apps para o Hearthscale?',
        answer:
          'Sim. Crie apps, conectores e temas com a documentação para desenvolvedores e o SDK no npm, e publique-os a partir do GitHub. Apps feitos com o Apps SDK da OpenAI também rodam, e o Server tem uma API compatível com a da OpenAI.',
      },
      {
        question: 'O Hearthscale está disponível em português?',
        answer:
          'O app Hearthscale está em inglês. Você pode conversar em português com a maioria dos modelos de chat.',
      },
    ],
    close: 'Traga sua IA para casa.',
  },
  faq: 'Perguntas frequentes',
  footer: {
    product: 'Produto',
    models: 'Modelos',
    offline: 'IA offline',
    private: 'IA privada',
    airGapped: 'IA air-gapped',
    run: 'What can I run?',
    developers: 'Desenvolvedores',
    build: 'Crie um app',
    publish: 'Publique',
    company: 'Empresa',
    about: 'Sobre',
    contact: 'Contato',
    legal: 'Jurídico',
    privacy: 'Privacidade',
    terms: 'Termos',
    language: 'Idioma',
    scheme: 'Alternar entre claro e escuro',
  },
  pricing: {
    h1: 'Grátis.',
    lead: ['Sem pegadinhas.', 'Sem precisar de conta.'],
    market: {
      title: 'App Marketplace',
      body: 'Os apps próprios do Hearthscale são gratuitos: o Ash, um agente poderoso e versátil criado para o Hearthscale e para modelos locais, e o Browser, Files, Diff, Terminal, Schedules e Artifacts. Outros apps podem ser baixados ou comprados no App Marketplace. O preço fica a critério de cada desenvolvedor, e as compras apoiam desenvolvedores terceiros.',
      browse: 'Explore o Marketplace',
    },
    plans: {
      title: '100% mantido pelos usuários.',
      note: 'O acesso antecipado é gratuito. O plano Supporter e a licença Enterprise chegam depois.',
      soon: 'Em breve',
      supporter: {
        name: 'Supporter',
        unit: 'Por mês',
        points: [
          'Financia o desenvolvimento independente',
          'Acesso antecipado a novas versões',
          'Cancele quando quiser',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'Por usuário, por ano',
        perMonth: 'Por usuário, por mês',
        points: [
          'Necessária para uso comercial',
          'Sua organização em destaque no site',
          'Suporte prioritário',
          'Cobrança por fatura',
        ],
      },
      billing: 'Período de cobrança',
      yearly: 'Anual',
      monthly: 'Mensal',
    },
    faqNote: 'Perguntas frequentes sobre preços.',
    faq: [
      {
        question: 'Preciso pagar para uso comercial?',
        answer:
          'Não durante o acesso antecipado: o Hearthscale é gratuito para todos, inclusive no trabalho. Quando a licença Enterprise chegar, ela será necessária para usar o Hearthscale no trabalho a longo prazo: 20 USD por usuário por mês, ou 200 USD por usuário por ano.',
      },
      {
        question: 'O que eu ganho com o plano Supporter?',
        answer:
          'Ele mantém o Hearthscale independente. Quem é Supporter tem acesso antecipado a novas versões. O plano é opcional, e você pode cancelar quando quiser.',
      },
      {
        question: 'Os apps do Marketplace são gratuitos?',
        answer:
          'Alguns são, e os apps próprios do Hearthscale são sempre gratuitos: Ash, Browser, Files, Diff, Terminal, Schedules e Artifacts. Cada desenvolvedor define o preço do próprio app, e o valor da compra vai para esse desenvolvedor.',
      },
      {
        question: 'Vocês armazenam, acessam ou processam meus dados?',
        answer:
          'Nunca vemos suas conversas, prompts ou arquivos: o Hearthscale roda nos seus dispositivos, e tudo isso fica neles. Por padrão, o app e o Server nos enviam dados de uso: quais recursos você usa, como os modelos rodam e em que hardware. Você pode ler cada evento antes de ele ser enviado e desativar o envio em Settings → Privacy. Para apoiar o Hearthscale ou comprar uma licença, é preciso ter uma conta, e só guardamos sobre você o que nossa processadora de pagamentos e a lei exigem. Isso não muda nada sobre onde os modelos rodam nem sobre o que podemos ver. Suas sessões continuam privadas.',
      },
    ],
  },
  download: {
    title: 'Baixe o Hearthscale',
    lead: 'Tudo em uma só instalação. Grátis.',
    row: '{0} para {1}',
    otherBuilds: 'Outras versões do {0} para {1}',
    beta: 'Beta',
    armBeta: 'Imagem, música e vídeo estão desativados nesta versão.',
    soon: 'Em breve',
    systems: 'Windows 10 ou 11 e Linux, 64 bits. A versão para macOS está a caminho.',
    server: {
      title: 'Baixe o Hearthscale Server',
      lead: 'A instalação independente do Hearthscale Server.* Com ele, qualquer dispositivo vira um servidor Hearthscale que fornece modelos de IA para clientes Hearthscale.',
      name: 'Server',
      note: '* Não é necessário para usar o Hearthscale.',
    },
    commandLine: {
      title: 'Instale pela linha de comando',
      lead: 'Para usuários técnicos: instalações headless do servidor (hearthd) e do backend do cliente (hearthp), para servidores e implantação em instâncias na nuvem.',
      server: 'Servidor headless (hearthd)',
      client: 'Backend do cliente headless (hearthp)',
      macAndLinux: 'macOS e Linux',
    },
  },
  about: {
    title: 'Sobre o Hearthscale',
    body: 'O Hearthscale é um app de desktop para Windows e Linux que roda modelos de IA no seu próprio dispositivo, e a plataforma dos apps e agentes que usam esses modelos. É gratuito e não exige conta. Os apps vêm do Marketplace, cada um roda em sandbox no nível de permissão que você definir e, com o Hearthscale Server, um modelo roda em uma única máquina para todos os seus dispositivos. O Hearthscale é feito por {0}.',
  },
  contact: {
    title: 'Contato',
    body: 'O Hearthscale é operado por {0}. Estamos no {1}. Organizações podem enviar seus requisitos pela página {2}.',
  },
  enterprise: {
    h1: 'Privado de verdade, só se for local.',
    lead: 'Seus dados são valiosos e merecem continuar sendo seus. Com o Hearthscale, uma organização cria, usa e disponibiliza aplicações de IA local com facilidade: agentes e a IA em ferramentas do dia a dia, como e-mail, preenchimento automático e ditado por voz. O Hearthscale foi criado pensando em privacidade de dados, auditabilidade e nas necessidades das organizações. Uma única máquina potente com o Hearthscale Server pode fornecer inferência para uma equipe inteira. Tudo roda no seu próprio hardware, on-premise, com ou sem acesso à internet.',
    supporting: {
      title: 'Organizações apoiadoras',
      note: [
        'As organizações mantêm o Hearthscale 100% mantido pelos usuários. O acesso antecipado é gratuito, inclusive no trabalho; a licença Enterprise chega depois.',
        '20 USD por usuário por mês, ou 200 USD por usuário por ano.',
      ],
      licence: 'Veja a licença',
    },
    request: {
      title: 'Conte para nós do que você precisa.',
      note: 'Um recurso, uma implantação, uma dúvida sobre a licença: escreva para nós.',
      thanks: 'Obrigado. Responderemos para {0}.',
      firstName: 'Nome',
      lastName: 'Sobrenome',
      email: 'E-mail corporativo',
      organisation: 'Organização',
      teamSize: 'Quantas pessoas vão usar o Hearthscale?',
      sizes: ['1 a 10', '11 a 50', '51 a 200', '201 a 1.000', 'Mais de 1.000', 'Ainda não sei'],
      message: 'Mensagem',
      placeholder: 'Do que sua organização precisa?',
      send: 'Enviar',
      failed: 'A solicitação não foi enviada.',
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
    title: 'Página não encontrada - Hearthscale',
    h1: 'Página não encontrada.',
    body: 'Não há nada neste endereço.',
    back: 'Voltar à página inicial',
  },
  landing: {
    offline: {
      h1: 'IA que funciona offline.',
      lead: [
        'Baixe um modelo uma vez e use-o sem conexão com a internet.',
        'Modelos de chat, voz, imagem, vídeo e música no seu próprio dispositivo.',
      ],
      points: [
        {
          title: 'Sem precisar de conexão.',
          body: 'O Hearthscale roda modelos de IA no seu próprio dispositivo, então você pode usá-los no avião, no sítio ou em uma rede sem acesso à internet. A conexão só é necessária para baixar modelos, apps e atualizações.',
        },
        {
          title: 'Apps que funcionam offline.',
          body: 'Instale apps do Marketplace para conversar, fazer anotações de reuniões, ditar textos e criar imagens, músicas e vídeos. Com os modelos no seu dispositivo, os apps também funcionam sem conexão.',
        },
        {
          title: 'Seus dados ficam no seu dispositivo.',
          body: 'Suas conversas, arquivos e gravações nunca são enviados a um serviço na nuvem para gerar uma resposta. Eles ficam no seu dispositivo.',
        },
        {
          title: 'Compartilhe modelos na sua rede.',
          body: 'Rode o Hearthscale Server no seu dispositivo mais potente, e seus outros dispositivos poderão usar os modelos que estão nele. Na mesma rede, você não precisa de conta nem de acesso à internet.',
        },
      ],
      faqNote: 'Perguntas frequentes sobre IA offline.',
      faq: [
        {
          question: 'O Hearthscale funciona sem conexão com a internet?',
          answer:
            'Sim. Depois de instalar o Hearthscale e um modelo, você pode desligar a conexão. Seus chats, apps e modelos continuam funcionando.',
        },
        {
          question: 'O que precisa de conexão com a internet?',
          answer:
            'Instalar o Hearthscale e baixar modelos, apps e atualizações. Navegar na web e usar conectores e serviços na nuvem também exigem conexão.',
        },
        {
          question: 'Quais modelos posso usar offline?',
          answer:
            'Qualquer modelo que um runtime do Hearthscale Server consiga rodar: modelos de chat como Qwen e Gemma, e modelos de fala, imagem, música e vídeo. O Server mostra quais modelos seu dispositivo consegue rodar antes de você baixar um.',
        },
        {
          question: 'Preciso de um computador potente?',
          answer:
            'Não. Uma placa de vídeo deixa os modelos mais rápidos, mas não é obrigatória. Modelos menores funcionam em um notebook comum.',
        },
        {
          question: 'O Hearthscale é gratuito?',
          answer: 'Sim. O Hearthscale e os apps próprios dele são gratuitos e não exigem conta.',
        },
      ],
    },
    private: {
      h1: 'IA privada, no seu próprio dispositivo.',
      lead: [
        'Use IA sem enviar suas conversas ou arquivos para ninguém.',
        'Grátis e sem precisar de conta.',
      ],
      points: [
        {
          title: 'Nada sai do seu dispositivo.',
          body: 'Com um modelo local, seus prompts, arquivos e gravações ficam no seu dispositivo. Não existe serviço na nuvem para onde enviá-los, e nós nunca os vemos.',
        },
        {
          title: 'Sem precisar de conta.',
          body: 'Baixe o Hearthscale e comece a usar. A conta é opcional: com ela, seus dispositivos encontram uns aos outros.',
        },
        {
          title: 'Cada app em sandbox.',
          body: 'Cada app roda em sandbox, com acesso apenas aos arquivos e pastas que você liberar. Você define um nível de permissão para cada app.',
        },
        {
          title: 'Privacidade entre seus dispositivos.',
          body: 'Com o Hearthscale Server, seus outros dispositivos podem usar os modelos do mais potente deles. A conexão tem criptografia de ponta a ponta, e só os dispositivos que você aprovar podem se conectar.',
        },
      ],
      faqNote: 'Perguntas frequentes sobre IA privada.',
      faq: [
        {
          question: 'Meus dados são usados para treinar modelos de IA?',
          answer:
            'Não. Com modelos locais, suas conversas e arquivos ficam no seu dispositivo, e nós nunca os vemos.',
        },
        {
          question: 'O Hearthscale envia algum dado?',
          answer:
            'Por padrão, o app e o Server nos enviam dados de uso: quais recursos você usa, como os modelos rodam e em que hardware. Esses dados nunca incluem suas conversas, prompts ou arquivos. Você pode ler cada evento antes de ele ser enviado e desativar o envio em Settings → Privacy.',
        },
        {
          question: 'O Hearthscale é uma alternativa privada ao ChatGPT?',
          answer:
            'Sim. Com o Ash, o assistente feito para o Hearthscale, você conversa, planeja e trabalha nos seus arquivos com um modelo no seu próprio dispositivo.',
        },
        {
          question: 'Também posso usar modelos na nuvem?',
          answer:
            'Sim, se quiser. Você pode conectar um serviço na nuvem, e o que você enviar vai para esse serviço.',
        },
        {
          question: 'Posso usar o Hearthscale no trabalho?',
          answer:
            'Sim. O acesso antecipado é gratuito para todos, inclusive no trabalho. A licença Enterprise para organizações chega depois.',
        },
      ],
    },
    airGapped: {
      h1: 'IA para redes air-gapped.',
      lead: [
        'Instale seus modelos e desconecte.',
        'O Hearthscale roda no seu próprio hardware e atende uma equipe inteira sem acesso à internet.',
      ],
      points: [
        {
          title: 'Sem precisar de internet.',
          body: 'Depois que o Hearthscale e seus modelos estiverem instalados, nada precisa de internet. Modelos, apps e conversas ficam nos seus próprios dispositivos.',
        },
        {
          title: 'Um Server para a equipe inteira.',
          body: 'Rode o Hearthscale Server na sua máquina mais potente. Os outros dispositivos encontram o Server na rede local e se conectam diretamente a ele, sem conta e sem acesso à internet. O Server pede sua confirmação antes de cada novo dispositivo se conectar.',
        },
        {
          title: 'Criptografia entre dispositivos.',
          body: 'As conexões entre dispositivos têm criptografia de ponta a ponta com o iroh, uma biblioteca de rede de código aberto. Um dispositivo conectado pode usar os modelos do Server e nunca tem acesso aos arquivos daquela máquina.',
        },
        {
          title: 'Use seus próprios modelos.',
          body: 'Importe um arquivo GGUF que você já tenha, de uma unidade de disco ou de um compartilhamento de rede. Qualquer modelo que um runtime do Hearthscale Server consiga rodar é compatível.',
        },
        {
          title: 'Inferência e ação ficam separadas.',
          body: 'Um Server fornece modelos e nada mais: ele não dá acesso a arquivos, processos nem credenciais. Apps e agentes agem no dispositivo de cada pessoa, em sandbox, no nível de permissão que essa pessoa definir.',
        },
      ],
      faqNote: 'Perguntas frequentes sobre IA air-gapped.',
      faq: [
        {
          question: 'O que precisa de conexão com a internet?',
          answer:
            'Instalar o Hearthscale e baixar modelos, apps e atualizações. Depois disso, o Hearthscale funciona sem conexão.',
        },
        {
          question: 'Como os dispositivos encontram o Server sem acesso à internet?',
          answer:
            'Na mesma rede, o Hearthscale encontra o Server por descoberta local (mDNS) e se conecta diretamente a ele. Você não precisa de conta nem de acesso à internet.',
        },
        {
          question: 'O Hearthscale envia dados de uso?',
          answer:
            'Por padrão, o app e o Server enviam dados de uso quando têm conexão. Esses dados nunca incluem conversas, prompts ou arquivos, e você pode desativar o envio em Settings → Privacy.',
        },
        {
          question: 'O Server pode rodar em uma máquina sem tela?',
          answer:
            'Sim. Instale o Hearthscale Server pela linha de comando no Linux ou no Windows, ou rode-o com Docker.',
        },
        {
          question: 'Quanto custa a licença Enterprise?',
          answer:
            'O acesso antecipado é gratuito, inclusive no trabalho. A licença Enterprise chega depois: 20 USD por usuário por mês, ou 200 USD por usuário por ano.',
        },
      ],
    },
  },
};

export default messages;
