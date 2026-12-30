import {
  classifyAssistantQuery,
  formatClarificationFields,
  type ClassifiedQuery,
  type ConversationTurnInput,
} from "./assistantIntent.ts";
import {
  classifySchemesForTurn,
  enforcePostCheckGuardrails,
  extractDeadlineInfo,
  extractFactsFromMessage,
  extractSourceName,
  isOfficialGovUrl,
  resolveVerifiedEligibilityStatus,
  SCOPE_NOTICE,
  UNVERIFIED_MSG,
} from "./chatGuardrails.ts";
import { evaluateEligibility } from "./eligibility.ts";
import { applyLocalizedOverlay } from "./schemeTranslations.ts";
import type {
  CitizenProfile,
  Lang,
  SchemeRecord,
  StructuredChatReply,
} from "./types.ts";

export interface LocalChatReply {
  answer: string;
  cited_slugs: string[];
  structured: StructuredChatReply;
  mode: "catalog";
}

export interface LocalDiagnosisResult {
  probable_issue: string;
  severity: "fixable" | "verification_needed" | "ineligible";
  plain_explanation: string;
  next_steps: string[];
  documents_to_prepare: string[];
  appeal_draft: string;
  official_link: string;
  official_link_label?: "official_portal" | "scheme_info_page" | "general_portal";
  matched_scheme_slug?: string;
  scheme_identification_status?: "confirmed" | "multiple_matches" | "unknown";
  possible_matches?: { slug: string; title: string; state_or_ministry: string }[];
  identification_note?: string;
}

const GENERAL_KNOWLEDGE_KB: Record<
  string,
  Record<Lang, { summary: string; points: string[]; followUps: string[] }>
