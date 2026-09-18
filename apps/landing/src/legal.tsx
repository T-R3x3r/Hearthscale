/**
 * The two legal pages, as text: what the privacy policy and the terms of
 * service say. Each is a title, the date it was last changed, and sections
 * of paragraphs and lists. The three facts in square brackets are the
 * operator's to fill in before the pages are published.
 */
export const LEGAL_UPDATED = '18 September 2026';

export const OPERATOR = '[operator name and address]';
export const CONTACT = '[contact address]';
export const GOVERNING_LAW = '[governing law and place of jurisdiction]';

export interface LegalSection {
  heading: string;
  body: (string | string[])[];
}

export interface LegalText {
  title: string;
  lead: string;
  sections: LegalSection[];
}

export const PRIVACY: LegalText = {
  title: 'Privacy Policy',
  lead: 'Hearthscale runs on your computer. Your sessions, your prompts, the answers you get, and the files you work with stay on your machine. There is no service receiving them, because none was built. This page says what little we do process, when, and why.',
  sections: [
    {
      heading: '1. Our principles',
      body: [
        'Local by design. Models run on your computer, or on a computer of yours that runs Hearthscale Server. Nothing about your work is sent to us.',
        'No account needed. Downloading and using Hearthscale needs no account, no sign-in and no network connection once the models are on your machine. An account is optional and does one thing: it lets your computers find each other, and it is where a Supporter plan or a licence will be kept.',
        'No telemetry. The app sends no usage statistics, no crash reports and no error logs. The website carries no analytics and no advertising.',
        'Honest about the rest. Where a third party is involved, such as a model host or a sign-in provider, this page names it.',
      ],
    },
    {
      heading: '2. The app',
      body: [
        'Hearthscale, Hearthscale Server, and the apps you install from the Marketplace run on your computer. We do not collect, log, store or transmit:',
        [
          'Your sessions, prompts or the outputs of a model',
          'The files you open, name or create',
          'Your name, email address or any contact detail',
          'Device identifiers or IP addresses from within the app',
          'Usage statistics, telemetry, crash reports or error logs',
        ],
        'The app checks for its own updates: a request from your computer to the release feed, which is hosted on GitHub. GitHub may log the standard request information, such as your IP address, under its own privacy policy. The request carries nothing about you.',
      ],
    },
    {
      heading: '3. Model downloads',
      body: [
        'When you download a model, the request goes from your computer directly to the model host, such as Hugging Face. The host may log the standard request information, such as your IP address and user agent, under its own privacy policy. We do not see these requests.',
        'If you connect a cloud model provider with your own key, the prompts you send to it go to that provider under its terms. Hearthscale never connects to a cloud provider on its own.',
      ],
    },
    {
      heading: '4. The website',
      body: [
        'When you visit hearthscale.com, the servers that host it record the standard request log: your IP address, your browser and operating system, the time, and the page requested. We use it to keep the site running and to prevent abuse, and for nothing else. The site is reached through Cloudflare, which processes the same request information as our provider.',
        'The site sets no cookies unless you sign in.',
      ],
    },
    {
      heading: '5. Your account, if you create one',
      body: [
        'An account is optional. If you create one, we store:',
        [
          'Your name and email address',
          'How you sign in: with Google, GitHub or Hugging Face, or with a password, which is stored only as a hash',
          'Your sessions: when each began, and the IP address and browser it came from',
          'The computers you link: the name you gave each, the kind it is, and its public key, so your computers can find each other',
        ],
        'When you sign in with Google, GitHub or Hugging Face, that provider tells us your name, your email address and its identifier for you. We never see your password with that provider, and our request to it is governed by its own privacy policy.',
        'Signing in sets a session cookie and a cookie that remembers which sign-in method you used last, so the sign-in page can mark it. Neither is used for anything else.',
        'The account database runs on servers we rent from Amazon Web Services.',
        'You can delete your account at any time on the account page. Deletion is immediate and removes everything above.',
      ],
    },
    {
      heading: '6. Email',
      body: [
        'We send you email for one reason: a link to reset a forgotten password, when you ask for it. The mail is sent through Resend, our email provider, which processes your address for that delivery. We send no newsletters and no marketing.',
      ],
    },
    {
      heading: '7. Purchases',
      body: [
        'If you support Hearthscale or buy a licence, a payment provider handles the payment. We never see your card number. We keep a record of what you bought, when, and for which account, because that is what makes the plan or the licence yours.',
      ],
    },
    {
      heading: '8. Apps from the Marketplace',
      body: [
        'Apps in the Marketplace are made by their developers. Each runs in a sandbox on your computer and asks before it acts, at the level you set. What an app does online, if anything, is governed by that app and its developer. Installing an app tells the Marketplace which app you installed, and nothing about how you use it.',
      ],
    },
    {
      heading: '9. No tracking, no advertising',
      body: [
        'Hearthscale is free of advertising. We do not share any data with third parties for advertising or tracking, and we do not build profiles of anyone.',
      ],
    },
    {
      heading: '10. Data protection',
      body: [
        'For the little we do process, we apply appropriate technical and organisational measures: TLS for data in transit, hashed passwords, access limited to the people who run the service, and no copies beyond what the service needs.',
      ],
    },
    {
      heading: '11. Legal requests',
      body: [
        'If we receive a request from a court or an authority to hand over information, we review its validity first and comply only where we are legally obliged to. We take part in no voluntary surveillance programme of any kind. We disclose no data to a private third party without a valid court order from the applicable jurisdiction.',
      ],
    },
    {
      heading: '12. Your rights',
      body: [
        'You may ask what we hold about you, have it corrected, receive a copy of it, or have it deleted. Deletion you can do yourself on the account page. For anything else, write to us at the address below, and we answer within a month.',
      ],
    },
    {
      heading: '13. Children',
      body: [
        'Hearthscale is not directed at children under 16, and we do not knowingly hold personal information about them.',
      ],
    },
    {
      heading: '14. Changes',
      body: [
        'We may change this policy. A change is posted on this page with a new date at the top. If a change affects your privacy in a way that matters, we say so more prominently.',
      ],
    },
    {
      heading: '15. Contact',
      body: [
        `Hearthscale is operated by ${OPERATOR}. Questions and requests about this policy: ${CONTACT}.`,
      ],
    },
  ],
};

