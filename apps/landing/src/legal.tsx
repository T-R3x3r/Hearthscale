/**
 * The two legal pages, as text: what the privacy policy and the terms of
 * service say. Each is a title, the date it was last changed, and sections
 * of paragraphs and lists, closed by the contact section the page draws
 * with its link.
 */
export const LEGAL_UPDATED = '16 November 2026';

export const OPERATOR = 'Simon Ole Wagenfuehrer';
export const CONTACT_URL = 'https://x.com/HearthscaleAI';
export const CONTACT_NAME = 'X / Twitter';
export const PRIVACY_EMAIL = 'privacy@hearthscale.com';

interface LegalSection {
  heading: string;
  body: (string | string[])[];
}

export interface LegalText {
  title: string;
  lead: string;
  sections: LegalSection[];
  contactHeading: string;
}

export const PRIVACY: LegalText = {
  title: 'Privacy Policy',
  lead: 'Local-first by design. Hearthscale runs AI on your own devices, and your conversations, prompts, files and AI outputs never reach us. The app and the Server do send us usage data by default, until you turn it off. This page explains what data is and is not collected.',
  sections: [
    {
      heading: '1. Our Principles',
      body: [
        'Local-first privacy. All AI inference happens on your machine, or on a machine you own running Hearthscale Server. No conversation data is ever transmitted to us.',
        'No account required. An account is optional. It lets your devices find each other and holds a Supporter plan or a licence.',
        'Usage data, on by default. The app and the Server send us usage data: which features you use, how models run, and what hardware they run on. It never holds your conversations, prompts, AI outputs, files or anything you type. You can read every event before it leaves, and turn it off at any time (section 3).',
        'Website analytics without cookies. The website records how it is used with PostHog, and keeps nothing on your device for it (section 5). There is no advertising.',
      ],
    },
    {
      heading: '2. The Application',
      body: [
        'We do not collect, log, store or transmit:',
        [
          'Your conversations, prompts or AI outputs',
          'Files you open or create, or their names',
          'Your name, email address or any contact information',
          'IP addresses from within the app',
          'Crash reports or error logs, other than the report of a failed installation that you choose to send, and the codes of a failed runtime in the usage data of section 3',
        ],
        'The application works offline after models are downloaded. It checks for updates against the release feed on GitHub; GitHub may log the request according to its own privacy policy.',
        'While Share usage data is on, the app and the Server send us the usage data of section 3.',
        'When an installation of Hearthscale or Hearthscale Server fails, the installer offers Send report. Only when you press it does the installer send us one report of the failure. We use the reports to find and fix what stops an installation. A report holds:',
        [
          'Which product was being installed, the installer’s version, the release it installs, the step that failed and the message the installer showed',
          'Your system: the Windows version, the processor’s architecture and model, the system memory, the free disk space, each graphics card with its driver version, the code page Windows uses for text, whether your user folder is named in English letters only (never the name itself), the antivirus products Windows lists, whether Smart App Control is on, whether a proxy is set, and whether the installer runs as administrator',
          'The version of the Visual C++ runtime on your computer, and for each library file the runtimes need, whether it is in the Windows system folder and in the folders of your system path, and whether each copy is 64-bit, 32-bit, Arm64 or damaged',
          'If Hearthscale Server answered the installer, each runtime of the Server: its name and build, whether it is selected and installed, its state, and why it cannot run or did not install',
        ],
        'A report names no person and no file: it never holds your name, your account, a device identifier, your computer’s name, or your files or their names. It travels encrypted with TLS to our own database, where we store it as one record with the time it arrived, not linked to an account or an address. Our server uses your IP address only to limit repeated reports and does not store it. Only the people who run Hearthscale read the reports, on a page of our own that only they can open.',
        'We process install reports on the basis of our legitimate interest in fixing what stops an installation (Art. 6(1)(f) GDPR). Because a report holds nothing that identifies you, we cannot find the report of one person, and the reports stay with us to fix installation faults.',
      ],
    },
    {
      heading: '3. Usage Data',
      body: [
        'Hearthscale and Hearthscale Server send us usage data. This is on by default, from the first start, until you turn off Share usage data. The switch is in the app’s first-run steps and in Settings › Privacy, where it also sets the Server on the same device; on the Privacy page of Hearthscale Server; and in the command hearthd telemetry off. Turning it off stops the sending and deletes the events that wait to be sent. Nothing is recorded while it is off, and nothing from that time is sent later. Your choice stays across restarts and updates.',
        'We use usage data to count devices and active use, to see which features and apps are used, and to learn how models run on which hardware, so we can fix what fails and recommend the right models for each device.',
        'We process usage data, the daily reports included, on the basis of our legitimate interest in fixing faults, recommending the right models for each device and publishing speed figures that name no computer (Art. 6(1)(f) GDPR). You can object at any time by turning off Share usage data.',
        'The app sends:',
        [
          'When it is installed, started and updated, with the versions',
          'Each hour, how long the app ran and how long the window was in front',
          'Which first-run steps you completed or skipped',
          'When the app is linked to your account or unlinked from it',
          'Which apps you open, and whether from the rail, a tab or the launcher',
          'Which packages you install, remove, turn on or turn off: their name in the Marketplace, their kind and version, and where they came from. A package that the Marketplace does not list is sent without its name or version.',
          'When a conversation starts and when a message is sent: in which app, and whether the model ran on this device, on another device or at a provider. The text of a message is never sent.',
          'Your answers to approval requests: the permission level and the answer',
          'When you open a tab, with the kind of tab, and when you split a tile',
          'Which settings you change, with the new value only for a switch or a choice',
          'With each event: the app’s version, your operating system and its version, and your processor’s architecture',
        ],
        'The Server sends:',
        [
          'When it is installed, started and updated, with the versions',
          'At each start, the hardware: the processor model and number of threads, the system memory in whole gigabytes, and each graphics card with its memory and driver version',
          'Each model download and load when it ends: which model, its format, quantization and size, the runtime build, the context and memory it took and how much of it ran on graphics cards, how long it took, and whether it succeeded, with the kind of error when it failed',
          'Each hour, for each model that ran: the number of requests and tokens, the median reading and writing speeds, and whether the requests came from this device or another one',
          'When a runtime fails, with its build, the kind of error, the model it ran, the code its process ended with or the signal that ended it, and the name and line of the runtime’s own source file that its last log message names. The message itself is never sent.',
          'With each event: the Server’s version, the operating system and its version, and the processor’s architecture',
        ],
        'A model is named by its public source: our recommended models, Hugging Face or a GitHub release. A model you imported from your own disk is named only “custom”, because a file name can be personal. The kind of an error is one code from a fixed list, never an error message.',
        'Each event carries a random identifier made at the first start: one for the app’s installation, and one for each Server. Each event also carries a device identifier: a SHA-256 hash of the machine identifier that the operating system keeps for the device, so the app and a Server on the same device send the same one, and it stays the same across updates and reinstalls. The machine identifier itself never leaves the device; a Server in a container hashes its own random identifier instead. We use the device identifier to count devices rather than installations, and to leave our own test devices out of our figures. A Server’s events also carry the identifier of the app’s installation on the same device, and a message answered by a Server carries that Server’s identifier. While a device is linked to your account, its events also carry your account’s usage identifier: a random identifier that our account service keeps for your account, not the account’s own identifier, and never your name or email address. Our server adds the country the request comes from, as Cloudflare reports it.',
        'Usage data never holds your conversations, prompts, AI outputs, files or file names, passwords, keys or tokens, or anything you type. The app and the Server record no screen and no replay, and capture nothing automatically: every event is one of the kinds above, and our server refuses an event that does not match its kind.',
        'Under the same switch, your Server also sends us one performance report for each day on which a model ran. We use the reports to learn which models run well on which hardware, so we can recommend better models for each device. A report holds:',
        [
          'Your hardware: each graphics card with its memory and driver version, your processor model and number of threads, your system memory in whole gigabytes, and your operating system and its version',
          'The Hearthscale Server version and the runtime build each model ran with',
          'For each model that ran that day: which model it is, its format and size, how many loads succeeded and failed, the median load time and memory used, the median reading and writing speed, and for image, music, speech and transcription jobs how many ran and the median time they took',
        ],
        'A report never holds your conversations, prompts, AI outputs, files or file names, your name, your account, a device identifier or your device’s name. It travels encrypted with TLS. We store each model of a report as its own record, with the day and the hardware, not linked to an account or an address. A random number that lets us store a report sent twice only once is kept for 30 days. A report holds no identifier. Its hardware can match the hardware that a device’s usage events state; we use this match only to leave our own devices out of our figures. The reports stay with us to improve our recommendations. On the page What can I run? on our website, we publish medians of the writing speeds: for one model of our catalogue, the median over computers with no graphics card, with graphics memory in the same range, or with the same graphics card, only where at least five such computers reported that model in the last 30 days. A published figure names no computer and no report.',
        'You can read every event and report exactly as it leaves, before and after it is sent: See what is sent in Settings › Privacy and on the Server’s Privacy page shows them, and so do the commands hearthd telemetry and hearthd telemetry sent. Your device keeps the last 200 events that the app and the Server each sent, and the Server’s last 30 daily reports.',
        'Usage events travel encrypted with TLS, through Cloudflare, to our server, which checks each one and passes it on to PostHog. PostHog processes them for us, as our processor, on its EU cloud, with servers in Frankfurt, Germany. Our server uses your IP address only to limit repeated requests: it does not store the address, and PostHog never receives it. The daily reports go only to our own database. Only the people who run Hearthscale read usage data, in PostHog and on a page of our own that only they can open.',
        `Our account service also records three events of its own for each account, with no switch: when the account is created, each sign-in with its method (an email code, a passkey, Google, GitHub or Hugging Face), and each device linked to the account, with whether it is the app or a Server. These events carry your account’s usage identifier and the country of the request, and go to PostHog in the same way. We record them on the basis of our legitimate interest in counting accounts and sign-ins and fixing faults in them (Art. 6(1)(f) GDPR); to object, write to ${PRIVACY_EMAIL}.`,
        'Events that wait to be sent stay on your device for at most 30 days; older ones are dropped. Our database keeps the account events only until PostHog has taken them, at most 30 days. PostHog keeps usage events for 1 year.',
        'Usage data holds no name, email address or IP address. Its only link to you is your account’s usage identifier, which our account service keeps for your account; the device identifier can be made again only from the device itself. When you delete your account, we delete that identifier and the account events that still wait to be sent, so the usage data already sent can no longer be linked to your account. Turning off Share usage data stops the sending and deletes the events that wait to be sent.',
      ],
    },
    {
      heading: '4. Model Downloads',
      body: [
        'To recommend models for your device, your Server asks our server. The question holds your system memory, your graphics memory, whether the two are shared, and which runtimes the Server has. It holds no account and no identifier, and we store nothing of it. Our server uses your IP address only to limit repeated requests and does not store it. The Server keeps the last answer on your device.',
        'Model downloads go directly from your device to the model host, such as Hugging Face, which may log the request according to its own privacy policy. We do not see these requests.',
        'If you connect a cloud model provider with your own API key, the prompts you send to it are subject to that provider’s privacy policy.',
      ],
    },
    {
      heading: '5. Website Visits',
      body: [
        'Our servers may log your IP address, browser and OS information, and the pages visited, for troubleshooting and abuse prevention. The website is served through Cloudflare, which processes the same information. We do this on the basis of our legitimate interest in running the website and the account service securely (Art. 6(1)(f) GDPR). The website sets no cookies unless you sign in.',
        'The website records how it is used with PostHog’s script, which sends what it records to PostHog’s EU cloud, for us. The script keeps nothing on your device for analytics: no cookie, and nothing in your browser’s local storage or session storage. It records:',
        [
          'The pages you open and leave, the website that sent you, and any campaign tags in the page address',
          'Your clicks, with the text of what you click, and the movement of your mouse, for heatmaps',
          'Which file you download, and which Marketplace entry you open in the app',
          'How fast the pages load, and errors on the page',
          'With each of these: your browser and operating system with their versions, the type of device, the size of the screen and the window, the browser’s language and your time zone',
        ],
        'To count visitors without keeping anything on your device, PostHog makes an identifier on its servers: a hash of your IP address, your browser’s user agent and the website’s domain, with a random value that PostHog changes each day and then deletes. PostHog keeps the identifier and discards your IP address. The same browser therefore gets a new identifier each day, and its visits on different days cannot be connected. The website does not tell PostHog who you are, and the identifier is apart from the app’s identifiers and your account.',
        'On the pages that show your email address, your name or a device’s name, PostHog records the page view, the positions of clicks and of the mouse, and loading times, but no text of the page. These are the account and sign-in page, the publishing page, the enterprise form and the page that links a device.',
        `We record how the website is used on the basis of our legitimate interest in knowing how it is used and fixing what does not work (Art. 6(1)(f) GDPR). To object, write to ${PRIVACY_EMAIL}. The website’s analytics do not record a browser that sends Do Not Track or Global Privacy Control: the website does not load PostHog’s script in it.`,
        'PostHog keeps website events for 1 year.',
      ],
    },
    {
      heading: '6. Accounts',
      body: [
        'If you create an account, we store:',
        [
          'Your email address and your name',
          'Your sign-in method: an email code, a passkey, Google, GitHub or Hugging Face',
          'The passkeys you add: for each, its public key, when you added it, and the technical details your device sends with it, such as which password manager keeps it',
          'Your sessions, with the time, IP address and browser they came from',
          'The devices you link: for each linked program, the app or a Server, its name, its public key, which other linked program runs on the same device, and when its link ends, one year after it is made',
          'Your account’s usage identifier (section 3)',
          'The stars you give Marketplace listings, until you remove them; a listing shows only the mean and the number of ratings, never who rated it',
        ],
        'We process this data to provide your account and the services you ask for through it, under our contract with you (Art. 6(1)(b) GDPR).',
        'Signing in with Google, GitHub or Hugging Face shares your name, email address and account identifier with us. We never receive your password for that provider.',
        'A passkey stays on your device or in your password manager. We store only its public key, which can check a sign-in but cannot make one. You can remove a passkey on the account page at any time.',
        'Creating an account, each sign-in and each device you link are also recorded as account events (section 3).',
        'Signing in sets a session cookie and a cookie that remembers your last sign-in method. A sign-in with a passkey, from its button or from the email field once you select it, and adding a passkey each set a cookie for five minutes that ties your passkey’s answer to its request. If you answer Not now when the account page offers a passkey after you sign in, your browser keeps that answer in its local storage, so the page does not offer one there again. Account data is stored on servers rented from Amazon Web Services.',
        'You can delete your account at any time from the account page. Deletion is immediate and removes everything in the list above, with the account events that still wait to be sent. The usage events already sent stay with PostHog, with nothing that links them to you (section 3).',
      ],
    },
    {
      heading: '7. Email',
      body: [
        'When you request an email sign-in, Resend processes your email address and delivers a one-time code and sign-in link. Pending messages are encrypted in our delivery queue and removed after delivery or expiry. We retain keyed hashes of email addresses and IP addresses, request times and delivery reservations for up to 32 days to enforce abuse limits and email allowances. These records are separate from your account and expire even after account deletion. We send the sign-in email under our contract with you (Art. 6(1)(b) GDPR), and keep the abuse records on the basis of our legitimate interest in preventing abuse of the sign-in (Art. 6(1)(f) GDPR). No newsletters or marketing.',
      ],
    },
    {
      heading: '8. Purchases',
      body: [
        'Payments for a Supporter plan or a licence are processed by a payment provider. We never see your card details. We keep a record of what was purchased, when, and for which account, to provide what you bought, under our contract with you (Art. 6(1)(b) GDPR).',
      ],
    },
    {
      heading: '9. Marketplace Apps',
      body: [
        'Marketplace apps are created by Hearthscale and by third-party developers. Each runs in a sandbox, and you choose how much each app may do without asking you. Any data a third-party app sends over the network is governed by that app and its developer, not by this policy.',
      ],
    },
    {
      heading: '10. No Advertising',
      body: [
        'Hearthscale is ad-free. We do not sell data or share it for advertising, and we do not follow you on other websites.',
      ],
    },
    {
      heading: '11. Data Protection',
      body: [
        'For the limited data we process, we use TLS encryption in transit, keyed hashes of one-time sign-in codes, secure storage and strict access controls. Access is restricted to the people who operate the service.',
      ],
    },
    {
      heading: '12. Legal Requests',
      body: [
        'If judicial authorities request information, we review the validity of the request and comply only if legally obligated. We do not cooperate with voluntary surveillance programs of any kind, and we do not disclose user data to private third parties without a valid court order.',
      ],
    },
    {
      heading: '13. Your Rights',
      body: [
        'You may access, correct, export or delete the personal data we hold about you. Deleting your account on the account page deletes your account data and its usage identifier, so your usage data can no longer be linked to you (sections 3 and 6).',
        `You may object to usage data at any time by turning off Share usage data, which stops the sending and deletes the events that wait to be sent. You may object to the website’s analytics at any time by writing to ${PRIVACY_EMAIL}.`,
        `For anything else, write to ${PRIVACY_EMAIL}. We respond within one month.`,
        'You also have the right to complain to a data protection supervisory authority, in particular in the EU country where you live or work.',
      ],
    },
    {
      heading: "14. Children's Privacy",
      body: [
        'Hearthscale is not directed at children under 16. We do not knowingly collect personal information from children.',
      ],
    },
    {
      heading: '15. Changes to This Policy',
      body: [
        'We may update this policy. Changes are posted on this page with an updated "Last updated" date. Continued use after updates constitutes acceptance of the revised policy.',
      ],
    },
  ],
  contactHeading: '16. Contact',
};

