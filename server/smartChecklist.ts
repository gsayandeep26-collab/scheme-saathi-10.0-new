import type {
  CitizenProfile,
  CommonDocumentGroup,
  DocumentRequirementLevel,
  DocumentStatus,
  Lang,
  SchemeRecord,
  SmartChecklistDocument,
  SmartChecklistPayload,
} from "./types.ts";

interface CanonicalDocMetadata {
  key: string;
  label: string;
  short_explanation: string;
  why_required_generic: string;
  issuing_authority: string;
  where_to_obtain: string;
  application_procedure: string;
  prerequisites: string[];
  preparation_tips: string[];
  official_source_url?: string;
  official_source_label?: string;
  is_verified_metadata: boolean;
  document_category?: SmartChecklistDocument["document_category"];
  icon:
    | "id"
    | "card"
    | "bank"
    | "income"
    | "caste"
    | "residence"
    | "land"
    | "birth"
    | "education"
    | "photo"
    | "disability"
    | "ration"
    | "business"
    | "medical"
    | "certificate"
    | "document";
  patterns: RegExp[];
}

const CANONICAL_DOCS: CanonicalDocMetadata[] = [
  {
    key: "aadhaar",
    label: "Aadhaar Card / Enrolment ID",
    short_explanation: "12-digit biometric identity and address document issued under the Aadhaar Act.",
    why_required_generic: "Used by government schemes for identity verification, deduplication, and Direct Benefit Transfer (DBT) e-KYC where officially required.",
    issuing_authority: "Unique Identification Authority of India (UIDAI)",
    where_to_obtain: "Aadhaar Seva Kendra, authorized post office/bank centre, or DigiLocker (for an existing e-Aadhaar).",
    application_procedure: "Visit a nearby Aadhaar enrolment/update centre with valid Proof of Identity and Address, or download your existing e-Aadhaar from myaadhaar.uidai.gov.in.",
    prerequisites: ["Proof of Identity (PoI) and Proof of Address (PoA) for new enrolment or updates", "Registered mobile number for OTP-based e-KYC and download"],
    preparation_tips: ["Never share full Aadhaar copies with unverified agents or portals.", "Keep your mobile number linked to Aadhaar if the scheme requires OTP e-KYC.", "Check that your name and date of birth match other application documents."],
    official_source_url: "https://myaadhaar.uidai.gov.in",
    official_source_label: "myAadhaar (UIDAI)",
    is_verified_metadata: true,
    icon: "id",
    patterns: [/\baadh?aa?r\b/i, /\beid\b/i, /\buidai\b/i],
  },
  {
    key: "pan",
    label: "PAN Card",
    short_explanation: "Permanent Account Number card issued for tax and financial identification.",
    why_required_generic: "Used in financial, loan, subsidy, or high-value benefit schemes to verify tax identity and banking compliance.",
    issuing_authority: "Income Tax Department, Government of India",
    where_to_obtain: "Income Tax e-Filing portal (instant e-PAN if Aadhaar is mobile-linked) or authorized Protean (NSDL) / UTIITSL PAN centres.",
    application_procedure: "Apply online through the Income Tax e-Filing portal for Instant e-PAN or submit Form 49A through authorized PAN service portals.",
    prerequisites: ["Identity and address proof (Aadhaar is commonly used for instant e-PAN)", "Active mobile number linked to Aadhaar for e-PAN"],
    preparation_tips: ["Verify that your name and date of birth on PAN match your bank account and Aadhaar."],
    official_source_url: "https://www.incometax.gov.in",
    official_source_label: "Income Tax e-Filing Portal",
    is_verified_metadata: true,
    icon: "card",
    patterns: [/\bpan card\b/i, /\bpan number\b/i, /\bpermanent account number\b/i, /\bpan\b/],
  },
  {
    key: "bank_passbook",
    label: "Bank Account Details / Passbook",
    short_explanation: "Front page of a bank passbook, cancelled cheque, or bank account statement showing account holder name, account number, and IFSC.",
    why_required_generic: "Required so approved grants, scholarships, subsidies, or pensions can be transferred directly to the beneficiary's bank account (DBT).",
    issuing_authority: "Your Bank or Post Office (India Post Payments Bank / scheduled bank)",
    where_to_obtain: "Your home bank branch, net banking / mobile banking app, or India Post branch.",
    application_procedure: "Keep a clear copy of the passbook front page or cancelled cheque showing your name, account number, and IFSC code. For DBT schemes, ask your bank branch about NPCI Aadhaar seeding.",
    prerequisites: ["Active savings/current account in the applicant's or eligible guardian's name", "KYC completed with the bank"],
    preparation_tips: ["Ensure the account is active and not dormant or frozen.", "For DBT schemes, confirm NPCI Aadhaar mapper seeding separately from ordinary KYC."],
    is_verified_metadata: true,
    icon: "bank",
    patterns: [/\bbank\s*(passbook|account|detail|statement|proof)/i, /\bcancelled cheque\b/i, /\bifsc\b/i, /\bdbt\b/i, /\bpass\s*book\b/i],
  },
  {
    key: "income_cert",
    label: "Income Certificate",
    short_explanation: "Official certificate stating annual household or individual income, issued by the competent state/district revenue authority.",
    why_required_generic: "Used to verify eligibility for means-tested schemes, scholarships, fee waivers, and subsidies with annual income ceilings.",
    issuing_authority: "Competent Authority designated by your State/UT Government (commonly Tehsildar, SDM, BDO, or Talati — varies by state; verify locally)",
    where_to_obtain: "Your State/UT e-District portal, Common Service Centre (CSC), or local Tehsil / revenue office.",
    application_procedure: "Check your State/UT e-District portal or visit a local CSC with identity proof, address proof, and household income proof/self-declaration. Exact forms and validity periods vary by state.",
    prerequisites: ["Identity and address proof", "Income proof (salary slip, employer note, or self-declaration as required by your state)"],
    preparation_tips: ["Check the scheme's required validity window (many scholarships require a current financial year certificate).", "Confirm whether family income or applicant income is required."],
    official_source_url: "https://services.india.gov.in",
    official_source_label: "National Government Services Portal",
    is_verified_metadata: false,
    icon: "income",
    patterns: [/\bincome\s*(certificate|proof|declaration|affidavit|slip|statement)/i, /\bfamily income\b/i, /\bsalary slip\b/i, /\bitr\b/i, /\bit return/i],
  },
  {
    key: "caste_cert",
    label: "Caste / Category Certificate",
    short_explanation: "Official certificate confirming Scheduled Caste (SC), Scheduled Tribe (ST), OBC, OBC-NCL, or EWS category status.",
    why_required_generic: "Relevant strictly for schemes that offer reservations, relaxed criteria, or dedicated benefits to specific social or economic categories.",
    issuing_authority: "Competent Authority designated by your State/UT Government (commonly SDM, Tehsildar, or District Magistrate — verify for your state)",
    where_to_obtain: "Your State/UT e-District portal, local Tehsil / SDM office, or DigiLocker (if already issued and synced).",
    application_procedure: "Apply through your State/UT e-District / revenue portal or CSC with required identity, residence, and ancestral/family category records as prescribed by your state rules.",
    prerequisites: ["Identity and residence proof", "Parent/family category evidence required by the state issuing authority"],
    preparation_tips: ["For OBC-NCL or EWS schemes, confirm whether a current-year certificate is mandatory.", "Central schemes may require a certificate in the Central Government format rather than a state format — verify on the official portal."],
    official_source_url: "https://services.india.gov.in",
    official_source_label: "National Government Services Portal",
    is_verified_metadata: false,
    icon: "caste",
    patterns: [/\bcaste\s*(certificate|proof)/i, /\bcategory certificate\b/i, /\bsc\/st\/obc\b/i, /\bobc[\s-]*ncl\b/i, /\bews\s*(certificate|proof)/i, /\bcommunity certificate\b/i, /\btribe certificate\b/i, /\bscheduled (caste|tribe)\b/i],
  },
  {
    key: "domicile_cert",
    label: "Domicile / Residence Certificate",
    short_explanation: "Official proof confirming permanent residence in a specific State, Union Territory, district, or rural/urban locality.",
    why_required_generic: "Used primarily by state-level welfare and scholarship schemes to verify that the applicant meets state residency requirements.",
    issuing_authority: "Competent Authority designated by your State/UT Government (commonly Tehsildar, SDM, or District Revenue Office — verify locally)",
    where_to_obtain: "Your State/UT e-District portal, Common Service Centre (CSC), or local revenue office.",
    application_procedure: "Submit an application via your State/UT e-District portal or local Tehsil/CSC with prescribed duration-of-stay proofs (such as ration card, utility bill, or school record). Rules differ by state.",
    prerequisites: ["Identity proof", "Address / duration-of-residence supporting proof as required by your state"],
    preparation_tips: ["Keep address spelling consistent with your Aadhaar and application form."],
    official_source_url: "https://services.india.gov.in",
    official_source_label: "National Government Services Portal",
    is_verified_metadata: false,
    icon: "residence",
    patterns: [/\bdomicile\b/i, /\bresiden(ce|tial|cy)\s*(certificate|proof)/i, /\baddress proof\b/i, /\bproof of address\b/i, /\bnativity\b/i, /\blocal resident\b/i],
  },
  {
    key: "ration_card",
    label: "Ration / BPL / Priority Household Card",
    short_explanation: "Official food security or household priority card showing family composition and category (BPL, AAY, PHH, APL).",
    why_required_generic: "Used to establish household composition, family membership, or BPL/priority economic status where required by welfare schemes.",
    issuing_authority: "State/UT Food and Civil Supplies Department",
    where_to_obtain: "Your State/UT Food & Civil Supplies portal, local rationing office, or DigiLocker (for already-issued cards).",
    application_procedure: "Check your State/UT Food & Civil Supplies department portal or visit the local rationing office. Rules and portals vary by state.",
    prerequisites: ["Family identity and residence proofs as prescribed by the State Food & Civil Supplies Department"],
    preparation_tips: ["Ensure all eligible family members are listed accurately on the card."],
    official_source_url: "https://nfsa.gov.in",
    official_source_label: "National Food Security Portal (NFSA)",
    is_verified_metadata: true,
    icon: "ration",
    patterns: [/\bration\s*card\b/i, /\bbpl\s*(card|certificate|proof|list|ration)/i, /\baay\b/i, /\bsecc\b/i, /\bpriority household\b/i, /\bantyodaya\b/i],
  },
  {
    key: "land_record",
    label: "Land Ownership / Tenancy Record",
    short_explanation: "Official agricultural land record (such as Khata, Khasra, Jamabandi, RoR, or Patta) proving cultivable landholding.",
    why_required_generic: "Required by farmer welfare, crop insurance, irrigation, and land-linked subsidy schemes to verify landholding eligibility.",
    issuing_authority: "State/UT Land Records / Revenue Department",
    where_to_obtain: "Your State/UT online land records (Bhulekh / RoR) portal or local Tehsil / Patwari office.",
    application_procedure: "Download a certified record or extract from your State Land Records portal, or obtain a signed copy from the local Revenue / Patwari office. Portal names differ by state.",
    prerequisites: ["Plot/survey number, Khata/Khasra number, village and district details"],
    preparation_tips: ["Check that the landowner's name matches the applicant's Aadhaar and bank account."],
    official_source_url: "https://services.india.gov.in",
    official_source_label: "National Government Services Portal",
    is_verified_metadata: false,
    icon: "land",
    patterns: [/\bland\s*(record|ownership|holding|document|paper|patta|extract|title)/i, /\bkhasra\b/i, /\bkhata(uni)?\b/i, /\bjamabandi\b/i, /\bpatta\b/i, /\bror\b/i, /\bparcha\b/i, /\b7\/12\b/i, /\bkisan\b/i],
  },
  {
    key: "birth_cert",
    label: "Birth Certificate / Age Proof",
    short_explanation: "Official record establishing date of birth and age.",
    why_required_generic: "Used to confirm minimum or maximum age limits in scholarships, child savings, youth, or senior citizen schemes.",
    issuing_authority: "Registrar of Births and Deaths (Municipal Corporation / Municipality / Gram Panchayat)",
    where_to_obtain: "Civil Registration System (CRS) portal, State/Municipal office, Gram Panchayat office, or DigiLocker (for digitally issued certificates).",
    application_procedure: "For digitally registered births, obtain a copy via your State/Municipal portal or DigiLocker; otherwise contact the local Registrar of Births and Deaths.",
    prerequisites: ["Hospital discharge slip or registration details (for issuing a new copy)"],
    preparation_tips: ["Check whether the scheme also accepts Class 10 certificate or Aadhaar as alternative age proof."],
    official_source_url: "https://dc.crsorgi.gov.in",
    official_source_label: "Civil Registration System (CRS)",
    is_verified_metadata: true,
    icon: "birth",
    patterns: [/\bbirth\s*certificate\b/i, /\bdate of birth\b/i, /\bage\s*proof\b/i, /\bproof of age\b/i],
  },
  {
    key: "marksheet",
    label: "Academic Marksheet / Educational Certificate",
    short_explanation: "Official exam scorecard, passing certificate, or qualification proof (Class 10, 12, Diploma, Degree, etc.).",
    why_required_generic: "Required by scholarship, fellowship, training, and education-linked schemes to verify minimum qualification or academic performance.",
    issuing_authority: "Respective Education Board (CBSE, ICSE, State Board) or University / Institution",
    where_to_obtain: "Your school/college/university office, official board portal, or DigiLocker (Academic Records).",
    application_procedure: "Use your original marksheet or download a verified digital copy from DigiLocker if your board/university participates.",
    prerequisites: ["Roll number, passing year, and board/university name (for DigiLocker lookup)"],
    preparation_tips: ["Keep clear scans of both front and back if grades or conversion formulas are printed on the reverse."],
    official_source_url: "https://www.digilocker.gov.in",
    official_source_label: "DigiLocker",
    is_verified_metadata: true,
    icon: "education",
    patterns: [/\bmark\s*sheet\b/i, /\bmarksheet\b/i, /\beducational?\s*(qualification|certificate|record)/i, /\b10th\b/i, /\b12th\b/i, /\b10\+2\b/i, /\bmatric/i, /\bdegree certificate\b/i, /\bdiploma certificate\b/i, /\bpassing certificate\b/i, /\btranscript\b/i, /\bacademic\b/i],
  },
  {
    key: "admission_proof",
    label: "Bonafide / Current Admission Proof",
    short_explanation: "Letter or certificate from your school, college, or institute confirming current enrolment.",
    why_required_generic: "Confirms active student status in a recognized institution and course for ongoing scholarships and student welfare benefits.",
    issuing_authority: "Head of Institution / Principal / Registrar of the enrolled School, College, or University",
    where_to_obtain: "Your current institution's administrative office or student portal.",
    application_procedure: "Request a signed Bonafide Certificate on official institution letterhead (or download it from your college portal) showing course name, academic year, and enrolment details.",
    prerequisites: ["Current enrolment/roll number and fee payment receipt if requested by the institution"],
    preparation_tips: ["Confirm if the scheme requires a specific Bonafide format or Principal's stamp/signature."],
    is_verified_metadata: true,
    icon: "education",
    patterns: [/\bbonafide\b/i, /\badmission\s*(proof|letter|certificate|slip|receipt)/i, /\benrolment\s*(certificate|proof)/i, /\benrollment\s*(certificate|proof)/i, /\bstudy certificate\b/i, /\bstudent id\b/i, /\binstitute verification\b/i],
  },
  {
    key: "fee_receipt",
    label: "Tuition / Fee Payment Receipt",
    short_explanation: "Official receipt issued by the educational institution for tuition or course fees paid.",
    why_required_generic: "Required by fee-reimbursement and scholarship schemes to calculate or verify eligible academic expenses.",
    issuing_authority: "Accounts Office of the enrolled School, College, or University",
    where_to_obtain: "Institution accounts desk or online student fee portal.",
    application_procedure: "Keep the stamped receipt or digitally signed payment confirmation showing the academic session and fee breakdown.",
    prerequisites: ["Completed fee payment for the current academic session"],
    preparation_tips: ["Ensure tuition fee and refundable/hostel deposits are clearly itemized if the scheme reimburses only tuition."],
    is_verified_metadata: true,
    icon: "certificate",
    patterns: [/\bfee\s*receipt\b/i, /\btuition\s*fee\b/i, /\badmission fee\b/i],
  },
  {
    key: "photo",
    label: "Passport-Size Photograph",
    short_explanation: "Recent colour passport-size photograph (physical copy or specified digital image format).",
    why_required_generic: "Used for applicant identification on application forms, passbooks, identity cards, and verification records.",
    issuing_authority: "Applicant-provided (taken at a photo studio or clean light-background capture)",
    where_to_obtain: "Any local photo studio; convert to digital JPG/PNG format if applying online.",
    application_procedure: "Use a recent, clear front-facing photograph against a plain light background meeting the portal's pixel and file-size guidelines.",
    prerequisites: ["Check file size (KB limit) and format requirements on the official portal before uploading"],
    preparation_tips: ["Avoid heavily filtered, blurred, or cropped group photos."],
    is_verified_metadata: true,
    icon: "photo",
    patterns: [/\bphoto(graph)?\b/i, /\bpassport[\s-]*size\b/i],
  },
  {
    key: "disability_cert",
    label: "Disability Certificate / UDID Card",
    short_explanation: "Official certificate or Unique Disability ID confirming benchmark disability type and percentage.",
    why_required_generic: "Required strictly for schemes or concessions dedicated to Persons with Disabilities (Divyangjan).",
    issuing_authority: "Notified Medical Authority / District Medical Board under State Health Department (Department of Empowerment of Persons with Disabilities)",
    where_to_obtain: "Swavlamban Card (UDID) portal or your District Hospital / Chief Medical Officer (CMO) office.",
    application_procedure: "Apply online at the official Swavlamban (UDID) portal with identity, address proof, and medical records, then attend the scheduled medical board assessment.",
    prerequisites: ["Identity and address proof", "Relevant medical reports if requested"],
    preparation_tips: ["Verify the minimum disability percentage required by the scheme (commonly 40% for benchmark disability schemes)."],
    official_source_url: "https://www.swavlambancard.gov.in",
    official_source_label: "UDID Swavlamban Portal",
    is_verified_metadata: true,
    icon: "disability",
    patterns: [/\bdisabilit(y|ies)\s*(certificate|card|proof)/i, /\bphysically handicapped\b/i, /\bpwd\s*certificate\b/i, /\budid\b/i, /\bdivyang/i, /\bhandicapped certificate\b/i],
  },
  {
    key: "voter_id",
    label: "Voter ID / EPIC Card",
    short_explanation: "Electoral Photo Identity Card issued by the Election Commission of India.",
    why_required_generic: "Commonly accepted as an official Proof of Identity or Proof of Address document when listed by a scheme.",
    issuing_authority: "Election Commission of India (ECI)",
    where_to_obtain: "Voters' Services Portal (voters.eci.gov.in) or local Electoral Registration Officer (ERO).",
    application_procedure: "Download your existing e-EPIC online after mobile verification on voters.eci.gov.in, or apply using Form 6 if not yet enrolled.",
    prerequisites: ["Indian citizenship, age 18+, and local address proof for new enrolment"],
    preparation_tips: ["Check if the scheme allows Voter ID as an alternative to Aadhaar/PAN."],
    official_source_url: "https://voters.eci.gov.in",
    official_source_label: "ECI Voters' Services Portal",
    is_verified_metadata: true,
    icon: "id",
    patterns: [/\bvoter\s*(id|card|list)\b/i, /\bepic\b/i, /\belection\s*(id|card)\b/i],
  },
  {
    key: "marriage_cert",
    label: "Marriage Certificate",
    short_explanation: "Official record proving legal marriage registration.",
    why_required_generic: "Used in marriage assistance, maternity, spouse pension, or family-linked schemes where marital status must be verified.",
    issuing_authority: "Registrar of Marriages (State/UT Government)",
    where_to_obtain: "Your State/UT online registration portal or local Sub-Registrar / Marriage Registrar office.",
    application_procedure: "Check your State/UT portal for marriage registration steps and required witnesses/identity proofs. Requirements vary by state.",
    prerequisites: ["Identity and age proofs of both spouses, plus marriage ceremony records required by your state"],
    preparation_tips: ["Verify if the scheme requires registration within a specific timeframe after marriage."],
    official_source_url: "https://services.india.gov.in",
    official_source_label: "National Government Services Portal",
    is_verified_metadata: false,
    icon: "certificate",
    patterns: [/\bmarriage\s*(certificate|proof|registration|card)/i],
  },
  {
    key: "death_cert",
    label: "Death Certificate",
    short_explanation: "Official certificate issued on registration of a death.",
    why_required_generic: "Required for widow pensions, orphan scholarships, family insurance claims, or bereavement support schemes.",
    issuing_authority: "Registrar of Births and Deaths (Municipal Corporation / Municipality / Gram Panchayat)",
    where_to_obtain: "Civil Registration System (CRS) portal, State/Municipal office, or Gram Panchayat office.",
    application_procedure: "Obtain a certified copy through your Municipal/State registration portal or the local Registrar of Births and Deaths.",
    prerequisites: ["Registration details of the deceased person"],
    preparation_tips: ["Check if the scheme asks for a specific cause-of-death mention on the certificate."],
    official_source_url: "https://dc.crsorgi.gov.in",
    official_source_label: "Civil Registration System (CRS)",
    is_verified_metadata: true,
    icon: "document",
    patterns: [/\bdeath\s*certificate\b/i],
  },
  {
    key: "business_proof",
    label: "Udyam / Business / Trade Proof",
    short_explanation: "Official business registration (e.g., Udyam Registration), shop licence, project report, or quotation.",
    why_required_generic: "Required for MSME, entrepreneurship, startup, artisan, and loan/subsidy schemes to verify business activity and project costs.",
    issuing_authority: "Ministry of MSME (for Udyam Registration) or respective State Industries / Municipal authority",
    where_to_obtain: "Udyam Registration portal (udyamregistration.gov.in) for MSMEs; State/local authority for trade licences.",
    application_procedure: "Register free of cost on the official Udyam portal for MSME classification. Keep invoices, quotations, or project reports ready as specified by the scheme.",
    prerequisites: ["Aadhaar and PAN details of proprietor/authorized signatory (for Udyam)"],
    preparation_tips: ["Use only the official .gov.in Udyam portal; registration is free of charge."],
    official_source_url: "https://udyamregistration.gov.in",
    official_source_label: "Udyam Registration Portal",
    is_verified_metadata: true,
    icon: "business",
    patterns: [/\budyam\b/i, /\bmsme\b/i, /\bproject report\b/i, /\bbusiness\s*(proof|registration|plan|licence|license)/i, /\btrade licen[cs]e\b/i, /\bgst\b/i, /\bshop\s*(act|establishment|licence|license)/i, /\bquotation\b/i, /\bartisan card\b/i],
  },
  {
    key: "medical_cert",
    label: "Medical Certificate / Health Record",
    short_explanation: "Official medical report, discharge summary, doctor's certificate, or hospital bill.",
    why_required_generic: "Required in health reimbursement, maternal care, nutrition, or critical illness schemes to verify medical necessity or treatment.",
    issuing_authority: "Authorized Medical Officer / Registered Hospital or Government Health Facility",
    where_to_obtain: "Your treating government/empanelled hospital or registered medical practitioner.",
    application_procedure: "Request signed medical records, prescription/discharge summary, or scheme-specific certificate from your authorized doctor or hospital.",
    prerequisites: ["Clinical examination or treatment records"],
    preparation_tips: ["Ensure the doctor's registration number and hospital stamp are legible when required."],
    is_verified_metadata: true,
    icon: "medical",
    patterns: [/\bmedical\s*(certificate|report|record|bill|proof)/i, /\bhospital\b/i, /\bdischarge summary\b/i, /\bpregnancy\b/i, /\bmcp card\b/i, /\bimmunization\b/i, /\bmaternal\b/i],
  },
  {
    key: "minority_cert",
    label: "Minority Community Certificate / Declaration",
    short_explanation: "Official certificate or self-declaration confirming notified minority community status.",
    why_required_generic: "Required only for schemes or scholarships earmarked for notified minority communities.",
    issuing_authority: "Competent Authority designated by your State/UT Government (some schemes accept self-declaration — verify on the official portal)",
    where_to_obtain: "State/UT e-District portal, Tehsil/SDM office, or scheme-specific self-declaration form.",
    application_procedure: "Check whether the scheme requires a government-issued certificate or a signed self-declaration format attached to the official guidelines.",
    prerequisites: ["Identity proof and supporting community documentation if required by state"],
    preparation_tips: ["Confirm the exact accepted declaration/certificate format on the official portal."],
    is_verified_metadata: false,
    icon: "caste",
    patterns: [/\bminority\b/i],
  },
  {
    key: "affidavit",
    label: "Self-Declaration / Affidavit",
    short_explanation: "Signed written declaration or notarized affidavit on non-judicial stamp paper stating key eligibility facts.",
    why_required_generic: "Used when a scheme asks applicants to formally declare facts such as income, non-ownership of a pucca house, or non-receipt of duplicate benefits.",
    issuing_authority: "Self-signed by applicant (or attested by Notary / Executive Magistrate / Gazette Officer when officially specified)",
    where_to_obtain: "Scheme annexure download on the official portal; local court/notary/CSC if stamp paper attestation is required.",
    application_procedure: "Download the exact prescribed format (Annexure) from the official scheme portal if provided, fill accurately, and sign or notarize strictly as instructed.",
    prerequisites: ["Read the scheme instructions to verify whether plain self-declaration or stamp paper affidavit is needed"],
    preparation_tips: ["Do not use non-standard wording if the scheme supplies an official Annexure format."],
    is_verified_metadata: false,
    icon: "document",
    patterns: [/\baffidavit\b/i, /\bself[\s-]*declaration\b/i, /\bself[\s-]*certificate\b/i, /\bundertaking\b/i, /\bannexure\b/i, /\bbond\b/i],
  },
  {
    key: "employment_cert",
    label: "Employment / Labour / Registration Card",
    short_explanation: "Official employment exchange registration, labour/e-Shram card, or employer service certificate.",
    why_required_generic: "Used by livelihood, unemployment, pension, and worker-welfare schemes to verify employment or registered worker status.",
    issuing_authority: "State Labour Department / Employment Exchange / Ministry of Labour & Employment",
    where_to_obtain: "Your State Labour/Employment portal or e-Shram portal (for unorganized worker cards).",
    application_procedure: "Check the exact registration card named in the scheme's official criteria (e.g., e-Shram, BOCW Labour Card, or Employment Exchange card).",
    prerequisites: ["Identity, bank account, and occupation details as required by the issuing portal"],
    preparation_tips: ["Verify renewal validity dates on labour or employment exchange cards."],
    official_source_url: "https://eshram.gov.in",
    official_source_label: "e-Shram Portal",
    is_verified_metadata: true,
    icon: "card",
    patterns: [/\bemployment\s*(exchange|certificate|proof|card)/i, /\be[\s-]*shram\b/i, /\blabou?r\s*card\b/i, /\bbocw\b/i, /\bworker\s*card\b/i, /\bexperience certificate\b/i],
  },
  {
    key: "gap_cert",
    label: "Gap Certificate",
    short_explanation: "Declaration or certificate explaining a break between academic sessions or courses.",
    why_required_generic: "Requested by certain scholarship or admission schemes when there is a gap year in education history.",
    issuing_authority: "Applicant self-declaration or Notary / Institution (check exact scheme format)",
    where_to_obtain: "Official portal annexure or local Notary / Magistrate office if required.",
    application_procedure: "Confirm whether the scheme accepts a self-signed note or requires a notarized affidavit explaining the gap period.",
    prerequisites: ["Previous qualifying marksheet and dates of gap period"],
    preparation_tips: ["Only needed if you had a break between qualifying exams and current admission."],
    is_verified_metadata: false,
    icon: "certificate",
    patterns: [/\bgap\s*certificate\b/i, /\bgap affidavit\b/i],
  },
  {
    key: "identity_generic",
    label: "Valid Photo Identity Proof",
    short_explanation: "Government-issued photo ID such as Aadhaar, Voter ID, PAN, Passport, or Driving Licence.",
    why_required_generic: "Verifies the legal identity of the applicant or legal guardian during scheme registration.",
    issuing_authority: "Respective Government Issuing Authority (UIDAI, ECI, Income Tax Dept, etc.)",
    where_to_obtain: "Use an existing valid government photo ID; digitally accessible via DigiLocker where supported.",
    application_procedure: "Carry or upload a clear copy of one accepted photo ID explicitly listed in the scheme guidelines.",
    prerequisites: ["Unexpired government-issued ID matching application name"],
    preparation_tips: ["Confirm which specific IDs the scheme portal accepts before submitting."],
    official_source_url: "https://www.digilocker.gov.in",
    official_source_label: "DigiLocker",
    is_verified_metadata: true,
    document_category: "identity",
    icon: "id",
    patterns: [/\bphoto\s*id\b/i, /\bidentity\s*proof\b/i, /\bproof of identity\b/i, /\bid\s*proof\b/i, /\bpassport\b/i, /\bdriving licen[cs]e\b/i],
  },
  {
    key: "email_contact",
    label: "Active E-mail ID / Contact Details",
    short_explanation: "A working email address (not a certificate to upload) used for OTP verification, registration, and application status alerts.",
    why_required_generic: "Used for portal registration, login alerts, and official communication — this is contact information, not a physical certificate.",
    issuing_authority: "Applicant-provided active email account",
    where_to_obtain: "Use your own active email account (or a parent/guardian email if permitted by the scheme).",
    application_procedure: "Keep access to the email inbox during registration and throughout verification to read OTPs and official notices.",
    prerequisites: ["Active email address accessible to the applicant"],
    preparation_tips: ["Double-check spelling before submitting.", "Check spam/junk folders for verification messages."],
    is_verified_metadata: true,
    document_category: "contact_info",
    icon: "card",
    patterns: [/\be-?mail\s*(id|address)?\b/i, /\bemail\s*(id|address)?\b/i],
  },
];

