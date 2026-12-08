import type { Lang } from "./types";

// UI strings. Hindi/Kannada wording should be reviewed by native speakers.
const STRINGS = {
  appName: { en: "Scheme Compass", hi: "स्कीम कम्पास", kn: "ಸ್ಕೀಮ್ ಕಂಪಾಸ್" },
  notice: {
    en: "Information may be incomplete. Confirm with your local office before applying.",
    hi: "जानकारी अधूरी हो सकती है। आवेदन से पहले अपने स्थानीय कार्यालय से पुष्टि करें।",
    kn: "ಮಾಹಿತಿ ಅಪೂರ್ಣವಾಗಿರಬಹುದು. ಅರ್ಜಿ ಸಲ್ಲಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕಚೇರಿಯಲ್ಲಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
  },
  tagline: {
    en: "Find the welfare schemes you can get, and exactly what to do next.",
    hi: "जानिए कौन-सी सरकारी योजनाएँ आपको मिल सकती हैं, और आगे क्या करना है।",
    kn: "ನಿಮಗೆ ಸಿಗುವ ಕಲ್ಯಾಣ ಯೋಜನೆಗಳನ್ನು ತಿಳಿಯಿರಿ, ಮತ್ತು ಮುಂದೆ ಏನು ಮಾಡಬೇಕು ಎಂದು ನೋಡಿ.",
  },
  seeResults: { en: "See results", hi: "परिणाम देखें", kn: "ಫಲಿತಾಂಶ ನೋಡಿ" },
  progress: { en: "{n} of {m} done", hi: "{m} में से {n} पूरे", kn: "{m} ರಲ್ಲಿ {n} ಮುಗಿದಿದೆ" },
  assistantName: { en: "Compass", hi: "कम्पास", kn: "ಕಂಪಾಸ್" },
  docsHint: {
    en: "We compare names, dates of birth, gender and address across your documents: the most common reasons forms get rejected.",
    hi: "हम आपके दस्तावेज़ों में नाम, जन्मतिथि, लिंग और पता मिलाते हैं, जो फ़ॉर्म अस्वीकार होने के सबसे आम कारण हैं।",
    kn: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಹೆಸರು, ಜನ್ಮದಿನಾಂಕ, ಲಿಂಗ ಮತ್ತು ವಿಳಾಸವನ್ನು ಹೋಲಿಸುತ್ತೇವೆ: ಅರ್ಜಿ ತಿರಸ್ಕಾರಕ್ಕೆ ಇವೇ ಸಾಮಾನ್ಯ ಕಾರಣಗಳು.",
  },
  planHint: {
    en: "Documents come first, in the order you need them. Tick each step as you finish it.",
    hi: "पहले दस्तावेज़, उसी क्रम में जिसमें उनकी ज़रूरत है। हर क़दम पूरा होने पर टिक करें।",
    kn: "ಮೊದಲು ದಾಖಲೆಗಳು, ಅಗತ್ಯವಿರುವ ಕ್ರಮದಲ್ಲಿ. ಪ್ರತಿ ಹಂತ ಮುಗಿದಾಗ ಟಿಕ್ ಮಾಡಿ.",
  },
  rulesChecked: { en: "Rules checked", hi: "जाँचे गए नियम", kn: "ಪರಿಶೀಲಿಸಿದ ನಿಯಮಗಳು" },
  askTitle: { en: "A few quick questions", hi: "कुछ छोटे सवाल", kn: "ಕೆಲವು ಸಣ್ಣ ಪ್ರಶ್ನೆಗಳು" },
  fieldName: { en: "Name", hi: "नाम", kn: "ಹೆಸರು" },
  fieldDob: { en: "Date of birth", hi: "जन्मतिथि", kn: "ಜನ್ಮ ದಿನಾಂಕ" },
  fieldGender: { en: "Gender", hi: "लिंग", kn: "ಲಿಂಗ" },
  fieldAddress: { en: "Address", hi: "पता", kn: "ವಿಳಾಸ" },
  tabChat: { en: "Chat", hi: "बातचीत", kn: "ಸಂಭಾಷಣೆ" },
  tabResults: { en: "Results", hi: "परिणाम", kn: "ಫಲಿತಾಂಶ" },
  tabPlan: { en: "Plan", hi: "प्लान", kn: "ಪ್ಲಾನ್" },
  tabDocuments: { en: "Documents", hi: "दस्तावेज़", kn: "ದಾಖಲೆಗಳು" },
  language: { en: "Language", hi: "भाषा", kn: "ಭಾಷೆ" },
  send: { en: "Send", hi: "भेजें", kn: "ಕಳುಹಿಸಿ" },
  typeMessage: { en: "Type your message", hi: "अपना संदेश लिखें", kn: "ನಿಮ್ಮ ಸಂದೇಶ ಬರೆಯಿರಿ" },
  yes: { en: "Yes", hi: "हाँ", kn: "ಹೌದು" },
  no: { en: "No", hi: "नहीं", kn: "ಇಲ್ಲ" },
  answer: { en: "Answer", hi: "उत्तर दें", kn: "ಉತ್ತರಿಸಿ" },
  eligible: { en: "Eligible", hi: "पात्र", kn: "ಅರ್ಹ" },
  needs_info: { en: "Need more information", hi: "और जानकारी चाहिए", kn: "ಇನ್ನಷ್ಟು ಮಾಹಿತಿ ಬೇಕು" },
  ineligible: { en: "Not eligible", hi: "पात्र नहीं", kn: "ಅರ್ಹರಲ್ಲ" },
  verified: { en: "Verified", hi: "सत्यापित", kn: "ಪರಿಶೀಲಿತ" },
  notVerified: { en: "Not verified", hi: "असत्यापित", kn: "ಪರಿಶೀಲಿಸಿಲ್ಲ" },
  showRules: { en: "Show rule-by-rule check", hi: "हर नियम की जाँच देखें", kn: "ಪ್ರತಿ ನಿಯಮದ ಪರಿಶೀಲನೆ ನೋಡಿ" },
  source: { en: "Source", hi: "स्रोत", kn: "ಮೂಲ" },
  clauseTodo: { en: "clause not yet verified", hi: "धारा अभी सत्यापित नहीं", kn: "ವಿಧಿ ಇನ್ನೂ ಪರಿಶೀಲಿಸಿಲ್ಲ" },
  missingInfo: { en: "Still needed", hi: "अभी चाहिए", kn: "ಇನ್ನೂ ಬೇಕು" },
  almost: { en: "Almost eligible", hi: "लगभग पात्र", kn: "ಬಹುತೇಕ ಅರ್ಹ" },
  fixable: { en: "You can change this", hi: "आप इसे बदल सकते हैं", kn: "ಇದನ್ನು ನೀವು ಬದಲಾಯಿಸಬಹುದು" },
  noResults: {
    en: "No results yet. Start in the Chat tab.",
    hi: "अभी कोई परिणाम नहीं। बातचीत टैब से शुरू करें।",
    kn: "ಇನ್ನೂ ಫಲಿತಾಂಶವಿಲ್ಲ. ಸಂಭಾಷಣೆ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ಪ್ರಾರಂಭಿಸಿ.",
  },
  makePlan: { en: "Make my plan", hi: "मेरा प्लान बनाओ", kn: "ನನ್ನ ಪ್ಲಾನ್ ಮಾಡಿ" },
  planEmpty: {
    en: "No eligible schemes yet, so there is no plan.",
    hi: "अभी कोई पात्र योजना नहीं, इसलिए प्लान नहीं है।",
    kn: "ಇನ್ನೂ ಅರ್ಹ ಯೋಜನೆಗಳಿಲ್ಲ, ಆದ್ದರಿಂದ ಪ್ಲಾನ್ ಇಲ್ಲ.",
  },
  documentsFirst: { en: "Documents to get", hi: "प्राप्त करने के दस्तावेज़", kn: "ಪಡೆಯಬೇಕಾದ ದಾಖಲೆಗಳು" },
  schemesThen: { en: "Then enroll / apply", hi: "फिर नामांकन / आवेदन", kn: "ನಂತರ ನೋಂದಣಿ / ಅರ್ಜಿ" },
  from: { en: "From", hi: "कहाँ से", kn: "ಎಲ್ಲಿಂದ" },
  prerequisite: { en: "needed first", hi: "पहले ज़रूरी", kn: "ಮೊದಲು ಅಗತ್ಯ" },
  addDocument: { en: "Add document", hi: "दस्तावेज़ जोड़ें", kn: "ದಾಖಲೆ ಸೇರಿಸಿ" },
  removeDocument: { en: "Remove", hi: "हटाएँ", kn: "ತೆಗೆದುಹಾಕಿ" },
  documentType: { en: "Document type", hi: "दस्तावेज़ का प्रकार", kn: "ದಾಖಲೆಯ ಪ್ರಕಾರ" },
  pasteText: {
    en: "Or paste the document text instead (needs an API key)",
    hi: "या दस्तावेज़ का टेक्स्ट पेस्ट करें (API key चाहिए)",
    kn: "ಅಥವಾ ದಾಖಲೆಯ ಪಠ್ಯ ಅಂಟಿಸಿ (API key ಬೇಕು)",
  },
  whose: { en: "Whose document?", hi: "किसका दस्तावेज़?", kn: "ಯಾರ ದಾಖಲೆ?" },
  applicant: { en: "Applicant", hi: "आवेदक", kn: "ಅರ್ಜಿದಾರ" },
  child: { en: "Child", hi: "बच्चा", kn: "ಮಗು" },
  check: { en: "Check documents", hi: "दस्तावेज़ जाँचें", kn: "ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ" },
  ready: { en: "Ready to submit", hi: "जमा करने के लिए तैयार", kn: "ಸಲ್ಲಿಸಲು ಸಿದ್ಧ" },
  notReady: { en: "Fix before submitting", hi: "जमा करने से पहले ठीक करें", kn: "ಸಲ್ಲಿಸುವ ಮೊದಲು ಸರಿಪಡಿಸಿ" },
  error: { en: "Error", hi: "त्रुटि", kn: "ದೋಷ" },
  warning: { en: "Warning", hi: "चेतावनी", kn: "ಎಚ್ಚರಿಕೆ" },
  noFindings: { en: "No problems found.", hi: "कोई समस्या नहीं मिली।", kn: "ಯಾವುದೇ ಸಮಸ್ಯೆ ಕಂಡುಬಂದಿಲ್ಲ." },
  loading: { en: "Working…", hi: "काम चल रहा है…", kn: "ಕೆಲಸ ನಡೆಯುತ್ತಿದೆ…" },
  deadlinesTitle: { en: "Don't miss these deadlines", hi: "ये समय-सीमाएँ न चूकें", kn: "ಈ ಗಡುವುಗಳನ್ನು ತಪ್ಪಿಸಿಕೊಳ್ಳಬೇಡಿ" },
  deadline_age: {
    en: "Join before you turn {at}",
    hi: "{at} वर्ष के होने से पहले जुड़ें",
    kn: "{at} ವರ್ಷ ತುಂಬುವ ಮೊದಲು ಸೇರಿ",
  },
  deadline_daughter_age: {
    en: "Open the account before your daughter turns {at}",
    hi: "बेटी के {at} वर्ष की होने से पहले खाता खोलें",
    kn: "ಮಗಳಿಗೆ {at} ವರ್ಷ ತುಂಬುವ ಮೊದಲು ಖಾತೆ ತೆರೆಯಿರಿ",
  },
  deadline_generic: { en: "{rule}", hi: "{rule}", kn: "{rule}" },
  yearsLeft: {
    en: "within {n} year(s)",
    hi: "{n} वर्ष के भीतर",
    kn: "{n} ವರ್ಷದೊಳಗೆ",
  },
  yr: { en: "yr", hi: "वर्ष", kn: "ವರ್ಷ" },
  urgent: { en: "Act now", hi: "अभी करें", kn: "ಈಗಲೇ ಮಾಡಿ" },
  soon: { en: "Soon", hi: "जल्द", kn: "ಶೀಘ್ರದಲ್ಲಿ" },
  later: { en: "Plan ahead", hi: "पहले से योजना बनाएँ", kn: "ಮುಂಚಿತವಾಗಿ ಯೋಜಿಸಿ" },
  startOver: { en: "Start over", hi: "फिर से शुरू करें", kn: "ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ" },
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey, lang: Lang, vars?: Record<string, string | number>): string {
  let s: string = STRINGS[key][lang] ?? STRINGS[key].en;
  for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, String(v));
  return s;
}

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "kn", label: "ಕನ್ನಡ" },
];