> = {
  central_vs_state: {
    en: {
      summary: "India runs both Central Government schemes (funded and overseen by Union Ministries for citizens across India) and State Government schemes (funded by individual state governments specifically for residents of that state).",
      points: [
        "Central Sector Schemes: 100% funded and implemented by the Union Government across all states/UTs (e.g., PM-KISAN).",
        "Centrally Sponsored Schemes: Jointly funded by Central and State Governments and delivered through state agencies (e.g., Post-Matric Scholarships for SC/ST/OBC).",
        "State Schemes: Designed, funded, and restricted to domicile/residents of a specific state (e.g., West Bengal Kanyashree Prakalpa).",
        "Citizens can often check both Central and their own State portals — just verify whether a scheme prohibits claiming a duplicate benefit of the same type.",
      ],
      followUps: [
        "Compare central and West Bengal education schemes.",
        "Which schemes are available in my state?",
        "What is the difference between a subsidy and a scholarship?",
      ],
    },
    hi: {
      summary: "भारत में दो प्रकार की सरकारी योजनाएँ होती हैं: केंद्रीय योजनाएँ (पूरे देश के नागरिकों के लिए केंद्र सरकार द्वारा संचालित) और राज्य योजनाएँ (केवल उस राज्य के निवासियों के लिए राज्य सरकार द्वारा संचालित)।",
      points: [
        "केंद्रीय क्षेत्र की योजनाएँ: केंद्र सरकार द्वारा 100% वित्तपोषित और पूरे देश में लागू (जैसे PM-KISAN)।",
        "केंद्र प्रायोजित योजनाएँ: केंद्र और राज्य दोनों की साझेदारी से संचालित (जैसे SC/ST/OBC पोस्ट-मैट्रिक छात्रवृत्तियाँ)।",
        "राज्य योजनाएँ: किसी विशेष राज्य के निवासियों के लिए राज्य सरकार द्वारा बनाई और वित्तपोषित।",
        "आप केंद्रीय और अपने राज्य दोनों पोर्टलों पर योजनाएँ देख सकते हैं, बस दोहरे लाभ पर लगे नियम अवश्य जाँचें।",
      ],
      followUps: [
        "केंद्र और राज्य की शिक्षा योजनाओं की तुलना करें।",
        "सब्सिडी और छात्रवृत्ति में क्या अंतर है?",
        "आय प्रमाणपत्र का क्या उद्देश्य है?",
      ],
    },
    bn: {
      summary: "ভারতে দুই ধরনের সরকারি প্রকল্প থাকে: কেন্দ্রীয় প্রকল্প (সারা দেশের নাগরিকদের জন্য কেন্দ্রীয় সরকার পরিচালিত) এবং রাজ্য প্রকল্প (নির্দিষ্ট রাজ্যের বাসিন্দাদের জন্য রাজ্য সরকার পরিচালিত)।",
      points: [
        "কেন্দ্রীয় প্রকল্প: কেন্দ্রীয় সরকারের সম্পূর্ণ অর্থায়নে সারা দেশে প্রযোজ্য (যেমন PM-KISAN)।",
        "কেন্দ্র-প্রায়োজিত প্রকল্প: কেন্দ্র ও রাজ্য যৌথভাবে অর্থায়ন করে এবং রাজ্যের দপ্তরগুলি বাস্তবায়ন করে।",
        "রাজ্য প্রকল্প: কেবল সেই রাজ্যের স্থায়ী বাসিন্দাদের জন্য রাজ্য সরকার পরিচালিত (যেমন পশ্চিমবঙ্গের কন্যাশ্রী প্রকল্প)।",
        "একজন নাগরিক কেন্দ্রীয় ও রাজ্য উভয় পোর্টালে প্রকল্প দেখতে পারেন, তবে একই ধরনের দুটি সুবিধা নেওয়ার ওপর নিষেধাজ্ঞা আছে কিনা তা যাচাই করুন।",
      ],
      followUps: [
        "কেন্দ্রীয় ও পশ্চিমবঙ্গের শিক্ষা প্রকল্প তুলনা করুন।",
        "ভর্তুকি এবং বৃত্তির মধ্যে পার্থক্য কী?",
        "আয়ের সনদের উদ্দেশ্য কী?",
      ],
    },
  },
  subsidy_vs_scholarship: {
    en: {
      summary: "A scholarship directly supports a student's education expenses, while a subsidy reduces the cost of an essential good, service, or loan for eligible citizens or businesses.",
      points: [
        "Scholarship: Financial aid given to students (merit-based, need-based, or category-based) to cover tuition, books, or hostel fees — generally does not have to be repaid.",
        "Subsidy: A direct price reduction, rebate, or interest relief paid by the government to lower the cost of items like cooking gas, housing loans, solar panels, or farming equipment.",
        "Grant: Non-repayable funding awarded for a specific purpose such as research, startup innovation, or community development.",
        "Loan: Borrowed money that must be repaid (often with lower interest or government guarantee under schemes like Mudra or education loans).",
      ],
      followUps: [
        "What schemes are available for engineering students?",
        "How do government scholarships generally work?",
        "What schemes support small business owners?",
      ],
    },
    hi: {
      summary: "छात्रवृत्ति (Scholarship) छात्रों की पढ़ाई के खर्च में सीधी सहायता है, जबकि सब्सिडी (Subsidy) किसी आवश्यक वस्तु, सेवा या ऋण की लागत को कम करने के लिए दी जाने वाली सरकारी राहत है।",
      points: [
        "छात्रवृत्ति: मेधा, आय या श्रेणी के आधार पर ट्यूशन, किताबों या हॉस्टल खर्च के लिए दी जाती है — इसे आमतौर पर वापस नहीं करना होता।",
        "सब्सिडी: गैस, आवास ऋण ब्याज, सोलर पैनल या कृषि उपकरण की कीमत कम करने के लिए सरकारी छूट।",
        "अनुदान (Grant): शोध, स्टार्टअप या विकास कार्य के लिए बिना वापसी वाली सहायता राशि।",
        "ऋण (Loan): वापस चुकाई जाने वाली राशि, जो अक्सर कम ब्याज या सरकारी गारंटी पर मिलती है।",
      ],
      followUps: [
        "छात्रवृत्तियाँ कैसे काम करती हैं?",
        "इंजीनियरिंग छात्रों के लिए कौन सी योजनाएँ हैं?",
        "छोटे व्यवसायों के लिए कौन सी सरकारी सहायता है?",
      ],
    },
    bn: {
      summary: "বৃত্তি (Scholarship) শিক্ষার্থীদের পড়াশোনার খরচে সরাসরি আর্থিক সহায়তা, আর ভর্তুকি (Subsidy) কোনো প্রয়োজনীয় পণ্য, পরিষেবা বা ঋণের খরচ কমাতে সরকারের দেওয়া আর্থিক ছাড়।",
      points: [
        "বৃত্তি: মেধা, পারিবারিক আয় বা শ্রেণির ভিত্তিতে টিউশন ফি, বই বা হস্টেলের খরচের জন্য দেওয়া হয় — সাধারণত ফেরত দিতে হয় না।",
        "ভর্তুকি: রান্নার গ্যাস, বাড়ি ঋণের সুদ, সোলার প্যানেল বা কৃষি যন্ত্রপাতির খরচ কমাতে সরকারি সহায়তা।",
        "অনুদান (Grant): গবেষণা, স্টার্টআপ বা বিশেষ প্রকল্পের জন্য অফেরতযোগ্য তহবিল।",
        "ঋণ (Loan): নির্দিষ্ট সময়ে পরিশোধযোগ্য টাকা, যা সরকারি প্রকল্পে কম সুদে বা জামানত ছাড়াই পাওয়া যেতে পারে।",
      ],
      followUps: [
        "সরকারি বৃত্তি কীভাবে কাজ করে?",
        "ইঞ্জিনিয়ারিং ছাত্রদের জন্য কোন প্রকল্প আছে?",
        "ছোট ব্যবসায়ীদের জন্য কোন সরকারি সহায়তা আছে?",
      ],
    },
  },
  what_is_welfare_scheme: {
    en: {
      summary: "A government welfare scheme is an official public programme funded by the Central or State Government to provide financial support, essential services, education, healthcare, housing, or livelihood protection to eligible citizens.",
      points: [
        "Benefits may come as Direct Benefit Transfer (DBT) cash support, scholarships, insurance cover, subsidized goods/loans, or free training.",
        "Every scheme defines target beneficiaries, eligibility rules (such as income, age, occupation, or state residence), required documents, and an official application portal.",
        "Most Indian welfare programmes span sectors including Education, Agriculture, Health, Housing, Women & Child, Senior Citizens, Disability, Employment, and Business.",
      ],
      followUps: [
        "What is the difference between central and state government schemes?",
        "What benefits can a rural household receive?",
        "What schemes are available for students?",
      ],
    },
    hi: {
      summary: "सरकारी कल्याण योजना केंद्र या राज्य सरकार द्वारा चलाया जाने वाला एक आधिकारिक कार्यक्रम है, जिसका उद्देश्य पात्र नागरिकों को वित्तीय सहायता, शिक्षा, स्वास्थ्य, आवास, कौशल या आजीविका सुरक्षा देना है।",
      points: [
        "लाभ DBT नकद सहायता, छात्रवृत्ति, बीमा, सब्सिडी, सस्ते ऋण या निःशुल्क प्रशिक्षण के रूप में मिल सकता है।",
        "हर योजना के अपने नियम, पात्रता (आयु, आय, व्यवसाय, राज्य), आवश्यक दस्तावेज़ और आधिकारिक आवेदन पोर्टल होते हैं।",
        "योजनाएँ शिक्षा, कृषि, स्वास्थ्य, आवास, महिला एवं बाल विकास, वरिष्ठ नागरिक, दिव्यांग और रोजगार जैसे क्षेत्रों में उपलब्ध हैं।",
      ],
      followUps: [
        "केंद्र और राज्य की योजनाओं में क्या अंतर है?",
        "ग्रामीण परिवार को कौन से लाभ मिल सकते हैं?",
        "छात्रों के लिए कौन सी योजनाएँ उपलब्ध हैं?",
      ],
    },
    bn: {
      summary: "সরকারি কল্যাণ প্রকল্প হলো কেন্দ্রীয় বা রাজ্য সরকারের একটি আনুষ্ঠানিক কর্মসূচি, যা যোগ্য নাগরিকদের আর্থিক সহায়তা, শিক্ষা, স্বাস্থ্যসেবা, আবাসন, প্রশিক্ষণ বা জীবিকার সুরক্ষা দেয়।",
      points: [
        "সুবিধাগুলি DBT নগদ সহায়তা, বৃত্তি, স্বাস্থ্যবীমা, ভর্তুকি, কম সুদের ঋণ বা বিনামূল্যে দক্ষতা প্রশিক্ষণ হিসেবে দেওয়া হয়।",
        "প্রতিটি প্রকল্পের নির্দিষ্ট উপভোক্তা, যোগ্যতার শর্ত (বয়স, আয়, পেশা, রাজ্য), প্রয়োজনীয় নথি ও সরকারি পোর্টাল থাকে।",
        "শিক্ষা, কৃষি, স্বাস্থ্য, আবাসন, নারী ও শিশু, প্রবীণ নাগরিক, প্রতিবন্ধী এবং কর্মসংস্থান — সব ক্ষেত্রেই প্রকল্প রয়েছে।",
      ],
      followUps: [
        "কেন্দ্রীয় ও রাজ্য প্রকল্পের পার্থক্য কী?",
        "একটি গ্রামীণ পরিবার কী কী সুবিধা পেতে পারে?",
        "ছাত্রদের জন্য কোন প্রকল্প আছে?",
      ],
    },
  },
  how_scholarships_work: {
    en: {
      summary: "Government scholarships provide financial assistance directly to eligible students (usually via DBT to a seeded bank account) after online registration and institutional verification.",
      points: [
        "Pre-Matric Scholarships support school students (generally up to Class 10), while Post-Matric and Higher Education Scholarships support Class 11/12, diploma, college, and postgraduate students.",
        "Most central scholarships run through the National Scholarship Portal (scholarships.gov.in), while states run dedicated portals (e.g., West Bengal's Swami Vivekananda / Aikyashree / OASIS portals).",
        "Typical flow: Register -> Fill academic & family income details -> Upload certificates -> Institute verification -> District/State verification -> DBT disbursement.",
        "Renewals are usually required each academic year upon passing the previous class/semester. Always verify current cycle dates on the official portal.",
      ],
      followUps: [
        "What are the best government schemes for engineering students?",
        "What is the purpose of income certificates?",
        "Compare central and West Bengal education schemes.",
      ],
    },
    hi: {
      summary: "सरकारी छात्रवृत्तियाँ ऑनलाइन पंजीकरण और संस्थान सत्यापन के बाद पात्र छात्रों के आधार-लिंक्ड बैंक खाते (DBT) में पढ़ाई के खर्च के लिए सीधी आर्थिक सहायता भेजती हैं।",
      points: [
        "प्री-मैट्रिक छात्रवृत्ति स्कूली छात्रों (कक्षा 10 तक) के लिए होती है और पोस्ट-मैट्रिक कक्षा 11/12, डिप्लोमा, कॉलेज और उच्च शिक्षा के लिए।",
        "अधिकांश केंद्रीय छात्रवृत्तियाँ National Scholarship Portal (scholarships.gov.in) पर और राज्य छात्रवृत्तियाँ राज्य पोर्टलों पर उपलब्ध हैं।",
        "प्रक्रिया: पंजीकरण -> शैक्षणिक व आय विवरण -> दस्तावेज़ अपलोड -> संस्थान सत्यापन -> विभाग सत्यापन -> DBT भुगतान।",
        "अगले वर्ष नवीनीकरण (renewal) आवश्यक हो सकता है; वर्तमान तिथियाँ हमेशा आधिकारिक पोर्टल पर जाँचें।",
      ],
      followUps: [
        "इंजीनियरिंग छात्रों के लिए कौन सी योजनाएँ हैं?",
        "आय प्रमाणपत्र का क्या उद्देश्य है?",
        "छात्रवृत्ति आवेदन अस्वीकृत हो तो क्या करें?",
      ],
    },
    bn: {
      summary: "সরকারি বৃত্তি অনলাইনে আবেদন এবং শিক্ষাপ্রতিষ্ঠানের যাচাইয়ের পর যোগ্য ছাত্রছাত্রীদের ব্যাঙ্ক অ্যাকাউন্টে (DBT) সরাসরি আর্থিক সহায়তা পাঠায়।",
      points: [
        "প্রি-ম্যাট্রিক বৃত্তি স্কুল স্তরের (সাধারণত দশম শ্রেণি পর্যন্ত) এবং পোস্ট-ম্যাট্রিক একাদশ/দ্বাদশ, ডিপ্লোমা, কলেজ ও স্নাতকোত্তর ছাত্রছাত্রীদের জন্য।",
        "কেন্দ্রীয় বৃত্তিগুলি সাধারণত National Scholarship Portal (scholarships.gov.in)-এ এবং রাজ্যের বৃত্তিগুলি রাজ্যের নিজস্ব পোর্টালে চলে।",
        "ধাপ: রেজিস্ট্রেশন -> শিক্ষা ও আয়ের তথ্য -> নথি আপলোড -> শিক্ষাপ্রতিষ্ঠান যাচাই -> দপ্তর যাচাই -> DBT অর্থ প্রদান।",
        "পরবর্তী শিক্ষাবর্ষে রিনিউয়াল করতে হয়; বর্তমান শেষ তারিখ অবশ্যই সরকারি পোর্টালে নিশ্চিত করুন।",
      ],
      followUps: [
        "ইঞ্জিনিয়ারিং ছাত্রদের জন্য কোন প্রকল্প আছে?",
        "আয়ের সনদের উদ্দেশ্য কী?",
        "বৃত্তির আবেদন বাতিল হলে কী করব?",
      ],
    },
  },
  certificates_guide: {
    en: {
      summary: "Official certificates (income, caste, domicile/residence, disability/UDID) verify your household status so government departments can confirm eligibility fairly and prevent misuse.",
      points: [
        "Income Certificate: Proves your family's total annual income from all sources — used to verify need-based scholarships, fee waivers, EWS, housing, and pension eligibility.",
        "Caste / Category Certificate (SC/ST/OBC-NCL): Verifies social category for reserved scholarships, coaching support, and targeted welfare schemes.",
        "Domicile / Residence Certificate: Confirms which state you permanently reside in — required for state-specific welfare schemes.",
        "Where to get them: Usually via your state e-District portal, Tehsildar / BDO / SDO office, or a nearby Common Service Centre (CSC). Always check certificate validity period before applying.",
      ],
      followUps: [
        "What is DBT and Aadhaar seeding?",
        "What documents are needed for student scholarships?",
        "How can I check my application status?",
      ],
    },
    hi: {
      summary: "आधिकारिक प्रमाणपत्र (आय, जाति, निवास, दिव्यांगता/UDID) आपकी पात्रता को निष्पक्ष रूप से प्रमाणित करते हैं ताकि लाभ सही नागरिक तक पहुँच सके।",
      points: [
        "आय प्रमाणपत्र: परिवार की कुल वार्षिक आय सिद्ध करता है — छात्रवृत्ति, आवास, ईडब्ल्यूएस और पेंशन योजनाओं के लिए आवश्यक।",
        "जाति / श्रेणी प्रमाणपत्र (SC/ST/OBC-NCL): आरक्षित श्रेणी की योजनाओं व छात्रवृत्तियों के लिए।",
        "निवास / डोमिसाइल प्रमाणपत्र: यह पुष्टि करता है कि आप किस राज्य के निवासी हैं — राज्य योजनाओं के लिए अनिवार्य।",
        "कहाँ से बनवाएँ: अपने राज्य के e-District पोर्टल, तहसीलदार/SDO/BDO कार्यालय या नज़दीकी CSC केंद्र से।",
      ],
      followUps: [
        "DBT और आधार सीडिंग क्या है?",
        "आवेदन अस्वीकृत हो तो क्या करें?",
        "कम आय वाले परिवार के लिए कौन सी योजनाएँ हैं?",
      ],
    },
    bn: {
      summary: "সরকারি সনদপত্র (আয়, জাতি, বাসস্থান, প্রতিবন্ধী/UDID) আপনার পরিবারের অবস্থা যাচাই করে যাতে সঠিক যোগ্য নাগরিক সরকারি সুবিধা পান।",
      points: [
        "আয়ের সনদ (Income Certificate): পরিবারের বার্ষিক মোট আয় প্রমাণ করে — বৃত্তি, আবাসন ও পেনশন প্রকল্পে প্রয়োজন হয়।",
        "জাতিগত সনদ (SC/ST/OBC): নির্দিষ্ট শ্রেণির জন্য সংরক্ষিত প্রকল্প ও বৃত্তির জন্য।",
        "বাসস্থান / ডোমিসাইল সনদ: আপনি কোন রাজ্যের স্থায়ী বাসিন্দা তা প্রমাণ করে — রাজ্য প্রকল্পের জন্য আবশ্যিক।",
        "কোথায় পাবেন: রাজ্যের ই-ডিস্ট্রিক্ট পোর্টাল, BDO / SDO অফিস বা নিকটবর্তী CSC কেন্দ্র থেকে। আবেদনের আগে সনদের মেয়াদ যাচাই করুন।",
      ],
      followUps: [
        "DBT ও আধার সিডিং কী?",
        "আবেদনের অবস্থা কীভাবে দেখব?",
        "কম আয়ের পরিবারের জন্য কোন প্রকল্প আছে?",
      ],
    },
  },
  dbt_and_ekyc: {
    en: {
      summary: "DBT (Direct Benefit Transfer) sends government benefits straight into a beneficiary's bank account, while e-KYC confirms the beneficiary's identity digitally to prevent duplicate or failed payments.",
      points: [
        "Aadhaar Seeding (NPCI Mapper): Simply linking Aadhaar for KYC is sometimes not enough; ask your bank branch to enable Aadhaar seeding for DBT/NPCI.",
        "e-KYC: Done online via Aadhaar OTP or via fingerprint/iris at a Common Service Centre (CSC) to keep your active beneficiary status verified.",
        "PFMS: The Public Financial Management System tracks most central government subsidy and scholarship disbursements.",
      ],
      followUps: [
        "What should I do if my application or payment is rejected?",
        "What is the purpose of income certificates?",
        "How can I check my application status?",
      ],
    },
    hi: {
      summary: "DBT (प्रत्यक्ष लाभ हस्तांतरण) सरकारी सहायता सीधे आपके बैंक खाते में भेजता है, और e-KYC आपकी पहचान को डिजिटल रूप से सत्यापित करता है।",
      points: [
        "आधार सीडिंग (NPCI): बैंक शाखा में जाकर खाते में DBT / NPCI आधार सीडिंग सक्रिय कराएँ।",
        "e-KYC: आधिकारिक पोर्टल पर OTP से या नज़दीकी CSC केंद्र पर बायोमेट्रिक द्वारा पूरी करें।",
        "PFMS: केंद्र सरकार के अधिकांश भुगतानों को ट्रैक करने वाली प्रणाली।",
      ],
      followUps: [
        "मेरा आवेदन या भुगतान अस्वीकृत हो गया है, क्या करूँ?",
        "आय प्रमाणपत्र क्यों चाहिए?",
      ],
    },
    bn: {
      summary: "DBT (ডাইরেক্ট বেনিফিট ট্রান্সফার) সরকারি সহায়তার টাকা সরাসরি আপনার ব্যাঙ্ক অ্যাকাউন্টে পাঠায়, আর e-KYC ডিজিটালভাবে আপনার পরিচয় যাচাই করে।",
      points: [
        "আধার সিডিং (NPCI): ব্যাঙ্ক শাখায় গিয়ে আপনার অ্যাকাউন্টে DBT/NPCI আধার সিডিং চালু আছে কিনা নিশ্চিত করুন।",
        "e-KYC: পোর্টালে OTP দিয়ে বা নিকটবর্তী CSC কেন্দ্রে বায়োমেট্রিক যাচাইয়ের মাধ্যমে সম্পূর্ণ করা যায়।",
        "PFMS: বেশিরভাগ কেন্দ্রীয় সরকারি ভর্তুকি ও বৃত্তির পেমেন্ট এই সিস্টেমের মাধ্যমে পাঠানো হয়।",
      ],
      followUps: [
        "আবেদন বা পেমেন্ট বাতিল হলে কী করব?",
        "আয়ের সনদের উদ্দেশ্য কী?",
      ],
    },
  },
  ministries_overview: {
    en: {
      summary: "Different Union Ministries in India oversee major welfare domains alongside State Government departments.",
      points: [
        "Education & Scholarships: Ministry of Education (MoE), Ministry of Social Justice & Empowerment (SC/OBC), Ministry of Tribal Affairs (ST), Ministry of Minority Affairs.",
        "Agriculture & Rural Development: Ministry of Agriculture & Farmers Welfare; Ministry of Rural Development.",
        "Health & Women/Child: Ministry of Health & Family Welfare; Ministry of Women & Child Development.",
        "Business, Finance & Employment: Ministry of MSME; Ministry of Finance (DFS); Ministry of Skill Development & Entrepreneurship; Ministry of Labour & Employment.",
        "Housing & Infrastructure: Ministry of Housing & Urban Affairs (MoHUA) and Rural Development (for PMAY-G).",
      ],
      followUps: [
        "What schemes are available for students?",
        "Which schemes support rural development?",
        "What is the difference between central and state government schemes?",
      ],
    },
    hi: {
      summary: "भारत में अलग-अलग केंद्रीय मंत्रालय और राज्य विभाग अपने-अपने कल्याण क्षेत्रों की योजनाएँ संचालित करते हैं।",
      points: [
        "शिक्षा और छात्रवृत्तियाँ: शिक्षा मंत्रालय, सामाजिक न्याय एवं अधिकारिता मंत्रालय (SC/OBC), जनजातीय कार्य मंत्रालय (ST), अल्पसंख्यक कार्य मंत्रालय।",
        "कृषि एवं ग्रामीण विकास: कृषि एवं किसान कल्याण मंत्रालय; ग्रामीण विकास मंत्रालय।",
        "स्वास्थ्य, महिला एवं बाल: स्वास्थ्य एवं परिवार कल्याण मंत्रालय; महिला एवं बाल विकास मंत्रालय।",
        "व्यवसाय, वित्त एवं रोजगार: MSME मंत्रालय; वित्तीय सेवाएँ विभाग; कौशल विकास मंत्रालय; श्रम एवं रोजगार मंत्रालय।",
      ],
      followUps: [
        "छात्रों के लिए कौन सी योजनाएँ उपलब्ध हैं?",
        "ग्रामीण विकास से जुड़ी योजनाएँ बताएँ।",
      ],
    },
    bn: {
      summary: "ভারতে বিভিন্ন কেন্দ্রীয় মন্ত্রণালয় ও রাজ্য সরকারের দপ্তরগুলি নিজ নিজ ক্ষেত্রের কল্যাণ প্রকল্প পরিচালনা করে।",
      points: [
        "শিক্ষা ও বৃত্তি: শিক্ষা মন্ত্রণালয়, সামাজিক ন্যায় ও ক্ষমতায়ন মন্ত্রণালয় (SC/OBC), উপজাতি বিষয়ক মন্ত্রণালয় (ST), সংখ্যালঘু বিষয়ক মন্ত্রণালয়।",
        "কৃষি ও গ্রামোন্নয়ন: কৃষি ও কৃষক কল্যাণ মন্ত্রণালয়; গ্রামোন্নয়ন মন্ত্রণালয়।",
        "স্বাস্থ্য, নারী ও শিশু: স্বাস্থ্য ও পরিবার কল্যাণ মন্ত্রণালয়; নারী ও শিশু উন্নয়ন মন্ত্রণালয়।",
        "ব্যবসা, অর্থ ও কর্মসংস্থান: MSME মন্ত্রণালয়; অর্থ মন্ত্রণালয়; দক্ষতা উন্নয়ন ও শ্রম মন্ত্রণালয়।",
      ],
      followUps: [
        "ছাত্রদের জন্য কোন প্রকল্প আছে?",
        "গ্রামোন্নয়নের জন্য কোন প্রকল্প আছে?",
      ],
    },
  },
  status_and_grievance: {
    en: {
      summary: "If your application is pending or rejected, check the exact remark on the official scheme portal first — most holds are caused by fixable document, e-KYC, or bank-seeding issues.",
      points: [
        "Track status on the exact official portal where you applied using your application/registration ID (or PFMS for DBT payments).",
        "Common fixable reasons: incomplete e-KYC, Aadhaar not seeded in NPCI/bank, name/DOB mismatch, expired income/caste certificate, or unclear scans.",
        "If rejected unfairly, keep your acknowledgement slip and file a written grievance on the scheme portal, state helpline portal, or CPGRAMS (pgportal.gov.in for central schemes).",
        "You can also paste the rejection notice into SchemeSaathi's Rejection Helper for a draft appeal letter.",
      ],
      followUps: [
        "What is DBT and Aadhaar seeding?",
        "What is the purpose of income certificates?",
      ],
    },
    hi: {
      summary: "यदि आपका आवेदन लंबित या अस्वीकृत है, तो सबसे पहले आधिकारिक पोर्टल पर पूरा रिमार्क जाँचें — अधिकतर मामले e-KYC, बैंक सीडिंग या दस्तावेज़ सुधार से हल हो जाते हैं।",
      points: [
        "उसी आधिकारिक पोर्टल पर आवेदन संख्या से स्थिति देखें जहाँ आपने आवेदन किया था।",
        "सामान्य कारण: अधूरा e-KYC, NPCI/बैंक आधार सीडिंग न होना, नाम/जन्मतिथि में अंतर या पुराना प्रमाणपत्र।",
        "यदि अस्वीकृति गलत लगे, तो रसीद सहित पोर्टल या केंद्रीय योजनाओं के लिए CPGRAMS (pgportal.gov.in) पर शिकायत दर्ज करें।",
      ],
      followUps: [
        "DBT और आधार सीडिंग क्या है?",
        "आय प्रमाणपत्र का उद्देश्य क्या है?",
      ],
    },
    bn: {
      summary: "আপনার আবেদন আটকে বা বাতিল হলে প্রথমে সরকারি পোর্টালে সঠিক কারণটি দেখুন — বেশিরভাগ সমস্যাই e-KYC, ব্যাঙ্ক সিডিং বা নথি সংশোধনের মাধ্যমে সমাধান করা যায়।",
      points: [
        "যে পোর্টালে আবেদন করেছেন সেখানে রেজিস্ট্রেশন নম্বর দিয়ে স্ট্যাটাস যাচাই করুন।",
        "সাধারণ কারণ: অসম্পূর্ণ e-KYC, NPCI/ব্যাঙ্কে আধার সিডিং না থাকা, নামের বানানে অমিল বা মেয়াদোত্তীর্ণ সনদ।",
        "ভুলবশত বাতিল হলে রসিদসহ পোর্টালের অভিযোগ বিভাগে বা কেন্দ্রীয় প্রকল্পের ক্ষেত্রে CPGRAMS (pgportal.gov.in)-এ অভিযোগ জানান।",
      ],
      followUps: [
        "DBT ও আধার সিডিং কী?",
        "আয়ের সনদের উদ্দেশ্য কী?",
      ],
    },
  },
  common_application_process: {
    en: {
      summary: "Most Indian government schemes accept applications through their official ministry/state portal, myScheme.gov.in, the UMANG app, or offline at a Common Service Centre (CSC) / block office.",
      points: [
        "Step 1: Verify the official scheme URL (look for .gov.in or .nic.in domains — avoid unofficial third-party sites).",
        "Step 2: Keep digital scans of required documents (ID, income/caste/domicile certificate, bank passbook, photo).",
        "Step 3: Register, submit details matching your official ID exactly, and save your acknowledgement slip.",
        "Step 4: Track status periodically and respond promptly if verification is requested.",
      ],
      followUps: [
        "What is the purpose of income certificates?",
        "What should I do if my application is rejected?",
      ],
    },
    hi: {
      summary: "अधिकांश सरकारी योजनाओं में आवेदन आधिकारिक पोर्टल (.gov.in/.nic.in), myScheme.gov.in, UMANG ऐप या नज़दीकी CSC / ब्लॉक कार्यालय के माध्यम से किया जाता है।",
      points: [
        "हमेशा केवल आधिकारिक .gov.in या .nic.in वेबसाइट से आवेदन करें।",
        "आवश्यक दस्तावेज़ों की स्पष्ट प्रतियाँ पहले से तैयार रखें।",
        "आवेदन में नाम व जन्मतिथि आधार/प्रमाणपत्र से बिल्कुल समान लिखें और रसीद संभालकर रखें।",
      ],
      followUps: [
        "आवेदन की स्थिति कैसे जाँचें?",
        "आय प्रमाणपत्र क्या होता है?",
      ],
    },
    bn: {
      summary: "বেশিরভাগ সরকারি প্রকল্পে আবেদন সংশ্লিষ্ট সরকারি পোর্টাল (.gov.in/.nic.in), myScheme.gov.in, UMANG অ্যাপ অথবা নিকটবর্তী CSC / ব্লক অফিসের মাধ্যমে করা যায়।",
      points: [
        "সবসময় কেবল সরকারি .gov.in বা .nic.in ওয়েবসাইট ব্যবহার করুন।",
        "প্রয়োজনীয় নথিপত্রের স্পষ্ট কপি আগে থেকে প্রস্তুত রাখুন।",
        "নথির সাথে হুবহু মিলিয়ে তথ্য দিন এবং আবেদনের রসিদ সংরক্ষণ করুন।",
      ],
      followUps: [
        "আবেদনের অবস্থা কীভাবে দেখব?",
        "আয়ের সনদের উদ্দেশ্য কী?",
      ],
    },
  },
};