const FALLBACK_DOC_META: CanonicalDocMetadata = {
  key: "other",
  label: "Scheme-Specific Supporting Document",
  short_explanation: "Supporting document cited in the official scheme record.",
  why_required_generic: "Listed in the scheme's official documentation requirements. Check the official portal for exact format and issuing authority.",
  issuing_authority: "Verify issuing authority on the official scheme portal",
  where_to_obtain: "Confirm the exact procedure and issuing office on the official scheme website listed below.",
  application_procedure: "Review the official scheme guidelines and portal instructions to verify how to obtain or certify this document.",
  prerequisites: ["Exact prerequisites need verification on the official portal"],
  preparation_tips: ["Confirm current accepted formats (PDF/JPG size limits or physical attestation) before applying."],
  is_verified_metadata: false,
  icon: "document",
  patterns: [],
};

function inferDocCategory(meta: CanonicalDocMetadata): SmartChecklistDocument["document_category"] {
  if (meta.document_category) return meta.document_category;
  if (meta.key === "aadhaar" || meta.key === "pan" || meta.key === "voter_id" || meta.key === "identity_generic") return "identity";
  if (meta.key === "bank_passbook" || meta.key === "income_cert") return "financial";
  if (meta.key === "marksheet" || meta.key === "admission_proof" || meta.key === "fee_receipt" || meta.key === "gap_cert") return "academic";
  if (meta.key === "email_contact") return "contact_info";
  if (meta.key === "affidavit") return "application_form";
  if (meta.key === "other") return "other";
  return "certificate";
}

