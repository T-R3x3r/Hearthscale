import type { Messages } from '../locales.ts';

const messages: Messages = {
  pages: {
    home: {
      title: 'Hearthscale - Windows और Linux के लिए मुफ़्त लोकल AI ऐप',
      description:
        'Windows और Linux के लिए मुफ़्त लोकल AI ऐप, सबके लिए बना, सिर्फ़ डेवलपर्स के लिए नहीं। टेक्स्ट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल, आपके डिवाइस पर प्राइवेट।',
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
      title: 'बिज़नेस के लिए प्राइवेट, ऑन-प्रिमाइसेस AI - Hearthscale',
      description:
        'बिज़नेस के लिए प्राइवेट LLM और AI ऐप, आपके अपने हार्डवेयर पर। एक Server पूरी टीम के काम आता है, इंटरनेट के साथ या उसके बिना। 20 USD प्रति यूज़र प्रति माह।',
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
      title: 'Windows और Linux के लिए ऑफ़लाइन AI ऐप - Hearthscale',
      description:
        'बिना इंटरनेट कनेक्शन के AI इस्तेमाल करें। Hearthscale चैट, वॉइस, इमेज, वीडियो और म्यूज़िक मॉडल आपके अपने डिवाइस पर चलाता है। मुफ़्त, Windows और Linux के लिए।',
    },
    private: {
      title: 'अपने डिवाइस पर प्राइवेट AI चैट - Hearthscale',
      description:
        'चैट, वॉइस, तस्वीरों और म्यूज़िक के लिए प्राइवेट AI। मॉडल आपके अपने डिवाइस पर चलते हैं, और आपकी बातचीत और फ़ाइलें वहीं रहती हैं। मुफ़्त, अकाउंट की ज़रूरत नहीं।',
    },
    airGapped: {
      title: 'अपने हार्डवेयर पर एयर-गैप्ड AI और LLM - Hearthscale',
      description:
        'एयर-गैप्ड और ऑन-प्रिमाइसेस नेटवर्क के लिए AI। Hearthscale बिना इंटरनेट कनेक्शन के काम करता है, और एक Server पूरी टीम को मॉडल उपलब्ध कराता है।',
    },
    server: {
      title: 'आपके सभी डिवाइसों के लिए होम AI सर्वर - Hearthscale',
      description:
        'AI मॉडल एक डिवाइस पर चलाएँ और अपने हर दूसरे डिवाइस से इस्तेमाल करें। मुफ़्त, सेल्फ़-होस्टेड LLM सर्वर, एंड-टू-एंड एन्क्रिप्टेड, बिना कोई पोर्ट खोले।',
    },
    agent: {
      title: 'Windows और Linux के लिए लोकल AI एजेंट - Hearthscale',
      description:
        'Ash आपके PC के लिए मुफ़्त लोकल AI एजेंट और पर्सनल असिस्टेंट है। अपने कंप्यूटर पर चलने वाले मॉडल के साथ Ash से अपनी फ़ाइलों, दस्तावेज़ों और कोड पर काम करवाएँ।',
    },
    dictation: {
      title: 'Windows और Linux पर ऑफ़लाइन वॉइस टाइपिंग - Hearthscale',
      description:
        'Windows और Linux पर वॉइस टाइपिंग: एक की दबाए रखें, बोलें, और किसी भी प्रोग्राम में साफ़ टेक्स्ट आता है। आपके डिवाइस पर स्पीच टू टेक्स्ट। मुफ़्त, बिना अकाउंट।',
    },
    meetingNotes: {
      title: 'मीटिंग के लिए मुफ़्त AI नोट टेकर, बिना बॉट के - Hearthscale',
      description:
        'बिना बॉट वाला AI मीटिंग नोट टेकर: कॉल के दोनों पक्षों का लाइव ट्रांसक्रिप्ट और साफ़-सुथरे नोट्स, आपके अपने डिवाइस पर। मुफ़्त, Windows और Linux के लिए।',
    },
    imageGenerator: {
      title: 'Windows और Linux पर लोकल AI इमेज जनरेटर - Hearthscale',
      description:
        'Image studio और FLUX, Qwen-Image और Stable Diffusion जैसे मॉडल से अपने ही कंप्यूटर पर तस्वीरें बनाएँ और एडिट करें। मुफ़्त, ऑफ़लाइन, बिना अकाउंट।',
    },
    musicGenerator: {
      title: 'Windows और Linux पर मुफ़्त AI म्यूज़िक जनरेटर - Hearthscale',
      description:
        'Music studio में कुछ शब्दों से गाने बनाएँ, फिर उन्हें ट्रैक पर मिक्स करें और किसी भी गाने को स्टेम में अलग करें। मुफ़्त और ऑफ़लाइन, Windows और Linux पर।',
    },
    files: {
      title: 'अपने दस्तावेज़ों और PDF से ऑफ़लाइन चैट करें - Hearthscale',
      description:
        'अपनी PDF, Word, Excel और PowerPoint फ़ाइलों के बारे में अपने ही डिवाइस पर सवाल पूछें। हर जवाब में फ़ाइल और पेज का नाम होता है। मुफ़्त और प्राइवेट।',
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
        question: 'लोकल AI क्या है?',
        answer:
          'लोकल AI का मतलब है ऐसे AI मॉडल, जो किसी कंपनी के सर्वर के बजाय आपके अपने डिवाइस पर चलते हैं। आपके प्रॉम्प्ट और फ़ाइलें आपके पास रहती हैं, और मॉडल बिना इंटरनेट कनेक्शन के काम करते हैं। Hearthscale Server आपके लिए लोकल मॉडल डाउनलोड करता है और चलाता है, और दिखाता है कि आपका डिवाइस कौन-से मॉडल चला सकता है।',
      },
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
  landingApp: 'Marketplace में {0} देखें',
  sources: 'स्रोत',
  footer: {
    product: 'प्रोडक्ट',
    server: 'Hearthscale Server',
    models: 'मॉडल',
    uses: 'उपयोग',
    dictation: 'वॉइस टाइपिंग',
    meetingNotes: 'AI मीटिंग नोट्स',
    imageGenerator: 'AI इमेज जनरेटर',
    musicGenerator: 'AI म्यूज़िक जनरेटर',
    agent: 'लोकल AI एजेंट',
    files: 'अपनी फ़ाइलों से चैट',
    offline: 'ऑफ़लाइन AI',
    private: 'प्राइवेट AI',
    airGapped: 'एयर-गैप्ड AI',
    compare: 'तुलना',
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
    points: [
      {
        title: 'पूरी टीम के लिए प्राइवेट LLM।',
        body: 'Hearthscale Server को अपनी सबसे सक्षम मशीन पर चलाएँ, और Hearthscale वाला हर Windows या Linux कंप्यूटर वहाँ के मॉडल इस्तेमाल करता है। हर व्यक्ति लोकल मॉडल पर Ash और दूसरे ऐप के साथ काम करता है, और जब तक आप कोई क्लाउड सेवा नहीं जोड़ते, कुछ भी क्लाउड में नहीं जाता।',
      },
      {
        title: 'ऑन-प्रिमाइसेस, इंटरनेट के साथ या उसके बिना।',
        body: 'एक ही नेटवर्क पर कंप्यूटर लोकल डिस्कवरी से Server को ढूँढते हैं और सीधे उससे जुड़ते हैं, बिना अकाउंट और बिना इंटरनेट एक्सेस के। किसी दूसरे नेटवर्क से वे Server की एंडपॉइंट ID से जुड़ते हैं।',
      },
      {
        title: 'हर डिवाइस एन्क्रिप्टेड, हर डिवाइस मंज़ूर।',
        body: 'कनेक्शन iroh से एंड-टू-एंड एन्क्रिप्टेड होते हैं, और हर नए डिवाइस के जुड़ने से पहले Server पूछता है। जुड़ा हुआ डिवाइस मॉडल इस्तेमाल कर सकता है, पर Server वाली मशीन की फ़ाइलों, प्रोसेस या क्रेडेंशियल तक उसे कभी पहुँच नहीं मिलती।',
      },
      {
        title: 'आपका डेटा आपके संगठन में ही रहता है।',
        body: 'लोकल मॉडल के साथ प्रॉम्प्ट, फ़ाइलें और रिकॉर्डिंग आपके अपने डिवाइसों पर ही रहती हैं, और हम उन्हें कभी नहीं देखते। इस्तेमाल से जुड़े डेटा में कोई कंटेंट नहीं होता, और हर डिवाइस पर इसे Settings → Privacy में बंद किया जा सकता है।',
      },
      {
        title: 'अपने तरीक़े से इंस्टॉल करें।',
        body: 'हर डेस्कटॉप पर इंस्टॉलर इस्तेमाल करें, बिना स्क्रीन वाले सर्वर पर एक कमांड वाला इंस्टॉल, या NVIDIA, AMD या Intel ग्राफ़िक्स कार्ड के साथ Docker इमेज।',
      },
      {
        title: 'हर ऐप सैंडबॉक्स में।',
        body: 'एजेंट और ऐप हर व्यक्ति के अपने कंप्यूटर पर, एक सैंडबॉक्स में काम करते हैं। उन्हें सिर्फ़ उन्हीं फ़ोल्डरों तक पहुँच मिलती है जिनकी अनुमति वह व्यक्ति देता है, और वे हर ऐप के लिए तय अनुमति स्तर पर चलते हैं।',
      },
    ],
    faqNote: 'बिज़नेस के लिए Hearthscale के बारे में अक्सर पूछे जाने वाले सवाल।',
    faq: [
      {
        question: 'क्या हम Hearthscale को बिना इंटरनेट एक्सेस के ऑन-प्रिमाइसेस चला सकते हैं?',
        answer:
          'हाँ। Hearthscale इंस्टॉल करें, Hearthscale Server को एक बार कनेक्शन के साथ शुरू करें ताकि वह अपने रनटाइम डाउनलोड कर ले, और अपने मॉडल डाउनलोड करें। इसके बाद किसी चीज़ के लिए इंटरनेट की ज़रूरत नहीं पड़ती, और एक ही नेटवर्क के कंप्यूटर लोकल डिस्कवरी से Server को ढूँढ लेते हैं।',
      },
      {
        question: 'हम कौन-से मॉडल इस्तेमाल कर सकते हैं?',
        answer:
          'हर वह मॉडल जिसे Hearthscale Server का कोई रनटाइम चला सके, Hugging Face से या आपकी अपनी फ़ाइलों से: Qwen और Gemma जैसे चैट मॉडल, और ट्रांसक्रिप्शन, स्पीच, तस्वीरों और म्यूज़िक के मॉडल।',
      },
      {
        question: 'क्या Hearthscale, GDPR के अनुरूप है?',
        answer:
          'अनुपालन इस बात पर निर्भर करता है कि आपका संगठन Hearthscale को कैसे इस्तेमाल करता है। लोकल मॉडल के साथ प्रॉम्प्ट, फ़ाइलें और रिकॉर्डिंग आपके अपने डिवाइसों पर रहती हैं, और वे हम तक कभी नहीं पहुँचतीं। इस्तेमाल से जुड़े डेटा में कोई कंटेंट नहीं होता, और हर डिवाइस पर इसे Settings → Privacy में बंद किया जा सकता है।',
      },
      {
        question: 'क्या Hearthscale, Mac पर चलता है?',
        answer:
          'अभी नहीं। Hearthscale, 64-बिट Windows 10 और 11 और Linux पर चलता है। macOS वर्शन आने वाला है।',
      },
      {
        question: 'Enterprise लाइसेंस की क़ीमत क्या है?',
        answer:
          'अर्ली एक्सेस मुफ़्त है, काम के लिए भी। Enterprise लाइसेंस बाद में आएगा: 20 USD प्रति यूज़र प्रति माह, या 200 USD प्रति यूज़र प्रति वर्ष।',
      },
    ],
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
      h1: 'आपके कंप्यूटर पर ऑफ़लाइन AI।',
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
          question: 'क्या ChatGPT ऑफ़लाइन इस्तेमाल किया जा सकता है?',
          answer:
            'नहीं। ChatGPT, OpenAI के सर्वर पर चलता है और उसके लिए इंटरनेट कनेक्शन चाहिए। Hearthscale के साथ आप Qwen या Gemma जैसे किसी मॉडल से चैट करते हैं, जो आपके अपने कंप्यूटर पर चलता है, बिना किसी कनेक्शन के।',
        },
        {
          question: 'किन कामों के लिए इंटरनेट कनेक्शन चाहिए?',
          answer:
            'Hearthscale इंस्टॉल करने और उसे पहली बार शुरू करने के लिए, और मॉडल, ऐप और अपडेट डाउनलोड करने के लिए। वेब ब्राउज़िंग, कनेक्टर और क्लाउड सेवाओं के लिए भी कनेक्शन चाहिए।',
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
      h1: 'प्राइवेट AI चैट, आपके अपने डिवाइस पर।',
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
          question: 'क्या लोकल AI सुरक्षित है?',
          answer:
            'आपका डेटा आपके डिवाइस पर रहता है, और Hearthscale यह सीमित रखता है कि ऐप क्या कर सकते हैं। हर ऐप एक सैंडबॉक्स में चलता है और उसे सिर्फ़ उन्हीं फ़ाइलों और फ़ोल्डरों तक पहुँच मिलती है जिनकी अनुमति आप देते हैं, और हर ऐप के लिए अनुमति का स्तर आप तय करते हैं। जो डिवाइस आपके Server के मॉडल इस्तेमाल करता है, उसे उस मशीन की फ़ाइलों तक कभी पहुँच नहीं मिलती।',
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
            'Hearthscale इंस्टॉल करने के लिए, Hearthscale Server को पहली बार शुरू करने के लिए, जब वह आपके हार्डवेयर के हिसाब से रनटाइम डाउनलोड करता है, और मॉडल, ऐप और अपडेट डाउनलोड करने के लिए। इसके बाद Hearthscale बिना इंटरनेट के काम करता है।',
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
    server: {
      h1: 'आपके सभी डिवाइसों के लिए एक होम AI सर्वर।',
      lead: [
        'AI मॉडल अपने सबसे पावरफ़ुल डिवाइस पर चलाएँ, और अपने हर दूसरे डिवाइस से इस्तेमाल करें।',
        'मुफ़्त, एंड-टू-एंड एन्क्रिप्टेड, और कोई पोर्ट खोलने की ज़रूरत नहीं।',
      ],
      points: [
        {
          title: 'कोई पोर्ट खोलने की ज़रूरत नहीं।',
          body: 'आपके डिवाइस एंड-टू-एंड एन्क्रिप्शन के साथ Server से जुड़ते हैं, इसलिए वे जो भेजते हैं, उसे सिर्फ़ वही दो डिवाइस पढ़ सकते हैं। आपको अपने राउटर पर कोई पोर्ट नहीं खोलना पड़ता। घर पर डिवाइस लोकल नेटवर्क पर Server को ढूँढ लेता है, बिना अकाउंट और बिना इंटरनेट कनेक्शन के। कहीं और से डिवाइस एक पब्लिक रिले के ज़रिए जुड़ते हैं, जो अपने से होकर जाने वाला डेटा नहीं पढ़ सकता।',
        },
        {
          title: 'हर नए डिवाइस को आप मंज़ूरी देते हैं।',
          body: 'जिस भी डिवाइस पर आप अपने Hearthscale अकाउंट में साइन इन करते हैं, उसे एक बार आपके ब्राउज़र में मंज़ूरी दी जाती है, और फिर वह बिना किसी और सेटअप के Server इस्तेमाल करता है। किसी भी दूसरे डिवाइस को पहले पूछना होता है: Server विंडो में उस डिवाइस का नाम और उसकी ID का शुरुआती और आख़िरी हिस्सा दिखता है, और आप Allow या Deny चुनते हैं। Revoke से किसी डिवाइस की पहुँच तुरंत ख़त्म हो जाती है।',
        },
        {
          title: 'आपके मॉडल तक पहुँच, फ़ाइलों तक कभी नहीं।',
          body: 'जुड़ा हुआ डिवाइस Server के मॉडल की सूची देख सकता है और उन्हें प्रॉम्प्ट भेज सकता है। Server वाले डिवाइस की फ़ाइलों, कमांड, पासवर्ड या दूसरे क्रेडेंशियल तक वह नहीं पहुँच सकता। ऐप और उनके एजेंट के टूल हमेशा उसी डिवाइस पर चलते हैं जिस पर आप काम करते हैं।',
        },
        {
          title: 'हर तरह के मॉडल, एक ही जगह।',
          body: 'Hearthscale Server आपके सभी ऐप के लिए मॉडल डाउनलोड करता है, लोड करता है और चलाता है: चैट, विज़न, ट्रांसक्रिप्शन, स्पीच, तस्वीरें, म्यूज़िक और वीडियो। Explore, Hugging Face पर खोजता है और हर फ़ाइल पर दिखाता है कि वह आपके ग्राफ़िक्स कार्ड में आ सकती है या नहीं। Server हर रनटाइम का, यानी मॉडल चलाने वाले प्रोग्राम का, वह बिल्ड इंस्टॉल करता है जो आपके हार्डवेयर के लिए सही है।',
        },
        {
          title: 'बिना स्क्रीन वाला होम सर्वर।',
          body: 'Linux या Windows पर एक ही कमांड Server को hearthd के साथ इंस्टॉल करती है। hearthd टर्मिनल कमांड है, जो हर बार आपके साइन इन करने पर Server को शुरू भी कर सकती है। होम सर्वर या NAS पर Server को Docker में चलाएँ, NVIDIA, AMD या Intel ग्राफ़िक्स कार्ड के साथ या सिर्फ़ प्रोसेसर पर। इसे आप एक बार ब्राउज़र में सेट अप करते हैं।',
        },
        {
          title: 'किसी भी डिवाइस से मैनेज करें।',
          body: 'अपने लैपटॉप पर Hearthscale में अपने होम सर्वर की Server विंडो खोलें। यह बिल्कुल Server वाले डिवाइस की विंडो की तरह काम करती है: मॉडल डाउनलोड, लोड और डिलीट करें, और रनटाइम बिल्ड बदलें। जब किसी दूसरे डिवाइस के ऐप को कोई मॉडल चाहिए, तो जब तक आप Server विंडो में अनुरोध को मंज़ूरी नहीं देते, कुछ भी डाउनलोड नहीं होता।',
        },
      ],
      steps: {
        title: 'अपना होम AI सर्वर सेट अप करें।',
        items: [
          {
            title: 'Server इंस्टॉल करें।',
            body: 'सबसे पावरफ़ुल ग्राफ़िक्स कार्ड और सबसे ज़्यादा मेमोरी वाले डिवाइस पर Hearthscale, या सिर्फ़ Hearthscale Server इंस्टॉल करें। बिना स्क्रीन वाले डिवाइस पर एक कमांड वाला इंस्टॉल या Docker इस्तेमाल करें। पहली बार शुरू होने पर इस डिवाइस के रनटाइम डाउनलोड होते हैं, इसलिए एक बार इंटरनेट कनेक्शन चाहिए।',
          },
          {
            title: 'एक मॉडल डाउनलोड करें।',
            body: 'Server विंडो में Explore खोलें। Recommended में इस डिवाइस के लिए मॉडल सबसे पहले दिखते हैं। एक मॉडल और एक फ़ाइल चुनें, फिर Download चुनें।',
          },
          {
            title: 'अपने दूसरे डिवाइस जोड़ें।',
            body: 'हर डिवाइस पर एक ही Hearthscale अकाउंट में साइन इन करें, या Settings → Providers → Add a device में Server जोड़ें और Server पर Allow चुनें। मॉडल पिकर में Server के मॉडल के साथ On और उस डिवाइस का नाम दिखता है, जैसे On homelab।',
          },
        ],
      },
      faqNote: 'Hearthscale Server के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'होम AI सर्वर क्या है?',
          answer:
            'होम AI सर्वर घर पर रखा एक डिवाइस है, जो आपके दूसरे डिवाइसों के लिए AI मॉडल चलाता है, ताकि लैपटॉप ऐसे बड़े मॉडल इस्तेमाल कर सके जो वह ख़ुद नहीं चला सकता। इसे सेल्फ़-होस्टेड LLM सर्वर भी कहते हैं: LLM, यानी लार्ज लैंग्वेज मॉडल, वह मॉडल है जिससे चैट चलती है। Hearthscale के साथ Hearthscale Server वाला कोई भी 64-बिट Windows या Linux डिवाइस होम AI सर्वर बन सकता है, जैसे पावरफ़ुल ग्राफ़िक्स कार्ड वाला डेस्कटॉप, मिनी PC या NAS।',
        },
        {
          question: 'किसी दूसरे कंप्यूटर से लोकल LLM कैसे इस्तेमाल करें?',
          answer:
            'दूसरे कंप्यूटर पर Hearthscale इंस्टॉल करें। दोनों पर एक ही Hearthscale अकाउंट में साइन इन करें, या Server विंडो में दी गई एंडपॉइंट ID से Server जोड़ें और वहाँ नए डिवाइस को अनुमति दें। फिर किसी बातचीत में Server का कोई मॉडल चुनें, और जवाब Server से आते हैं।',
        },
        {
          question: 'क्या घर से बाहर भी अपना होम AI सर्वर इस्तेमाल किया जा सकता है?',
          answer:
            'हाँ। आपके अकाउंट वाला डिवाइस किसी भी नेटवर्क से Server तक पहुँच सकता है, बिना कोई पोर्ट खोले और बिना VPN सेट अप किए। जो डिवाइस आपके अकाउंट में नहीं है, उसे Server की एंडपॉइंट ID चाहिए, जिसमें पता और कुंजी दोनों होते हैं; यह Server विंडो में API & access में मिलती है। Server वाला डिवाइस चालू और कनेक्टेड रहना चाहिए, स्लीप मोड में नहीं।',
        },
        {
          question: 'क्या Server में लोकल LLM API है?',
          answer:
            'हाँ। Server वाले डिवाइस पर दूसरे प्रोग्राम http://127.0.0.1:7283/v1 पर OpenAI-कम्पैटिबल API से मॉडल इस्तेमाल कर सकते हैं, API & access में दिए गए टोकन के साथ। यह पता सिर्फ़ उसी डिवाइस पर काम करता है, इसलिए दूसरे डिवाइस Server को Hearthscale के ज़रिए इस्तेमाल करते हैं। API में Chat Completions है, OpenAI का Responses API नहीं।',
        },
        {
          question: 'क्या Server को Docker में चलाया जा सकता है?',
          answer:
            'हाँ। hearthscale/server इमेज 64-बिट x86 (x64) डिवाइसों पर चलती है और मॉडल और सेटिंग एक ही वॉल्यूम में रखती है। NVIDIA ग्राफ़िक्स कार्ड के लिए होस्ट पर NVIDIA Container Toolkit इंस्टॉल करें; AMD या Intel कार्ड के लिए कंटेनर को /dev/dri दें। ग्राफ़िक्स कार्ड के बिना मॉडल प्रोसेसर पर चलते हैं।',
        },
        {
          question: 'होम AI सर्वर के लिए कौन-सा हार्डवेयर चाहिए?',
          answer:
            'Windows 10 या 11, या Linux वाला 64-बिट डिवाइस, जो चालू रहे: स्लीप मोड में गया डिवाइस जवाब नहीं दे सकता। ग्राफ़िक्स कार्ड में जितनी ज़्यादा मेमोरी होगी, उतने बड़े मॉडल उसमें आ सकेंगे, और डाउनलोड से पहले ही Explore हर फ़ाइल पर दिखाता है कि वह आएगी या नहीं। ग्राफ़िक्स कार्ड के बिना मॉडल प्रोसेसर पर चलते हैं।',
        },
        {
          question: 'क्या Hearthscale Server, Mac पर चलता है?',
          answer: 'अभी नहीं। Hearthscale Server, 64-बिट Windows 10 और 11 और Linux पर चलता है।',
        },
        {
          question: 'क्या Hearthscale Server मुफ़्त है?',
          answer:
            'हाँ, Hearthscale की तरह, और अकाउंट की ज़रूरत नहीं है। अर्ली एक्सेस के दौरान Server काम के लिए भी मुफ़्त है।',
        },
      ],
    },
    agent: {
      h1: 'आपके कंप्यूटर के लिए लोकल AI एजेंट।',
      lead: [
        'मुफ़्त AI एजेंट Ash से अपनी फ़ाइलों, दस्तावेज़ों और कोड पर काम करवाएँ।',
        'प्राइवेट, आपके अपने कंप्यूटर पर चलने वाले मॉडल के साथ।',
      ],
      points: [
        {
          title: 'लोकल रूप से चलने वाला AI एजेंट।',
          body: 'Ash ऐसा चैट मॉडल इस्तेमाल करता है जो टूल इस्तेमाल कर सकता है, जैसे कोई फ़ाइल पढ़ना या कोई कमांड चलाना। यह मॉडल इसी कंप्यूटर पर या Hearthscale Server वाले किसी दूसरे डिवाइस पर चलता है। लोकल मॉडल के साथ आपके प्रॉम्प्ट और फ़ाइलें आपके डिवाइसों पर ही रहती हैं, और आप बिना इंटरनेट कनेक्शन के काम कर सकते हैं। सिर्फ़ वेब रिसर्च और ऑनलाइन सेवाओं के कनेक्टर के लिए कनेक्शन चाहिए।',
        },
        {
          title: 'अपनी फ़ाइलों और आँकड़ों के बारे में पूछें।',
          body: 'Ash आपके होम फ़ोल्डर की फ़ाइलें और बातचीत में जोड़े गए फ़ोल्डरों की फ़ाइलें पढ़ता है। कुल जोड़, औसत या चार्ट के लिए Ash एक छोटा Python प्रोग्राम लिखता है, जो CSV फ़ाइल या स्प्रेडशीट पढ़ता है, फिर आँकड़ा बताता है, साथ में अवधि और उसके पीछे की पंक्तियों की संख्या भी। आज़माएँ: “पिछले महीने मैंने किराने के सामान पर कितना ख़र्च किया? एक्सपोर्ट Downloads में है।”',
        },
        {
          title: 'दस्तावेज़ बनाएँ और फ़ोल्डर व्यवस्थित करें।',
          body: 'Word, Excel या PowerPoint फ़ाइल माँगें, और Ash उसे बनाता है, फिर सेव की गई फ़ाइल दोबारा पढ़कर आपके अनुरोध से मिलाता है। फ़ोल्डर व्यवस्थित करने के लिए Ash फ़ाइलों को उनके प्रकार के हिसाब से छाँटता है, कंटेंट से डुप्लिकेट ढूँढता है और आख़िर में फ़ाइलें गिनता है, ताकि कोई फ़ाइल खो न जाए। Ash कोई डुप्लिकेट तभी डिलीट करता है जब आप कहें। आज़माएँ: “मेरे Downloads फ़ोल्डर के इनवॉइस को Invoices नाम के फ़ोल्डर में रखें।”',
        },
        {
          title: 'वेब पर रिसर्च, स्रोतों के साथ।',
          body: 'Browser ऐप के साथ, जो Ash के साथ इंस्टॉल होता है, एक सवाल दो से पाँच छोटे सवालों में बँट जाता है, और Ash हर सवाल के लिए वेब पेज पढ़ता है। कोई जानकारी रिपोर्ट में तभी रहती है जब उसके पीछे का उद्धरण किसी ऐसे पेज पर हो जिसे Ash ने पढ़ा है, और हर जानकारी के साथ उस पेज का लिंक होता है। आज़माएँ: “रिसर्च करें कि रेडिएटर वाले पुराने घरों में हीट पंप कितने अच्छे से काम करते हैं।”',
        },
        {
          title: 'लोकल कोडिंग एजेंट।',
          body: 'Ash को किसी रिपॉज़िटरी फ़ोल्डर का रीड और राइट एक्सेस दें, फिर बताएँ कि क्या बदलना है और उसे कैसे जाँचना है। Diff में बदलाव देखें, अपने अगले संदेश के लिए लाइनों पर कमेंट करें, और बातचीत के बगल में Terminal में अपनी कमांड चलाएँ। आज़माएँ: “पता करें कि request timeouts कहाँ कॉन्फ़िगर हैं, एरर मैसेज बेहतर करें और बदली गई फ़ाइलें दिखाएँ।”',
        },
        {
          title: 'सैंडबॉक्स, और आपके चुने अनुमति स्तर।',
          body: 'कमांड एक सैंडबॉक्स में चलती हैं, जो उन्हें उन्हीं फ़ोल्डरों तक सीमित रखता है जिनमें Ash काम करता है। Supervised पर, जिस पर नया इंस्टॉल शुरू होता है, Ash आपकी दी गई पहुँच से बाहर के हर कदम से पहले पूछता है। Auto पर एक रिव्यू उस कदम की जाँच करता है और जाँच में फ़ेल होने वाले कदम को रोक देता है; Full access पर वह कदम चलता है।',
        },
      ],
      steps: {
        title: 'इंस्टॉल से पहले काम तक।',
        items: [
          {
            title: 'Hearthscale इंस्टॉल करें।',
            body: 'Windows या Linux के लिए Hearthscale डाउनलोड करें और शुरुआती चरण पूरे करें। जब सेटअप कोई सुझाया गया मॉडल दिखाए, तो उसे डाउनलोड करें, या बाद में मॉडल पिकर से करें।',
          },
          {
            title: 'Ash इंस्टॉल करें।',
            body: 'ऐप आइकन वाली पट्टी में Marketplace चुनें, Ash खोलें और Install चुनें। वेब रिसर्च के लिए Browser, Ash के साथ आता है; अगर आप उसे नहीं चाहते, तो इंस्टॉल कार्ड पर उसे बंद कर दें।',
          },
          {
            title: 'Ash को कोई काम दें।',
            body: 'मैसेज बॉक्स के नीचे दाईं ओर एक मॉडल चुनें, अपना अनुरोध लिखें और Enter दबाएँ। ऐसे काम से शुरू करें जिसका नतीजा जाँचना आसान हो, जैसे “चावल, पालक, नींबू और छोले से तीन डिनर की योजना बनाने में मेरी मदद करें।”',
          },
        ],
      },
      faqNote: 'Ash और लोकल AI एजेंट के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या Windows के लिए कोई मुफ़्त AI एजेंट है?',
          answer:
            'हाँ। Ash मुफ़्त है, ठीक Hearthscale और Hearthscale के बनाए दूसरे ऐप की तरह, और Windows 10 और 11 और Linux पर चलता है। अकाउंट की ज़रूरत नहीं है, और अर्ली एक्सेस सबके लिए मुफ़्त है, काम के लिए भी।',
        },
        {
          question: 'Ash कौन-से मॉडल इस्तेमाल कर सकता है?',
          answer:
            'टूल इस्तेमाल कर सकने वाला कोई भी चैट मॉडल: इसी कंप्यूटर पर, Hearthscale Server वाले किसी दूसरे डिवाइस पर, Ollama या LM Studio में, या आपकी जोड़ी गई किसी क्लाउड सेवा पर। Server विंडो के Explore में हर मॉडल पर एक आइकन दिखाता है कि वह टूल इस्तेमाल कर सकता है या नहीं। क्लाउड सेवा के साथ, आप जो भेजते हैं, वह उसी सेवा के पास जाता है।',
        },
        {
          question: 'लोकल AI एजेंट चलाने के लिए क्या चाहिए?',
          answer:
            '64-बिट कंप्यूटर पर Windows 10 या 11, या Linux। ग्राफ़िक्स कार्ड ज़रूरी नहीं है; उसके साथ जवाब जल्दी आते हैं। Windows पर कमांड सैंडबॉक्स के लिए Windows 11 24H2 और अगस्त 2026 या उसके बाद का अपडेट चाहिए। पुराने वर्शन पर Settings → Permissions में Not enforced दिखता है, और कमांड आपकी अपनी पहुँच के साथ चलती हैं।',
        },
        {
          question: 'क्या Ash ऑफ़लाइन काम करता है?',
          answer:
            'हाँ, लोकल मॉडल के साथ। आपकी फ़ाइलों, आँकड़ों, दस्तावेज़ों और कोड से जुड़े सवाल बिना इंटरनेट कनेक्शन के काम करते हैं। वेब रिसर्च के लिए कनेक्शन चाहिए, और ऑनलाइन सेवाओं के कनेक्टर और क्लाउड मॉडल के लिए भी।',
        },
        {
          question: 'क्या Ash मेरा माउस या दूसरे प्रोग्राम कंट्रोल कर सकता है?',
          answer:
            'नहीं। Ash माउस नहीं चलाता और दूसरे प्रोग्राम की विंडो इस्तेमाल नहीं करता। Ash फ़ाइलों, सैंडबॉक्स की कमांड और Browser ऐप के ज़रिए काम करता है। Browser ऐप में Ash वेब पेजों पर क्लिक कर सकता है और टाइप कर सकता है, एक ऐसे टैब में जिसे आप बातचीत के बगल में खोल सकते हैं।',
        },
        {
          question: 'क्या Ash, Mac पर चलता है?',
          answer: 'अभी नहीं। Hearthscale और Ash, 64-बिट Windows 10 और 11 और Linux पर चलते हैं।',
        },
        {
          question: 'क्या Ash तय समय पर काम कर सकता है?',
          answer:
            'हाँ, मुफ़्त Schedules ऐप के साथ। बातचीत में कहें, जैसे “हर शुक्रवार 17:00 बजे मेरे Documents के नोट्स से अधूरे कामों की सूची बनाएँ”, या Schedules में काम बनाएँ। जब तक Hearthscale चल रहा है, काम चलते हैं, विंडो बंद होने पर भी।',
        },
        {
          question: 'क्या Ash एक बातचीत की बातें दूसरी बातचीत में याद रखता है?',
          answer:
            'हाँ, किसी प्रोजेक्ट में। Ash वहाँ आपके काम के बारे में नोट्स रखता है और उस प्रोजेक्ट की हर बातचीत की शुरुआत में उन्हें पढ़ता है। Settings → Memory में नोट्स पढ़ें, एडिट करें या बंद करें।',
        },
      ],
    },
    dictation: {
      h1: 'ऑफ़लाइन काम करने वाली वॉइस टाइपिंग।',
      lead: [
        'एक की दबाए रखें और बोलें, और टेक्स्ट वहीं आ जाता है जहाँ आप टाइप करते हैं।',
        'Windows और Linux पर मुफ़्त में बोलकर टाइप करें, आपके अपने डिवाइस पर।',
      ],
      points: [
        {
          title: 'किसी भी प्रोग्राम में बोलकर टाइप करें।',
          body: 'किसी दस्तावेज़, ईमेल, चैट या टर्मिनल में Ctrl+Shift+Space दबाए रखें और बोलें। छोड़ते ही टेक्स्ट वहाँ आ जाता है जहाँ आप टाइप कर रहे थे। स्ट्रीमिंग स्पीच मॉडल के साथ शब्द बोलते-बोलते ही दिखने लगते हैं। Settings में कोई दूसरा की-कॉम्बिनेशन चुनें, या सिर्फ़ एक की, जैसे Right Ctrl।',
        },
        {
          title: 'ऑफ़लाइन स्पीच टू टेक्स्ट।',
          body: 'Hearthscale Server स्पीच मॉडल को आपके अपने डिवाइस पर चलाता है, इसलिए आप बिना इंटरनेट कनेक्शन के बोलकर टाइप कर सकते हैं। आवाज़ सिर्फ़ तब तक मेमोरी में रहती है जब तक अगला टेक्स्ट नहीं आ जाता। क्लाउड मॉडल तभी इस्तेमाल होता है जब आप Dictation के लिए कोई क्लाउड मॉडल चुनें।',
        },
        {
          title: 'साफ़ टेक्स्ट, कच्चा ट्रांसक्रिप्ट नहीं।',
          body: 'Clean up आपके डिवाइस पर एक चैट मॉडल की मदद से फ़िलर शब्द और अधूरी शुरुआतें हटाता है, आपका आख़िरी सुधार रखता है और विराम चिह्न ठीक करता है। लिखने का अंदाज़ उस प्रोग्राम के हिसाब से होता है जिसमें आप लिखते हैं: चैट, ईमेल या कोडिंग टूल। चैट मॉडल के बिना भी “um” और “uh” जैसी आवाज़ें हटा दी जाती हैं।',
        },
        {
          title: 'आपके नाम और शब्द, सही स्पेलिंग के साथ।',
          body: 'जो नाम और ख़ास शब्द आप बोलते हैं, उन्हें डिक्शनरी में जोड़ें। जो शब्द बार-बार ग़लत लिखा जाता है, उसके लिए “Parakeet = para keet” जैसी एक लाइन लिखें। अनुवाद वाले स्पीच मॉडल के साथ Translate to English किसी भी भाषा से अंग्रेज़ी टेक्स्ट देता है।',
        },
        {
          title: 'अपना स्पीच मॉडल चुनें।',
          body: 'अपनी भाषाएँ चुनें, और सूची में उनके स्पीच मॉडल दिखते हैं, जैसे Whisper और Parakeet। हर पंक्ति में ग़लतियों के लिए A से F तक का ग्रेड दिखता है, और यह भी कि रेफ़रेंस हार्डवेयर पर 30 सेकंड की आवाज़ में कितना समय लगा। Get more models से Hearthscale Server खुलता है, जिसमें आपकी भाषाओं के स्पीच मॉडल होते हैं।',
        },
        {
          title: 'Linux पर वॉइस टाइपिंग।',
          body: 'Dictation, X11 और Wayland पर काम करता है। पहली बार Hearthscale को कीबोर्ड की पहुँच देने के लिए अपना पासवर्ड डालें। टेक्स्ट क्लिपबोर्ड के ज़रिए डाला जाता है, और कुछ ही पल बाद क्लिपबोर्ड पहले जैसा हो जाता है। टर्मिनल में Right Ctrl या माउस का कोई बटन अच्छा विकल्प है, क्योंकि वह वहाँ कुछ टाइप नहीं करता।',
        },
      ],
      steps: {
        title: 'तीन चरणों में बोलकर टाइप करना शुरू करें।',
        items: [
          {
            title: 'Hearthscale इंस्टॉल करें।',
            body: 'Windows 10 या 11, या Linux के लिए Hearthscale डाउनलोड करें। यह मुफ़्त है, इसके लिए अकाउंट की ज़रूरत नहीं है, और इसके साथ Hearthscale Server आता है, जो स्पीच मॉडल चलाता है।',
          },
          {
            title: 'Dictation इंस्टॉल करें।',
            body: 'Hearthscale में Marketplace खोलें, Dictation चुनें, फिर Install। Dictation मुफ़्त है, और इसमें कोई विंडो नहीं खोलनी पड़ती: की-कॉम्बिनेशन हर प्रोग्राम में काम करता है।',
          },
          {
            title: 'मॉडल डाउनलोड करें और बोलें।',
            body: 'परिचय में आपकी भाषा के लिए दिखाया गया स्पीच मॉडल डाउनलोड करें, और अगर आप चाहें, तो टेक्स्ट साफ़ करने के लिए एक चैट मॉडल भी। फिर Ctrl+Shift+Space दबाए रखें, बोलें, और छोड़ दें।',
          },
        ],
      },
      compare: {
        title: 'Dictation की तुलना।',
        note: 'हर कंपनी के अपने पेजों से, 16 नवंबर 2026 को जाँचा गया। वॉइस टाइपिंग Windows के साथ आती है, Wispr Flow, Mac और फ़ोन पर भी चलता है, और Dragon से आप कंप्यूटर को आवाज़ से कंट्रोल भी कर सकते हैं।',
        columns: ['Dictation', 'Windows वॉइस टाइपिंग', 'Wispr Flow', 'Dragon Professional'],
        rows: [
          {
            label: 'बोली टेक्स्ट में कहाँ बदलती है',
            cells: [
              'आपके डिवाइस पर',
              'Microsoft की ऑनलाइन सेवा पर',
              'Wispr के क्लाउड में',
              'कंप्यूटर पर',
            ],
          },
          {
            label: 'इंटरनेट कनेक्शन के बिना',
            cells: [
              'काम करता है',
              'काम नहीं करती',
              'काम नहीं करता',
              'एक्टिवेशन के बाद काम करता है',
            ],
          },
          {
            label: 'सिस्टम',
            cells: ['Windows और Linux', 'Windows', 'Mac, Windows, iPhone और Android', 'Windows'],
          },
          {
            label: 'क़ीमत',
            cells: [
              'मुफ़्त',
              'Windows में शामिल',
              'हफ़्ते की शब्द सीमा के साथ मुफ़्त, या 15 USD प्रति माह',
              'पेड लाइसेंस',
            ],
          },
          {
            label: 'वॉइस कमांड',
            cells: [
              'नहीं',
              'एडिटिंग, जैसे “delete that”',
              'Pro में चुने गए टेक्स्ट को दोबारा लिखना',
              'किसी भी प्रोग्राम के लिए कमांड और मैक्रो',
            ],
          },
        ],
        sources: [
          {
            label: 'Microsoft: PC पर टाइप करने के बजाय वॉइस टाइपिंग',
            url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f',
          },
          { label: 'Wispr Flow: क़ीमत', url: 'https://wisprflow.ai/pricing' },
          { label: 'Wispr Flow: डेटा कंट्रोल', url: 'https://wisprflow.ai/data-controls' },
          {
            label: 'Wispr Flow: Command Mode कैसे इस्तेमाल करें',
            url: 'https://docs.wisprflow.ai/articles/4816967992-how-to-use-command-mode',
          },
          {
            label: 'Nuance: Dragon Professional',
            url: 'https://dragon.nuance.com/en-us/dragon-professional',
          },
          {
            label: 'Nuance: Dragon Professional v16 डेटा शीट',
            url: 'https://dragon.nuance.com/shared/data-sheets/ds-dragon-professional-v16-en-us.pdf',
          },
        ],
      },
      faqNote: 'वॉइस टाइपिंग के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या Windows के लिए कोई मुफ़्त वॉइस टाइपिंग सॉफ़्टवेयर है?',
          answer:
            'हाँ। Dictation मुफ़्त है, और Hearthscale भी, बिना अकाउंट के। दोनों 64-बिट Windows 10 और 11 और Linux पर काम करते हैं।',
        },
        {
          question: 'क्या Windows 11 पर स्पीच टू टेक्स्ट ऑफ़लाइन काम करता है?',
          answer:
            'Dictation के साथ, हाँ: स्पीच मॉडल डाउनलोड हो जाने के बाद आप इंटरनेट कनेक्शन बंद कर सकते हैं। Windows की+H से शुरू होने वाली Windows वॉइस टाइपिंग के लिए कनेक्शन चाहिए, क्योंकि वह Microsoft की ऑनलाइन स्पीच रिकग्निशन इस्तेमाल करती है।',
        },
        {
          question: 'कंप्यूटर पर बोलकर टाइप कैसे करें?',
          answer:
            'जहाँ भी आप टाइप कर सकते हैं, वर्ड प्रोसेसर से लेकर ब्राउज़र या टर्मिनल तक, वहाँ Ctrl+Shift+Space दबाए रखें, फिर बोलें और छोड़ दें। पासवर्ड फ़ील्ड कभी नहीं पढ़ा जाता, और उसमें बोले गए शब्द History में नहीं जाते।',
        },
        {
          question: 'किन भाषाओं में बोलकर टाइप किया जा सकता है?',
          answer:
            'उन भाषाओं में जो आपके चुने स्पीच मॉडल में हैं। Settings → Apps → Dictation में Models के नीचे अपनी भाषाएँ चुनें, और सूची में उनके मॉडल दिखते हैं। Hearthscale ऐप ख़ुद अंग्रेज़ी में है।',
        },
        {
          question: 'क्या स्पीच टू टेक्स्ट के लिए ग्राफ़िक्स कार्ड चाहिए?',
          answer:
            'नहीं। Hearthscale Server, Whisper मॉडल प्रोसेसर पर चलाता है। ग्राफ़िक्स कार्ड से चैट मॉडल वाला क्लीन अप तेज़ होता है।',
        },
        {
          question: 'क्या Wayland पर वॉइस टाइपिंग काम करती है?',
          answer:
            'हाँ। X11 और Wayland पर की-कॉम्बिनेशन एक जैसा काम करता है। Wayland पर यह पता नहीं चलता कि सामने कौन-सा प्रोग्राम है, इसलिए टेक्स्ट उस प्रोग्राम के हिसाब से स्टाइल नहीं किया जाता।',
        },
        {
          question: 'मेरी वॉइस टाइपिंग की हिस्ट्री कहाँ रखी जाती है?',
          answer:
            'आपके डिवाइस पर। History हर डिक्टेशन को रखती है, ताकि आप उसे फिर से कॉपी कर सकें, और यह Settings या ट्रे आइकन से खुलती है। Keep history बंद करें, और हिस्ट्री डिलीट हो जाती है।',
        },
        {
          question: 'क्या Mac वर्शन है?',
          answer: 'अभी नहीं। Hearthscale, 64-बिट Windows 10 और 11 और Linux के लिए उपलब्ध है।',
        },
      ],
    },
    meetingNotes: {
      h1: 'AI मीटिंग नोट्स, कॉल में बिना किसी बॉट के।',
      lead: [
        'लोग जैसे-जैसे बोलते हैं, हर शब्द, और मीटिंग ख़त्म होने पर साफ़-सुथरे नोट्स।',
        'आपके अपने डिवाइस पर, Windows और Linux के लिए। मुफ़्त, बिना अकाउंट।',
      ],
      points: [
        {
          title: 'बिना बॉट वाला AI नोट टेकर।',
          body: 'कॉल के दोनों पक्ष आपके माइक्रोफ़ोन और आपके डिवाइस पर बजने वाली आवाज़ से सुने जाते हैं। मीटिंग में कुछ भी नहीं जुड़ता, इसलिए कोई भी कॉल प्रोग्राम काम करता है, और कमरे में होने वाली मीटिंग भी। जब कोई कॉल प्रोग्राम आपका माइक्रोफ़ोन इस्तेमाल करना शुरू करता है, तो आपसे पूछा जाता है कि नोट्स लेने हैं या नहीं।',
        },
        {
          title: 'आपकी मीटिंग के हिसाब से नोट्स।',
          body: 'लोग जब बोल रहे हों, तब My notes में छोटे-छोटे पॉइंट लिखें, फिर Stop चुनें। आपके पॉइंट और ट्रांसक्रिप्ट, मीटिंग के प्रकार के सेक्शन में नोट्स बन जाते हैं, जैसे वन-ऑन-वन या सेल्स कॉल। आपके अपने शब्द वैसे ही रहते हैं जैसे आपने लिखे थे, और जोड़ी गई हर लाइन के बाद का समय ट्रांसक्रिप्ट का वही पल खोलता है।',
        },
        {
          title: 'नामों के साथ लाइव ट्रांसक्रिप्ट।',
          body: 'लोग जैसे-जैसे बोलते हैं, हर लाइन दिखती जाती है, साथ में यह भी कि किसने और कब कहा। किसी बोलने वाले का नाम एक बार रखें, और उसकी हर लाइन पर वह नाम आ जाता है। आवाज़ों को अलग-अलग पहचानने के लिए एक स्पीकर मॉडल चाहिए, जिसे डायराइज़ेशन मॉडल कहते हैं, और यह वैकल्पिक है।',
        },
        {
          title: 'एक मीटिंग के बारे में पूछें, या सभी के बारे में।',
          body: 'Ask एक मीटिंग के बारे में सवालों के जवाब देता है, या स्टार्ट पेज से हर मीटिंग के बारे में। जो अनुरोध आप अक्सर करते हैं, जैसे फ़ॉलो-अप मेल या अगले कदम, उन्हें सेव करें, और किसी एक को इस्तेमाल करने के लिए / टाइप करें। Search, मीटिंग को उनके टाइटल, नोट्स या ट्रांसक्रिप्ट से ढूँढता है।',
        },
        {
          title: 'मीटिंग की रिकॉर्डिंग ट्रांसक्राइब करें।',
          body: 'पहले से कोई रिकॉर्डिंग है? Transcribe a recording चुनें और ऑडियो फ़ाइल चुनें। यह किसी भी दूसरी मीटिंग की तरह एक मीटिंग बन जाती है, ट्रांसक्रिप्ट और नोट्स के साथ।',
        },
        {
          title: 'लोकल, ऑफ़लाइन मीटिंग ट्रांसक्रिप्शन।',
          body: 'ट्रांसक्रिप्शन और चैट मॉडल आपके डिवाइस पर हों, तो ट्रांसक्रिप्ट और नोट्स के लिए इंटरनेट कनेक्शन नहीं चाहिए। आवाज़ सेव नहीं की जाती: हर मीटिंग आपके डिवाइस पर टेक्स्ट फ़ाइलों (Markdown) का एक फ़ोल्डर है। जब तक आप कोई क्लाउड मॉडल नहीं चुनते, कुछ भी डिवाइस से बाहर नहीं जाता।',
        },
      ],
      steps: {
        title: 'तीन चरणों में अपने पहले नोट्स।',
        items: [
          {
            title: 'Hearthscale पाएँ।',
            body: 'Hearthscale, Windows 10 और 11 और Linux के लिए मुफ़्त है, बिना अकाउंट के। Hearthscale Server, जो इसके साथ इंस्टॉल होता है, मॉडल चलाता है।',
          },
          {
            title: 'Meeting notes जोड़ें।',
            body: 'Marketplace से Meeting notes इंस्टॉल करें। परिचय में आपके डिवाइस के लिए सुझाए गए एक ट्रांसक्रिप्शन मॉडल और एक चैट मॉडल दिखते हैं: दोनों डाउनलोड करें।',
          },
          {
            title: 'मीटिंग रिकॉर्ड करें।',
            body: 'ऐप आइकन वाली पट्टी से Meeting notes खोलें और Record चुनें। मीटिंग ख़त्म होने पर Stop चुनें, और आपके नोट्स आ जाते हैं।',
          },
        ],
      },
      compare: {
        title: 'Meeting notes की तुलना।',
        note: 'हर कंपनी के अपने पेजों से, 16 नवंबर 2026 को जाँचा गया। Otter, Granola और Fireflies, Mac और फ़ोन पर भी चलते हैं, और इनसे टीम नोट्स शेयर कर सकती है।',
        columns: ['Meeting notes', 'Otter', 'Granola', 'Fireflies'],
        rows: [
          {
            label: 'कॉल में बॉट के बिना रिकॉर्डिंग',
            cells: ['हाँ', 'हाँ, डेस्कटॉप ऐप में', 'हाँ', 'हाँ, डेस्कटॉप ऐप में'],
          },
          {
            label: 'बोली टेक्स्ट में कहाँ बदलती है',
            cells: ['आपके डिवाइस पर', 'क्लाउड में', 'क्लाउड में', 'क्लाउड में'],
          },
          {
            label: 'इंटरनेट कनेक्शन के बिना',
            cells: [
              'काम करता है',
              'रिकॉर्ड करता है, और ऑनलाइन होने पर ट्रांसक्राइब करता है',
              'ट्रांसक्रिप्शन के लिए कनेक्शन चाहिए',
              'ट्रांसक्रिप्शन के लिए कनेक्शन चाहिए',
            ],
          },
          {
            label: 'सिस्टम',
            cells: [
              'Windows और Linux',
              'Mac, Windows, iPhone, Android और Chrome',
              'Mac, Windows, iPhone और Android',
              'Mac, Windows, iPhone, Android और Chrome',
            ],
          },
          {
            label: 'मुफ़्त प्लान',
            cells: [
              'मुफ़्त, मिनटों की कोई सीमा नहीं',
              'हर महीने 300 मिनट, हर मीटिंग 30 मिनट',
              '30 दिन से पुराने नोट्स के लिए पेड प्लान चाहिए',
              'सीमित AI समरी, 400 मिनट का स्टोरेज',
            ],
          },
          { label: 'अकाउंट', cells: ['ज़रूरी नहीं', 'ज़रूरी', 'ज़रूरी', 'ज़रूरी'] },
        ],
        sources: [
          { label: 'Otter: क़ीमत', url: 'https://otter.ai/pricing' },
          { label: 'Otter: होम पेज', url: 'https://otter.ai/' },
          { label: 'Otter: डेस्कटॉप ऐप', url: 'https://otter.ai/integrations/desktop' },
          {
            label: 'Otter Help: Otter से ऑफ़लाइन रिकॉर्ड करें',
            url: 'https://help.otter.ai/hc/en-us/articles/44008744581271-Record-with-Otter-offline-or-without-an-internet-connection',
          },
          { label: 'Granola: होम पेज', url: 'https://www.granola.ai/' },
          { label: 'Granola: क़ीमत', url: 'https://www.granola.ai/pricing' },
          { label: 'Granola: सुरक्षा', url: 'https://www.granola.ai/security' },
          { label: 'Fireflies: क़ीमत', url: 'https://fireflies.ai/pricing' },
          { label: 'Fireflies: डेस्कटॉप ऐप', url: 'https://fireflies.ai/desktop' },
          {
            label: 'Fireflies: डेस्कटॉप ऐप का लॉन्च',
            url: 'https://fireflies.ai/blog/fireflies-launches-live-assist-and-desktop-app',
          },
          {
            label: 'Fireflies Guide: मोबाइल ऐप में फ़ाइलें अपलोड करें',
            url: 'https://guide.fireflies.ai/articles/1360888790-how-to-upload-unprocessed-files-in-the-fireflies-mobile-app',
          },
        ],
      },
      faqNote: 'AI मीटिंग नोट्स के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या मेरी मीटिंग में कोई बॉट जुड़ता है?',
          answer:
            'नहीं। कॉल में कुछ भी नहीं जुड़ता, इसलिए दूसरे लोगों को न कोई बॉट दिखता है, न कोई अतिरिक्त प्रतिभागी। मीटिंग आपका अपना डिवाइस रिकॉर्ड करता है।',
        },
        {
          question: 'क्या यह Zoom, Microsoft Teams और Google Meet के साथ काम करता है?',
          answer:
            'हाँ, और किसी भी दूसरे कॉल प्रोग्राम के साथ भी, चाहे वह ब्राउज़र में हो या ऐप के रूप में। आवाज़ आपके अपने डिवाइस से ली जाती है, कॉल सेवा से नहीं।',
        },
        {
          question: 'क्या मीटिंग रिकॉर्ड करने के लिए सहमति चाहिए?',
          answer:
            'हमेशा पूछें। सबको बताएँ कि आप रिकॉर्डिंग से नोट्स ले रहे हैं, और Record चुनने से पहले उनकी सहमति लें। कॉल में कोई बॉट नहीं जुड़ता, इसलिए दूसरे लोगों को रिकॉर्डिंग का कोई संकेत नहीं दिखता। रिकॉर्डिंग के नियम हर देश में अलग होते हैं।',
        },
        {
          question: 'क्या इसे मरीज़ों या क्लाइंट्स के साथ मीटिंग के लिए इस्तेमाल किया जा सकता है?',
          answer:
            'मॉडल आपके डिवाइस पर हों, तो आवाज़, ट्रांसक्रिप्ट और नोट्स उसी पर रहते हैं, और आवाज़ सेव नहीं की जाती। अगर मॉडल आपके किसी दूसरे डिवाइस पर है, तो उस मॉडल को जो चाहिए, वह एन्क्रिप्टेड कनेक्शन से वहाँ जाता है। क्लाउड मॉडल के साथ यह प्रोवाइडर के पास जाता है। इस्तेमाल से जुड़े डेटा में आपकी बातचीत या फ़ाइलें कभी नहीं होतीं, और आप इसे Settings → Privacy में बंद कर सकते हैं।',
        },
        {
          question: 'क्या कोई मुफ़्त AI नोट टेकर है, जिसमें कोई सीमा न हो?',
          answer:
            'Meeting notes मुफ़्त है और इसके लिए अकाउंट की ज़रूरत नहीं है। न मिनट गिनने पड़ते हैं, न मीटिंग की कोई सीमा है, क्योंकि सारा काम आपके अपने डिवाइस पर होता है।',
        },
        {
          question: 'यह किन भाषाओं को ट्रांसक्राइब कर सकता है?',
          answer:
            'उन्हीं भाषाओं को जो आपके चुने ट्रांसक्रिप्शन मॉडल में हैं। Settings → Apps → Meeting notes में Models के नीचे अपनी भाषाएँ चुनें, फिर उनके लिए एक मॉडल। Hearthscale के अपने मेन्यू अंग्रेज़ी में हैं।',
        },
        {
          question: 'इसे चलाने के लिए क्या चाहिए?',
          answer:
            '64-बिट कंप्यूटर पर Windows 10 या 11, या Linux। परिचय में आपके डिवाइस के लिए सुझाए गए मॉडल दिखते हैं। लगभग 4 अरब पैरामीटर से छोटे चैट मॉडल से बने नोट्स अक्सर ट्रांसक्रिप्ट को ही दोहराते हैं (पैरामीटर से मॉडल का आकार मापा जाता है), इसलिए अगर आपका डिवाइस बड़ा मॉडल चला सकता है, तो वही चुनें।',
        },
        {
          question: 'क्या Mac के लिए कोई वर्शन है?',
          answer: 'अभी नहीं। Hearthscale और Meeting notes, Windows 10 और 11 और Linux पर चलते हैं।',
        },
      ],
    },
    imageGenerator: {
      h1: 'लोकल AI से तस्वीरें बनाएँ और एडिट करें।',
      lead: [
        'आप जो देखना चाहते हैं, वह लिखें, और तस्वीर आपके अपने कंप्यूटर पर बनती है।',
        'Windows और Linux के लिए मुफ़्त, न क्रेडिट, न अकाउंट।',
      ],
      points: [
        {
          title: 'कुछ शब्दों से तस्वीरें।',
          body: 'तस्वीर का वर्णन करें और Make चुनें। शेप और साइज़ चुनें, और चाहें तो Photo, Watercolour या Pixel art जैसी कोई स्टाइल जोड़ें। फिर किसी तस्वीर में थोड़ा या ज़्यादा बदलाव करें, या उस जैसी और तस्वीरें बनाएँ।',
        },
        {
          title: 'शब्दों से अपनी फ़ोटो एडिट करें।',
          body: 'अपनी कोई फ़ोटो या अपनी बनाई तस्वीर खोलें, और बताएँ कि क्या बदलना है, जैसे मौसम या रोशनी। किसी एक हिस्से को बदलने के लिए उसे ब्रश या बॉक्स से मार्क करें और बताएँ कि वहाँ क्या आना चाहिए; मार्क के बाहर सब कुछ पहले जैसा रहता है। एडिटिंग के लिए बने मॉडल, जैसे Qwen-Image-Edit या FLUX.1 Kontext, के साथ एक क्लिक में सारा टेक्स्ट या बैकग्राउंड हट जाता है। आप तस्वीर को उसके किनारों से आगे भी बढ़ा सकते हैं, या उसकी एक बड़ी और ज़्यादा शार्प कॉपी बना सकते हैं।',
        },
        {
          title: 'Stable Diffusion और FLUX को लोकल रूप से चलाएँ।',
          body: 'Hearthscale Server, Stable Diffusion, FLUX, Qwen-Image और Z-Image समेत कई इमेज मॉडल परिवार चलाता है, और इनमें FLUX.3 Image Klein और Qwen-Image 2.1 जैसे मॉडल शामिल हैं। प्रॉम्प्ट के नीचे पिकर में मॉडल चुनें, या Server से Hugging Face पर खोजें, जो वह साइट है जहाँ ओपन मॉडल शेयर किए जाते हैं। एक ही शब्दों पर दो से चार मॉडल की अगल-बगल तुलना करें, और जो पसंद आए, उसे चुनें।',
        },
        {
          title: 'ऑफ़लाइन AI इमेज जनरेटर।',
          body: 'पहले डाउनलोड के बाद Image studio को इंटरनेट कनेक्शन की ज़रूरत नहीं होती। आपके शब्द और तस्वीरें सिर्फ़ आपके अपने Hearthscale Server तक जाती हैं, किसी क्लाउड सेवा को कभी नहीं, और तस्वीरें Image studio के अपने फ़ोल्डर में रहती हैं।',
        },
        {
          title: 'देखें कि आपका कंप्यूटर क्या चला सकता है।',
          body: 'आपके कंप्यूटर के लिए बहुत बड़ा मॉडल कभी सुझाया नहीं जाता। Server में कोई फ़ाइल डाउनलोड करने से पहले उसके नीचे का निशान दिखाता है कि आपका ग्राफ़िक्स कार्ड पूरा मॉडल रख सकता है या उसका एक हिस्सा, या फ़ाइल शायद आपके कंप्यूटर के लिए बहुत बड़ी है।',
        },
        {
          title: 'किसी दूसरे कंप्यूटर का ग्राफ़िक्स कार्ड इस्तेमाल करें।',
          body: 'तस्वीरें इसी कंप्यूटर पर बनती हैं, या उस Hearthscale Server पर जिसे आपने इससे पेयर किया है। लैपटॉप को अपने डेस्कटॉप के Server से पेयर करें, और डेस्कटॉप के ग्राफ़िक्स कार्ड से लैपटॉप पर तस्वीरें बनाएँ। दोनों के बीच का कनेक्शन एंड-टू-एंड एन्क्रिप्टेड होता है।',
        },
      ],
      steps: {
        title: 'तीन चरणों में अपनी पहली तस्वीर।',
        items: [
          {
            title: 'Hearthscale इंस्टॉल करें।',
            body: 'Windows 10 या 11, या 64-बिट Linux के लिए Hearthscale डाउनलोड करें और उसे खोलें। Hearthscale Server इसके साथ आता है और इमेज मॉडल चलाने वाले प्रोग्राम इंस्टॉल करता है, इसलिए कोई सेटअप नहीं करना पड़ता। पहली बार शुरू करने के लिए इंटरनेट कनेक्शन चाहिए।',
          },
          {
            title: 'Image studio इंस्टॉल करें।',
            body: 'Marketplace में Image studio खोलें और Install चुनें। Image studio मुफ़्त है और इसके लिए अकाउंट की ज़रूरत नहीं है।',
          },
          {
            title: 'मॉडल डाउनलोड करें और Make चुनें।',
            body: 'पहली बार Image studio खोलने पर आपके कंप्यूटर के लिए सुझाया गया इमेज मॉडल डाउनलोड करें। फिर लिखें कि आप क्या देखना चाहते हैं, और Make चुनें।',
          },
        ],
      },
      faqNote: 'लोकल AI से तस्वीरें बनाने के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या यह AI इमेज जनरेटर मुफ़्त है?',
          answer:
            'हाँ। Hearthscale और Image studio मुफ़्त हैं और इनके लिए अकाउंट की ज़रूरत नहीं है। तस्वीरें आपके अपने कंप्यूटर पर बनती हैं, इसलिए न कोई क्रेडिट ख़रीदना पड़ता है, न तस्वीरों की संख्या की कोई सीमा है।',
        },
        {
          question: 'क्या AI से ऑफ़लाइन फ़ोटो बनाई जा सकती है?',
          answer:
            'हाँ। इंटरनेट कनेक्शन सिर्फ़ Hearthscale और Image studio इंस्टॉल करने और मॉडल डाउनलोड करने के लिए चाहिए। फिर कनेक्शन बंद कर दें: तस्वीरें बनाना और एडिट करना चलता रहता है।',
        },
        {
          question: 'क्या ग्राफ़िक्स कार्ड (GPU) चाहिए?',
          answer:
            'नहीं, पर उसके साथ तस्वीरें जल्दी बनती हैं। ग्राफ़िक्स कार्ड के बिना तस्वीरें प्रोसेसर पर बनती हैं। NVIDIA ग्राफ़िक्स कार्ड वाले Windows कंप्यूटर पर Server बैकग्राउंड में उस कार्ड के लिए एक तेज़ बिल्ड इंस्टॉल करता है।',
        },
        {
          question: 'कौन-से इमेज मॉडल इस्तेमाल किए जा सकते हैं?',
          answer:
            'Stable Diffusion 1.x, 2.x, XL और 3, FLUX.1, FLUX.1 Kontext और FLUX.2, Qwen-Image और Qwen-Image-Edit, Z-Image Turbo, और stable-diffusion.cpp के दूसरे मॉडल परिवार। stable-diffusion.cpp, Hearthscale Server में इमेज मॉडल चलाने वाला प्रोग्राम है। हर मॉडल को जिन अतिरिक्त फ़ाइलों की ज़रूरत होती है, जैसे टेक्स्ट एनकोडर, Server उन्हें ढूँढकर मॉडल के साथ डाउनलोड करता है।',
        },
        {
          question: 'Windows पर Stable Diffusion को लोकल रूप से कैसे चलाएँ?',
          answer:
            'Hearthscale और Image studio इंस्टॉल करें। फिर Image studio के मॉडल पिकर में Get more models चुनें, और Server में Hugging Face से कोई Stable Diffusion मॉडल डाउनलोड करें। Hearthscale Server उसे चलाने वाला प्रोग्राम इंस्टॉल करता है, इसलिए न हाथ से कुछ इंस्टॉल करना पड़ता है, न कोई नोड ग्राफ़ बनाना पड़ता है। मॉडल की .safetensors या GGUF फ़ाइल चुनें, क्योंकि .ckpt फ़ाइल पढ़ी नहीं जा सकती।',
        },
        {
          question: 'क्या तस्वीरें व्यावसायिक रूप से इस्तेमाल की जा सकती हैं?',
          answer:
            'यह उस मॉडल के लाइसेंस पर निर्भर करता है जिससे आपने तस्वीर बनाई है। कुछ लाइसेंस व्यावसायिक इस्तेमाल की अनुमति देते हैं और कुछ उसे सीमित करते हैं। जहाँ किसी मॉडल का लाइसेंस व्यावसायिक इस्तेमाल को सीमित करता है, वहाँ मॉडल पिकर में एक नोट उस लाइसेंस का नाम बताता है। कोई तस्वीर बेचने या पब्लिश करने से पहले मॉडल के Hugging Face पेज पर उसका लाइसेंस पढ़ें।',
        },
        {
          question: 'क्या यह Linux या Mac पर काम करता है?',
          answer:
            'Linux पर, हाँ। Mac पर अभी नहीं। Hearthscale, Windows 10 और 11 और 64-बिट Linux पर चलता है, और Image studio दोनों पर काम करता है, सिवाय Windows on Arm बिल्ड के, जिसमें इमेज, म्यूज़िक और वीडियो बंद हैं।',
        },
      ],
    },
    musicGenerator: {
      h1: 'AI से गाना बनाएँ, अपने ही कंप्यूटर पर।',
      lead: [
        'कुछ शब्दों में गाने का वर्णन करें, फिर Music studio में ट्रैक पर उसे आकार दें।',
        'मुफ़्त और ऑफ़लाइन, बिना अकाउंट के।',
      ],
      points: [
        {
          title: 'गाना बनाने वाला मुफ़्त AI।',
          body: 'गाने का वर्णन करें, स्टाइल चुनें और Make चुनें। हर नया पीस चार टेक तक में आ सकता है: हर टेक सुनें और जो पसंद आए, उसे रखें। वोकल वाले गाने के लिए सेक्शन के हिसाब से बोल लिखें, या अपने चैट मॉडल से ड्राफ़्ट पाने के लिए Write lyrics चुनें।',
        },
        {
          title: 'गाने का कोई भी हिस्सा बदलें।',
          body: 'किसी क्लिप की स्टाइल बदलें, उसके कुछ बार दोबारा बनाएँ, उसे लंबा करें या कोई इंस्ट्रूमेंट जोड़ें। हर म्यूज़िक मॉडल अलग-अलग काम कर सकता है, और सिर्फ़ वही विकल्प दिखते हैं जो चुना गया मॉडल कर सकता है। चैट मॉडल के साथ आप टाइमलाइन के बगल में यह भी लिख सकते हैं कि क्या बदलना है, और हर बदलाव को एक ही कदम में वापस ले सकते हैं।',
        },
        {
          title: 'ट्रैक पर मिक्स करें।',
          body: 'क्लिप को खिसकाएँ, लूप करें, ट्रिम करें, काटें और फ़ेड करें, और हर ट्रैक का वॉल्यूम और पैन सेट करें। कोई रिकॉर्डिंग इंपोर्ट करें, या काउंट-इन के साथ अपने माइक्रोफ़ोन से रिकॉर्ड करें। किसी क्लिप को स्निपेट के रूप में सेव करें और उसे किसी दूसरे गाने में उसी गाने के टेम्पो और स्केल में डालें। गाने को WAV फ़ाइल के रूप में एक्सपोर्ट करें, या हर ट्रैक को अलग फ़ाइल के रूप में।',
        },
        {
          title: 'गाने को स्टेम में अलग करें।',
          body: 'WAV, MP3, FLAC, OGG या M4A फ़ाइल को Music studio पर छोड़ें, क्लिप का मेन्यू खोलें और Split into stems चुनें। वोकल, ड्रम, बेस और बाक़ी हिस्से अपने-अपने ट्रैक पर चले जाते हैं, ताकि आप वोकल म्यूट कर सकें या उन्हें अलग से एक्सपोर्ट कर सकें। गाना आपके कंप्यूटर पर, बिना मिनट की सीमा के, उस सेपरेशन मॉडल से अलग किया जाता है जिसे आप Settings → Apps में Music studio के पेज पर चुनते हैं, जैसे HTDemucs।',
        },
        {
          title: 'ACE-Step 1.5 और दूसरे म्यूज़िक मॉडल चलाएँ।',
          body: 'ACE-Step 1.5, Stable Audio 3 और MiniMax Music 3 जैसे मॉडल से गाने बनाएँ। Make के बगल वाले पिकर में देखें कि हर मॉडल को कितनी मेमोरी चाहिए, और जो मॉडल अभी आपके कंप्यूटर पर नहीं है, उसे डाउनलोड करें।',
        },
        {
          title: 'लोकल AI म्यूज़िक जनरेटर।',
          body: 'गाने म्यूज़िक मॉडल से आपके अपने कंप्यूटर पर बनते हैं, या उस Hearthscale Server पर जिसे आपने इससे पेयर किया है, किसी क्लाउड सेवा में कभी नहीं। आपके गाने, वर्शन और स्निपेट आपके कंप्यूटर पर Music studio के डेटाबेस में रहते हैं।',
        },
      ],
      steps: {
        title: 'शुरुआत से पूरे गाने तक।',
        items: [
          {
            title: 'Hearthscale इंस्टॉल करें।',
            body: 'Hearthscale डाउनलोड करें और उसे अपने Windows या Linux कंप्यूटर पर इंस्टॉल करें। म्यूज़िक मॉडल चलाने वाला Hearthscale Server इसके साथ आता है।',
          },
          {
            title: 'Music studio इंस्टॉल करें।',
            body: 'Marketplace में Music studio ढूँढें और Install चुनें। जब यह खुले, तो आपके कंप्यूटर के लिए सुझाए गए म्यूज़िक मॉडल वाले कार्ड पर Download चुनें।',
          },
          {
            title: 'गाने का वर्णन करें और Make चुनें।',
            body: 'कुछ शब्द लिखें, जैसे “warm lo-fi beat with soft piano and rain”, स्टाइल चुनें और Make चुनें। जो टेक पसंद आए, उसे रखें, फिर गाना मिक्स करें और एक्सपोर्ट करें।',
          },
        ],
      },
      compare: {
        title: 'Music studio और Suno की तुलना।',
        note: 'Suno एक ऑनलाइन सेवा है, जो ब्राउज़र में, Mac पर भी, और iPhone और Android ऐप में काम करती है। Music studio के साथ गाने आपके अपने कंप्यूटर पर बनते हैं। Suno से जुड़ी जानकारी 16 नवंबर 2026 को suno.com से ली गई है।',
        columns: ['Music studio', 'Suno Free', 'Suno Pro'],
        rows: [
          { label: 'क़ीमत', cells: ['मुफ़्त', 'मुफ़्त', '10 USD प्रति माह, या 96 USD प्रति वर्ष'] },
          { label: 'गाने', cells: ['न क्रेडिट, न कोई सीमा', 'रोज़ 10 तक', 'हर महीने 500'] },
          {
            label: 'गाने कहाँ बनते हैं',
            cells: ['आपके कंप्यूटर पर', 'Suno की ऑनलाइन सेवा में', 'Suno की ऑनलाइन सेवा में'],
          },
          { label: 'ऑफ़लाइन काम करता है', cells: ['हाँ', 'नहीं', 'नहीं'] },
          {
            label: 'कहाँ इस्तेमाल करें',
            cells: [
              'Windows और Linux',
              'ब्राउज़र, iPhone और Android',
              'ब्राउज़र, iPhone और Android',
            ],
          },
          {
            label: 'व्यावसायिक इस्तेमाल',
            cells: ['मॉडल के लाइसेंस पर निर्भर', 'नहीं', 'हाँ, डाउनलोड किए गए गानों के लिए'],
          },
          { label: 'स्टेम सेपरेशन', cells: ['हाँ', 'नहीं', 'हाँ'] },
        ],
        sources: [
          { label: 'Suno: क़ीमत', url: 'https://suno.com/pricing' },
          { label: 'Suno: होम पेज और सवाल', url: 'https://suno.com/' },
          { label: 'Suno: सेवा की शर्तें', url: 'https://suno.com/terms' },
        ],
      },
      faqNote: 'लोकल AI से म्यूज़िक बनाने के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या यह AI म्यूज़िक जनरेटर मुफ़्त है?',
          answer:
            'हाँ। Hearthscale और Music studio के लिए कोई पैसा नहीं लगता और अकाउंट की ज़रूरत नहीं है। कोई क्रेडिट नहीं ख़रीदना पड़ता: आप कितने गाने बनाते हैं, इसकी सीमा सिर्फ़ उस समय से तय होती है जो आपका कंप्यूटर लेता है।',
        },
        {
          question: 'क्या AI से ऑफ़लाइन म्यूज़िक बनाया जा सकता है?',
          answer:
            'हाँ। Hearthscale, Music studio और आपके मॉडल डाउनलोड हो जाने के बाद आप बिना इंटरनेट कनेक्शन के गाने बना, बदल, अलग और मिक्स कर सकते हैं।',
        },
        {
          question: 'क्या इससे वोकल वाले गाने बन सकते हैं?',
          answer:
            'हाँ, गायन के लिए बने मॉडल से, जिसे कुछ कंप्यूटरों में मौजूद मेमोरी से ज़्यादा मेमोरी चाहिए। बिना वोकल वाले म्यूज़िक के लिए Instrumental चालू करें।',
        },
        {
          question: 'क्या गाने व्यावसायिक रूप से इस्तेमाल किए जा सकते हैं?',
          answer:
            'सिर्फ़ उतना, जितना म्यूज़िक मॉडल का लाइसेंस अनुमति देता है। हर मॉडल का लाइसेंस अलग होता है, और जिन मॉडल का लाइसेंस व्यावसायिक इस्तेमाल को सीमित करता है, उन पर मॉडल पिकर में निशान होता है। कोई गाना पब्लिश करने या बेचने से पहले मॉडल के Hugging Face पेज पर उसका लाइसेंस पढ़ें।',
        },
        {
          question: 'क्या Suno का कोई मुफ़्त, ओपन-सोर्स विकल्प है?',
          answer:
            'Music studio मुफ़्त है, और ऐप का कोड MIT लाइसेंस के तहत ओपन सोर्स है। गाने आपके डाउनलोड किए म्यूज़िक मॉडल से बनते हैं, जैसे ACE-Step 1.5, किसी ऑनलाइन सेवा में नहीं, बल्कि आपके अपने कंप्यूटर पर। इस पेज की तुलना दिखाती है कि Music studio और Suno में क्या फ़र्क़ है।',
        },
        {
          question: 'क्या इसे मुफ़्त वोकल रिमूवर की तरह इस्तेमाल किया जा सकता है?',
          answer:
            'हाँ। गाने को स्टेम में अलग करें, फिर सिर्फ़ वोकल एक्सपोर्ट करें, या उन्हें म्यूट करके बाक़ी म्यूज़िक के साथ अभ्यास करें। Music studio मुफ़्त है, और हर स्प्लिट भी, मिनट या गानों की कोई सीमा नहीं।',
        },
        {
          question: 'क्या म्यूज़िक बनाने के लिए ग्राफ़िक्स कार्ड चाहिए?',
          answer:
            'नहीं, पर उसके साथ गाने जल्दी बनते हैं। Hearthscale Server, ACE-Step और Stable Audio 3 को audio.cpp से चलाता है। audio.cpp म्यूज़िक मॉडल के लिए एक प्रोग्राम है, जिसके बिल्ड ग्राफ़िक्स कार्ड के लिए भी हैं और सिर्फ़ प्रोसेसर के लिए भी।',
        },
        {
          question: 'क्या Music studio, Mac के लिए उपलब्ध है?',
          answer:
            'अभी नहीं। Music studio के लिए Hearthscale चाहिए, जो Windows 10 और 11 और 64-बिट Linux पर चलता है। Windows on Arm बिल्ड में म्यूज़िक बंद है।',
        },
      ],
    },
    files: {
      h1: 'अपने दस्तावेज़ों से चैट करें, अपने ही डिवाइस पर।',
      lead: [
        'पूछें कि आपकी PDF, Word फ़ाइलों और स्प्रेडशीट में क्या लिखा है, और हर जवाब के पीछे का पेज देखें।',
        'मुफ़्त, प्राइवेट, और मॉडल डाउनलोड हो जाने के बाद ऑफ़लाइन।',
      ],
      points: [
        {
          title: 'अपने शब्दों में पूछें।',
          body: 'File search में, जो Hearthscale में बना AI सर्च है, एक फ़ोल्डर जोड़ें, फिर Hearthscale के मुफ़्त असिस्टेंट Ash से पूछें। Ash आपकी फ़ाइलों को उनके शब्दों और उनके मतलब, दोनों से खोजता है, सवाल का जवाब देने वाले हिस्से पढ़ता है, और फ़ाइल और पेज का नाम बताता है। आज़माएँ: “मेरे किराए के एग्रीमेंट में पालतू जानवरों के बारे में क्या लिखा है?”',
        },
        {
          title: 'हर जवाब के साथ उसके स्रोत।',
          body: 'हर जवाब के नीचे Sources में वे सभी फ़ाइलें होती हैं जो Ash ने पढ़ीं, और हर पेज के लिए एक चिप। किसी पेज पर क्लिक करें, और फ़ाइल बातचीत के बगल में Files ऐप में उसी पेज पर खुलती है, ताकि आप ख़ुद जवाब जाँच सकें।',
        },
        {
          title: 'PDF, Word, Excel, PowerPoint और भी बहुत कुछ।',
          body: 'Hearthscale, PDF, Word, Excel, PowerPoint और OpenDocument स्प्रेडशीट फ़ाइलों का टेक्स्ट पढ़ता है, और Markdown और CSV जैसी टेक्स्ट फ़ाइलों का भी। बिना टेक्स्ट वाले पेज, जैसे स्कैन, इस कंप्यूटर के Server का विज़न मॉडल पढ़ता है, यानी ऐसा मॉडल जो तस्वीरें पढ़ता है। फ़ोटो और दूसरी फ़ाइलें उनके नाम, फ़ोल्डर, साइज़ और तारीख़ से मिलती हैं।',
        },
        {
          title: 'एक फ़ोल्डर, या पूरा कंप्यूटर।',
          body: 'एक फ़ोल्डर जोड़ें, या इस कंप्यूटर की हर फ़िक्स्ड ड्राइव। Hearthscale सिस्टम और प्रोग्राम फ़ोल्डर, छिपी फ़ाइलें, और पासवर्ड और ब्राउज़र प्रोफ़ाइल वाले फ़ोल्डर छोड़ देता है। Ash उन जगहों में खोजता है जो आपके होम फ़ोल्डर में या आपके अटैच किए फ़ोल्डरों में हैं; किसी दूसरी ड्राइव की जगह के लिए Attach → Search in चुनें।',
        },
        {
          title: 'मतलब से खोज, बिना किसी सेटअप के।',
          body: 'एम्बेडिंग मॉडल टेक्स्ट को ऐसी संख्याओं में बदलता है जो उसके मतलब को दर्शाती हैं। इससे सर्च किसी हिस्से को उसकी बात से ढूँढ पाता है, सिर्फ़ उसके हूबहू शब्दों से नहीं। जब आप अपनी पहली जगह जोड़ते हैं, तो आपका Server एक सुझाया गया एम्बेडिंग मॉडल डाउनलोड करता है, और ग्राफ़िक्स कार्ड वाले डिवाइस पर एक रीरैंक मॉडल भी, जो सबसे अच्छे हिस्सों को सबसे ऊपर रखता है। न कोई डेटाबेस सेट अप करना पड़ता है, न कोई कोड लिखना पड़ता है।',
        },
      ],
      steps: {
        title: 'अपना पहला सवाल पूछें।',
        items: [
          {
            title: 'Hearthscale और Ash इंस्टॉल करें।',
            body: 'Windows या Linux के लिए Hearthscale डाउनलोड करें। ऐप आइकन वाली पट्टी में Marketplace से Ash इंस्टॉल करें, और मैसेज बॉक्स में एक चैट मॉडल चुनें।',
          },
          {
            title: 'File search में एक फ़ोल्डर जोड़ें।',
            body: 'Settings → File search खोलें, Add → Folder… चुनें, और फ़ोल्डर चुनें। शब्दों से खोज कुछ ही मिनटों में काम करने लगती है, और मतलब से खोज उसके बाद।',
          },
          {
            title: 'पूछें, फिर स्रोत जाँचें।',
            body: 'Ash के साथ बातचीत शुरू करें और अपना सवाल पूछें। जवाब के नीचे Sources में किसी पेज पर क्लिक करके उसे फ़ाइल में पढ़ें।',
          },
        ],
      },
      faqNote: 'अपने दस्तावेज़ों से चैट करने के बारे में अक्सर पूछे जाने वाले सवाल।',
      faq: [
        {
          question: 'क्या PDF से ऑफ़लाइन चैट की जा सकती है?',
          answer:
            'हाँ। PDF को Ash के साथ बातचीत में अटैच करें, या PDF का फ़ोल्डर File search में जोड़ें, और पूछें। लोकल मॉडल के साथ PDF आपके डिवाइस पर पेज-दर-पेज पढ़ी जाती है, और किसी भी कदम के लिए इंटरनेट कनेक्शन नहीं चाहिए।',
        },
        {
          question: 'लोकल RAG क्या है?',
          answer:
            'RAG, यानी retrieval-augmented generation, का मतलब है कि पहले आपके दस्तावेज़ों के वे हिस्से ढूँढे जाते हैं जो सवाल से मेल खाते हैं, और फिर उन्हीं से जवाब लिखा जाता है। लोकल RAG में खोज और जवाब दोनों आपके अपने डिवाइसों पर होते हैं, इसलिए दस्तावेज़ कभी किसी ऑनलाइन सेवा तक नहीं जाते। Hearthscale में File search हिस्से ढूँढता है और Ash उनसे जवाब देता है।',
        },
        {
          question: 'क्या मेरे दस्तावेज़ मेरे डिवाइस से बाहर जाते हैं?',
          answer:
            'लोकल मॉडल के साथ नहीं। आपकी फ़ाइलों का टेक्स्ट सिर्फ़ उन Server तक जाता है जो आपके मॉडल चलाते हैं, इसी डिवाइस पर या आपके किसी दूसरे डिवाइस पर, और डिवाइसों के बीच का कनेक्शन एन्क्रिप्टेड होता है। अगर आप Ash के मॉडल के रूप में कोई क्लाउड सेवा चुनते हैं, तो Ash जो हिस्से पढ़ता है, वे उस सेवा को जाते हैं।',
        },
        {
          question: 'कौन-सी फ़ाइलें नहीं पढ़ी जातीं?',
          answer:
            'फ़ोटो और बिना टेक्स्ट वाली दूसरी फ़ाइलें उनके नाम, फ़ोल्डर, साइज़ और तारीख़ से मिलती हैं, उनमें दिखने वाली चीज़ों से नहीं। जो फ़ाइलें OneDrive सिर्फ़ ऑनलाइन रखता है, वे डाउनलोड नहीं की जातीं, और 200 MiB से बड़े दस्तावेज़ और 20 MiB से बड़ी टेक्स्ट फ़ाइलें छोड़ दी जाती हैं। Settings → File search में हर वह फ़ाइल कारण के साथ दिखती है जो पूरी नहीं पढ़ी गई।',
        },
        {
          question: 'क्या Hearthscale, NotebookLM का लोकल विकल्प है?',
          answer:
            'अपनी फ़ाइलों के बारे में सवालों के लिए, हाँ। NotebookLM, जिसका नाम अब Gemini Notebook है, एक ऑनलाइन सेवा है: आप इसे ब्राउज़र या मोबाइल ऐप में, Google Account में साइन इन करके इस्तेमाल करते हैं, और मुफ़्त प्लान में एक नोटबुक में 50 स्रोत तक जोड़ सकते हैं। Hearthscale के साथ File search पूरे फ़ोल्डर वहीं पढ़ता है जहाँ वे हैं, आपके डिवाइस पर, बिना अकाउंट के। Gemini Notebook स्रोतों के साथ और भी काम करता है, जैसे ऑडियो ओवरव्यू और माइंड मैप, और Mac पर भी चलता है, जो Hearthscale अभी नहीं करता।',
        },
        {
          question: 'मेरी फ़ाइलें पढ़ने में कितना समय लगता है?',
          answer:
            'फ़ोल्डर जोड़ने के कुछ ही मिनटों में शब्दों से खोज काम करने लगती है। मतलब से खोज तैयार होने में ज़्यादा समय लगता है, और बिना ग्राफ़िक्स कार्ड वाले डिवाइस पर बड़े फ़ोल्डर के लिए घंटों लग सकते हैं। जब कोई एजेंट जवाब लिख रहा हो, और जब डिवाइस बैटरी पर चल रहा हो, तब पढ़ना रुक जाता है। Settings → File search में Status दिखाता है कि हर जगह कितनी पढ़ी जा चुकी है।',
        },
        {
          question: 'क्या सिर्फ़ एक फ़ोल्डर में खोजा जा सकता है?',
          answer:
            'हाँ। मैसेज बॉक्स में Attach → Search in चुनें, फिर वह जगह। उस बातचीत की खोज सिर्फ़ उसी जगह में होती है, जब तक आप All places नहीं चुनते।',
        },
        {
          question: 'क्या यह मुफ़्त है?',
          answer: 'हाँ। Hearthscale, File search और Ash मुफ़्त हैं, और अकाउंट की ज़रूरत नहीं है।',
        },
      ],
    },
  },
};

export default messages;
