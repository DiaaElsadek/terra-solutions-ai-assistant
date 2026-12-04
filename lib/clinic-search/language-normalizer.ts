/**
 * Bilingual Query & FAQ Normalization for Clinic Knowledge Search.
 *
 * Supports:
 * - Modern Standard Arabic & Egyptian colloquial Arabic
 * - English & Arabic-English mixed queries
 * - Arabizi transliterations & phonetic variants
 * - Common medical/aesthetic typos, spelling variations, singular/plural forms
 */

import {
  detectLanguage,
  normalizeText,
  stripArabicPrefix,
  type QueryLanguage,
} from "@/lib/knowledge/normalize";
import {
  arabicPhoneticSkeleton,
  findControlledTypoMatch,
} from "@/lib/knowledge/transliteration";
import type { ClinicAnswerLanguage } from "@/types/clinic-search";

/** Stop words excluded from content matching while preserving domain concepts. */
const CLINIC_SEARCH_STOP_WORDS = new Set(
  [
    // English framing
    "is", "are", "was", "were", "be", "been", "do", "does", "did", "can", "could",
    "would", "should", "will", "have", "has", "had", "i", "we", "you", "they",
    "she", "he", "it", "the", "a", "an", "and", "or", "for", "to", "of", "in",
    "on", "at", "with", "from", "by", "as", "that", "this", "these", "those",
    "what", "which", "who", "when", "where", "how", "why", "there", "here",
    "available", "availability", "offer", "offers", "provide", "have", "get",
    "clinic", "clinics", "patient", "patients", "person", "woman", "someone",
    "please", "tell", "know", "ask", "asking", "want", "need", "about", "any",
    "treatment", "treatments", "session", "sessions", "procedure", "procedures",
    "service", "services", "price", "prices", "pricing", "cost", "much", "many",
    "possible", "allowed", "okay", "ok", "fine", "safe", "time", "long", "take",
    "exact", "brand", "name", "type", "kind", "used", "use", "using", "after",
    "while", "taking", "during", "only", "just", "put", "apply", "first", "one",
    // Arabic MSA & Egyptian framing
    "هل", "ما", "ماذا", "وما", "كم", "بكام", "بكم", "كام", "متى", "امتى", "اين", "فين",
    "كيف", "ازاي", "لماذا", "ليه", "ايه", "اي", "أي", "من", "في", "على", "عن",
    "الى", "إلى", "مع", "او", "أو", "و", "ثم", "ان", "أن", "إن", "لا", "مش",
    "نعم", "هو", "هي", "هم", "انا", "احنا", "انت", "حضرتك", "العيادة", "عيادة",
    "عيادات", "عندكم", "عندنا", "عندها", "عنده", "موجود", "موجودة", "متاح", "متاحة",
    "متوفر", "متوفرة", "يوجد", "توجد", "تتوفر", "يتوفر", "يستوي", "يصير",
    "ينفع", "تنفع", "ممكن", "عادي", "كويس", "لو", "سمحت", "محتاج", "محتاجة",
    "عايز", "عايزة", "عاوز", "عاوزة", "حابه", "حابة", "اعرف", "بتسأل", "بيسأل",
    "بسالكم", "بسأل", "بتقول", "جلسة", "جلسات", "اجراء", "إجراء", "خدمة", "خدمات",
    "سعر", "سعره", "سعرها", "اسعار", "تكلفة", "البيشنت", "المريضة", "المريض",
    "شخص", "واحدة", "واحده", "تقدر", "يقدر", "اخد", "تاخد", "تأخذ", "بتاخد",
    "عاملة", "عامل", "مسويه", "حاجزه", "استخدام", "استخدم", "بعد", "قبل", "اثناء",
    "خلال", "فترة", "مدة", "وقت", "قد", "اللي", "التي", "الذي", "هذا", "هذه", "دي",
    "ده", "هاذي", "ال", "فيها", "منه", "منها", "عليها", "عليه", "لها", "له", "بس",
    // Arabizi framing
    "3andkom", "3andoko", "3ndkom", "3ndoko", "andokom", "andkom", "fee", "fih",
    "hal", "momken", "momkn", "bkam", "bekam", "kam", "yenfa3", "yenfa", "ynfa3",
    "ynfa", "bta3", "bt3", "ma3a", "ma3", "ba3d", "b3d", "abl", "aw", "fi",
    "fe", "el", "ll", "lel", "lal", "ya", "law", "sama7t", "3ayez", "3ayza",
  ].map((w) => normalizeText(w))
);

