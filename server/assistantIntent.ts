import type { CitizenProfile, Lang } from "./types.ts";

export type AssistantIntent =
  | "personal_recommendation"
  | "category_exploration"
  | "scheme_explanation"
  | "eligibility_inquiry"
  | "scheme_comparison"
  | "application_guidance"
  | "general_welfare_knowledge"
  | "document_assistance"
  | "rejection_assistance"
  | "department_inquiry"
  | "followup_question"
  | "general_conversation";

export type AssistantResponseType =
  | "recommendation"
  | "category_overview"
  | "explanation"
  | "comparison"
  | "guidance"
  | "knowledge"
  | "clarification"
  | "general";

export interface ConversationTurnInput {
  role: "user" | "assistant";
  content: string;
  cited_slugs?: string[];
}

export interface ClassifiedQuery {
  intent: AssistantIntent;
  secondaryIntents: AssistantIntent[];
  isFollowUp: boolean;
  isUnrelatedGeneral: boolean;
  isGreeting: boolean;
  isBroadQuery: boolean;
  isComparison: boolean;
  mentionsCentral: boolean;
  detectedStates: string[];
  categoryHints: string[];
  relatedCategories: string[];
  expandedQuery: string;
  retrievalQuery: string;
  previousTopicSummary: string;
  explicitSlugs: string[];
  knowledgeTopics: string[];
  needsProfileClarification: boolean;
  missingClarificationFields: string[];
  recommendedLimit: number;
  responseType: AssistantResponseType;
  requiresSchemeRetrieval: boolean;
}

/**
 * 18 comprehensive Indian public-welfare domain mappings connected to catalog categories
 * and semantic terms across English, Hindi, and Bengali.
 */
interface WelfareDomainRule {
  id: string;
  label: string;
  catalogCategoryIds: string[];
  relatedDomains: string[];
  pattern: RegExp;
  expansionTerms: string[];
}

