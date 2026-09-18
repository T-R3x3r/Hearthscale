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
  lead: 'Local-first by design. Hearthscale runs entirely on your device. Your conversations, prompts, files and AI outputs never leave your machine. This page explains what data is and is not collected.',
  sections: [
    {
      heading: '1. Our Principles',
      body: [
        'Local-first privacy. All AI inference happens on your machine, or on a machine you own running Hearthscale Server. No conversation data is ever transmitted to us.',
        'No account required. An account is optional. It lets your computers find each other and holds a Supporter plan or a licence.',
        'No telemetry. No usage statistics, crash reports or error logs. No analytics and no advertising on the website.',
      ],
    },
    {
      heading: '2. The Application — No Data Collected',
      body: [
        'We do not collect, log, store or transmit:',
        [
          'Your conversations, prompts or AI outputs',
          'Files you open or create',
          'Your name, email address or any contact information',
          'Device identifiers or IP addresses from within the app',
          'Usage analytics, telemetry, crash reports or error logs',
        ],
        'The application works offline after models are downloaded. It checks for updates against the release feed on GitHub; GitHub may log the request according to its own privacy policy.',
      ],
    },
    {
      heading: '3. Model Downloads',
      body: [
        'Model downloads go directly from your device to the model host, such as Hugging Face, which may log the request according to its own privacy policy. We do not see these requests.',
        'If you connect a cloud model provider with your own API key, the prompts you send to it are subject to that provider’s privacy policy.',
      ],
    },
    {
      heading: '4. Website Visits',
      body: [
        'Our servers may log your IP address, browser and OS information, and the pages visited, for troubleshooting and abuse prevention. The website is served through Cloudflare, which processes the same information. The website sets no cookies unless you sign in.',
      ],
    },
    {
      heading: '5. Accounts',
      body: [
        'If you create an account, we store:',
        [
          'Your name and email address',
          'Your sign-in method: Google, GitHub, Hugging Face, or a hashed password',
          'Your sessions, with the time, IP address and browser they came from',
          'The computers you link: their names, types and public keys',
        ],
        'Signing in with Google, GitHub or Hugging Face shares your name, email address and account identifier with us. We never receive your password for that provider.',
        'Signing in sets a session cookie and a cookie that remembers your last sign-in method. Account data is stored on servers rented from Amazon Web Services.',
        'You can delete your account at any time from the account page. Deletion is immediate and removes everything listed above.',
      ],
    },
    {
      heading: '6. Email',
      body: [
        'We send email for one purpose: a password reset link, when you request one, delivered through Resend. No newsletters, no marketing. We do not share your email address with anyone.',
      ],
    },
    {
      heading: '7. Purchases',
      body: [
        'Payments for a Supporter plan or a licence are processed by a payment provider. We never see your card details. We keep a record of what was purchased, when, and for which account.',
      ],
    },
    {
      heading: '8. Marketplace Apps',
      body: [
        'Marketplace apps are created by third-party developers. Each runs in a sandbox and asks for permission before it acts. Any data an app sends over the network is governed by that app and its developer, not by this policy.',
      ],
    },
    {
      heading: '9. No Tracking or Advertising',
      body: [
        'Hearthscale is ad-free. We do not share data with third parties for advertising or tracking, and we do not build user profiles.',
      ],
    },
    {
      heading: '10. Data Protection',
      body: [
        'For the limited data we process, we use TLS encryption in transit, hashed passwords, secure storage and strict access controls. Access is restricted to the people who operate the service.',
      ],
    },
    {
      heading: '11. Legal Requests',
      body: [
        'If judicial authorities request information, we review the validity of the request and comply only if legally obligated. We do not cooperate with voluntary surveillance programs of any kind, and we do not disclose user data to private third parties without a valid court order.',
      ],
    },
    {
      heading: '12. Your Rights',
      body: [
        'You may access, correct, export or delete the personal data we hold about you. Deletion is available from the account page; for anything else, contact us. We respond within one month.',
      ],
    },
    {
      heading: "13. Children's Privacy",
      body: [
        'Hearthscale is not directed at children under 16. We do not knowingly collect personal information from children.',
      ],
    },
    {
      heading: '14. Changes to This Policy',
      body: [
        'We may update this policy. Changes are posted on this page with an updated "Last updated" date. Continued use after updates constitutes acceptance of the revised policy.',
      ],
    },
    {
      heading: '15. Contact',
      body: [
        `Hearthscale is operated by ${OPERATOR}. Questions about this policy? Contact us at ${CONTACT}.`,
      ],
    },
  ],
};

