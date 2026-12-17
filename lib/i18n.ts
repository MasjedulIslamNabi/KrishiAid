import type { Language, TriageCategory, TriageConfidence, TriageSeverity } from "./triage-types";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function formatNumberForLang(value: number | string, lang: Language): string {
  const str = String(value);
  if (lang !== "bn") return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export type QuickSubjectId = "cow" | "goat" | "poultry" | "rice" | "veg";

export interface UiStrings {
  appName: string;
  tagline: string;
  langLabelBn: string;
  langLabelEn: string;
  themeToggleLabel: string;
  quickSubjectLabel: string;
  subjects: Record<QuickSubjectId, { label: string; contextTag: string }>;
  heroTitle: string;
  heroSubtitle: string;
  audioGuideBtn: string;
  audioGuideLoadingBtn: string;
  audioGuideStopBtn: string;
  audioGuideText: string;
  dismissWarningLabel: string;
  photoTitle: string;
  photoReadyBadge: string;
  takePhotoBtn: string;
  galleryBtn: string;
  replacePhotoBtn: string;
  removePhotoBtn: string;
  photoCompressing: string;
  photoError: string;
  voiceTitle: string;
  voiceHint: string;
  startRecordingBtn: string;
  stopRecordingBtn: string;
  rerecordBtn: string;
  deleteAudioBtn: string;
  recordingLimitHint: string;
  voicePreviewAudioLabel: string;
  playVoiceBtn: string;
  pauseVoiceBtn: string;
  seekVoiceSliderLabel: string;
  micDeniedError: string;
  micUnsupportedError: string;
  micEmptyRecordingError: string;
  micRecordError: string;
  notesLabel: string;
  notesPlaceholder: string;
  analyzeBtn: string;
  analyzingBtn: string;
  analyzingStageNoPhoto: string;
  analyzingStages: [string, string, string, string];
  analyzingRunningBadge: string;
  loaderTouchHint: string;
  loaderPulseLabel: string;
  loaderAgentDetails: [string, string, string, string];
  loaderTipLabel: string;
  loaderTips: string[];
  cancelBtn: string;
  errorTitle: string;
  timeoutError: string;
  networkError: string;
  tooLargeError: string;
  genericError: string;
  tryAgainBtn: string;
  understoodLabel: string;
  possibleIssueLabel: string;
  differentialIssuesLabel: string;
  followUpQuestionsLabel: string;
  zoonoticAlertTitle: string;
  biosecurityAlertTitle: string;
  whenToCallLabel: string;
  listenBtn: string;
  loadingListenBtn: string;
  playingListenBtn: string;
  ttsErrorWarning: string;
  ttsQuotaWarning: string;
  urgentCalloutTitle: string;
  urgentCalloutSubtitle: string;
  call16123Btn: string;
  call16263Btn: string;
  newCheckBtn: string;
  langChangedPrompt: string;
  regenerateInLangBtn: string;
  helplinePromptPrefix: string;
  helplineLinkLabel: string;
  needsMoreInfoHeader: string;
  sourcesLabel: string;
  feedbackPrompt: string;
  feedbackYesBtn: string;
  feedbackNoBtn: string;
  feedbackCorrectionLabel: string;
  feedbackCorrectionPlaceholder: string;
  feedbackSubmitBtn: string;
  feedbackThanksYes: string;
  feedbackThanksCorrected: string;
  feedbackError: string;
  disclaimerText: string;
  sampleDemoLabel: string;
  sampleRiceBlast: string;
  samplePotatoBlight: string;
  sampleCattleLsd: string;
  categories: Record<TriageCategory, string>;
  severities: Record<TriageSeverity, string>;
  confidences: Record<TriageConfidence, string>;
}

export const STRINGS: Record<Language, UiStrings> = {
  bn: {
    appName: "কৃষি-এইড",
    tagline: "কৃষি ও পশু সহায়তা",
    langLabelBn: "বাংলা",
    langLabelEn: "EN",
    themeToggleLabel: "দিন বা রাতের মোড বদলান",
    quickSubjectLabel: "বিষয় বেছে নিন",
    subjects: {
      cow: { label: "গরু", contextTag: "Subject: Cow / Cattle (গরু)" },
      goat: { label: "ছাগল", contextTag: "Subject: Goat (ছাগল)" },
      poultry: { label: "হাঁস-মুরগি", contextTag: "Subject: Poultry / Chicken / Duck (হাঁস-মুরগি)" },
      rice: { label: "ধান", contextTag: "Subject: Rice / Paddy crop (ধান)" },
      veg: { label: "সবজি", contextTag: "Subject: Vegetable crop (সবজি)" },
    },
    heroTitle: "কী সমস্যা হয়েছে?",
    heroSubtitle: "ছবি তুলুন বা যেকোনো এলাকার বাংলায় বলুন",
    audioGuideBtn: "শুনুন",
    audioGuideLoadingBtn: "তৈরি হচ্ছে...",
    audioGuideStopBtn: "থামান",
    audioGuideText:
      "কৃষি-এইডে স্বাগতম। আপনার ফসল বা পশুর সমস্যার ছবি তুলুন, অথবা মুখে বলুন বোতামে চাপ দিয়ে আপনার এলাকার ভাষায় বলুন।",
    dismissWarningLabel: "সতর্কবার্তা বন্ধ করুন",
    photoTitle: "ছবি তুলুন",
    photoReadyBadge: "প্রস্তুত",
    takePhotoBtn: "ছবি তুলুন",
    galleryBtn: "গ্যালারি",
    replacePhotoBtn: "বদলান",
    removePhotoBtn: "সরান",
    photoCompressing: "প্রস্তুত হচ্ছে...",
    photoError: "ছবিটি পড়া যায়নি। অনুগ্রহ করে অন্য ছবি দিন।",
    voiceTitle: "মুখে বলুন",
    voiceHint: "সর্বোচ্চ ৬০ সে.",
    startRecordingBtn: "মুখে বলুন",
    stopRecordingBtn: "থামান",
    rerecordBtn: "আবার",
    deleteAudioBtn: "মুছুন",
    recordingLimitHint: "৬০ সে.",
    voicePreviewAudioLabel: "রেকর্ড করা কথা",
    playVoiceBtn: "রেকর্ড শুনুন",
    pauseVoiceBtn: "রেকর্ড থামান",
    seekVoiceSliderLabel: "অডিওর অবস্থান পরিবর্তন করুন",
    micDeniedError:
      "মাইক্রোফোনের অনুমতি নেই। আপনি ছবি বা লিখে জানাতে পারেন।",
    micUnsupportedError:
      "এই ব্রাউজারে রেকর্ডিং চলছে না। আপনি ছবি বা লিখে জানাতে পারেন।",
    micEmptyRecordingError:
      "কথা শোনা যায়নি। আবার চেষ্টা করুন।",
    micRecordError:
      "ভয়েস রেকর্ড করতে সমস্যা হয়েছে।",
    notesLabel: "লিখে জানান",
    notesPlaceholder: "কিছু লিখতে চাইলে লিখুন (না দিলেও চলবে)...",
    analyzeBtn: "পরামর্শ নিন",
    analyzingBtn: "এআই টিম কাজ করছে...",
    analyzingStageNoPhoto: "১. আপনার কথা ও লক্ষণ বিশ্লেষণ",
    analyzingStages: [
      "১. ছবি ও লক্ষণ বিশ্লেষণ (Triage)",
      "২. লাইভ তথ্য অনুসন্ধান (Google Search)",
      "৩. সত্যতা ও নিরাপত্তা যাচাই (Critic)",
      "৪. সহজ বাংলায় পরামর্শ তৈরি",
    ],
    analyzingRunningBadge: "চলছে",
    loaderTouchHint: "ট্যাপ বা নাড়াচাড়া করে স্ক্যানার পালস পাঠান",
    loaderPulseLabel: "পালস",
    loaderAgentDetails: [
      "ছবি ও বর্ণনা থেকে পাতা বা পশুর শারীরিক লক্ষণ আলাদা করছে",
      "গুগল সার্চ ও আগের অভিজ্ঞতা থেকে আসল রোগের তথ্য যাচাই করছে",
      "ভুল অনুমান বা ক্ষতিকর রাসায়নিক মাত্রা বাদ দিয়ে নিরাপত্তা নিশ্চিত করছে",
      "আপনার জন্য সহজ ও স্পষ্ট বাংলায় ৩টি করণীয় ধাপ সাজাচ্ছে",
    ],
    loaderTipLabel: "মাঠ পর্যায়ের টিপস • পরেরটি দেখতে ট্যাপ করুন",
    loaderTips: [
      "রোগাক্রান্ত পাতা বা পশুকে সুস্থগুলো থেকে আলাদা রাখলে সংক্রমণ দ্রুত ছড়ায় না।",
      "দিনের প্রাকৃতিক আলোতে কাছ থেকে স্পষ্ট ছবি তুললে রোগ শনাক্তকরণ অনেক নির্ভুল হয়।",
      "বিশেষজ্ঞ বা ভেটেরিনারি ডাক্তারের পরামর্শ ছাড়া নিজে থেকে অ্যান্টিবায়োটিক বা কড়া কীটনাশক দেবেন না।",
      "পাতার নিচের দিক এবং কাণ্ডের গোড়াও পরীক্ষা করুন—অনেক পোকা ও ছত্রাক সেখানেই লুকিয়ে থাকে।",
    ],
    cancelBtn: "বাতিল করুন",
    errorTitle: "সমস্যা হয়েছে",
    timeoutError:
      "উত্তর আসতে দেরি হচ্ছে—ইন্টারনেট দেখে আবার চেষ্টা করুন।",
    networkError:
      "ইন্টারনেট সংযোগ বা সার্ভারের সমস্যার কারণে বিশ্লেষণ করা যায়নি।",
    tooLargeError:
      "ছবি বা অডিও ফাইলটি অনেক বড়। ছোট করে আবার দিন।",
    genericError:
      "এই মুহূর্তে পরামর্শ তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
    tryAgainBtn: "আবার চেষ্টা করুন",
    understoodLabel: "আমরা যা বুঝেছি",
    possibleIssueLabel: "সম্ভাব্য সমস্যা",
    differentialIssuesLabel: "অন্যান্য সম্ভাবনা",
    followUpQuestionsLabel: "যাচাই করুন",
    zoonoticAlertTitle: "মানুষ ও পশুর স্বাস্থ্য সতর্কতা",
    biosecurityAlertTitle: "সংক্রামক রোগ ও খামার সুরক্ষা",
    whenToCallLabel: "কখন ডাক্তার বা কৃষি কর্মকর্তাকে ডাকবেন",
    listenBtn: "শুনে নিন",
    loadingListenBtn: "আওয়াজ তৈরি হচ্ছে...",
    playingListenBtn: "বাজছে… (থামাতে ট্যাপ করুন)",
    ttsErrorWarning:
      "এই মুহূর্তে ভয়েস শোনানো যাচ্ছে না। অনুগ্রহ করে লেখাটি পড়ে দেখুন।",
    ttsQuotaWarning:
      "আজকের ফ্রি ভয়েস সীমা (১০টি/দিন) শেষ হয়েছে। অনুগ্রহ করে লেখাটি পড়ে দেখুন।",
    urgentCalloutTitle: "জরুরি পরামর্শ প্রয়োজন",
    urgentCalloutSubtitle:
      "দেরি না করে সরকারি কৃষি কল সেন্টারে বা স্থানীয় পশুচিকিৎসকের সাথে যোগাযোগ করুন",
    call16123Btn: "কল করুন: ১৬১২৩ (কৃষি সেবা)",
    call16263Btn: "স্বাস্থ্য কল সেন্টার: ১৬২৬৩",
    newCheckBtn: "নতুন পরীক্ষা শুরু করুন",
    langChangedPrompt: "ভাষা পরিবর্তন হয়েছে। বাংলায় দেখতে চান?",
    regenerateInLangBtn: "বাংলায় দেখুন",
    helplinePromptPrefix: "জরুরি প্রয়োজনে কল করুন",
    helplineLinkLabel: "১৬১২৩ (কৃষি সেবা)",
    needsMoreInfoHeader: "আরও স্পষ্ট ছবি বা তথ্য দরকার",
    sourcesLabel: "তথ্যসূত্র (Google Search)",
    feedbackPrompt: "এই পরামর্শ কি সঠিক ছিল?",
    feedbackYesBtn: "হ্যাঁ",
    feedbackNoBtn: "না, ভুল ছিল",
    feedbackCorrectionLabel: "ডাক্তার বা কৃষি কর্মকর্তা কী রোগ বলেছিলেন?",
    feedbackCorrectionPlaceholder: "সঠিক রোগের নাম লিখুন...",
    feedbackSubmitBtn: "পাঠান",
    feedbackThanksYes: "ধন্যবাদ! আপনার মতামত সংরক্ষণ করা হয়েছে।",
    feedbackThanksCorrected: "ধন্যবাদ! ভবিষ্যতে আরও সঠিক পরামর্শ দিতে এটি মনে রাখা হবে।",
    feedbackError: "মতামত পাঠানো যায়নি। আবার চেষ্টা করুন।",
    disclaimerText:
      "এটি শুধুমাত্র প্রাথমিক এআই পরামর্শ—নিবন্ধিত পশুচিকিৎসক বা কৃষি কর্মকর্তার বিকল্প নয়।",
    sampleDemoLabel: "নমুনা পরীক্ষা করুন (১ ক্লিকে ডেমো)",
    sampleRiceBlast: "ধানের ব্লাস্ট",
    samplePotatoBlight: "আলুর মড়ক রোগ",
    sampleCattleLsd: "গরুর লাম্পি স্কিন",
    categories: {
      Cattle: "গরু",
      Goat: "ছাগল",
      Rice: "ধান",
      Vegetable: "সবজি",
      Poultry: "হাঁস-মুরগি",
      Crop: "ফসল",
      Livestock: "গবাদিপশু ও হাঁস-মুরগি",
      Unknown: "অস্পষ্ট",
    },
    severities: {
      Low: "কম ঝুঁকি",
      Moderate: "মাঝারি ঝুঁকি",
      Urgent: "জরুরি",
    },
    confidences: {
      High: "নিশ্চিত",
      Medium: "সম্ভাব্য",
      Low: "অনিশ্চিত",
    },
  },
  en: {
    appName: "KrishiAid",
    tagline: "Farm & Vet Triage",
    langLabelBn: "বাংলা",
    langLabelEn: "EN",
    themeToggleLabel: "Switch light or dark theme",
    quickSubjectLabel: "Subject",
    subjects: {
      cow: { label: "Cow", contextTag: "Subject: Cow / Cattle" },
      goat: { label: "Goat", contextTag: "Subject: Goat" },
      poultry: { label: "Poultry", contextTag: "Subject: Poultry / Chicken / Duck" },
      rice: { label: "Rice", contextTag: "Subject: Rice / Paddy crop" },
      veg: { label: "Vegetables", contextTag: "Subject: Vegetable crop" },
    },
    heroTitle: "What's wrong?",
    heroSubtitle: "Snap a photo or speak in any Bangla dialect",
    audioGuideBtn: "Listen",
    audioGuideLoadingBtn: "Loading...",
    audioGuideStopBtn: "Stop",
    audioGuideText:
      "Welcome to KrishiAid. Take a clear photo of your crop or animal, or tap Speak to describe the problem in your own dialect.",
    dismissWarningLabel: "Dismiss warning",
    photoTitle: "Add Photo",
    photoReadyBadge: "Ready",
    takePhotoBtn: "Take Photo",
    galleryBtn: "Library",
    replacePhotoBtn: "Replace",
    removePhotoBtn: "Remove",
    photoCompressing: "Preparing...",
    photoError: "Could not read this image. Please try another photo.",
    voiceTitle: "Speak",
    voiceHint: "Up to 60s",
    startRecordingBtn: "Speak",
    stopRecordingBtn: "Stop",
    rerecordBtn: "Redo",
    deleteAudioBtn: "Delete",
    recordingLimitHint: "60s",
    voicePreviewAudioLabel: "Recorded voice note",
    playVoiceBtn: "Play voice note",
    pauseVoiceBtn: "Pause voice note",
    seekVoiceSliderLabel: "Seek voice playback",
    micDeniedError:
      "Microphone permission denied. You can still use a photo or note.",
    micUnsupportedError:
      "Voice recording unsupported in this browser. Use photo or note.",
    micEmptyRecordingError:
      "No audio was captured. Please try again.",
    micRecordError:
      "Could not record voice.",
    notesLabel: "Quick Note",
    notesPlaceholder: "Add a quick note (optional)...",
    analyzeBtn: "Get Guidance",
    analyzingBtn: "AI Pipeline Running...",
    analyzingStageNoPhoto: "1. Extracting reported symptoms",
    analyzingStages: [
      "1. Vision & Symptom Extractor",
      "2. Live Google Search Research",
      "3. Self-Correction & Safety Critic",
      "4. Plain-Language Formatter",
    ],
    analyzingRunningBadge: "Active",
    loaderTouchHint: "Tap or drag inside the radar to pulse neural nodes",
    loaderPulseLabel: "Pulses",
    loaderAgentDetails: [
      "Extracting physical visual clues and checking photo clarity",
      "Cross-referencing live Google Search facts & past corrections",
      "Auditing symptom match and stripping unsafe chemical dosages",
      "Formatting clear, plain-language steps & escalation advice",
    ],
    loaderTipLabel: "Field Tip • Tap for next",
    loaderTips: [
      "Isolating symptomatic plants or livestock early slows down herd and field spread.",
      "Sharp daylight photos without shadows give much higher diagnostic accuracy.",
      "Avoid unprescribed antibiotics or heavy pesticide mixes before consulting an officer.",
      "Check leaf undersides and stem bases—many pests and fungal spores start there.",
    ],
    cancelBtn: "Cancel",
    errorTitle: "Something went wrong",
    timeoutError:
      "Request timed out. Please check your connection and try again.",
    networkError:
      "Network or server error. Please check your connection and try again.",
    tooLargeError:
      "Photo or audio is too large. Please try a smaller file.",
    genericError:
      "Could not generate guidance right now. Please try again.",
    tryAgainBtn: "Try again",
    understoodLabel: "What we understood",
    possibleIssueLabel: "Possible Issue",
    differentialIssuesLabel: "Also consider",
    followUpQuestionsLabel: "Quick checks",
    zoonoticAlertTitle: "Human & Animal Safety Alert",
    biosecurityAlertTitle: "Contagious Disease & Farm Biosecurity",
    whenToCallLabel: "When to Call a Vet or Officer",
    listenBtn: "Listen",
    loadingListenBtn: "Preparing voice...",
    playingListenBtn: "Playing… (Tap to stop)",
    ttsErrorWarning:
      "Could not load voice audio right now. Please read the guidance below.",
    ttsQuotaWarning:
      "Daily free voice limit (10/day) reached on this API key. Please read the guidance below.",
    urgentCalloutTitle: "Urgent Attention Needed",
    urgentCalloutSubtitle:
      "Contact your local vet, Upazila Agriculture Officer, or call Krishi Call Center",
    call16123Btn: "Call 16123 (Krishi Helpline)",
    call16263Btn: "Health Helpline: 16263",
    newCheckBtn: "Start New Check",
    langChangedPrompt: "Language changed. Show in English?",
    regenerateInLangBtn: "Show in English",
    helplinePromptPrefix: "Emergency? Call",
    helplineLinkLabel: "16123 (Krishi Helpline)",
    needsMoreInfoHeader: "Need Clearer Photo or Details",
    sourcesLabel: "Verified Sources",
    feedbackPrompt: "Was this accurate?",
    feedbackYesBtn: "Yes",
    feedbackNoBtn: "No, wrong",
    feedbackCorrectionLabel: "What did the expert/vet say it actually was?",
    feedbackCorrectionPlaceholder: "Enter actual disease or issue...",
    feedbackSubmitBtn: "Save Correction",
    feedbackThanksYes: "Thanks! Glad this helped.",
    feedbackThanksCorrected: "Thanks! Saved so KrishiAid learns for future cases.",
    feedbackError: "Could not save feedback. Please try again.",
    disclaimerText:
      "AI triage guidance only—not a substitute for a licensed vet or agricultural officer.",
    sampleDemoLabel: "Try Sample (1-tap demo)",
    sampleRiceBlast: "Rice Blast",
    samplePotatoBlight: "Potato Late Blight",
    sampleCattleLsd: "Cattle LSD",
    categories: {
      Cattle: "Cattle",
      Goat: "Goat",
      Rice: "Rice",
      Vegetable: "Vegetable",
      Poultry: "Poultry",
      Crop: "Crop",
      Livestock: "Livestock",
      Unknown: "Unknown",
    },
    severities: {
      Low: "Low Risk",
      Moderate: "Moderate",
      Urgent: "Urgent",
    },
    confidences: {
      High: "High",
      Medium: "Medium",
      Low: "Low",
    },
  },
};

export function formatImmediateStepsLabel(count: number, lang: Language): string {
  const numStr = formatNumberForLang(count, lang);
  if (lang === "bn") {
    return `এখনই করণীয় (${numStr}টি ধাপ)`;
  }
  return count === 1
    ? `Immediate Steps (${numStr} Action)`
    : `Immediate Steps (${numStr} Actions)`;
}