export const WELFARE_DOMAINS: WelfareDomainRule[] = [
  {
    id: "education",
    label: "Education & Scholarships",
    catalogCategoryIds: ["education_learning"],
    relatedDomains: ["skills", "women_child", "social_welfare", "finance"],
    pattern:
      /\b(student|students|scholarships?|fellowships?|stipend|education|educat|school|college|university|degree|engineering|b\.?\s*tech|m\.?\s*tech|diploma|polytechnic|iti\b|medical|mbbs|nursing|graduation|graduate|undergrad|post[-\s]?grad|phd|research|hostel|tuition|books?|laptop|cycle|coaching|upsc|neet|jee|pre[-\s]?matric|post[-\s]?matric|merit|nsp|matric|class\s*\d+|10th|12th|academic|study|studying|vidyarthi|chhatra|shiksha)\b|छात्र|छात्रा|विद्यार्थी|छात्रवृत्ति|पढ़ाई|शिक्षा|स्कूल|कॉलेज|विश्वविद्यालय|इंजीनियरिंग|स्नातक|डिप्लोमा|হস্টেল|ছাত্র|ছাত্রী|শিক্ষার্থী|শিক্ষা|বৃত্তি|পড়াশোনা|স্কুল|কলেজ|বিশ্ববিদ্যালয়|ইঞ্জিনিয়ারিং|স্নাতক|ডিপ্লোমা/i,
    expansionTerms: ["student", "scholarship", "education", "school", "college", "post-matric", "pre-matric", "fellowship", "stipend", "tuition"],
  },
  {
    id: "agriculture",
    label: "Agriculture & Farming",
    catalogCategoryIds: ["agriculture_rural_environment"],
    relatedDomains: ["rural", "finance", "environment", "transport"],
    pattern:
      /\b(farmer|farmers|farming|farm|kisan|agricultur|crop|crops|irrigation|drip|sprinkler|tractor|seed|seeds|fertilizer|fertiliser|soil|harvest|livestock|dairy|cattle|cow|goat|poultry|fisheries|fishing|horticulture|beekeeping|organic|krishi|mandi|msp|fpo|pm[-\s]?kisan|pmfby|fasal\s*bima|kcc|kisan\s*credit)\b|किसान|खेती|कृषि|फसल|सिंचाई|पशुपालन|मत्स्य|बीज|खाद|উপকরণ|কৃষক|চাষ|চাষি|কৃষি|ফসল|সেচ|পশুপালন|মৎস্য|বীজ|সার/i,
    expansionTerms: ["farmer", "kisan", "agriculture", "crop", "irrigation", "livestock", "dairy", "subsidy"],
  },
  {
    id: "rural",
    label: "Rural Development",
    catalogCategoryIds: ["agriculture_rural_environment", "housing_shelter", "utility_sanitation"],
    relatedDomains: ["agriculture", "housing", "skills", "women_child"],
    pattern:
      /\b(rural|village|villager|gram\s*panchayat|panchayat|gramin|bpl|mgnrega|nrega|mnrega|shg|self\s*help\s*group|livelihood|sanitation|toilet|swachh|drinking\s*water|jal\s*jeevan|solar\s*pump|rural\s*development|household|poor\s*household)\b|ग्रामीण|गांव|गाँव|पंचायत|आजीविका|मनरेगा|শৌচাগার|গ্রামীণ|গ্রাম|পঞ্চায়েত|জীবিকা|স্বনির্ভর|পরিবার/i,
    expansionTerms: ["rural", "village", "panchayat", "livelihood", "mgnrega", "sanitation", "water", "household"],
  },
  {
    id: "finance",
    label: "Banking & Financial Assistance",
    catalogCategoryIds: ["banking_finance_insurance"],
    relatedDomains: ["business", "agriculture", "education", "social_welfare"],
    pattern:
      /\b(bank|banking|financial|finance|credit|loan|loans|interest\s*subsidy|subsidy|subsidies|insurance|life\s*insurance|accident\s*insurance|savings?|deposit|provident|pension|apy|atal\s*pension|pmjjby|pmsby|jan\s*dhan|financial\s*inclusion|dbt|direct\s*benefit|sukanya|ssy|ppf|nps|kcc)\b|बैंक|वित्तीय|ऋण|लोन|सब्सिडी|बीमा|बचत|पेंशन|ব্যাঙ্ক|আর্থিক|ঋণ|ভর্তুকি|বীমা|সঞ্চয়|পেনশন/i,
    expansionTerms: ["banking", "loan", "credit", "subsidy", "insurance", "savings", "financial", "pension"],
  },
  {
    id: "business",
    label: "Business & Entrepreneurship",
    catalogCategoryIds: ["business_entrepreneurship"],
    relatedDomains: ["finance", "skills", "women_child", "science_tech"],
    pattern:
      /\b(business|small\s*business|micro[-\s]?enterprise|msme|enterprise|entrepreneur|startup|start[-\s]?up|self[-\s]?employ|mudra|pmmy|stand[-\s]?up|street\s*vendor|svanidhi|shop|store|workshop|factory|industry|industrial|export|handloom|handicraft|weaver|artisan|vishwakarma|tailor|dairy\s*business|capital|working\s*capital|udyam)\b|व्यवसाय|व्यापार|उद्यमी|स्टार्टअप|दुकान|कारीगर|बुनकर|स्वरोजगार|মুদ্রা|ব্যবসা|উদ্যোক্তা|স্টার্টআপ|দোকান|কারিগর|তাঁতি|স্বনির্ভর/i,
    expansionTerms: ["business", "msme", "entrepreneur", "startup", "mudra", "loan", "self-employed", "artisan"],
  },
  {
    id: "health",
    label: "Healthcare & Wellness",
    catalogCategoryIds: ["health_wellness"],
    relatedDomains: ["women_child", "senior_citizen", "disability", "social_welfare"],
    pattern:
      /\b(health|healthcare|medical|hospital|treatment|surgery|medicine|doctor|clinic|illness|disease|cancer|kidney|dialysis|tb\b|tuberculosis|nutrition|malnutrition|mental\s*health|ayushman|pm[-\s]?jay|pmjay|jan\s*aushadhi|health\s*card|health\s*insurance|swasthya|maternal|pregnant|pregnancy|delivery|immuniz|vaccin)\b|स्वास्थ्य|अस्पताल|इलाज|चिकित्सा|बीमारी|दवा|आयुष्मान|गर्भवती|पोषण|স্বাস্থ্য|হাসপাতাল|চিকিৎসা|অসুস্থ|ওষুধ|আয়ুষ্মান|গর্ভবতী|পুষ্টি/i,
    expansionTerms: ["health", "medical", "hospital", "insurance", "treatment", "ayushman", "nutrition", "maternity"],
  },
  {
    id: "housing",
    label: "Housing & Shelter",
    catalogCategoryIds: ["housing_shelter"],
    relatedDomains: ["rural", "finance", "utility", "social_welfare"],
    pattern:
      /\b(housing|house|home|shelter|awas|pmay|kutcha|pucca|homeless|flat|plot|roof|home\s*loan|hostel|rent|urban\s*housing|rural\s*housing|construction|repair|lpg|gas\s*cylinder|ujjwala|electricity|solar)\b|आवास|घर|मकान|छत|गैस|सिलेंडर|उज्ज्वला|আবাস|বাড়ি|ঘর|গ্যাস|সিলিন্ডার|উজ্জ্বলা|বিদ্যুৎ/i,
    expansionTerms: ["housing", "house", "awas", "shelter", "pmay", "home", "construction"],
  },
  {
    id: "skills",
    label: "Employment & Skill Development",
    catalogCategoryIds: ["skills_employment"],
    relatedDomains: ["education", "business", "rural", "science_tech"],
    pattern:
      /\b(employment|unemployed|unemployment|job|jobs|job\s*seeker|skill|skills|training|vocational|apprentice|internship|placement|career|yuva|youth|pmkvy|ddu[-\s]?gky|rozgar|naukri|labour|labor|worker|construction\s*worker|gig\s*worker|e[-\s]?shram|allowance)\b|रोजगार|नौकरी|बेरोजगार|कौशल|प्रशिक्षण|श्रमिक|मजदूर|युवा|কর্মসংস্থান|চাকরি|বেকার|দক্ষতা|প্রশিক্ষণ|শ্রমিক|যুব/i,
    expansionTerms: ["employment", "unemployed", "skill", "training", "apprentice", "job", "youth", "worker"],
  },
  {
    id: "women_child",
    label: "Women & Child Welfare",
    catalogCategoryIds: ["women_and_child"],
    relatedDomains: ["education", "health", "business", "social_welfare"],
    pattern:
      /\b(woman|women|female|girl|girls|daughter|mother|maternity|widow|single\s*mother|child|children|baby|infant|orphan|balika|kanya|kanyashree|ladli|lakshmir\s*bhandar|beti|mahila|narishakti|angangwadi|anganwadi|nutrition|icds|sukanya|ssy|domestic\s*violence)\b|महिला|बेटी|लड़की|बालिका|विधवा|माता|गर्भवती|बच्चे|কন্যা|মহিলা|নারী|মেয়ে|বিধবা|মাতা|মায়েদের|গর্ভবতী|মাতৃত্ব|অন্তঃসত্ত্বা|শিশু|লক্ষ্মীর/i,
    expansionTerms: ["women", "girl", "child", "maternity", "widow", "mahila", "daughter", "nutrition"],
  },
  {
    id: "senior_citizen",
    label: "Senior Citizen Welfare",
    catalogCategoryIds: ["social_welfare_empowerment", "banking_finance_insurance"],
    relatedDomains: ["health", "finance", "social_welfare"],
    pattern:
      /\b(senior\s*citizen|senior\s*citizens|elderly|old\s*age|aged|retired|retirement|pensioner|60\+|above\s*60|varistha|vridha|old\s*age\s*pension|igndps|ignoaps|nsap|atal\s*pension)\b|वरिष्ठ|बुजुर्ग|वृद्ध|वृद्धावस्था|पेंशन|প্রবীণ|বৃদ্ধ|বার্ধক্য|পেনশন/i,
    expansionTerms: ["senior citizen", "old age", "elderly", "pension", "retirement"],
  },
  {
    id: "disability",
    label: "Disability Assistance",
    catalogCategoryIds: ["social_welfare_empowerment"],
    relatedDomains: ["education", "health", "skills", "social_welfare"],
    pattern:
      /\b(disability|disabled|handicap|differently\s*abled|divyang|divyangjan|pwd|udid|wheelchair|blind|visual\s*impair|deaf|hearing|autism|locomotor|prosthetic|assistive\s*device|special\s*needs)\b|दिव्यांग|विकलांग|প্রতিবন্ধী|অক্ষম/i,
    expansionTerms: ["disability", "divyang", "pwd", "assistive", "pension", "scholarship"],
  },
  {
    id: "social_welfare",
    label: "Social Welfare & Empowerment",
    catalogCategoryIds: ["social_welfare_empowerment"],
    relatedDomains: ["education", "housing", "women_child", "finance"],
    pattern:
      /\b(social\s*welfare|sc\b|st\b|obc\b|ews\b|minority|minorities|tribal|adivasi|scheduled\s*caste|scheduled\s*tribe|backward\s*class|transgender|inter[-\s]?caste|marriage\s*assistance|economically\s*disadvantaged|economically\s*weaker|low[-\s]?income|poverty|poor|ration\s*card|food\s*security|nfsa|antyodaya|bpl|destitute|marginalized|dalit)\b|अनुसूचित|पिछड़ा|अल्पसंख्यक|आदिवासी|गरीब|बीपीएल|राशन|নিম্ন|তফসিলি|আদিবাসী|সংখ্যালঘু|গরিব|দরিদ্র|বিপিএল|রেশন/i,
    expansionTerms: ["social welfare", "sc", "st", "obc", "ews", "minority", "low income", "bpl", "tribal"],
  },
  {
    id: "transport",
    label: "Transport & Infrastructure",
    catalogCategoryIds: ["transport_infrastructure"],
    relatedDomains: ["environment", "business", "rural"],
    pattern:
      /\b(transport|vehicle|auto|rickshaw|e[-\s]?rickshaw|electric\s*vehicle|ev\s*subsidy|bus|road|highway|railway|infrastructure|driving|commercial\s*vehicle|boat|vessel|port|cargo|logistics)\b|परिवहन|वाहन|ई-रिक्शा|सड़क|পরিবহন|যানবাহন|রাস্তা|ই-রিকশা/i,
    expansionTerms: ["transport", "vehicle", "electric vehicle", "infrastructure", "subsidy"],
  },
  {
    id: "legal",
    label: "Public Safety & Legal Assistance",
    catalogCategoryIds: ["public_safety_law_justice"],
    relatedDomains: ["women_child", "social_welfare"],
    pattern:
      /\b(legal\s*aid|legal\s*assist|lawyer|advocate|court|justice|nalsa|victim\s*compensation|police|defence|defense|soldier|ex[-\s]?servicem|martyr|safety|helpline|protection|human\s*rights|grievance)\b|कानूनी|न्याय|अधिवक्ता|सुरक्षा|सैनिक|আইনি|ন্যায়|নিরাপত্তা|সৈনিক/i,
    expansionTerms: ["legal aid", "justice", "victim", "compensation", "safety", "ex-servicemen"],
  },
  {
    id: "science_tech",
    label: "Science & Technology",
    catalogCategoryIds: ["science_it_communications"],
    relatedDomains: ["education", "business", "skills"],
    pattern:
      /\b(science|technology|research|innovation|patent|it\b|software|electronics|telecom|digital|cyber|computer|ai\b|robotics|space\s+(?:research|science|mission|tech)|scientist|biotech|r&d|semiconductor|broadband|internet)\b|विज्ञान|तकनीक|अनुसंधान|डिजिटल|বিজ্ঞান|প্রযুক্তি|গবেষণা|ডিজিটাল/i,
    expansionTerms: ["science", "technology", "research", "innovation", "digital", "fellowship"],
  },
  {
    id: "tourism",
    label: "Travel & Tourism",
    catalogCategoryIds: ["travel_tourism"],
    relatedDomains: ["business", "transport", "senior_citizen"],
    pattern:
      /\b(travel|tourism|tourist|pilgrimage|yatra|tirth|homestay|hospitality|hotel|heritage|guide|tour\s*operator|cultural\s*tour)\b|पर्यटन|तीर्थ|यात्रा|ভ্রমণ|পর্যটন|তীর্থ/i,
    expansionTerms: ["tourism", "travel", "pilgrimage", "homestay", "hospitality"],
  },
  {
    id: "environment",
    label: "Environmental Protection",
    catalogCategoryIds: ["agriculture_rural_environment", "utility_sanitation"],
    relatedDomains: ["agriculture", "rural", "transport"],
    pattern:
      /\b(environment|environmental|climate|solar|renewable|green\s*energy|biofuel|biogas|pollution|waste|recycling|afforestation|tree|forest|wildlife|conservation|water\s*harvest|watershed|clean\s*energy|rooftop\s*solar|surya\s*ghar)\b|पर्यावरण|सौर|ऊर्जा|वन|জলবায়ু|সৌর|পরিবেশ|বন|শক্তি/i,
    expansionTerms: ["environment", "solar", "renewable", "forest", "conservation", "green"],
  },
  {
    id: "sports_culture",
    label: "Sports & Culture",
    catalogCategoryIds: ["sports_culture"],
    relatedDomains: ["education", "skills", "tourism"],
    pattern:
      /\b(sport|sports|athlete|player|olympic|stadium|coach|khelo|culture|cultural|artist|music|dance|theatre|folk|literature|heritage|craft|award)\b|खेल|खिलाड़ी|कलाकार|संस्कृति|খেলা|ক্রীড়া|শিল্পী|সংস্কৃতি/i,
    expansionTerms: ["sports", "athlete", "culture", "artist", "award"],
  },
];