const COPY: Record<
  Lang,
  {
    greeting: string;
    greetingFollowUps: string[];
    generalNote: string;
    directWithBest: (count: number) => string;
    directCheckOnly: (count: number) => string;
    directCategoryOverview: (count: number, cats: string) => string;
    directComparison: (count: number) => string;
    whyDefault: string;
    verifyOnPortal: string;
    checkPrefix: string;
    excludedNote: (names: string) => string;
    portalNote: string;
    clarificationPrefix: string;
    eligibilityDisclaimer: string;
    followUps: string[];
    statusPrefix: string;
    sourcePrefix: string;
    verifiedPrefix: string;
    docsPrefix: string;
    procedurePrefix: string;
    compareHeaders: string[];
    compareRows: string[];
  }
> = {
  en: {
    greeting: "Hello! I'm SchemeSaathi, your Government Welfare Assistant. You can ask me about personal scheme recommendations, broad categories (like students, farmers, senior citizens, or small businesses), scheme comparisons, explanations in simple language, documents/certificates, or how to apply.",
    greetingFollowUps: [
      "What are the best government schemes for engineering students?",
      "What is the difference between central and state government schemes?",
      "What benefits can a rural household receive?",
      "What is the purpose of income certificates?",
    ],
    generalNote: "This is general civic information (not a verified personal eligibility decision). Ask about any specific scheme to check official records.",
    directWithBest: (n) =>
      `Based on the retrieved official records from schemes.json, here ${n === 1 ? "is" : "are"} ${n} scheme${n === 1 ? "" : "s"} where the checked mandatory conditions appear met. Always confirm final terms on the official portal before applying.`,
    directCheckOnly: (n) =>
      `I found ${n} relevant official scheme record${n === 1 ? "" : "s"}. Because individual eligibility depends on specific criteria, please review the conditions below or share a few more details.`,
    directCategoryOverview: (n, cats) =>
      `Here is an overview of relevant welfare options${cats ? ` across ${cats}` : ""}, with ${n} matching official record${n === 1 ? "" : "s"} from SchemeSaathi's database. Even without a complete personal profile, you can explore their benefits, general eligibility, documents, and application steps below.`,
    directComparison: (n) =>
      `Here is a neutral side-by-side comparison of ${n} relevant official scheme records. No single scheme is universally better — the right fit depends on your state, eligibility criteria, and goals.`,
    whyDefault: "Matches criteria recorded in the official scheme database; confirm final conditions on the source portal.",
    verifyOnPortal: "Disbursement timeline is not verified in this record — check the official portal.",
    checkPrefix: "Verification required: ",
    excludedNote: (names) => `Excluded or not eligible based on stated details: ${names}.`,
    portalNote: "Verify final eligibility, current deadlines, and applications only on official portals such as",
    clarificationPrefix: "I can narrow these down further if you share ",
    eligibilityDisclaimer: "General suitability and preliminary matching do not replace official eligibility confirmation by the concerned government authority.",
    followUps: [
      "Which documents are required for these schemes?",
      "How do I apply for these schemes?",
      "Compare these schemes side by side.",
      "What about schemes available in West Bengal?",
    ],
    statusPrefix: "Eligibility status",
    sourcePrefix: "Source",
    verifiedPrefix: "Last verified",
    docsPrefix: "Required documents",
    procedurePrefix: "Application procedure",
    compareHeaders: ["Aspect"],
    compareRows: ["Scope", "Ministry / State", "Benefits", "Eligibility", "Documents", "How to Apply", "Official Source"],
  },
  hi: {
    greeting: "नमस्ते! मैं SchemeSaathi हूँ, आपका सरकारी कल्याण सहायक। आप मुझसे व्यक्तिगत योजना सुझाव, श्रेणी-आधारित योजनाएँ (छात्र, किसान, वरिष्ठ नागरिक, छोटा व्यवसाय), योजनाओं की तुलना, सरल भाषा में व्याख्या, आवश्यक दस्तावेज़ या आवेदन प्रक्रिया पूछ सकते हैं।",
    greetingFollowUps: [
      "इंजीनियरिंग छात्रों के लिए कौन सी सरकारी योजनाएँ हैं?",
      "केंद्र और राज्य सरकार की योजनाओं में क्या अंतर है?",
      "ग्रामीण परिवार को कौन से लाभ मिल सकते हैं?",
      "आय प्रमाणपत्र का क्या उद्देश्य है?",
    ],
    generalNote: "यह सामान्य नागरिक जानकारी है (आधिकारिक पात्रता पुष्टि नहीं)। किसी विशेष योजना की पुष्टि के लिए उसका नाम पूछें।",
    directWithBest: (n) =>
      `आधिकारिक schemes.json डेटाबेस से प्राप्त रिकॉर्ड के आधार पर ${n} ऐसी योजना${n === 1 ? "" : "एँ"} मिली हैं जिनकी जाँची गई अनिवार्य शर्तें पूरी प्रतीत होती हैं। आवेदन से पहले आधिकारिक पोर्टल पर अंतिम नियम अवश्य जाँचें।`,
    directCheckOnly: (n) =>
      `आधिकारिक स्रोतों से ${n} प्रासंगिक योजना रिकॉर्ड मिले हैं। व्यक्तिगत पात्रता की पुष्टि के लिए नीचे दी गई शर्तें जाँचें।`,
    directCategoryOverview: (n, cats) =>
      `${cats ? `${cats} से संबंधित ` : ""}यहाँ ${n} प्रासंगिक सरकारी योजनाओं का विवरण है। बिना पूरी व्यक्तिगत जानकारी दिए भी आप इनके लाभ, पात्रता, दस्तावेज़ और आवेदन प्रक्रिया देख सकते हैं।`,
    directComparison: (n) =>
      `यहाँ ${n} प्रासंगिक सरकारी योजनाओं की निष्पक्ष तुलना दी गई है। कोई एक योजना सबके लिए समान रूप से बेहतर नहीं होती — सही चुनाव आपके राज्य व पात्रता पर निर्भर करता है।`,
    whyDefault: "आधिकारिक योजना रिकॉर्ड में दर्ज मानदंडों से मेल खाती है; अंतिम शर्तें स्रोत पोर्टल पर पुष्टि करें।",
    verifyOnPortal: "भुगतान की समय-सीमा इस रिकॉर्ड में सत्यापित नहीं है — आधिकारिक पोर्टल पर जाँचें।",
    checkPrefix: "अतिरिक्त सत्यापन आवश्यक: ",
    excludedNote: (names) => `दी गई जानकारी के आधार पर अपात्र या बाहर रखी गई योजनाएँ: ${names}।`,
    portalNote: "अंतिम पात्रता, समय-सीमा और आवेदन केवल आधिकारिक पोर्टल पर सत्यापित करें:",
    clarificationPrefix: "मैं इन सुझावों को और सटीक बना सकता हूँ यदि आप बताएँ: ",
    eligibilityDisclaimer: "प्रारंभिक मिलान या सामान्य उपयुक्तता आधिकारिक सरकारी पात्रता पुष्टि का स्थान नहीं लेती।",
    followUps: [
      "इन योजनाओं के लिए कौन से दस्तावेज़ चाहिए?",
      "इन योजनाओं में आवेदन कैसे करें?",
      "इन योजनाओं की तुलना करें।",
      "पश्चिम बंगाल की योजनाएँ दिखाएँ।",
    ],
    statusPrefix: "पात्रता स्थिति",
    sourcePrefix: "स्रोत",
    verifiedPrefix: "अंतिम सत्यापन",
    docsPrefix: "आवश्यक दस्तावेज़",
    procedurePrefix: "आवेदन प्रक्रिया",
    compareHeaders: ["पहलू"],
    compareRows: ["दायरा", "मंत्रालय / राज्य", "लाभ", "पात्रता", "दस्तावेज़", "आवेदन प्रक्रिया", "आधिकारिक स्रोत"],
  },
  bn: {
    greeting: "নমস্কার! আমি SchemeSaathi, আপনার সরকারি কল্যাণ সহায়ক। আপনি আমার কাছে ব্যক্তিগত প্রকল্পের পরামর্শ, শ্রেণি-ভিত্তিক প্রকল্প (ছাত্র, কৃষক, প্রবীণ নাগরিক, ছোট ব্যবসা), প্রকল্পের তুলনা, সহজ ভাষায় ব্যাখ্যা, প্রয়োজনীয় নথি বা আবেদন প্রক্রিয়া জানতে পারেন।",
    greetingFollowUps: [
      "ইঞ্জিনিয়ারিং ছাত্রদের জন্য কোন সরকারি প্রকল্প আছে?",
      "কেন্দ্রীয় ও রাজ্য সরকারি প্রকল্পের মধ্যে পার্থক্য কী?",
      "একটি গ্রামীণ পরিবার কী কী সুবিধা পেতে পারে?",
      "আয়ের সনদের উদ্দেশ্য কী?",
    ],
    generalNote: "এটি সাধারণ নাগরিক তথ্য (সরকারি যোগ্যতা নিশ্চয়তা নয়)। নির্দিষ্ট প্রকল্প যাচাই করতে তার নাম জিজ্ঞাসা করুন।",
    directWithBest: (n) =>
      `সরকারি schemes.json ডেটাবেসের ভিত্তিতে ${n}টি প্রকল্প পাওয়া গেছে যার যাচাইকৃত আবশ্যিক শর্তাবলি পূরণ হয়েছে। আবেদনের আগে সরকারি পোর্টালে চূড়ান্ত নিয়ম নিশ্চিত করুন।`,
    directCheckOnly: (n) =>
      `সরকারি সূত্র থেকে ${n}টি প্রাসঙ্গিক প্রকল্প রেকর্ড পাওয়া গেছে। ব্যক্তিগত যোগ্যতা নিশ্চিত করতে নিচের শর্তগুলি দেখুন।`,
    directCategoryOverview: (n, cats) =>
      `${cats ? `${cats} জুড়ে ` : ""}এখানে ${n}টি প্রাসঙ্গিক সরকারি প্রকল্পের বিবরণ দেওয়া হলো। সম্পূর্ণ ব্যক্তিগত তথ্য না দিয়েও আপনি এগুলির সুবিধা, সাধারণ যোগ্যতা, নথি ও আবেদন প্রক্রিয়া জানতে পারবেন।`,
    directComparison: (n) =>
      `এখানে ${n}টি প্রাসঙ্গিক সরকারি প্রকল্পের নিরপেক্ষ তুলনা দেওয়া হলো। কোনো একটি প্রকল্প সবার জন্য একভাবে সেরা নয় — উপযুক্ত প্রকল্প আপনার রাজ্য ও শর্তের ওপর নির্ভর করে।`,
    whyDefault: "সরকারি প্রকল্প রেকর্ডে থাকা শর্তের সাথে সামঞ্জস্যপূর্ণ; চূড়ান্ত শর্ত মূল পোর্টালে নিশ্চিত করুন।",
    verifyOnPortal: "অর্থ প্রদানের সময়সীমা এই রেকর্ডে যাচাইকৃত নয় — সরকারি পোর্টালে দেখুন।",
    checkPrefix: "অতিরিক্ত যাচাইকরণ প্রয়োজন: ",
    excludedNote: (names) => `আপনার তথ্যের ভিত্তিতে অযোগ্য বা বাদ দেওয়া প্রকল্প: ${names}।`,
    portalNote: "চূড়ান্ত যোগ্যতা, শেষ তারিখ ও আবেদন কেবল সরকারি পোর্টালে যাচাই করুন:",
    clarificationPrefix: "আপনি যদি আরও একটু তথ্য জানান তবে আমি তালিকাটি আরও নির্দিষ্ট করতে পারি: ",
    eligibilityDisclaimer: "প্রাথমিক মিল বা সাধারণ উপযুক্ততা সরকারি কর্তৃপক্ষের চূড়ান্ত যোগ্যতা নিশ্চয়তার বিকল্প নয়।",
    followUps: [
      "এই প্রকল্পগুলির জন্য কী কী নথি লাগবে?",
      "এই প্রকল্পগুলিতে কীভাবে আবেদন করব?",
      "এই প্রকল্পগুলির তুলনা করুন।",
      "পশ্চিমবঙ্গের প্রকল্পগুলি দেখান।",
    ],
    statusPrefix: "যোগ্যতার অবস্থা",
    sourcePrefix: "সূত্র",
    verifiedPrefix: "সর্বশেষ যাচাই",
    docsPrefix: "প্রয়োজনীয় নথিপত্র",
    procedurePrefix: "আবেদন প্রক্রিয়া",
    compareHeaders: ["বিষয়"],
    compareRows: ["পরিধি", "মন্ত্রণালয় / রাজ্য", "সুবিধা", "যোগ্যতা", "নথিপত্র", "আবেদন প্রক্রিয়া", "সরকারি সূত্র"],
  },
};

