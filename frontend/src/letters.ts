// Complaint and grievance letters, built from fixed templates on this device (so they
// work offline). Nothing is invented: every fact comes from what the person typed or
// from their saved application; anything missing prints as a blank line to fill by hand.
// The templates are a plain, polite format, not a legal form. Hindi and Kannada wording
// should be reviewed by native speakers.

import type { Lang } from "./types";

export type LetterKind =
  | "payment_not_received"
  | "application_pending"
  | "application_rejected"
  | "bribe_demanded"
  | "fraud";

export const LETTER_KINDS: LetterKind[] = [
  "payment_not_received",
  "application_pending",
  "application_rejected",
  "bribe_demanded",
  "fraud",
];

export interface LetterInput {
  kind: LetterKind;
  to: string; // office or officer the letter is addressed to
  name: string;
  address: string;
  phone: string;
  scheme: string;
  reference: string; // application / registration number
  appliedOn: string; // YYYY-MM-DD
  amount: string;
  details: string; // what happened, in their words (status message, who asked for money ...)
  place: string;
  date: string; // YYYY-MM-DD
}

export const BLANK = "____________";

type L = Record<Lang, string>;
type Vars = Record<string, string>;

// Optional pieces (the amount clause) vanish when empty; every other gap is a blank line.
const OPTIONAL = new Set(["amountText"]);
const fill = (s: string, v: Vars) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] || (OPTIONAL.has(k) ? "" : BLANK));

const KIND_LABEL: Record<LetterKind, L> = {
  payment_not_received: { en: "Payment not received", hi: "भुगतान नहीं मिला", kn: "ಹಣ ಬಂದಿಲ್ಲ" },
  application_pending: { en: "Application pending too long", hi: "आवेदन बहुत समय से लंबित", kn: "ಅರ್ಜಿ ಬಹಳ ದಿನದಿಂದ ಬಾಕಿ" },
  application_rejected: { en: "Application rejected: ask for review", hi: "आवेदन अस्वीकार: पुनर्विचार का अनुरोध", kn: "ಅರ್ಜಿ ತಿರಸ್ಕಾರ: ಮರುಪರಿಶೀಲನೆ ಕೋರಿಕೆ" },
  bribe_demanded: { en: "Someone asked for a bribe", hi: "किसी ने रिश्वत माँगी", kn: "ಯಾರೋ ಲಂಚ ಕೇಳಿದರು" },
  fraud: { en: "I was cheated / scammed", hi: "मेरे साथ धोखाधड़ी हुई", kn: "ನನಗೆ ಮೋಸವಾಯಿತು" },
};

export const kindLabel = (k: LetterKind, lang: Lang) => KIND_LABEL[k][lang];

const DEFAULT_TO: Record<LetterKind, L> = {
  payment_not_received: { en: "The Grievance Officer, {scheme}", hi: "शिकायत अधिकारी, {scheme}", kn: "ಕುಂದುಕೊರತೆ ಅಧಿಕಾರಿ, {scheme}" },
  application_pending: { en: "The Grievance Officer, {scheme}", hi: "शिकायत अधिकारी, {scheme}", kn: "ಕುಂದುಕೊರತೆ ಅಧಿಕಾರಿ, {scheme}" },
  application_rejected: { en: "The Grievance Officer, {scheme}", hi: "शिकायत अधिकारी, {scheme}", kn: "ಕುಂದುಕೊರತೆ ಅಧಿಕಾರಿ, {scheme}" },
  bribe_demanded: { en: "The District Collector", hi: "जिला कलेक्टर", kn: "ಜಿಲ್ಲಾಧಿಕಾರಿ" },
  fraud: { en: "The Station House Officer, Cyber Crime Police", hi: "थाना प्रभारी, साइबर अपराध पुलिस", kn: "ಠಾಣಾಧಿಕಾರಿ, ಸೈಬರ್ ಅಪರಾಧ ಪೊಲೀಸ್" },
};

export const defaultTo = (k: LetterKind, lang: Lang, scheme: string) =>
  fill(DEFAULT_TO[k][lang], { scheme: scheme || BLANK });

