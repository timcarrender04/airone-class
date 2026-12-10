/**
 * Static catalog until the storefront reads the API. Names, notes and copy follow the earlier
 * site (`airone/src/lib/mock-data.ts`): the Signature line, Aironé No. 1 to No. 4, at
 * `airone-no-1` to `airone-no-4`.
 */
export type CollectionName = "Boutique" | "Essentials";

export type DraftScent = {
  collection: CollectionName;
  number: string;
  notes: string;
  tone: string;
  /** Quiet photograph of the notes, behind the bottle. */
  still?: string;
  /** Pending fragrances stay on the page and cannot be bought. */
  forSale: boolean;
  /** Short character line, shown on the tile. */
  tagline?: string;
  /** The one-sentence blend. */
  description?: string;
  longDescription?: string;
  pyramid?: { top: string[]; heart: string[]; base: string[] };
  perfectFor?: string[];
  /** Short character words shown as chips on the product. */
  profile?: string[];
  /** One line that sets the scene. */
  inspiration?: string;
  caption?: string;
};

type ScentDraft = {
  number: string;
  tone: string;
  description: string;
  longDescription: string;
  notes: string;
  pyramid: { top: string[]; heart: string[]; base: string[] };
  profile: string[];
  perfectFor: string[];
  inspiration: string;
};

function scent(input: ScentDraft & { still?: string }): DraftScent {
  return { collection: "Boutique", forSale: true, ...input };
}

/** Boutique No. 1 to No. 4. The bottle is numbered only. There is no separate scent name. */
export const SIGNATURE: DraftScent[] = [
  scent({
    number: "1",
    tone: "#d1ab64",
    still: "/airone/notes-boutique-1.jpg",
    description: "Orange and leather open it. Sandalwood and cedar stay.",
    longDescription: "Bright at first, then quiet. A room that feels looked after.",
    notes: "orange · leather · sandalwood",
    pyramid: {
      top: ["Orange", "Tropical Fruits", "Leather"],
      heart: ["Cardamom", "Vetiver", "Violet"],
      base: ["Sandalwood", "Iris", "Cedar"],
    },
    profile: ["Bright Citrus", "Soft Leather", "Warm Woods"],
    perfectFor: ["Living rooms", "Entryways", "Offices"],
    inspiration: "Marble, morning light, and the door held open for you.",
  }),
  scent({
    number: "2",
    tone: "#775945",
    still: "/airone/notes-boutique-2.jpg",
    description: "Sandalwood, cedar, and a little leather.",
    longDescription: "It sits in the room without taking it over.",
    notes: "sandalwood · cedar · amber",
    pyramid: {
      top: ["Cardamom", "Cucumber"],
      heart: ["Amber", "Leather", "Violet"],
      base: ["Musk", "Sandalwood", "Cedar", "Fir"],
    },
    profile: ["Sandalwood", "Cedar", "Leather", "Amber"],
    perfectFor: ["Offices", "Libraries", "Bedrooms"],
    inspiration: "A library at dusk. Leather, resin, and no need to speak.",
  }),
  scent({
    number: "3",
    tone: "#c7664c",
    still: "/airone/notes-boutique-3.jpg",
    description: "Saffron and almond, then jasmine, then ambergris and caramel.",
    longDescription: "It stays after people have settled in.",
    notes: "saffron · jasmine · ambergris",
    pyramid: {
      top: ["Saffron", "Almond"],
      heart: ["Jasmine", "Cedarwood"],
      base: ["Ambergris", "Caramel"],
    },
    profile: ["Warm", "Elegant", "Smooth"],
    perfectFor: ["Living rooms", "Bedrooms"],
    inspiration: "The last hour of a long dinner, when nobody wants to leave.",
  }),
  scent({
    number: "4",
    tone: "#71aaae",
    still: "/airone/notes-boutique-4.jpg",
    description: "Melon and peach, then tuberose, then sandalwood.",
    longDescription: "Light, and a little like the coast.",
    notes: "melon · tuberose · sandalwood",
    pyramid: {
      top: ["Melon", "Peach", "Apple"],
      heart: ["Mimosa", "Tuberose", "Freesia", "Lily of the Valley"],
      base: ["Sandalwood", "Musk", "Moss"],
    },
    profile: ["Fresh Fruit", "Soft Florals", "Clean Woods"],
    perfectFor: ["Bathrooms", "Entryways"],
    inspiration: "Salt on the windowsill, linen drying, the sea two streets away.",
  }),
];

