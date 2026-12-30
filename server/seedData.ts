import type { CategoryRecord } from "./types.ts";

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
  "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
  "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
  "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu",
  "Delhi (NCT)", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

export const DOCUMENT_TYPES = [
  { id: "aadhaar", label: "Aadhaar Card", hint: "Identity and address proof linked to mobile number" },
  { id: "pan", label: "PAN Card", hint: "Tax identity for banking and loan schemes" },
  { id: "bank_passbook", label: "Bank Passbook / Cancelled Cheque", hint: "Active DBT-enabled bank account details" },
  { id: "income_cert", label: "Income Certificate", hint: "Issued by Tehsildar / District Magistrate" },
  { id: "ration_card", label: "Ration / BPL / SECC Card", hint: "Household priority category proof" },
  { id: "land_record", label: "Land Ownership Record (Khata / Khasra)", hint: "Cultivable landholding proof for farmer schemes" },
  { id: "birth_cert", label: "Birth Certificate", hint: "Child age proof for education and savings schemes" },
  { id: "residence_cert", label: "Domicile / Residence Certificate", hint: "Proof of state or rural/urban residence" },
  { id: "business_proof", label: "Udyam / Business Plan Note", hint: "Workshop details or quotation for Mudra loans" },
  { id: "rejection_notice", label: "Application Rejection Notice", hint: "Portal screenshot, SMS text, or official rejection PDF" },
  { id: "other", label: "Other Supporting Document", hint: "Any additional official certificate" },
];

export const SOCIAL_CATEGORIES = [
  { value: "general", label: "General" },
  { value: "sc", label: "SC (Scheduled Caste)" },
  { value: "st", label: "ST (Scheduled Tribe)" },
  { value: "obc", label: "OBC (Other Backward Class)" },
  { value: "ews", label: "EWS (Economically Weaker Section)" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const EDUCATION_QUALIFICATIONS = [
  { value: "below_class_10", label: "Below Class 10" },
  { value: "class_10", label: "Class 10 (Matriculation)" },
  { value: "class_12", label: "Class 12 (Higher Secondary)" },
  { value: "diploma", label: "Diploma / ITI" },
  { value: "undergraduate", label: "Undergraduate (Degree)" },
  { value: "postgraduate", label: "Postgraduate (Master's)" },
  { value: "doctorate", label: "Doctorate (PhD)" },
  { value: "other", label: "Other" },
];

export const CURRENT_STATUSES = [
  { value: "student", label: "Student" },
  { value: "employed", label: "Employed" },
  { value: "self_employed", label: "Self-employed" },
  { value: "unemployed", label: "Unemployed" },
  { value: "farmer", label: "Farmer" },
  { value: "homemaker", label: "Homemaker" },
  { value: "other", label: "Other" },
];

export const OCCUPATION_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "farmer", label: "Farmer" },
  { value: "private_employee", label: "Private Employee" },
  { value: "government_employee", label: "Government Employee" },
  { value: "business_owner", label: "Business Owner" },
  { value: "daily_wage_worker", label: "Daily Wage Worker" },
  { value: "artisan_vendor", label: "Artisan / Small Vendor" },
  { value: "self_employed", label: "Self-Employed" },
  { value: "salaried", label: "Salaried Employee" },
  { value: "homemaker", label: "Homemaker" },
  { value: "unemployed", label: "Currently Seeking Work" },
  { value: "other", label: "Others" },
];

