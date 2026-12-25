import type { ChatMessageInput } from "./chatbot.schema.js";

type QuickReplyTopic = {
  id: string;
  kind: "medical" | "platform";
  aliases: string[];
  patterns: RegExp[];
  en: string;
  bn: string;
};

// Common donation words that must appear before a generic keyword like
// "process" or "age" is treated as a medical quick-topic search.
const DONATION_CONTEXT =
  /\b(?:blood|donat\w*|donor|transfus\w*)\b|রক্ত|রক্তদান|ডোনার/i;

// Fixed answers for the Figma quick-topic chips, owner details, their keyword
// searches, and common PulseAid site questions (login, registration, reports).
// Keeping these server-side gives every visitor the same fast, safe reply even
// while the AI provider is slow or busy; wording follows the approved content
// but avoids definitive medical clearance claims.
const QUICK_REPLIES: QuickReplyTopic[] = [
  {
    id: "eligibility",
    kind: "medical",
    aliases: ["eligibility", "eligible", "joggota", "am i eligible to donate"],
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
    id: "aftercare",
    kind: "medical",
    aliases: ["aftercare", "after care", "what is the aftercare"],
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
    id: "preparation",
    kind: "medical",
    aliases: ["preparation", "prep", "prostuti", "how should i prepare", "how to prepare"],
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
    id: "gap",
    kind: "medical",
    aliases: ["90 day gap", "90-day gap", "90 days", "how often can i donate"],
    patterns: [
      /\bhow\s+often\b/i,
      /\b90[\s-]*days?\b/i,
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
    kind: "medical",
    aliases: [
      "compatibility",
      "compatible",
      "which blood groups are compatible",
      "blood compatibility",
    ],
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
    kind: "medical",
    aliases: ["process", "donation process", "what is the donation process"],
    patterns: [
      /\b(?:donation\s+)?process\b/i,
      /\bwhat\s+happens\s+(?:during|when|in)\b/i,
      /\bhow\s+long\s+(?:does|do|is|to|will|take)\b/i,
      /\bsteps?\b/i,
      /\bpainful?\b/i,
      /প্রক্রিয়া|প্রক্রিয়া|কতক্ষণ|কত সময়|ব্যথা/i,
    ],
    en: "It is usually quicker and gentler than people expect. The visit commonly takes 30–45 minutes: registration, a mini health check (hemoglobin and blood pressure), about 8–10 minutes for the donation itself, and a short snack break.",
    bn: "রক্তদান সাধারণত যতটা ভাবা হয় তার চেয়ে দ্রুত ও সহজ। পুরো প্রক্রিয়ায় সাধারণত ৩০–৪৫ মিনিট লাগে: রেজিস্ট্রেশন, ছোট স্বাস্থ্য পরীক্ষা (হিমোগ্লোবিন ও রক্তচাপ), প্রায় ৮–১০ মিনিট রক্তদান এবং শেষে অল্প খাবার ও বিশ্রাম।",
  },
  {
    id: "login",
    kind: "platform",
    aliases: ["login", "log in", "how to login", "sign in"],
    patterns: [
      /\b(?:log\s*in|login|sign\s*in)\b/i,
      /লগ\s*ইন|লগইন|সাইন\s*ইন/i,
    ],
    en: "Open /login (or click Log in in the top navigation), enter your registered email and password, then click Sign in to PulseAid. You will go to your role dashboard. If you do not have an account yet, register first from /register.",
    bn: "উপরের নেভিগেশন থেকে Log in-এ ক্লিক করুন অথবা /login পেজ খুলুন। আপনার নিবন্ধিত ইমেইল ও পাসওয়ার্ড দিয়ে Sign in to PulseAid-এ ক্লিক করুন; এরপর আপনার রোল ড্যাশবোর্ডে চলে যাবেন। অ্যাকাউন্ট না থাকলে আগে /register থেকে রেজিস্ট্রেশন করুন।",
  },
  {
    id: "registration",
    kind: "platform",
    aliases: ["registration", "register", "sign up", "how to register"],
    patterns: [
      /\b(?:register\w*|registration|sign\s*up)\b/i,
      /\bcreate\s+(?:an?\s+)?(?:donor\s+)?account\b/i,
      /রেজিস্ট্রেশন|রেজিস্টার|অ্যাকাউন্ট\s*(?:খোল|তৈরি)|সাইন\s*আপ/i,
    ],
    en: "Open /register (or click Join as a Donor) and fill in your full name, email, optional photo, blood group, district, upazila, and password (enter it twice to confirm). Submit the form to create your donor account and enter the donor dashboard.",
    bn: "/register পেজ খুলুন (অথবা Join as a Donor-এ ক্লিক করুন) এবং আপনার পূর্ণ নাম, ইমেইল, ইচ্ছা হলে ছবি, রক্তের গ্রুপ, জেলা, উপজেলা ও পাসওয়ার্ড (নিশ্চিত করতে দুবার) পূরণ করুন। ফর্ম সাবমিট করলেই ডোনার অ্যাকাউন্ট তৈরি হয়ে ড্যাশবোর্ডে চলে যাবেন।",
  },
  {
    id: "report",
    kind: "platform",
    aliases: ["report", "reports", "report a concern", "how to report"],
    patterns: [
      /\breport(?:s|ing)?\b/i,
      /রিপোর্ট/i,
    ],
    en: "Sign in and open Reports from your dashboard sidebar. Donors can click Report a Concern to submit a suspicious account or fake request; it goes to the Volunteer review queue. Volunteers and Admins review and resolve reports from their Reports page.",
    bn: "সাইন ইন করে ড্যাশবোর্ড সাইডবার থেকে Reports খুলুন। ডোনাররা Report a Concern-এ ক্লিক করে সন্দেহজনক অ্যাকাউন্ট বা ভুয়া রিকোয়েস্ট রিপোর্ট করতে পারেন; এটি ভলান্টিয়ার রিভিউ কিউতে যায়। ভলান্টিয়ার ও অ্যাডমিনরা তাদের Reports পেজ থেকে রিপোর্ট রিভিউ ও সমাধান করেন।",
  },
  {
    id: "owner",
    kind: "platform",
    aliases: [
      "owner",
      "website owner",
      "who owns pulseaid",
      "who is the owner",
      "who made pulseaid",
      "forhad",
      "forhad sharif",
    ],
    patterns: [
      /\b(?:owner|wonner|onner|malik|founder)\b/i,
      /\bwho\s+owns?\b/i,
      /\b(?:who|whose)\b.*\b(?:owns?|made|built|created|developed)\b.*\b(?:pulse\s*aid|website|site|app|platform|this)\b/i,
      /\b(?:pulse\s*aid|website|site|app|platform)\b.*\b(?:owner|founder|creator|developer|maker)\b/i,
      /\b(?:developer|maker|creator)\b.*\b(?:pulse\s*aid|website|site|app|platform)\b/i,
      /\bforhad(?:\s+sharif)?\b/i,
      /মালিক|ওনার|স্বত্বাধিকারী|ফোরহাদ|বানিয়েছেন|তৈরি\s+করেছেন|ডেভেলপার/i,
    ],
    en: "PulseAid's owner is Forhad Sharif — Full-Stack Web Developer (Next.js, TypeScript, Node.js, MongoDB). He builds scalable, secure web apps with auth, RBAC, rate limiting, and validated APIs. Stack: React, Express · Training: Programming Hero (AI-Driven Full Stack Web Engineering) · Projects: PulseAid, BookNook, MentorLagbe, WanderLust, Mayer Doya Store, Railway Express Tickets.",
    bn: "PulseAid-এর মালিক ফোরহাদ শরীফ — Full-Stack Web Developer (Next.js, TypeScript, Node.js, MongoDB)। তিনি auth, RBAC, rate limiting ও validated API দিয়ে scalable, secure web app তৈরি করেন। স্ট্যাক: React, Express · ট্রেনিং: Programming Hero (AI-Driven Full Stack Web Engineering) · প্রজেক্ট: PulseAid, BookNook, MentorLagbe, WanderLust, Mayer Doya Store, Railway Express Tickets।",
  },
];

// Normalizes chip labels and short queries so "Eligibility?" and "eligibility"
// resolve to the same fixed quick answer.
function normalizeQuickQuery(message: string): string {
  return message
    .trim()
    .toLowerCase()
    .replace(/[?!.।]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Finds the fixed reply for a message, or null when it should go to the AI:
// 1) exact chip/alias labels always work;
// 2) medical keyword searches require donation context;
// 3) site/account questions (login, registration, reports) match next so they
//    never get mistaken for a medical quick topic.
export function findQuickReply(
  message: string,
  locale: ChatMessageInput["locale"],
): { id: string; content: string } | null {
  const normalized = normalizeQuickQuery(message);
  const aliasTopic = QUICK_REPLIES.find((item) =>
    item.aliases.includes(normalized),
  );
  const hasDonationContext = DONATION_CONTEXT.test(message);

  const medicalTopic = hasDonationContext
    ? QUICK_REPLIES.find(
        (item) =>
          item.kind === "medical" &&
          item.patterns.some((pattern) => pattern.test(message)),
      )
    : undefined;
  const platformTopic = QUICK_REPLIES.find(
    (item) =>
      item.kind === "platform" &&
      item.patterns.some((pattern) => pattern.test(message)),
  );

  const topic = aliasTopic ?? medicalTopic ?? platformTopic;
  if (!topic) return null;
  return {
    id: topic.id,
    content: locale === "bn" ? topic.bn : topic.en,
  };
}