const STATE_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: "West Bengal", regex: /\b(west\s*bengal|w\.?\s*b\.?|bangla|bengal|kolkata|siliguri|howrah|darjeeling|paschim\s*banga)\b|পশ্চিমবঙ্গ|पश्चिम\s*बंगाल|বাংলা/i },
  { name: "Uttar Pradesh", regex: /\b(uttar\s*pradesh|u\.?\s*p\.?|lucknow|varanasi|kanpur|agra|noida)\b|उत्तर\s*प्रदेश|উত্তর\s*প্রদেশ/i },
  { name: "Maharashtra", regex: /\b(maharashtra|mumbai|pune|nagpur|nashik)\b|महाराष्ट्र|মহারাষ্ট্র/i },
  { name: "Bihar", regex: /\b(bihar|patna|gaya)\b|बिहार|বিহার/i },
  { name: "Tamil Nadu", regex: /\b(tamil\s*nadu|chennai|coimbatore|madurai)\b|तमिलनाडु|তামিলনাড়ু/i },
  { name: "Karnataka", regex: /\b(karnataka|bengaluru|bangalore|mysuru)\b|कर्नाटक|কর্ণাটক/i },
  { name: "Kerala", regex: /\b(kerala|kochi|thiruvananthapuram)\b|केरल|কেরল|কেরালা/i },
  { name: "Gujarat", regex: /\b(gujarat|ahmedabad|surat|vadodara)\b|गुजरात|গুজরাট/i },
  { name: "Rajasthan", regex: /\b(rajasthan|jaipur|jodhpur|udaipur)\b|राजस्थान|রাজস্থান/i },
  { name: "Madhya Pradesh", regex: /\b(madhya\s*pradesh|m\.?\s*p\.?|bhopal|indore)\b|मध्य\s*प्रदेश|মধ্য\s*প্রদেশ/i },
  { name: "Odisha", regex: /\b(odisha|orissa|bhubaneswar|cuttack)\b|ओडिशा|उड़ीसा|ওড়িশা|ওডিশা/i },
  { name: "Assam", regex: /\b(assam|guwahati)\b|असम|অসম|আসাম/i },
  { name: "Punjab", regex: /\b(punjab|amritsar|ludhiana)\b|पंजाब|পাঞ্জাব/i },
  { name: "Haryana", regex: /\b(haryana|gurugram|faridabad)\b|हरियाणा|হরিয়ানা/i },
  { name: "Jharkhand", regex: /\b(jharkhand|ranchi)\b|झारखंड|ঝাড়খণ্ড/i },
  { name: "Chhattisgarh", regex: /\b(chhattisgarh|raipur)\b|छत्तीसगढ़|ছত্তিশগড়/i },
  { name: "Telangana", regex: /\b(telangana|hyderabad)\b|तेलंगाना|তেলেঙ্গানা/i },
  { name: "Andhra Pradesh", regex: /\b(andhra\s*pradesh|vijayawada|visakhapatnam)\b|आंध्र\s*प्रदेश|অন্ধ্র\s*প্রদেশ/i },
  { name: "Uttarakhand", regex: /\b(uttarakhand|dehradun)\b|उत्तराखंड|উত্তরাখণ্ড/i },
  { name: "Himachal Pradesh", regex: /\b(himachal\s*pradesh|shimla)\b|हिमाचल\s*प्रदेश|হিমাচল\s*প্রদেশ/i },
  { name: "Goa", regex: /\b(goa|panaji)\b|गोवा|গোয়া/i },
  { name: "Tripura", regex: /\b(tripura|agartala)\b|त्रिपुरा|ত্রিপুরা/i },
  { name: "Manipur", regex: /\b(manipur|imphal)\b|मणिपुर|মণিপুর/i },
  { name: "Meghalaya", regex: /\b(meghalaya|shillong)\b|मेघालय|মেঘালয়/i },
  { name: "Mizoram", regex: /\b(mizoram|aizawl)\b|मिजोरम|মিজোরাম/i },
  { name: "Nagaland", regex: /\b(nagaland|kohima)\b|नागालैंड|নাগাল্যান্ড/i },
  { name: "Arunachal Pradesh", regex: /\b(arunachal\s*pradesh|itanagar)\b|अरुणाचल|অরুণাচল/i },
  { name: "Sikkim", regex: /\b(sikkim|gangtok)\b|सिक्किम|সিকিম/i },
  { name: "Delhi", regex: /\b(delhi|new\s*delhi|nct)\b|दिल्ली|দিল্লি/i },
  { name: "Jammu and Kashmir", regex: /\b(jammu|kashmir|j&k|srinagar)\b|जम्मू|कश्मीर|জম্মু|কাশ্মীর/i },
  { name: "Ladakh", regex: /\b(ladakh|leh)\b|लद्दाख|লাদাখ/i },
  { name: "Chandigarh", regex: /\b(chandigarh)\b|चंडीगढ़|চণ্ডীগড়/i },
  { name: "Puducherry", regex: /\b(puducherry|pondicherry)\b|पुडुचेरी|পুদুচেরি/i },
  { name: "Andaman and Nicobar Islands", regex: /\b(andaman|nicobar)\b/i },
  { name: "Lakshadweep", regex: /\b(lakshadweep)\b/i },
  { name: "Dadra and Nagar Haveli and Daman and Diu", regex: /\b(daman|diu|dadra|nagar\s*haveli)\b/i },
];