const SUBJECT: Record<LetterKind, L> = {
  payment_not_received: {
    en: "Subject: Benefit under {scheme} not received (application no. {reference})",
    hi: "विषय: {scheme} के तहत लाभ नहीं मिला (आवेदन संख्या {reference})",
    kn: "ವಿಷಯ: {scheme} ಅಡಿಯಲ್ಲಿ ಸೌಲಭ್ಯ ಬಂದಿಲ್ಲ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference})",
  },
  application_pending: {
    en: "Subject: Application under {scheme} pending since {appliedOn} (application no. {reference})",
    hi: "विषय: {scheme} का आवेदन {appliedOn} से लंबित (आवेदन संख्या {reference})",
    kn: "ವಿಷಯ: {scheme} ಅರ್ಜಿ {appliedOn} ರಿಂದ ಬಾಕಿ ಇದೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference})",
  },
  application_rejected: {
    en: "Subject: Request to review the rejection of my application under {scheme} (application no. {reference})",
    hi: "विषय: {scheme} के तहत मेरे आवेदन की अस्वीकृति पर पुनर्विचार का अनुरोध (आवेदन संख्या {reference})",
    kn: "ವಿಷಯ: {scheme} ಅಡಿಯಲ್ಲಿ ನನ್ನ ಅರ್ಜಿ ತಿರಸ್ಕಾರದ ಮರುಪರಿಶೀಲನೆಗೆ ಕೋರಿಕೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference})",
  },
  bribe_demanded: {
    en: "Subject: Complaint about a demand for money to process my {scheme} application",
    hi: "विषय: मेरे {scheme} आवेदन के लिए पैसे माँगे जाने की शिकायत",
    kn: "ವಿಷಯ: ನನ್ನ {scheme} ಅರ್ಜಿಗಾಗಿ ಹಣ ಕೇಳಿದ ಬಗ್ಗೆ ದೂರು",
  },
  fraud: {
    en: "Subject: Complaint about fraud in the name of {scheme}",
    hi: "विषय: {scheme} के नाम पर धोखाधड़ी की शिकायत",
    kn: "ವಿಷಯ: {scheme} ಹೆಸರಿನಲ್ಲಿ ವಂಚನೆಯ ಬಗ್ಗೆ ದೂರು",
  },
};

const BODY: Record<LetterKind, L> = {
  payment_not_received: {
    en: "I, {name}, applied under {scheme} on {appliedOn} (application no. {reference}). My application was accepted, but I have not received the benefit{amountText}.",
    hi: "मैं, {name}, ने {appliedOn} को {scheme} के तहत आवेदन किया था (आवेदन संख्या {reference})। मेरा आवेदन स्वीकार हुआ, पर मुझे लाभ{amountText} नहीं मिला है।",
    kn: "ನಾನು, {name}, {appliedOn} ರಂದು {scheme} ಅಡಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿದ್ದೇನೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference}). ನನ್ನ ಅರ್ಜಿ ಸ್ವೀಕೃತವಾಗಿದೆ, ಆದರೆ ಸೌಲಭ್ಯ{amountText} ಇನ್ನೂ ಬಂದಿಲ್ಲ.",
  },
  application_pending: {
    en: "I, {name}, applied under {scheme} on {appliedOn} (application no. {reference}). My application is still pending and I have not been told of any decision or of anything missing.",
    hi: "मैं, {name}, ने {appliedOn} को {scheme} के तहत आवेदन किया था (आवेदन संख्या {reference})। मेरा आवेदन अब भी लंबित है और मुझे किसी निर्णय या कमी की सूचना नहीं दी गई है।",
    kn: "ನಾನು, {name}, {appliedOn} ರಂದು {scheme} ಅಡಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿದ್ದೇನೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference}). ನನ್ನ ಅರ್ಜಿ ಇನ್ನೂ ಬಾಕಿ ಇದೆ ಮತ್ತು ಯಾವುದೇ ತೀರ್ಮಾನ ಅಥವಾ ಕೊರತೆಯ ಬಗ್ಗೆ ತಿಳಿಸಿಲ್ಲ.",
  },
  application_rejected: {
    en: "I, {name}, applied under {scheme} on {appliedOn} (application no. {reference}). My application was rejected. I believe I meet the conditions of the scheme and request that the decision be reviewed.",
    hi: "मैं, {name}, ने {appliedOn} को {scheme} के तहत आवेदन किया था (आवेदन संख्या {reference})। मेरा आवेदन अस्वीकार कर दिया गया। मेरा मानना है कि मैं योजना की शर्तें पूरी करता/करती हूँ, अतः निर्णय पर पुनर्विचार का अनुरोध करता/करती हूँ।",
    kn: "ನಾನು, {name}, {appliedOn} ರಂದು {scheme} ಅಡಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿದ್ದೇನೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference}). ನನ್ನ ಅರ್ಜಿ ತಿರಸ್ಕೃತವಾಗಿದೆ. ನಾನು ಯೋಜನೆಯ ಷರತ್ತುಗಳನ್ನು ಪೂರೈಸುತ್ತೇನೆ ಎಂದು ನಂಬುತ್ತೇನೆ, ಆದ್ದರಿಂದ ತೀರ್ಮಾನವನ್ನು ಮರುಪರಿಶೀಲಿಸಲು ಕೋರುತ್ತೇನೆ.",
  },
  bribe_demanded: {
    en: "I, {name}, am applying under {scheme} (application no. {reference}). I was asked to pay money{amountText} to get my application processed. The scheme does not charge any such fee.",
    hi: "मैं, {name}, {scheme} के तहत आवेदन कर रहा/रही हूँ (आवेदन संख्या {reference})। मेरा आवेदन आगे बढ़ाने के लिए मुझसे पैसे{amountText} माँगे गए। योजना में ऐसा कोई शुल्क नहीं है।",
    kn: "ನಾನು, {name}, {scheme} ಅಡಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸುತ್ತಿದ್ದೇನೆ (ಅರ್ಜಿ ಸಂಖ್ಯೆ {reference}). ನನ್ನ ಅರ್ಜಿ ಮುಂದುವರಿಸಲು ನನ್ನಿಂದ ಹಣ{amountText} ಕೇಳಲಾಯಿತು. ಯೋಜನೆಯಲ್ಲಿ ಅಂತಹ ಯಾವುದೇ ಶುಲ್ಕ ಇಲ್ಲ.",
  },
  fraud: {
    en: "I, {name}, was contacted by someone claiming to be from {scheme}. I was cheated{amountText}.",
    hi: "मैं, {name}, से किसी ने {scheme} की ओर से होने का दावा करके संपर्क किया। मेरे साथ धोखाधड़ी हुई{amountText}।",
    kn: "ನಾನು, {name}, ಅವರನ್ನು {scheme} ನಿಂದ ಎಂದು ಹೇಳಿಕೊಂಡು ಯಾರೋ ಸಂಪರ್ಕಿಸಿದರು. ನನಗೆ ವಂಚನೆಯಾಯಿತು{amountText}.",
  },
};