export const MARITAL_STATUSES = [
  { value: "single", label: "Single" },
  { value: "married", label: "Married" },
  { value: "widowed", label: "Widowed" },
  { value: "divorced", label: "Divorced" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const DISABILITY_CATEGORIES = [
  { value: "locomotor", label: "Locomotor Disability" },
  { value: "visual", label: "Visual Impairment / Blindness" },
  { value: "hearing", label: "Hearing Impairment" },
  { value: "speech_language", label: "Speech & Language Disability" },
  { value: "intellectual", label: "Intellectual Disability" },
  { value: "mental_illness", label: "Mental Illness" },
  { value: "multiple", label: "Multiple Disabilities" },
  { value: "other", label: "Other Benchmark Disability" },
];

export const PROFILE_FIELDS = [
  { key: "age", label: "Age (years)", type: "number", section: "personal", min: 0, max: 120 },
  {
    key: "state", label: "State / UT", type: "select", section: "personal",
    options: INDIAN_STATES.map((s) => ({ value: s, label: s })),
  },
  { key: "district", label: "District", type: "select", section: "personal", optional: true, options: [] },
  {
    key: "gender", label: "Gender", type: "select", section: "personal",
    options: [
      { value: "male", label: "Male" },
      { value: "female", label: "Female" },
      { value: "other", label: "Other" },
      { value: "prefer_not_to_say", label: "Prefer not to say" },
    ],
  },
  {
    key: "marital_status", label: "Marital Status", type: "select", section: "personal", optional: true,
    options: MARITAL_STATUSES,
  },
  {
    key: "annual_income", label: "Annual Family Income (INR)", type: "number", section: "household", min: 0, max: 100000000,
  },
  {
    key: "social_category", label: "Social Category", type: "select", section: "household", optional: true,
    options: SOCIAL_CATEGORIES,
  },
  {
    key: "residence", label: "Residence Type", type: "select", section: "household",
    options: [
      { value: "rural", label: "Rural (Gram Panchayat)" },
      { value: "urban", label: "Urban (Municipality / City)" },
    ],
  },
  {
    key: "education_qualification", label: "Education Qualification", type: "select", section: "education", optional: true,
    options: EDUCATION_QUALIFICATIONS,
  },
  {
    key: "current_status", label: "Current Status", type: "select", section: "education",
    options: CURRENT_STATUSES,
  },
  {
    key: "occupation", label: "Occupation", type: "select", section: "education", optional: true,
    options: OCCUPATION_OPTIONS,
  },
  {
    key: "disability_status", label: "Disability Status", type: "select", section: "accessibility", optional: true,
    options: [
      { value: "no", label: "No" },
      { value: "yes", label: "Yes" },
      { value: "prefer_not_to_say", label: "Prefer not to say" },
    ],
  },
  {
    key: "disability_category", label: "Disability Category", type: "select", section: "accessibility", optional: true,
    options: DISABILITY_CATEGORIES,
  },
  {
    key: "disability_percentage", label: "Disability Percentage (%)", type: "number", section: "accessibility", optional: true, min: 0, max: 100,
  },
  { key: "owns_cultivable_land", label: "Family owns cultivable agricultural land", type: "boolean", section: "circumstances", optional: true },
  { key: "has_pucca_house", label: "Family already owns a pucca house", type: "boolean", section: "circumstances", optional: true },
  { key: "has_bpl_or_priority_card", label: "Listed under BPL / SECC / Priority Ration Card", type: "boolean", section: "circumstances", optional: true },
  { key: "has_girl_child_under_10", label: "Household has a girl child under 10 years old", type: "boolean", section: "circumstances", optional: true },
  { key: "has_lpg_connection", label: "Household already has an LPG gas connection", type: "boolean", section: "circumstances", optional: true },
  { key: "income_tax_payer", label: "Any household member pays income tax", type: "boolean", section: "circumstances", optional: true },
  { key: "has_bank_account", label: "Have an active Aadhaar-linked bank account", type: "boolean", section: "circumstances", optional: true },
];

export const SEED_CATEGORIES: CategoryRecord[] = [
  {
    id: "agriculture",
    name: { en: "Agriculture", hi: "कृषि और किसान", bn: "কৃষি ও কৃষক" },
    description: "Income support and protections for landholding farmers.",
  },
  {
    id: "health",
    name: { en: "Health", hi: "स्वास्थ्य और बीमा", bn: "স্বাস্থ্য ও বীমা" },
    description: "Cashless hospitalisation and family healthcare coverage.",
  },
  {
    id: "housing",
    name: { en: "Housing", hi: "आवास", bn: "আবাসন" },
    description: "Financial assistance for building permanent homes.",
  },
  {
    id: "business",
    name: { en: "Business & Loans", hi: "व्यापार और ऋण", bn: "ব্যবসা ও ঋণ" },
    description: "Collateral-free credit for micro-enterprises and artisans.",
  },
  {
    id: "pension",
    name: { en: "Pension", hi: "पेंशन और सुरक्षा", bn: "পেনশন ও সুরক্ষা" },
    description: "Guaranteed monthly old-age pension schemes.",
  },
  {
    id: "education",
    name: { en: "Education & Scholarships", hi: "शिक्षा और छात्रवृत्तियाँ", bn: "শিক্ষা ও বৃত্তি" },
    description: "Scholarships, fellowships, tuition support, and education savings schemes.",
  },
  {
    id: "energy",
    name: { en: "Clean Energy", hi: "स्वच्छ ईंधन", bn: "পরিচ্ছন্ন জ্বালানি" },
    description: "Subsidised clean cooking gas connections for households.",
  },
  {
    id: "social_welfare",
    name: { en: "Social Welfare", hi: "सामाजिक कल्याण", bn: "সামাজিক কল্যাণ" },
    description: "State and central welfare, employment, disability, and community support programs.",
  },
];

export const INTRO_CAPTIONS: Record<string, string> = {
  "captions-en": `WEBVTT

00:00:00.000 --> 00:00:05.000
Welcome to SchemeSaathi, your practical guide to central government schemes.

00:00:05.000 --> 00:00:11.000
Fill out your basic profile once to check eligibility across seven major schemes immediately.

00:00:11.000 --> 00:00:17.500
Store copies of key documents in the encrypted vault and track every required item on a printable checklist.

00:00:17.500 --> 00:00:24.000
If an application is delayed or rejected, paste the notice to get plain-language steps and an appeal draft.`,
  "captions-hi": `WEBVTT

00:00:00.000 --> 00:00:05.000
स्कीमसाथी में आपका स्वागत है — सरकारी योजनाओं के लिए आपका सरल मार्गदर्शक।

00:00:05.000 --> 00:00:11.000
एक बार अपनी बुनियादी जानकारी भरें और सात प्रमुख योजनाओं की पात्रता तुरंत जांचें।

00:00:11.000 --> 00:00:17.500
अपने जरूरी दस्तावेज़ एन्क्रिप्टेड वॉल्ट में सुरक्षित रखें और प्रिंट करने योग्य चेकलिस्ट से तैयारी करें।

00:00:17.500 --> 00:00:24.000
यदि आवेदन अस्वीकार हो जाए, तो नोटिस पेस्ट करें और सुधार के स्पष्ट कदम प्राप्त करें।`,
  "captions-bn": `WEBVTT

00:00:00.000 --> 00:00:05.000
স্কিমসাথী-তে স্বাগতম — সরকারি প্রকল্পের সহজ ও বিশ্বস্ত সহায়িকা।

00:00:05.000 --> 00:00:11.000
একবার আপনার প্রাথমিক তথ্য দিন এবং সাতটি গুরুত্বপূর্ণ প্রকল্পের যোগ্যতা যাচাই করুন।

00:00:11.000 --> 00:00:17.500
প্রয়োজনীয় নথি এনক্রিপ্টেড ভল্টে নিরাপদে রাখুন এবং প্রিন্টযোগ্য চেকলিস্ট দেখে আবেদন প্রস্তুত করুন।

00:00:17.500 --> 00:00:24.000
কোনো আবেদন বাতিল হলে, নোটিশের লেখা দিয়ে কারণ ও সংশোধনের ধাপ জেনে নিন।`,
};