export const KNOWLEDGE_TOPICS: { id: string; pattern: RegExp }[] = [
  {
    id: "central_vs_state",
    pattern:
      /\b(central\s+(and|vs\.?|versus|or)\s+state|difference\s+between\s+central|centrally\s+sponsored|central\s+sector|state\s+scheme|central\s+scheme)\b|केंद्र\s*(और|व|बनाम)\s*राज्य|কেন্দ্রীয়\s*(ও|এবং|বনাম)\s*রাজ্য/i,
  },
  {
    id: "subsidy_vs_scholarship",
    pattern:
      /\b(subsidy\s+(and|vs\.?|versus|or)\s+scholarship|difference\s+between\s+(a\s+)?subsidy|subsidy\s+vs\s+grant|grant\s+vs\s+loan|scholarship\s+vs\s+fellowship|what\s+is\s+a\s+subsidy|what\s+is\s+a\s+grant)\b|सब्सिडी|ভর্তুকি/i,
  },
  {
    id: "what_is_welfare_scheme",
    pattern:
      /\b(what\s+is\s+(a\s+)?government\s+(welfare\s+)?scheme|what\s+are\s+welfare\s+schemes|purpose\s+of\s+welfare\s+schemes|types?\s+of\s+government\s+schemes|how\s+do\s+government\s+schemes\s+work)\b|कल्याण\s*योजना\s*क्या|কল্যাণ\s*প্রকল্প\s*কী/i,
  },
  {
    id: "how_scholarships_work",
    pattern:
      /\b(how\s+do\s+(government\s+)?scholarships?\s+(generally\s+)?work|types?\s+of\s+scholarships?|pre[-\s]?matric\s+vs\s+post[-\s]?matric|national\s+scholarship\s+portal|\bnsp\b|otr\s+registration|one\s+time\s+registration)\b|छात्रवृत्ति\s*कैसे\s*काम|বৃত্তি\s*কীভাবে\s*কাজ/i,
  },
  {
    id: "certificates_guide",
    pattern:
      /\b(income\s+certificate|caste\s+certificate|domicile\s+certificate|residence\s+certificate|ews\s+certificate|non[-\s]?creamy\s+layer|ncl\s+certificate|bpl\s+card|ration\s+card|disability\s+certificate|udid\s+card|purpose\s+of\s+(an?\s+)?income|why\s+is\s+(an?\s+)?income\s+cert)\b|आय\s*प्रमाण\s*पत्र|जाति\s*प्रमाण\s*पत्र|निवास\s*प्रमाण\s*पत्र|আয়ের\s*সনদ|জাতিগত\s*সনদ|বাসস্থান\s*সনদ/i,
  },
  {
    id: "dbt_and_ekyc",
    pattern:
      /\b(what\s+is\s+dbt|direct\s+benefit\s+transfer|aadhaar\s+seeding|npci\s+mapper|what\s+is\s+e[-\s]?kyc|what\s+is\s+pfms|why\s+dbt)\b|डीबीटी|प्रत्यक्ष\s*लाभ\s*हस्तांतरण|ডিবিটি/i,
  },
  {
    id: "ministries_overview",
    pattern:
      /\b(which\s+ministry|what\s+ministry|responsible\s+ministry|government\s+department|which\s+department\s+manages|ministry\s+of\s+education|ministry\s+of\s+agriculture|ministry\s+of\s+social\s+justice|ministry\s+of\s+women|ministry\s+of\s+health|ministry\s+of\s+msme|who\s+runs|who\s+manages)\b|कौन\s*सा\s*मंत्रालय|मंत्रालय|কোন\s*মন্ত্রণালয়|কোন\s*দপ্তর|মন্ত্রণালয়/i,
  },
  {
    id: "status_and_grievance",
    pattern:
      /\b(check\s+(my\s+)?application\s+status|track\s+(my\s+)?application|application\s+rejected|was\s+rejected|rejected|rejection|why\s+(was|is)\s+(my\s+)?application\s+rejected|grievance|cpgrams|appeal|complaint|payment\s+stuck|not\s+received\s+money)\b|आवेदन\s*की\s*स्थिति|अस्वीकृत|शिकायत|আবেদনের\s*অবস্থা|বাতিল|অভিযোগ/i,
  },
  {
    id: "common_application_process",
    pattern:
      /\b(how\s+to\s+apply\s+for\s+(a\s+)?government|where\s+can\s+i\s+apply|where\s+to\s+submit|csc\s+centre|common\s+service\s+centre|myscheme\s+portal|umang\s+app)\b|आवेदन\s*कहाँ\s*करें|आवेदन\s*कैसे\s*करें|কোথায়\s*আবেদন|কীভাবে\s*আবেদন/i,
  },
];