/** Arabizi token replacements -> English/Arabic domain tokens. */
const ARABIZI_MAP: Record<string, string[]> = {
  feeshial: ["facial", "فيشل"],
  feeshal: ["facial", "فيشل"],
  fishyal: ["facial", "فيشل"],
  fishal: ["facial", "فيشل"],
  feshial: ["facial", "فيشل"],
  feshal: ["facial", "فيشل"],
  bikiny: ["bikini", "بيكيني"],
  bekini: ["bikini", "بيكيني"],
  bikinii: ["bikini", "بيكيني"],
  botoks: ["botox", "بوتوكس"],
  botoxx: ["botox", "بوتوكس"],
  filer: ["filler", "فيلر"],
  felar: ["filler", "فيلر"],
  filar: ["filler", "فيلر"],
  dirmapen: ["dermapen", "ديرمابن"],
  dermapin: ["dermapen", "ديرمابن"],
  hidrafacial: ["hydrafacial", "هايدرافيشل"],
  hydrafecial: ["hydrafacial", "هايدرافيشل"],
  rocatan: ["roaccutane", "ريكوتان"],
  rikotan: ["roaccutane", "ريكوتان"],
  rocutane: ["roaccutane", "ريكوتان"],
  roactan: ["roaccutane", "ريكوتان"],
  rokatan: ["roaccutane", "ريكوتان"],
  morfius: ["morpheus8", "مورفيس"],
  morpheous: ["morpheus8", "مورفيس"],
  andolift: ["endolift", "اندوليفت"],
  endo: ["endolift", "اندوليفت"],
  profilo: ["profhilo", "بروفايلو"],
  brofilo: ["profhilo", "بروفايلو"],
  jovederm: ["juvederm", "جوفيديرم"],
  juviderm: ["juvederm", "جوفيديرم"],
  stylaj: ["stylage", "ستيلاج"],
  harmonica: ["harmonyca", "هارمونيكا"],
  rejunar: ["rejuran", "ريجوران"],
  alencia: ["ellanse", "الينسيا"],
  ellance: ["ellanse", "الينسيا"],
  anyoval: ["neauvia", "انيوفال"],
  anioval: ["neauvia", "انيوفال"],
  pooster: ["booster", "بوستر"],
  lib: ["lip", "شفايف"],
  shafaif: ["lips", "شفايف"],
  shafayef: ["lips", "شفايف"],
  ta3aroq: ["sweating", "hyperhidrosis", "تعرق"],
  ta3arok: ["sweating", "hyperhidrosis", "تعرق"],
  "3ara2": ["sweating", "تعرق"],
  taqshir: ["peeling", "تقشير"],
  tash2eer: ["peeling", "تقشير"],
  ta2sheer: ["peeling", "تقشير"],
  tazweeb: ["dissolving", "تذويب"],
  tazwib: ["dissolving", "تذويب"],
  namash: ["freckles", "نمش"],
  namsh: ["freckles", "نمش"],
  wa7ma: ["hemangioma", "وحمة"],
  wahma: ["hemangioma", "وحمة"],
  akretin: ["tretinoin", "acretin", "اكرتين"],
  akritin: ["tretinoin", "acretin", "اكرتين"],
  lefa: ["loofah", "ليفة"],
  lifa: ["loofah", "ليفة"],
  maghrabi: ["moroccan", "مغربية"],
  maghraby: ["moroccan", "مغربية"],
  rada3a: ["breastfeeding", "رضاعة"],
  rda3a: ["breastfeeding", "رضاعة"],
  welada: ["postpartum", "ولادة"],
  qaisary: ["c_section", "قيصرية"],
  kaisary: ["c_section", "قيصرية"],
  ghoda: ["thyroid", "غدة"],
  ghodda: ["thyroid", "غدة"],
  dara2eya: ["thyroid", "درقية"],
  milya: ["milia", "ميليا"],
  birsing: ["piercing", "بيرسينج"],
  persing: ["piercing", "بيرسينج"],
  lemfawy: ["lymphatic", "ليمفاوي"],
  limfawy: ["lymphatic", "ليمفاوي"],
  mesag: ["massage", "مساج"],
  masag: ["massage", "مساج"],
  softlight: ["soft_light", "سوفت_لايت"],
  kompomat: ["compomat", "كومبومات"],
  deca: ["deka", "ديكا"],
  candella: ["candela", "كانديلا"],
  arolaz: ["aerolase", "ارولاز"],
  erolase: ["aerolase", "ارولاز"],
  glotasium: ["glutathione", "جلوتاثيون"],
  glutathion: ["glutathione", "جلوتاثيون"],
  fakhden: ["inner_thighs", "فخذين"],
  fakhzin: ["inner_thighs", "فخذين"],
  mo2akhara: ["buttocks", "مؤخرة"],
  mokhara: ["buttocks", "مؤخرة"],
  "7asaseya": ["allergy", "حساسية"],
  hasaseya: ["allergy", "حساسية"],
  disport: ["dysport", "ديسبورت"],
  jalopro: ["jalupro", "جالبرو"],
  jalobro: ["jalupro", "جالبرو"],
  folite: ["volite", "فولايت"],
  washm: ["tattoo", "وشم"],
  tatoo: ["tattoo", "تاتو"],
  vains: ["veins", "شعيرات"],
  microneddeling: ["microneedling", "مايكرونيدلينج"],
  momy: ["mommy", "مامي"],
  badeel: ["alternative", "بديل"],
  badil: ["alternative", "بديل"],
  mkyaj: ["makeup", "مكياج"],
  mekyaj: ["makeup", "مكياج"],
};

