import type { ChatMessageInput } from "./chatbot.schema.js";

export type QuickReplyTopic = {
  id: string;
  patterns: RegExp[];
  en: string;
  bn: string;
};

// Fixed answers for the six Figma quick-topic chips and their keyword searches.
// Keeping this server-side gives every visitor the same fast, safe reply even
// while the AI provider is slow or busy; wording follows the Figma content but
// avoids definitive medical clearance claims.
export const QUICK_REPLIES: QuickReplyTopic[] = [
  {
    id: "eligibility",
    patterns: [
      /\beligib(?:le|ility)\b/i,
      /\bjoggota\b/i,
      /\bage\b/i,
      /\bweight\b/i,
      /যোগ্য|বয়স|ওজন/i,
    ],
    en: "Common general guidance is age 18–60, weight at least 50 kg, feeling healthy today, and at least 90 days since your last whole-blood donation. Final eligibility is always confirmed by hospital blood bank screening.",
    bn: "সাধারণ নির্দেশনা অনুযায়ী রক্তদানের জন্য বয়স ১৮–৬০ বছর, ওজন কমপক্ষে ৫০ কেজি, আজ শরীর সুস্থ থাকা এবং সর্বশেষ রক্তদানের পর কমপক্ষে ৯০ দিন পার হওয়া প্রয়োজন। চূড়ান্ত যোগ্যতা সবসময় হাসপাতালের ব্লাড ব্যাংক স্ক্রিনিং নিশ্চিত করে।",
  },
  {
    id: "preparation",
    patterns: [
      /\bprepar(?:e|ation|ing)\b/i,
      /\bprostuti\b/i,
      /\bempty stomach\b/i,
      /\beat\b.*\bbefore\b/i,
      /\bbefore\s+(?:donat|giving blood|donation)\b/i,
      /\bwhat\s+(?:should|can)\s+i\s+eat\b/i,
      /\bmeal\b/i,
      /প্রস্তুতি|প্রস্তুত|খাওয়া|খাবার|খালি পেট/i,
    ],
    en: "A little prep makes donation smoother: drink 2–3 extra glasses of water, eat a balanced iron-rich meal 2–3 hours before donating, and get good rest the night before. Avoid donating on an empty stomach.",
    bn: "রক্তদানের আগে ভালো প্রস্তুতি নিলে সব সহজ হয়: ২–৩ গ্লাস বেশি পানি পান করুন, রক্তদানের ২–৩ ঘণ্টা আগে সুষম আয়রনযুক্ত খাবার খান এবং আগের রাতে ভালো বিশ্রাম নিন। খালি পেটে রক্তদান করবেন না।",
  },
  {
    id: "aftercare",
    patterns: [
      /\baftercare\b/i,
      /\bcare\s+after\b/i,
      /\bhow\s+to\s+(?:take\s+)?care\b/i,
      /\bafter\s+(?:donat|giving blood|donation)\b/i,
      /\brest\s+after\b/i,
      /\bpor\s+care\b/i,
      /যত্ন|দানের পরে|রক্তদানের পরে|বিশ্রাম/i,
    ],
    en: "Take it easy for 10–15 minutes with juice or water, keep hydrated for the next 24 hours, and skip heavy lifting or intense workouts for the rest of the day.",
    bn: "রক্তদানের পরে ১০–১৫ মিনিট বিশ্রাম নিন, জুস বা পানি পান করুন, পরের ২৪ ঘণ্টা পর্যাপ্ত পানি পান করুন এবং বাকি দিন ভারী কাজ বা কঠিন ব্যায়াম এড়িয়ে চলুন।",
  },
  {
    id: "gap",
    patterns: [
      /\bhow\s+often\b/i,
      /\b90[\s-]*day\b/i,
      /\bgap\b/i,
      /\bkoto\s*din\b/i,
      /\bhow\s+many\s+days\b/i,
      /কত\s*দিন|৯০\s*দিন|বিরতি/i,
    ],
    en: "Whole-blood donors commonly wait at least 90 days (about 3 months) between donations so the body can rebuild iron and red blood cells. Current local blood-bank or doctor guidance takes priority.",
    bn: "সাধারণত পুরো রক্তদানের মধ্যে কমপক্ষে ৯০ দিন (প্রায় ৩ মাস) বিরতি রাখার পরামর্শ দেওয়া হয়, যাতে শরীর আয়রন ও লোহিত রক্তকণিকা পুনরায় তৈরি করতে পারে। স্থানীয় ব্লাড ব্যাংক বা চিকিৎসকের পরামর্শ অগ্রাধিকার পাবে।",
  },
  {
    id: "compatibility",
    patterns: [
      /\bcompatib(?:le|ility)\b/i,
      /\bwhich\s+blood\s+group/i,
      /\bblood\s+group\s+match/i,
      /\buniversal\s+(?:donor|recipient)\b/i,
      /\bgroup\s+match\b/i,
      /কোন\s*গ্রুপ|রক্তের\s*গ্রুপ|কম্প্যাটিবল|মিলবে/i,
    ],
    en: "In an emergency, O- red cells can help many patients (universal donor) and AB+ can receive from any group (universal recipient). Hospitals always perform a cross-match test before transfusion, so final compatibility is confirmed by the blood bank.",
    bn: "জরুরি অবস্থায় O- লোহিত রক্তকণিকা অনেক রোগীকে দেওয়া যায় (সর্বজনীন দাতা) এবং AB+ যেকোনো গ্রুপ থেকে গ্রহণ করতে পারে (সর্বজনীন গ্রহীতা)। তবে ট্রান্সফিউশনের আগে হাসপাতাল সর্বদা ক্রস-ম্যাচ পরীক্ষা করে, তাই চূড়ান্ত মিল ব্লাড ব্যাংক নিশ্চিত করে।",
  },
  {
    id: "process",
    patterns: [
      /\b(?:donation\s+)?process\b/i,
      /\bwhat\s+happens\b/i,
      /\bkivabe\b/i,
      /\bhow\s+long\s+(?:does|do|is|to|will)\b/i,
      /\bsteps?\b/i,
      /\bpainful?\b/i,
      /প্রক্রিয়া|প্রক্রিয়া|কতক্ষণ|কত সময়|ব্যথা/i,
    ],
    en: "It is usually quicker and gentler than people expect. The visit commonly takes 30–45 minutes: registration, a mini health check (hemoglobin and blood pressure), about 8–10 minutes for the donation itself, and a short snack break.",
    bn: "রক্তদান সাধারণত যতটা ভাবা হয় তার চেয়ে দ্রুত ও সহজ। পুরো প্রক্রিয়ায় সাধারণত ৩০–৪৫ মিনিট লাগে: রেজিস্ট্রেশন, ছোট স্বাস্থ্য পরীক্ষা (হিমোগ্লোবিন ও রক্তচাপ), প্রায় ৮–১০ মিনিট রক্তদান এবং শেষে অল্প খাবার ও বিশ্রাম।",
  },
];

// Returns the fixed answer for a quick-topic chip or matching keyword search;
// general questions fall through to the AI provider.
export function findQuickReply(
  message: string,
  locale: ChatMessageInput["locale"],
): { id: string; content: string } | null {
  const topic = QUICK_REPLIES.find((item) =>
    item.patterns.some((pattern) => pattern.test(message)),
  );
  if (!topic) return null;
  return {
    id: topic.id,
    content: locale === "bn" ? topic.bn : topic.en,
  };
}