const PENDING = "Not available yet.";

/** Boutique No. 5 is prepared. It cannot be bought until the fragrance is approved. */
export const BOUTIQUE: DraftScent[] = [
  ...SIGNATURE,
  {
    collection: "Boutique",
    number: "5",
    tone: "#8d735b",
    notes: "",
    forSale: false,
    tagline: "In preparation",
    description: PENDING,
  },
];

/**
 * The Essentials line. These are not the boutique fragrances. Notes are not on the page until
 * each one is approved, so none of them can be bought yet.
 */
export const ESSENTIALS: DraftScent[] = ["1", "2", "3", "4", "5"].map((number, index) => ({
  collection: "Essentials" as const,
  number,
  tone: ["#8a6a3a", "#5c6b73", "#9a7b6a", "#6e7a62", "#7a6a78"][index],
  notes: "",
  forSale: false,
  tagline: "In preparation",
  description: PENDING,
}));


export const PRICES = { eightOz: "$79", sixteenOz: "$120", subscribeOff: "20%" };

export const NAV = ["Fragrances", "Diffusers", "Find Your Scent", "For Business"];

export const STEPS = [
  { n: "I", title: "Find your scent", body: "Three questions: the room, the mood, the space." },
  { n: "II", title: "Pair it with a system", body: "The diffuser and the refill it holds, added together." },
  { n: "III", title: "Let it come back", body: "Refills every 30, 45 or 60 days. Skip or pause anytime." },
];

/* ---- Sizes, prices and subscription cadences ---- */

export type Size = "8oz" | "16oz";
export const SIZES: { id: Size; label: string }[] = [
  { id: "8oz", label: "8 oz" },
  { id: "16oz", label: "16 oz" },
];

/** Money is integer cents. */
export const PRICE_CENTS: Record<Size, number> = { "8oz": 7900, "16oz": 12000 };
export const SUBSCRIBE_PERCENT_OFF = 20;
export const CADENCES = [30, 45, 60] as const;
export type Cadence = (typeof CADENCES)[number];

export function unitCents(size: Size, subscribe: boolean): number {
  const base = PRICE_CENTS[size];
  return subscribe ? base - Math.round((base * SUBSCRIBE_PERCENT_OFF) / 100) : base;
}

/* ---- Bag pricing: the earlier site's rules (airone/src/lib/cart-context.tsx and commerce.ts) ---- */

/** Any 3 items or more: 15% off the entire purchase. */
export const BULK_MIN_ITEMS = 3;
export const BULK_PERCENT_OFF = 15;
/** Flat standard shipping; free when the order, after discounts, reaches $150. */
export const FLAT_SHIPPING_CENTS = 1000;
export const FREE_SHIPPING_CENTS = 15000;

export type PricedLine = { kind: "scent" | "system"; unitCents: number; qty: number; cadence: Cadence | null };

export type BagTotals = {
  subtotalCents: number;
  bulkEligible: boolean;
  bulkCents: number;
  /** One-time items still needed for the 15% (0 once it applies). */
  itemsToBulk: number;
  shippingCents: number;
  totalCents: number;
};

/**
 * Integer cents. The 15% applies once three one-time items are in the bag. Subscription lines keep
 * their own 20% and do not stack with it.
 */
export function bagTotals(lines: PricedLine[]): BagTotals {
  const once = lines.filter((l) => l.cadence === null);
  const subtotalCents = lines.reduce((n, l) => n + l.unitCents * l.qty, 0);
  const onceCents = once.reduce((n, l) => n + l.unitCents * l.qty, 0);
  const onceCount = once.reduce((n, l) => n + l.qty, 0);

  const bulkEligible = onceCount >= BULK_MIN_ITEMS;
  const bulkCents = bulkEligible ? Math.round((onceCents * BULK_PERCENT_OFF) / 100) : 0;

  const payable = Math.max(0, subtotalCents - bulkCents);
  const shippingCents = lines.length === 0 || payable >= FREE_SHIPPING_CENTS ? 0 : FLAT_SHIPPING_CENTS;

  return {
    subtotalCents,
    bulkEligible,
    bulkCents,
    itemsToBulk: Math.max(0, BULK_MIN_ITEMS - onceCount),
    shippingCents,
    totalCents: payable + shippingCents,
  };
}