/**
 * Canonical concept synonym clusters covering every procedure, brand, device,
 * body area, medication, and clinical scenario in the Well Touch FAQ KB
 * (and general aesthetic clinic terminology).
 */
export interface ConceptCluster {
  id: string;
  kind: "treatment" | "body_area" | "condition" | "intent";
  terms: string[];
}

export const CLINIC_CONCEPT_CLUSTERS: readonly ConceptCluster[] = [
  // Treatments / Procedures / Devices / Brands
  {
    id: "facial",
    kind: "treatment",
    terms: [
      "facial", "facials", "فيشل", "فيشال", "فيشيال", "فيشيل", "فيشيول", "فشيال",
      "فيشلز", "تنظيف بشره", "تنظيف البشره", "facail", "faciel", "faical",
    ],
  },
  {
    id: "hydrafacial",
    kind: "treatment",
    terms: [
      "hydrafacial", "hydra facial", "هايدرافيشل", "هيدرافيشل", "هايدرافيشال",
      "هيدرافيشال", "هايدرا فيشل", "هيدرا فيشل", "medical facial", "ميديكال فيشل",
    ],
  },
  {
    id: "organic_facial",
    kind: "treatment",
    terms: ["organic facial", "organic", "اورجانيك فيشل", "اورجانيك", "عضوي"],
  },
  {
    id: "mommy_facial",
    kind: "treatment",
    terms: ["mommy facial", "mommy", "مامي فيشل", "مامى فيشل", "مامي"],
  },
  {
    id: "back_facial",
    kind: "treatment",
    terms: ["back facial", "فيشل الظهر", "فيشل ضهر", "فيشل للظهر"],
  },
  {
    id: "dermapen",
    kind: "treatment",
    terms: [
      "dermapen", "derma pen", "ديرمابن", "ديرمابين", "ديرما بن",
      "microneedling", "مايكرونيدلينج", "ميكرونيدلينج", "ميكرونيدلنج", "microneddeling",
    ],
  },
  {
    id: "rf_microneedling",
    kind: "treatment",
    terms: [
      "rf microneedling", "rf microneddeling", "ار اف مايكرونيدلينج",
      "راديو فريكونسي مايكرونيدلينج",
    ],
  },
  {
    id: "rf",
    kind: "treatment",
    terms: ["rf", "compomat", "كومبومات", "راديو فريكونسي", "radiofrequency", "تردد حراري"],
  },
  {
    id: "xerf",
    kind: "treatment",
    terms: ["xerf", "زيرف", "اكزيرف"],
  },
  {
    id: "peeling",
    kind: "treatment",
    terms: ["peeling", "peel", "peels", "تقشير", "تاشير", "chemical peel", "تقشير كيميائي"],
  },
  {
    id: "carbon_laser",
    kind: "treatment",
    terms: ["carbon laser", "carbon", "كربون ليزر", "ليزر كربوني", "كربوني"],
  },
  {
    id: "lip_brightening",
    kind: "treatment",
    terms: ["lip brightening", "lip lightening", "توريد الشفايف", "توريد شفايف", "توريد", "شفايف"],
  },
  {
    id: "filler",
    kind: "treatment",
    terms: ["filler", "fillers", "فيلر", "فلر", "فيلار", "dermal filler"],
  },
  {
    id: "juvederm",
    kind: "treatment",
    terms: ["juvederm", "juviderm", "جوفيدرم", "جوفيديرم", "جوفدرم"],
  },
  {
    id: "volite",
    kind: "treatment",
    terms: ["volite", "فولايت", "فوليت"],
  },
  {
    id: "y_bello",
    kind: "treatment",
    terms: ["y bello", "ybello", "واي بيللو", "واي بيلو", "korean filler", "فيلر كوري"],
  },
  {
    id: "contour",
    kind: "treatment",
    terms: ["contour", "contouring", "كونتور", "كونتورنج", "كونتور الوجه", "تحديد الوجه"],
  },
  {
    id: "stylage",
    kind: "treatment",
    terms: ["stylage", "ستيلاج", "ستايلاج"],
  },
  {
    id: "dissolving",
    kind: "treatment",
    terms: ["dissolve", "dissolving", "hyaluronidase", "تذويب", "اذابه", "هيالورونيداز"],
  },
  {
    id: "botox",
    kind: "treatment",
    terms: ["botox", "botoks", "botx", "بوتوكس", "بوتكس", "بوتاكس"],
  },
  {
    id: "hyperhidrosis",
    kind: "treatment",
    terms: [
      "hyperhidrosis", "sweat", "sweating", "excessive sweating", "dysport",
      "تعرق", "فرط التعرق", "عرق", "ديسبورت", "بوتوكس التعرق",
    ],
  },
  {
    id: "fractional_laser",
    kind: "treatment",
    terms: ["fractional", "fractional laser", "فراكشنال", "فراكشنال ليزر"],
  },
  {
    id: "laser",
    kind: "treatment",
    terms: ["laser", "lasers", "ليزر", "لازر", "لاسير", "laser hair removal", "ازاله الشعر"],
  },
  {
    id: "deka",
    kind: "treatment",
    terms: ["deka", "syncro", "alexandrite", "moveo", "ديكا", "سينكرو", "اليكساندريت"],
  },
  {
    id: "candela",
    kind: "treatment",
    terms: [
      "candela", "candella", "gentlemax", "gentle max", "gentle pro", "candela plus",
      "كانديلا", "كنديلا", "جنتل ماكس", "كانديلا بلس",
    ],
  },
  {
    id: "aerolase",
    kind: "treatment",
    terms: ["aerolase", "ارولاز", "ايرولاز", "إيرولاز"],
  },
  {
    id: "q_switch",
    kind: "treatment",
    terms: ["q switch", "q-switch", "qswitch", "كيو سويتش", "كيو سوتش"],
  },
  {
    id: "soft_light",
    kind: "treatment",
    terms: ["soft light", "softlight", "سوفت لايت", "تشقير"],
  },
  {
    id: "tattoo_removal",
    kind: "treatment",
    terms: ["tattoo", "tattoo removal", "تاتو", "ازاله التاتو", "وشم", "ازاله الوشم"],
  },
  {
    id: "spider_veins",
    kind: "treatment",
    terms: [
      "spider veins", "spider vains", "vascular", "vascular laser",
      "شعيرات دمويه", "الشعيرات الدمويه", "عروق", "اوعيه دمويه",
    ],
  },
  {
    id: "neauvia",
    kind: "treatment",
    terms: ["neauvia", "anyoval", "انيوفال", "نيوفيا"],
  },
  {
    id: "profhilo",
    kind: "treatment",
    terms: ["profhilo", "ibsa", "بروفايلو", "بروفيلو", "ايبسا"],
  },
  {
    id: "jalupro",
    kind: "treatment",
    terms: ["jalupro", "جالبرو", "جالوبرو"],
  },
  {
    id: "ellanse",
    kind: "treatment",
    terms: ["ellanse", "ellansé", "alencia", "الينسيا", "ايلانسيه", "ايلانسي", "biostimulator"],
  },
  {
    id: "juvelook",
    kind: "treatment",
    terms: ["juvelook", "جوفيلوك", "جوفلوك"],
  },
  {
    id: "harmonyca",
    kind: "treatment",
    terms: ["harmonyca", "harmonica", "هارمونيكا", "هارمونيا"],
  },
  {
    id: "rejuran",
    kind: "treatment",
    terms: ["rejuran", "rejunar", "ريجوران", "روجيران"],
  },
  {
    id: "lip_booster",
    kind: "treatment",
    terms: ["lip booster", "lib pooster", "ameson", "hyal", "ليب بوستر", "اميسون هيال", "اميسون"],
  },
  {
    id: "prf",
    kind: "treatment",
    terms: ["prf", "prp", "بلازما", "platelet"],
  },
  {
    id: "glutathione",
    kind: "treatment",
    terms: ["glutathione", "جلوتاثيون", "جلوتاسيوم"],
  },
  {
    id: "endolift",
    kind: "treatment",
    terms: ["endolift", "اندوليفت", "اندولفت"],
  },
  {
    id: "milia",
    kind: "treatment",
    terms: ["milia", "ميليا", "حبوب الميليا"],
  },
  {
    id: "hemangioma",
    kind: "treatment",
    terms: ["hemangioma", "birthmark", "وحمه", "وحمه دمويه"],
  },
  {
    id: "dexa",
    kind: "treatment",
    terms: ["dexa", "dexamethasone", "chlorohistol", "ديكسا", "كلوروهيستول", "حساسيه", "allergy"],
  },
  {
    id: "lymphatic_massage",
    kind: "treatment",
    terms: ["lymphatic", "massage", "مساج", "ليمفاوي", "لمفاوي"],
  },
  {
    id: "iv_led",
    kind: "treatment",
    terms: ["iv led", "led", "ليد", "وريدي", "وريديه", "intravenous"],
  },
  {
    id: "tretinoin",
    kind: "treatment",
    terms: ["tretinoin", "acretin", "اكرتين", "تريتينوين", "0.025"],
  },
  {
    id: "brightening",
    kind: "treatment",
    terms: ["brightening", "vitamin c", "peptides", "amino acids", "تفتيح", "فيتامين سي", "ببتيدات", "احماض امينيه"],
  },
  {
    id: "trichoscopy",
    kind: "treatment",
    terms: ["trichoscopy", "ترايكوسكوبي", "فحص الشعر", "فروه الشعر", "فروه الراس", "scalp"],
  },
  {
    id: "belly_piercing",
    kind: "treatment",
    terms: ["piercing", "belly", "belly button", "بيرسينج", "بيلي بيرسينج", "تخريم السره", "سره"],
  },
  {
    id: "freckles",
    kind: "treatment",
    terms: ["freckles", "freckle", "نمش", "النمش"],
  },
  {
    id: "factor_5",
    kind: "treatment",
    terms: ["factor 5", "factor five", "فاكتور فايف", "فاكتور 5"],
  },
  {
    id: "morpheus8",
    kind: "treatment",
    terms: ["morpheus8", "morpheus", "مورفيس", "مورفيوس"],
  },
  {
    id: "skin_booster",
    kind: "treatment",
    terms: ["skin booster", "booster", "سكين بوستر", "سكن بوستر", "نضاره", "نضارة"],
  },

  // Body Areas
  {
    id: "area_bikini",
    kind: "body_area",
    terms: ["bikini", "بيكيني", "بكيني", "بكينى", "intimate"],
  },
  {
    id: "area_hands",
    kind: "body_area",
    terms: ["hand", "hands", "يد", "يدين", "ايد", "ايدين", "لليد", "اليد", "اليدين"],
  },
  {
    id: "area_buttocks",
    kind: "body_area",
    terms: ["buttocks", "buttock", "butt", "مؤخره", "المؤخره", "ارداف"],
  },
  {
    id: "area_inner_thighs",
    kind: "body_area",
    terms: ["inner thighs", "inner thigh", "بين الفخذين", "ما بين الفخذين"],
  },
  {
    id: "area_under_eye",
    kind: "body_area",
    terms: ["under eye", "undereye", "تحت العين"],
  },
  {
    id: "area_beard",
    kind: "body_area",
    terms: ["beard", "لحيه", "اللحيه", "دقن", "ذقن"],
  },
  {
    id: "area_face",
    kind: "body_area",
    terms: ["face", "facial_area", "وجه", "الوجه", "للوجه"],
  },
  {
    id: "area_neck",
    kind: "body_area",
    terms: ["neck", "رقبه", "الرقبه", "للرقبه"],
  },
  {
    id: "area_cheek",
    kind: "body_area",
    terms: ["cheek", "cheeks", "خد", "خدين", "الخدين"],
  },
  {
    id: "area_lower_leg",
    kind: "body_area",
    terms: ["lower leg", "calves", "ankles", "ساق", "الساق", "رجل", "الرجل"],
  },

  // Conditions / Contexts / Rules
  {
    id: "cond_roaccutane",
    kind: "condition",
    terms: ["roaccutane", "isotretinoin", "ريكوتان", "روكتان", "روأكيوتان"],
  },
  {
    id: "cond_smoker",
    kind: "condition",
    terms: ["smoker", "smokers", "smoking", "مدخن", "مدخنين", "تدخين"],
  },
  {
    id: "cond_breastfeeding",
    kind: "condition",
    terms: ["breastfeeding", "lactation", "nursing", "رضاعه", "مرضع", "بترضع"],
  },
  {
    id: "cond_postpartum",
    kind: "condition",
    terms: ["postpartum", "birth", "giving birth", "delivery", "ولاده", "بعد الولاده", "والده"],
  },
  {
    id: "cond_c_section",
    kind: "condition",
    terms: ["c section", "c-section", "cesarean", "قيصري", "قيصريه", "ولاده قيصريه"],
  },
  {
    id: "cond_thyroid",
    kind: "condition",
    terms: ["thyroid", "hypothyroid", "hyperthyroid", "goiter", "غده", "غده درقيه", "درقيه"],
  },
  {
    id: "cond_moroccan_loofah",
    kind: "condition",
    terms: ["loofah", "moroccan loofah", "moroccan bath", "ليفه", "ليفه مغربيه", "حمام مغربي"],
  },
  {
    id: "cond_makeup",
    kind: "condition",
    terms: ["makeup", "make up", "مكياج", "تتمكيج", "ميكب"],
  },
  {
    id: "cond_external_filler",
    kind: "condition",
    terms: ["own filler", "bring", "external", "خارجي", "خارجيه", "من الخارج", "تحضره"],
  },
  {
    id: "cond_anesthetic",
    kind: "condition",
    terms: ["anesthetic", "numbing", "مخدر", "بنج", "تخدير"],
  },
  {
    id: "cond_recovery_pain",
    kind: "condition",
    terms: ["recovery", "pain", "discomfort", "تعافي", "الم", "الام"],
  },

  // Intents
  {
    id: "intent_alternatives",
    kind: "intent",
    terms: ["alternative", "alternatives", "instead", "substitute", "بديل", "بدائل", "بديلها"],
  },
  {
    id: "intent_specs_model",
    kind: "intent",
    terms: ["model", "spot size", "diameter", "handpiece", "origin", "موديل", "مواصفات", "قطر", "قبضه", "اسم جهاز"],
  },
  {
    id: "intent_schedule_interval",
    kind: "intent",
    terms: ["interval", "schedule", "between sessions", "how soon", "wait", "موعد", "مده", "كم اسبوع", "بعد قد ايه", "امتى"],
  },
];