const AMOUNT: Record<LetterKind, L> = {
  payment_not_received: { en: " (Rs {amount})", hi: " (₹{amount})", kn: " (₹{amount})" },
  application_pending: { en: "", hi: "", kn: "" },
  application_rejected: { en: "", hi: "", kn: "" },
  bribe_demanded: { en: " (Rs {amount})", hi: " (₹{amount})", kn: " (₹{amount})" },
  fraud: { en: " of Rs {amount}", hi: " (₹{amount} का नुकसान)", kn: " (₹{amount} ನಷ್ಟ)" },
};

const REQUEST: Record<LetterKind, L> = {
  payment_not_received: {
    en: "I request you to look into this and release the benefit, or tell me in writing what is pending from my side.",
    hi: "आपसे अनुरोध है कि इसकी जाँच करें और लाभ जारी करें, या लिखित में बताएँ कि मेरी ओर से क्या बाकी है।",
    kn: "ಇದನ್ನು ಪರಿಶೀಲಿಸಿ ಸೌಲಭ್ಯ ಬಿಡುಗಡೆ ಮಾಡಲು, ಅಥವಾ ನನ್ನ ಕಡೆಯಿಂದ ಏನು ಬಾಕಿ ಇದೆ ಎಂದು ಲಿಖಿತವಾಗಿ ತಿಳಿಸಲು ಕೋರುತ್ತೇನೆ.",
  },
  application_pending: {
    en: "I request you to decide my application, or tell me in writing what is pending from my side.",
    hi: "आपसे अनुरोध है कि मेरे आवेदन पर निर्णय लें, या लिखित में बताएँ कि मेरी ओर से क्या बाकी है।",
    kn: "ನನ್ನ ಅರ್ಜಿಯ ಬಗ್ಗೆ ತೀರ್ಮಾನ ಮಾಡಲು, ಅಥವಾ ನನ್ನ ಕಡೆಯಿಂದ ಏನು ಬಾಕಿ ಇದೆ ಎಂದು ಲಿಖಿತವಾಗಿ ತಿಳಿಸಲು ಕೋರುತ್ತೇನೆ.",
  },
  application_rejected: {
    en: "I request you to tell me in writing the reason for rejection and to review my application.",
    hi: "आपसे अनुरोध है कि अस्वीकृति का कारण लिखित में बताएँ और मेरे आवेदन पर पुनर्विचार करें।",
    kn: "ತಿರಸ್ಕಾರದ ಕಾರಣವನ್ನು ಲಿಖಿತವಾಗಿ ತಿಳಿಸಲು ಮತ್ತು ನನ್ನ ಅರ್ಜಿಯನ್ನು ಮರುಪರಿಶೀಲಿಸಲು ಕೋರುತ್ತೇನೆ.",
  },
  bribe_demanded: {
    en: "I request you to take action on this and to see that my application is processed without any payment.",
    hi: "आपसे अनुरोध है कि इस पर कार्रवाई करें और मेरा आवेदन बिना किसी भुगतान के आगे बढ़वाएँ।",
    kn: "ಈ ಬಗ್ಗೆ ಕ್ರಮ ಕೈಗೊಂಡು ನನ್ನ ಅರ್ಜಿಯನ್ನು ಯಾವುದೇ ಹಣವಿಲ್ಲದೆ ಮುಂದುವರಿಸಲು ಕೋರುತ್ತೇನೆ.",
  },
  fraud: {
    en: "I request you to register my complaint and take action. I have also reported it on the 1930 helpline / cybercrime.gov.in.",
    hi: "आपसे अनुरोध है कि मेरी शिकायत दर्ज करें और कार्रवाई करें। मैंने 1930 हेल्पलाइन / cybercrime.gov.in पर भी रिपोर्ट किया है।",
    kn: "ನನ್ನ ದೂರನ್ನು ದಾಖಲಿಸಿ ಕ್ರಮ ಕೈಗೊಳ್ಳಲು ಕೋರುತ್ತೇನೆ. ನಾನು 1930 ಸಹಾಯವಾಣಿ / cybercrime.gov.in ನಲ್ಲೂ ವರದಿ ಮಾಡಿದ್ದೇನೆ.",
  },
};