export function formatCents(cents: number): string {
  const dollars = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? `$${dollars}` : `$${dollars}.${String(rest).padStart(2, "0")}`;
}

export const ALL_SCENTS: DraftScent[] = [...BOUTIQUE, ...ESSENTIALS];
/** Boutique keeps the earlier slugs (`airone-no-1`) so the bottle photos still match. */
export const scentId = (s: DraftScent) =>
  s.collection === "Essentials" ? `airone-essential-no-${s.number}` : `airone-no-${s.number}`;
export const scentName = (s: DraftScent) =>
  `Aironé ${s.collection === "Boutique" ? "Boutique" : "Essential"} No. ${s.number}`;
/** What a scent product is, named for its line. */
export const scentType = (s: DraftScent) =>
  s.collection === "Boutique" ? "Boutique fragrance refill" : "Essential fragrance refill";

/* ---- The System: diffusers (from the earlier site) ---- */

export type DraftSystem = {
  id: string;
  name: string;
  type: string;
  description: string;
  /** Manufacturer-rated coverage, in square feet. */
  coverage: string;
  /** Manufacturer-rated volume, in cubic feet. */
  volume: string;
  /** Rooms the machine is meant for. */
  room: string;
  tankMl: number;
  /** Oil capacity, millilitres and US fluid ounces. */
  capacity: string;
  /** The refill bottle size we suggest for this system. */
  refill: Size;
  priceCents: number;
  /** How it is powered, in words a customer can use. */
  power: string;
  /** Where it is meant to sit. */
  placement: string;
  /** Which way the fragrance leaves the machine. */
  direction: string;
  /** Whether the machine has its own light. */
  light: "Yes" | "No";
  dimensions: string;
  material: string;
  finish: string;
  electrical: string;
  watts: string;
  weight: string;
  /** Oil use, grams per hour. */
  oilUse: string;
  /** Supplier noise figure, when the sheet gives one. */
  noise?: string;
  image: string;
  /** Cutouts sit inside the frame. Lifestyle photos fill it. */
  fit: "cover" | "contain";
  /** Shown when the machine is opened, after the specification list. */
  facts: string[];
};

/** The coverage policy from the product guide. It sits with every coverage figure. */
export const COVERAGE_POLICY =
  "Coverage varies with airflow, ceiling height, layout, fragrance and diffuser settings.";

const CARE = "Clean the canister with isopropyl alcohol. Water will not clean it.";
const APP = "Works with the Aironé app.";

