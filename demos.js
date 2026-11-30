// 10 Demo Scenarios (6 Scam, 4 Normal) that work completely without a microphone

export const DEMO_SCENARIOS = [
  {
    id: "scam-digital-arrest-hi",
    category: "scam",
    badgeLabel: "Scam 1 • Digital Arrest",
    langCode: "hi",
    title: "दिल्ली पुलिस वीडियो कॉल धमकी (हिन्दी)",
    transcript:
      "दिल्ली पुलिस से बात कर रहा हूँ, आपके नाम से पार्सल में ड्रग्स मिले हैं। वीडियो कॉल पर रहो, किसी को मत बताना वरना अभी अरेस्ट वारंट निकलेगा, केस बंद करने के लिए 50,000 भेजो।"
  },
  {
    id: "scam-fake-kyc-hinglish",
    category: "scam",
    badgeLabel: "Scam 2 • Fake KYC",
    langCode: "hi-latn",
    title: "SBI KYC Band + AnyDesk (Hinglish)",
    transcript:
      "SBI bank se bol raha hoon, aapka KYC aaj band ho jayega. Play Store se AnyDesk app install karo aur OTP batao warna account block ho jayega."
  },
  {
    id: "scam-upi-collect-te",
    category: "scam",
    badgeLabel: "Scam 3 • UPI Collect Trick",
    langCode: "te",
    title: "OLX బైక్ కొనుగోలు UPI PIN మోసం (తెలుగు)",
    transcript:
      "OLX లో మీరు పెట్టిన బైక్ కొంటాను, నేను ఇప్పుడు ₹5,000 పంపుతున్నా. UPI PIN ఎంటర్ చేసి request accept చేయండి, వెంటనే డబ్బులు వస్తాయి."
  },
  {
    id: "scam-customs-mr",
    category: "scam",
    badgeLabel: "Scam 4 • Digital Arrest",
    langCode: "mr",
    title: "मुंबई कस्टम्स पार्सल धमकी (मराठी)",
    transcript:
      "मी मुंबई कस्टम्स मधून बोलतोय. तुमच्या नावावर बेकायदेशीर पार्सल पकडले आहे. कोणालाही सांगू नका, ताबडतोब केस मिटवण्यासाठी पैसे पाठवा नाहीतर अटक होईल."
  },
  {
    id: "scam-electricity-bn",
    category: "scam",
    badgeLabel: "Scam 5 • Fake Bill / OTP",
    langCode: "bn",
    title: "বিদ্যুৎ সংযোগ বিচ্ছিন্ন করার ভয় ও ওটিপি (বাংলা)",
    transcript:
      "আপনার বাড়ির বিদ্যুৎ সংযোগ আজ রাত ৯টায় কেটে দেওয়া হবে। আপডেট করতে এখনই ওটিপি বলুন আর ১০ টাকা পাঠান।"
  },
  {
    id: "scam-already-paid-ta",
    category: "scam",
    badgeLabel: "Scam 6 • Already Paid",
    langCode: "ta",
    title: "பணம் அனுப்பிவிட்ட அவசர நிலை (தமிழ்)",
    transcript:
      "போலீஸ் என்று சொல்லி வீடியோ காலில் மிரட்டினார்கள், நான் பயந்து போய் ₹20,000 UPI வழியாக அனுப்பி விட்டேன்."
  },
  {
    id: "normal-bank-sms-en",
    category: "normal",
    badgeLabel: "Normal 1 • Bank Alert",
    langCode: "en",
    title: "Genuine Bank Debit Alert (English)",
    transcript:
      "Got an SMS from HDFC Bank saying Rs 500 debited at local grocery store, and if not done by me, call the number on back of my card. No link or OTP asked."
  },
  {
    id: "normal-cod-delivery-hi",
    category: "normal",
    badgeLabel: "Normal 2 • Delivery",
    langCode: "hi",
    title: "सामान्य कैश ऑन डिलीवरी कॉल (हिन्दी)",
    transcript:
      "डिलीवरी बॉय का फोन आया कि पार्सल गेट पर है, कैश ऑन डिलीवरी के 350 रुपये देने हैं। उसने कोई ओटीपी या ऐप डाउनलोड करने को नहीं कहा।"
  },
  {
    id: "normal-family-gu",
    category: "normal",
    badgeLabel: "Normal 3 • Family Call",
    langCode: "gu",
    title: "ભાઈનો સાચો ફોન (ગુજરાતી)",
    transcript:
      "મારા ભાઈનો ફોન આવ્યો હતો કે દવાખાના માટે 2000 રૂપિયા જોઈએ છે, મેં એમને સામેથી ફોન કરીને અવાજ ઓળખી લીધો. કોઈ ઓટીપી કે ઉતાવળ નથી."
  },
  {
    id: "normal-weak-signal-kn",
    category: "normal",
    badgeLabel: "Normal 4 • Weak Signal (Not sure)",
    langCode: "kn",
    title: "ಅಸ್ಪಷ್ಟ ಬ್ಯಾಂಕ್ ಕರೆ — Not sure (ಕನ್ನಡ)",
    transcript:
      "ಯಾರೋ ಬ್ಯಾಂಕ್ ಆಫೀಸರ್ ತರಹ ಮಾತಾಡಿ ಕಾರ್ಡ್ ಬಗ್ಗೆ ಕೇಳಿದರು, ಆದರೆ ಹಣ ಕೇಳಲಿಲ್ಲ."
  }
];