function classifyDocument(rawText: string): CanonicalDocMetadata {
  for (const meta of CANONICAL_DOCS) {
    if (meta.patterns.some((p) => p.test(rawText))) {
      return meta;
    }
  }
  return FALLBACK_DOC_META;
}

interface ParsedRawSegment {
  text: string;
  stage?: SmartChecklistDocument["application_stage"];
}

function detectStageHeader(line: string): SmartChecklistDocument["application_stage"] | null {
  const lower = line.toLowerCase().trim();
  if (/^(during\s+application|at\s+the\s+time\s+of\s+application|for\s+fresh|fresh\s+applicant|stage\s*1)\b/.test(lower)) {
    return "fresh";
  }
  if (/^(for\s+renewal|renewal\s+applicant|stage\s*2\s*.*renewal)\b/.test(lower)) {
    return "renewal";
  }
  if (/^(after\s+(?:fellowship|scheme|application|grant)?\s*approval|post[\s-]*approval|upon\s+selection|after\s+selection|for\s+claiming|disbursement)\b/.test(lower)) {
    return "post_approval";
  }
  return null;
}

const DOC_START_LOOKAHEAD =
  "(?:Parental\\s+Income|Parents?'?\\s+Income|Family\\s+Income|An\\s+e-?mail|E-?mail|Email|Aadhaar|Aadhar|PAN|Caste|Income|Domicile|Residence|Ration|Bank|Passbook|Birth|Death|Marriage|Passport|Voter|Disability|Physically|Bonafide|Fee|Marksheet|Mark\\s*sheet|Category|Identity|Address|Proof|Copy|Certified|Certificate|Self-Certificate|Self-Declaration|Affidavit|Plan|Photo|Photograph|Salary|IT\\s*Return|Property|Land|EWS|LIG|MIG|Jan\\s*Aadhaar?|Gap|Medical|Udyam|MSME|GST|Endorsement|Acceptance|Quotations?|Industrial|Institute|Commitment|C\\.V\\.|CV|Letter|Documents?\\s+to\\s+be\\s+submitted|Any\\s+other|Other\\s+KYC|SSY|KYC)";