function truncateOnBoundary(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastStop = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("; "), slice.lastIndexOf(", "));
  if (lastStop > maxLen * 0.55) {
    return `${slice.slice(0, lastStop + 1).trim()}…`;
  }
  return `${slice.trim()}…`;
}

function extractVerifiedDocuments(s: SchemeRecord, lang: Lang): string {
  const loc = applyLocalizedOverlay(s, lang);
  const full = (loc.documents_full || s.documents_full || "").trim();
  if (full) return truncateOnBoundary(full, 360);
  const validIds = (s.documents_required || []).filter((d) => d && d !== "other");
  if (validIds.length > 0) return validIds.join(", ");
  return UNVERIFIED_MSG[lang];
}

function extractVerifiedProcedure(s: SchemeRecord, lang: Lang): string {
  const loc = applyLocalizedOverlay(s, lang);
  if (loc.application_steps && loc.application_steps.length > 0) {
    return truncateOnBoundary(loc.application_steps.slice(0, 3).join(" "), 400);
  }
  const full = (loc.how_to_apply_full || s.how_to_apply_full || "").trim();
  if (full) return truncateOnBoundary(full, 400);
  return UNVERIFIED_MSG[lang];
}

function extractVerifiedTiming(s: SchemeRecord, lang: Lang, fallback: string): string {
  const benefits = (s.benefits_full || "").trim();
  if (benefits) {
    const match = /[^.!?]*\b(per\s+(?:month|year|annum)|monthly|annual(?:ly)?|instal?ment|one[-\s]?time|reimburse|upon\s+approval|after\s+verification|at\s+the\s+time\s+of|every\s+\w+\s+months?)\b[^.!?]*[.!?]?/i.exec(benefits);
    if (match?.[0]) return truncateOnBoundary(match[0], 220);
  }
  return fallback;
}

export function buildOutOfScopeOrEmptyReply(lang: Lang, question?: string): LocalChatReply {
  const c = COPY[lang] || COPY.en;
  const q = String(question || "").trim();
  const isGreeting = /^(hi|hello|hey|namaste|namaskar|good\s+(morning|afternoon|evening)|thanks|thank\s+you|help)[\s!.?]*$|नमस्ते|नमस्कार|धन्यवाद|নমস্কার|হ্যালো|ধন্যবাদ/i.test(q);
  if (isGreeting) {
    return {
      answer: c.greeting,
      cited_slugs: [],
      structured: {
        response_type: "general",
        direct_answer: c.greeting,
        is_general_info: true,
        best_matches: [],
        need_to_check: [],
        not_for_you_note: "",
        follow_up_questions: c.greetingFollowUps,
        retrieved_sources: [],
      },
      mode: "catalog",
    };
  }

  const msg = UNVERIFIED_MSG[lang] || UNVERIFIED_MSG.en;
  const notice = SCOPE_NOTICE[lang] || SCOPE_NOTICE.en;
  return {
    answer: `${msg}\n\n${notice}`,
    cited_slugs: [],
    structured: {
      response_type: "clarification",
      direct_answer: msg,
      is_general_info: true,
      best_matches: [],
      need_to_check: [],
      not_for_you_note: "",
      follow_up_questions: c.greetingFollowUps.slice(0, 3),
      retrieved_sources: [],
      unverified_notice: notice,
    },
    mode: "catalog",
  };
}

export function generateLocalSchemeChat(opts: {
  question: string;
  lang: Lang;
  schemes: SchemeRecord[];
  profile?: CitizenProfile;
  history: ConversationTurnInput[];
  classified?: ClassifiedQuery;
}): LocalChatReply {
  const c = COPY[opts.lang] || COPY.en;
  const classified =
    opts.classified ||
    classifyAssistantQuery({
      question: opts.question,
      history: opts.history,
      profile: opts.profile,
      lang: opts.lang,
    });

  // Greetings or unrelated general queries get a polite, helpful response
  if (classified.isGreeting) {
    return buildOutOfScopeOrEmptyReply(opts.lang, opts.question);
  }
  if (classified.isUnrelatedGeneral && opts.schemes.length === 0) {
    const polite =
      opts.lang === "hi"
        ? "मैं मुख्य रूप से भारतीय सरकारी कल्याण योजनाओं, लाभों, पात्रता, दस्तावेज़ों और आवेदन प्रक्रियाओं में सहायता करता हूँ। मैं इस सामान्य विषय की पुष्टि आधिकारिक योजना डेटाबेस से नहीं कर सकता, लेकिन यदि आप किसी योजना या सरकारी सहायता के बारे में जानना चाहते हैं तो बेझिझक पूछें।"
        : opts.lang === "bn"
          ? "আমি মূলত ভারতের সরকারি কল্যাণ প্রকল্প, সুবিধা, যোগ্যতা, নথিপত্র এবং আবেদন প্রক্রিয়ায় সহায়তা করি। এই সাধারণ বিষয়টি আমি সরকারি প্রকল্প ডেটাবেস থেকে যাচাই করতে পারি না, তবে যেকোনো প্রকল্প বা সরকারি সহায়তা নিয়ে জিজ্ঞাসা করতে পারেন।"
          : "I'm primarily designed to help with Indian government welfare schemes, benefits, eligibility, documents, and application guidance. I can't verify this general topic from official government records, but feel free to ask anything about welfare programmes, categories, or citizen certificates.";
    return {
      answer: polite,
      cited_slugs: [],
      structured: {
        response_type: "general",
        direct_answer: polite,
        is_general_info: true,
        best_matches: [],
        need_to_check: [],
        not_for_you_note: "",
        follow_up_questions: c.greetingFollowUps.slice(0, 3),
        retrieved_sources: [],
      },
      mode: "catalog",
    };
  }

  // General government welfare conceptual questions answered directly with rich multilingual KB
  const matchedKbTopic = classified.knowledgeTopics.find((t) => Boolean(GENERAL_KNOWLEDGE_KB[t]));
  if (
    matchedKbTopic &&
    (classified.intent === "general_welfare_knowledge" ||
      classified.intent === "department_inquiry" ||
      classified.intent === "rejection_assistance" ||
      (classified.intent === "document_assistance" && opts.schemes.length === 0))
  ) {
    const entry = GENERAL_KNOWLEDGE_KB[matchedKbTopic][opts.lang] || GENERAL_KNOWLEDGE_KB[matchedKbTopic].en;
    const answerText = [entry.summary, ...entry.points.map((p) => `- ${p}`)].join("\n\n");
    return {
      answer: answerText,
      cited_slugs: [],
      structured: {
        response_type: "knowledge",
        direct_answer: entry.summary,
        key_points: entry.points,
        is_general_info: true,
        disclaimer: c.generalNote,
        best_matches: [],
        need_to_check: [],
        not_for_you_note: "",
        follow_up_questions: entry.followUps,
        official_portal_note: c.portalNote,
        official_portal_url: "https://www.myscheme.gov.in",
        retrieved_sources: [],
      },
      mode: "catalog",
    };
  }

  const topSchemes = opts.schemes.filter((s) => s.active).slice(0, 8);
  if (topSchemes.length === 0) {
    return buildOutOfScopeOrEmptyReply(opts.lang, opts.question);
  }

  const facts = extractFactsFromMessage(opts.question, opts.history, opts.profile);
  const { verdicts, excludedSlugs } = classifySchemesForTurn(topSchemes, facts, opts.lang, classified.intent);

  const best_matches: StructuredChatReply["best_matches"] = [];
  const need_to_check: StructuredChatReply["need_to_check"] = [];
  const excludedNames: string[] = [];

  for (const s of topSchemes) {
    const verdict = verdicts.find((v) => v.slug === s.slug);
    const loc = applyLocalizedOverlay(s, opts.lang);
    const elig = evaluateEligibility(s, facts.mergedProfile, opts.lang);
    const verifiedStatus = resolveVerifiedEligibilityStatus(elig, opts.lang);
    const safeSourceUrl = isOfficialGovUrl(s.source_url) ? s.source_url : "";
    const safeApplyUrl = isOfficialGovUrl(s.apply_url) ? s.apply_url : safeSourceUrl;
    const sourceName = extractSourceName(safeSourceUrl || safeApplyUrl, s.state_or_ministry || s.ministry);
    const docsStr = extractVerifiedDocuments(s, opts.lang);
    const procedureStr = extractVerifiedProcedure(s, opts.lang);
    const benefitStr =
      (loc.display_benefit_amount || s.benefit_amount || "").trim() ||
      (loc.display_benefit ? truncateOnBoundary(loc.display_benefit, 140) : "") ||
      UNVERIFIED_MSG[opts.lang];
    const deadlineInfo = extractDeadlineInfo(s, opts.lang);

    if (verdict?.bucket === "excluded" || (classified.intent === "personal_recommendation" && verifiedStatus.code === "ineligible")) {
      excludedNames.push(
        verifiedStatus.code === "ineligible"
          ? `${loc.display_title} (${verifiedStatus.label})`
          : loc.display_title
      );
      continue;
    }

    if (verifiedStatus.code === "eligible") {
      const satisfied =
        elig.satisfied_conditions.length > 0
          ? elig.satisfied_conditions.join("; ")
          : loc.display_eligibility_summary || c.whyDefault;
      best_matches.push({
        slug: s.slug,
        title: loc.display_title,
        benefit_amount: benefitStr,
        why_it_fits: satisfied,
        when_you_get_it: extractVerifiedTiming(s, opts.lang, c.verifyOnPortal),
        documents_needed: docsStr,
        next_step: procedureStr,
        source_url: safeSourceUrl,
        apply_url: safeApplyUrl || undefined,
        source_name: sourceName,
        last_verified_date: s.last_verified_date || s.checked_at || "",
        eligibility_code: "eligible",
        eligibility_status: verifiedStatus.label,
        deadline_info: deadlineInfo,
        verification_level: safeSourceUrl && docsStr !== UNVERIFIED_MSG[opts.lang] ? "verified" : "requires_confirmation",
      });
    } else {
      const missingText =
        elig.missing_conditions.length > 0
          ? `${c.checkPrefix}${elig.missing_conditions.slice(0, 4).join("; ")}.`
          : elig.summary || loc.display_eligibility_summary || UNVERIFIED_MSG[opts.lang];
      need_to_check.push({
        slug: s.slug,
        title: loc.display_title,
        benefit_amount: benefitStr,
        question_to_check: missingText,
        documents_needed: docsStr,
        next_step: procedureStr,
        source_url: safeSourceUrl,
        apply_url: safeApplyUrl || undefined,
        source_name: sourceName,
        last_verified_date: s.last_verified_date || s.checked_at || "",
        eligibility_code: "needs_info",
        eligibility_status: verifiedStatus.label,
        deadline_info: deadlineInfo,
        verification_level: "requires_confirmation",
      });
    }
  }

  if (best_matches.length === 0 && need_to_check.length === 0) {
    const emptyReply = buildOutOfScopeOrEmptyReply(opts.lang, opts.question);
    if (excludedNames.length > 0) {
      emptyReply.structured.not_for_you_note = c.excludedNote(excludedNames.join(", "));
      emptyReply.answer = `${emptyReply.answer}\n\n${emptyReply.structured.not_for_you_note}`;
    }
    return emptyReply;
  }

  // Build real side-by-side comparison table when intent is comparison
  let comparison_table: StructuredChatReply["comparison_table"] | undefined;
  if (classified.isComparison && topSchemes.length >= 2) {
    const picks = topSchemes.slice(0, 3);
    const locPicks = picks.map((s) => applyLocalizedOverlay(s, opts.lang));
    const headers = [...c.compareHeaders, ...locPicks.map((l) => truncateOnBoundary(l.display_title, 48))];
    const rows: string[][] = [
      [c.compareRows[0], ...picks.map((s) => (s.is_state_scheme ? `State (${s.state || s.state_or_ministry})` : "Central / All-India"))],
      [c.compareRows[1], ...locPicks.map((l, i) => truncateOnBoundary(l.display_ministry || picks[i].state_or_ministry || picks[i].ministry || "—", 64))],
      [c.compareRows[2], ...locPicks.map((l, i) => truncateOnBoundary(l.display_benefit_amount || l.display_benefit || picks[i].benefit.en || UNVERIFIED_MSG[opts.lang], 100))],
      [c.compareRows[3], ...locPicks.map((l, i) => truncateOnBoundary(l.display_eligibility_summary || picks[i].eligibility_summary || UNVERIFIED_MSG[opts.lang], 110))],
      [c.compareRows[4], ...picks.map((s) => truncateOnBoundary(extractVerifiedDocuments(s, opts.lang), 100))],
      [c.compareRows[5], ...picks.map((s) => truncateOnBoundary(extractVerifiedProcedure(s, opts.lang), 110))],
      [c.compareRows[6], ...picks.map((s) => extractSourceName(s.source_url || s.apply_url, s.state_or_ministry))],
    ];
    comparison_table = { headers, rows };
  }

  // Build steps for application/guidance questions
  let steps: StructuredChatReply["steps"] | undefined;
  if (classified.intent === "application_guidance" && topSchemes[0]) {
    const loc0 = applyLocalizedOverlay(topSchemes[0], opts.lang);
    if (loc0.application_steps?.length) {
      steps = loc0.application_steps.slice(0, 6).map((st, idx) => ({
        title: `${idx + 1}`,
        detail: st,
      }));
    }
  }

  const missingLabels = formatClarificationFields(classified.missingClarificationFields, opts.lang);
  const clarification_note =
    classified.needsProfileClarification && missingLabels.length > 0
      ? `${c.clarificationPrefix}${missingLabels.join(", ")}.`
      : undefined;

  const direct_answer = comparison_table
    ? c.directComparison(comparison_table.headers.length - 1)
    : classified.intent === "category_exploration"
      ? c.directCategoryOverview(
          best_matches.length + need_to_check.length,
          classified.relatedCategories
            .slice(0, 3)
            .map((cat) => {
              if (opts.lang === "en") return cat;
              const hiMap: Record<string, string> = {
                "Education & Scholarships": "शिक्षा और छात्रवृत्ति",
                "Banking & Financial Assistance": "बैंकिंग और वित्तीय सहायता",
                "Employment & Skill Development": "रोज़गार और कौशल विकास",
                "Agriculture & Rural Development": "कृषि और ग्रामीण विकास",
                "Health & Wellness": "स्वास्थ्य सेवाएँ",
                "Housing & Shelter": "आवास सहायता",
                "Women & Child": "महिला एवं बाल कल्याण",
                "Social Welfare": "सामाजिक कल्याण",
                "Business & Entrepreneurship": "व्यवसाय और उद्यमिता",
                "Senior Citizens & Pension": "वरिष्ठ नागरिक और पेंशन",
              };
              const bnMap: Record<string, string> = {
                "Education & Scholarships": "শিক্ষা ও বৃত্তি",
                "Banking & Financial Assistance": "ব্যাংকিং ও আর্থিক সহায়তা",
                "Employment & Skill Development": "কর্মসংস্থান ও দক্ষতা উন্নয়ন",
                "Agriculture & Rural Development": "কৃষি ও গ্রামোন্নয়ন",
                "Health & Wellness": "স্বাস্থ্যসেবা",
                "Housing & Shelter": "আবাসন সহায়তা",
                "Women & Child": "নারী ও শিশু কল্যাণ",
                "Social Welfare": "সামাজিক কল্যাণ",
                "Business & Entrepreneurship": "ব্যবসা ও উদ্যোগ",
                "Senior Citizens & Pension": "প্রবীণ নাগরিক ও পেনশন",
              };
              return (opts.lang === "hi" ? hiMap[cat] : bnMap[cat]) || cat;
            })
            .join(", ")
        )
      : best_matches.length > 0
        ? c.directWithBest(best_matches.length)
        : c.directCheckOnly(need_to_check.length);

  const raw: StructuredChatReply = {
    response_type: classified.responseType,
    direct_answer,
    ...(comparison_table ? { comparison_table } : {}),
    ...(steps ? { steps } : {}),
    ...(classified.intent === "category_exploration" && classified.relatedCategories.length > 0
      ? { categories_explored: classified.relatedCategories }
      : {}),
    ...(clarification_note ? { clarification_note } : {}),
    disclaimer: c.eligibilityDisclaimer,
    best_matches: best_matches.slice(0, 6),
    need_to_check: need_to_check.slice(0, 6),
    not_for_you_note: excludedNames.length > 0 ? c.excludedNote(excludedNames.join(", ")) : "",
    follow_up_questions: c.followUps,
    official_portal_note: c.portalNote,
    official_portal_url: "https://www.myscheme.gov.in",
  };

  const { cleaned, cited_slugs } = enforcePostCheckGuardrails(
    raw,
    topSchemes,
    excludedSlugs,
    opts.lang,
    facts.mergedProfile
  );

  const summaryParts = [cleaned.direct_answer];
  for (const m of cleaned.best_matches) {
    summaryParts.push(
      `${m.title} — ${c.statusPrefix}: ${m.eligibility_status}. ${m.benefit_amount}. ${c.docsPrefix}: ${m.documents_needed}. ${c.sourcePrefix}: ${m.source_name} (${c.verifiedPrefix}: ${m.last_verified_date}).`
    );
  }
  for (const n of cleaned.need_to_check) {
    summaryParts.push(
      `${n.title} — ${c.statusPrefix}: ${n.eligibility_status}. ${n.question_to_check} ${c.sourcePrefix}: ${n.source_name} (${c.verifiedPrefix}: ${n.last_verified_date}).`
    );
  }
  if (cleaned.clarification_note) summaryParts.push(cleaned.clarification_note);

  return {
    answer: summaryParts.join("\n\n"),
    cited_slugs,
    structured: cleaned,
    mode: "catalog",
  };
}