// Build fast lookup tables once
const TERM_TO_CLUSTER_IDS = new Map<string, string[]>();
const CLUSTER_BY_ID = new Map<string, ConceptCluster>();
const ALL_VOCAB_WORDS = new Set<string>();
const PHONETIC_TO_TERMS = new Map<string, Set<string>>();

function addTermLookup(rawTerm: string, clusterId: string) {
  const norm = normalizeText(rawTerm);
  if (!norm) return;
  const list = TERM_TO_CLUSTER_IDS.get(norm) || [];
  if (!list.includes(clusterId)) {
    list.push(clusterId);
    TERM_TO_CLUSTER_IDS.set(norm, list);
  }
  const cluster = CLUSTER_BY_ID.get(clusterId);
  const isDomainEntityCluster = cluster && cluster.kind !== "intent";
  for (const part of norm.split(/\s+/)) {
    if (part.length >= 3) {
      ALL_VOCAB_WORDS.add(part);
    }
    if (isDomainEntityCluster) {
      const sk = arabicPhoneticSkeleton(part);
      if (sk.length >= 3) {
        const set = PHONETIC_TO_TERMS.get(sk) || new Set<string>();
        set.add(part);
        PHONETIC_TO_TERMS.set(sk, set);
      }
    }
  }
}

for (const cluster of CLINIC_CONCEPT_CLUSTERS) {
  CLUSTER_BY_ID.set(cluster.id, cluster);
  for (const term of cluster.terms) {
    addTermLookup(term, cluster.id);
  }
}