/**
 * Cleanly splits raw schemes.json document text into individual requirement strings.
 * Preserves sentences and handles concatenated items like "detailsAadhaar NumberParental Income Certificate An e-mail ID Caste Certificate wherever required".
 */
function splitRawDocumentSegments(raw: string): ParsedRawSegment[] {
  if (!raw || !raw.trim()) return [];
  let text = raw
    .replace(/\uFEFF/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[\u2022\u25CF\u25AA\u25E6\u2023]/g, "\n")
    .trim();

  // Separate explicit stage headers onto their own lines
  text = text.replace(
    /\s*(?=(?:During\s+application\s+submission|After\s+(?:fellowship|scheme|application|grant)?\s*approval|For\s+fresh\s+applicants?|For\s+renewal(?:\s+applicants?)?)\s*:)/gi,
    "\n"
  );
  text = text.replace(
    /((?:During\s+application\s+submission|After\s+(?:fellowship|scheme|application|grant)?\s*approval|For\s+fresh\s+applicants?|For\s+renewal(?:\s+applicants?)?)\s*:)\s*/gi,
    "$1\n"
  );

  // Separate explicit roman/numeric/alpha list markers
  text = text.replace(/\s+(?=\((?:[ivxIVX]{1,4}|\d{1,2}|[a-z])\)\s+)/g, "\n");
  text = text.replace(/(?<=[.;:])\s*(?=(?:[A-Z]\.\s+For\b|\d{1,2}\.\s+[A-Z]))/g, "\n");

  // Insert line break where lowercase/closing-paren meets a new capitalized document entry with no space
  // e.g. "Copy.Caste Certificate", "detailsAadhaar", "NumberParental Income"
  text = text.replace(/(?<=[a-z0-9)\]])\.(?=[A-Z])/g, ".\n");
  text = text.replace(new RegExp(`(?<=[a-z0-9)])(?=${DOC_START_LOOKAHEAD}\\b)`, "g"), "\n");

  // Also split space-separated glued document phrases (e.g. "Parental Income Certificate An e-mail ID Caste Certificate wherever required Disability Certificate wherever required")
  text = text.replace(
    new RegExp(
      `(?<=\\b(?:Certificate|Number|ID|Card|Passbook|Details|required|applicable|Receipt|Marksheet|Photograph|Photo|Affidavit|Report|Letter|Resume|CV|C\\.V\\.))\\s+(?=${DOC_START_LOOKAHEAD}\\b)`,
      "gi"
    ),
    "\n"
  );

  // Split at section headers like "B. For Candidates..."
  text = text.replace(/(?<=[.)a-zA-Z0-9])\s*(?=[A-F]\.\s+For\s+)/g, "\n");

  const lines = text
    .split(/\n+/)
    .map((l) => l.trim().replace(/^[•\-–—*]\s*/, "").replace(/^(?:\([ivxIVX\d a-z]+\)|\d+[.)])\s*/, "").trim())
    .filter((l) => l.length >= 3);

  const cleaned: ParsedRawSegment[] = [];
  let currentStage: SmartChecklistDocument["application_stage"] | undefined;
  for (const line of lines) {
    const stripped = line.replace(/:+$/, "").trim();
    if (/^(documents?\s*required|list of documents?|required documents?|supporting documents?|documents?\s*to\s*be\s*submitted|documents?)$/i.test(stripped)) {
      continue;
    }
    const stageHit = detectStageHeader(stripped);
    if (stageHit && stripped.length <= 65) {
      currentStage = stageHit;
      continue;
    }
    // Split long paragraphs (>260 chars) on sentence boundaries if needed
    if (line.length > 260) {
      const sentences = line
        .split(/(?<=\.)\s+(?=[A-Z])/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 5);
      if (sentences.length > 1) {
        for (const s of sentences) {
          cleaned.push({ text: s.replace(/\.+$/, "").trim(), stage: currentStage });
        }
        continue;
      }
    }
    cleaned.push({ text: line.replace(/\.+$/, "").trim(), stage: currentStage });
  }

  // Deduplicate exact case-insensitive repeats and merge continuation sentences back into the prior item
  const seen = new Set<string>();
  const unique: ParsedRawSegment[] = [];
  for (const item of cleaned) {
    const trimmedItem = item.text.replace(/\.+$/, "").trim();
    if (
      unique.length > 0 &&
      /^(in that case|in such cases?|however|otherwise|note:|if so|only then|these should|this (?:must|should|will|is|can)|it (?:must|should|will|is|can)|for this|alternatively)/i.test(
        trimmedItem
      )
    ) {
      unique[unique.length - 1].text = `${unique[unique.length - 1].text}. ${trimmedItem}`;
      continue;
    }
    const key = trimmedItem.toLowerCase().replace(/\s+/g, " ");
    if (!seen.has(key) && trimmedItem.length >= 3) {
      seen.add(key);
      unique.push({ text: trimmedItem, stage: item.stage });
    }
  }
  return unique.slice(0, 32);
}

