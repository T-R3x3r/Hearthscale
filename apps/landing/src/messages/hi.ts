import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - अपने डिवाइस पर लोकल AI',
      description:
        'हर किसी के लिए बना लोकल AI प्लेटफ़ॉर्म, सिर्फ़ डेवलपर्स के लिए नहीं। टेक्स्ट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल। मुफ़्त, प्राइवेट, बिना किसी सेटअप के।',
    },
    pricing: {
      title: 'क़ीमत - Hearthscale',
      description:
        'Hearthscale और इसके अपने ऐप मुफ़्त हैं, अकाउंट की ज़रूरत नहीं। अर्ली एक्सेस सबके लिए मुफ़्त है; Supporter प्लान और Enterprise लाइसेंस बाद में आएँगे।',
    },
    download: {
      title: 'Windows और Linux के लिए Hearthscale डाउनलोड करें',
      description:
        'Windows और Linux के लिए Hearthscale, Hearthscale Server, और बिना स्क्रीन वाली मशीनों के लिए एक कमांड से इंस्टॉल। मुफ़्त। macOS बिल्ड अभी रिलीज़ नहीं हुआ है।',
    },
    enterprise: {
      title: 'संगठनों के लिए Hearthscale - प्राइवेट, ऑन-प्रिमाइसेस AI',
      description:
        'संगठनों के लिए प्राइवेट, ऑन-प्रिमाइसेस AI: हर डेस्क पर लोकल मॉडल, और Enterprise लाइसेंस 20 USD प्रति यूज़र प्रति माह या 200 USD प्रति यूज़र प्रति वर्ष।',
    },
    about: {
      title: 'परिचय - Hearthscale',
      description:
        'Hearthscale क्या है: अपने डिवाइस पर AI मॉडल चलाने के लिए एक मुफ़्त डेस्कटॉप ऐप, और उन ऐप और एजेंट का प्लेटफ़ॉर्म जो इन मॉडल का इस्तेमाल करते हैं।',
    },
    contact: {
      title: 'संपर्क - Hearthscale',
      description: 'Hearthscale से संपर्क कैसे करें।',
    },
    offline: {
      title: 'अपने डिवाइस पर ऑफ़लाइन AI - Hearthscale',
      description:
        'बिना इंटरनेट कनेक्शन के AI इस्तेमाल करें। Hearthscale चैट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल आपके अपने डिवाइस पर चलाता है। मुफ़्त, Windows और Linux के लिए।',
    },
    private: {
      title: 'अपने डिवाइस पर प्राइवेट AI - Hearthscale',
      description:
        'चैट, वॉइस, तस्वीरों और म्यूज़िक के लिए प्राइवेट AI। मॉडल आपके अपने डिवाइस पर चलते हैं, और आपकी बातचीत और फ़ाइलें वहीं रहती हैं। मुफ़्त, अकाउंट की ज़रूरत नहीं।',
    },
    airGapped: {
      title: 'अपने हार्डवेयर पर एयर-गैप्ड AI - Hearthscale',
      description:
        'एयर-गैप्ड और ऑन-प्रिमाइसेस नेटवर्क के लिए AI। Hearthscale बिना इंटरनेट कनेक्शन के काम करता है, और एक Server पूरी टीम को मॉडल उपलब्ध कराता है।',
    },
    run: {
      title: 'What AI models can my computer run? - Hearthscale',
      description:
        'Choose your graphics memory and system memory to see the local AI models recommended for your computer, with their speed on real computers.',
    },
  },
  nav: {
    label: 'साइट',
    openMenu: 'मेन्यू खोलें',
    closeMenu: 'मेन्यू बंद करें',
    download: 'डाउनलोड',
    pricing: 'क़ीमत',
    marketplace: 'Marketplace',
    resources: 'संसाधन',
    docs: 'दस्तावेज़',
    changelog: 'बदलाव',
    blog: 'ब्लॉग',
    enterprise: 'Enterprise',
    account: 'अकाउंट',
  },
  get: {
    label: 'Hearthscale डाउनलोड करें',
    labelFor: '{0} के लिए डाउनलोड करें',
    more: 'दूसरे प्लेटफ़ॉर्म',
  },
  home: {
    h1: 'अपना AI, अपने हाथ में।',
    lead: [
      'हर किसी के लिए बना लोकल AI प्लेटफ़ॉर्म, सिर्फ़ डेवलपर्स के लिए नहीं।',
      'टेक्स्ट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल। मुफ़्त, प्राइवेट, बिना किसी सेटअप के।',
    ],
    carousel: 'ऐप की झलक',
    slides: {
      musicStudio: {
        app: 'Music studio',
        line: '{0}, {1} और {2} जैसे म्यूज़िक मॉडल से Music studio में कुछ ही शब्दों में गाने बनाएँ।',
        alt: 'Music studio में विवरण से बना एक गाना, जिसके ड्रम और बाक़ी हिस्से अलग-अलग ट्रैक पर हैं',
      },
      sideBySide: {
        app: 'Ash और Browser',
        line: 'चार ऐप तक एक साथ अगल-बगल रखें: Split पर क्लिक करें, या किसी टैब को किनारे की ओर खींचें। Ash अपने बगल के ऐप के साथ काम करता है; यहाँ यह {0} की मदद से Browser में खुला पेज पढ़ता है।',
        alt: 'Ash और Browser अगल-बगल: “where are these from? could I make them at home?” पूछने पर Ash बगल वाले Browser में खुले pastel de nata के Wikipedia पेज से जवाब देता है',
      },
      meetingNotes: {
        app: 'Meeting notes',
        line: 'हर मीटिंग को ट्रांसक्रिप्ट और साफ़-सुथरे नोट्स में बदलें। Meeting notes में सुनने और लिखने के मॉडल ख़ुद चुनें, जैसे सुनने के लिए {0} और लिखने के लिए {1}।',
        alt: 'Meeting notes में एक कैफ़े की ओपनिंग मीटिंग के नोट्स, जो उसकी रिकॉर्डिंग से लिखे गए हैं, और बगल में Tom और Anna की बातचीत का ट्रांसक्रिप्ट',
      },
      imageStudio: {
        app: 'Image studio',
        line: 'Image studio में तस्वीरें बनाएँ और एडिट करें। {0}, {1} या अपना इंस्टॉल किया कोई भी दूसरा इमेज मॉडल आज़माएँ।',
        alt: 'Image studio में विवरण से बनी Harbour Street Café की एक तस्वीर, और उस दिन की दूसरी तस्वीरें',
      },
      ash: {
        app: 'Ash',
        line: 'Ash के साथ चैट करें, योजना बनाएँ और अपनी फ़ाइलों पर काम पूरा करें। Ash आपके चुने किसी भी चैट मॉडल के साथ काम करता है: ग्राफ़िक्स कार्ड वाले PC पर {0} और {1}, या {3} पर {2}।',
        alt: 'Ash में Café opening फ़ोल्डर के नोट्स से बनी, ओपनिंग के दिन की चेकलिस्ट, और बगल में प्रोजेक्ट और बातचीत',
      },
    },
    statement: ['यहीं चलता है।', 'यहीं रहता है।'],
    rows: {
      apps: {
        title: 'सिर्फ़ चैट बॉक्स नहीं, पूरे ऐप।',
        body: 'Marketplace से ऐप इंस्टॉल करें, या लोकल मॉडल पर अपने ऐप ख़ुद बनाएँ: मीटिंग के लिए AI नोटटेकर, म्यूज़िक या वीडियो एडिटर, AI वाला ईमेल क्लाइंट। ऐप से हर तरह के ओपन मॉडल आज़माना आसान हो जाता है, और आपका डेटा आपके डिवाइस पर प्राइवेट रहता है।',
        alt: 'Hearthscale ऐप में Marketplace: बड़े कवर पर Music studio, और उसके नीचे ऐप की सूची',
      },
      server: {
        title: 'Hearthscale Server से दायरा बढ़ाएँ।',
        body: 'Hearthscale Server को अपने सबसे सक्षम डिवाइस पर चलाएँ, और Hearthscale वाले आपके बाक़ी सभी डिवाइस वहाँ के मॉडल इस्तेमाल कर सकते हैं। कनेक्शन एंड-टू-एंड एन्क्रिप्टेड होते हैं और बिना इंटरनेट के लोकल नेटवर्क पर भी काम करते हैं। एक ही डिवाइस पूरे संगठन को मॉडल उपलब्ध करा सकता है।',
        alt: 'चैट, विज़न, ट्रांसक्रिप्शन, म्यूज़िक, एम्बेडिंग, स्पीच और इमेज जनरेशन के मॉडल के साथ Hearthscale Server',
      },
      secure: {
        title: 'डिफ़ॉल्ट रूप से सुरक्षित।',
        body: 'हर ऐप एक सैंडबॉक्स में चलता है और उसे सिर्फ़ उन्हीं फ़ाइलों और फ़ोल्डरों तक पहुँच मिलती है जिनकी अनुमति आप देते हैं। हर ऐप के लिए अनुमति का स्तर आप तय करते हैं, और Auto पर एक क्लासिफ़ायर टूल कॉल की जाँच करता है और जोखिम भरे कॉल रोक देता है।',
        alt: 'Ash से मेन्यू को PDF में बदलने को कहा गया है: सैंडबॉक्स ने एक कमांड रोकी है, जिसे reportlab इंस्टॉल करने के लिए pypi.org चाहिए, और साथ में Not now और Allow के विकल्प हैं',
      },
      yours: {
        title: 'इसे अपना बनाएँ।',
        body: 'लाइट और डार्क मोड, रंग-संयोजन, थीम और फ़ॉन्ट से Hearthscale को अपने हिसाब से बदलें। अपनी थीम ख़ुद बनाएँ या Marketplace से डाउनलोड करें, जैसे किसी संगठन की कॉर्पोरेट पहचान से मेल खाने वाली थीम।',
        alt: 'Appearance सेटिंग: कलर स्कीम, Hearthscale, Compact और Cupertino थीम, और रंग-संयोजन',
      },
    },
    faqNote: 'Hearthscale के बारे में अक्सर पूछे जाने वाले सवाल।',
    faq: [
      {
        question: 'Hearthscale क्या है?',
        answer:
          'Hearthscale, Windows और Linux के लिए एक मुफ़्त ऐप है, जिससे आप AI मॉडल अपने ही डिवाइस पर चला सकते हैं। macOS वर्शन जल्द आ रहा है। चैट करने, मीटिंग नोट्स लेने, म्यूज़िक और तस्वीरें बनाने जैसे कामों के लिए ऐप इंस्टॉल करें। आपको AI के बारे में कुछ भी जानने की ज़रूरत नहीं है।',
      },
      {
        question: 'क्या Hearthscale सुरक्षित है?',
        answer:
          'हाँ। आपके AI मॉडल Hearthscale Server में चलते हैं, उसी डिवाइस पर जिस पर आप काम करते हैं, या किसी ज़्यादा पावरफ़ुल डिवाइस पर जिससे आपके दूसरे डिवाइस जुड़ते हैं। डिवाइसों के बीच का कनेक्शन ओपन-सोर्स नेटवर्क लाइब्रेरी iroh से एंड-टू-एंड एन्क्रिप्टेड होता है, इसलिए उसे सिर्फ़ वे दो डिवाइस पढ़ सकते हैं। सिर्फ़ वही डिवाइस जुड़ सकते हैं जिन्हें आप मंज़ूरी देते हैं, और उन्हें Server वाले डिवाइस की फ़ाइलों तक कभी पहुँच नहीं मिलती।',
      },
      {
        question: 'क्या Hearthscale ऑफ़लाइन काम करता है?',
        answer:
          'हाँ। मॉडल डाउनलोड हो जाने के बाद आप उसे बिना इंटरनेट कनेक्शन के इस्तेमाल कर सकते हैं। कनेक्शन सिर्फ़ मॉडल, ऐप और अपडेट डाउनलोड करने के लिए चाहिए।',
      },
      {
        question: 'इसे चलाने के लिए क्या चाहिए?',
        answer:
          'Windows 10 या 11, या Linux वाला 64-बिट कंप्यूटर। ग्राफ़िक्स कार्ड से मॉडल तेज़ चलते हैं, पर यह ज़रूरी नहीं है। मॉडल डाउनलोड करने से पहले ही Server दिखाता है कि आपका डिवाइस कौन-से मॉडल चला सकता है।',
      },
      {
        question: 'क्या कोई भी मॉडल चलाया जा सकता है?',
        answer:
          'हाँ, बशर्ते Hearthscale Server का कोई रनटाइम उसे चला सके। Server से ही Hugging Face पर खोजें, या अपने पास पहले से मौजूद GGUF फ़ाइल इंपोर्ट करें। आप Ollama, LM Studio या कोई क्लाउड सेवा भी जोड़ सकते हैं।',
      },
      {
        question: 'क्या Hearthscale किसी एक रनटाइम से बँधा है?',
        answer:
          'नहीं। Hearthscale Server में कई रनटाइम शामिल हैं, जैसे llama.cpp, stable-diffusion.cpp और whisper.cpp, और Server आपके डिवाइस के हिसाब से सही बिल्ड इंस्टॉल करता है। नए रनटाइम अपडेट के साथ आते हैं।',
      },
      {
        question: 'Hearthscale Server क्या करता है?',
        answer:
          'यह आपके सभी ऐप के लिए मॉडल चलाता है। ऐप बताते हैं कि उन्हें कौन-से मॉडल चाहिए, और Server उन्हें डाउनलोड करता है, लोड करता है और चलाता है। यह Hearthscale के साथ आता है, और इसे अलग से भी इंस्टॉल किया जा सकता है।',
      },
      {
        question: 'क्या Server किसी दूसरे डिवाइस पर चल सकता है?',
        answer:
          'हाँ। इसे अपने सबसे सक्षम डिवाइस पर चलाएँ, और आपके दूसरे डिवाइस वहाँ के मॉडल इस्तेमाल कर सकते हैं। एक ही नेटवर्क पर आपको न अकाउंट चाहिए, न इंटरनेट। हर नए डिवाइस के जुड़ने से पहले Server आपसे पूछता है।',
      },
      {
        question: 'क्या मेरा डेटा मेरे डिवाइस से बाहर जाता है?',
        answer:
          'लोकल मॉडल के साथ आपकी बातचीत और फ़ाइलें आपके डिवाइस पर ही रहती हैं, और हम उन्हें कभी नहीं देखते। डिफ़ॉल्ट रूप से इस्तेमाल से जुड़ा डेटा हमें भेजा जाता है, और आप इसे Settings → Privacy में बंद कर सकते हैं। वेब ब्राउज़िंग और कनेक्टर जिन सेवाओं से जुड़ते हैं, उन्हें वह जानकारी भेजते हैं जो उनके काम के लिए ज़रूरी है।',
      },
      {
        question: 'क्या Hearthscale मुफ़्त है?',
        answer:
          'हाँ। Hearthscale और Hearthscale के बनाए ऐप मुफ़्त हैं, और अकाउंट की ज़रूरत नहीं है। अर्ली एक्सेस सबके लिए मुफ़्त है; वैकल्पिक Supporter प्लान और संगठनों के लिए Enterprise लाइसेंस बाद में आएँगे।',
      },
      {
        question: 'कौन-से ऐप इस्तेमाल किए जा सकते हैं?',
        answer:
          'आप जो ऐप चाहें, Marketplace से इंस्टॉल करें। Hearthscale के अपने ऐप मुफ़्त हैं: Ash, जो आपकी फ़ाइलों के लिए एक AI असिस्टेंट है, और Browser, Files, Diff, Terminal, Schedules और Artifacts।',
      },
      {
        question: 'अनुमति के स्तर क्या करते हैं?',
        answer:
          'Supervised पर, जो डिफ़ॉल्ट है, ऐप कोई भी ऐसा काम करने से पहले आपसे पूछता है जिसकी अनुमति आपने नहीं दी है। Auto पर एक मॉडल ऐसे कामों की जाँच करता है, और जो काम जाँच में पास नहीं होते, उन्हें रोक देता है। Full access पर ये काम बिना जाँच के चलते हैं। Bypass all permissions एक चेतावनी के बाद किसी एक ऐप के लिए हर जाँच बंद कर देता है।',
      },
      {
        question: 'क्या Hearthscale के लिए ऐप बनाए जा सकते हैं?',
        answer:
          'हाँ। डेवलपर दस्तावेज़ और npm पर मौजूद SDK से ऐप, कनेक्टर और थीम बनाएँ, और उन्हें GitHub से पब्लिश करें। OpenAI के Apps SDK से बने ऐप भी चलते हैं, और Server में OpenAI-कम्पैटिबल API है।',
      },
      {
        question: 'क्या Hearthscale मेरी भाषा में उपलब्ध है?',
        answer:
          'Hearthscale ऐप अंग्रेज़ी में है। ज़्यादातर चैट मॉडल से आप अपनी भाषा में बात कर सकते हैं।',
      },
    ],
    close: 'अपना AI घर ले आएँ।',
  },
  faq: 'सवाल-जवाब',
  footer: {
    product: 'प्रोडक्ट',
    models: 'मॉडल',
    offline: 'ऑफ़लाइन AI',
    private: 'प्राइवेट AI',
    airGapped: 'एयर-गैप्ड AI',
    run: 'What can I run?',
    developers: 'डेवलपर्स',
    build: 'ऐप बनाएँ',
    publish: 'पब्लिश करें',
    company: 'कंपनी',
    about: 'परिचय',
    contact: 'संपर्क',
    legal: 'क़ानूनी',
    privacy: 'प्राइवेसी',
    terms: 'शर्तें',
    language: 'भाषा',
    scheme: 'लाइट और डार्क मोड के बीच बदलें',
  },
  pricing: {
    h1: 'मुफ़्त।',
    lead: ['कोई शर्त नहीं।', 'अकाउंट की ज़रूरत नहीं।'],
    market: {
      title: 'App Marketplace',
      body: 'Hearthscale के अपने ऐप मुफ़्त हैं: Ash, जो Hearthscale और लोकल मॉडल के लिए बना एक पावरफ़ुल, हर तरह के काम का एजेंट है, और Browser, Files, Diff, Terminal, Schedules और Artifacts। दूसरे ऐप App Marketplace से डाउनलोड किए या ख़रीदे जा सकते हैं। क़ीमत डेवलपर तय करते हैं, और ख़रीदारी से थर्ड-पार्टी डेवलपर्स को सहयोग मिलता है।',
      browse: 'Marketplace देखें',
    },
    plans: {
      title: '100% यूज़र्स के सहयोग से।',
      note: 'अर्ली एक्सेस मुफ़्त है। Supporter प्लान और Enterprise लाइसेंस बाद में आएँगे।',
      soon: 'जल्द आ रहा है',
      supporter: {
        name: 'Supporter',
        unit: 'प्रति माह',
        points: [
          'स्वतंत्र डेवलपमेंट को आर्थिक सहयोग',
          'नई रिलीज़ का अर्ली एक्सेस',
          'कभी भी रद्द करें',
        ],
      },
      enterprise: {
        name: 'Enterprise',
        perYear: 'प्रति यूज़र, प्रति वर्ष',
        perMonth: 'प्रति यूज़र, प्रति माह',
        points: [
          'व्यावसायिक इस्तेमाल के लिए ज़रूरी',
          'फ़ीचर्ड संगठन बनें',
          'प्रायोरिटी सपोर्ट',
          'इनवॉइस से भुगतान',
        ],
      },
      billing: 'बिलिंग अवधि',
      yearly: 'वार्षिक',
      monthly: 'मासिक',
    },
    faqNote: 'क़ीमत के बारे में अक्सर पूछे जाने वाले सवाल।',
    faq: [
      {
        question: 'क्या व्यावसायिक इस्तेमाल के लिए भुगतान करना होगा?',
        answer:
          'अर्ली एक्सेस के दौरान नहीं: Hearthscale सबके लिए मुफ़्त है, काम के लिए भी। Enterprise लाइसेंस आने के बाद, काम के लिए Hearthscale का लंबे समय तक इस्तेमाल करने पर यह लाइसेंस ज़रूरी होगा: 20 USD प्रति यूज़र प्रति माह, या 200 USD प्रति यूज़र प्रति वर्ष।',
      },
      {
        question: 'Supporter प्लान से क्या मिलता है?',
        answer:
          'इससे Hearthscale स्वतंत्र बना रहता है। Supporter प्लान लेने वालों को नई रिलीज़ का अर्ली एक्सेस मिलता है। यह प्लान वैकल्पिक है, और आप इसे कभी भी रद्द कर सकते हैं।',
      },
      {
        question: 'क्या Marketplace के ऐप मुफ़्त हैं?',
        answer:
          'कुछ ऐप मुफ़्त हैं, और Hearthscale के अपने ऐप हमेशा मुफ़्त हैं: Ash, Browser, Files, Diff, Terminal, Schedules और Artifacts। हर डेवलपर अपने ऐप की क़ीमत ख़ुद तय करता है, और ख़रीदारी का पैसा उसी डेवलपर को जाता है।',
      },
      {
        question: 'क्या आप मेरा डेटा स्टोर, एक्सेस या प्रोसेस करते हैं?',
        answer:
          'हम आपकी बातचीत, प्रॉम्प्ट या फ़ाइलें कभी नहीं देखते: Hearthscale आपके डिवाइसों पर चलता है, और यह सब वहीं रहता है। डिफ़ॉल्ट रूप से ऐप और Server हमें इस्तेमाल से जुड़ा डेटा भेजते हैं: आप कौन-से फ़ीचर इस्तेमाल करते हैं, मॉडल कैसे चलते हैं, और वे किस हार्डवेयर पर चलते हैं। हर इवेंट भेजे जाने से पहले आप उसे पढ़ सकते हैं, और Settings → Privacy में इसे बंद कर सकते हैं। Hearthscale को सपोर्ट करने या लाइसेंस ख़रीदने के लिए अकाउंट ज़रूरी है, और हम आपके बारे में सिर्फ़ उतनी ही जानकारी रखते हैं जितनी हमारे पेमेंट प्रोसेसर और क़ानून के मुताबिक़ ज़रूरी है। इससे इस बात पर कोई फ़र्क़ नहीं पड़ता कि मॉडल कहाँ चलते हैं या हम क्या देख सकते हैं। आपके सेशन प्राइवेट रहते हैं।',
      },
    ],
  },
  download: {
    title: 'Hearthscale डाउनलोड करें',
    lead: 'एक ही इंस्टॉल में सब कुछ। मुफ़्त।',
    row: '{1} के लिए {0}',
    otherBuilds: '{1} के लिए {0} के दूसरे बिल्ड',
    beta: 'बीटा',
    armBeta: 'इस बिल्ड में इमेज, म्यूज़िक और वीडियो बंद हैं।',
    soon: 'जल्द आ रहा है',
    systems: 'Windows 10 या 11, और Linux, 64-बिट। macOS जल्द आ रहा है।',
    server: {
      title: 'Hearthscale Server डाउनलोड करें',
      lead: 'Hearthscale Server का स्टैंडअलोन इंस्टॉल।* यह किसी भी डिवाइस को Hearthscale सर्वर बना देता है, जो Hearthscale क्लाइंट को AI मॉडल उपलब्ध कराता है।',
      name: 'Server',
      note: '* Hearthscale चलाने के लिए ज़रूरी नहीं।',
    },
    commandLine: {
      title: 'कमांड लाइन से इंस्टॉल करें',
      lead: 'तकनीकी यूज़र्स के लिए: सर्वर (hearthd) और क्लाइंट बैकएंड (hearthp) के हेडलेस इंस्टॉल, सर्वर और क्लाउड इंस्टेंस पर डिप्लॉयमेंट के लिए।',
      server: 'हेडलेस सर्वर (hearthd)',
      client: 'हेडलेस क्लाइंट बैकएंड (hearthp)',
      macAndLinux: 'macOS और Linux',
    },
  },
  about: {
    title: 'Hearthscale के बारे में',
    body: 'Hearthscale, Windows और Linux के लिए एक डेस्कटॉप ऐप है, जिससे आप AI मॉडल अपने डिवाइस पर चला सकते हैं, और यह उन ऐप और एजेंट का प्लेटफ़ॉर्म भी है जो इन मॉडल का इस्तेमाल करते हैं। यह मुफ़्त है और इसके लिए अकाउंट की ज़रूरत नहीं है। ऐप Marketplace से आते हैं, हर ऐप आपके तय किए अनुमति स्तर पर एक सैंडबॉक्स में चलता है, और Hearthscale Server के साथ एक मशीन पर चलने वाला मॉडल आपके हर डिवाइस के काम आता है। Hearthscale को {0} ने बनाया है।',
  },
  contact: {
    title: 'संपर्क',
    body: 'Hearthscale का संचालन {0} करते हैं। {1} पर हमसे जुड़ें। संगठन अपनी ज़रूरतें {2} पेज से भेज सकते हैं।',
  },
  enterprise: {
    h1: 'जो लोकल है, वही सच में प्राइवेट है।',
    lead: 'आपका डेटा क़ीमती है, और उसे आपका ही रहना चाहिए। Hearthscale के साथ कोई भी संगठन आसानी से लोकल AI ऐप्लिकेशन बना सकता है, इस्तेमाल कर सकता है और अपने लोगों तक पहुँचा सकता है: एजेंट, और ईमेल, ऑटोकंप्लीट और वॉइस डिक्टेशन जैसे रोज़मर्रा के टूल में AI। इसे डेटा प्राइवेसी, ऑडिट की सुविधा और संगठनों की ज़रूरतों को ध्यान में रखकर बनाया गया है। Hearthscale Server चलाने वाली एक सक्षम मशीन पूरी टीम के लिए इन्फ़रेंस चला सकती है। सब कुछ आपके अपने हार्डवेयर पर, ऑन-प्रिमाइसेस चलता है, इंटरनेट एक्सेस के साथ या उसके बिना।',
    supporting: {
      title: 'समर्थक संगठन',
      note: [
        'संगठन यह पक्का करते हैं कि Hearthscale 100% यूज़र्स के सहयोग से चलता रहे। अर्ली एक्सेस मुफ़्त है, काम के लिए भी; Enterprise लाइसेंस बाद में आएगा।',
        '20 USD प्रति यूज़र प्रति माह, या 200 USD प्रति यूज़र प्रति वर्ष।',
      ],
      licence: 'लाइसेंस देखें',
    },
    request: {
      title: 'बताएँ, आपको क्या चाहिए।',
      note: 'कोई फ़ीचर, कोई डिप्लॉयमेंट, लाइसेंस से जुड़ा कोई सवाल: हमें लिखें।',
      thanks: 'धन्यवाद। हम {0} पर जवाब भेजेंगे।',
      firstName: 'पहला नाम',
      lastName: 'उपनाम',
      email: 'ऑफ़िस का ईमेल',
      organisation: 'संगठन',
      teamSize: 'Hearthscale कितने लोग इस्तेमाल करेंगे?',
      sizes: [
        '1 से 10',
        '11 से 50',
        '51 से 200',
        '201 से 1,000',
        '1,000 से ज़्यादा',
        'अभी पता नहीं',
      ],
      message: 'संदेश',
      placeholder: 'आपके संगठन को क्या चाहिए?',
      send: 'भेजें',
      failed: 'अनुरोध नहीं भेजा जा सका।',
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
    title: 'पेज नहीं मिला - Hearthscale',
    h1: 'पेज नहीं मिला।',
    body: 'इस पते पर कुछ नहीं है।',
    back: 'होम पेज पर वापस जाएँ',
  },
  landing: {
    offline: {
      h1: 'ऑफ़लाइन काम करने वाला AI।',
      lead: [
        'मॉडल एक बार डाउनलोड करें, फिर उसे बिना इंटरनेट कनेक्शन के इस्तेमाल करें।',
        'चैट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल, आपके अपने डिवाइस पर।',
      ],
      points: [
        {
          title: 'कनेक्शन की ज़रूरत नहीं।',
          body: 'Hearthscale AI मॉडल आपके अपने डिवाइस पर चलाता है, इसलिए आप उन्हें हवाई जहाज़ में, पहाड़ों पर या बिना इंटरनेट वाले नेटवर्क पर भी इस्तेमाल कर सकते हैं। कनेक्शन सिर्फ़ मॉडल, ऐप और अपडेट डाउनलोड करने के लिए चाहिए।',
        },
        {
          title: 'ऑफ़लाइन चलने वाले ऐप।',
          body: 'चैट करने, मीटिंग नोट्स लेने, बोलकर लिखने और तस्वीरें, म्यूज़िक और वीडियो बनाने के लिए Marketplace से ऐप इंस्टॉल करें। मॉडल आपके डिवाइस पर हों, तो ऐप भी बिना कनेक्शन के काम करते हैं।',
        },
        {
          title: 'आपका डेटा आपके डिवाइस पर रहता है।',
          body: 'जवाब पाने के लिए आपकी बातचीत, फ़ाइलें और रिकॉर्डिंग कभी किसी क्लाउड सेवा को नहीं भेजी जातीं। ये आपके डिवाइस पर ही रहती हैं।',
        },
        {
          title: 'अपने नेटवर्क पर मॉडल शेयर करें।',
          body: 'Hearthscale Server को अपने सबसे सक्षम डिवाइस पर चलाएँ, और आपके दूसरे डिवाइस वहाँ के मॉडल इस्तेमाल कर सकते हैं। एक ही नेटवर्क पर आपको न अकाउंट चाहिए, न इंटरनेट।',
        },
      ],
      faqNote: 'ऑफ़लाइन AI के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या Hearthscale बिना इंटरनेट कनेक्शन के काम करता है?',
          answer:
            'हाँ। Hearthscale और कोई मॉडल इंस्टॉल हो जाने के बाद आप कनेक्शन बंद कर सकते हैं। आपकी चैट, ऐप और मॉडल चलते रहेंगे।',
        },
        {
          question: 'किन कामों के लिए इंटरनेट कनेक्शन चाहिए?',
          answer:
            'Hearthscale इंस्टॉल करने, और मॉडल, ऐप और अपडेट डाउनलोड करने के लिए। वेब ब्राउज़िंग, कनेक्टर और क्लाउड सेवाओं के लिए भी कनेक्शन चाहिए।',
        },
        {
          question: 'कौन-से मॉडल ऑफ़लाइन इस्तेमाल किए जा सकते हैं?',
          answer:
            'हर वह मॉडल जिसे Hearthscale Server का कोई रनटाइम चला सके: Qwen और Gemma जैसे चैट मॉडल, और स्पीच, तस्वीरों, म्यूज़िक और वीडियो के मॉडल। मॉडल डाउनलोड करने से पहले ही Server दिखाता है कि आपका डिवाइस कौन-से मॉडल चला सकता है।',
        },
        {
          question: 'क्या पावरफ़ुल कंप्यूटर चाहिए?',
          answer:
            'नहीं। ग्राफ़िक्स कार्ड से मॉडल तेज़ चलते हैं, पर यह ज़रूरी नहीं है। छोटे मॉडल आम लैपटॉप पर भी चलते हैं।',
        },
        {
          question: 'क्या Hearthscale मुफ़्त है?',
          answer:
            'हाँ। Hearthscale और Hearthscale के बनाए ऐप मुफ़्त हैं, और अकाउंट की ज़रूरत नहीं है।',
        },
      ],
    },
    private: {
      h1: 'प्राइवेट AI, आपके अपने डिवाइस पर।',
      lead: [
        'अपनी बातचीत या फ़ाइलें किसी को भेजे बिना AI इस्तेमाल करें।',
        'मुफ़्त, और अकाउंट की ज़रूरत नहीं।',
      ],
      points: [
        {
          title: 'कुछ भी आपके डिवाइस से बाहर नहीं जाता।',
          body: 'लोकल मॉडल के साथ आपके प्रॉम्प्ट, फ़ाइलें और रिकॉर्डिंग आपके डिवाइस पर ही रहती हैं। उन्हें किसी क्लाउड सेवा को भेजा ही नहीं जाता, और हम उन्हें कभी नहीं देखते।',
        },
        {
          title: 'अकाउंट की ज़रूरत नहीं।',
          body: 'Hearthscale डाउनलोड करें और शुरू करें। अकाउंट वैकल्पिक है: इससे आपके डिवाइस एक-दूसरे को ढूँढ पाते हैं।',
        },
        {
          title: 'हर ऐप सैंडबॉक्स में।',
          body: 'हर ऐप एक सैंडबॉक्स में चलता है और उसे सिर्फ़ उन्हीं फ़ाइलों और फ़ोल्डरों तक पहुँच मिलती है जिनकी अनुमति आप देते हैं। हर ऐप के लिए अनुमति का स्तर आप तय करते हैं।',
        },
        {
          title: 'आपके डिवाइसों के बीच भी प्राइवेट।',
          body: 'Hearthscale Server के साथ आपके दूसरे डिवाइस आपके सबसे सक्षम डिवाइस के मॉडल इस्तेमाल कर सकते हैं। कनेक्शन एंड-टू-एंड एन्क्रिप्टेड होता है, और सिर्फ़ वही डिवाइस जुड़ सकते हैं जिन्हें आप मंज़ूरी देते हैं।',
        },
      ],
      faqNote: 'प्राइवेट AI के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या मेरे डेटा से AI मॉडल को ट्रेन किया जाता है?',
          answer:
            'नहीं। लोकल मॉडल के साथ आपकी बातचीत और फ़ाइलें आपके डिवाइस पर ही रहती हैं, और हम उन्हें कभी नहीं देखते।',
        },
        {
          question: 'क्या Hearthscale कोई डेटा भेजता है?',
          answer:
            'डिफ़ॉल्ट रूप से ऐप और Server हमें इस्तेमाल से जुड़ा डेटा भेजते हैं: आप कौन-से फ़ीचर इस्तेमाल करते हैं, मॉडल कैसे चलते हैं, और वे किस हार्डवेयर पर चलते हैं। इसमें आपकी बातचीत, प्रॉम्प्ट या फ़ाइलें कभी शामिल नहीं होतीं। हर इवेंट भेजे जाने से पहले आप उसे पढ़ सकते हैं, और Settings → Privacy में इसे बंद कर सकते हैं।',
        },
        {
          question: 'क्या Hearthscale, ChatGPT का प्राइवेट विकल्प है?',
          answer:
            'हाँ। Hearthscale के लिए बने असिस्टेंट Ash के साथ आप अपने डिवाइस पर चलने वाले मॉडल से चैट कर सकते हैं, योजना बना सकते हैं और अपनी फ़ाइलों पर काम पूरा कर सकते हैं।',
        },
        {
          question: 'क्या क्लाउड मॉडल भी इस्तेमाल किए जा सकते हैं?',
          answer:
            'हाँ, अगर आप चाहें। आप कोई क्लाउड सेवा जोड़ सकते हैं, और आप उसे जो भी भेजते हैं, वह उसी सेवा के पास जाता है।',
        },
        {
          question: 'क्या Hearthscale को काम के लिए इस्तेमाल किया जा सकता है?',
          answer:
            'हाँ। अर्ली एक्सेस सबके लिए मुफ़्त है, काम के लिए भी। संगठनों के लिए Enterprise लाइसेंस बाद में आएगा।',
        },
      ],
    },
    airGapped: {
      h1: 'एयर-गैप्ड नेटवर्क के लिए AI।',
      lead: [
        'अपने मॉडल इंस्टॉल करें, फिर इंटरनेट से डिस्कनेक्ट कर दें।',
        'Hearthscale आपके अपने हार्डवेयर पर चलता है और बिना इंटरनेट के पूरी टीम को मॉडल उपलब्ध कराता है।',
      ],
      points: [
        {
          title: 'इंटरनेट कनेक्शन की ज़रूरत नहीं।',
          body: 'Hearthscale और आपके मॉडल इंस्टॉल हो जाने के बाद किसी भी चीज़ के लिए इंटरनेट की ज़रूरत नहीं पड़ती। मॉडल, ऐप और बातचीत आपके अपने डिवाइसों पर ही रहते हैं।',
        },
        {
          title: 'पूरी टीम के लिए एक Server।',
          body: 'Hearthscale Server को अपनी सबसे सक्षम मशीन पर चलाएँ। दूसरे डिवाइस उसे लोकल नेटवर्क पर ढूँढते हैं और सीधे उससे जुड़ते हैं, बिना अकाउंट और बिना इंटरनेट एक्सेस के। हर नए डिवाइस के जुड़ने से पहले Server आपसे पूछता है।',
        },
        {
          title: 'डिवाइसों के बीच एन्क्रिप्टेड।',
          body: 'डिवाइसों के बीच के कनेक्शन ओपन-सोर्स नेटवर्क लाइब्रेरी iroh से एंड-टू-एंड एन्क्रिप्टेड होते हैं। जुड़ा हुआ डिवाइस Server के मॉडल इस्तेमाल कर सकता है, पर उस मशीन की फ़ाइलों तक उसे कभी पहुँच नहीं मिलती।',
        },
        {
          title: 'अपने मॉडल ख़ुद लाएँ।',
          body: 'अपने पास पहले से मौजूद GGUF फ़ाइल किसी ड्राइव या फ़ाइल शेयर से इंपोर्ट करें। Hearthscale Server का कोई रनटाइम जिस भी मॉडल को चला सके, वह सपोर्टेड है।',
        },
        {
          title: 'इन्फ़रेंस और एक्शन अलग-अलग रहते हैं।',
          body: 'Server सिर्फ़ मॉडल उपलब्ध कराता है, और कुछ नहीं: वह फ़ाइलों, प्रोसेस या क्रेडेंशियल तक कोई पहुँच नहीं देता। ऐप और एजेंट हर व्यक्ति के अपने डिवाइस पर, एक सैंडबॉक्स में, उसी अनुमति स्तर पर काम करते हैं जो वह व्यक्ति तय करता है।',
        },
      ],
      faqNote: 'एयर-गैप्ड AI के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'किन कामों के लिए इंटरनेट कनेक्शन चाहिए?',
          answer:
            'Hearthscale इंस्टॉल करने, और मॉडल, ऐप और अपडेट डाउनलोड करने के लिए। इसके बाद Hearthscale बिना इंटरनेट के काम करता है।',
        },
        {
          question: 'बिना इंटरनेट एक्सेस के डिवाइस Server को कैसे ढूँढते हैं?',
          answer:
            'एक ही नेटवर्क पर Hearthscale लोकल डिस्कवरी (mDNS) से Server को ढूँढता है और सीधे उससे जुड़ता है। आपको न अकाउंट चाहिए, न इंटरनेट एक्सेस।',
        },
        {
          question: 'क्या Hearthscale इस्तेमाल से जुड़ा डेटा भेजता है?',
          answer:
            'डिफ़ॉल्ट रूप से, कनेक्शन उपलब्ध होने पर ऐप और Server इस्तेमाल से जुड़ा डेटा भेजते हैं। इसमें बातचीत, प्रॉम्प्ट या फ़ाइलें कभी शामिल नहीं होतीं, और आप इसे Settings → Privacy में बंद कर सकते हैं।',
        },
        {
          question: 'क्या Server बिना स्क्रीन वाली मशीन पर चल सकता है?',
          answer:
            'हाँ। Linux या Windows पर Hearthscale Server को कमांड लाइन से इंस्टॉल करें, या उसे Docker से चलाएँ।',
        },
        {
          question: 'Enterprise लाइसेंस की क़ीमत क्या है?',
          answer:
            'अर्ली एक्सेस मुफ़्त है, काम के लिए भी। Enterprise लाइसेंस बाद में आएगा: 20 USD प्रति यूज़र प्रति माह, या 200 USD प्रति यूज़र प्रति वर्ष।',
        },
      ],
    },
  },
};

export default messages;