const PERSONAL_CIRCUMSTANCE_RE =
  /\b(i\s+am|i'm|i\s+belong|my\s+family|my\s+income|my\s+age|my\s+father|my\s+mother|my\s+daughter|my\s+son|my\s+wife|my\s+husband|we\s+are\s+a|am\s+i\s+eligible|can\s+i\s+apply|what\s+can\s+i\s+get|schemes?\s+for\s+me|suitable\s+for\s+me|help\s+me\s+find|suggest\s+.*for\s+me|i\s+want\s+to\s+start|i\s+need\s+financial|i\s+live\s+in|i\s+study\s+in|i\s+earn)\b|मैं\s+(एक\s+)?|मेरा\s+|मेरी\s+|मेरे\s+|मुझे\s+|हमारा\s+|আমি\s+(একজন\s+)?|আমার\s+|আমাদের\s+|আমাকে\s+/i;

const COMPARISON_RE =
  /\b(compare|comparison|difference\s+between|differ\s+between|better\s+than|better\s+between|choose\s+between|decide\s+between|which\s+is\s+better|which\s+one\s+is\s+better|which\s+of\s+these|between\s+\S+(?:\s+\S+){0,3}\s+and\s+\S+|versus|\bvs\.?\b|side\s+by\s+side|compare\s+these|pros\s+and\s+cons)\b|तुलना|अंतर|बेहतर|তুলনা|পার্থক্য|ভালো\s+কোনটি|কোনটি\s+ভালো/i;

const EXPLANATION_RE =
  /\b(explain|what\s+is|what\s+does|tell\s+me\s+about|describe|in\s+simple\s+language|in\s+simple\s+words|details?\s+(of|about)|overview\s+of|summary\s+of|how\s+does\s+.*work|benefits?\s+of|what\s+benefits?\s+does|available\s+in)\b|समझाएँ|समझाइए|क्या\s+है|विवरण|सरल\s+भाषा|বোঝান|সহজ\s+ভাষায়|কী\s+সুবিধা|সম্পর্কে\s+বলুন|বিস্তারিত/i;

const ELIGIBILITY_RE =
  /\b(eligib|who\s+can\s+apply|who\s+qualifies|qualify|criteria|requirements?|income\s+limit|age\s+limit|cutoff|cut[-\s]?off|am\s+i\s+qualified|can\s+a\s+.*apply|if\s+i\s+earn|exclusion|not\s+eligible)\b|पात्रता|पात्र\s*हूँ|कौन\s*आवेदन|আবেদন\s*করতে\s*পারবে|যোগ্যতা|যোগ্য\s*কিনা|কে\s*আবেদন/i;

const APPLICATION_RE =
  /\b(how\s+(do|can)\s+i\s+apply|how\s+to\s+apply|application\s+process|application\s+procedure|apply\s+online|where\s+(can|do)\s+i\s+(apply|submit)|submit\s+.*application|registration\s+process|steps?\s+to\s+apply|official\s+portal|official\s+link|check\s+.*status|track\s+.*application|deadline|last\s+date)\b|आवेदन\s+कैसे|आवेदन\s+प्रक्रिया|कहाँ\s+जमा|आवेदन\s+की\s+स्थिति|আবেদন\s+করব|আবেদন\s+প্রক্রিয়া|কোথায়\s+জমা|স্ট্যাটাস/i;

const DOCUMENT_RE =
  /\b(documents?|papers?|certificates?|proof|kyc|ekyc|e-kyc|aadhaar|pan\s*card|passbook|income\s+cert|caste\s+cert|domicile|ration\s+card|land\s+record|khatian|khasra|khata|what\s+.*required\s+to\s+apply|checklist)\b|दस्तावेज़|दस्तावेज|कागज़|प्रमाण\s*पत्र|নথি|নথিপত্র|কাগজপত্র|সনদ|সার্টিফিকেট/i;

const REJECTION_RE =
  /\b(reject|rejected|rejection|hold\s+notice|pending\s+payment|payment\s+failed|installment\s+stopped|instalment\s+stopped|stopped\s+payment|disqualified|appeal|grievance|correction|rectif|resubmit|re-apply|reapply|complaint)\b|अस्वीकार|अस्वीकृत|रिजेक्ट|रुक\s+गया|शिकायत|বাতিল|রিজেক্ট|আটকে\s+আছে|অভিযোগ/i;

const DEPARTMENT_RE =
  /\b(which\s+ministry|what\s+ministry|which\s+department|department\s+manages|ministry\s+manages|responsible\s+ministry|nodal\s+agency|implemented\s+by|administered\s+by|who\s+runs\s+this|who\s+manages)\b|कौन\s*सा\s*मंत्रालय|किस\s*मंत्रालय|कौन\s*सा\s*विभाग|কোন\s*মন্ত্রণালয়|কোন\s*দপ্তর|কোন\s*বিভাগ/i;

const GENERAL_KNOWLEDGE_RE =
  /\b(what\s+is\s+(a\s+)?government\s+(welfare\s+)?scheme|difference\s+between\s+(central|subsidy|grant|scholarship|pre[-\s]?matric|loan)|how\s+do\s+(government\s+)?scholarships?\s+(generally\s+)?work|what\s+is\s+the\s+purpose\s+of|why\s+do\s+we\s+need\s+(an?\s+)?(income|caste|domicile)|what\s+is\s+(dbt|e[-\s]?kyc|npci|pfms|csc|umang|digilocker|myscheme|nsp|otr|ration\s*card|bpl|ews|apl|obc|ncl)|how\s+does\s+dbt\s+work|what\s+are\s+the\s+types?\s+of\s+(government\s+)?schemes?|what\s+benefits?\s+can\s+a\s+.*household|what\s+is\s+welfare)\b|क्या\s+होता\s+है|क्या\s+अंतर\s+है|উদ্দেশ্য\s+কী|পার্থক্য\s+কী|কীভাবে\s+কাজ\s+করে/i;

const FOLLOWUP_RE =
  /^(and\s+|what\s+about|how\s+about|also\s+|then\s+|ok(?:ay)?,?\s+|yes,?\s+|which\s+documents?|what\s+documents?|documents?\s*\??|how\s+do\s+i\s+apply\s*\??|how\s+to\s+apply\s*\??|where\s+to\s+apply\s*\??|who\s+can\s+apply\s*\??|is\s+it\s+available|is\s+this\s+available|what\s+are\s+(its|the)\s+benefits?|explain\s+(it|this|more|simply|in\s+simple)|tell\s+me\s+more|more\s+details|compare\s+them|compare\s+these|which\s+one\s+is\s+better|any\s+other|others?\s*\??|for\s+west\s+bengal|in\s+west\s+bengal|in\s+[a-z\s]+?\s*\??|what\s+if\s+rejected|deadline\s*\??|official\s+link\s*\??|link\s*\??)|^(এবং|আর|পশ্চিমবঙ্গের\s+জন্য|কী\s+নথি|কোন\s+নথি|কীভাবে\s+আবেদন|বিস্তারিত|আরও|এটি\s+কি|অন্যান্য|তাদের\s+তুলনা)|^(और|तो|फिर|पश्चिम\s+बंगाल\s+के\s+लिए|कौन\s+से\s+दस्तावेज़|आवेदन\s+कैसे|विस्तार|और\s+बताएँ|क्या\s+यह)/i;

const GREETING_RE =
  /^(hi|hello|hey|namaste|namaskar|good\s+(morning|afternoon|evening)|hola|greetings|thank\s+you|thanks|bye|goodbye|ok|okay|help|start)[\s!.?]*$|^[\s]*(नमस्ते|नमस्कार|प्रणाम|धन्यवाद|शुक्रिया|हेलो|हाय)[\s।!?.]*$|^[\s]*(নমস্কার|হ্যালো|হাই|ধন্যবাদ|শুভ\s+(সকাল|বিকাল|সন্ধ্যা))[\s।!?.]*$/i;

const UNRELATED_RE =
  /\b(weather|forecast|temperature|rain\s+today|tell\s+me\s+a\s+joke|joke|funny\s+story|recipe|how\s+to\s+cook|biryani|pasta|cake|write\s+a\s+poem|poem|essay\s+about|cricket\s+score|match\s+score|football\s+score|ipl\s+score|movie\s+recommendation|best\s+movies|song\s+lyrics|who\s+won\s+the|stock\s+price|bitcoin|crypto|ethereum|write\s+(a\s+)?python|javascript\s+code|html\s+code|debug\s+my\s+code|solve\s+equation|horoscope|astrology|capital\s+of|president\s+of|prime\s+minister\s+of\s+usa|dating\s+advice|love\s+life|fifa|world\s+cup|tallest\s+mountain|speed\s+of\s+light)\b/i;

const WELFARE_SIGNAL_RE =
  /\b(scheme|schemes|yojana|yojna|prakalpa|scholarship|scholarships|fellowship|pension|subsidy|subsidies|grant|grants|loan|loans|mudra|kisan|awas|pmay|pmjay|pm-?jay|pmjjby|pmsby|pmmy|pmfby|pmuy|pmmvy|pmjdy|pmsgmb|pmsvanidhi|svanidhi|vishwakarma|pmv|kcc|apy|ssy|nps|ppf|sui|stand[-\s]?up|ayushman|ujjwala|sukanya|ration|bpl|ews|apl|farmer|farmers|student|students|widow|disability|divyang|pwd|health|insurance|housing|welfare|benefit|benefits|certificate|aadhaar|dbt|npci|pfms|e-?kyc|portal|ministry|department|eligible|eligibility|govt|government|apply|application|documents?|stipend|hostel|startup|msme|artisan|weaver|unemploy|skill|training|crop|education|school|college|engineering|graduate|maternity|woman|women|girl|senior\s*citizen|old\s*age|rural|village|panchayat|livelihood|mgnrega|nrega|mnrega|csc|umang|myscheme|nsp|grievance|rejected|rejection|appeal|status|allowance|refund|tax|legal\s*aid|solar|tourism|transport|sports|science|research|environment|forest|safety|victim|self\s*help|shg|household|poor|low[-\s]?income|economically|central|state|udid)\b|छात्र|छात्रा|विद्यार्थी|छात्रवृत्ति|किसान|खेती|पेंशन|आवास|स्वास्थ्य|आयुष्मान|बीमा|योजना|सरकारी|लोन|ऋण|राशन|दस्तावेज़|प्रमाण|मंत्रालय|पात्र|आवेदन|বিপিএল|ছাত্র|ছাত্রী|শিক্ষার্থী|বৃত্তি|কৃষক|চাষ|পেনশন|আবাস|বাড়ি|স্বাস্থ্য|আয়ুষ্মান|বীমা|প্রকল্প|সরকারি|ঋণ|রেশন|বিধবা|প্রতিবন্ধী|বেকার|নথি|সনদ|মন্ত্রণালয়|যোগ্য|আবেদন|কেন্দ্রীয়|রাজ্য|মহিলা|কন্যা|বয়স্ক|প্রবীণ|ব্যবসা|কর্মসংস্থান|দক্ষতা/i;

const CATEGORY_EXPLORATION_PHRASE =
  /\b(best\s+(government\s+)?schemes?|what\s+(government\s+)?(schemes?|benefits?|support|assistance|programmes?|programs?)\s+(are\s+)?(available|exist|help|support)|which\s+(government\s+)?(schemes?|programmes?|programs?|benefits?)\s+(are|support|help|assist|cover)|schemes?\s+for\s+(?!me\b)|benefits?\s+for\s+(?!me\b)|support\s+for\s+(?!me\b)|assistance\s+for\s+(?!me\b)|programmes?\s+for\s+|programs?\s+for\s+|explore\s+|overview\s+of\s+)\b|के\s+लिए\s+.*(योजना|लाभ|सहायता)|জন্য\s+.*(প্রকল্প|সুবিধা|সহায়তা|স্কিম)/i;

const CENTRAL_RE = /\b(central|national|union\s+government|all[-\s]?india|nationwide|ministry\s+of|government\s+of\s+india|goi)\b|केंद्रीय|राष्ट्रीय|केंद्र\s+सरकार|কেন্দ্রীয়|জাতীয়|কেন্দ্র\s+সরকার/i;

/** Detect Indian states/UTs mentioned in text (EN / HI / BN). */
export function detectStatesInText(text: string): string[] {
  const found: string[] = [];
  for (const st of STATE_PATTERNS) {
    if (st.regex.test(text)) found.push(st.name);
  }
  return found;
}

/** Detect welfare domains matched in text (EN / HI / BN). */
export function detectWelfareDomains(text: string): WelfareDomainRule[] {
  const matches: WelfareDomainRule[] = [];
  for (const dom of WELFARE_DOMAINS) {
    if (dom.pattern.test(text)) matches.push(dom);
  }
  return matches;
}

/** Check if query is clearly unrelated to government welfare (never blocks general welfare/greeting/followup). */
export function hasWelfareSignal(text: string): boolean {
  if (WELFARE_SIGNAL_RE.test(text)) return true;
  if (detectWelfareDomains(text).length > 0) return true;
  if (KNOWLEDGE_TOPICS.some((k) => k.pattern.test(text))) return true;
  return false;
}

/**
 * Determine whether the user's message is a contextual follow-up referring to prior turns.
 */
function detectFollowUp(
  question: string,
  history: ConversationTurnInput[],
  hasWelfareNow: boolean,
  hasStateNow: boolean
): boolean {
  if (!history || history.length === 0) return false;
  const trimmed = question.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (FOLLOWUP_RE.test(trimmed)) return true;
  if (/\b(it|this|that|them|these|those|this scheme|these schemes|above|previous|same|its)\b|এটি|এগুলি|এই\s+প্রকল্প|এর|তাদের|इसमें|इसके|यह|ये|इन\s+योजनाओं|उनकी/i.test(trimmed) && wordCount <= 16) {
    return true;
  }
  // Short state refinement right after a scheme turn (e.g. "West Bengal?", "What about Bihar?")
  if (hasStateNow && wordCount <= 7 && !hasWelfareNow) return true;
  // Very short continuation turn (e.g. "documents?", "benefits?", "eligibility?", "for girls?", "is there any age limit?")
  if (
    wordCount <= 7 &&
    /^(for|in|with|about|only|under|above|documents?|benefits?|eligib|apply|deadline|link|source|hindi|bengali|english|simple|more|next|why|who|where|when|how|is\s+there|are\s+there|any\s+|what\s+is\s+the\s+(age|income|amount|deadline|last\s+date|limit)|how\s+much)/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

/** Collect previously cited scheme slugs from the most recent assistant turns. */
function getRecentCitedSlugs(history: ConversationTurnInput[]): string[] {
  const slugs: string[] = [];
  const seen = new Set<string>();
  const assistantTurns = history.filter((h) => h.role === "assistant").slice(-2).reverse();
  for (const turn of assistantTurns) {
    for (const s of turn.cited_slugs || []) {
      if (s && !seen.has(s)) {
        seen.add(s);
        slugs.push(s);
      }
    }
  }
  return slugs.slice(0, 8);
}

/**
 * Main intelligent query classifier & RAG context builder.
 * Runs fast and deterministically on every chat turn (EN / HI / BN / mixed).
 */
export function classifyAssistantQuery(opts: {
  question: string;
  history: ConversationTurnInput[];
  profile?: CitizenProfile;
  lang: Lang;
}): ClassifiedQuery {
  const q = String(opts.question || "").trim();
  const history = Array.isArray(opts.history) ? opts.history : [];
  const priorUserText = history
    .filter((h) => h.role === "user")
    .slice(-3)
    .map((h) => h.content)
    .join(" ");
  const priorUserHadWelfare = priorUserText.length > 0 && hasWelfareSignal(priorUserText);

  const isGreeting = GREETING_RE.test(q);
  const hasWelfareNow = hasWelfareSignal(q);
  const statesNow = detectStatesInText(q);
  const isUnrelatedMatch = UNRELATED_RE.test(q) && !hasWelfareNow;
  const isFollowUp =
    !isGreeting &&
    !isUnrelatedMatch &&
    priorUserHadWelfare &&
    detectFollowUp(q, history, hasWelfareNow, statesNow.length > 0);

  // Merge conversational context when this is a follow-up question
  const contextText = isFollowUp ? `${priorUserText} ${q}` : q;
  const domainsNow = detectWelfareDomains(q);
  const domainsMerged = isFollowUp ? detectWelfareDomains(contextText) : domainsNow;
  const statesMerged =
    statesNow.length > 0
      ? statesNow
      : isFollowUp
        ? detectStatesInText(priorUserText)
        : [];
  const effectiveStates =
    statesMerged.length > 0
      ? statesMerged
      : opts.profile?.state
        ? [opts.profile.state]
        : [];

  const mentionsCentral = CENTRAL_RE.test(contextText);
  const knowledgeTopics = KNOWLEDGE_TOPICS.filter((k) => k.pattern.test(q)).map((k) => k.id);

  // Determine explicit previously-discussed slugs for anaphoric follow-ups
  const wantsReferentRecall =
    isFollowUp &&
    (DOCUMENT_RE.test(q) ||
      APPLICATION_RE.test(q) ||
      EXPLANATION_RE.test(q) ||
      ELIGIBILITY_RE.test(q) ||
      COMPARISON_RE.test(q) ||
      DEPARTMENT_RE.test(q) ||
      REJECTION_RE.test(q) ||
      /\b(it|this|that|them|these|those|this scheme|these schemes|above)\b|এটি|এগুলি|এই|यह|ये|इन/i.test(q));
  const explicitSlugs = wantsReferentRecall ? getRecentCitedSlugs(history) : [];

  // Detect all matching intents to determine primary + secondary
  const secondary: AssistantIntent[] = [];
  const isComparison = COMPARISON_RE.test(q);
  const isPersonal = PERSONAL_CIRCUMSTANCE_RE.test(q);
  const isRejection = REJECTION_RE.test(q);
  const isDepartment = DEPARTMENT_RE.test(q);
  const isDocument = DOCUMENT_RE.test(q);
  const isApplication = APPLICATION_RE.test(q);
  const isEligibility = ELIGIBILITY_RE.test(q);
  const isExplanation = EXPLANATION_RE.test(q);
  const isGeneralKnowledge = GENERAL_KNOWLEDGE_RE.test(q) || knowledgeTopics.some((t) =>
    ["central_vs_state", "subsidy_vs_scholarship", "what_is_welfare_scheme", "how_scholarships_work", "dbt_and_ekyc"].includes(t)
  );
  const isCategoryPhrase = CATEGORY_EXPLORATION_PHRASE.test(q) || (!isPersonal && domainsNow.length > 0 && !isExplanation && !isComparison && !isApplication && !isDocument && !isRejection && !isDepartment && !isGeneralKnowledge);

  if (isComparison) secondary.push("scheme_comparison");
  if (isRejection) secondary.push("rejection_assistance");
  if (isDepartment) secondary.push("department_inquiry");
  if (isGeneralKnowledge) secondary.push("general_welfare_knowledge");
  if (isApplication) secondary.push("application_guidance");
  if (isDocument) secondary.push("document_assistance");
  if (isEligibility) secondary.push("eligibility_inquiry");
  if (isExplanation) secondary.push("scheme_explanation");
  if (isPersonal) secondary.push("personal_recommendation");
  if (isCategoryPhrase) secondary.push("category_exploration");
  if (isFollowUp) secondary.push("followup_question");

  // Select primary intent cleanly (keep state/domain-specific central-vs-state comparisons as tables)
  const isConceptualDifference =
    knowledgeTopics.some((t) =>
      ["subsidy_vs_scholarship", "what_is_welfare_scheme", "how_scholarships_work", "dbt_and_ekyc", "certificates_guide"].includes(t) ||
      (t === "central_vs_state" && statesNow.length === 0 && domainsNow.length === 0)
    ) && !isPersonal;

  let intent: AssistantIntent;
  if (isGreeting || isUnrelatedMatch) {
    intent = "general_conversation";
  } else if (isConceptualDifference) {
    intent = "general_welfare_knowledge";
  } else if (isComparison) {
    intent = "scheme_comparison";
  } else if (isRejection) {
    intent = "rejection_assistance";
  } else if (isDepartment && !isPersonal) {
    intent = "department_inquiry";
  } else if (
    isGeneralKnowledge &&
    !isPersonal &&
    !(isCategoryPhrase && /\b(schemes?|benefits?|programmes?|programs?)\s+(are\s+)?(available|for)\b/i.test(q))
  ) {
    intent = "general_welfare_knowledge";
  } else if (isApplication && !isPersonal) {
    intent = "application_guidance";
  } else if (isDocument && !isPersonal) {
    intent = "document_assistance";
  } else if (isEligibility && (isFollowUp || /\b(eligible|qualify|who\s+can\s+apply|criteria|limit)\b/i.test(q))) {
    intent = "eligibility_inquiry";
  } else if (isExplanation && !isPersonal && !isCategoryPhrase) {
    intent = "scheme_explanation";
  } else if (isFollowUp && !isPersonal && !domainsNow.length) {
    intent = "followup_question";
  } else if (isPersonal && domainsMerged.length > 0) {
    intent = "personal_recommendation";
  } else if (isPersonal && hasWelfareNow) {
    intent = "personal_recommendation";
  } else if (isCategoryPhrase || domainsMerged.length > 0) {
    intent = "category_exploration";
  } else if (hasWelfareNow) {
    intent = "general_welfare_knowledge";
  } else {
    intent = "general_conversation";
  }

  // Decide if it's broad (deserves helpful overview FIRST + gentle follow-up clarification)
  const wordCount = q.split(/\s+/).filter(Boolean).length;
  const isBroadQuery =
    (intent === "category_exploration" || intent === "personal_recommendation") &&
    (effectiveStates.length === 0 || wordCount <= 9 || domainsMerged.length === 0);

  // Identify missing useful details (only for recommendations/eligibility — never pushy!)
  const missingClarificationFields: string[] = [];
  if (intent === "personal_recommendation" || intent === "category_exploration" || intent === "eligibility_inquiry") {
    if (effectiveStates.length === 0 && !mentionsCentral) missingClarificationFields.push("state");
    if (
      domainsMerged.some((d) => d.id === "education") &&
      !/\b(school|college|engineering|b\.?tech|diploma|class\s*\d+|10th|12th|undergrad|graduate|post[-\s]?grad|phd|medical|pre[-\s]?matric|post[-\s]?matric)\b|स्कूल|कॉलेज|স্কুল|কলেজ|ইঞ্জিনিয়ারিং|স্নাতক/i.test(contextText) &&
      !opts.profile?.education_qualification
    ) {
      missingClarificationFields.push("education_level");
    }
    if (
      !/\b(\d{1,2}\s*(years?|yrs?)|age\s*\d{1,2}|senior|child|under\s*10)\b|आयु|उम्र|বয়স/i.test(contextText) &&
      !opts.profile?.age &&
      domainsMerged.some((d) => d.id === "senior_citizen" || d.id === "women_child" || d.id === "education")
    ) {
      missingClarificationFields.push("age");
    }
    if (
      !/\b(bpl|ews|apl|income|lakh|poor|low[-\s]?income|sc|st|obc|minority|general)\b|आय|गरीब|বিপিএল|আয়|গরিব/i.test(contextText) &&
      opts.profile?.annual_income === undefined &&
      !opts.profile?.social_category
    ) {
      missingClarificationFields.push("income_or_category");
    }
  }

  // Category & related domain expansion (cross-category welfare awareness!)
  const categoryHints = Array.from(
    new Set(domainsMerged.flatMap((d) => d.catalogCategoryIds))
  );
  const relatedDomainIds = new Set<string>();
  for (const d of domainsMerged) {
    for (const r of d.relatedDomains) relatedDomainIds.add(r);
  }
  const relatedCategories = Array.from(
    new Set([
      ...domainsMerged.map((d) => d.label),
      ...WELFARE_DOMAINS.filter((d) => relatedDomainIds.has(d.id)).map((d) => d.label),
    ])
  ).slice(0, 4);

  // Build semantic retrieval query combining context + domain expansion terms
  const expansionParts: string[] = [];
  for (const d of domainsMerged.slice(0, 3)) {
    expansionParts.push(...d.expansionTerms.slice(0, 4));
  }
  const baseQuery = isFollowUp ? `${priorUserText.slice(-260)} ${q}` : q;
  const retrievalQuery = [baseQuery, ...statesNow].join(" ").trim();
  const expandedQuery = [retrievalQuery, ...Array.from(new Set(expansionParts)).slice(0, 8)].join(" ").trim();

  // Map intent -> UI responseType
  let responseType: AssistantResponseType = "recommendation";
  switch (intent) {
    case "scheme_comparison":
      responseType = "comparison";
      break;
    case "scheme_explanation":
      responseType = "explanation";
      break;
    case "category_exploration":
      responseType = "category_overview";
      break;
    case "application_guidance":
    case "document_assistance":
    case "rejection_assistance":
      responseType = "guidance";
      break;
    case "general_welfare_knowledge":
    case "department_inquiry":
      responseType = "knowledge";
      break;
    case "general_conversation":
      responseType = "general";
      break;
    default:
      responseType = "recommendation";
      break;
  }

  const requiresSchemeRetrieval =
    !isGreeting &&
    !isUnrelatedMatch &&
    intent !== "general_conversation" &&
    !(intent === "general_welfare_knowledge" && domainsMerged.length === 0 && knowledgeTopics.some((t) =>
      ["central_vs_state", "subsidy_vs_scholarship", "what_is_welfare_scheme", "dbt_and_ekyc"].includes(t)
    ));

  const recommendedLimit =
    intent === "scheme_comparison" || intent === "category_exploration" || intent === "personal_recommendation"
      ? 8
      : intent === "general_welfare_knowledge" || intent === "department_inquiry"
        ? 5
        : 6;

  return {
    intent,
    secondaryIntents: secondary.filter((s) => s !== intent),
    isFollowUp,
    isUnrelatedGeneral: isUnrelatedMatch || (!hasWelfareNow && !isFollowUp && !isGreeting),
    isGreeting,
    isBroadQuery,
    isComparison,
    mentionsCentral,
    detectedStates: statesMerged,
    categoryHints,
    relatedCategories,
    expandedQuery,
    retrievalQuery,
    previousTopicSummary: isFollowUp ? priorUserText.slice(-220) : "",
    explicitSlugs,
    knowledgeTopics,
    needsProfileClarification: missingClarificationFields.length > 0 && (intent === "personal_recommendation" || intent === "category_exploration"),
    missingClarificationFields: missingClarificationFields.slice(0, 3),
    recommendedLimit,
    responseType,
    requiresSchemeRetrieval,
  };
}

/**
 * Helper to return localized missing-field label names (never leaking raw field codes).
 */
export function formatClarificationFields(fields: string[], lang: Lang): string[] {
  const map: Record<string, Record<Lang, string>> = {
    state: {
      en: "your state or UT",
      hi: "आपका राज्य या केंद्र शासित प्रदेश",
      bn: "আপনার রাজ্য বা কেন্দ্রশাসিত অঞ্চল",
    },
    education_level: {
      en: "your education level (school, diploma, college, or postgraduate)",
      hi: "आपकी शिक्षा का स्तर (स्कूल, डिप्लोमा, कॉलेज या स्नातकोत्तर)",
      bn: "আপনার শিক্ষার স্তর (স্কুল, ডিপ্লোমা, কলেজ বা স্নাতকোত্তর)",
    },
    age: {
      en: "your age",
      hi: "आपकी आयु",
      bn: "আপনার বয়স",
    },
    income_or_category: {
      en: "your approximate family income range or social category (only if you wish to check category-specific schemes)",
      hi: "अनुमानित पारिवारिक आय सीमा या श्रेणी (केवल यदि आप श्रेणी-विशिष्ट योजनाएँ जाँचना चाहते हैं)",
      bn: "আনুমানিক পারিবারিক আয় বা সামাজিক শ্রেণি (কেবল শ্রেণি-ভিত্তিক প্রকল্প দেখতে চাইলে)",
    },
  };
  return fields.map((f) => map[f]?.[lang] || map[f]?.en || f);
}