export function splitRawDocumentText(raw: string): string[] {
  return splitRawDocumentSegments(raw).map((s) => s.text);
}

function detectAlternatives(rawText: string): string[] | undefined {
  const cleaned = rawText.trim();
  if (!/\b(?:or|either)\b/i.test(cleaned)) return undefined;
  // Avoid false splits on generic prose like "or more" / "or higher" / "or equivalent" / "or less"
  const normalized = cleaned.replace(/^either\s+/i, "");
  const parts = normalized
    .split(/\s*(?:,\s*or\s+|\s+or\s+|\/)\s*/i)
    .map((p) => p.trim().replace(/^[.,;:]+|[.,;:]+$/g, ""))
    .filter((p) => p.length >= 3 && !/^(more|less|above|below|higher|lower|equivalent|later|before|after|any|other|both)$/i.test(p));
  if (parts.length >= 2 && parts.length <= 5) {
    const docMatches = parts.filter((p) => classifyDocument(p).key !== "other" || /\b(id|card|certificate|proof|passbook|cheque|letter|bill|licence|license|passport|aadhaar|pan|voter|ration)\b/i.test(p));
    if (docMatches.length >= 2) return parts;
  }
  return undefined;
}

function countDocKeywordsInSegment(rawText: string): number {
  const hits = rawText.match(
    /\b(aadhaar|aadhar|pan card|bank passbook|income certificate|caste certificate|disability certificate|domicile|ration card|birth certificate|marksheet|bonafide|e-?mail|photograph|affidavit|land record|death certificate|marriage certificate|voter id|udyam|gst|endorsement|acceptance letter)\b/gi
  );
  if (!hits) return 0;
  return new Set(hits.map((h) => h.toLowerCase())).size;
}