interface RejectionPattern {
  id: string;
  regex: RegExp;
  severity: "fixable" | "verification_needed" | "ineligible";
  text: Record<
    Lang,
    {
      issue: string;
      explanation: string;
      steps: string[];
      docs: string[];
    }
  >;
}

const REJECTION_PATTERNS: RejectionPattern[] = [
  {
    id: "ekyc",
    regex: /\b(e[-\s]?kyc|kyc\s*(pending|incomplete|failed|not\s*done)|otp\s*verification|biometric)\b|ई[\s-]*केवाईसी|কেওয়াইসি/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Incomplete e-KYC verification",
        explanation: "The benefit or application appears paused because Aadhaar e-KYC has not been completed or needs updating on the scheme portal.",
        steps: [
          "Open the official scheme portal and select the e-KYC option.",
          "Complete OTP verification with your Aadhaar-linked mobile number, or visit the nearest CSC centre for biometric e-KYC.",
          "Check your application status again after 2–3 working days.",
        ],
        docs: ["Aadhaar Card", "Aadhaar-linked mobile phone", "Application / Registration number"],
      },
      hi: {
        issue: "e-KYC सत्यापन अधूरा है",
        explanation: "आधार e-KYC पूरा न होने या अपडेट न होने के कारण आवेदन या लाभ रोका गया प्रतीत होता है।",
        steps: [
          "आधिकारिक योजना पोर्टल खोलें और e-KYC विकल्प चुनें।",
          "आधार से जुड़े मोबाइल नंबर से OTP सत्यापन करें, या नज़दीकी CSC केंद्र पर बायोमेट्रिक e-KYC कराएँ।",
          "2–3 कार्य दिवसों के बाद अपनी आवेदन स्थिति पुनः जाँचें।",
        ],
        docs: ["आधार कार्ड", "आधार से जुड़ा मोबाइल नंबर", "आवेदन / पंजीकरण संख्या"],
      },
      bn: {
        issue: "e-KYC যাচাই অসম্পূর্ণ",
        explanation: "আধার e-KYC সম্পূর্ণ না হওয়ায় বা আপডেট না থাকায় আবেদন বা সুবিধাটি আটকে থাকতে পারে।",
        steps: [
          "সরকারি প্রকল্প পোর্টাল খুলে e-KYC বিকল্পটি নির্বাচন করুন।",
          "আধার-যুক্ত মোবাইল নম্বরে OTP দিয়ে যাচাই করুন, অথবা নিকটবর্তী CSC কেন্দ্রে বায়োমেট্রিক e-KYC করান।",
          "২–৩ কার্যদিবস পর আবেদনের অবস্থা আবার দেখুন।",
        ],
        docs: ["আধার কার্ড", "আধার-যুক্ত মোবাইল নম্বর", "আবেদন / রেজিস্ট্রেশন নম্বর"],
      },
    },
  },
  {
    id: "income_certificate",
    regex: /\b(income\s*cert(?:ificate)?|family\s*income\s*proof|annual\s*income\s*proof|income\s*proof)\b|आय\s*प्रमाण\s*पत्र|आय\s*प्रमाणपत्र|আয়ের\s*সনদ|আয়\s*সনদ|আয়ের\s*প্রমাণপত্র/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Income certificate issue (resubmission or verification required)",
        explanation: "Your application is on hold or flagged because the submitted income certificate appears unclear, expired, missing, or needs re-verification.",
        steps: [
          "Check the required financial year and issuing authority (e.g., Tehsildar / SDO / e-District portal) specified for the scheme.",
          "Scan the original income certificate clearly with all seals, signatures, certificate number, and dates readable.",
          "Re-upload the legible copy on the official portal and keep the acknowledgement slip.",
        ],
        docs: ["Valid & legible Income Certificate", "Application / Registration ID", "Aadhaar Card"],
      },
      hi: {
        issue: "आय प्रमाणपत्र की समस्या (पुनः अपलोड या सत्यापन आवश्यक)",
        explanation: "अपलोड किया गया आय प्रमाणपत्र अस्पष्ट, अवधि-समाप्त, अधूरा या सत्यापन योग्य नहीं होने के कारण आपका आवेदन लंबित/अस्वीकार किया गया प्रतीत होता है।",
        steps: [
          "योजना के लिए आवश्यक वित्तीय वर्ष और जारीकर्ता अधिकारी (तहसीलदार / SDO / ई-डिस्ट्रिक्ट) की पुष्टि करें।",
          "मूल आय प्रमाणपत्र को स्पष्ट रूप से स्कैन करें ताकि मुहर, हस्ताक्षर, प्रमाणपत्र संख्या और तारीख साफ़ दिखाई दें।",
          "आधिकारिक पोर्टल पर स्पष्ट प्रति दोबारा अपलोड करें और रसीद सँभालकर रखें।",
        ],
        docs: ["मान्य एवं स्पष्ट आय प्रमाणपत्र", "आवेदन / पंजीकरण संख्या", "आधार कार्ड"],
      },
      bn: {
        issue: "আয়ের সনদ সংক্রান্ত সমস্যা (পুনরায় জমা বা যাচাই প্রয়োজন)",
        explanation: "জমা দেওয়া আয়ের সনদটি অস্পষ্ট, মেয়াদোত্তীর্ণ, অনুপস্থিত বা যাচাইযোগ্য না হওয়ায় আপনার আবেদনটি আটকে বা স্থগিত রাখা হয়েছে।",
        steps: [
          "প্রকল্পের জন্য প্রয়োজনীয় অর্থবছর ও প্রদানকারী কর্তৃপক্ষ (BDO / SDO / ই-ডিস্ট্রিক্ট) যাচাই করুন।",
          "মূল আয়ের সনদটি স্পষ্টভাবে স্ক্যান করুন যাতে সিল, স্বাক্ষর, সনদ নম্বর ও তারিখ পরিষ্কার বোঝা যায়।",
          "সরকারি পোর্টালে স্পষ্ট কপি পুনরায় আপলোড করুন এবং রসিদ সংরক্ষণ করুন।",
        ],
        docs: ["বৈধ ও স্পষ্ট আয়ের সনদ", "আবেদন / রেজিস্ট্রেশন নম্বর", "আধার কার্ড"],
      },
    },
  },
  {
    id: "unclear_document",
    regex: /\b(illegible|blur(?:ry|red)?|unreadable|not\s*clear|unclear|poor\s*quality|low\s*resolution|faded|not\s*legible|resubmit\s*(?:a\s*)?(?:clear|legible))\b|अस्पष्ट|पठनीय|धुंधला|অস্পষ্ট|পঠনযোগ্য|ঝাপসা/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Unclear or illegible uploaded document",
        explanation: "One or more uploaded document images or PDFs could not be read clearly by the verification officer, so the application has been put on hold for resubmission.",
        steps: [
          "Take a well-lit, flat scan or photo of the original document with all four corners, stamps, and text sharply visible.",
          "Save the file in the portal's accepted format and size limit (usually PDF/JPG) and preview it before uploading.",
          "Resubmit through the official portal before the correction deadline closes.",
        ],
        docs: ["Clear scan/PDF of the flagged document", "Application / Reference number", "Original certificate for cross-check"],
      },
      hi: {
        issue: "अपलोड किया गया दस्तावेज़ अस्पष्ट / अपठनीय है",
        explanation: "अपलोड की गई फ़ाइल या फोटो साफ़ न होने के कारण सत्यापन अधिकारी विवरण नहीं पढ़ पाए, इसलिए आवेदन सुधार हेतु रोका गया है।",
        steps: [
          "मूल दस्तावेज़ का अच्छी रोशनी में सीधा और स्पष्ट स्कैन लें जिसमें चारों कोने, मुहर और सभी अक्षर साफ़ दिखें।",
          "फ़ाइल को पोर्टल के मान्य फ़ॉर्मेट और आकार सीमा (PDF/JPG) में सहेजें और अपलोड से पहले प्रीव्यू करें।",
          "समय-सीमा समाप्त होने से पहले आधिकारिक पोर्टल पर दोबारा अपलोड करें।",
        ],
        docs: ["चिह्नित दस्तावेज़ का स्पष्ट स्कैन/PDF", "आवेदन / संदर्भ संख्या", "जाँच हेतु मूल प्रमाणपत्र"],
      },
      bn: {
        issue: "আপলোড করা নথি অস্পষ্ট বা অপঠনযোগ্য",
        explanation: "আপলোড করা ছবি বা PDF পরিষ্কারভাবে পড়া না যাওয়ায় যাচাইকারী কর্মকর্তা আবেদনটি সংশোধনের জন্য আটকে রেখেছেন।",
        steps: [
          "পর্যাপ্ত আলোয় মূল নথির সোজা ও স্পষ্ট স্ক্যান নিন যাতে চার কোণা, সিল ও লেখা পরিষ্কার দেখা যায়।",
          "পোর্টালের নির্ধারিত ফরম্যাট ও সাইজে (PDF/JPG) ফাইলটি সংরক্ষণ করে আপলোডের আগে প্রিভিউ দেখুন।",
          "সংশোধনের শেষ তারিখের আগে সরকারি পোর্টালে পুনরায় জমা দিন।",
        ],
        docs: ["চিহ্নিত নথির স্পষ্ট স্ক্যান/PDF", "আবেদন / রেফারেন্স নম্বর", "যাচাইয়ের জন্য মূল সনদ"],
      },
    },
  },
  {
    id: "expired_certificate",
    regex: /\b(expired|outdated|old\s*cert(?:ificate)?|validity\s*over|financial\s*year\s*mismatch|invalid\s*date|past\s*validity)\b|अवधि\s*समाप्त|पुराना\s*प्रमाण|মেয়াদোত্তীর্ণ|পুরোনো\s*সনদ/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Expired or outdated certificate",
        explanation: "A submitted certificate (such as income, caste, or domicile) appears past its validity period or issued for an older financial year.",
        steps: [
          "Check the issue date and validity window required for the current application cycle.",
          "Apply for a fresh certificate through your state e-District portal, Tehsildar, or SDO office.",
          "Upload the renewed certificate once issued and confirm your application updates.",
        ],
        docs: ["Renewed valid certificate", "Previous certificate copy", "Aadhaar Card"],
      },
      hi: {
        issue: "अवधि-समाप्त या पुराना प्रमाणपत्र",
        explanation: "जमा किया गया प्रमाणपत्र (जैसे आय, जाति या निवास) पुराना या पिछले वित्तीय वर्ष का प्रतीत होता है।",
        steps: [
          "वर्तमान आवेदन चक्र के लिए आवश्यक जारी तिथि और वैधता अवधि जाँचें।",
          "राज्य के ई-डिस्ट्रिक्ट पोर्टल, तहसीलदार या SDO कार्यालय से नया प्रमाणपत्र बनवाएँ।",
          "नया प्रमाणपत्र प्राप्त होने पर पोर्टल पर अपलोड करें।",
        ],
        docs: ["नवीनतम वैध प्रमाणपत्र", "पुराने प्रमाणपत्र की प्रति", "आधार कार्ड"],
      },
      bn: {
        issue: "মেয়াদোত্তীর্ণ বা পুরোনো সনদ",
        explanation: "জমা দেওয়া সনদটি (যেমন আয়, জাতি বা বাসস্থান) মেয়াদোত্তীর্ণ বা আগের অর্থবছরের বলে মনে হচ্ছে।",
        steps: [
          "বর্তমান আবেদন চক্রের জন্য প্রয়োজনীয় ইস্যু তারিখ ও মেয়াদ যাচাই করুন।",
          "রাজ্যের ই-ডিস্ট্রিক্ট পোর্টাল, BDO বা SDO অফিস থেকে নতুন সনদ সংগ্রহ করুন।",
          "নতুন সনদটি পোর্টালে আপলোড করে স্ট্যাটাস যাচাই করুন।",
        ],
        docs: ["নতুন বৈধ সনদ", "পুরোনো সনদের কপি", "আধার কার্ড"],
      },
    },
  },
  {
    id: "missing_document",
    regex: /\b(missing\s*(?:doc|document|cert|file|copy|attachment)|not\s*uploaded|not\s*attached|upload\s*pending|caste\s*cert|category\s*cert|domicile|residence\s*cert)\b|दस्तावेज़\s*गायब|अपलोड\s*नहीं|जाति\s*प्रमाण|निवास\s*प्रमाण|নথি\s*অনুপস্থিত|আপলোড\s*করা\s*হয়নি|জাতিগত\s*সনদ|বাসস্থান\s*সনদ/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Missing required document or certificate",
        explanation: "One or more mandatory supporting documents appear not to have been uploaded or attached with your application.",
        steps: [
          "Review the rejection remark to identify the exact missing certificate or attachment.",
          "Prepare a valid, clearly scanned copy from the relevant issuing authority.",
          "Upload the missing file under the document correction section on the official portal.",
        ],
        docs: ["Missing mandatory certificate (Caste / Domicile / Other)", "Aadhaar Card", "Application acknowledgement"],
      },
      hi: {
        issue: "आवश्यक दस्तावेज़ या प्रमाणपत्र गायब है",
        explanation: "आवेदन के साथ एक या अधिक अनिवार्य सहायक दस्तावेज़ अपलोड या संलग्न नहीं पाए गए हैं।",
        steps: [
          "नोटिस में उल्लिखित सटीक गायब दस्तावेज़ या प्रमाणपत्र की पहचान करें।",
          "संबंधित जारीकर्ता अधिकारी से प्राप्त मान्य दस्तावेज़ का स्पष्ट स्कैन तैयार रखें।",
          "आधिकारिक पोर्टल पर सुधार अनुभाग में दस्तावेज़ अपलोड करें।",
        ],
        docs: ["अनुपस्थित अनिवार्य प्रमाणपत्र (जाति / निवास / अन्य)", "आधार कार्ड", "आवेदन रसीद"],
      },
      bn: {
        issue: "প্রয়োজনীয় নথি বা সনদ অনুপস্থিত",
        explanation: "আবেদনের সাথে এক বা একাধিক আবশ্যিক সহায়ক নথি আপলোড বা সংযুক্ত করা হয়নি।",
        steps: [
          "নোটিশ থেকে ঠিক কোন নথি বা সনদটি বাদ পড়েছে তা চিহ্নিত করুন।",
          "সংশ্লিষ্ট কর্তৃপক্ষের ইস্যু করা বৈধ নথির স্পষ্ট স্ক্যান প্রস্তুত করুন।",
          "সরকারি পোর্টালের সংশোধন বিভাগে নথিটি আপলোড করুন।",
        ],
        docs: ["বাদ পড়া আবশ্যিক সনদ (জাতি / বাসস্থান / অন্যান্য)", "আধার কার্ড", "আবেদন রসিদ"],
      },
    },
  },
  {
    id: "name_dob_mismatch",
    regex: /\b(name\s*mismatch|spelling\s*mismatch|dob\s*mismatch|date\s*of\s*birth\s*mismatch|father'?s?\s*name\s*mismatch|demographic\s*mismatch|details?\s*do\s*not\s*match)\b|नाम\s*(मेल|गलत|अंतर|बेमेल)|जन्मतिथि\s*मेल|নামের\s*অমিল|বানান\s*ভুল|জন্মতারিখের\s*অমিল/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Name, spelling, or date-of-birth mismatch",
        explanation: "Your details on the application do not match Aadhaar, bank records, or supporting certificates, causing automated or manual verification to fail.",
        steps: [
          "Compare your name, parent's name, and date of birth across Aadhaar, bank passbook, marksheet, and scheme application.",
          "Update the incorrect record (for example at an Aadhaar Seva Kendra, bank branch, or issuing office) so all documents match exactly.",
          "Re-verify or resubmit your corrected details on the official portal.",
        ],
        docs: ["Aadhaar Card", "10th Marksheet / Birth Certificate", "Bank Passbook or flagged certificate"],
      },
      hi: {
        issue: "नाम, वर्तनी या जन्मतिथि का मेल न खाना",
        explanation: "आवेदन में दर्ज विवरण आधार, बैंक पासबुक या प्रमाणपत्रों से पूरी तरह मेल नहीं खा रहे हैं, इसलिए सत्यापन रुक गया है।",
        steps: [
          "आधार, बैंक पासबुक, मार्कशीट और आवेदन फॉर्म में नाम, पिता का नाम और जन्मतिथि मिलाएँ।",
          "जिस दस्तावेज़ में त्रुटि हो (आधार सेवा केंद्र, बैंक शाखा या संबंधित कार्यालय) वहाँ उसे सुधरवाएँ।",
          "सुधार के बाद आधिकारिक पोर्टल पर विवरण दोबारा सत्यापित करें।",
        ],
        docs: ["आधार कार्ड", "10वीं की मार्कशीट / जन्म प्रमाणपत्र", "बैंक पासबुक या संबंधित प्रमाणपत्र"],
      },
      bn: {
        issue: "নাম, বানান বা জন্মতারিখের অমিল",
        explanation: "আবেদনে দেওয়া তথ্যের সাথে আধার, ব্যাঙ্ক পাসবুক বা সনদের তথ্যের মিল না থাকায় যাচাই প্রক্রিয়া আটকে গেছে।",
        steps: [
          "আধার, ব্যাঙ্ক পাসবুক, মার্কশিট ও আবেদনপত্রে নিজের নাম, পিতার নাম এবং জন্মতারিখ মিলিয়ে দেখুন।",
          "যে নথিতে ভুল আছে (আধার কেন্দ্র, ব্যাঙ্ক বা সংশ্লিষ্ট অফিস) সেখান থেকে সংশোধন করান।",
          "সংশোধনের পর সরকারি পোর্টালে তথ্য পুনরায় যাচাই করুন।",
        ],
        docs: ["আধার কার্ড", "মাধ্যমিক অ্যাডমিট / জন্ম সনদ", "ব্যাঙ্ক পাসবুক বা সংশ্লিষ্ট সনদ"],
      },
    },
  },
  {
    id: "bank_account_ifsc",
    regex: /\b(ifsc|invalid\s*account|wrong\s*account|account\s*number|closed\s*account|dormant\s*account|inactive\s*account|account\s*frozen|pfms\s*reject|payment\s*failed|bank\s*detail)\b|आईएफएससी|खाता\s*संख्या|खाता\s*बंद|অ্যাকাউন্ট\s*নম্বর|আইএফএসসি|পেমেন্ট\s*ব্যর্থ/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Bank account or IFSC detail verification error",
        explanation: "The bank account number, IFSC code, or account status could not be validated by the payment gateway (e.g., PFMS), preventing benefit transfer.",
        steps: [
          "Confirm your account number, updated IFSC (especially after bank mergers), and that the account is active (not dormant/frozen).",
          "Check that the account is in the applicant's own name (not a mismatched joint/minor account if prohibited).",
          "Update the verified bank details on the official portal and track PFMS validation status.",
        ],
        docs: ["Updated Bank Passbook / Cancelled Cheque", "Aadhaar Card", "Bank KYC confirmation if account was dormant"],
      },
      hi: {
        issue: "बैंक खाता संख्या या IFSC विवरण सत्यापन त्रुटि",
        explanation: "भुगतान प्रणाली (जैसे PFMS) द्वारा खाता संख्या, IFSC कोड या खाता स्थिति सत्यापित न होने के कारण भुगतान अटका है।",
        steps: [
          "बैंक पासबुक से सही खाता संख्या, नया IFSC कोड (बैंक विलय के बाद बदला हो सकता है) और खाता सक्रिय होने की पुष्टि करें।",
          "सुनिश्चित करें कि खाता आवेदक के ही नाम से है।",
          "आधिकारिक पोर्टल पर सही बैंक विवरण अपडेट कर PFMS स्थिति जाँचें।",
        ],
        docs: ["अद्यतन बैंक पासबुक / रद्द चेक", "आधार कार्ड", "खाता निष्क्रिय था तो बैंक KYC पुष्टि"],
      },
      bn: {
        issue: "ব্যাঙ্ক অ্যাকাউন্ট নম্বর বা IFSC যাচাই ত্রুটি",
        explanation: "পেমেন্ট সিস্টেমে (যেমন PFMS) অ্যাকাউন্ট নম্বর, IFSC কোড বা অ্যাকাউন্টের সক্রিয় অবস্থা যাচাই না হওয়ায় টাকা পাঠানো যায়নি।",
        steps: [
          "পাসবুক থেকে সঠিক অ্যাকাউন্ট নম্বর, বর্তমান IFSC কোড এবং অ্যাকাউন্টটি সক্রিয় কিনা নিশ্চিত করুন।",
          "অ্যাকাউন্টটি আবেদনকারীর নিজস্ব নামে রয়েছে কিনা যাচাই করুন।",
          "সরকারি পোর্টালে সঠিক ব্যাঙ্ক তথ্য আপডেট করে PFMS স্ট্যাটাস দেখুন।",
        ],
        docs: ["হালনাগাদ ব্যাঙ্ক পাসবুক / বাতিল চেক", "আধার কার্ড", "প্রয়োজনে ব্যাঙ্ক KYC নিশ্চিতকরণ"],
      },
    },
  },
  {
    id: "aadhaar_dbt",
    regex: /\b(aadhaar\s*(?:seed|seeding|link|npci|dbt|not\s*seeded|unmapped|inactive|mismatch)|npci|dbt|bank\s*(?:seed|verif)|verification\s*by\s*bank)\b|बैंक\s*(खाता|सीडिंग|सत्यापन)|आधार\s*(सीडिंग|लिंक)|ব্যাংক|ব্যাঙ্ক|আধার\s*সিডিং/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Bank verification / Aadhaar DBT seeding issue",
        explanation: "Direct Benefit Transfer (DBT) payments fail when your bank account is not seeded with Aadhaar in NPCI or when bank verification is still pending.",
        steps: [
          "Visit your bank branch and submit a request for Aadhaar seeding (NPCI / DBT mapper enablement).",
          "Confirm that your account is active, KYC-verified, and matches your name exactly as on Aadhaar.",
          "Re-verify your bank/DBT status on the scheme portal after your bank confirms seeding.",
        ],
        docs: ["Bank Passbook / Cancelled Cheque", "Aadhaar Card", "DBT / NPCI seeding request form"],
      },
      hi: {
        issue: "बैंक सत्यापन / आधार DBT सीडिंग समस्या",
        explanation: "जब बैंक खाता NPCI/DBT में आधार से सीड नहीं होता या बैंक सत्यापन लंबित होता है, तो भुगतान रुक जाता है।",
        steps: [
          "अपनी बैंक शाखा में जाकर आधार सीडिंग (NPCI / DBT लिंकिंग) का आवेदन दें।",
          "सुनिश्चित करें कि आपका खाता सक्रिय है और नाम आधार से बिल्कुल मेल खाता है।",
          "बैंक द्वारा पुष्टि होने के बाद पोर्टल पर भुगतान स्थिति दोबारा जाँचें।",
        ],
        docs: ["बैंक पासबुक / रद्द चेक", "आधार कार्ड", "DBT / NPCI सीडिंग फ़ॉर्म"],
      },
      bn: {
        issue: "ব্যাঙ্ক যাচাই / আধার DBT সিডিং সমস্যা",
        explanation: "ব্যাঙ্ক অ্যাকাউন্ট NPCI/DBT-তে আধারের সাথে সিড করা না থাকলে বা ব্যাঙ্ক যাচাই বাকি থাকলে পেমেন্ট আটকে যায়।",
        steps: [
          "আপনার ব্যাঙ্ক শাখায় গিয়ে আধার সিডিং (NPCI / DBT লিঙ্কিং) এর আবেদন জমা দিন।",
          "অ্যাকাউন্টটি সক্রিয় কিনা এবং নাম আধারের সাথে হুবহু মিলছে কিনা নিশ্চিত করুন।",
          "ব্যাঙ্ক নিশ্চিত করার পর পোর্টালে পেমেন্টের অবস্থা পুনরায় যাচাই করুন।",
        ],
        docs: ["ব্যাঙ্ক পাসবুক / বাতিল চেক", "আধার কার্ড", "DBT / NPCI সিডিং ফর্ম"],
      },
    },
  },
  {
    id: "institution_verification",
    regex: /\b(institute|institution|school|college|university|head\s*of\s*institution|hoi|nodal\s*officer|ino|bonafide|enrollment\s*verif|marksheet\s*verif)\b|संस्थान\s*सत्यापन|विद्यालय|महाविद्यालय|প্রতিষ্ঠান\s*যাচাই|কলেজ|স্কুল/i,
    severity: "verification_needed",
    text: {
      en: {
        issue: "Institution / nodal officer verification pending",
        explanation: "Your application requires verification or approval from your school, college, institute nodal officer (INO), or head of institution (HOI).",
        steps: [
          "Contact your school or college's scholarship/nodal officer with your application printout and original documents.",
          "Request them to verify your enrollment, attendance, course, and bonafide details on the official portal before the institute deadline.",
          "Confirm on the portal that the status changes from pending at institute level to forwarded/verified.",
        ],
        docs: ["Application printout", "Bonafide / Enrollment Certificate", "Latest Marksheet & Fee Receipt"],
      },
      hi: {
        issue: "संस्थान / नोडल अधिकारी सत्यापन लंबित है",
        explanation: "आवेदन को आगे बढ़ाने के लिए आपके स्कूल, कॉलेज या संस्थान के नोडल अधिकारी (INO / HOI) द्वारा सत्यापन आवश्यक है।",
        steps: [
          "आवेदन प्रिंटआउट और मूल दस्तावेज़ लेकर अपने स्कूल/कॉलेज के छात्रवृत्ति या नोडल अधिकारी से मिलें।",
          "समय-सीमा से पहले पोर्टल पर नामांकन, कोर्स और बोनाफाइड विवरण सत्यापित करने का अनुरोध करें।",
          "पोर्टल पर स्थिति बदलकर आगे अग्रेषित (forwarded/verified) होने की पुष्टि करें।",
        ],
        docs: ["आवेदन का प्रिंटआउट", "बोनाफाइड / नामांकन प्रमाणपत्र", "नवीनतम मार्कशीट और शुल्क रसीद"],
      },
      bn: {
        issue: "প্রতিষ্ঠান / নোডাল অফিসার যাচাই বাকি আছে",
        explanation: "আপনার আবেদন এগিয়ে নিতে স্কুল, কলেজ বা প্রতিষ্ঠানের নোডাল অফিসার (INO / HOI) কর্তৃক যাচাই ও অনুমোদন প্রয়োজন।",
        steps: [
          "আবেদনের প্রিন্টআউট ও মূল নথি নিয়ে আপনার স্কুল বা কলেজের স্কলারশিপ/নোডাল অফিসারের সাথে যোগাযোগ করুন।",
          "নির্ধারিত তারিখের আগে পোর্টালে ভর্তি, কোর্স ও বোনাফাইড তথ্য যাচাই করতে অনুরোধ করুন।",
          "পোর্টালে স্ট্যাটাস পরিবর্তন হয়ে forwarded/verified হয়েছে কিনা নিশ্চিত করুন।",
        ],
        docs: ["আবেদনের প্রিন্টআউট", "বোনাফাইড / ভর্তির প্রমাণপত্র", "সাম্প্রতিক মার্কশিট ও ফি রসিদ"],
      },
    },
  },
  {
    id: "incomplete_application",
    regex: /\b(incomplete\s*app|incomplete\s*form|partially\s*filled|draft|not\s*final\s*submit|signature\s*missing|photo\s*missing|unsigned|declaration\s*not\s*signed)\b|अधूरा\s*आवेदन|हस्ताक्षर\s*नहीं|ফর্ম\s*অসম্পূর্ণ|স্বাক্ষর\s*নেই/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Incomplete application form or missing signature/photo",
        explanation: "The application appears missing mandatory fields, a final submission confirmation, a photograph, or a signed declaration.",
        steps: [
          "Open your application on the official portal and review every section for blank fields or unsubmitted drafts.",
          "Upload the required passport photo, signature, or signed declaration in the specified format.",
          "Click final submit and download the updated acknowledgement receipt.",
        ],
        docs: ["Recent passport-size photograph", "Scanned signature", "Signed self-declaration (if required)"],
      },
      hi: {
        issue: "अधूरा आवेदन फ़ॉर्म या हस्ताक्षर/फोटो गायब",
        explanation: "आवेदन में कोई अनिवार्य फ़ील्ड, अंतिम सबमिशन, फोटो या हस्ताक्षरित घोषणा-पत्र छूटा हुआ प्रतीत होता है।",
        steps: [
          "आधिकारिक पोर्टल पर आवेदन खोलें और प्रत्येक भाग में खाली फ़ील्ड या ड्राफ़्ट स्थिति की जाँच करें।",
          "आवश्यक पासपोर्ट फोटो, हस्ताक्षर या हस्ताक्षरित घोषणा-पत्र सही फ़ॉर्मेट में अपलोड करें।",
          "अंतिम सबमिट कर नई रसीद डाउनलोड करें।",
        ],
        docs: ["नवीनतम पासपोर्ट आकार फोटो", "स्कैन किए गए हस्ताक्षर", "हस्ताक्षरित स्व-घोषणापत्र (यदि आवश्यक हो)"],
      },
      bn: {
        issue: "অসম্পূর্ণ আবেদনপত্র বা স্বাক্ষর/ছবি অনুপস্থিত",
        explanation: "আবেদনে কোনো আবশ্যিক তথ্য, চূড়ান্ত সাবমিট, ছবি বা স্বাক্ষরিত ঘোষণাপত্র বাদ পড়েছে বলে মনে হচ্ছে।",
        steps: [
          "সরকারি পোর্টালে আবেদন খুলে প্রতিটি অংশে ফাঁকা ঘর বা ড্রাফট অবস্থা পরীক্ষা করুন।",
          "নির্ধারিত ফরম্যাটে পাসপোর্ট ছবি, স্বাক্ষর বা স্বাক্ষরিত ঘোষণাপত্র আপলোড করুন।",
          "চূড়ান্ত সাবমিট করে হালনাগাদ রসিদ ডাউনলোড করুন।",
        ],
        docs: ["সাম্প্রতিক পাসপোর্ট সাইজের ছবি", "স্ক্যান করা স্বাক্ষর", "স্বাক্ষরিত ঘোষণাপত্র (প্রয়োজনে)"],
      },
    },
  },
  {
    id: "duplicate_application",
    regex: /\b(duplicate|already\s*beneficiary|already\s*registered|already\s*exists|multiple\s*application|double\s*benefit|availing\s*another)\b|डुप्लीकेट|पहले\s*से\s*लाभार्थी|दोबारा\s*आवेदन|ডুপ্লিকেট|একাধিক\s*আবেদন|আগে\s*থেকেই\s*নথিভুক্ত/i,
    severity: "verification_needed",
    text: {
      en: {
        issue: "Duplicate application or existing beneficiary record",
        explanation: "The system flagged a matching Aadhaar, mobile, bank, or applicant record already registered under this or a restricted overlapping scheme.",
        steps: [
          "Check whether you accidentally submitted two applications (or a renewal vs fresh application) or are already receiving another overlapping benefit.",
          "If this is an error, collect your ID proof and prior status screenshot and submit a clarification/grievance to the nodal office.",
          "Do not submit another fresh application before the duplicate flag is cleared.",
        ],
        docs: ["Aadhaar Card", "Application acknowledgement ID(s)", "Screenshot showing the duplicate flag"],
      },
      hi: {
        issue: "डुप्लीकेट आवेदन या पहले से मौजूद लाभार्थी रिकॉर्ड",
        explanation: "सिस्टम में आपके आधार, मोबाइल या बैंक विवरण से मिलता-जुलता कोई अन्य आवेदन या मौजूदा लाभार्थी रिकॉर्ड मिला है।",
        steps: [
          "जाँचें कि कहीं गलती से दो आवेदन (या रिन्यूअल की जगह नया आवेदन) जमा नहीं हुए या कोई समान योजना पहले से चालू तो नहीं है।",
          "यदि यह त्रुटि है, तो पहचान प्रमाण और स्टेटस स्क्रीनशॉट के साथ नोडल कार्यालय में स्पष्टीकरण दर्ज करें।",
          "डुप्लीकेट फ्लैग हटने से पहले नया आवेदन दोबारा न भरें।",
        ],
        docs: ["आधार कार्ड", "आवेदन रसीद / संदर्भ संख्या", "डुप्लीकेट संदेश का स्क्रीनशॉट"],
      },
      bn: {
        issue: "ডুপ্লিকেট আবেদন বা আগে থেকে নথিভুক্ত রেকর্ড",
        explanation: "সিস্টেমে আপনার আধার, মোবাইল বা ব্যাঙ্ক তথ্যের সাথে মিল থাকা অন্য একটি আবেদন বা চলমান সুবিধা পাওয়া গেছে।",
        steps: [
          "ভুলবশত দুটি আবেদন (বা রিনিউয়ালের বদলে নতুন আবেদন) জমা পড়েছে কিনা বা অন্য কোনো সমধর্মী সুবিধা চালু আছে কিনা যাচাই করুন।",
          "ভুলবশত হয়ে থাকলে পরিচয়পত্র ও স্ক্রিনশটসহ নোডাল অফিসে অভিযোগ জমা দিন।",
          "ডুপ্লিকেট চিহ্ন না ওঠা পর্যন্ত পুনরায় নতুন আবেদন করবেন না।",
        ],
        docs: ["আধার কার্ড", "আবেদন রসিদ / রেফারেন্স নম্বর", "ডুপ্লিকেট বার্তার স্ক্রিনশট"],
      },
    },
  },
  {
    id: "land_record",
    regex: /\b(land\s*(record|seed|seeding|mismatch|mutation|verification)|khasra|khata|khatian|ror|patta|plot)\b/i,
    severity: "verification_needed",
    text: {
      en: {
        issue: "Land record verification pending or mismatched",
        explanation: "Your application requires updated land ownership records (Khata/Khasra/Khatian) matching the applicant's name.",
        steps: [
          "Obtain your latest certified land record copy from the state Bhulekh portal or local revenue office.",
          "Visit the Tehsil / Block Agriculture / Patwari office to update land seeding and correct any spelling mismatch.",
          "Submit the corrected record reference on the official scheme portal.",
        ],
        docs: ["Latest Land Record (Khata / Khasra / Khatian)", "Aadhaar Card", "Application reference slip"],
      },
      hi: {
        issue: "भूमि रिकॉर्ड सत्यापन लंबित या बेमेल है",
        explanation: "आवेदन के लिए आवेदक के नाम से मेल खाते अद्यतन भूमि स्वामित्व रिकॉर्ड (खाता/खसरा/खतौनी) की आवश्यकता है।",
        steps: [
          "राज्य के भूलेख पोर्टल या राजस्व कार्यालय से नवीनतम प्रमाणित भूमि रिकॉर्ड प्राप्त करें।",
          "तहसील / ब्लॉक कृषि / पटवारी कार्यालय में जाकर नाम सुधार व लैंड सीडिंग पूरी कराएँ।",
          "आधिकारिक पोर्टल पर अपडेट किया गया विवरण पुनः जमा करें।",
        ],
        docs: ["नवीनतम भूमि रिकॉर्ड (खाता / खसरा / खतौनी)", "आधार कार्ड", "आवेदन संदर्भ पर्ची"],
      },
      bn: {
        issue: "জমির রেকর্ড যাচাই বাকি বা অমিল রয়েছে",
        explanation: "আবেদনকারীর নামের সাথে মিল রেখে হালনাগাদ জমির মালিকানার রেকর্ড (খতিয়ান/দাগ/পর্চা) প্রয়োজন।",
        steps: [
          "রাজ্যের ভূমি পোর্টাল বা ব্লক ভূমি অফিস থেকে সাম্প্রতিক জমির পর্চা সংগ্রহ করুন।",
          "ব্লক কৃষি বা ভূমি অফিসে গিয়ে নামের বানান সংশোধন ও ল্যান্ড সিডিং করান।",
          "সংশোধিত রেকর্ডের তথ্য সরকারি পোর্টালে জমা দিন।",
        ],
        docs: ["সাম্প্রতিক জমির রেকর্ড (খতিয়ান / পর্চা)", "আধার কার্ড", "আবেদন স্লিপ"],
      },
    },
  },
  {
    id: "document_general",
    regex: /\b(document\s*(?:invalid|mismatch|issue|verif|error|rejected|required)|resubmit)\b|दस्तावेज़|প্রমাণপত্র|নথি/i,
    severity: "fixable",
    text: {
      en: {
        issue: "Supporting document needs correction or resubmission",
        explanation: "A supporting document attached to your application requires correction, re-verification, or clearer resubmission before approval.",
        steps: [
          "Check the portal remark to confirm which exact document needs updating.",
          "Obtain a valid, matching certificate and scan it clearly in the required file format.",
          "Resubmit the updated file on the official portal and track verification status.",
        ],
        docs: ["Flagged supporting certificate", "Aadhaar Card", "Application acknowledgement"],
      },
      hi: {
        issue: "सहायक दस्तावेज़ में सुधार या पुनः अपलोड आवश्यक",
        explanation: "आवेदन के साथ जुड़े किसी सहायक दस्तावेज़ को स्वीकृति से पहले सुधारने या स्पष्ट रूप से दोबारा जमा करने की आवश्यकता है।",
        steps: [
          "पोर्टल रिमार्क देखकर पुष्टि करें कि कौन-सा दस्तावेज़ अपडेट करना है।",
          "मान्य और सही विवरण वाला प्रमाणपत्र प्राप्त कर स्पष्ट रूप से स्कैन करें।",
          "आधिकारिक पोर्टल पर नया दस्तावेज़ अपलोड कर स्थिति ट्रैक करें।",
        ],
        docs: ["चिह्नित सहायक प्रमाणपत्र", "आधार कार्ड", "आवेदन रसीद"],
      },
      bn: {
        issue: "সহায়ক নথি সংশোধন বা পুনরায় জমা দেওয়া প্রয়োজন",
        explanation: "আবেদনের সাথে যুক্ত কোনো একটি সহায়ক নথি অনুমোদনের আগে সংশোধন বা স্পষ্টভাবে পুনরায় আপলোড করা প্রয়োজন।",
        steps: [
          "পোর্টালের মন্তব্য দেখে নিশ্চিত করুন কোন নথিটি আপডেট করতে হবে।",
          "বৈধ ও সঠিক তথ্যযুক্ত সনদটি স্পষ্টভাবে স্ক্যান করুন।",
          "সরকারি পোর্টালে আপডেট করা ফাইল জমা দিয়ে স্ট্যাটাস লক্ষ্য করুন।",
        ],
        docs: ["চিহ্নিত সহায়ক সনদ", "আধার কার্ড", "আবেদন রসিদ"],
      },
    },
  },
  {
    id: "ineligible_rule",
    regex: /\b(income\s*tax|ineligible|not\s*eligible|exceeds?\s*income|age\s*limit|excluded|criteria\s*not\s*met|rejected\s*due\s*to)\b|अस्वीकृत|अपात्र|आयु\s*सीमा|প্রত্যাখ্যাত|অযোগ্য|বাতিল/i,
    severity: "ineligible",
    text: {
      en: {
        issue: "Eligibility rule clarification required",
        explanation: "The notice indicates that the application may not meet a mandatory scheme rule (such as income ceiling, age limit, or exclusion criteria). Official verification is recommended.",
        steps: [
          "Review the scheme's official eligibility and exclusion rules carefully to confirm whether the rule applies to you.",
          "If this is a mistake (for example, an incorrect income or tax flag), gather supporting proof and submit a grievance.",
          "If you do not qualify for this scheme, explore alternative central or state schemes on SchemeSaathi.",
        ],
        docs: ["Latest Income Certificate", "Identity proof", "Official rejection notice copy"],
      },
      hi: {
        issue: "पात्रता नियम पर स्पष्टीकरण आवश्यक",
        explanation: "नोटिस के अनुसार आवेदन किसी अनिवार्य पात्रता नियम (आय सीमा, आयु सीमा या अपवाद शर्त) को पूरा नहीं कर रहा हो सकता है।",
        steps: [
          "आधिकारिक पात्रता और अपवाद नियमों को ध्यान से पढ़ें कि यह अस्वीकृति आप पर लागू होती है या नहीं।",
          "यदि यह गलती से हुआ है (जैसे गलत आय प्रविष्टि या टैक्स फ्लैग), तो प्रमाण सहित शिकायत दर्ज करें।",
          "यदि आप इस योजना के पात्र नहीं हैं, तो स्कीमसाथी पर अन्य वैकल्पिक योजनाएँ खोजें।",
        ],
        docs: ["नवीनतम आय प्रमाणपत्र", "पहचान प्रमाण", "आधिकारिक अस्वीकृति नोटिस की प्रति"],
      },
      bn: {
        issue: "যোগ্যতার শর্ত সম্পর্কে স্পষ্টীকরণ প্রয়োজন",
        explanation: "নোটিশ অনুযায়ী আবেদনটি কোনো আবশ্যিক শর্ত (আয়ের সীমা, বয়সসীমা বা বাতিলের শর্ত) পূরণ নাও করতে পারে।",
        steps: [
          "প্রকল্পের সরকারি যোগ্যতা ও বাতিলের নিয়মগুলি ভালোভাবে মিলিয়ে দেখুন।",
          "ভুলবশত এটি হলে (যেমন ভুল আয় তথ্য), প্রমাণসহ অভিযোগ জমা দিন।",
          "এই প্রকল্পের যোগ্য না হলে স্কিমসাথীতে বিকল্প কেন্দ্রীয় বা রাজ্য প্রকল্প খুঁজুন।",
        ],
        docs: ["সাম্প্রতিক আয়ের সনদ", "পরিচয়পত্র", "সরকারি বাতিল নোটিশের কপি"],
      },
    },
  },
];

