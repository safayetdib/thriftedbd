/**
 * Fixed listing text assembled in code (never generated): the product
 * description in the house format and the Facebook/Instagram posts. The AI only
 * writes the item-specific parts, which keeps its output short and the shop's
 * terms (price, delivery, payment, contact) always current and correct.
 */

export const PLEASE_NOTE =
  "Please Note: This is a 100% preloved (thrifted) original item. Minor signs of previous use, light fading, loose threads, or small imperfections may be present. We photograph and describe any noticeable defects as accurately as possible. Please review all product images carefully before placing your order. Colors may vary slightly due to lighting and screen settings. Measurements may vary by approximately ±0.5 inch.";

const NO_DEFECTS = "No major visible defects noted.";
const PAYMENT_TERMS = "50% advance + delivery charge by bKash/Nagad, rest on delivery";

type Measurements = { chest?: number; length?: number; sleeve?: number; waist?: number };

const MEASUREMENT_LABELS: [keyof Measurements, string][] = [
  ["chest", "Chest"],
  ["length", "Length"],
  ["sleeve", "Sleeve"],
  ["waist", "Waist"],
];

export function buildDescription(input: {
  intro: string;
  features: string[];
  defects: string[];
  measurements?: Measurements;
}) {
  const sections = [input.intro.trim()];

  const measured = MEASUREMENT_LABELS.filter(([key]) => input.measurements?.[key]);
  if (measured.length > 0) {
    sections.push(
      [
        "Measurements:",
        ...measured.map(([key, label]) => `${label}: ${input.measurements![key]} inches`),
      ].join("\n"),
    );
  }

  sections.push(["Features:", ...input.features.map((f) => `✔ ${f.trim()}`)].join("\n"));
  const defects = input.defects.length > 0 ? input.defects : [NO_DEFECTS];
  sections.push(["Defects:", ...defects.map((d) => `- ${d.trim()}`)].join("\n"));
  sections.push(PLEASE_NOTE);
  return sections.join("\n\n");
}

/** Always on every post, so the AI only has to write item-specific tags. */
export const SHOP_HASHTAGS = ["thriftedbd", "thriftbd", "preloved", "thriftshopbd", "dhakafashion"];

/** `#tag` per entry, lowercased single words, de-duplicated. */
export function formatHashtags(tags: string[]) {
  const unique = new Set(
    tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()).filter(Boolean),
  );
  return [...unique].map((t) => `#${t}`).join(" ");
}

const taka = (amount: number) => `৳${amount.toLocaleString("en-US")}`;

type ListingFacts = {
  title: string;
  price?: number;
  compareAtPrice?: number;
  size?: string;
  condition?: string;
  deliveryFee: number;
  /** Product page link - only known once the product is saved. */
  url?: string;
  phone: string;
};

function priceLine({ price, compareAtPrice }: ListingFacts) {
  if (!price) return null;
  return compareAtPrice && compareAtPrice > price
    ? `${taka(price)} (regular ${taka(compareAtPrice)})`
    : taka(price);
}

export function composeFacebookPost(input: ListingFacts & { body: string; hashtags: string[] }) {
  const price = priceLine(input);
  const facts = [
    `🛍️ ${input.title}`,
    price && `💰 Price: ${price}`,
    input.size && `📏 Size: ${input.size}`,
    input.condition && `✨ Condition: ${input.condition}`,
    `🚚 Delivery: ${taka(input.deliveryFee)} all over Bangladesh`,
    `💳 Payment: ${PAYMENT_TERMS}`,
    `📞 Order: ${input.phone} (Call/WhatsApp) or inbox us`,
    input.url && `🔗 ${input.url}`,
  ].filter(Boolean);

  return [
    input.body.trim(),
    facts.join("\n"),
    formatHashtags([...SHOP_HASHTAGS, ...input.hashtags]),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function composeInstagramPost(
  input: ListingFacts & { caption: string; hashtags: string[] },
) {
  const price = priceLine(input);
  const facts = [
    price && `💰 ${price}`,
    input.size && `📏 ${input.size}`,
    input.condition && `✨ ${input.condition}`,
    `🚚 ${taka(input.deliveryFee)} delivery all over Bangladesh`,
    `📩 DM or WhatsApp ${input.phone} to order`,
  ].filter(Boolean);

  return [
    input.caption.trim(),
    facts.join("\n"),
    formatHashtags([...SHOP_HASHTAGS, ...input.hashtags]),
  ]
    .filter(Boolean)
    .join("\n\n");
}