export const TERMS: LegalText = {
  title: 'Terms of Service',
  lead: 'Hearthscale runs on your own device, requires no account, and collects no data about your work. Please read these Terms carefully. By downloading or using Hearthscale, you agree to be bound by them.',
  sections: [
    {
      heading: 'Our Agreement',
      body: [
        'By downloading, installing or using Hearthscale, Hearthscale Server, or an account at hearthscale.com (the "Application"), you enter into a legally binding agreement with Hearthscale and agree to these Terms of Service.',
      ],
    },
    {
      heading: 'What Hearthscale Is',
      body: [
        'Hearthscale is a local AI platform: a desktop application that runs AI models on your device, and the platform for the apps that use them. Hearthscale Server runs models on one of your computers for the others. The Marketplace offers apps created by third-party developers.',
      ],
    },
    {
      heading: 'License',
      body: [
        'Hearthscale is free for personal use on any number of your own devices, and free to try at work. Long-term use within an organization requires an Enterprise license, as described on the pricing page. Hearthscale is proprietary software: you may not sell, sublicense or redistribute it, or present it as your own.',
      ],
    },
    {
      heading: 'Accounts',
      body: [
        'No account is required. If you create one, you are responsible for all activity under it and for keeping your credentials secure. You can delete your account at any time from the account page.',
      ],
    },
    {
      heading: 'Terms of Use',
      body: [
        'You agree not to use the Application to:',
        [
          'Generate content that is illegal in your jurisdiction',
          'Harass, threaten, defame or harm any individual or group',
          'Create or distribute malware, phishing material or other malicious software',
          'Violate the intellectual property rights of others',
          'Circumvent any applicable laws or regulations',
        ],
        'Since the Application runs locally on your device, you are solely responsible for how you use it and for the outputs it generates.',
      ],
    },
    {
      heading: 'Third-Party AI Models',
      body: [
        'Hearthscale lets you download and run AI models created by third parties, such as Alibaba (Qwen), Meta (Llama), Mistral AI and Google (Gemma). Each model is subject to its own license. By downloading and running a model, you agree to comply with it. Hearthscale is not affiliated with any model provider and makes no representations about any model’s accuracy, safety or suitability.',
      ],
    },
    {
      heading: 'AI-Generated Content',
      body: [
        'AI models can produce inaccurate, misleading, biased or inappropriate outputs. You agree to review AI-generated content before relying on it for any important decision. Hearthscale does not warrant the accuracy, completeness or fitness of any AI output.',
      ],
    },
    {
      heading: 'Marketplace Apps',
      body: [
        'Marketplace apps are created and priced by third-party developers. A purchase pays the developer, and Hearthscale retains a share. Apps are reviewed before listing and run in a sandbox that asks for permission before acting, but each app remains its developer’s work under its developer’s terms. We make no representations about any third-party app.',
      ],
    },
    {
      heading: 'Paid Plans and Licenses',
      body: [
        'The Supporter plan and the Enterprise license are billed monthly or yearly as described on the pricing page. You may cancel at any time; a cancelled plan remains active until the end of the paid period.',
      ],
    },
    {
      heading: 'Updates and Availability',
      body: [
        'Hearthscale installs updates automatically. We make no guarantee of continued availability, backward compatibility or uninterrupted functionality of the Application, the release feed, the Marketplace or the account service. Use of the Application is at your own risk.',
      ],
    },
    {
      heading: 'Exclusion of Warranties',
      body: [
        'THE APPLICATION IS PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.',
      ],
    },
    {
      heading: 'Limitation of Liability',
      body: [
        'TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, HEARTHSCALE SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING FROM YOUR USE OF OR INABILITY TO USE THE APPLICATION, INCLUDING LOSS OF DATA, LOSS OF PROFITS, OR BUSINESS INTERRUPTION. YOUR SOLE REMEDY FOR DISSATISFACTION WITH THE APPLICATION IS TO STOP USING IT.',
      ],
    },
    {
      heading: 'Intellectual Property',
      body: [
        'All rights to the Hearthscale name, branding and code remain with Hearthscale. Your prompts, conversations and AI outputs are yours entirely.',
      ],
    },
    {
      heading: 'Compliance with Authorities',
      body: [
        'If we are required by a valid court order from a competent jurisdiction to provide information, we will assess the legal validity of the request before complying. We will not cooperate with voluntary surveillance programs of any kind.',
      ],
    },
    {
      heading: 'Termination',
      body: [
        'You may stop using Hearthscale at any time by deleting it from your device, and delete your account from the account page. We may terminate an account that violates these Terms.',
      ],
    },
    {
      heading: 'Governing Law',
      body: [`These Terms are governed by ${GOVERNING_LAW}.`],
    },
    {
      heading: 'Changes to These Terms',
      body: [
        'We may update these Terms. When we do, we update the "Last updated" date at the top of this page. Continued use of the Application after changes constitutes acceptance of the updated Terms.',
      ],
    },
    {
      heading: 'Contact',
      body: [
        `Hearthscale is operated by ${OPERATOR}. Questions about these Terms? Contact us at ${CONTACT}.`,
      ],
    },
  ],
};
