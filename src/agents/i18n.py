"""User-facing reply templates in English, Hindi and Kannada.

Status lines are produced from engine output with these templates (not by an LLM),
so the reply can never contradict the rule engine. Hindi/Kannada wording should be
reviewed by native speakers.
"""

from __future__ import annotations

LANGS = ("en", "hi", "kn")

T: dict[str, dict[str, str]] = {
    "notice": {
        "en": "Information may be incomplete. Confirm with your local office before applying.",
        "hi": "जानकारी अधूरी हो सकती है। आवेदन से पहले अपने स्थानीय कार्यालय से पुष्टि करें।",
        "kn": "ಮಾಹಿತಿ ಅಪೂರ್ಣವಾಗಿರಬಹುದು. ಅರ್ಜಿ ಸಲ್ಲಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕಚೇರಿಯಲ್ಲಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
    },
    "greeting": {
        "en": "Hello! Tell me a little about yourself (age, state, work, family) and I'll check which schemes you can get.",
        "hi": "नमस्ते! अपने बारे में थोड़ा बताइए (उम्र, राज्य, काम, परिवार), मैं देखूँगा कि आपको कौन-सी योजनाएँ मिल सकती हैं।",
        "kn": "ನಮಸ್ಕಾರ! ನಿಮ್ಮ ಬಗ್ಗೆ ಸ್ವಲ್ಪ ಹೇಳಿ (ವಯಸ್ಸು, ರಾಜ್ಯ, ಕೆಲಸ, ಕುಟುಂಬ), ನಿಮಗೆ ಯಾವ ಯೋಜನೆಗಳು ಸಿಗಬಹುದು ಎಂದು ನೋಡುತ್ತೇನೆ.",
    },
    "eligible": {
        "en": "You appear eligible for",
        "hi": "आप इनके लिए पात्र लगते हैं",
        "kn": "ನೀವು ಇವುಗಳಿಗೆ ಅರ್ಹರಾಗಿರುವಂತೆ ಕಾಣುತ್ತದೆ",
    },
    "needs_info": {
        "en": "I need more information for",
        "hi": "इनके लिए मुझे और जानकारी चाहिए",
        "kn": "ಇವುಗಳಿಗೆ ನನಗೆ ಇನ್ನಷ್ಟು ಮಾಹಿತಿ ಬೇಕು",
    },
    "ineligible": {
        "en": "You do not appear eligible for",
        "hi": "आप इनके लिए पात्र नहीं लगते",
        "kn": "ನೀವು ಇವುಗಳಿಗೆ ಅರ್ಹರಲ್ಲ ಎಂದು ಕಾಣುತ್ತದೆ",
    },
    "near_miss": {
        "en": "Almost: {scheme} - only one requirement is not met: {rule}",
        "hi": "लगभग: {scheme} - केवल एक शर्त पूरी नहीं होती: {rule}",
        "kn": "ಬಹುತೇಕ: {scheme} - ಕೇವಲ ಒಂದು ಷರತ್ತು ಪೂರೈಸಿಲ್ಲ: {rule}",
    },
    "deadlines": {
        "en": "Don't miss these deadlines",
        "hi": "ये समय-सीमाएँ न चूकें",
        "kn": "ಈ ಗಡುವುಗಳನ್ನು ತಪ್ಪಿಸಿಕೊಳ್ಳಬೇಡಿ",
    },
    "deadline_age": {
        "en": "{scheme}: you can join only until you turn {at} (within {years} year(s))",
        "hi": "{scheme}: आप केवल {at} वर्ष के होने तक ही जुड़ सकते हैं ({years} वर्ष के भीतर)",
        "kn": "{scheme}: ನಿಮಗೆ {at} ವರ್ಷ ತುಂಬುವವರೆಗೆ ಮಾತ್ರ ಸೇರಬಹುದು ({years} ವರ್ಷದೊಳಗೆ)",
    },
    "deadline_daughter_age": {
        "en": "{scheme}: the account must be opened before your daughter turns {at} (within {years} year(s))",
        "hi": "{scheme}: बेटी के {at} वर्ष की होने से पहले खाता खोलना ज़रूरी है ({years} वर्ष के भीतर)",
        "kn": "{scheme}: ಮಗಳಿಗೆ {at} ವರ್ಷ ತುಂಬುವ ಮೊದಲು ಖಾತೆ ತೆರೆಯಬೇಕು ({years} ವರ್ಷದೊಳಗೆ)",
    },
    "deadline_generic": {
        "en": "{scheme}: {rule} (closes within {years} year(s))",
        "hi": "{scheme}: {rule} ({years} वर्ष के भीतर बंद)",
        "kn": "{scheme}: {rule} ({years} ವರ್ಷದೊಳಗೆ ಮುಕ್ತಾಯ)",
    },
    "unverified": {
        "en": "(rules not yet verified against official sources)",
        "hi": "(नियमों की आधिकारिक स्रोतों से अभी पुष्टि नहीं हुई है)",
        "kn": "(ನಿಯಮಗಳನ್ನು ಇನ್ನೂ ಅಧಿಕೃತ ಮೂಲಗಳೊಂದಿಗೆ ಪರಿಶೀಲಿಸಿಲ್ಲ)",
    },
    "ask_intro": {
        "en": "To check further, please tell me:",
        "hi": "आगे जाँचने के लिए कृपया बताइए:",
        "kn": "ಮುಂದೆ ಪರಿಶೀಲಿಸಲು ದಯವಿಟ್ಟು ತಿಳಿಸಿ:",
    },
    "rejected": {
        "en": "I couldn't understand your answer for '{field}'; could you say it again?",
        "hi": "'{field}' के लिए आपका उत्तर समझ नहीं आया; कृपया फिर से बताइए।",
        "kn": "'{field}' ಕುರಿತು ನಿಮ್ಮ ಉತ್ತರ ಅರ್ಥವಾಗಲಿಲ್ಲ; ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.",
    },
    "offer_plan": {
        "en": 'Say "make my plan" for a step-by-step checklist.',
        "hi": 'क़दम-दर-क़दम सूची के लिए "मेरा प्लान बनाओ" कहिए।',
        "kn": 'ಹಂತ ಹಂತದ ಪಟ್ಟಿಗಾಗಿ "ನನ್ನ ಪ್ಲಾನ್ ಮಾಡಿ" ಎಂದು ಹೇಳಿ.',
    },
    "plan_header": {
        "en": "Your step-by-step plan:",
        "hi": "आपका क़दम-दर-क़दम प्लान:",
        "kn": "ನಿಮ್ಮ ಹಂತ ಹಂತದ ಪ್ಲಾನ್:",
    },
    "plan_empty": {
        "en": "There is nothing to plan yet: no scheme is confirmed as eligible.",
        "hi": "अभी प्लान के लिए कुछ नहीं है: कोई योजना पात्र के रूप में तय नहीं हुई है।",
        "kn": "ಇನ್ನೂ ಪ್ಲಾನ್ ಮಾಡಲು ಏನೂ ಇಲ್ಲ: ಯಾವುದೇ ಯೋಜನೆಗೆ ಅರ್ಹತೆ ಖಚಿತವಾಗಿಲ್ಲ.",
    },
    "step_doc": {
        "en": "Get {name} from {office}",
        "hi": "{office} से {name} प्राप्त करें",
        "kn": "{office} ಇಂದ {name} ಪಡೆಯಿರಿ",
    },
    "step_prereq": {
        "en": "Enroll in {name} (needed first)",
        "hi": "{name} में नामांकन करें (पहले ज़रूरी)",
        "kn": "{name} ನಲ್ಲಿ ನೋಂದಾಯಿಸಿ (ಮೊದಲು ಅಗತ್ಯ)",
    },
    "step_apply": {
        "en": "Apply for {name}",
        "hi": "{name} के लिए आवेदन करें",
        "kn": "{name} ಗೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ",
    },
    "conflict": {"en": "Note: {msg}", "hi": "ध्यान दें: {msg}", "kn": "ಗಮನಿಸಿ: {msg}"},
    "which_scheme": {
        "en": "Which scheme is your question about?",
        "hi": "आपका प्रश्न किस योजना के बारे में है?",
        "kn": "ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಯಾವ ಯೋಜನೆಯ ಬಗ್ಗೆ?",
    },
    "doc_ready": {
        "en": "Your documents look consistent and ready to submit.",
        "hi": "आपके दस्तावेज़ मेल खाते हैं और जमा करने के लिए तैयार लगते हैं।",
        "kn": "ನಿಮ್ಮ ದಾಖಲೆಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ ಮತ್ತು ಸಲ್ಲಿಸಲು ಸಿದ್ಧವಾಗಿವೆ.",
    },
    "doc_not_ready": {
        "en": "Please fix these before submitting:",
        "hi": "जमा करने से पहले इन्हें ठीक करें:",
        "kn": "ಸಲ್ಲಿಸುವ ಮೊದಲು ಇವುಗಳನ್ನು ಸರಿಪಡಿಸಿ:",
    },
    "doc_need_text": {
        "en": "Paste the text of the document (or use the Documents page) and I'll check it.",
        "hi": "दस्तावेज़ का टेक्स्ट पेस्ट करें (या दस्तावेज़ पेज इस्तेमाल करें), मैं जाँच करूँगा।",
        "kn": "ದಾಖಲೆಯ ಪಠ್ಯವನ್ನು ಅಂಟಿಸಿ (ಅಥವಾ ದಾಖಲೆಗಳ ಪುಟ ಬಳಸಿ), ನಾನು ಪರಿಶೀಲಿಸುತ್ತೇನೆ.",
    },
    "no_llm": {
        "en": "(Free-text understanding needs an API key; you can answer the questions with the buttons, or write field=value.)",
        "hi": "(खुले टेक्स्ट को समझने के लिए API key चाहिए; आप बटनों से उत्तर दे सकते हैं या field=value लिख सकते हैं।)",
        "kn": "(ಮುಕ್ತ ಪಠ್ಯ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು API key ಬೇಕು; ಬಟನ್‌ಗಳಿಂದ ಉತ್ತರಿಸಬಹುದು ಅಥವಾ field=value ಬರೆಯಬಹುದು.)",
    },
}


def t(key: str, lang: str, **kw) -> str:
    table = T[key]
    return table.get(lang, table["en"]).format(**kw)


def question_for(field: dict, lang: str) -> str:
    q = field.get("question") or {}
    return q.get(lang) or q.get("en") or field.get("description") or field["id"]