/**
 * Extracts explicit validity / format / deadline cues from a raw document line without inventing anything.
 */
function extractValidityOrFormat(rawText: string): string | undefined {
  const cues: string[] = [];
  if (/\bcurrent\s*(financial\s*)?year\b/i.test(rawText)) {
    cues.push("Current year certificate mentioned in official record");
  }
  const monthsMatch = rawText.match(/\b(within\s+\d+\s+months?|last\s+\d+\s+months?|valid for\s+\d+\s+(?:months?|years?))\b/i);
  if (monthsMatch) cues.push(monthsMatch[1]);
  const stampMatch = rawText.match(/\bstamp paper(?:\s+(?:worth|of)\s*[^\.,;)]+)?/i);
  if (stampMatch) cues.push(stampMatch[0]);
  if (/\bcertified copy\b/i.test(rawText)) cues.push("Certified copy required");
  if (/\bself[\s-]*attested\b/i.test(rawText)) cues.push("Self-attested copy");
  if (/\bphotocopy\b/i.test(rawText)) cues.push("Photocopy accepted/requested");
  if (/\boriginal\b/i.test(rawText)) cues.push("Original may be needed for verification");
  if (/\bnotarized|notary\b/i.test(rawText)) cues.push("Notarized copy mentioned");
  if (/\bannexure[\s-]*[ivx0-9a-z]+/i.test(rawText)) {
    const m = rawText.match(/\bannexure[\s-]*[ivx0-9a-z]+/i);
    if (m) cues.push(`Prescribed format: ${m[0]}`);
  }
  if (/\bpdf|jpe?g|png\b/i.test(rawText)) {
    const m = rawText.match(/\b(?:pdf|jpe?g|png)(?:\s*,\s*(?:pdf|jpe?g|png))*\b/i);
    if (m) cues.push(`Format: ${m[0].toUpperCase()}`);
  }
  return cues.length > 0 ? Array.from(new Set(cues)).join(" · ") : undefined;
}

function detectRequirementLevel(rawText: string): {
  level: DocumentRequirementLevel;
  conditionNote?: string;
} {
  const lower = rawText.toLowerCase();

  // Catch vague catch-alls that cannot be treated as fixed mandatory documents
  if (
    /^any other document/i.test(rawText.trim()) ||
    /^other documents? (as|that|if)/i.test(rawText.trim()) ||
    /requested by the (bank|office|authority|department)/i.test(lower) ||
    /may be required/i.test(lower) ||
    /as prescribed by/i.test(lower)
  ) {
    return {
      level: "needs_verification",
      conditionNote: "Exact requirement depends on the concerned office or portal — verify on the official link before applying.",
    };
  }

  // Catch explicit optional phrasing
  if (/\b(optional|desirable|preferable|if available|not mandatory)\b/i.test(lower)) {
    return {
      level: "optional",
      conditionNote: "Marked optional or conditional in the official scheme description.",
    };
  }

  // Catch explicit conditional phrasing
  const condMatch =
    /\b(wherever required|where required|if applicable|wherever applicable|where applicable|as applicable|if any|in case of|in case\b|for (?:orphan|sc\/st|sc|st|obc|minority|ews|lig|mig|bpl|migrant|disabled|widow|female|girl|married|students?|wards?|candidates? whose))\b/i.test(
      lower
    ) ||
    /\bif the applicant\b/i.test(lower) ||
    /\bif one parent\b/i.test(lower) ||
    /\bif required\b/i.test(lower);

  if (condMatch) {
    return {
      level: "conditional",
      conditionNote: /\bwherever required\b|\bwhere required\b/i.test(lower)
        ? "Required wherever applicable (conditional) — verify whether this applies to your category or profile."
        : "Applies only if your situation matches the stated condition in the official record.",
    };
  }

  return { level: "mandatory" };
}

/**
 * Tailors document relevance & suggested initial status based strictly on consented profile fields.
 * Never fabricates requirements or hides officially listed documents.
 */