export const SYSTEMS: DraftSystem[] = [
  {
    id: "essential",
    name: "Aironé Essential",
    type: "Compact cold-air diffuser",
    description: "Discreet, everyday fragrance for smaller spaces with flexible cordless placement.",
    coverage: "1,722 sq ft",
    volume: "16,951 cu ft",
    room: "Bedrooms, bathrooms, and offices",
    tankMl: 400,
    capacity: "400 ml / 13.5 oz",
    refill: "8oz",
    priceCents: 9900,
    power: "Battery or 5V USB-C. Batteries and cable not included",
    placement: "Wall or surface",
    direction: "Forward",
    light: "No",
    dimensions: "6.3 × 3.2 × 7.8 in",
    material: "PP",
    finish: "Black",
    electrical: "5V, 1A",
    watts: "1.4 W",
    weight: "1.2 lb",
    oilUse: "0.4–1.2 g/h",
    noise: "Up to 55 dB",
    image: "/airone/system-essential.jpg",
    fit: "cover",
    facts: [
      APP,
      "Battery operation or 5V USB-C. Batteries and the USB-C cable are not included.",
      "The fragrance is sent forward, so the machine can be aimed out into the space.",
      "The canister holds 400 ml. The 8 oz bottle is the size we suggest.",
      "It does the same job as the Studio. The difference is the battery, the light, and the direction of the fragrance.",
      CARE,
    ],
  },
  {
    id: "studio",
    name: "Aironé Studio",
    type: "Compact cold-air diffuser",
    description: "A refined cordless diffuser with integrated lighting, designed to complement personal spaces.",
    coverage: "1,076 sq ft",
    volume: "10,594 cu ft",
    room: "Bedrooms, desks, and smaller lounges",
    tankMl: 120,
    capacity: "120 ml / 4.1 oz",
    refill: "8oz",
    priceCents: 9900,
    power: "Rechargeable battery, 12V. Cable included",
    placement: "Tabletop",
    direction: "Upward",
    light: "Yes",
    dimensions: "4.6 in diameter × 13.5 in",
    material: "Aluminum",
    finish: "Gold",
    electrical: "12V DC, 2A",
    watts: "6 W",
    weight: "3.0 lb",
    oilUse: "0.05–0.72 g/h",
    image: "/airone/system-studio-tube.jpg",
    fit: "cover",
    facts: [
      APP,
      "Rechargeable battery and 12V input. The power cable is included.",
      "An integrated light.",
      "The fragrance is sent upward.",
      "The canister holds 120 ml. The 8 oz bottle is the size we suggest, and it is more than one fill.",
      "It does the same job as the Essential. The difference is the battery, the light, and the direction of the fragrance.",
      CARE,
    ],
  },
  {
    id: "home",
    name: "Aironé Home",
    type: "Compact cold-air diffuser",
    description: "Powerful fragrance diffusion in a compact format that fits naturally into your space.",
    coverage: "18,298 sq ft",
    volume: "180,104 cu ft",
    room: "Open living areas, offices, and reception spaces",
    tankMl: 1000,
    capacity: "1,000 ml / 33.8 oz",
    refill: "16oz",
    priceCents: 24900,
    power: "12V DC. Cable included",
    placement: "Floor or elevated platform",
    direction: "Upward",
    light: "No",
    dimensions: "8.7 × 9.6 × 4.4 in",
    material: "Glass, stainless steel, and PP",
    finish: "Black or silver",
    electrical: "12V DC",
    watts: "10.6 W",
    weight: "7.5 lb",
    oilUse: "0.4–8 g/h",
    image: "/airone/system-studio-marble.jpg",
    fit: "cover",
    facts: [
      APP,
      "12V DC. The power cable is included.",
      "Sits on the floor or on an elevated platform. The fragrance is sent upward.",
      "The canister holds 1,000 ml. The 16 oz bottle is the size we suggest, and one bottle is about half a fill.",
      "Home and Estate differ by form and by the direction of the fragrance.",
      CARE,
    ],
  },
  {
    id: "estate",
    name: "Aironé Estate",
    type: "Floor-standing cold-air diffuser",
    description: "Elevated fragrance diffusion for expansive interiors, designed to stand directly on the floor.",
    coverage: "9,700 sq ft",
    volume: "95,500 cu ft",
    room: "Open living areas, large entryways, and lobbies",
    tankMl: 1000,
    capacity: "1,000 ml / 33.8 oz",
    refill: "16oz",
    priceCents: 24900,
    power: "12V DC. Cable included",
    placement: "Floor or corner",
    direction: "45 degrees",
    light: "No",
    dimensions: "7.7 × 5.9 × 23 in",
    material: "Glass and stainless steel",
    finish: "Gold or black",
    electrical: "12V DC, 2A",
    watts: "11 W",
    weight: "7.9 lb",
    oilUse: "0.13–5.0 g/h",
    image: "/airone/system-estate.jpg",
    fit: "cover",
    facts: [
      APP,
      "12V DC. The power cable is included.",
      "It stands on the floor, in a corner. The fragrance leaves at 45 degrees.",
      "The canister holds 1,000 ml. The 16 oz bottle is the size we suggest, and one bottle is about half a fill.",
      "Estate and Home differ by form and by the direction of the fragrance.",
      CARE,
    ],
  },
];

/* ---- The scent quiz (questions and scoring from the earlier site) ---- */

export type QuizOption = {
  label: string;
  sub: string;
  /** Points toward a scent, keyed by its slug (`airone-no-1`). */
  scores: Record<string, number>;
  system?: "small" | "large";
};