export function matchRejectionPattern(noticeText: string): { id: string; severity: "fixable" | "verification_needed" | "ineligible" } | null {
  const matched = REJECTION_PATTERNS.find((p) => p.regex.test(noticeText));
  return matched ? { id: matched.id, severity: matched.severity } : null;
}

export function canAnswerConceptLocally(classified: ClassifiedQuery): boolean {
  const matchedKbTopic = classified.knowledgeTopics.find((t) => Boolean(GENERAL_KNOWLEDGE_KB[t]));
  return Boolean(
    matchedKbTopic &&
      (classified.intent === "general_welfare_knowledge" ||
        classified.intent === "department_inquiry" ||
        classified.intent === "rejection_assistance")
  );
}

const GENERIC_NOTICE_WORDS = new Set([
  "scholarship", "fellowship", "scheme", "yojana", "prakalpa", "grant", "subsidy",
  "pension", "loan", "housing", "insurance", "income", "certificate", "bank",
  "account", "aadhaar", "aadhar", "student", "farmer", "women", "health",
  "education", "employment", "welfare", "financial", "assistance", "support",
  "application", "portal", "online", "government", "national", "central", "state",
  "india", "indian", "rural", "urban", "minor", "family", "benefit", "development",
  "hold", "pending", "rejected", "approved", "resubmit", "legible", "document",
]);