function applyProfileContext(
  rawText: string,
  meta: CanonicalDocMetadata,
  baseLevel: DocumentRequirementLevel,
  profile?: CitizenProfile
): {
  level: DocumentRequirementLevel;
  relevanceNote?: string;
  suggestedStatus: DocumentStatus;
  profileMatched: boolean;
} {
  let level = baseLevel;
  let relevanceNote: string | undefined;
  let suggestedStatus: DocumentStatus = level === "needs_verification" ? "needs_verification" : "pending";
  let profileMatched = false;

  if (!profile || Object.keys(profile).length === 0) {
    return { level, relevanceNote, suggestedStatus, profileMatched };
  }

  const lower = rawText.toLowerCase();
  const userState = typeof profile.state === "string" ? profile.state.trim() : "";

  // Special real rule found in schemes.json (e.g., PMUY: "Aadhaar (not mandatory for Assam and Meghalaya)")
  if (
    meta.key === "aadhaar" &&
    userState &&
    /not mandatory for\s+([^).]+)/i.test(rawText)
  ) {
    const exemptMatch = rawText.match(/not mandatory for\s+([^).]+)/i);
    if (exemptMatch && exemptMatch[1].toLowerCase().includes(userState.toLowerCase())) {
      level = "optional";
      relevanceNote = `Based on your state (${userState}), the official record notes Aadhaar is not mandatory here — confirm alternative ID options on the portal.`;
      profileMatched = true;
    }
  }

  // Caste / category certificate personalization
  if (meta.key === "caste_cert" && profile.social_category && profile.social_category !== "prefer_not_to_say") {
    const cat = profile.social_category.toUpperCase();
    if (profile.social_category === "general" && !/\bews\b/i.test(lower)) {
      if (level === "conditional" || /applicable|sc\/st|obc|ews|minority/i.test(lower)) {
        relevanceNote = `Your profile lists General category. You may mark this Not Applicable if the scheme requires it only for SC/ST/OBC/EWS applicants — confirm on the official portal.`;
        profileMatched = true;
      }
    } else if (["sc", "st", "obc", "ews"].includes(profile.social_category)) {
      relevanceNote = `Relevant for your profile (${cat} category) — check if the scheme requires a State or Central format certificate.`;
      profileMatched = true;
    }
  }

  // Disability certificate personalization
  if (meta.key === "disability_cert" && profile.disability_status && profile.disability_status !== "prefer_not_to_say") {
    if (profile.disability_status === "no") {
      if (level === "conditional" || level === "optional" || /applicable|if\b/i.test(lower)) {
        relevanceNote = "Your profile indicates no disability status, so this conditional certificate may not apply to you.";
        profileMatched = true;
      }
    } else if (profile.disability_status === "yes") {
      const pct = typeof profile.disability_percentage === "number" ? ` (${profile.disability_percentage}%)` : "";
      relevanceNote = `Applicable based on your profile disability status${pct}. Verify minimum percentage criteria on the official portal.`;
      profileMatched = true;
    }
  }

  // Income certificate personalization
  if (meta.key === "income_cert" && typeof profile.annual_income === "number") {
    const formattedIncome = `₹${profile.annual_income.toLocaleString("en-IN")}`;
    relevanceNote = `Your profile records annual family income of ${formattedIncome}. Keep this certificate ready to verify income eligibility.`;
    profileMatched = true;
  }

  // Residence / Domicile personalization
  if (meta.key === "domicile_cert" && userState) {
    const resType = profile.residence ? ` (${profile.residence})` : "";
    relevanceNote = `Helps confirm your ${userState}${resType} residency status as noted in the scheme criteria.`;
    profileMatched = true;
  }

  // Land record personalization
  if (meta.key === "land_record") {
    if (profile.occupation === "farmer" || profile.owns_cultivable_land === true) {
      relevanceNote = "Directly relevant to your farmer / landholding profile.";
      profileMatched = true;
    } else if (profile.owns_cultivable_land === false && (level === "conditional" || level === "optional")) {
      relevanceNote = "Your profile indicates no cultivable land ownership — verify whether this is required for your application.";
      profileMatched = true;
    }
  }

  // Education / student personalization
  if ((meta.key === "marksheet" || meta.key === "admission_proof" || meta.key === "fee_receipt") && (profile.current_status === "student" || profile.occupation === "student")) {
    const qual = profile.education_qualification ? ` (${profile.education_qualification.replace(/_/g, " ")})` : "";
    relevanceNote = `Relevant to your student profile${qual}. Confirm which academic year documents are requested.`;
    profileMatched = true;
  }

  // Marriage certificate personalization
  if (meta.key === "marriage_cert" && profile.marital_status && profile.marital_status !== "prefer_not_to_say") {
    if (profile.marital_status === "single" && (level === "conditional" || level === "optional")) {
      relevanceNote = "Your profile lists Single — verify whether a marriage certificate is only for married applicants.";
      profileMatched = true;
    } else if (profile.marital_status === "married") {
      relevanceNote = "Relevant to your profile marital status (Married).";
      profileMatched = true;
    }
  }

  return { level, relevanceNote, suggestedStatus, profileMatched };
}

function buildSanitizedProfileSummary(profile?: CitizenProfile): Record<string, string> {
  if (!profile || Object.keys(profile).length === 0) return {};
  const summary: Record<string, string> = {};
  if (typeof profile.age === "number") summary["Age"] = `${profile.age} years`;
  if (profile.state) summary["State / UT"] = profile.state;
  if (profile.district) summary["District"] = profile.district;
  if (profile.residence) summary["Residence"] = profile.residence === "rural" ? "Rural" : "Urban";
  if (typeof profile.annual_income === "number") {
    summary["Annual Family Income"] = `₹${profile.annual_income.toLocaleString("en-IN")}`;
  }
  if (profile.social_category && profile.social_category !== "prefer_not_to_say") {
    summary["Social Category"] = profile.social_category.toUpperCase();
  }
  if (profile.education_qualification) {
    summary["Education"] = profile.education_qualification.replace(/_/g, " ");
  }
  if (profile.current_status) {
    summary["Current Status"] = profile.current_status.replace(/_/g, " ");
  }
  if (profile.occupation) {
    summary["Occupation"] = profile.occupation.replace(/_/g, " ");
  }
  if (profile.disability_status === "yes") {
    summary["Disability Status"] = typeof profile.disability_percentage === "number"
      ? `Yes (${profile.disability_percentage}%)`
      : "Yes";
  } else if (profile.disability_status === "no") {
    summary["Disability Status"] = "No";
  }
  return summary;
}

function buildCleanLabel(rawText: string, meta: CanonicalDocMetadata): string {
  // Trim trailing punctuation and keep concise display label; retain full raw text in why/explanation
  const cleaned = rawText
    .replace(/\s+/g, " ")
    .replace(/^[:;,.\-\s]+|[:;,.\-\s]+$/g, "")
    .trim();
  if (cleaned.length <= 78) return cleaned;
  if (meta.key !== "other") return meta.label;
  return cleaned.slice(0, 75).trim() + "…";
}

