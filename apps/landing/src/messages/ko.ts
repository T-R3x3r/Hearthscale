import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - 내 기기에서 실행하는 로컬 AI',
      description:
        '개발자만이 아닌 모두를 위한 로컬 AI 플랫폼. 텍스트, 음성, 이미지, 동영상, 음악 모델을 무료로, 프라이빗하게, 설정 없이 바로 사용하세요.',
    },
    pricing: {
      title: '가격 - Hearthscale',
      description:
        'Hearthscale과 공식 앱은 계정 없이 무료입니다. 얼리 액세스는 누구나 무료이며, Supporter 플랜과 Enterprise 라이선스는 추후 제공됩니다.',
    },
    download: {
      title: 'Windows 및 Linux용 Hearthscale 다운로드',
      description:
        'Windows·Linux용 Hearthscale과 Hearthscale Server, GUI 없는 서버용 한 줄 설치. 무료이며, macOS용은 출시 전입니다.',
    },
    enterprise: {
      title: '기업용 Hearthscale - 온프레미스 프라이빗 AI',
      description:
        '기업과 기관을 위한 온프레미스 프라이빗 AI. 직원 기기마다 로컬 모델을. Enterprise 라이선스는 사용자 1인당 월 20 USD 또는 연 200 USD.',
    },
    about: {
      title: 'Hearthscale 소개',
      description:
        'Hearthscale은 내 기기에서 AI 모델을 실행하는 무료 데스크톱 앱이자, 이 모델을 사용하는 앱과 에이전트를 위한 플랫폼입니다.',
    },
    contact: {
      title: '문의하기 - Hearthscale',
      description: 'Hearthscale에 문의하는 방법을 안내합니다.',
    },
    offline: {
      title: '내 기기에서 쓰는 오프라인 AI - Hearthscale',
      description:
        '인터넷 없이 AI를 사용하세요. Hearthscale은 채팅, 음성, 이미지, 동영상, 음악 모델을 내 기기에서 실행합니다. Windows·Linux용 무료 앱.',
    },
    private: {
      title: '내 기기에서 쓰는 프라이빗 AI - Hearthscale',
      description:
        '채팅, 음성, 이미지, 음악을 위한 프라이빗 AI. 모델이 내 기기에서 실행되고, 대화와 파일도 기기에 머무릅니다. 무료이며 계정이 필요 없습니다.',
    },
    airGapped: {
      title: '폐쇄망·온프레미스 AI - Hearthscale',
      description:
        '폐쇄망·망분리 및 온프레미스 환경을 위한 AI. Hearthscale은 인터넷 연결 없이 작동하며, Server 한 대로 팀 전체에 모델을 제공합니다.',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: '사이트',
    openMenu: '메뉴 열기',
    closeMenu: '메뉴 닫기',
    download: '다운로드',
    pricing: '가격',
    marketplace: 'Marketplace',
    resources: '리소스',
    docs: '문서',
    changelog: '변경 내역',
    blog: '블로그',
    enterprise: 'Enterprise',
    account: '계정',
  },
  get: {
    label: 'Hearthscale 다운로드',
    labelFor: '{0}용 다운로드',
    more: '다른 플랫폼',
  },
  home: {
    h1: 'AI를 온전히 내 것으로.',
    lead: [
      '개발자만이 아닌 모두를 위한 로컬 AI 플랫폼.',
      '텍스트, 음성, 이미지, 동영상, 음악 모델을 무료로, 프라이빗하게, 설정 없이 바로 사용하세요.',
    ],
    carousel: '앱 살펴보기',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: 'Music studio에서 몇 단어만으로 노래를 만드세요. {0}, {1}, {2} 같은 음악 모델을 사용할 수 있습니다.',
        alt: '설명으로 만든 노래를 드럼과 나머지 파트로 나누어 각각의 트랙에 담은 Music studio 화면',
      },
      sideBySide: {
        app: 'Ash와 Browser',
        line: '앱을 최대 네 개까지 나란히 배치하세요. Split을 클릭하거나 탭을 화면 가장자리로 드래그하면 됩니다. Ash는 옆에 있는 앱과 함께 작동합니다. 이 화면에서는 {0} 모델로 Browser의 페이지를 읽고 있습니다.',
        alt: 'Ash와 Browser를 나란히 배치한 화면: “where are these from? could I make them at home?”이라는 질문에 Ash가 옆의 Browser에 열린 파스텔 드 나타에 관한 Wikipedia 페이지를 바탕으로 답하는 모습',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: '모든 회의를 녹취록과 깔끔한 회의록으로 남기세요. Meeting notes에서 쓸 모델은 직접 고를 수 있습니다. 예를 들어 음성 인식에는 {0}, 회의록 작성에는 {1} 모델을 사용할 수 있습니다.',
        alt: '카페 오픈 회의의 녹음으로 작성한 회의록이 Tom과 Anna의 녹취록 옆에 표시된 Meeting notes 화면',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Image studio에서 이미지를 만들고 편집하세요. {0}, {1} 또는 직접 설치한 다른 이미지 모델을 사용해 보세요.',
        alt: '설명으로 만든 Harbour Street Café 이미지와 그날 만든 다른 이미지가 표시된 Image studio 화면',
      },
      ash: {
        app: 'Ash',
        line: 'Ash와 대화하고, 계획을 세우고, 파일 작업까지 마무리하세요. 원하는 채팅 모델을 무엇이든 사용할 수 있습니다. 예를 들어 그래픽 카드가 있는 PC에서는 {0} 또는 {1}, {3}에서는 {2} 모델을 사용할 수 있습니다.',
        alt: 'Café opening 폴더의 메모로 만든 오픈 당일 체크리스트가 프로젝트 및 대화 목록 옆에 표시된 Ash 화면',
      },
    },
    statement: ['여기서 실행되고,', '여기에 머무릅니다.'],
    rows: {
      apps: {
        title: '채팅창을 넘어, 앱으로.',
        body: 'Marketplace에서 앱을 설치하거나, 로컬 모델을 기반으로 직접 앱을 만드세요. 회의를 기록하는 AI 노트 앱, 음악 또는 동영상 편집기, AI가 내장된 이메일 클라이언트처럼 다양한 앱이 있습니다. 앱을 사용하면 모든 종류의 오픈 모델을 손쉽게 써 볼 수 있고, 데이터는 외부로 나가지 않고 내 기기에 머무릅니다.',
        alt: 'Hearthscale 앱의 Marketplace: 큰 커버에 표시된 Music studio와 그 아래에 나열된 앱',
      },
      server: {
        title: 'Hearthscale Server로 확장하세요.',
        body: '가장 성능이 좋은 기기에서 Hearthscale Server를 실행하면, Hearthscale이 설치된 다른 모든 기기에서 그 모델을 사용할 수 있습니다. 연결은 종단 간 암호화되며, 인터넷 연결 없이 로컬 네트워크에서도 작동합니다. 기기 한 대로 조직 전체에 모델을 제공할 수 있습니다.',
        alt: '채팅, 이미지 이해, 음성 인식, 음악, 임베딩, 음성 합성, 이미지 생성 모델이 설치된 Hearthscale Server',
      },
      secure: {
        title: '처음부터 안전하게.',
        body: '모든 앱은 샌드박스에서 실행되며, 허용한 파일과 폴더에만 접근할 수 있습니다. 앱마다 권한 수준을 설정할 수 있고, Auto에서는 분류기가 도구 호출을 검사해 위험한 호출을 차단합니다.',
        alt: '메뉴를 PDF로 만들어 달라는 요청을 받은 Ash: reportlab 설치에 pypi.org가 필요한 명령을 샌드박스가 보류하고, Not now와 Allow 버튼이 표시된 화면',
      },
      yours: {
        title: '나만의 스타일로.',
        body: '라이트 모드와 다크 모드, 색상 조합, 테마, 서체로 Hearthscale을 원하는 대로 꾸미세요. 테마는 직접 만들거나 Marketplace에서 다운로드할 수 있어, 회사 CI에 맞춘 테마도 사용할 수 있습니다.',
        alt: 'Appearance 설정: 색상 모드, Hearthscale·Compact·Cupertino 테마, 색상 조합',
      },
    },
    faqNote: 'Hearthscale에 관해 자주 묻는 질문.',
    faq: [
      {
        question: 'Hearthscale은 무엇인가요?',
        answer:
          'Hearthscale은 내 기기에서 AI 모델을 실행하는 Windows 및 Linux용 무료 앱입니다. macOS 버전도 곧 제공됩니다. 앱을 설치해 채팅하고, 회의록을 작성하고, 음악과 이미지를 만드는 등 다양한 작업을 할 수 있습니다. AI에 관해 아무것도 몰라도 괜찮습니다.',
      },
      {
        question: 'Hearthscale은 안전한가요?',
        answer:
          '예. AI 모델은 Hearthscale Server에서 실행됩니다. 작업 중인 기기에서 실행할 수도 있고, 다른 기기가 연결되는 더 강력한 기기에서 실행할 수도 있습니다. 기기 간 연결은 오픈 소스 네트워크 라이브러리인 iroh로 종단 간 암호화되므로, 연결된 두 기기만 내용을 읽을 수 있습니다. 승인한 기기만 연결할 수 있으며, 연결된 기기는 Server가 실행되는 기기의 파일에 절대 접근할 수 없습니다.',
      },
      {
        question: 'Hearthscale은 오프라인에서도 작동하나요?',
        answer:
          '예. 모델을 한 번 다운로드하면 인터넷 연결 없이 사용할 수 있습니다. 인터넷 연결은 모델, 앱, 업데이트를 다운로드할 때만 필요합니다.',
      },
      {
        question: '실행하려면 무엇이 필요한가요?',
        answer:
          'Windows 10 또는 11, 또는 Linux가 설치된 64비트 컴퓨터가 필요합니다. 그래픽 카드가 있으면 모델이 더 빠르게 실행되지만, 없어도 괜찮습니다. 다운로드하기 전에 내 기기에서 실행할 수 있는 모델을 Server에서 확인할 수 있습니다.',
      },
      {
        question: '어떤 모델이든 실행할 수 있나요?',
        answer:
          '예, Hearthscale Server의 런타임이 실행할 수 있는 모델이라면 가능합니다. Server에서 Hugging Face를 검색하거나, 이미 가지고 있는 GGUF 파일을 가져오세요. Ollama, LM Studio 또는 클라우드 서비스를 연결할 수도 있습니다.',
      },
      {
        question: 'Hearthscale은 특정 런타임에 묶여 있나요?',
        answer:
          '아니요. Hearthscale Server에는 llama.cpp, stable-diffusion.cpp, whisper.cpp 등 여러 런타임이 포함되어 있으며, Server는 기기에 맞는 빌드를 설치합니다. 새로운 런타임은 업데이트와 함께 제공됩니다.',
      },
      {
        question: 'Hearthscale Server는 어떤 역할을 하나요?',
        answer:
          '모든 앱의 모델을 실행합니다. 앱이 필요한 모델을 지정하면, Server가 모델을 다운로드하고 불러와 실행합니다. Hearthscale에 포함되어 있으며, 단독으로 설치할 수도 있습니다.',
      },
      {
        question: 'Server를 다른 기기에서 실행할 수 있나요?',
        answer:
          '예. 가장 성능이 좋은 기기에서 실행하면 다른 기기에서 그 모델을 사용할 수 있습니다. 같은 네트워크에서는 계정도 인터넷 연결도 필요 없습니다. 새 기기를 연결할 때마다 Server에서 먼저 승인을 요청합니다.',
      },
      {
        question: '내 데이터가 기기 밖으로 나가나요?',
        answer:
          '로컬 모델을 사용하면 대화와 파일은 내 기기에 머무르며, 저희가 이를 보는 일은 없습니다. 사용 데이터는 기본적으로 저희에게 전송되며, Settings → Privacy에서 끌 수 있습니다. 웹 브라우징과 커넥터는 요청에 필요한 데이터를 해당 사이트나 서비스로 보냅니다.',
      },
      {
        question: 'Hearthscale은 무료인가요?',
        answer:
          '예. Hearthscale과 Hearthscale이 직접 만든 앱은 무료이며, 계정이 필요 없습니다. 얼리 액세스 기간에는 누구나 무료로 사용할 수 있으며, 선택 사항인 Supporter 플랜과 조직용 Enterprise 라이선스는 추후 제공됩니다.',
      },
      {
        question: '어떤 앱을 사용할 수 있나요?',
        answer:
          '원하는 앱을 Marketplace에서 설치하면 됩니다. Hearthscale 공식 앱은 무료입니다. 파일 작업을 돕는 AI 어시스턴트 Ash를 비롯해 Browser, Files, Diff, Terminal, Schedules, Artifacts가 있습니다.',
      },
      {
        question: '권한 수준은 어떻게 작동하나요?',
        answer:
          '기본값인 Supervised에서는 허용하지 않은 작업을 하기 전에 앱이 먼저 묻습니다. Auto에서는 모델이 이러한 작업을 검토하고, 승인되지 않은 작업은 거부합니다. Full access에서는 검토 없이 실행됩니다. Bypass all permissions는 경고를 확인한 뒤 한 앱의 모든 검사를 끕니다.',
      },
      {
        question: 'Hearthscale용 앱을 만들 수 있나요?',
        answer:
          '예. 개발자 문서와 npm의 SDK로 앱, 커넥터, 테마를 만들고 GitHub에서 게시하세요. OpenAI의 Apps SDK로 만든 앱도 실행되며, Server는 OpenAI 호환 API를 제공합니다.',
      },
      {
        question: 'Hearthscale을 한국어로 사용할 수 있나요?',
        answer:
          'Hearthscale 앱은 영어로 제공됩니다. 대부분의 채팅 모델과는 한국어로 대화할 수 있습니다.',
      },
    ],
    close: 'AI를 내 곁으로.',
  },
  faq: '자주 묻는 질문',
  footer: {
    product: '제품',
    models: '모델',
    offline: '오프라인 AI',
    private: '프라이빗 AI',
    airGapped: '폐쇄망 AI',
    run: 'What can I run?',
    developers: '개발자',
    build: '앱 만들기',
    publish: '게시하기',
    company: '회사',
    about: '소개',
    contact: '문의하기',
    legal: '법적 고지',
    privacy: '개인정보 처리방침',
    terms: '이용약관',
    language: '언어',
    scheme: '라이트 모드와 다크 모드 전환',
  },
  pricing: {
    h1: '무료.',
    lead: ['조건 없이.', '계정 없이.'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale 공식 앱은 무료입니다. Hearthscale과 로컬 모델을 위해 만든 강력한 범용 에이전트 Ash를 비롯해 Browser, Files, Diff, Terminal, Schedules, Artifacts가 있습니다. 다른 앱은 App Marketplace에서 다운로드하거나 구입할 수 있습니다. 가격은 개발자가 정하며, 앱을 구입하면 서드파티 개발자를 지원하게 됩니다.',
      browse: 'Marketplace 둘러보기',
    },
    plans: {
      title: '100% 사용자 후원으로.',
      note: '얼리 액세스는 무료입니다. Supporter 플랜과 Enterprise 라이선스는 추후 제공됩니다.',
      soon: '출시 예정',
      supporter: {
        name: 'Supporter',
        unit: '매월',
        points: ['독립 개발 후원', '새 버전 먼저 사용', '언제든지 해지 가능'],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: '사용자 1인당 연간',
        perMonth: '사용자 1인당 월간',
        points: ['상업적 사용 시 필요', '후원 조직으로 사이트에 소개', '우선 지원', '청구서 결제'],
      },
      billing: '결제 주기',
      yearly: '연간',
      monthly: '월간',
    },
    faqNote: '가격에 관해 자주 묻는 질문.',
    faq: [
      {
        question: '상업적으로 사용하려면 비용을 내야 하나요?',
        answer:
          '얼리 액세스 기간에는 그렇지 않습니다. 업무용을 포함해 누구나 Hearthscale을 무료로 사용할 수 있습니다. Enterprise 라이선스가 출시되면, 업무에서 Hearthscale을 장기적으로 사용하려면 라이선스가 필요합니다. 가격은 사용자 1인당 월 20 USD 또는 연 200 USD입니다.',
      },
      {
        question: 'Supporter 플랜에는 어떤 혜택이 있나요?',
        answer:
          'Supporter 플랜 덕분에 Hearthscale은 독립성을 유지할 수 있습니다. Supporter는 새 버전을 먼저 사용할 수 있습니다. 플랜은 선택 사항이며, 언제든지 해지할 수 있습니다.',
      },
      {
        question: 'Marketplace의 앱은 무료인가요?',
        answer:
          '일부는 무료이며, Hearthscale 공식 앱인 Ash, Browser, Files, Diff, Terminal, Schedules, Artifacts는 언제나 무료입니다. 각 앱의 가격은 개발자가 정하며, 구입 금액은 해당 개발자에게 지급됩니다.',
      },
      {
        question: '내 데이터를 저장하거나 열람하거나 처리하나요?',
        answer:
          '저희가 대화, 프롬프트, 파일을 보는 일은 없습니다. Hearthscale은 내 기기에서 실행되며, 이러한 데이터도 기기에 그대로 남습니다. 기본적으로 앱과 Server는 사용 데이터를 저희에게 보냅니다. 어떤 기능을 사용하는지, 모델이 어떻게 실행되는지, 어떤 하드웨어에서 실행되는지에 관한 정보입니다. 각 이벤트는 전송되기 전에 직접 확인할 수 있으며, Settings → Privacy에서 끌 수 있습니다. Hearthscale을 후원하거나 라이선스를 구입하려면 계정이 필요하며, 저희는 결제 대행사와 관련 법령이 요구하는 것 이상의 정보를 보관하지 않습니다. 그렇다고 해서 모델이 실행되는 위치나 저희가 볼 수 있는 내용이 달라지지는 않습니다. 사용 세션은 계속 비공개로 유지됩니다.',
      },
    ],
  },
  download: {
    title: 'Hearthscale 다운로드',
    lead: '설치 한 번이면 모든 준비가 끝납니다. 무료입니다.',
    row: '{1}용 {0}',
    otherBuilds: '{1}용 {0}의 다른 빌드',
    beta: '베타',
    armBeta: '이 빌드에서는 이미지, 음악, 동영상 기능이 꺼져 있습니다.',
    soon: '출시 예정',
    systems: '64비트 Windows 10 또는 11 및 Linux. macOS 버전은 준비 중입니다.',
    server: {
      title: 'Hearthscale Server 다운로드',
      lead: 'Hearthscale Server 단독 설치 버전입니다.* 어떤 기기든 Hearthscale 클라이언트에 AI 모델을 제공하는 Hearthscale 서버로 만들어 줍니다.',
      name: 'Server',
      note: '* Hearthscale을 실행하는 데 꼭 필요하지는 않습니다.',
    },
    commandLine: {
      title: '명령줄로 설치',
      lead: '기술에 익숙한 사용자를 위한 설치 방법입니다. 서버(hearthd)와 클라이언트 백엔드(hearthp)를 헤드리스로 설치해 서버와 클라우드 인스턴스에 배포할 수 있습니다.',
      server: '헤드리스 서버(hearthd)',
      client: '헤드리스 클라이언트 백엔드(hearthp)',
      macAndLinux: 'macOS 및 Linux',
    },
  },
  about: {
    title: 'Hearthscale 소개',
    body: 'Hearthscale은 내 기기에서 AI 모델을 실행하는 Windows 및 Linux용 데스크톱 앱이자, 이 모델을 사용하는 앱과 에이전트를 위한 플랫폼입니다. 무료이며 계정이 필요 없습니다. 앱은 Marketplace에서 받을 수 있고, 각 앱은 샌드박스 안에서 사용자가 설정한 권한 수준으로 실행됩니다. Hearthscale Server를 사용하면 기기 한 대에서 실행되는 모델을 내가 가진 모든 기기에서 쓸 수 있습니다. Hearthscale의 개발자는 {0}입니다.',
  },
  contact: {
    title: '문의하기',
    body: 'Hearthscale의 운영자는 {0}입니다. {1}에서도 Hearthscale에 연락할 수 있습니다. 기업과 기관은 {2} 페이지에서 필요한 사항을 보낼 수 있습니다.',
  },
  enterprise: {
    h1: '진정한 프라이버시는 로컬에서만.',
    lead: '소중한 데이터는 온전히 우리 조직의 것이어야 합니다. Hearthscale을 사용하면 조직에서 로컬 AI 애플리케이션을 손쉽게 구축하고, 사용하고, 제공할 수 있습니다. 에이전트는 물론 이메일, 자동 완성, 음성 받아쓰기처럼 매일 쓰는 도구 속 AI까지 가능합니다. 데이터 프라이버시와 감사 추적성, 그리고 조직의 요구를 염두에 두고 설계되었습니다. Hearthscale Server를 실행하는 고성능 컴퓨터 한 대로 팀 전체에 추론을 제공할 수 있습니다. 모든 것이 인터넷 연결 여부와 관계없이 온프레미스로, 자체 하드웨어에서 실행됩니다.',
    supporting: {
      title: '후원 조직',
      note: [
        '조직의 후원으로 Hearthscale은 100% 사용자 후원 체제를 유지합니다. 얼리 액세스 기간에는 업무용으로도 무료이며, Enterprise 라이선스는 추후 제공됩니다.',
        '사용자 1인당 월 20 USD 또는 연 200 USD입니다.',
      ],
      licence: '라이선스 보기',
    },
    request: {
      title: '필요한 사항을 알려 주세요.',
      note: '기능, 배포, 라이선스에 관한 질문 등 무엇이든 보내 주세요.',
      thanks: '감사합니다. {0} 주소로 답변드리겠습니다.',
      firstName: '이름',
      lastName: '성',
      email: '회사 이메일',
      organisation: '조직',
      teamSize: 'Hearthscale을 사용할 인원은 몇 명인가요?',
      sizes: ['1~10명', '11~50명', '51~200명', '201~1,000명', '1,000명 초과', '아직 모름'],
      message: '메시지',
      placeholder: '조직에 무엇이 필요한가요?',
      send: '보내기',
      failed: '요청을 보내지 못했습니다.',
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
    title: '페이지를 찾을 수 없음 - Hearthscale',
    h1: '페이지를 찾을 수 없습니다.',
    body: '이 주소에는 아무것도 없습니다.',
    back: '홈으로 돌아가기',
  },
  landing: {
    offline: {
      h1: '인터넷 없이 쓰는 오프라인 AI.',
      lead: [
        '모델을 한 번 다운로드하면 인터넷 연결 없이 사용할 수 있습니다.',
        '채팅, 음성, 이미지, 동영상, 음악 모델을 내 기기에서 실행하세요.',
      ],
      points: [
        {
          title: '인터넷 연결이 필요 없습니다.',
          body: 'Hearthscale은 내 기기에서 AI 모델을 실행하므로, 비행기 안이나 외딴 산장, 인터넷이 연결되지 않은 네트워크에서도 사용할 수 있습니다. 인터넷 연결은 모델, 앱, 업데이트를 다운로드할 때만 필요합니다.',
        },
        {
          title: '오프라인에서도 작동하는 앱.',
          body: 'Marketplace에서 앱을 설치해 채팅하고, 회의록을 작성하고, 음성으로 받아쓰고, 이미지와 음악, 동영상을 만드세요. 모델이 내 기기에 있으므로 앱도 인터넷 연결 없이 작동합니다.',
        },
        {
          title: '데이터는 내 기기에 머무릅니다.',
          body: '대화, 파일, 녹음은 답변을 받기 위해 클라우드 서비스로 전송되는 일이 없습니다. 모두 내 기기에 머무릅니다.',
        },
        {
          title: '네트워크에서 모델을 함께 쓰세요.',
          body: '가장 성능이 좋은 기기에서 Hearthscale Server를 실행하면, 다른 기기에서 그 모델을 사용할 수 있습니다. 같은 네트워크에서는 계정도 인터넷 연결도 필요 없습니다.',
        },
      ],
      faqNote: '오프라인 AI에 관해 자주 묻는 질문.',
      faq: [
        {
          question: 'Hearthscale은 인터넷 연결 없이 작동하나요?',
          answer:
            '예. Hearthscale과 모델을 설치한 뒤에는 인터넷 연결을 끊어도 됩니다. 채팅, 앱, 모델은 계속 작동합니다.',
        },
        {
          question: '인터넷 연결이 필요한 작업은 무엇인가요?',
          answer:
            'Hearthscale을 설치할 때와 모델, 앱, 업데이트를 다운로드할 때 필요합니다. 웹 브라우징, 커넥터, 클라우드 서비스에도 인터넷 연결이 필요합니다.',
        },
        {
          question: '오프라인에서 어떤 모델을 사용할 수 있나요?',
          answer:
            'Hearthscale Server의 런타임이 실행할 수 있는 모델이라면 무엇이든 사용할 수 있습니다. Qwen, Gemma 같은 채팅 모델은 물론 음성, 이미지, 음악, 동영상 모델도 있습니다. 다운로드하기 전에 내 기기에서 실행할 수 있는 모델을 Server에서 확인할 수 있습니다.',
        },
        {
          question: '고성능 컴퓨터가 필요한가요?',
          answer:
            '아니요. 그래픽 카드가 있으면 모델이 더 빠르게 실행되지만, 없어도 괜찮습니다. 작은 모델은 일반 노트북에서도 작동합니다.',
        },
        {
          question: 'Hearthscale은 무료인가요?',
          answer: '예. Hearthscale과 Hearthscale이 직접 만든 앱은 무료이며, 계정이 필요 없습니다.',
        },
      ],
    },
    private: {
      h1: '내 기기에서 쓰는 프라이빗 AI.',
      lead: [
        '대화나 파일을 누구에게도 보내지 않고 AI를 사용하세요.',
        '무료이며, 계정이 필요 없습니다.',
      ],
      points: [
        {
          title: '아무것도 기기 밖으로 나가지 않습니다.',
          body: '로컬 모델을 사용하면 프롬프트, 파일, 녹음이 내 기기에 머무릅니다. 데이터를 보낼 클라우드 서비스가 없으며, 저희가 이를 보는 일도 없습니다.',
        },
        {
          title: '계정이 필요 없습니다.',
          body: 'Hearthscale을 다운로드하고 바로 시작하세요. 계정은 선택 사항이며, 계정이 있으면 내 기기들이 서로를 찾을 수 있습니다.',
        },
        {
          title: '모든 앱은 샌드박스 안에서.',
          body: '모든 앱은 샌드박스에서 실행되며, 허용한 파일과 폴더에만 접근할 수 있습니다. 앱마다 권한 수준을 설정할 수 있습니다.',
        },
        {
          title: '내 기기 사이에서도 프라이빗하게.',
          body: 'Hearthscale Server를 사용하면 다른 기기에서도 가장 성능이 좋은 기기의 모델을 사용할 수 있습니다. 연결은 종단 간 암호화되며, 승인한 기기만 연결할 수 있습니다.',
        },
      ],
      faqNote: '프라이빗 AI에 관해 자주 묻는 질문.',
      faq: [
        {
          question: '내 데이터가 AI 모델 학습에 사용되나요?',
          answer:
            '아니요. 로컬 모델을 사용하면 대화와 파일은 내 기기에 머무르며, 저희가 이를 보는 일은 없습니다.',
        },
        {
          question: 'Hearthscale은 데이터를 전송하나요?',
          answer:
            '기본적으로 앱과 Server는 사용 데이터를 저희에게 보냅니다. 어떤 기능을 사용하는지, 모델이 어떻게 실행되는지, 어떤 하드웨어에서 실행되는지에 관한 정보입니다. 대화, 프롬프트, 파일은 절대 포함되지 않습니다. 각 이벤트는 전송되기 전에 직접 확인할 수 있으며, Settings → Privacy에서 끌 수 있습니다.',
        },
        {
          question: 'Hearthscale은 ChatGPT의 프라이빗한 대안인가요?',
          answer:
            '예. Hearthscale을 위해 만든 어시스턴트 Ash를 사용하면, 내 기기의 모델로 대화하고, 계획을 세우고, 파일 작업을 끝낼 수 있습니다.',
        },
        {
          question: '클라우드 모델도 사용할 수 있나요?',
          answer:
            '예, 원하는 경우 사용할 수 있습니다. 클라우드 서비스를 연결할 수 있으며, 그 서비스로 보내는 내용은 해당 서비스에 전달됩니다.',
        },
        {
          question: '업무에 Hearthscale을 사용할 수 있나요?',
          answer:
            '예. 얼리 액세스 기간에는 업무용을 포함해 누구나 무료로 사용할 수 있습니다. 조직용 Enterprise 라이선스는 추후 제공됩니다.',
        },
      ],
    },
    airGapped: {
      h1: '폐쇄망 환경을 위한 AI.',
      lead: [
        '모델을 설치한 뒤 인터넷 연결을 끊으세요.',
        'Hearthscale은 온프레미스로, 자체 하드웨어에서 실행되며 인터넷 연결 없이 팀 전체에 모델을 제공합니다.',
      ],
      points: [
        {
          title: '인터넷 연결이 필요 없습니다.',
          body: 'Hearthscale과 모델을 설치한 뒤에는 인터넷이 필요한 작업이 없습니다. 모델, 앱, 대화는 모두 내 기기에 머무릅니다.',
        },
        {
          title: '팀 전체를 위한 Server 한 대.',
          body: '가장 성능이 좋은 컴퓨터에서 Hearthscale Server를 실행하세요. 다른 기기는 로컬 네트워크에서 Server를 찾아 직접 연결하며, 계정도 인터넷 연결도 필요 없습니다. 새 기기를 연결할 때마다 Server에서 먼저 승인을 요청합니다.',
        },
        {
          title: '기기 간 연결은 암호화됩니다.',
          body: '기기 간 연결은 오픈 소스 네트워크 라이브러리인 iroh로 종단 간 암호화됩니다. 연결된 기기는 Server의 모델을 사용할 수 있지만, Server가 실행되는 기기의 파일에는 절대 접근할 수 없습니다.',
        },
        {
          title: '보유한 모델을 그대로.',
          body: '이미 가지고 있는 GGUF 파일을 드라이브나 공유 폴더에서 가져오세요. Hearthscale Server의 런타임이 실행할 수 있는 모델이라면 모두 지원됩니다.',
        },
        {
          title: '추론과 작업 실행은 분리됩니다.',
          body: 'Server는 모델만 제공하며, 파일, 프로세스, 자격 증명에 대한 접근 권한은 주지 않습니다. 앱과 에이전트는 각 사용자의 기기에서, 샌드박스 안에서, 그 사용자가 설정한 권한 수준으로 작동합니다.',
        },
      ],
      faqNote: '폐쇄망 AI에 관해 자주 묻는 질문.',
      faq: [
        {
          question: '인터넷 연결이 필요한 작업은 무엇인가요?',
          answer:
            'Hearthscale을 설치할 때와 모델, 앱, 업데이트를 다운로드할 때 필요합니다. 그 이후에는 Hearthscale이 인터넷 연결 없이 작동합니다.',
        },
        {
          question: '인터넷이 없을 때 기기는 Server를 어떻게 찾나요?',
          answer:
            '같은 네트워크에서는 Hearthscale이 로컬 탐색(mDNS)으로 Server를 찾아 직접 연결합니다. 계정도 인터넷 연결도 필요 없습니다.',
        },
        {
          question: 'Hearthscale은 사용 데이터를 전송하나요?',
          answer:
            '기본적으로 앱과 Server는 인터넷에 연결되어 있을 때 사용 데이터를 보냅니다. 대화, 프롬프트, 파일은 절대 포함되지 않으며, Settings → Privacy에서 끌 수 있습니다.',
        },
        {
          question: '모니터가 없는 컴퓨터에서도 Server를 실행할 수 있나요?',
          answer:
            '예. Linux나 Windows에서 명령줄로 Hearthscale Server를 설치하거나, Docker로 실행하세요.',
        },
        {
          question: 'Enterprise 라이선스의 가격은 얼마인가요?',
          answer:
            '얼리 액세스 기간에는 업무용으로도 무료입니다. Enterprise 라이선스는 추후 제공되며, 가격은 사용자 1인당 월 20 USD 또는 연 200 USD입니다.',
        },
      ],
    },
  },
};

export default messages;