export const TERMS: LegalText = {
  title: 'Terms of Service',
  lead: 'Hearthscale is made to keep you in control of your AI: it runs on your own computer, needs no account, and sends nothing about your work anywhere. These terms say what you and we agree to when you use it. Please read them.',
  sections: [
    {
      heading: 'Our agreement',
      body: [
        'By downloading, installing or using Hearthscale, Hearthscale Server, or an account at hearthscale.com (together, "Hearthscale"), you agree to these terms. If you do not agree, do not use Hearthscale.',
      ],
    },
    {
      heading: 'What Hearthscale is',
      body: [
        'Hearthscale is a desktop app that runs AI models on your computer, and the platform for the apps that use them. Hearthscale Server runs models on one computer for the others you own. The Marketplace offers apps made by their developers. An account is optional.',
      ],
    },
    {
      heading: 'Your licence to use it',
      body: [
        'Hearthscale is free for personal use, on as many of your own computers as you like. Trying it out at work is free too. Using it in an organisation for the long term needs an Enterprise licence, as the pricing page states. The source of Hearthscale is not open; you may not sell Hearthscale, pass it off as your own, or remove its name from it.',
      ],
    },
    {
      heading: 'Your account',
      body: [
        'You need no account to use Hearthscale. If you create one, you are responsible for what happens under it and for keeping your password and your sign-in providers safe. You can delete your account at any time on the account page, and everything held under it goes with it.',
      ],
    },
    {
      heading: 'Acceptable use',
      body: [
        'You may use Hearthscale for any lawful purpose, personal or commercial, within your licence. You agree not to use it to:',
        [
          'Produce content that is illegal where you are',
          'Harass, threaten, defame or harm any person or group',
          'Make or spread malware, phishing material or other malicious software',
          'Infringe the intellectual property of others',
          'Circumvent a law or a regulation that applies to you',
        ],
        'Hearthscale runs on your computer, under your control. You alone are responsible for how you use it and for what it produces.',
      ],
    },
    {
      heading: 'Third-party models',
      body: [
        'Hearthscale lets you download and run models made by others, such as Qwen, Llama, Mistral and Gemma. Each model comes under its own licence and terms. By downloading and running one, you agree to them. We are not affiliated with any model maker and make no promise about the accuracy, safety or suitability of any model for any purpose.',
      ],
    },
    {
      heading: 'What a model produces',
      body: [
        'A model can produce output that is wrong, misleading, biased or inappropriate. You acknowledge this and agree to check what a model produces before relying on it for anything that matters. We do not warrant the accuracy, completeness or fitness of any output for any purpose.',
      ],
    },
    {
      heading: 'Apps from the Marketplace',
      body: [
        'Apps in the Marketplace are made and priced by their developers; a purchase pays the developer, and Hearthscale keeps a share. We review apps before listing them, and each one runs in a sandbox that asks before it acts, at the level you set. Even so, an app is its developer’s work under its developer’s terms, and we make no promise about it. An app that breaks these terms or harms people is removed.',
      ],
    },
    {
      heading: 'Paid plans and licences',
      body: [
        'The Supporter plan and the Enterprise licence are billed as the pricing page states, monthly or yearly, and you may cancel at any time; a cancelled plan runs to the end of its paid period. The Supporter plan is optional and unlocks nothing that free Hearthscale lacks. If something went wrong with a purchase, write to us.',
      ],
    },
    {
      heading: 'Updates and availability',
      body: [
        'Hearthscale updates itself when a new version is released. We make no promise of continued availability of the app, the release feed, the Marketplace or the account service, of compatibility between versions, or of uninterrupted operation.',
      ],
    },
    {
      heading: 'No warranty',
      body: [
        'Hearthscale is provided as it is, without warranty of any kind, express or implied, including merchantability, fitness for a particular purpose and non-infringement. We do not warrant that it is free of errors, interruptions or harmful components.',
      ],
    },
    {
      heading: 'Limitation of liability',
      body: [
        'To the fullest extent the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages arising from your use of Hearthscale or your inability to use it, including loss of data, loss of profit or interruption of business. You use Hearthscale at your own risk; if you are dissatisfied with it, your remedy is to stop using it. Nothing here limits liability that cannot be limited by law.',
      ],
    },
    {
      heading: 'Intellectual property',
      body: [
        'The Hearthscale name, mark and code are ours. What you make with Hearthscale, including your prompts, your sessions and their outputs, is yours; we claim no rights in it.',
      ],
    },
    {
      heading: 'Compliance with authorities',
      body: [
        'Using Hearthscale does not place you above the law. If a court of a competent jurisdiction orders us to provide information, we assess the order first and comply only where we must. We take part in no voluntary surveillance programme of any kind.',
      ],
    },
    {
      heading: 'Termination',
      body: [
        'You may stop using Hearthscale at any time by uninstalling it; everything it kept on your computer goes with it. You may delete your account at any time. We may close an account that breaks these terms.',
      ],
    },
    {
      heading: 'Governing law',
      body: [`These terms are governed by ${GOVERNING_LAW}.`],
    },
    {
      heading: 'Changes',
      body: [
        'We may change these terms. A change is posted on this page with a new date at the top. Using Hearthscale after a change means you accept it.',
      ],
    },
    {
      heading: 'Contact',
      body: [`Hearthscale is operated by ${OPERATOR}. Questions about these terms: ${CONTACT}.`],
    },
  ],
};