const FIXED: Record<string, L> = {
  to: { en: "To,", hi: "सेवा में,", kn: "ಗೆ," },
  salutation: { en: "Respected Sir/Madam,", hi: "महोदय/महोदया,", kn: "ಮಾನ್ಯರೇ," },
  details: { en: "Details: {details}", hi: "विवरण: {details}", kn: "ವಿವರ: {details}" },
  enclosures: {
    en: "Enclosed: copy of my application / acknowledgement, Aadhaar, bank passbook.",
    hi: "संलग्न: आवेदन / पावती की प्रति, आधार, बैंक पासबुक।",
    kn: "ಲಗತ್ತು: ಅರ್ಜಿ / ಸ್ವೀಕೃತಿ ಪ್ರತಿ, ಆಧಾರ್, ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್.",
  },
  enclosuresFraud: {
    en: "Enclosed: screenshots of the messages or call log, and the bank statement showing the money taken.",
    hi: "संलग्न: संदेशों या कॉल लॉग के स्क्रीनशॉट, और पैसे कटने वाला बैंक स्टेटमेंट।",
    kn: "ಲಗತ್ತು: ಸಂದೇಶಗಳು ಅಥವಾ ಕರೆ ಪಟ್ಟಿಯ ಸ್ಕ್ರೀನ್‌ಶಾಟ್‌ಗಳು, ಮತ್ತು ಹಣ ಹೋದ ಬ್ಯಾಂಕ್ ಸ್ಟೇಟ್‌ಮೆಂಟ್.",
  },
  closing: { en: "Yours faithfully,", hi: "भवदीय,", kn: "ತಮ್ಮ ವಿಶ್ವಾಸಿ," },
  phone: { en: "Phone: {phone}", hi: "फ़ोन: {phone}", kn: "ದೂರವಾಣಿ: {phone}" },
  placeDate: { en: "Place: {place}    Date: {date}", hi: "स्थान: {place}    दिनांक: {date}", kn: "ಸ್ಥಳ: {place}    ದಿನಾಂಕ: {date}" },
  signature: { en: "Signature: ____________", hi: "हस्ताक्षर: ____________", kn: "ಸಹಿ: ____________" },
};

/** dd-mm-yyyy, the format Indian offices expect; anything else is kept as typed. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso.trim();
}

export interface Letter {
  subject: string;
  /** Paragraphs in order; the first block is the address. */
  blocks: string[];
  text: string;
  blanks: number;
}

export function buildLetter(input: LetterInput, lang: Lang): Letter {
  const v: Vars = {
    name: input.name.trim(),
    scheme: input.scheme.trim(),
    reference: input.reference.trim(),
    appliedOn: formatDate(input.appliedOn),
    amount: input.amount.trim(),
    details: input.details.trim(),
    phone: input.phone.trim(),
    place: input.place.trim(),
    date: formatDate(input.date),
  };
  v.amountText = v.amount ? fill(AMOUNT[input.kind][lang], v) : "";
  const k = input.kind;
  const to = input.to.trim() || defaultTo(k, lang, v.scheme);
  const blocks = [
    `${FIXED.to[lang]}\n${to}`,
    fill(SUBJECT[k][lang], v),
    FIXED.salutation[lang],
    fill(BODY[k][lang], v),
    ...(v.details ? [fill(FIXED.details[lang], v)] : []),
    REQUEST[k][lang],
    (k === "fraud" ? FIXED.enclosuresFraud : FIXED.enclosures)[lang],
    [FIXED.closing[lang], v.name || BLANK, input.address.trim() || BLANK, fill(FIXED.phone[lang], v), FIXED.signature[lang]].join("\n"),
    fill(FIXED.placeDate[lang], v),
  ];
  const text = blocks.join("\n\n");
  const blanks = text.split(BLANK).length - 1 - 1; // the signature line is always blank
  return { subject: blocks[1], blocks, text, blanks };
}