export const TERMS: LegalText = {
  title: 'Terms of Service',
  lead: 'Hearthscale runs on your own device, requires no account, and never sends us your conversations, prompts, files or AI outputs. Please read these Terms carefully. By downloading or using Hearthscale, you agree to be bound by them.',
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
        'Hearthscale is a local AI platform: a desktop application that runs AI models on your device, and the platform for the apps that use them. Hearthscale Server runs models on one of your devices for the others. The Marketplace offers Hearthscale’s own apps and apps created by third-party developers.',
      ],
    },
    {
      heading: 'License',
      body: [
        'Hearthscale is free for personal use on any number of your own devices. During early access, it is also free for use within an organization, and no license is required. An Enterprise license will be required for long-term use within an organization only once a future version of these Terms says so. Hearthscale is proprietary software: you may not sell, sublicense or redistribute it, or present it as your own.',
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
        'With Hearthscale, you can download and run AI models created by third parties, such as Alibaba (Qwen), Meta (Llama), Mistral AI and Google (Gemma). Each model is subject to its own license. By downloading and running a model, you agree to comply with it. Hearthscale is not affiliated with any model provider and makes no representations about any model’s accuracy, safety or suitability.',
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
        'The Marketplace offers Hearthscale’s own apps, which are free, and apps created and priced by third-party developers. A purchase of a third-party app pays the developer of the app, and Hearthscale retains a share. Apps are scanned before listing and run in a sandbox, and you choose how much each app may do without asking you, but each third-party app remains its developer’s work under its developer’s terms. We make no representations about any third-party app.',
      ],
    },
    {
      heading: 'Paid Plans and Licenses',
      body: [
        'During early access, the Supporter plan and the Enterprise license are not offered, and nothing is charged. When they are offered, a future version of these Terms will set them out, and they will be billed monthly or yearly as described on the pricing page.',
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
        'The Application is provided "as is" without warranties of any kind, express or implied, including but not limited to warranties of merchantability, fitness for a particular purpose, and non-infringement.',
      ],
    },
    {
      heading: 'Limitation of Liability',
      body: [
        'To the maximum extent permitted by applicable law, Hearthscale shall not be liable for any indirect, incidental, special, consequential or punitive damages arising from your use of or inability to use the Application, including loss of data, loss of profits or business interruption. Your sole remedy for dissatisfaction with the Application is to stop using it.',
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
      body: [
        'These Terms are governed by applicable law in the jurisdiction where the developers are located. Any disputes arising from these Terms or your use of the Application shall be resolved in accordance with that jurisdiction’s laws.',
      ],
    },
    {
      heading: 'Changes to These Terms',
      body: [
        'We may update these Terms. When we do, we update the "Last updated" date at the top of this page. Continued use of the Application after changes constitutes acceptance of the updated Terms.',
      ],
    },
  ],
  contactHeading: 'Contact',
};
