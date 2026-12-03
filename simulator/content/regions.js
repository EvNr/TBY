// regions.js: the markets a candidate can be trained for.
//
// Each candidate has a region, chosen when access is granted:
// - SA: Saudi Arabia.
// - GENERAL: the United Arab Emirates. Used for every candidate outside Saudi Arabia (for example
//   in Egypt or the UAE). A General candidate never sees anything Saudi: not in the Knowledge Hub,
//   the tickets, the customer's account, the customers' words or the grading.
//
// The profile below holds what is fixed for a market: country, currency, phone and ID formats,
// cards, time zone, dialect and people. Fees, day counts and SLAs live in training-config.js
// (trainingFor). All people, numbers and IDs are fictional.

export const REGION_KEYS = ['SA', 'GENERAL'];

// Anything that is not exactly GENERAL is Saudi, so tickets and candidates from before regions
// existed stay Saudi.
export const normRegion = (r) => (String(r ?? '').toUpperCase() === 'GENERAL' ? 'GENERAL' : 'SA');

export const REGIONS = {
  SA: {
    key: 'SA',
    label: 'Saudi Arabia',
    country: 'Saudi Arabia',
    countryAr: 'المملكة العربية السعودية',
    code: 'SA',
    iso3: 'SAU',
    currency: 'SAR',
    currencyAr: 'ريال',
    tz: 'Asia/Riyadh',
    tzLabel: 'Riyadh time',
    // +966 50 000 xxxx
    phonePrefix: '+96650000',
    phoneLabel: 'Saudi mobile number',
    phoneLabelAr: 'رقم جوال سعودي',
    idName: 'National ID or Iqama',
    idNameAr: 'الهوية الوطنية أو الإقامة',
    idShort: 'National ID',
    idShortAr: 'الهوية الوطنية',
    idMask: (n3) => `1XXXXXX${n3}`,
    // How a new customer's ID is checked at sign-up.
    idVerify: 'Nafath',
    idVerifyAr: 'نفاذ',
    // The check that the phone number is registered to the customer's ID. None in some markets.
    phoneIdCheck: 'Tahaquq',
    regulator: 'the Saudi Central Bank (SAMA)',
    regulatorAr: 'البنك المركزي السعودي (ساما)',
    bureau: 'the credit bureau',
    cards: {
      primary: { brand: 'mada', last4: '8921', expires: '10/29' },
      secondary: { brand: 'Visa', last4: '4412', expires: '03/28' },
    },
    acceptedCards: 'Visa, Mastercard, mada and Apple Pay',
    acceptedCardsAr: 'فيزا وماستركارد ومدى وApple Pay',
    ibanPrefix: 'SA00 TRNG',
    // The app tab where customers pay and extend their installments.
    appPayTab: 'Payments',
    appPayTabAr: 'المدفوعات',
    // Arabic-speaking customers write in this dialect unless their persona says otherwise.
    dialectEn: 'Saudi Arabic dialect',
    personas: [
      { first: 'Layan', middle: 'Khalid', last: 'Alharbi', g: 'Female', arFirst: 'ليان', arLast: 'الحربي', nat: 'SAU' },
      { first: 'Turki', middle: 'Saad', last: 'Alotaibi', g: 'Male', arFirst: 'تركي', arLast: 'العتيبي', nat: 'SAU' },
      { first: 'Reem', middle: 'Fahad', last: 'Alqahtani', g: 'Female', arFirst: 'ريم', arLast: 'القحطاني', nat: 'SAU' },
      { first: 'Majed', middle: 'Nasser', last: 'Alghamdi', g: 'Male', arFirst: 'ماجد', arLast: 'الغامدي', nat: 'SAU' },
      { first: 'Hessa', middle: 'Omar', last: 'Alshehri', g: 'Female', arFirst: 'حصة', arLast: 'الشهري', nat: 'SAU' },
      { first: 'Bandar', middle: 'Ali', last: 'Aldosari', g: 'Male', arFirst: 'بندر', arLast: 'الدوسري', nat: 'SAU' },
      { first: 'Jawaher', middle: 'Saleh', last: 'Alzahrani', g: 'Female', arFirst: 'جواهر', arLast: 'الزهراني', nat: 'SAU' },
      { first: 'Rakan', middle: 'Abdullah', last: 'Almutairi', g: 'Male', arFirst: 'راكان', arLast: 'المطيري', nat: 'SAU' },
      { first: 'Shahad', middle: 'Yousef', last: 'Alanazi', g: 'Female', arFirst: 'شهد', arLast: 'العنزي', nat: 'SAU' },
      { first: 'Waleed', middle: 'Hamad', last: 'Alsubaie', g: 'Male', arFirst: 'وليد', arLast: 'السبيعي', nat: 'SAU' },
    ],
  },

  GENERAL: {
    key: 'GENERAL',
    label: 'General (UAE)',
    country: 'United Arab Emirates',
    countryAr: 'الإمارات العربية المتحدة',
    code: 'AE',
    iso3: 'ARE',
    currency: 'AED',
    currencyAr: 'درهم',
    tz: 'Asia/Dubai',
    tzLabel: 'UAE time',
    // +971 50 000 xxxx
    phonePrefix: '+97150000',
    phoneLabel: 'UAE mobile number',
    phoneLabelAr: 'رقم جوال إماراتي',
    idName: 'Emirates ID',
    idNameAr: 'الهوية الإماراتية',
    idShort: 'Emirates ID',
    idShortAr: 'الهوية الإماراتية',
    idMask: (n3) => `784-XXXX-XXXX${n3}-X`,
    idVerify: 'Emirates ID verification in the app',
    idVerifyAr: 'التحقق من الهوية الإماراتية في التطبيق',
    phoneIdCheck: null,
    regulator: 'the Central Bank of the UAE (CBUAE)',
    regulatorAr: 'مصرف الإمارات العربية المتحدة المركزي',
    bureau: 'the credit bureau',
    cards: {
      primary: { brand: 'Mastercard', last4: '8921', expires: '10/29' },
      secondary: { brand: 'Visa', last4: '4412', expires: '03/28' },
    },
    acceptedCards: 'Visa, Mastercard, Apple Pay and Google Pay',
    acceptedCardsAr: 'فيزا وماستركارد وApple Pay وGoogle Pay',
    ibanPrefix: 'AE00 TRNG',
    appPayTab: 'Money',
    appPayTabAr: 'الأموال',
    dialectEn: 'Emirati Arabic dialect',
    // Customers in the UAE: Emiratis and residents of other nationalities. langs: the languages the
    // person writes in (Arabic customers need an Arabic name). dialectEn: their own Arabic dialect.
    personas: [
      { first: 'Mariam', middle: 'Saeed', last: 'Alketbi', g: 'Female', arFirst: 'مريم', arLast: 'الكتبي', nat: 'ARE' },
      { first: 'Hamdan', middle: 'Rashid', last: 'Almazrouei', g: 'Male', arFirst: 'حمدان', arLast: 'المزروعي', nat: 'ARE' },
      { first: 'Shamma', middle: 'Ali', last: 'Alshamsi', g: 'Female', arFirst: 'شما', arLast: 'الشامسي', nat: 'ARE' },
      { first: 'Saif', middle: 'Obaid', last: 'Alnuaimi', g: 'Male', arFirst: 'سيف', arLast: 'النعيمي', nat: 'ARE' },
      { first: 'Alya', middle: 'Juma', last: 'Aldhaheri', g: 'Female', arFirst: 'علياء', arLast: 'الظاهري', nat: 'ARE' },
      { first: 'Khalifa', middle: 'Ahmed', last: 'Alblooshi', g: 'Male', arFirst: 'خليفة', arLast: 'البلوشي', nat: 'ARE' },
      { first: 'Nour', middle: 'Hassan', last: 'Elsayed', g: 'Female', arFirst: 'نور', arLast: 'السيد', nat: 'EGY', dialectEn: 'Egyptian Arabic dialect' },
      { first: 'Omar', middle: 'Khaled', last: 'Haddad', g: 'Male', arFirst: 'عمر', arLast: 'حداد', nat: 'JOR', dialectEn: 'Jordanian Arabic dialect' },
      { first: 'Lina', middle: 'Fadi', last: 'Khoury', g: 'Female', arFirst: 'لينا', arLast: 'خوري', nat: 'LBN', dialectEn: 'Lebanese Arabic dialect' },
      { first: 'Priya', middle: 'Anand', last: 'Nair', g: 'Female', nat: 'IND', langs: ['en'] },
      { first: 'Daniel', middle: 'James', last: 'Carter', g: 'Male', nat: 'GBR', langs: ['en'] },
      { first: 'Maria', middle: 'Cruz', last: 'Santos', g: 'Female', nat: 'PHL', langs: ['en'] },
    ],
  },
};