export function generateSchemeChecklist(opts: {
  scheme: SchemeRecord;
  profile?: CitizenProfile;
  useProfile: boolean;
  vaultDocTypes?: Set<string>;
  existingStatuses?: Record<string, DocumentStatus>;
  lang: Lang;
}): SmartChecklistPayload {
  const { scheme, useProfile, vaultDocTypes, existingStatuses } = opts;
  const activeProfile = useProfile ? opts.profile : undefined;
  const rawDocsText = (scheme.documents_full || "").trim();
  const parsedSegments = splitRawDocumentSegments(rawDocsText);
  const extractionWarnings: string[] = [];

  const items: SmartChecklistDocument[] = [];
  const usedIds = new Set<string>();

  if (parsedSegments.length === 0) {
    extractionWarnings.push("No structured document list was found in this scheme's catalogue record. Verify all requirements on the official portal before applying.");
    // NEVER invent mandatory documents when the official scheme record does not specify them
    items.push({
      id: `${scheme.slug}::needs_verification_1`,
      canonical_key: "needs_verification",
      name: "Official Document List Needs Verification",
      official_requirement_text: "The stored scheme record does not specify a complete list of required documents.",
      short_explanation: "No verified document list is currently available in our catalog for this scheme.",
      why_required: "To avoid giving incorrect or invented requirements, we have flagged this item for verification on the official portal.",
      requirement_level: "needs_verification",
      status: existingStatuses?.[`${scheme.slug}::needs_verification_1`] || "needs_verification",
      document_category: "other",
      validity_or_format: undefined,
      issuing_authority: "Check official scheme guidelines",
      where_to_obtain: "Open the official scheme link to review the exact documents list before applying.",
      application_procedure: "Visit the official scheme portal listed below and download the latest guidelines or application checklist.",
      prerequisites: [],
      preparation_tips: ["Do not pay third-party agents for unverified document lists."],
      official_source_url: scheme.source_url,
      official_source_label: "Official Scheme Source",
      doc_official_url: scheme.source_url,
      doc_official_label: "Official Scheme Portal",
      is_verified_metadata: false,
      profile_matched: false,
      in_vault: false,
      icon: "document",
    });
  } else {
    let hasAmbiguousBlob = false;
    parsedSegments.forEach(({ text: segment, stage }, idx) => {
      const meta = classifyDocument(segment);
      const { level: baseLevel, conditionNote } = detectRequirementLevel(segment);
      const validity = extractValidityOrFormat(segment);
      const alternatives = detectAlternatives(segment);
      const profileCtx = applyProfileContext(segment, meta, baseLevel, activeProfile);

      if (segment.length > 200 && countDocKeywordsInSegment(segment) >= 2) {
        hasAmbiguousBlob = true;
      }

      let docId = `${scheme.slug}::${meta.key}_${idx + 1}`;
      while (usedIds.has(docId)) {
        docId += "x";
      }
      usedIds.add(docId);

      // Keep "other" or "needs_verification" clearly distinguished from verified canonical matches
      const whyRequired = profileCtx.relevanceNote
        ? `${meta.why_required_generic} ${profileCtx.relevanceNote}`
        : conditionNote
          ? `${meta.why_required_generic} ${conditionNote}`
          : meta.why_required_generic;

      const vaultType = meta.key === "caste_cert" ? "other" : meta.key === "domicile_cert" ? "residence_cert" : meta.key;
      const inVault = meta.key !== "email_contact" && Boolean(vaultDocTypes?.has(vaultType));

      const savedStatus = existingStatuses?.[docId];
      const finalStatus: DocumentStatus = savedStatus || profileCtx.suggestedStatus;

      items.push({
        id: docId,
        canonical_key: meta.key,
        name: buildCleanLabel(segment, meta),
        official_requirement_text: segment,
        short_explanation: meta.short_explanation,
        why_required: whyRequired,
        requirement_level: profileCtx.level,
        status: finalStatus,
        document_category: inferDocCategory(meta),
        application_stage: stage,
        condition_applicability: conditionNote,
        alternatives,
        validity_or_format: validity,
        issuing_authority: meta.issuing_authority,
        where_to_obtain: meta.where_to_obtain,
        application_procedure: meta.application_procedure,
        prerequisites: meta.prerequisites,
        preparation_tips: meta.preparation_tips,
        official_source_url: scheme.source_url,
        official_source_label: "Official Scheme Source",
        doc_official_url: meta.official_source_url || scheme.source_url,
        doc_official_label: meta.official_source_label || "Official Scheme Portal",
        is_verified_metadata: meta.is_verified_metadata,
        profile_matched: profileCtx.profileMatched,
        profile_note: profileCtx.relevanceNote,
        in_vault: inVault,
        icon: meta.icon,
      });
    });

    if (hasAmbiguousBlob) {
      extractionWarnings.push("Some source lines contain multiple combined document requirements. Verify each required document on the official portal.");
    }
    if (items.some((i) => i.requirement_level === "needs_verification" || i.canonical_key === "other")) {
      extractionWarnings.push("One or more listed requirements could not be fully verified automatically. Check the official guidelines.");
    }
  }

  const hasUnresolvedRequirements =
    parsedSegments.length === 0 ||
    extractionWarnings.length > 0 ||
    items.some((i) => i.requirement_level === "needs_verification" || i.status === "needs_verification" || i.canonical_key === "other");

  const listCompleteness: SmartChecklistPayload["list_completeness"] =
    parsedSegments.length === 0
      ? "missing_source"
      : hasUnresolvedRequirements
        ? "partial_unverified"
        : "reviewed";

  return {
    scheme_slug: scheme.slug,
    scheme_title: scheme.title.en,
    ministry: scheme.state_or_ministry || scheme.ministry,
    category: scheme.category,
    is_state_scheme: Boolean(scheme.is_state_scheme),
    state: scheme.state || "All India",
    source_url: scheme.source_url,
    apply_url: scheme.apply_url,
    checked_at: scheme.checked_at,
    important_instructions: scheme.important_instructions || "",
    application_steps: scheme.application_steps || [],
    has_raw_documents: rawDocsText.length > 0,
    documents: items,
    extraction_warnings: extractionWarnings.length > 0 ? extractionWarnings : undefined,
    has_unresolved_requirements: hasUnresolvedRequirements,
    list_completeness: listCompleteness,
    profile_used: Boolean(activeProfile && Object.keys(activeProfile).length > 0),
    profile_summary: buildSanitizedProfileSummary(activeProfile),
    generated_at: new Date().toISOString(),
  };
}

/**
 * Identifies shared canonical documents across 2+ checklists WITHOUT merging items
 * that have differing validity or format conditions.
 */
export function findCommonDocuments(checklists: SmartChecklistPayload[]): CommonDocumentGroup[] {
  if (checklists.length < 2) return [];

  const buckets = new Map<
    string,
    {
      canonical_key: string;
      display_name: string;
      icon: SmartChecklistDocument["icon"];
      entries: {
        scheme_slug: string;
        scheme_title: string;
        doc_id: string;
        doc_name: string;
        requirement_level: DocumentRequirementLevel;
        validity_or_format?: string;
        official_requirement_text: string;
      }[];
    }
  >();

  for (const checklist of checklists) {
    const seenInScheme = new Set<string>();
    for (const doc of checklist.documents) {
      if (doc.canonical_key === "other" || doc.canonical_key === "needs_verification") continue;
      if (seenInScheme.has(doc.canonical_key)) continue;
      seenInScheme.add(doc.canonical_key);

      const meta = CANONICAL_DOCS.find((d) => d.key === doc.canonical_key);
      const bucket = buckets.get(doc.canonical_key) || {
        canonical_key: doc.canonical_key,
        display_name: meta?.label || doc.name,
        icon: doc.icon,
        entries: [],
      };
      bucket.entries.push({
        scheme_slug: checklist.scheme_slug,
        scheme_title: checklist.scheme_title,
        doc_id: doc.id,
        doc_name: doc.name,
        requirement_level: doc.requirement_level,
        validity_or_format: doc.validity_or_format,
        official_requirement_text: doc.official_requirement_text,
      });
      buckets.set(doc.canonical_key, bucket);
    }
  }

  const groups: CommonDocumentGroup[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.entries.length < 2) continue;
    const validities = new Set(
      bucket.entries.map((e) => (e.validity_or_format || "").trim().toLowerCase())
    );
    const hasDifferentConditions = validities.size > 1;
    groups.push({
      canonical_key: bucket.canonical_key,
      display_name: bucket.display_name,
      icon: bucket.icon,
      scheme_count: bucket.entries.length,
      has_different_conditions: hasDifferentConditions,
      condition_warning: hasDifferentConditions
        ? "Validity or format requirements differ across these schemes — keep each scheme's specific condition verified separately."
        : undefined,
      entries: bucket.entries,
    });
  }

  return groups.sort((a, b) => b.scheme_count - a.scheme_count || a.display_name.localeCompare(b.display_name));
}