const VOCAB_ARRAY = Array.from(ALL_VOCAB_WORDS);

const SHORT_ARABIC_NOUNS = new Set([
  "يد", "دم", "فم", "خد", "وش", "رجل", "ساق", "عين", "وجه", "ظهر", "ضهر", "شعر", "عرق", "نمش", "سره",
]);

function stripClinicArabicPrefixes(word: string): string {
  const base = stripArabicPrefix(word);
  if (base !== word) return base;

  // Handle "لل" before short 2-letter nouns (e.g., "لليد" -> "يد", "للخد" -> "خد")
  if (word.startsWith("لل") && word.length >= 4) {
    const candidate = word.slice(2);
    if (SHORT_ARABIC_NOUNS.has(candidate) || candidate.length >= 3) {
      return candidate;
    }
  }
  // Handle single leading "ل" or "ب" or "و" before known Arabic nouns (e.g., "لبكيني", "بيكيني" wait -> never strip ب from بيكيني!)
  if ((word.startsWith("ل") || word.startsWith("و")) && word.length >= 4) {
    const candidate = word.slice(1);
    if (SHORT_ARABIC_NOUNS.has(candidate)) {
      return candidate;
    }
  }
  return word;
}

/**
 * Normalize text cleanly for clinic FAQ matching:
 * replaces underscores/hyphens with spaces, normalizes Arabic forms & digits,
 * and folds simple English plurals (`facials` -> `facial`, `fillers` -> `filler`).
 */