export function classifyOfficialLink(url?: string): {
  url: string;
  label: "official_portal" | "scheme_info_page" | "general_portal";
} {
  if (!url || !isOfficialGovUrl(url)) {
    return { url: "https://www.myscheme.gov.in", label: "general_portal" };
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if ((host === "myscheme.gov.in" || host === "www.myscheme.gov.in")) {
      if (parsed.pathname.includes("/schemes/")) {
        return { url, label: "scheme_info_page" };
      }
      return { url, label: "general_portal" };
    }
    return { url, label: "official_portal" };
  } catch {
    return { url: "https://www.myscheme.gov.in", label: "general_portal" };
  }
}

export interface SchemeIdentificationResult {
  status: "confirmed" | "multiple_matches" | "unknown";
  matchedScheme?: SchemeRecord;
  possibleMatches: { slug: string; title: string; state_or_ministry: string }[];
  identificationNote?: string;
}

function getSchemeAcronym(title: string): string {
  const paren = title.match(/\(([A-Z][A-Z0-9-]{2,12})\)/);
  if (paren) return paren[1].toLowerCase();
  return "";
}

export function identifySchemeFromNotice(opts: {
  noticeText: string;
  explicitSlug?: string;
  allSchemes: SchemeRecord[];
  lang: Lang;
}): SchemeIdentificationResult {
  const { noticeText, explicitSlug, allSchemes, lang } = opts;

  if (explicitSlug) {
    const exact = allSchemes.find((s) => s.slug === explicitSlug && s.active);
    if (exact) {
      return { status: "confirmed", matchedScheme: exact, possibleMatches: [] };
    }
  }

  const normalized = noticeText.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  const titleHits: SchemeRecord[] = [];
  const slugHits: SchemeRecord[] = [];
  const acronymHits: SchemeRecord[] = [];

  for (const s of allSchemes) {
    if (!s.active) continue;
    const cleanTitle = (s.title.en || "").toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
    if (cleanTitle.length >= 12 && normalized.includes(cleanTitle)) {
      titleHits.push(s);
      continue;
    }
    const slugLower = s.slug.toLowerCase();
    if (
      slugLower.length >= 5 &&
      !GENERIC_NOTICE_WORDS.has(slugLower) &&
      slugLower.includes("-") &&
      new RegExp(`\\b${slugLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(normalized)
    ) {
      slugHits.push(s);
      continue;
    }
    const acr = getSchemeAcronym(s.title.en || "");
    if (
      acr.length >= 4 &&
      !GENERIC_NOTICE_WORDS.has(acr) &&
      new RegExp(`\\b${acr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(normalized)
    ) {
      acronymHits.push(s);
    }
  }

  const candidates =
    titleHits.length > 0
      ? titleHits
      : slugHits.length > 0
        ? slugHits
        : acronymHits;

  if (candidates.length === 1) {
    return { status: "confirmed", matchedScheme: candidates[0], possibleMatches: [] };
  }

  if (candidates.length > 1) {
    const note =
      lang === "hi"
        ? "इस नोटिस के शब्दों से एक से अधिक योजनाएँ मेल खाती हैं। सटीक आधिकारिक लिंक के लिए नीचे सही योजना चुनें।"
        : lang === "bn"
          ? "এই নোটিশের শব্দের সাথে একাধিক প্রকল্প মিলেছে। সঠিক সরকারি লিঙ্কের জন্য নিচে সঠিক প্রকল্পটি নির্বাচন করুন।"
          : "More than one scheme matched this notice. Please select the correct scheme below before using a specific portal link.";
    return {
      status: "multiple_matches",
      possibleMatches: candidates.slice(0, 5).map((s) => ({
        slug: s.slug,
        title: applyLocalizedOverlay(s, lang).display_title,
        state_or_ministry: s.state_or_ministry || s.ministry || "",
      })),
      identificationNote: note,
    };
  }

  const unknownNote =
    lang === "hi"
      ? "हम इस नोटिस से किसी विशिष्ट योजना की पुष्टि नहीं कर सके। कृपया ऊपर योजना चुनें या आधिकारिक पोर्टल पर सत्यापन करें।"
      : lang === "bn"
        ? "এই নোটিশ থেকে কোনো নির্দিষ্ট প্রকল্প নিশ্চিত করা যায়নি। অনুগ্রহ করে উপরে প্রকল্প নির্বাচন করুন বা সরকারি পোর্টালে যাচাই করুন।"
        : "We could not confirm which specific scheme this notice belongs to. Select the scheme above or verify on the official portal before submitting the appeal.";

  return {
    status: "unknown",
    possibleMatches: [],
    identificationNote: unknownNote,
  };
}

export function diagnoseRejectionLocally(opts: {
  noticeText: string;
  schemeSlug?: string;
  lang: Lang;
  schemes: SchemeRecord[];
  identification?: SchemeIdentificationResult;
}): LocalDiagnosisResult {
  const idResult =
    opts.identification ||
    identifySchemeFromNotice({
      noticeText: opts.noticeText,
      explicitSlug: opts.schemeSlug,
      allSchemes: opts.schemes,
      lang: opts.lang,
    });
  const matchedScheme = idResult.status === "confirmed" ? idResult.matchedScheme : undefined;
  const pattern = REJECTION_PATTERNS.find((p) => p.regex.test(opts.noticeText));
  const locScheme = matchedScheme ? applyLocalizedOverlay(matchedScheme, opts.lang) : null;
  const schemeName =
    locScheme?.display_title ||
    (opts.lang === "hi"
      ? "[योजना का नाम दर्ज करें]"
      : opts.lang === "bn"
        ? "[প্রকল্পের নাম লিখুন]"
        : "[Enter Scheme Name]");
  const linkInfo = matchedScheme
    ? classifyOfficialLink(matchedScheme.source_url)
    : { url: "https://www.myscheme.gov.in", label: "general_portal" as const };
  const excerpt = opts.noticeText.trim().slice(0, 280);

  if (pattern) {
    const t = pattern.text[opts.lang] || pattern.text.en;
    const appeal =
      opts.lang === "hi"
        ? `विषय: ${schemeName} आवेदन समीक्षा / सुधार हेतु अनुरोध\n\nमहोदय/महोदया,\nमेरा आवेदन (संदर्भ संख्या: [आवेदन संख्या दर्ज करें]) निम्नलिखित सूचना के कारण लंबित/अस्वीकार दिखाया गया है: "${excerpt}".\nकृपया मेरे संलग्न दस्तावेज़ों की पुनः जाँच कर आवश्यक सुधार की अनुमति देने की कृपा करें।\n\nभवदीय,\n[आपका नाम]\n[मोबाइल नंबर]\n[ज़िला एवं राज्य]`
        : opts.lang === "bn"
          ? `বিষয়: ${schemeName} আবেদন পুনর্বিবেচনা / সংশোধনের অনুরোধ\n\nমহাশয়/মহাশয়া,\nআমার আবেদন (রেফারেন্স নম্বর: [আবেদন নম্বর লিখুন]) নিম্নলিখিত বার্তার কারণে আটকে/বাতিল দেখানো হচ্ছে: "${excerpt}".\nঅনুগ্রহ করে সংযুক্ত নথিগুলি পুনরায় যাচাই করে প্রয়োজনীয় সংশোধনের ব্যবস্থা করুন।\n\nবিনীত,\n[আপনার নাম]\n[মোবাইল নম্বর]\n[জেলা ও রাজ্য]`
          : `Subject: Request for review / rectification of ${schemeName} application\n\nSir/Madam,\nMy application (Reference ID: [Enter Application Number]) is currently marked pending/rejected with the following message: "${excerpt}".\nI have enclosed my supporting documents for verification. Kindly review my record and guide me on any further action required.\n\nSincerely,\n[Your Full Name]\n[Mobile Number]\n[District, State]`;

    return {
      probable_issue: t.issue,
      severity: pattern.severity,
      plain_explanation: t.explanation,
      next_steps: t.steps,
      documents_to_prepare: t.docs,
      appeal_draft: appeal,
      official_link: linkInfo.url,
      official_link_label: linkInfo.label,
      matched_scheme_slug: matchedScheme?.slug,
      scheme_identification_status: idResult.status,
      possible_matches: idResult.possibleMatches.length > 0 ? idResult.possibleMatches : undefined,
      identification_note: idResult.identificationNote,
    };
  }

  const fallback =
    opts.lang === "hi"
      ? {
          issue: "आवेदन सत्यापन या दस्तावेज़ समीक्षा आवश्यक",
          explanation: "नोटिस के सटीक कारण के लिए स्थानीय कार्यालय या आधिकारिक पोर्टल पर आवेदन स्थिति की जाँच करना आवश्यक है।",
          steps: [
            "आधिकारिक पोर्टल पर लॉग इन करके पूरा स्टेटस और रिमार्क नोट करें।",
            "यदि कोई दस्तावेज़ माँगा गया है, तो स्पष्ट प्रति के साथ नज़दीकी CSC / ब्लॉक कार्यालय में संपर्क करें।",
            "असहमति होने पर नीचे दिए गए अपील प्रारूप का उपयोग कर शिकायत दर्ज करें।",
          ],
          docs: ["आवेदन रसीद / संदर्भ संख्या", "आधार कार्ड", "अस्वीकृति नोटिस का स्क्रीनशॉट / PDF"],
          appeal: `विषय: ${schemeName} आवेदन स्थिति पर स्पष्टीकरण हेतु अनुरोध\n\nमहोदय/महोदया,\nमेरे आवेदन (संदर्भ संख्या: [आवेदन संख्या दर्ज करें]) के संबंध में प्राप्त सूचना: "${excerpt}". कृपया मुझे आवश्यक अगले कदमों और अपेक्षित दस्तावेज़ों की जानकारी प्रदान करें।\n\nभवदीय,\n[आपका नाम]\n[मोबाइल नंबर]`,
        }
      : opts.lang === "bn"
        ? {
            issue: "আবেদন যাচাই বা নথি পর্যালোচনা প্রয়োজন",
            explanation: "নোটিশের সুনির্দিষ্ট কারণ নিশ্চিত করতে সরকারি পোর্টাল বা স্থানীয় অফিসে আবেদনের বিস্তারিত অবস্থা যাচাই করা প্রয়োজন।",
            steps: [
              "সরকারি পোর্টালে লগ ইন করে সম্পূর্ণ স্ট্যাটাস ও মন্তব্যটি দেখুন।",
              "কোনো নথি চাওয়া হলে স্পষ্ট কপিসহ নিকটবর্তী CSC / ব্লক অফিসে যোগাযোগ করুন।",
              "প্রয়োজনে নিচের আপিল খসড়া ব্যবহার করে অভিযোগ জমা দিন।",
            ],
            docs: ["আবেদন রসিদ / রেফারেন্স নম্বর", "আধার কার্ড", "বাতিল নোটিশের স্ক্রিনশট / PDF"],
            appeal: `বিষয়: ${schemeName} আবেদনের অবস্থা সম্পর্কে স্পষ্টীকরণের অনুরোধ\n\nমহাশয়/মহাশয়া,\nআমার আবেদন (রেফারেন্স নম্বর: [আবেদন নম্বর লিখুন]) সম্পর্কে প্রাপ্ত বার্তা: "${excerpt}". অনুগ্রহ করে পরবর্তী প্রয়োজনীয় পদক্ষেপ ও নথির বিবরণ জানান।\n\nবিনীত,\n[আপনার নাম]\n[মোবাইল নম্বর]`,
          }
        : {
            issue: "Application verification or manual review needed",
            explanation: "The exact hold reason isn't matched automatically, so please review the full status remark on the official scheme portal or contact the local nodal office.",
            steps: [
              "Log in to the official scheme portal and check the detailed verification remark.",
              "Keep your acknowledgement slip, ID proof, and supporting certificates ready and visit your local CSC or block office if requested.",
              "Use the appeal/grievance draft below to request written clarification on the portal.",
            ],
            docs: ["Application acknowledgement / Reference ID", "Aadhaar Card", "Copy/screenshot of the notice"],
            appeal: `Subject: Request for clarification on ${schemeName} application\n\nSir/Madam,\nMy application (Reference ID: [Enter Application Number]) shows the following status notice: "${excerpt}". Kindly clarify the exact discrepancy and steps needed to resolve it.\n\nSincerely,\n[Your Full Name]\n[Mobile Number]`,
          };

  return {
    probable_issue: fallback.issue,
    severity: "verification_needed",
    plain_explanation: fallback.explanation,
    next_steps: fallback.steps,
    documents_to_prepare: fallback.docs,
    appeal_draft: fallback.appeal,
    official_link: linkInfo.url,
    official_link_label: linkInfo.label,
    matched_scheme_slug: matchedScheme?.slug,
    scheme_identification_status: idResult.status,
    possible_matches: idResult.possibleMatches.length > 0 ? idResult.possibleMatches : undefined,
    identification_note: idResult.identificationNote,
  };
}