export const regionOf = (r) => REGIONS[normRegion(r)];

// A whole Arabic word, so a Saudi place name does not match inside an ordinary word (الرياض in
// الرياضة, sports).
const arWord = (w) => new RegExp(`(?<![\\u0600-\\u06FF])${w}(?![\\u0600-\\u06FF])`);

// Words that must never reach a General (UAE) candidate, in any language. Checked by the tests on
// everything a General candidate can see or hear: the Knowledge Hub, accounts, customer prompts,
// grading prompts and the screens.
export const FORBIDDEN_FOR_GENERAL = [
  /\bSAR\b/, /\bSaudi/i, /\bKSA\b/, /\bRiyadh\b/i, /\bJeddah\b/i, /\bDammam\b/i, /\bMecca\b|\bMakkah\b/i, /\bSAMA\b/, /\bSIMAH\b/i,
  /\bNafath\b/i, /\bTahaquq\b/i, /\bAbsher\b/i, /\bIqama\b/i, /\bNational ID\b/i, /\bmada\b/i, /\bTawakkalna\b/i, /Citizen'?s Account/i,
  /\+966/, /\bSA00\b/, /Murabaha/i, /Split in 3/i,
  /السعودي/, arWord('ريال'), arWord('ريالات'), arWord('الرياض'), arWord('جدة'), arWord('ساما'), arWord('نفاذ'), arWord('توكلنا'),
  arWord('أبشر'), /الهوية الوطنية/, /بطاقات? مدى/, /\(مدى\)/, /حساب المواطن/, arWord('مرابحة'), arWord('سمة'),
];

// Words that must never reach a Saudi candidate.
export const FORBIDDEN_FOR_SA = [
  /\bAED\b/, /\bUAE\b/, /\bEmirat/i, /\bDubai\b/i, /\bAbu Dhabi\b/i, /CBUAE/, /\+971/, /\bAE00\b/,
  /الإمارات/, arWord('درهم'), arWord('دراهم'), arWord('دبي'), arWord('أبوظبي'),
];