export const QUIZ: { id: string; question: string; options: QuizOption[] }[] = [
  {
    id: "space",
    question: "Which room are you scenting first?",
    options: [
      { label: "Entryway or living room", sub: "The first impression", scores: { "airone-no-1": 3, "airone-no-3": 1 }, system: "large" },
      { label: "Office or library", sub: "Focus and quiet", scores: { "airone-no-2": 3 }, system: "small" },
      { label: "Bedroom or primary suite", sub: "Wind-down", scores: { "airone-no-3": 2, "airone-no-2": 1 }, system: "small" },
      { label: "Bathroom or guest space", sub: "Fresh and clean", scores: { "airone-no-4": 3 }, system: "small" },
    ],
  },
  {
    id: "mood",
    question: "How should the room feel when someone walks in?",
    options: [
      { label: "Polished and modern", sub: "Boutique hotel energy", scores: { "airone-no-1": 3 } },
      { label: "Warm and grounded", sub: "Woods, leather, calm", scores: { "airone-no-2": 3 } },
      { label: "Rich and memorable", sub: "The one guests ask about", scores: { "airone-no-3": 3 } },
      { label: "Light and airy", sub: "Coastal and relaxed", scores: { "airone-no-4": 3 } },
    ],
  },
  {
    id: "scale",
    question: "How much space needs to be covered?",
    options: [
      { label: "A single room", sub: "Up to 800 sq ft", scores: {}, system: "small" },
      { label: "A few connected rooms", sub: "Open concept living", scores: {}, system: "small" },
      { label: "The whole home", sub: "Large open interiors", scores: {}, system: "large" },
      { label: "A lobby or large estate", sub: "Commercial scale", scores: {}, system: "large" },
    ],
  },
];

/** Same rules as the earlier site: highest score wins the scent; more "large" votes than "small" means 16 oz. */
export function quizResult(answers: QuizOption[]): { scent: DraftScent; size: Size; systems: DraftSystem[] } {
  const totals: Record<string, number> = {};
  for (const answer of answers) {
    for (const [number, points] of Object.entries(answer.scores)) totals[number] = (totals[number] ?? 0) + points;
  }
  const best = Object.entries(totals).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "airone-no-1";
  const large = answers.filter((x) => x.system === "large").length > answers.filter((x) => x.system === "small").length;
  const size: Size = large ? "16oz" : "8oz";
  return {
    scent: ALL_SCENTS.find((b) => scentId(b) === best) ?? SIGNATURE[0],
    size,
    systems: SYSTEMS.filter((sys) => sys.refill === size),
  };
}

/* ---- Story, shipping and newsletter copy (from the earlier site) ---- */

export const STORY = {
  eyebrow: "Our story",
  quote:
    "People might not remember the address, the roof condition, or the layout… but they always remembered the house that smelled good.",
  chapters: [
    {
      n: "01",
      title: "The Discovery",
      body: "Aironé began in real estate. I spent years walking through houses that were staged carefully and easy to forget once you left. What people remembered was how the house smelled.",
    },
    {
      n: "02",
      title: "The Evolution",
      body: "What began in those houses spread from there. People who kept shops and offices wanted the same thing in their rooms.",
    },
    {
      n: "03",
      title: "The Mission",
      body: "The room is what should stay with someone after they leave.",
    },
  ],
  images: { room: "/airone/story-room.jpg", pour: "/airone/story-pour.jpg" },
};

export const NEWSLETTER = {
  eyebrow: "The Aironé List",
  body: "One email or two a month, no more. A note when a fragrance or a machine is new, when something is back, and a short word on how to scent a space. Unsubscribe in one click, any time. We never share your email.",
};

export const INSTAGRAM_URL = "https://www.instagram.com/airone_collection";

/** Answers use only what the earlier site states. */
export const QUESTIONS = [
  {
    q: "Do I need an account to check out?",
    a: "No. Checkout does not need one. An account keeps your orders and your subscription.",
  },
  {
    q: "How do subscriptions work?",
    a: "A refill arrives every 30, 45, or 60 days, at 20% off. Change the scent, skip a delivery, or pause from your account.",
  },
  {
    q: "Which bottle fits which machine?",
    a: "Every scent comes in 8 oz ($79, 237 ml) or 16 oz ($120, 473 ml), from the same oil. The 8 oz bottle is the size we suggest for the Essential, whose canister holds 400 ml, and the Studio, whose canister holds 120 ml, so an 8 oz bottle is more than one fill. The 16 oz bottle is the size we suggest for the Home and the Estate. Each of those canisters holds 1,000 ml, so one 16 oz bottle is about half a fill. An 8 oz bottle will not fill the Home or Estate canister. It can still be used there.",
  },
  {
    q: "What does shipping cost?",
    a: "Shipping is $10. Orders of $150 or more ship free.",
  },
  {
    q: "I bought as a guest. Where is my order?",
    a: "Look up any order with its number and your email.",
  },
];

