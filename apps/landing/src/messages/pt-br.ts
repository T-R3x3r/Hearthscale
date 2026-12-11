import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - App de IA local grátis para Windows e Linux',
      description:
        'O app de IA local grátis para Windows e Linux, para todos, não só desenvolvedores. Modelos de texto, voz, imagem, vídeo e música, privados no seu dispositivo.',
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
      title: 'IA privada e on-premise para empresas - Hearthscale',
      description:
        'LLMs privados e apps de IA para empresas, no seu próprio hardware. Um só Server atende toda a equipe, com ou sem internet. 20 USD por usuário por mês.',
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
      title: 'App de IA offline para Windows e Linux - Hearthscale',
      description:
        'Use IA sem conexão com a internet. O Hearthscale roda modelos de chat, voz, imagem, vídeo e música no seu próprio dispositivo. Grátis, para Windows e Linux.',
    },
    private: {
      title: 'Chat de IA privado no seu dispositivo - Hearthscale',
      description:
        'IA privada para chat, voz, imagens e música. Os modelos rodam no seu próprio dispositivo, e suas conversas e arquivos ficam nele. Grátis, sem precisar de conta.',
    },
    airGapped: {
      title: 'IA e LLMs air-gapped no seu próprio hardware - Hearthscale',
      description:
        'IA para redes isoladas (air-gapped) e on-premise. O Hearthscale funciona sem conexão com a internet, e um único Server fornece modelos para a equipe inteira.',
    },
    server: {
      title: 'Servidor de IA em casa para seus dispositivos - Hearthscale',
      description:
        'Rode modelos de IA em um dispositivo e use-os em todos os outros. Um servidor de LLM self-hosted e grátis, com criptografia de ponta a ponta e sem abrir portas.',
    },
    agent: {
      title: 'Agente de IA local para Windows e Linux - Hearthscale',
      description:
        'O Ash é um agente de IA local e assistente pessoal grátis no seu dispositivo. Peça que ele trabalhe nos seus arquivos, documentos e código, com um modelo local.',
    },
    codingTools: {
      title: 'Claude Code e Codex com modelos locais - Hearthscale',
      description:
        'Rode o Claude Code ou o Codex com um modelo local, grátis, neste ou em outro dispositivo seu. Um comando no Windows e no Linux, sem alterar os arquivos deles.',
    },
    dictation: {
      title: 'Voz para texto offline no Windows e Linux - Hearthscale',
      description:
        'Ditado para Windows e Linux: segure uma tecla, fale, e o texto aparece limpo em qualquer programa. Voz para texto no seu dispositivo. Grátis e sem conta.',
    },
    meetingNotes: {
      title: 'IA grátis para anotações de reunião, sem bot - Hearthscale',
      description:
        'Anotações de reunião com IA e sem bot: transcrição ao vivo dos dois lados da chamada e notas claras, no seu dispositivo. Grátis, para Windows e Linux.',
    },
    imageGenerator: {
      title: 'Gerador de imagens IA local no Windows e Linux - Hearthscale',
      description:
        'Crie e edite imagens no seu dispositivo com o Image studio e modelos como FLUX, Qwen-Image e Stable Diffusion. Grátis, offline e sem conta.',
    },
    imageEditor: {
      title: 'Editor de imagem IA grátis e offline - Hearthscale',
      description:
        'Edite fotos com IA no seu dispositivo: remova objetos, texto ou o fundo, mude uma parte, estenda e amplie. Grátis, offline e sem conta.',
    },
    musicGenerator: {
      title: 'Gerador de música IA grátis no Windows e Linux - Hearthscale',
      description:
        'Crie músicas a partir de poucas palavras com o Music studio, mixe em faixas e separe qualquer música em stems. Grátis e offline, no Windows e no Linux.',
    },
    files: {
      title: 'Converse com seus PDFs e documentos offline - Hearthscale',
      description:
        'Faça perguntas sobre seus arquivos PDF, Word, Excel e PowerPoint no seu dispositivo. Cada resposta indica o arquivo e a página. Grátis e privado.',
    },
    run: {
      title: 'Quais modelos de IA meu dispositivo roda? - Hearthscale',
      description:
        'Escolha a memória da placa de vídeo e a RAM para ver os modelos de IA local recomendados para o seu dispositivo, com a velocidade medida em dispositivos reais.',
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
      dictation: {
        app: 'Dictation',
        line: 'Segure uma tecla e fale em qualquer programa, e as palavras aparecem onde você está digitando. Escolha o modelo de fala, como {0} ou {1}.',
        alt: 'Dictation em ação: as palavras faladas aparecem em uma pequena janela na parte de baixo da tela e depois vão para onde você está digitando',
      },
      ash: {
        app: 'Ash',
        line: 'Converse, planeje e trabalhe nos seus arquivos com o Ash. Ele funciona com qualquer modelo de chat que você escolher: {0} e {1} em um dispositivo com placa de vídeo, ou {2} em um {3}.',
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
        question: 'O que é IA local?',
        answer:
          'IA local é o uso de modelos de IA que rodam no seu próprio dispositivo, e não nos servidores de uma empresa. Seus prompts e arquivos ficam com você, e os modelos funcionam sem conexão com a internet. O Hearthscale Server baixa e roda modelos locais para você, e mostra quais deles seu dispositivo consegue rodar.',
      },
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
          'Um dispositivo de 64 bits com Windows 10 ou 11, ou com Linux. Uma placa de vídeo deixa os modelos mais rápidos, mas não é obrigatória. O Server mostra quais modelos seu dispositivo consegue rodar antes de você baixar um.',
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
  landingApp: 'Veja o {0} no Marketplace',
  landingGuide: 'Leia o guia completo',
  pictures: {
    modelApi:
      'Settings → Model API no Hearthscale: a API de modelos está ativada, com o endereço e o token, dois modelos deste dispositivo, e o Claude Code e o Codex, cada um com o Qwen 3.5 9B',
    imageEditor:
      'Image studio com uma imagem aberta: acima dela, as ferramentas para marcá-la ou estendê-la, e abaixo, as palavras que dizem o que mudar',
  },
  sources: 'Fontes',
  footer: {
    product: 'Produto',
    server: 'Hearthscale Server',
    models: 'Modelos',
    uses: 'Casos de uso',
    dictation: 'Ditado',
    meetingNotes: 'Notas de reunião com IA',
    imageGenerator: 'Gerador de imagens com IA',
    imageEditor: 'Editor de imagens com IA',
    musicGenerator: 'Gerador de música com IA',
    agent: 'Agente de IA local',
    codingTools: 'Claude Code com modelos locais',
    files: 'Converse com seus arquivos',
    offline: 'IA offline',
    private: 'IA privada',
    airGapped: 'IA air-gapped',
    compare: 'Comparativos',
    run: 'O que meu dispositivo roda?',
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
    points: [
      {
        title: 'LLMs privados para toda a equipe.',
        body: 'Rode o Hearthscale Server na sua máquina mais potente, e todos os dispositivos com Windows ou Linux que tenham o Hearthscale usam os modelos que estão nela. Cada pessoa trabalha com o Ash e os outros apps em modelos locais, e nada vai para um serviço na nuvem, a menos que você adicione um.',
      },
      {
        title: 'On-premise, com ou sem internet.',
        body: 'Na mesma rede, os dispositivos encontram o Server por descoberta local e se conectam diretamente a ele, sem conta e sem acesso à internet. De outra rede, eles se conectam com o endpoint id do Server.',
      },
      {
        title: 'Criptografia e aprovação, dispositivo por dispositivo.',
        body: 'As conexões têm criptografia de ponta a ponta com o iroh, e um dispositivo que não está na sua conta precisa da sua aprovação no Server. Um dispositivo conectado pode usar os modelos e nunca tem acesso aos arquivos, processos ou credenciais da máquina do Server.',
      },
      {
        title: 'Seus dados não saem da empresa.',
        body: 'Com modelos locais, prompts, arquivos e gravações ficam nos seus próprios dispositivos, e nós nunca os vemos. Os dados de uso não incluem nenhum conteúdo, e cada dispositivo pode desativar o envio em Settings → Privacy.',
      },
      {
        title: 'Instale do seu jeito.',
        body: 'Use o instalador em cada desktop, a instalação com um comando em um servidor sem tela ou a imagem Docker com uma placa de vídeo NVIDIA, AMD ou Intel.',
      },
      {
        title: 'Cada app em sandbox.',
        body: 'Agentes e apps agem no dispositivo de cada pessoa, em sandbox, com acesso apenas às pastas que essa pessoa liberar e no nível de permissão definido para cada app. No Windows, a sandbox precisa do Windows 11 24H2 com a atualização de agosto de 2026.',
      },
    ],
    faqNote: 'Perguntas frequentes sobre o Hearthscale para empresas.',
    faq: [
      {
        question: 'Podemos rodar o Hearthscale on-premise sem acesso à internet?',
        answer:
          'Sim. Instale o Hearthscale, inicie o Hearthscale Server uma vez com conexão, para que o Server baixe os runtimes, e baixe seus modelos. Depois disso, nada precisa da internet, e os dispositivos na mesma rede encontram o Server por descoberta local.',
      },
      {
        question: 'Quais modelos podemos usar?',
        answer:
          'Qualquer modelo que um runtime do Hearthscale Server consiga rodar, do Hugging Face ou dos seus próprios arquivos: modelos de chat como Qwen e Gemma, e modelos de transcrição, fala, imagem e música.',
      },
      {
        question: 'O Hearthscale está em conformidade com a LGPD e o GDPR?',
        answer:
          'A conformidade depende de como a sua organização usa o Hearthscale. Com modelos locais, prompts, arquivos e gravações ficam nos seus próprios dispositivos, e nós nunca os recebemos. Os dados de uso não incluem nenhum conteúdo, e o envio pode ser desativado em cada dispositivo em Settings → Privacy.',
      },
      {
        question: 'O Hearthscale roda no Mac?',
        answer:
          'Ainda não. O Hearthscale roda no Windows 10 e 11 e no Linux, 64 bits. A versão para macOS está a caminho.',
      },
      {
        question: 'Quanto custa a licença Enterprise?',
        answer:
          'O acesso antecipado é gratuito, inclusive no trabalho. A licença Enterprise chega depois: 20 USD por usuário por mês, ou 200 USD por usuário por ano.',
      },
    ],
  },
  run: {
    h1: 'Quais modelos de IA o seu dispositivo consegue rodar?',
    lead: 'Escolha a memória da sua placa de vídeo e a do seu dispositivo para ver os modelos recomendados, com o tamanho e a velocidade medida de cada um.',
    form: {
      label: 'Seu dispositivo',
      graphics: 'Memória de vídeo',
      none: 'Nenhuma ou vídeo integrado',
      memory: 'Memória',
      cards: 'Placas de vídeo',
      gigabytes: '{0} GB',
      card: '{0}, {1}',
      system: 'Memória RAM',
    },
    kinds: {
      chat: 'Modelos de chat',
      transcription: 'Modelos de transcrição',
      speech: 'Modelos de fala',
      image: 'Modelos de imagem',
      music: 'Modelos de música',
      video: 'Modelos de vídeo',
    },
    fit: {
      whole: {
        label: 'Tudo na placa de vídeo',
        tip: 'Sua placa de vídeo comporta o modelo inteiro, com espaço para o trabalho dele.',
      },
      part: {
        label: 'Parte na placa de vídeo',
        tip: 'Sua placa de vídeo comporta parte do modelo, e o resto fica na memória RAM, que é mais lenta.',
      },
      processor: {
        label: 'No processador',
        tip: 'O modelo fica na memória RAM, e o processador faz o trabalho.',
      },
    },
    speed: '{0} tokens por segundo',
    measured: 'Medido em {0} dispositivos',
    open: 'Abrir no Hearthscale',
    failed: 'Não foi possível carregar os modelos recomendados. Tente novamente mais tarde.',
    explain: {
      title: 'O que define quais modelos de IA o seu dispositivo consegue rodar',
      body: [
        'Memória. Enquanto você usa um modelo, os pesos dele, ou seja, os arquivos que você baixa, ficam na memória. O contexto de um modelo de chat também fica ali: a conversa e os arquivos que você passa para ele.',
        'A placa de vídeo trabalha mais rápido com a própria memória, também chamada de VRAM. O Hearthscale Server reserva 512 MB dela para outros programas, e o contexto de um modelo de chat ocupa 15% do tamanho dos arquivos do modelo, no mínimo 1,5 GB. Quando a placa de vídeo não comporta o modelo inteiro, o resto vai para a memória RAM, que é mais lenta.',
        'Sem placa de vídeo, o processador faz o trabalho, e o Hearthscale recomenda apenas modelos que metade da memória RAM pode comportar. O vídeo integrado compartilha a memória RAM, por isso conta como se não houvesse placa de vídeo.',
        'A quantização guarda os pesos com menor precisão. Uma quantização menor precisa de menos memória e de menos espaço em disco, com alguma perda de qualidade.',
        'Os modelos são recomendados pela mesma estimativa da lista Recommended do Hearthscale Server. Antes de carregar um modelo, o Server planeja a memória com base no que está livre naquele momento.',
      ],
      more: 'Como o Server planeja o carregamento de um modelo',
    },
    sections: {
      '8-gb': {
        title: 'Modelos de chat para 8 GB de VRAM',
        body: 'Os LLMs locais recomendados para uma placa de vídeo de 8 GB e 16 GB de memória RAM. A placa comporta por inteiro um modelo de chat de até 6 GB, com espaço para o contexto.',
      },
      '12-gb': {
        title: 'Modelos de chat para 12 GB de VRAM',
        body: 'Os LLMs locais recomendados para uma placa de vídeo de 12 GB e 32 GB de memória RAM. A placa comporta por inteiro um modelo de chat de até 10 GB, com espaço para o contexto.',
      },
      '16-gb': {
        title: 'Modelos de chat para 16 GB de VRAM',
        body: 'Os LLMs locais recomendados para uma placa de vídeo de 16 GB e 32 GB de memória RAM. A placa comporta por inteiro um modelo de chat de até cerca de 13 GB, com espaço para o contexto.',
      },
      '24-gb': {
        title: 'Modelos de chat para 24 GB de VRAM',
        body: 'Os LLMs locais recomendados para uma placa de vídeo de 24 GB e 64 GB de memória RAM. A placa comporta por inteiro um modelo de chat de até cerca de 20 GB, com espaço para o contexto.',
      },
      'no-graphics-card': {
        title: 'Modelos de chat sem placa de vídeo',
        body: 'Os LLMs locais recomendados para um dispositivo sem placa de vídeo, ou com vídeo integrado, e 16 GB de memória RAM. Metade da memória RAM, 8 GB, fica para o modelo, e o processador faz o trabalho.',
      },
    },
    speeds: {
      title: 'Como as velocidades são medidas',
      body: [
        'O Hearthscale Server mede a velocidade de escrita de cada modelo de chat e envia a mediana do dia em um relatório diário de desempenho enquanto a opção Share usage data estiver ativada.',
        'Uma velocidade aparece quando pelo menos cinco dispositivos enviaram relatórios desse modelo nos últimos 30 dias, todos sem placa de vídeo, todos com memória de vídeo na mesma faixa (até 8, 12, 16 ou 24 GB, ou mais) ou todos com a mesma placa de vídeo. Ela é a mediana das velocidades desses dispositivos. Um relatório não identifica nenhum dispositivo, então dois dispositivos contam como diferentes quando o processador, a memória RAM ou o maior dispositivo gráfico deles são diferentes. Quando menos dispositivos enviaram relatórios de um modelo, ainda não aparece nenhuma velocidade.',
      ],
      more: 'O que um relatório diário contém',
    },
    faqNote: 'Perguntas frequentes sobre rodar IA no seu dispositivo.',
    faq: [
      {
        question: 'Posso rodar IA local sem placa de vídeo?',
        answer:
          'Sim. Sem placa de vídeo, o processador faz o trabalho na memória RAM, o que é mais lento. No formulário desta página, escolha “Nenhuma ou vídeo integrado” para ver os modelos recomendados para a sua memória.',
      },
      {
        question: 'De quanta VRAM eu preciso para rodar um LLM local?',
        answer:
          'A sua placa de vídeo precisa comportar os arquivos do modelo e o contexto, que ocupa 15% do tamanho dos arquivos e no mínimo 1,5 GB. O Hearthscale Server também reserva 512 MB da placa para outros programas. Assim, uma placa de 8 GB comporta por inteiro um modelo de chat de até 6 GB, e uma placa de 24 GB, um de cerca de 20 GB. Quando a placa comporta menos, o resto vai para a memória RAM, que é mais lenta.',
      },
      {
        question: 'Funciona com placas de vídeo AMD?',
        answer:
          'Sim. No Windows e no Linux, o Hearthscale Server roda modelos em placas de vídeo AMD e Intel com a build Vulkan de cada runtime que tenha uma. No Linux, o Server também pode instalar a build ROCm do llama.cpp para placas de vídeo AMD.',
      },
      {
        question: 'Posso rodar IA em um notebook?',
        answer:
          'Sim. O vídeo integrado compartilha a memória RAM, então um notebook com vídeo integrado recebe as recomendações para dispositivos sem placa de vídeo. Um notebook com placa de vídeo dedicada recebe as recomendações para a memória dessa placa.',
      },
      {
        question: 'O que significa tokens por segundo?',
        answer:
          'Um token é um pequeno pedaço de texto, muitas vezes parte de uma palavra. Uma resposta é escrita um token por vez, então os tokens por segundo indicam a rapidez com que ela aparece.',
      },
      {
        question: 'Posso rodar um modelo que não está nesta página?',
        answer:
          'Sim. O Explore, no Hearthscale Server, pesquisa em todo o Hugging Face, e a marca abaixo de cada arquivo mostra se ele cabe na sua placa de vídeo. Qualquer modelo que um runtime do Hearthscale Server consiga rodar é compatível.',
      },
      {
        question: 'Em quais sistemas o Hearthscale roda?',
        answer:
          'Em um dispositivo de 64 bits com Windows 10 ou 11, ou com Linux. A versão para macOS chega em breve.',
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
      h1: 'IA offline no seu dispositivo.',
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
          title: 'Veja o que o seu dispositivo consegue rodar.',
          body: 'Antes de você baixar um modelo, o Hearthscale Server mostra de quanta memória ele precisa e se a sua placa de vídeo comporta o modelo inteiro. Placas de vídeo NVIDIA, AMD e Intel funcionam, e sem placa de vídeo o processador faz o trabalho.',
        },
        {
          title: 'Compartilhe modelos na sua rede.',
          body: 'Rode o Hearthscale Server no seu dispositivo mais potente, e seus outros dispositivos poderão usar os modelos que estão nele. Na mesma rede, você não precisa de conta nem de acesso à internet.',
        },
      ],
      steps: {
        title: 'Do download à IA offline.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale e instale no seu dispositivo com Windows ou Linux. O Hearthscale Server, que roda os modelos, vem junto.',
          },
          {
            title: 'Baixe seus modelos.',
            body: 'Instale o Ash pelo Marketplace para conversar, além de qualquer outro app que você quiser, como o Dictation ou o Image studio. Escolha os modelos recomendados para o seu dispositivo e baixe-os enquanto ainda estiver online.',
          },
          {
            title: 'Desligue a conexão.',
            body: 'Desligue o Wi-Fi ou desconecte o cabo de rede e depois faça uma pergunta ao Ash. A resposta vem do modelo no seu dispositivo.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre IA offline.',
      faq: [
        {
          question: 'O Hearthscale funciona sem conexão com a internet?',
          answer:
            'Sim. Depois de instalar o Hearthscale e um modelo, você pode desligar a conexão. Seus chats, apps e modelos continuam funcionando.',
        },
        {
          question: 'Existe um app de IA offline para Windows?',
          answer:
            'Sim. O Hearthscale roda no Windows 10 e 11 e no Linux de 64 bits. Depois de baixar seus modelos, você pode conversar, ditar, transcrever gravações e criar imagens e músicas sem conexão com a internet.',
        },
        {
          question: 'Posso usar o ChatGPT offline?',
          answer:
            'Não. O ChatGPT roda nos servidores da OpenAI e precisa de conexão com a internet. Com o Hearthscale, você conversa com um modelo como Qwen ou Gemma no seu próprio dispositivo, sem nenhuma conexão.',
        },
        {
          question: 'O que precisa de conexão com a internet?',
          answer:
            'Instalar o Hearthscale e iniciá-lo pela primeira vez, e baixar modelos, apps e atualizações. Navegar na web e usar conectores e serviços na nuvem também exigem conexão.',
        },
        {
          question: 'Quais modelos posso usar offline?',
          answer:
            'Qualquer modelo que um runtime do Hearthscale Server consiga rodar: modelos de chat como Qwen e Gemma, e modelos de fala, imagem, música e vídeo. O Server mostra quais modelos seu dispositivo consegue rodar antes de você baixar um.',
        },
        {
          question: 'De quanta memória um modelo de IA offline precisa?',
          answer:
            'Um modelo de chat precisa de memória para os arquivos dele e para a conversa. Em 4 bits, os arquivos ocupam cerca de 0,6 GB por bilhão de parâmetros, então uma placa de vídeo de 8 GB comporta por inteiro um modelo de chat de cerca de 9 bilhões de parâmetros. Sem placa de vídeo e com 16 GB de memória RAM, o processador roda um modelo de até 8 GB.',
        },
        {
          question: 'Preciso de um dispositivo potente?',
          answer:
            'Não. Uma placa de vídeo deixa os modelos mais rápidos, mas não é obrigatória. Modelos menores funcionam em um notebook comum.',
        },
        {
          question: 'Posso criar imagens e músicas offline?',
          answer:
            'Sim. Instale o Image studio ou o Music studio pelo Marketplace e baixe um modelo para cada um enquanto estiver online. Depois disso, você cria e edita imagens e músicas no seu dispositivo, sem conexão.',
        },
        {
          question: 'O Hearthscale é gratuito?',
          answer: 'Sim. O Hearthscale e os apps próprios dele são gratuitos e não exigem conta.',
        },
      ],
    },
    private: {
      h1: 'Chat de IA privado, no seu próprio dispositivo.',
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
          question: 'A IA local é segura?',
          answer:
            'Seus dados ficam no seu dispositivo, e o Hearthscale limita o que os apps podem fazer. Cada app roda em sandbox, com acesso apenas aos arquivos e pastas que você liberar, e você define um nível de permissão para cada app. No Windows, a sandbox precisa do Windows 11 24H2 com a atualização de agosto de 2026. Um dispositivo que usa os modelos do seu Server nunca tem acesso aos arquivos daquela máquina.',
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
            'Instalar o Hearthscale, a primeira inicialização do Hearthscale Server, quando ele baixa os runtimes adequados ao seu hardware, e baixar modelos, apps e atualizações. Depois disso, o Hearthscale funciona sem conexão.',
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
    server: {
      h1: 'Um servidor de IA em casa para todos os seus dispositivos.',
      lead: [
        'Rode modelos de IA no seu dispositivo mais potente e use-os em todos os outros.',
        'Grátis, com criptografia de ponta a ponta e sem abrir portas.',
      ],
      points: [
        {
          title: 'Sem abrir portas.',
          body: 'Seus dispositivos se conectam ao Server com criptografia de ponta a ponta, e só os dois dispositivos conseguem ler o que enviam. Você não abre nenhuma porta no roteador. Em casa, um dispositivo encontra o Server na rede local, sem conta e sem conexão com a internet. De qualquer outro lugar, os dispositivos se conectam por um servidor de retransmissão público, que não consegue ler o que passa por ele.',
        },
        {
          title: 'Você aprova cada novo dispositivo.',
          body: 'Cada dispositivo em que você entra na sua conta Hearthscale é aprovado uma vez, no navegador, e depois usa o Server sem mais nada para configurar. Qualquer outro dispositivo precisa pedir antes: a janela do Server mostra o nome do dispositivo e o início e o fim do ID dele, e você escolhe Allow ou Deny. Revoke encerra na hora o acesso de um dispositivo.',
        },
        {
          title: 'Seus modelos, nunca seus arquivos.',
          body: 'Um dispositivo conectado pode listar os modelos do Server e enviar prompts para eles. Ele não consegue acessar os arquivos, comandos, senhas ou outras credenciais do dispositivo do Server. Os apps e as ferramentas dos agentes deles sempre rodam no dispositivo em que você trabalha.',
        },
        {
          title: 'Todo tipo de modelo em um só lugar.',
          body: 'O Hearthscale Server baixa, carrega e roda os modelos de todos os seus apps: chat, visão, transcrição, fala, imagem, música e vídeo. O Explore pesquisa no Hugging Face e indica se a sua placa de vídeo comporta cada arquivo. O Server instala a build de cada runtime, o programa que roda um modelo, adequada ao seu hardware.',
        },
        {
          title: 'Um servidor doméstico sem tela.',
          body: 'No Linux ou no Windows, um único comando instala o Server com o hearthd, o comando de terminal, que também pode iniciar o Server toda vez que você faz login. Em um servidor doméstico ou em um NAS, rode o Server no Docker, com uma placa de vídeo NVIDIA, AMD ou Intel, ou só no processador. Você configura tudo uma vez, no navegador.',
        },
        {
          title: 'Gerencie de qualquer dispositivo.',
          body: 'Abra a janela do Server do seu servidor doméstico no Hearthscale, no seu notebook. Ela funciona igual à janela no próprio dispositivo do Server: baixe, carregue e exclua modelos, e troque as builds dos runtimes. Quando um app em outro dispositivo precisa de um modelo, nada é baixado até você aprovar o pedido na janela do Server.',
        },
      ],
      steps: {
        title: 'Monte seu servidor de IA em casa.',
        items: [
          {
            title: 'Instale o Server.',
            body: 'No dispositivo com a placa de vídeo mais potente e mais memória, instale o Hearthscale ou só o Hearthscale Server. Em um dispositivo sem tela, use a instalação com um comando ou o Docker. A primeira inicialização baixa os runtimes para este dispositivo, então precisa de conexão com a internet uma vez.',
          },
          {
            title: 'Baixe um modelo.',
            body: 'Abra o Explore na janela do Server. Recommended mostra primeiro os modelos para este dispositivo. Escolha um modelo e um arquivo e depois Download.',
          },
          {
            title: 'Conecte seus outros dispositivos.',
            body: 'Entre na mesma conta Hearthscale em cada dispositivo, ou adicione o Server em Settings → Providers → Add a device e escolha Allow no Server. No seletor de modelos, os modelos do Server aparecem com On e o nome do dispositivo, como On homelab.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre o Hearthscale Server.',
      faq: [
        {
          question: 'O que é um servidor de IA em casa?',
          answer:
            'Um servidor de IA em casa é um dispositivo na sua casa que roda modelos de IA para os seus outros dispositivos, e assim um notebook pode usar modelos maiores do que conseguiria rodar sozinho. Ele também é chamado de servidor de LLM self-hosted: um LLM, ou grande modelo de linguagem, é o tipo de modelo por trás de um chat. Com o Hearthscale, qualquer dispositivo Windows ou Linux de 64 bits com o Hearthscale Server pode ser um, como um desktop com uma placa de vídeo potente, um mini PC ou um NAS.',
        },
        {
          question: 'Como uso um LLM local a partir de outro dispositivo?',
          answer:
            'Instale o Hearthscale no outro dispositivo. Entre na mesma conta Hearthscale nos dois, ou adicione o Server com o endpoint id da janela do Server e autorize o novo dispositivo nela. Depois, escolha um dos modelos do Server em uma conversa, e as respostas vêm do Server.',
        },
        {
          question: 'Posso usar meu servidor de IA fora de casa?',
          answer:
            'Sim. Um dispositivo na sua conta acessa o Server de qualquer rede, sem abrir portas e sem configurar VPN. Um dispositivo que não está na sua conta precisa do endpoint id do Server, que reúne o endereço e a chave, em API & access, na janela do Server. O dispositivo do Server precisa ficar ligado, fora do modo de suspensão e conectado.',
        },
        {
          question: 'O Server tem uma API de LLM local?',
          answer:
            'Sim. Outros programas no dispositivo do Server podem usar os modelos por uma API compatível com a da OpenAI em http://127.0.0.1:7283/v1, com o token de API & access. O endereço só funciona nesse dispositivo, então os outros dispositivos usam o Server pelo Hearthscale. A API responde às APIs Chat Completions e Responses da OpenAI e à Messages API da Anthropic.',
        },
        {
          question: 'Posso rodar o Server no Docker?',
          answer:
            'Sim. A imagem hearthscale/server roda em dispositivos x86 de 64 bits (x64) e guarda modelos e configurações em um único volume. Para uma placa de vídeo NVIDIA, instale o NVIDIA Container Toolkit no host; para uma placa AMD ou Intel, dê ao contêiner acesso a /dev/dri. Sem placa de vídeo, os modelos rodam no processador.',
        },
        {
          question: 'De que hardware um servidor de IA em casa precisa?',
          answer:
            'Um dispositivo de 64 bits com Windows 10 ou 11, ou com Linux, que fique ligado: um dispositivo em suspensão não consegue responder. Quanto mais memória a placa de vídeo tiver, maiores os modelos que ela comporta, e o Explore indica se ela comporta cada arquivo antes de você baixá-lo. Sem placa de vídeo, os modelos rodam no processador.',
        },
        {
          question: 'O Hearthscale Server roda no Mac?',
          answer: 'Ainda não. O Hearthscale Server roda no Windows 10 e 11 e no Linux, 64 bits.',
        },
        {
          question: 'O Hearthscale Server é gratuito?',
          answer:
            'Sim, assim como o Hearthscale, e não exige conta. Durante o acesso antecipado, o Server também é gratuito no trabalho.',
        },
      ],
    },
    agent: {
      h1: 'Um agente de IA local para o seu dispositivo.',
      lead: [
        'Peça ao Ash, um agente de IA gratuito, que trabalhe nos seus arquivos, documentos e código.',
        'Com privacidade, usando um modelo no seu próprio dispositivo.',
      ],
      points: [
        {
          title: 'Um agente de IA que roda localmente.',
          body: 'O Ash usa um modelo de chat que roda neste dispositivo ou em outro com o Hearthscale Server e é capaz de usar ferramentas, como ler um arquivo ou executar um comando. Com um modelo local, seus prompts e arquivos ficam nos seus dispositivos, e você pode trabalhar sem conexão com a internet. Só a pesquisa na web e os conectores para serviços online precisam de conexão.',
        },
        {
          title: 'Pergunte sobre seus arquivos e seus números.',
          body: 'O Ash lê os arquivos da sua pasta pessoal e das pastas que você anexa a uma conversa. Para um total, uma média ou um gráfico, o Ash escreve um pequeno programa em Python que lê o arquivo CSV ou a planilha e depois informa o número com o período e a quantidade de linhas por trás dele. Experimente “Quanto gastei com mercado no mês passado? O arquivo exportado está em Downloads.”',
        },
        {
          title: 'Crie documentos e organize pastas.',
          body: 'Peça um arquivo Word, Excel ou PowerPoint, e o Ash cria o arquivo e depois lê de novo o arquivo salvo para conferir se ele atende ao seu pedido. Para organizar uma pasta, o Ash separa os arquivos por tipo, encontra duplicatas pelo conteúdo e conta os arquivos no final, para que nenhum se perca. O Ash só exclui uma duplicata quando você pede. Experimente “Separe as notas fiscais da minha pasta Downloads em uma pasta chamada Notas fiscais.”',
        },
        {
          title: 'Pesquise na web, com fontes.',
          body: 'Com o app Browser, que é instalado com o Ash, uma pergunta vira de duas a cinco perguntas menores, e o Ash lê páginas da web para cada uma. Uma informação só fica no relatório quando o trecho citado que a sustenta está em uma página que o Ash leu, e cada informação traz o link da página. Experimente “Pesquise se bombas de calor funcionam bem em casas antigas com radiadores.”',
        },
        {
          title: 'Um agente de programação local.',
          body: 'Dê ao Ash uma pasta de repositório com acesso de leitura e escrita, e depois descreva a mudança e como verificá-la. Revise as mudanças no Diff, comente linhas para a sua próxima mensagem e rode seus próprios comandos no Terminal, ao lado da conversa. Experimente “Encontre onde os timeouts das requisições são configurados, melhore a mensagem de erro e mostre os arquivos alterados.”',
        },
        {
          title: 'Uma sandbox e os níveis de permissão que você escolhe.',
          body: 'Os comandos rodam em uma sandbox que os limita às pastas em que o Ash trabalha. No Supervised, o nível em que uma nova instalação começa, o Ash pergunta antes de cada passo fora do acesso que você deu. No Auto, uma revisão verifica esse passo e recusa o que não passa nela; no Full access, o passo é executado.',
        },
      ],
      steps: {
        title: 'Da instalação à primeira tarefa.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale para Windows ou Linux e siga os primeiros passos. Baixe um modelo recomendado quando a configuração oferecer um, ou depois, pelo seletor de modelos.',
          },
          {
            title: 'Instale o Ash.',
            body: 'Escolha Marketplace na barra lateral, abra o Ash e escolha Install. O Browser vem com o Ash para pesquisas na web; desative-o no cartão de instalação se não quiser.',
          },
          {
            title: 'Dê uma tarefa ao Ash.',
            body: 'Escolha um modelo no canto inferior direito do campo de mensagem, digite um pedido e pressione Enter. Comece com uma tarefa cujo resultado seja fácil de conferir, como “Me ajude a planejar três jantares com arroz, espinafre, limão e grão-de-bico.”',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre o Ash e agentes de IA locais.',
      faq: [
        {
          question: 'Existe um agente de IA gratuito para Windows?',
          answer:
            'Sim. O Ash é gratuito, assim como o Hearthscale e os outros apps próprios do Hearthscale, e roda no Windows 10 e 11 e no Linux. Você não precisa de conta, e o acesso antecipado é gratuito para todos, inclusive no trabalho.',
        },
        {
          question: 'Quais modelos o Ash pode usar?',
          answer:
            'Qualquer modelo de chat capaz de usar ferramentas: neste dispositivo, em outro com o Hearthscale Server, no Ollama ou no LM Studio, ou em um serviço na nuvem que você adicionar. No Explore, na janela do Server, um ícone em cada modelo mostra se ele é capaz de usar ferramentas. Com um serviço na nuvem, o que você enviar vai para esse serviço.',
        },
        {
          question: 'Do que eu preciso para rodar um agente de IA local?',
          answer:
            'Windows 10 ou 11, ou Linux, em um dispositivo de 64 bits. A placa de vídeo é opcional; com uma, as respostas chegam mais rápido. No Windows, a sandbox de comandos precisa do Windows 11 24H2 com a atualização de agosto de 2026 ou posterior. Em uma versão mais antiga, Settings → Permissions mostra Not enforced, e os comandos rodam com o seu próprio acesso.',
        },
        {
          question: 'O Ash funciona offline?',
          answer:
            'Sim, com um modelo local. Perguntas sobre seus arquivos, números, documentos e código funcionam sem conexão com a internet. A pesquisa na web precisa de conexão, assim como os conectores para serviços online e os modelos na nuvem.',
        },
        {
          question: 'O Ash pode controlar meu mouse ou outros programas?',
          answer:
            'Não. O Ash não move o mouse nem usa as janelas de outros programas. O Ash trabalha com arquivos, com comandos na sandbox e com o app Browser, onde pode clicar e digitar em páginas da web, em uma aba que você pode abrir ao lado da conversa.',
        },
        {
          question: 'O Ash roda no Mac?',
          answer: 'Ainda não. O Hearthscale e o Ash rodam no Windows 10 e 11 e no Linux, 64 bits.',
        },
        {
          question: 'O Ash pode executar tarefas agendadas?',
          answer:
            'Sim, com o app gratuito Schedules. Peça em uma conversa, como “Toda sexta às 17h, liste as tarefas pendentes das minhas notas em Documentos”, ou crie a tarefa no Schedules. As tarefas rodam enquanto o Hearthscale estiver em execução, mesmo com a janela fechada.',
        },
        {
          question: 'O Ash se lembra das coisas entre conversas?',
          answer:
            'Sim, em um projeto. O Ash guarda notas sobre o seu trabalho no projeto e as lê no início de cada conversa desse projeto. Leia, edite ou desative as notas em Settings → Memory.',
        },
      ],
    },
    codingTools: {
      h1: 'Claude Code e Codex com modelos locais.',
      lead: [
        'Rode seu agente de programação com um modelo deste dispositivo ou de outro dispositivo seu.',
        'Grátis, com um só comando, e a sua configuração continua como está.',
      ],
      points: [
        {
          title: 'Um modelo local no lugar de um modelo na nuvem.',
          body: 'O Claude Code e o Codex enviam as requisições para um modelo do seu Hearthscale Server, e não para a Anthropic ou a OpenAI. Seus prompts, seus arquivos e as respostas do modelo ficam nos seus dispositivos. A ferramenta envia o token da API de modelos, e não o login da sua conta Claude ou ChatGPT, então os limites de uso do seu plano não se aplicam.',
        },
        {
          title: 'O modelo em um dispositivo, a ferramenta em outro.',
          body: 'Deixe o modelo em um desktop cuja placa de vídeo tem bastante memória e trabalhe em um notebook. A ferramenta lê e altera arquivos e roda os comandos dela no dispositivo em que você trabalha. Só as requisições dela ao modelo vão para o outro dispositivo, pela conexão criptografada que o Hearthscale já usa entre os seus dispositivos, sem abrir portas. Esse dispositivo não tem acesso aos seus arquivos, comandos ou credenciais.',
        },
        {
          title: 'Em Settings, ou com um só comando.',
          body: 'Em Settings → Model API, escolha um modelo no cartão do Claude Code ou do Codex, depois escolha Open in a folder… e selecione a pasta do seu projeto. Seu app de terminal padrão abre nessa pasta, com a ferramenta usando esse modelo. Em um terminal, hearthscale launch claude e hearthscale launch codex fazem o mesmo.',
        },
        {
          title: 'Sua configuração continua como está.',
          body: 'O Hearthscale não altera nenhum arquivo das duas ferramentas e configura só a ferramenta que inicia. Se você iniciar o claude ou o codex diretamente, eles usam a configuração e a conta de sempre.',
        },
        {
          title: 'O contexto do modelo, a cada início.',
          body: 'Quando uma ferramenta inicia, o Hearthscale passa para ela o contexto do modelo: o contexto com que o modelo está carregado, ou o que o Server dele planeja com base na memória livre. Com isso, a ferramenta compacta uma conversa longa antes que o Server a recuse.',
        },
        {
          title: 'Para qualquer programa com URL base.',
          body: 'A API de modelos responde às APIs Chat Completions e Responses da OpenAI e à Messages API da Anthropic em http://127.0.0.1:7286, com um token. Qualquer programa que permita definir uma URL base para a API da OpenAI ou da Anthropic pode usar seus modelos por meio da API de modelos, enquanto o Hearthscale estiver em execução.',
        },
      ],
      steps: {
        title: 'Da instalação à primeira tarefa.',
        items: [
          {
            title: 'Instale o Hearthscale e um modelo.',
            body: 'Baixe o Hearthscale para Windows ou Linux e siga os primeiros passos. Depois, baixe um modelo de chat capaz de usar ferramentas: no Explore, na janela do Server, um ícone em um resultado mostra que o modelo é capaz de usar ferramentas.',
          },
          {
            title: 'Instale o Claude Code ou o Codex.',
            body: 'Instale cada ferramenta seguindo as instruções do desenvolvedor. O Hearthscale encontra cada uma pelo comando dela, claude ou codex. Depois de instalar uma, abra um novo terminal.',
          },
          {
            title: 'Inicie a ferramenta no seu projeto.',
            body: 'Abra Settings → Model API e ative Let programs on this device use your models. Escolha um modelo no cartão da ferramenta, depois Open in a folder…, e selecione a pasta do seu projeto. Ou rode hearthscale launch claude nessa pasta.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre o Claude Code, o Codex e modelos locais.',
      faq: [
        {
          question: 'O Claude Code pode usar um modelo local?',
          answer:
            'Sim. O Hearthscale Server responde à Messages API da Anthropic, que o Claude Code usa. Ative Settings → Model API e inicie o Claude Code por essa página ou com hearthscale launch claude, e as requisições dele vão para o modelo que você escolher.',
        },
        {
          question: 'O Claude Code é gratuito com um modelo local?',
          answer:
            'O Hearthscale, o Hearthscale Server e a API de modelos são gratuitos, e um modelo local não custa nada por requisição. O Claude Code envia o token da API de modelos, e não o login da sua conta Claude, então os limites de uso do seu plano não se aplicam.',
        },
        {
          question: 'Qual modelo local usar com o Claude Code?',
          answer:
            'Um modelo de chat capaz de usar ferramentas, com um contexto de cerca de 64.000 tokens ou mais. O Claude Code e o Codex trabalham por chamadas de ferramentas e enviam instruções longas a cada requisição. Um modelo menor, ou uma quantização menor dele, deixa espaço para um contexto mais longo na mesma placa de vídeo.',
        },
        {
          question: 'Posso usar um modelo em outro dispositivo?',
          answer:
            'Sim. A API de modelos oferece os modelos de chat de todos os Hearthscale Servers que este dispositivo usa: os Servers da sua conta e os que você adicionou e que autorizaram este dispositivo. Um modelo em outro dispositivo tem um id com o nome desse dispositivo, como qwen3.6-35b-a3b@desk. Esse dispositivo precisa estar ligado, com o Server dele em execução.',
        },
        {
          question: 'O Codex também funciona com modelos locais?',
          answer:
            'Sim. O Codex usa a Responses API da API de modelos, por meio de um provedor chamado hearthscale que o hearthscale launch codex passa como opções --config. As opções valem só para essa execução, e o codex iniciado diretamente mantém a sua configuração de sempre.',
        },
        {
          question: 'O Claude Code ainda envia algo para a Anthropic?',
          answer:
            'Seus prompts, seus arquivos e as respostas do modelo vão só para os seus Servers. O Claude Code ainda faz algumas requisições próprias, como métricas de uso e verificações de atualização. O guia completo mostra as duas configurações que desativam essas requisições.',
        },
        {
          question: 'Os pedidos de permissão do Claude Code continuam valendo?',
          answer:
            'Sim. O Claude Code e o Codex rodam como programas seus, fora da sandbox e dos níveis de permissão do Hearthscale, e os pedidos de permissão deles continuam valendo.',
        },
        {
          question: 'Isso funciona no Mac?',
          answer: 'Ainda não. O Hearthscale roda no Windows 10 e 11 e no Linux, 64 bits.',
        },
      ],
    },
    dictation: {
      h1: 'Ditado por voz que funciona offline.',
      lead: [
        'Segure uma tecla e fale, e o texto aparece onde você estiver digitando.',
        'Voz para texto grátis para Windows e Linux, no seu próprio dispositivo.',
      ],
      points: [
        {
          title: 'Voz em texto em qualquer programa.',
          body: 'Segure Ctrl+Shift+Space em um documento, um e-mail, um chat ou um terminal e fale. Solte, e o texto aparece onde você estava digitando. Se o modelo de fala tiver streaming, as palavras aparecem enquanto você fala. Escolha outras teclas em Settings, ou uma tecla só, como Right Ctrl (o Ctrl direito).',
        },
        {
          title: 'Voz para texto offline.',
          body: 'O Hearthscale Server roda o modelo de fala no seu próprio dispositivo, então você pode ditar sem conexão com a internet. O áudio fica na memória só até o próximo texto aparecer. Um modelo na nuvem só é usado se você escolher um para o Dictation.',
        },
        {
          title: 'Texto limpo, não uma transcrição crua.',
          body: 'O Clean up remove palavras de preenchimento e falsos começos, mantém sua última correção e corrige a pontuação, com um modelo de chat no seu dispositivo. O estilo se ajusta ao programa em que você escreve: um chat, um e-mail ou uma ferramenta de programação. Sem um modelo de chat, sons como “uh” e “hmm” continuam sendo removidos.',
        },
        {
          title: 'Seus nomes e termos, escritos do jeito certo.',
          body: 'Adicione ao dicionário os nomes e termos que você fala. Para uma palavra que sempre sai errada, escreva uma linha como “Parakeet = para keet”. Com um modelo de fala que tem tradução, o Translate to English gera texto em inglês a partir de qualquer idioma.',
        },
        {
          title: 'Escolha seu modelo de fala.',
          body: 'Escolha seus idiomas, e a lista mostra os modelos de fala para eles, como Whisper e Parakeet. Cada linha mostra uma nota de A a F para os erros e quanto tempo 30 segundos de fala levaram em um hardware de referência. Get more models abre o Hearthscale Server, com os modelos de fala para os seus idiomas.',
        },
        {
          title: 'Ditado no Linux.',
          body: 'O Dictation funciona no X11 e no Wayland. Na primeira vez, digite sua senha para dar ao Hearthscale acesso ao teclado. O texto entra pela área de transferência, que é restaurada logo depois. Em um terminal, o Ctrl direito ou um botão do mouse funciona bem como tecla, porque não digita nada ali.',
        },
      ],
      steps: {
        title: 'Comece a ditar em três passos.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale para Windows 10 ou 11, ou Linux. É gratuito, não exige conta e vem com o Hearthscale Server, que roda o modelo de fala.',
          },
          {
            title: 'Instale o Dictation.',
            body: 'No Hearthscale, abra o Marketplace, escolha Dictation e depois Install. O Dictation é gratuito e não tem janela para abrir: as teclas funcionam em todos os programas.',
          },
          {
            title: 'Baixe um modelo e fale.',
            body: 'Baixe o modelo de fala que a introdução oferece para o seu idioma e, se quiser, um modelo de chat para limpar o texto. Depois, segure Ctrl+Shift+Space, fale e solte.',
          },
        ],
      },
      compare: {
        title: 'Como o Dictation se compara.',
        note: 'Dados das páginas de cada fabricante, verificados em 16 de novembro de 2026. A digitação por voz vem com o Windows, o Wispr Flow também roda no Mac e em celulares, e com o Dragon você também pode controlar o dispositivo por voz.',
        columns: ['Dictation', 'Digitação por voz do Windows', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'Onde a fala vira texto',
            cells: [
              'No seu dispositivo',
              'No serviço online da Microsoft',
              'Na nuvem da Wispr',
              'No dispositivo',
            ],
          },
          {
            label: 'Sem conexão com a internet',
            cells: ['Funciona', 'Não funciona', 'Não funciona', 'Funciona depois de ativado'],
          },
          {
            label: 'Sistemas',
            cells: ['Windows e Linux', 'Windows', 'Mac, Windows, iPhone e Android', 'Windows'],
          },
          {
            label: 'Preço',
            cells: [
              'Grátis',
              'Incluída no Windows',
              'Grátis com limite semanal de palavras, ou 15 USD por mês',
              'Licença paga',
            ],
          },
          {
            label: 'Comandos de voz',
            cells: [
              'Não',
              'Edições, como “delete that”',
              'Reescreve o texto selecionado, no Pro',
              'Comandos e macros para qualquer programa',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: digitação por voz no PC',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: preços', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: controle de dados', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: como usar o Command Mode',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: ficha técnica do Dragon Professional v16',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre ditado por voz.',
      faq: [
        {
          question: 'Existe um programa de ditado gratuito para Windows?',
          answer:
            'Sim. O Dictation é gratuito, assim como o Hearthscale, e não exige conta. Os dois funcionam no Windows 10 e 11 e no Linux, 64 bits.',
        },
        {
          question: 'É possível converter voz em texto offline no Windows 11?',
          answer:
            'Com o Dictation, sim: depois de baixar o modelo de fala, você pode desligar a conexão com a internet. A digitação por voz do Windows, que você abre com a tecla Windows+H, precisa de conexão, porque usa o reconhecimento de fala online da Microsoft.',
        },
        {
          question: 'Como transformo voz em texto no meu dispositivo?',
          answer:
            'Segure Ctrl+Shift+Space onde você puder digitar, de um editor de texto a um navegador ou um terminal, fale e solte. Um campo de senha nunca é lido, e as palavras que você dita em um deles ficam fora do History.',
        },
        {
          question: 'Em quais idiomas posso ditar?',
          answer:
            'Nos idiomas do modelo de fala que você escolher. Escolha seus idiomas em Models, em Settings → Apps → Dictation, e a lista mostra os modelos para eles. O app Hearthscale em si está em inglês.',
        },
        {
          question: 'Preciso de placa de vídeo para converter voz em texto?',
          answer:
            'Não. O Hearthscale Server roda modelos Whisper no processador. Uma placa de vídeo deixa mais rápida a limpeza do texto com um modelo de chat.',
        },
        {
          question: 'O ditado funciona no Wayland?',
          answer:
            'Sim. As teclas funcionam do mesmo jeito no X11 e no Wayland. No Wayland, não é possível saber qual programa está em primeiro plano, então o estilo do texto não se ajusta a ele.',
        },
        {
          question: 'Onde fica o histórico de ditados?',
          answer:
            'No seu dispositivo. O History guarda cada ditado para que você possa copiá-lo de novo, e você o abre em Settings ou pelo ícone na bandeja do sistema. Desative Keep history, e o histórico é apagado.',
        },
        {
          question: 'Existe versão para Mac?',
          answer:
            'Ainda não. O Hearthscale está disponível para Windows 10 e 11 e para Linux, 64 bits.',
        },
      ],
    },
    meetingNotes: {
      h1: 'Anotações de reunião com IA, sem bot na chamada.',
      lead: [
        'Cada palavra no momento em que é dita, e notas claras quando a reunião termina.',
        'No seu próprio dispositivo, para Windows e Linux. Grátis e sem conta.',
      ],
      points: [
        {
          title: 'IA para anotações de reunião, sem bot.',
          body: 'Os dois lados da chamada são captados pelo seu microfone e pelo som que o seu dispositivo reproduz. Nada entra na reunião, então qualquer programa de chamadas funciona, e uma reunião presencial também. Quando um programa de chamadas começa a usar o seu microfone, aparece a pergunta se você quer fazer anotações.',
        },
        {
          title: 'Notas no formato da sua reunião.',
          body: 'Escreva tópicos curtos em My notes enquanto as pessoas falam e depois escolha Stop. Seus tópicos e a transcrição viram notas nas seções de um tipo de reunião, como uma reunião 1:1 ou uma ligação de vendas. Suas próprias palavras ficam como você escreveu, e o horário depois de cada linha acrescentada abre aquele momento da transcrição.',
        },
        {
          title: 'Transcrição ao vivo, com nomes.',
          body: 'Cada linha aparece enquanto as pessoas falam, com quem disse e quando. Dê um nome a cada pessoa uma única vez, e todas as linhas dela recebem esse nome. Para distinguir as vozes, é preciso um modelo de identificação de falantes, chamado modelo de diarização, que é opcional.',
        },
        {
          title: 'Pergunte sobre uma reunião ou sobre todas.',
          body: 'O Ask responde a perguntas sobre uma reunião, ou sobre todas as reuniões a partir da página inicial. Salve os pedidos que você faz com frequência, como um e-mail de acompanhamento ou os próximos passos, e digite / para usar um deles. O Search encontra reuniões pelo título, pelas notas ou pela transcrição.',
        },
        {
          title: 'Transcreva a gravação de uma reunião.',
          body: 'Já tem uma gravação? Escolha Transcribe a recording e selecione o arquivo de áudio. Ele vira uma reunião como qualquer outra, com transcrição e notas.',
        },
        {
          title: 'Transcrição de reuniões local e offline.',
          body: 'Com os modelos de transcrição e de chat no seu dispositivo, a transcrição e as notas não precisam de conexão com a internet. O áudio não é guardado: cada reunião é uma pasta de arquivos de texto (Markdown) no seu dispositivo. Nada sai dele, a menos que você escolha um modelo na nuvem.',
        },
      ],
      steps: {
        title: 'Suas primeiras notas em três passos.',
        items: [
          {
            title: 'Baixe o Hearthscale.',
            body: 'O Hearthscale é gratuito para Windows 10 e 11 e para Linux, e não exige conta. O Hearthscale Server, que é instalado junto, roda os modelos.',
          },
          {
            title: 'Adicione o Meeting notes.',
            body: 'Instale o Meeting notes pelo Marketplace. A introdução oferece um modelo de transcrição e um modelo de chat recomendados para o seu dispositivo: baixe os dois.',
          },
          {
            title: 'Grave uma reunião.',
            body: 'Abra o Meeting notes pela barra lateral e escolha Record. Escolha Stop quando a reunião terminar, e suas notas aparecem.',
          },
        ],
      },
      compare: {
        title: 'Como o Meeting notes se compara.',
        note: 'Dados das páginas de cada fabricante, verificados em 16 de novembro de 2026. Otter, Granola e Fireflies também rodam no Mac e em celulares, e permitem que uma equipe compartilhe notas.',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'Grava sem bot na chamada',
            cells: ['Sim', 'Sim, no app para desktop', 'Sim', 'Sim, no app para desktop'],
          },
          {
            label: 'Onde a fala vira texto',
            cells: ['No seu dispositivo', 'Na nuvem', 'Na nuvem', 'Na nuvem'],
          },
          {
            label: 'Sem conexão com a internet',
            cells: [
              'Funciona',
              'Grava, e transcreve quando houver conexão',
              'A transcrição precisa de conexão',
              'A transcrição precisa de conexão',
            ],
          },
          {
            label: 'Sistemas',
            cells: [
              'Windows e Linux',
              'Mac, Windows, iPhone, Android e Chrome',
              'Mac, Windows, iPhone e Android',
              'Mac, Windows, iPhone, Android e Chrome',
            ],
          },
          {
            label: 'Plano gratuito',
            cells: [
              'Grátis, sem limite de minutos',
              '300 minutos por mês, 30 minutos por reunião',
              'Notas com mais de 30 dias exigem um plano pago',
              'Resumos de IA limitados, 400 minutos de armazenamento',
            ],
          },
          { label: 'Conta', cells: ['Não é necessária', 'Necessária', 'Necessária', 'Necessária'] },
        ],
        sources: [
          { label: 'Otter: preços', url: 'https://otter.ai/pricing' },
          { label: 'Otter: página inicial', url: 'https://otter.ai/' },
          { label: 'Otter: app para desktop', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Ajuda do Otter: gravar offline',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: página inicial', url: 'https://www.granola.ai/' },
          { label: 'Granola: preços', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: segurança', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: preços', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: app para desktop', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: lançamento do app para desktop',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Guia do Fireflies: enviar arquivos no app para celular',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre anotações de reunião com IA.',
      faq: [
        {
          question: 'Um bot entra na minha reunião?',
          answer:
            'Não. Nada entra na chamada, então as outras pessoas não veem nenhum bot nem participante extra. O seu próprio dispositivo grava a reunião.',
        },
        {
          question: 'Funciona com Zoom, Microsoft Teams e Google Meet?',
          answer:
            'Sim, e com Webex, Zoho Meeting, Jitsi Meet, huddles do Slack, Discord, WhatsApp e qualquer outro programa de chamadas, no navegador ou como app. O áudio é captado do seu próprio dispositivo, não do serviço de chamadas.',
        },
        {
          question: 'Funciona em reuniões presenciais, aulas e ligações telefônicas?',
          answer:
            'Sim. Em uma sala, o microfone do seu dispositivo grava todas as pessoas que falam perto dele, então uma reunião presencial ou uma aula funciona como uma chamada. Uma ligação é captada por completo quando você a faz com um programa de chamadas no seu dispositivo. Em uma ligação feita em outro telefone, só é gravado o que o microfone do seu dispositivo ouve.',
        },
        {
          question: 'Preciso de consentimento para gravar uma reunião?',
          answer:
            'Peça sempre. Avise a todos que você faz anotações a partir de uma gravação e obtenha o consentimento deles antes de escolher Record. Como nenhum bot entra na chamada, as outras pessoas não veem nenhum sinal da gravação. As regras sobre gravação variam de país para país.',
        },
        {
          question: 'Posso usar em reuniões com pacientes ou clientes?',
          answer:
            'Com os modelos no seu dispositivo, o áudio, a transcrição e as notas ficam nele, e o áudio não é guardado. Com um modelo em outro dos seus dispositivos, o que esse modelo precisa receber vai para lá por uma conexão criptografada. Com um modelo na nuvem, vai para o provedor. Os dados de uso nunca incluem suas conversas ou arquivos, e você pode desativar o envio em Settings → Privacy.',
        },
        {
          question: 'Existe IA para anotações de reunião grátis e sem limites?',
          answer:
            'O Meeting notes é gratuito e não exige conta. Não há minutos para contar nem limite de reuniões, porque o trabalho acontece no seu próprio dispositivo.',
        },
        {
          question: 'Em quais idiomas é possível transcrever?',
          answer:
            'Nos idiomas do modelo de transcrição que você escolher. Em Settings → Apps → Meeting notes, escolha seus idiomas em Models e depois um modelo para eles. Os menus do Hearthscale estão em inglês.',
        },
        {
          question: 'Do que eu preciso para usar?',
          answer:
            'Windows 10 ou 11, ou Linux, em um dispositivo de 64 bits. A introdução oferece os modelos recomendados para o seu dispositivo. As notas de um modelo de chat com menos de cerca de 4 bilhões de parâmetros, uma medida do tamanho de um modelo, muitas vezes repetem a transcrição, então escolha um maior se o seu dispositivo conseguir rodá-lo.',
        },
        {
          question: 'Existe versão para Mac?',
          answer: 'Ainda não. O Hearthscale e o Meeting notes rodam no Windows 10 e 11 e no Linux.',
        },
      ],
    },
    imageGenerator: {
      h1: 'Crie e edite imagens com IA local.',
      lead: [
        'Escreva o que você quer ver, e a imagem é criada no seu próprio dispositivo.',
        'Grátis para Windows e Linux, sem créditos e sem conta.',
      ],
      points: [
        {
          title: 'Imagens a partir de poucas palavras.',
          body: 'Descreva a imagem e escolha Make. Escolha o formato e o tamanho e, se quiser, adicione um estilo como Photo, Watercolour ou Pixel art. Depois, varie uma imagem um pouco ou bastante, ou crie outras parecidas.',
        },
        {
          title: 'Edite suas fotos com palavras.',
          body: 'Abra uma foto sua ou uma imagem que você criou e diga o que mudar, como a estação do ano ou a luz. Para mudar uma parte, marque-a com o pincel ou com uma caixa e diga o que vai ali; tudo o que estiver fora das marcas continua como estava. Com um modelo feito para edição, como Qwen-Image-Edit ou FLUX.1 Kontext, um clique remove todo o texto ou o fundo. Você também pode estender uma imagem além das bordas ou ampliá-la em uma cópia maior e mais nítida.',
        },
        {
          title: 'Rode Stable Diffusion e FLUX localmente.',
          body: 'O Hearthscale Server roda as famílias de modelos de imagem Stable Diffusion, FLUX, Qwen-Image e Z-Image, entre outras, com modelos como FLUX 3 Image Klein e Qwen-Image 2.1. Escolha um modelo no seletor abaixo do prompt ou pesquise, a partir do Server, no Hugging Face, o site onde modelos abertos são compartilhados. Compare de dois a quatro modelos com o mesmo texto, lado a lado, para escolher o que você prefere.',
        },
        {
          title: 'Um gerador de imagens com IA offline.',
          body: 'Depois dos primeiros downloads, o Image studio não precisa de conexão com a internet. Seus textos e imagens vão só para os seus próprios Hearthscale Servers, nunca para um serviço na nuvem, e as imagens ficam na pasta do próprio Image studio.',
        },
        {
          title: 'Veja o que o seu dispositivo consegue rodar.',
          body: 'Um modelo grande demais para o seu dispositivo nunca é recomendado. Antes de você baixar um arquivo no Server, uma marca abaixo dele mostra se a sua placa de vídeo comporta o modelo inteiro ou parte dele, ou se o arquivo provavelmente é grande demais para o seu dispositivo.',
        },
        {
          title: 'Use a placa de vídeo de outro dispositivo.',
          body: 'As imagens são criadas neste dispositivo ou em um Hearthscale Server que você pareou com ele. Pareie um notebook com o Server do seu desktop e crie imagens no notebook com a placa de vídeo do desktop. A conexão entre eles tem criptografia de ponta a ponta.',
        },
      ],
      steps: {
        title: 'Sua primeira imagem em três passos.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale para Windows 10 ou 11, ou Linux de 64 bits, e abra-o. O Hearthscale Server vem junto e instala os programas que rodam modelos de imagem, então não há configuração para seguir. A primeira inicialização precisa de conexão com a internet.',
          },
          {
            title: 'Instale o Image studio.',
            body: 'Abra o Image studio no Marketplace e escolha Install. O Image studio é gratuito e não exige conta.',
          },
          {
            title: 'Baixe um modelo e escolha Make.',
            body: 'Quando abrir o Image studio pela primeira vez, baixe o modelo de imagem recomendado para o seu dispositivo. Depois, escreva o que você quer ver e escolha Make.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre criar imagens com IA local.',
      faq: [
        {
          question: 'Este gerador de imagens com IA é gratuito?',
          answer:
            'Sim. O Hearthscale e o Image studio são gratuitos e não exigem conta. As imagens são criadas no seu próprio dispositivo, então não há créditos para comprar nem limite de quantas você cria.',
        },
        {
          question: 'Posso gerar imagens com IA offline?',
          answer:
            'Sim. Você só precisa de conexão com a internet para instalar o Hearthscale e o Image studio e para baixar modelos. Depois, desligue a conexão: criar e editar imagens continua funcionando.',
        },
        {
          question: 'Preciso de placa de vídeo (GPU)?',
          answer:
            'Não, mas com uma as imagens levam menos tempo. Sem placa de vídeo, as imagens são criadas no processador. No Windows com uma placa de vídeo NVIDIA, o Server instala em segundo plano uma build mais rápida para essa placa.',
        },
        {
          question: 'Quais modelos de imagem posso usar?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL e 3, FLUX.1, FLUX.1 Kontext e FLUX.2, Qwen-Image e Qwen-Image-Edit, Z-Image Turbo e as outras famílias do stable-diffusion.cpp, o programa do Hearthscale Server que roda modelos de imagem. O Server encontra os arquivos extras de que cada modelo precisa, como um text encoder, e os baixa junto com ele.',
        },
        {
          question: 'Como rodar o Stable Diffusion localmente no Windows?',
          answer:
            'Instale o Hearthscale e o Image studio. Depois, escolha Get more models no seletor de modelos do Image studio e baixe um modelo Stable Diffusion do Hugging Face no Server. O Hearthscale Server instala o programa que roda o modelo, então não há nada para instalar manualmente nem grafo de nós para montar. Escolha o arquivo .safetensors ou GGUF do modelo, porque um arquivo .ckpt não pode ser lido.',
        },
        {
          question: 'Posso usar as imagens comercialmente?',
          answer:
            'Depende da licença do modelo com que você criou a imagem. Algumas licenças permitem uso comercial e outras o limitam. Quando a licença de um modelo limita o uso comercial, uma nota no seletor de modelos indica essa licença. Leia a licença na página do modelo no Hugging Face antes de vender ou publicar uma imagem.',
        },
        {
          question: 'Funciona no Linux ou no Mac?',
          answer:
            'No Linux, sim. No Mac, ainda não. O Hearthscale roda no Windows 10 e 11 e no Linux de 64 bits, e o Image studio funciona nos dois, exceto na versão para Windows on Arm, em que imagem, música e vídeo estão desativados.',
        },
      ],
    },
    imageEditor: {
      h1: 'Edite fotos com IA, no seu próprio dispositivo.',
      lead: [
        'Diga o que mudar, ou marque uma parte e diga o que vai ali.',
        'Grátis para Windows e Linux, sem créditos e sem conta.',
      ],
      points: [
        {
          title: 'Edite uma foto com palavras.',
          body: 'Abra uma foto sua ou uma imagem que você criou e escreva o que mudar, como “uma noite de tempestade com ondas altas”. A imagem alterada entra na sua biblioteca, ao lado da original. Escolha Before and after e deslize uma linha sobre a imagem para comparar as duas.',
        },
        {
          title: 'Mude uma parte e mantenha o resto.',
          body: 'Marque uma parte com o pincel ou com uma caixa, em até quatro cores, e diga o que vai em cada cor. Um clique altera as áreas uma após a outra, e cada pixel fora das marcas continua como estava. Soft edge mistura a mudança à imagem, e Invert marca tudo o que você não marcou.',
        },
        {
          title: 'Remova objetos, texto e fundos.',
          body: 'Para remover algo, como um estranho na praia, marque-o e não escreva nada. Com um modelo feito para edição, um clique remove todo o texto, a interface de um jogo ou de um app, ou o fundo, e deixa o elemento principal sobre um branco liso.',
        },
        {
          title: 'Adicione algo de outra foto.',
          body: 'Com um modelo feito para edição, adicione imagens às quais seu texto se refere: a foto de uma camisa para uma pessoa que você marcou, ou de uma luminária para um canto vazio. Adicione-as à imagem inteira ou a uma única área marcada.',
        },
        {
          title: 'Estenda e amplie uma foto.',
          body: 'Estenda uma imagem além das bordas, nos lados que escolher, para transformar um retrato em um papel de parede largo. Enlarge cria uma cópia maior e mais nítida com um modelo de upscale, como o Real-ESRGAN. Se você não tiver nenhum, baixe o recomendado para o seu dispositivo.',
        },
        {
          title: 'Escolha um modelo feito para edição.',
          body: 'Modelos como FLUX.2 klein, FLUX.1 Kontext, Qwen-Image-Edit e Qwen-Image 2.1 são feitos para edição. Escolha um no seletor abaixo do prompt ou encontre outros no Hugging Face, o site onde modelos abertos são compartilhados. Em um notebook, você pode usar a placa de vídeo de outro dispositivo que pareou com ele.',
        },
        {
          title: 'Um editor de fotos com IA offline.',
          body: 'Depois dos primeiros downloads, o Image studio não precisa de conexão com a internet. Suas fotos e seus textos vão só para os seus próprios Hearthscale Servers, nunca para um serviço na nuvem, então não há fila nem limite diário.',
        },
      ],
      steps: {
        title: 'Sua primeira edição em três passos.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale para Windows 10 ou 11, ou Linux de 64 bits, e abra-o. O Hearthscale Server vem junto e instala os programas que rodam modelos de imagem, então não há configuração para seguir. A primeira inicialização precisa de conexão com a internet.',
          },
          {
            title: 'Instale o Image studio e um modelo.',
            body: 'Abra o Image studio no Marketplace e escolha Install. Depois, escolha Get more models no seletor de modelos e baixe um modelo feito para edição, como o FLUX.2 klein 4B.',
          },
          {
            title: 'Abra uma foto e diga o que mudar.',
            body: 'Escolha Open a picture ao lado do prompt. Escreva o que mudar, como “Remova a bicicleta perto do muro”, e escolha Change the picture. Com Save as…, você salva o resultado onde quiser.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre editar fotos com IA local.',
      faq: [
        {
          question: 'Este editor de imagem com IA é gratuito?',
          answer:
            'Sim. O Hearthscale e o Image studio são gratuitos e não exigem conta. As fotos são editadas no seu próprio dispositivo, então não há créditos para comprar nem limite de edições.',
        },
        {
          question: 'Posso editar fotos com IA offline?',
          answer:
            'Sim. Você só precisa de conexão com a internet para instalar o Hearthscale e o Image studio e para baixar modelos. Depois, desligue a conexão: a edição continua funcionando.',
        },
        {
          question: 'Minhas fotos são enviadas para a internet?',
          answer:
            'Não. Uma foto vai só para o Hearthscale Server no seu próprio dispositivo, ou para o Server de outro dispositivo que você pareou com ele, por uma conexão com criptografia de ponta a ponta. O Image studio guarda uma cópia na própria pasta, e a foto que você abriu não muda.',
        },
        {
          question: 'Como remover uma pessoa ou um objeto de uma foto?',
          answer:
            'Abra a foto no Image studio e pinte a pessoa ou o objeto com o pincel, ou desenhe uma caixa em volta. Não escreva nada para essa área e escolha Remove 1 area.',
        },
        {
          question: 'Como remover o fundo de uma foto?',
          answer:
            'Abra a foto, escolha um modelo feito para edição, como o FLUX.2 klein, e depois Remove the background. O elemento principal fica, sobre um fundo branco liso, não transparente.',
        },
        {
          question:
            'Existe uma alternativa gratuita e local ao preenchimento generativo do Photoshop?',
          answer:
            'Sim. No Image studio, marque uma parte de uma foto e diga o que vai ali: só essa parte muda, no seu próprio dispositivo. O Image studio é gratuito, e o código do app é open source, com a licença MIT. As mudanças são feitas com modelos de IA; não há camadas nem ferramentas de cor, como em um editor de fotos completo.',
        },
        {
          question: 'Quais arquivos de imagem posso abrir?',
          answer:
            'PNG, JPEG e WebP. Uma foto é aberta como uma cópia de no máximo cerca de um megapixel, como 1024 × 1024, o tamanho para o qual os modelos de imagem são feitos, e cada imagem é salva como arquivo PNG. Para ampliá-la, escolha Enlarge.',
        },
        {
          question: 'Preciso de placa de vídeo (GPU)?',
          answer:
            'Não, mas com uma as imagens levam menos tempo. Sem placa de vídeo, as imagens são criadas no processador. No Windows com uma placa de vídeo NVIDIA, o Server instala em segundo plano uma build mais rápida para essa placa.',
        },
        {
          question: 'Funciona no Linux ou no Mac?',
          answer:
            'No Linux, sim. No Mac, ainda não. O Hearthscale roda no Windows 10 e 11 e no Linux de 64 bits, e o Image studio funciona nos dois, exceto na versão para Windows on Arm, em que imagem, música e vídeo estão desativados.',
        },
      ],
    },
    musicGenerator: {
      h1: 'Crie músicas com IA no seu próprio dispositivo.',
      lead: [
        'Descreva uma música em poucas palavras e depois dê forma a ela em faixas no Music studio.',
        'Grátis e offline, sem precisar de conta.',
      ],
      points: [
        {
          title: 'Um gerador de músicas com IA grátis.',
          body: 'Descreva uma música, escolha um estilo e escolha Make. Cada novo trecho pode vir em até quatro takes: ouça cada um e fique com o que preferir. Para uma música com vocal, escreva a letra por seção ou escolha Write lyrics para ter um rascunho do seu modelo de chat.',
        },
        {
          title: 'Mude qualquer parte de uma música.',
          body: 'Mude o estilo de um clipe, refaça alguns compassos, estenda o clipe ou adicione um instrumento. Cada modelo de música faz coisas diferentes, e só aparece o que o modelo escolhido consegue fazer. Com um modelo de chat, você também pode digitar o que mudar ao lado da linha do tempo e desfazer cada mudança em um só passo.',
        },
        {
          title: 'Mixe em faixas.',
          body: 'Mova, coloque em loop, apare, corte e aplique fade nos clipes, e ajuste o volume e o pan de cada faixa. Importe uma gravação ou grave pelo microfone com contagem de entrada. Salve um clipe como snippet e solte-o em outra música, no andamento e no tom dela. Exporte a música como arquivo WAV, ou cada faixa como um arquivo separado.',
        },
        {
          title: 'Separe uma música em stems.',
          body: 'Solte um arquivo WAV, MP3, FLAC, OGG ou M4A no Music studio, abra o menu do clipe e escolha Split into stems. Os vocais, a bateria, o baixo e o resto vão para faixas próprias, então você pode silenciar os vocais ou exportá-los sozinhos. A separação acontece no seu dispositivo, sem limite de minutos, com o modelo de separação que você escolher na página do Music studio em Settings → Apps, como o HTDemucs.',
        },
        {
          title: 'Rode o ACE-Step 1.5 e outros modelos de música.',
          body: 'Crie músicas com modelos como ACE-Step 1.5, Stable Audio 3 e MiniMax Music 3. No seletor ao lado de Make, veja de quanta memória cada modelo precisa e baixe um que ainda não está no seu dispositivo.',
        },
        {
          title: 'Um gerador de música com IA local.',
          body: 'As músicas são criadas com modelos de música no seu próprio dispositivo, ou em um Hearthscale Server que você pareou com ele, nunca em um serviço na nuvem. Suas músicas, versões e snippets ficam no banco de dados do Music studio, no seu dispositivo.',
        },
      ],
      steps: {
        title: 'Do zero a uma música pronta.',
        items: [
          {
            title: 'Instale o Hearthscale.',
            body: 'Baixe o Hearthscale e instale no seu dispositivo com Windows ou Linux. O Hearthscale Server, que roda os modelos de música, vem junto.',
          },
          {
            title: 'Instale o Music studio.',
            body: 'Encontre o Music studio no Marketplace e escolha Install. Quando ele abrir, escolha Download no cartão com o modelo de música recomendado para o seu dispositivo.',
          },
          {
            title: 'Descreva uma música e escolha Make.',
            body: 'Digite algumas palavras, como “batida lo-fi aconchegante com piano suave e chuva”, escolha um estilo e escolha Make. Fique com o take de que você gostar e depois mixe e exporte a música.',
          },
        ],
      },
      compare: {
        title: 'Como o Music studio se compara ao Suno.',
        note: 'O Suno é um serviço online que funciona no navegador, também no Mac, e em apps para iPhone e Android. Com o Music studio, as músicas são criadas no seu próprio dispositivo. Os dados sobre o Suno foram consultados no suno.com em 1º de dezembro de 2026.',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'Preço', cells: ['Grátis', 'Grátis', '10 USD por mês, ou 96 USD por ano'] },
          {
            label: 'Créditos para músicas',
            cells: ['Não são necessários', '50 por dia', '2.500 por mês'],
          },
          {
            label: 'Downloads de músicas',
            cells: ['Exportação sem limite', 'Nenhum', '20 por mês'],
          },
          {
            label: 'Onde as músicas são criadas',
            cells: ['No seu dispositivo', 'No serviço online do Suno', 'No serviço online do Suno'],
          },
          { label: 'Funciona offline', cells: ['Sim', 'Não', 'Não'] },
          {
            label: 'Onde você usa',
            cells: [
              'Windows e Linux',
              'Navegador, iPhone e Android',
              'Navegador, iPhone e Android',
            ],
          },
          {
            label: 'Uso comercial',
            cells: ['Depende da licença do modelo', 'Não', 'Sim, para músicas baixadas'],
          },
          { label: 'Separação de stems', cells: ['Sim', 'Não', 'Sim'] },
        ],
        sources: [
          { label: 'Suno: preços', url: 'https://suno.com/pricing' },
          { label: 'Suno: página inicial e perguntas', url: 'https://suno.com/' },
          { label: 'Suno: Termos de Serviço', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'Perguntas frequentes sobre criar músicas com IA local.',
      faq: [
        {
          question: 'Este gerador de música com IA é grátis?',
          answer:
            'Sim. O Hearthscale e o Music studio não custam nada e não exigem conta. Não há créditos para comprar: o único limite de quantas músicas você cria é o tempo que o seu dispositivo leva.',
        },
        {
          question: 'Posso criar música com IA offline?',
          answer:
            'Sim. Depois de baixar o Hearthscale, o Music studio e seus modelos, você pode criar, mudar, separar e mixar músicas sem conexão com a internet.',
        },
        {
          question: 'Posso criar músicas com vocal?',
          answer:
            'Sim, com um modelo feito para canto, que precisa de mais memória do que alguns dispositivos têm. Para músicas sem vocal, ative Instrumental.',
        },
        {
          question: 'Posso usar as músicas comercialmente?',
          answer:
            'Só na medida em que a licença do modelo de música permitir. As licenças variam de modelo para modelo, e os modelos cuja licença limita o uso comercial aparecem marcados no seletor de modelos. Leia a licença na página do modelo no Hugging Face antes de publicar ou vender uma música.',
        },
        {
          question: 'Existe uma alternativa gratuita e de código aberto ao Suno?',
          answer:
            'O Music studio é gratuito, e o código do app é aberto, sob a licença MIT. As músicas são criadas com modelos de música que você baixa, como o ACE-Step 1.5, no seu próprio dispositivo, e não em um serviço online. A comparação nesta página mostra como o Music studio e o Suno diferem.',
        },
        {
          question: 'Posso usar para separar voz e instrumental de graça?',
          answer:
            'Sim. Separe uma música em stems e depois exporte só os vocais, ou silencie-os e pratique junto com o resto. O Music studio é gratuito, assim como cada separação, sem limite de minutos nem de músicas.',
        },
        {
          question: 'Preciso de placa de vídeo para criar música?',
          answer:
            'Não, mas com uma as músicas levam menos tempo. O Hearthscale Server roda o ACE-Step e o Stable Audio 3 com o audio.cpp, um programa para modelos de música que tem builds para placas de vídeo e só para o processador.',
        },
        {
          question: 'O Music studio está disponível para Mac?',
          answer:
            'Ainda não. O Music studio precisa do Hearthscale, que roda no Windows 10 e 11 e no Linux de 64 bits. A versão para Windows on Arm tem a música desativada.',
        },
      ],
    },
    files: {
      h1: 'Converse com seus documentos, no seu próprio dispositivo.',
      lead: [
        'Pergunte o que dizem seus PDFs, arquivos do Word e planilhas, e veja a página por trás de cada resposta.',
        'Grátis, privado e offline depois que seus modelos forem baixados.',
      ],
      points: [
        {
          title: 'Pergunte com suas próprias palavras.',
          body: 'Adicione uma pasta ao File search, a busca com IA integrada ao Hearthscale, e pergunte ao Ash, o assistente gratuito do Hearthscale. O Ash pesquisa seus arquivos pelas palavras e pelo significado, lê os trechos que respondem à pergunta e indica o arquivo e a página. Experimente “O que meu contrato de aluguel diz sobre animais de estimação?”',
        },
        {
          title: 'Cada resposta mostra suas fontes.',
          body: 'Abaixo de cada resposta, Sources lista todos os arquivos que o Ash leu, com um marcador para cada página. Clique em uma página, e o arquivo abre nessa página no app Files, ao lado da conversa, para você conferir a resposta.',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint e mais.',
          body: 'O Hearthscale lê o texto de arquivos PDF, Word, Excel, PowerPoint e de planilhas OpenDocument, e de arquivos de texto como Markdown e CSV. Páginas sem texto, como documentos escaneados, são lidas pelo modelo de visão do Server neste dispositivo, um modelo feito para imagens. Fotos e outros arquivos são encontrados pelo nome, pasta, tamanho e data.',
        },
        {
          title: 'Uma pasta ou o dispositivo inteiro.',
          body: 'Adicione uma pasta ou todas as unidades fixas deste dispositivo. O Hearthscale deixa de fora as pastas do sistema e de programas, os arquivos ocultos e as pastas que guardam senhas e perfis de navegador. O Ash pesquisa os locais da sua pasta pessoal e das pastas que você anexa; para um local em outra unidade, escolha Attach → Search in.',
        },
        {
          title: 'Busca por significado, sem nada para configurar.',
          body: 'Um modelo de embedding, um modelo que transforma texto em números que representam o seu significado, permite que uma busca encontre um trecho pelo que ele diz, e não só pelas palavras exatas. Quando você adiciona seu primeiro local, o seu Server baixa um modelo de embedding recomendado e, em um dispositivo com placa de vídeo, também um modelo de rerank, para que os melhores trechos apareçam primeiro. Você não configura nenhum banco de dados nem escreve código.',
        },
      ],
      steps: {
        title: 'Faça sua primeira pergunta.',
        items: [
          {
            title: 'Instale o Hearthscale e o Ash.',
            body: 'Baixe o Hearthscale para Windows ou Linux. Instale o Ash pelo Marketplace, na barra lateral, e escolha um modelo de chat no campo de mensagem.',
          },
          {
            title: 'Adicione uma pasta ao File search.',
            body: 'Abra Settings → File search, escolha Add → Folder… e selecione a pasta. A busca por palavras funciona em poucos minutos, e os significados vêm depois.',
          },
          {
            title: 'Pergunte e confira as fontes.',
            body: 'Comece uma conversa com o Ash e faça sua pergunta. Abaixo da resposta, clique em uma página em Sources para lê-la no arquivo.',
          },
        ],
      },
      faqNote: 'Perguntas frequentes sobre conversar com seus documentos.',
      faq: [
        {
          question: 'Posso conversar com um PDF offline?',
          answer:
            'Sim. Anexe o PDF a uma conversa com o Ash, ou adicione a pasta do PDF ao File search, e pergunte. Com um modelo local, o PDF é lido página por página no seu dispositivo, e nenhuma etapa precisa de conexão com a internet.',
        },
        {
          question: 'O que é RAG local?',
          answer:
            'RAG, ou geração aumentada por recuperação (retrieval-augmented generation), significa que primeiro são encontrados os trechos dos seus documentos que se relacionam com uma pergunta, e depois a resposta é escrita a partir deles. O RAG local faz a busca e a resposta nos seus próprios dispositivos, então os documentos nunca vão para um serviço online. No Hearthscale, o File search encontra os trechos e o Ash responde com base neles.',
        },
        {
          question: 'Meus documentos saem do meu dispositivo?',
          answer:
            'Não com modelos locais. O texto dos seus arquivos vai só para os Servers que rodam seus modelos, neste dispositivo ou em outro dos seus dispositivos, e a conexão entre dispositivos é criptografada. Se você escolher um serviço na nuvem como modelo do Ash, os trechos que o Ash lê vão para esse serviço.',
        },
        {
          question: 'Quais arquivos não são lidos?',
          answer:
            'Fotos e outros arquivos sem texto são encontrados pelo nome, pasta, tamanho e data, não pelo que mostram. Arquivos que o OneDrive guarda só online não são baixados, e documentos com mais de 200 MiB e arquivos de texto com mais de 20 MiB são ignorados. Settings → File search lista cada arquivo que não foi lido por completo, com o motivo.',
        },
        {
          question: 'O Hearthscale é uma alternativa local ao NotebookLM?',
          answer:
            'Para perguntas sobre os seus próprios arquivos, sim. O NotebookLM, agora chamado Gemini Notebook, é um serviço online do Google que você usa com uma Conta do Google. Com o Hearthscale, o File search lê pastas inteiras onde elas estão, no seu dispositivo, sem conta.',
        },
        {
          question: 'Quanto tempo leva para ler meus arquivos?',
          answer:
            'A busca por palavras funciona poucos minutos depois de você adicionar uma pasta. Os significados levam mais tempo e, para uma pasta grande em um dispositivo sem placa de vídeo, podem levar horas. A leitura pausa enquanto um agente escreve uma resposta e enquanto o dispositivo está na bateria. O Status em Settings → File search mostra quanto de cada local já foi lido.',
        },
        {
          question: 'Posso pesquisar só em uma pasta?',
          answer:
            'Sim. No campo de mensagem, escolha Attach → Search in e depois o local. As buscas nessa conversa leem só esse local até você escolher All places.',
        },
        {
          question: 'É gratuito?',
          answer: 'Sim. O Hearthscale, o File search e o Ash são gratuitos e não exigem conta.',
        },
      ],
    },
  },
};

export default messages;