export function normalizeClinicText(text: string): string {
  return normalizeText(text.replace(/[_/]+/g, " "))
    .replace(/['’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function singularizeEnglish(token: string): string {
  if (!/^[a-z]{4,}$/.test(token)) return token;
  if (token.endsWith("ies") && token.length > 5) return token.slice(0, -3) + "y";
  if (
    token.endsWith("s") &&
    !token.endsWith("ss") &&
    !token.endsWith("us") &&
    !token.endsWith("is") &&
    token !== "eyebrows"
  ) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Determine which stored answer language (`answer_ar` or `answer_en`) should be selected
 * for a query. Arabic and Arabic-framed mixed queries select `answer_ar`; English queries
 * select `answer_en`; Arabizi queries select `answer_ar`.
 */
export function determineClinicAnswerLanguage(rawQuery: string): {
  queryLanguage: QueryLanguage;
  answerLanguage: ClinicAnswerLanguage;
} {
  const queryLanguage = detectLanguage(rawQuery);
  if (queryLanguage === "ar") {
    return { queryLanguage, answerLanguage: "ar" };
  }
  if (queryLanguage === "mixed") {
    // Arabic script present alongside English product/procedure names -> Arabic answer
    return { queryLanguage, answerLanguage: "ar" };
  }
  // Check for clear Arabizi Egyptian/Gulf phrasing
  const lower = rawQuery.toLowerCase();
  const hasArabiziMarker =
    /\b(?:3and|3nd|yenfa3|ynfa3|ta3aroq|taqshir|tazweeb|rada3a|wa7ma|bkam|bekam|momken|shafaif|feeshial|bikiny|mo2akhara|7asaseya)\b/i.test(
      lower
    ) || /\b[a-z]*[3725][a-z]+\b/i.test(lower);

  return {
    queryLanguage,
    answerLanguage: hasArabiziMarker ? "ar" : "en",
  };
}

export interface NormalizedClinicQuery {
  raw: string;
  normalized: string;
  queryLanguage: QueryLanguage;
  answerLanguage: ClinicAnswerLanguage;
  asksPrice: boolean;
  tokens: string[];
  expandedTokens: string[];
  /** Per-token expansion terms so unrelated tokens never borrow synonyms from sibling tokens. */
  tokenExpansions: Record<string, string[]>;
  concepts: Set<string>;
  treatmentConcepts: Set<string>;
  bodyAreaConcepts: Set<string>;
  conditionConcepts: Set<string>;
  intentConcepts: Set<string>;
}

export function analyzeClinicQuery(rawQuery: string): NormalizedClinicQuery {
  const normalized = normalizeClinicText(rawQuery);
  const { queryLanguage, answerLanguage } = determineClinicAnswerLanguage(rawQuery);
  const asksPrice =
    /(?:\bprice\b|\bprices\b|\bpricing\b|\bcost\b|\bhow much\b|\baed\b|\bbkam\b|\bbekam\b|سعر|اسعار|بكام|بكم|كام|تكلفه)/i.test(
      normalized
    );

  const rawParts = normalized
    .replace(/[^\p{L}\p{N}+\s.-]/gu, " ")
    .split(/\s+/)
    .map((p) => p.replace(/^[.-]+|[.-]+$/g, ""))
    .filter(Boolean);

  const tokens: string[] = [];
  const expandedSet = new Set<string>();
  const tokenExpansionsMap = new Map<string, Set<string>>();
  const concepts = new Set<string>();

  const registerConcept = (cid: string, forToken?: string) => {
    concepts.add(cid);
    const cluster = CLUSTER_BY_ID.get(cid);
    if (cluster) {
      for (const term of cluster.terms) {
        const tn = normalizeClinicText(term);
        if (tn) {
          expandedSet.add(tn);
          if (forToken) {
            const set = tokenExpansionsMap.get(forToken) || new Set<string>();
            set.add(tn);
            tokenExpansionsMap.set(forToken, set);
          }
        }
      }
    }
  };

  for (const part of rawParts) {
    if (CLINIC_SEARCH_STOP_WORDS.has(part)) continue;

    const isAr = /^[\u0600-\u06FF]+$/.test(part);
    const stem = isAr ? stripClinicArabicPrefixes(part) : singularizeEnglish(part);
    if (!stem || CLINIC_SEARCH_STOP_WORDS.has(stem)) continue;

    if (/^[a-z0-9+.-]+$/.test(stem)) {
      if (stem.length < 2 && stem !== "5") continue;
      if (stem.length === 2 && !new Set(["rf", "iv", "q"]).has(stem)) continue;
    } else if (stem.length < 2) {
      continue;
    }

    tokens.push(stem);
    expandedSet.add(stem);
    const tokExps = tokenExpansionsMap.get(stem) || new Set<string>();
    tokExps.add(stem);
    if (stem !== part) {
      expandedSet.add(part);
      tokExps.add(part);
    }
    tokenExpansionsMap.set(stem, tokExps);

    // 1. Direct Arabizi expansion
    const arabiziHits = ARABIZI_MAP[stem] || ARABIZI_MAP[part];
    if (arabiziHits) {
      for (const mapped of arabiziHits) {
        const mn = normalizeClinicText(mapped);
        expandedSet.add(mn);
        tokExps.add(mn);
        const cids = TERM_TO_CLUSTER_IDS.get(mn);
        if (cids) cids.forEach((c) => registerConcept(c, stem));
      }
    }

    // 2. Direct single-token concept lookup
    const directCids =
      TERM_TO_CLUSTER_IDS.get(stem) || TERM_TO_CLUSTER_IDS.get(part);
    if (directCids) {
      directCids.forEach((c) => registerConcept(c, stem));
    }

    // 3. Arabic phonetic skeleton bridge (e.g. فيشيل / فيشال / فشيال -> فيشل -> facial)
    if (isAr) {
      const sk = arabicPhoneticSkeleton(stem);
      const matchedTerms = sk.length >= 3 ? PHONETIC_TO_TERMS.get(sk) : undefined;
      if (matchedTerms) {
        for (const t of matchedTerms) {
          expandedSet.add(t);
          tokExps.add(t);
          const cids = TERM_TO_CLUSTER_IDS.get(t);
          if (cids) cids.forEach((c) => registerConcept(c, stem));
        }
      }
    }

    // 4. Controlled typo recovery against domain vocabulary
    if (!directCids && !arabiziHits && stem.length >= 4) {
      const typoTarget = findControlledTypoMatch(stem, VOCAB_ARRAY);
      if (typoTarget) {
        expandedSet.add(typoTarget);
        tokExps.add(typoTarget);
        const cids = TERM_TO_CLUSTER_IDS.get(typoTarget);
        if (cids) cids.forEach((c) => registerConcept(c, stem));
      }
    }
  }

  // 5. Multi-word phrase concept matching (e.g., "lip booster", "soft light", "توريد الشفايف")
  const normWithoutSpaces = normalized;
  for (const [term, cids] of TERM_TO_CLUSTER_IDS.entries()) {
    if (term.includes(" ") && normWithoutSpaces.includes(term)) {
      cids.forEach((c) => registerConcept(c));
    }
  }

  // Also check 2-gram combinations from extracted tokens (handles Arabizi or stop-word stripped pairs)
  const uniqueTokens = Array.from(new Set(tokens));
  for (let i = 0; i < uniqueTokens.length - 1; i++) {
    const bigram = `${uniqueTokens[i]} ${uniqueTokens[i + 1]}`;
    const cids = TERM_TO_CLUSTER_IDS.get(bigram);
    if (cids) cids.forEach((c) => registerConcept(c));
  }

  const treatmentConcepts = new Set<string>();
  const bodyAreaConcepts = new Set<string>();
  const conditionConcepts = new Set<string>();
  const intentConcepts = new Set<string>();

  for (const cid of concepts) {
    const cluster = CLUSTER_BY_ID.get(cid);
    if (!cluster) continue;
    if (cluster.kind === "treatment") treatmentConcepts.add(cid);
    else if (cluster.kind === "body_area") bodyAreaConcepts.add(cid);
    else if (cluster.kind === "condition") conditionConcepts.add(cid);
    else if (cluster.kind === "intent") intentConcepts.add(cid);
  }

  const tokenExpansions: Record<string, string[]> = {};
  for (const [k, v] of tokenExpansionsMap.entries()) {
    tokenExpansions[k] = Array.from(v);
  }

  return {
    raw: rawQuery,
    normalized,
    queryLanguage,
    answerLanguage,
    asksPrice,
    tokens: uniqueTokens,
    expandedTokens: Array.from(expandedSet),
    tokenExpansions,
    concepts,
    treatmentConcepts,
    bodyAreaConcepts,
    conditionConcepts,
    intentConcepts,
  };
}

/** Extract canonical concepts belonging to an arbitrary text block (used when indexing FAQ entries). */
export function extractConceptIdsFromText(text: string): Set<string> {
  const norm = normalizeClinicText(text);
  const found = new Set<string>();

  for (const [term, cids] of TERM_TO_CLUSTER_IDS.entries()) {
    if (term.includes(" ")) {
      if (norm.includes(term)) cids.forEach((c) => found.add(c));
    }
  }

  const parts = norm
    .replace(/[^\p{L}\p{N}+\s.-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const part of parts) {
    const isAr = /^[\u0600-\u06FF]+$/.test(part);
    const stem = isAr ? stripClinicArabicPrefixes(part) : singularizeEnglish(part);
    const cids =
      TERM_TO_CLUSTER_IDS.get(stem) || TERM_TO_CLUSTER_IDS.get(part);
    if (cids) cids.forEach((c) => found.add(c));
  }

  return found;
}
