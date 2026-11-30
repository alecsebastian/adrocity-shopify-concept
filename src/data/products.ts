// Single source of truth for the catalogue. Imported by Astro pages (static HTML)
// and by the client bundle (cart, 3D labels). All brand content is fictional.

export type Level = 1 | 2 | 3 | 4 | 5;

export interface Sauce {
  slug: string;
  kind: 'sauce';
  no: string; // label number, e.g. "03"
  name: string;
  reading: number; // degrees on the Ironbow scale (brand device, not a measurement)
  level: Level;
  shu: string; // estimated Scoville, always labelled "est."
  price: number; // USD
  volume: string;
  colour: string; // brand colour for this reading, a point on the ironbow scale (UI, band)
  wax: string; // the seal: the reading's colour as it looks in real dipping wax
  ink: string; // text colour that sits on `colour`
  sauce: string; // the sauce's own colour inside the glass
  sauceDeep: string;
  heat: number; // 0..1 thermal render temperature
  chilli: 'fresno' | 'morita' | 'habanero' | 'bonnet' | 'reaper';
  tagline: string;
  description: string;
  notes: string[]; // tasting notes, three short words
  leads: string[]; // headline ingredients
  ingredients: string;
  pairings: string[];
  seed: number; // seeds the heat signature + wax drips so every bottle is unique
}

export interface Bundle {
  slug: string;
  kind: 'bundle';
  name: string;
  price: number;
  compareAt: number;
  volume: string;
  tagline: string;
  description: string;
  contains: string[];
}

export type Product = Sauce | Bundle;

export const sauces: Sauce[] = [
  {
    slug: 'cold-open',
    kind: 'sauce',
    no: '01',
    name: 'Cold Open',
    reading: 18,
    level: 1,
    shu: '2,500',
    price: 14,
    volume: '150 ml',
    colour: '#5B2A86',
    wax: '#5A2A80',
    ink: '#F6F1E6',
    sauce: '#9C1F3A',
    sauceDeep: '#4A0A1F',
    heat: 0.34,
    chilli: 'fresno',
    tagline: 'Floral, tart and bright.',
    description:
      'Our gentlest reading. Fermented Fresno chillies with hibiscus and blood orange, rounded off with a little wildflower honey. It is the bottle that ends up on everything, including breakfast.',
    notes: ['Floral', 'Tart', 'Bright'],
    leads: ['Fermented Fresno', 'Hibiscus', 'Blood orange', 'Wildflower honey'],
    ingredients:
      'Fermented Fresno chillies (41%), apple cider vinegar, blood orange juice, water, hibiscus, wildflower honey, garlic, sea salt.',
    pairings: ['Fried eggs', 'Tacos al pastor', 'A michelada', 'Vanilla ice cream, honestly'],
    seed: 11,
  },
  {
    slug: 'smoke-signal',
    kind: 'sauce',
    no: '02',
    name: 'Smoke Signal',
    reading: 41,
    level: 2,
    shu: '8,000',
    price: 14,
    volume: '150 ml',
    colour: '#A3246E',
    wax: '#952A63',
    ink: '#F6F1E6',
    sauce: '#5A1A12',
    sauceDeep: '#250805',
    heat: 0.5,
    chilli: 'morita',
    tagline: 'Deep, smoky, a little sweet.',
    description:
      'Chipotle morita, black garlic and a shot of cold brew coffee, simmered down with molasses. It tastes like a campfire that someone took seriously.',
    notes: ['Smoky', 'Savoury', 'Dark'],
    leads: ['Chipotle morita', 'Black garlic', 'Cold brew coffee', 'Molasses'],
    ingredients:
      'Water, chipotle morita chillies (22%), cider vinegar, tomato, black garlic, cold brew coffee, molasses, onion, sea salt, cumin.',
    pairings: ['Brisket', 'Black beans', 'Roast squash', 'A proper burger'],
    seed: 23,
  },
  {
    slug: 'red-shift',
    kind: 'sauce',
    no: '03',
    name: 'Red Shift',
    reading: 63,
    level: 3,
    shu: '40,000',
    price: 14,
    volume: '150 ml',
    colour: '#E0412B',
    wax: '#963824',
    ink: '#16110F',
    sauce: '#621203',
    sauceDeep: '#360703',
    heat: 0.66,
    chilli: 'habanero',
    tagline: 'The classic, rebuilt.',
    description:
      'Red habaneros fermented for six weeks with roasted tomato and garlic, then sharpened with cider vinegar. Clean heat that arrives fast and leaves politely.',
    notes: ['Clean', 'Fruity', 'Sharp'],
    leads: ['Fermented red habanero', 'Roasted tomato', 'Garlic', 'Cider vinegar'],
    ingredients:
      'Fermented red habanero chillies (38%), cider vinegar, roasted tomato, water, garlic, onion, sea salt.',
    pairings: ['Wings', 'Pizza', 'Fried rice', 'A Bloody Mary'],
    seed: 37,
  },
  {
    slug: 'afterglow',
    kind: 'sauce',
    no: '04',
    name: 'Afterglow',
    reading: 82,
    level: 4,
    shu: '120,000',
    price: 15,
    volume: '150 ml',
    colour: '#F2A01E',
    wax: '#DB9128',
    ink: '#16110F',
    sauce: '#E58A0C',
    sauceDeep: '#8A3A02',
    heat: 0.82,
    chilli: 'bonnet',
    tagline: 'Fruit first, then the climb.',
    description:
      'Scotch bonnets and charred pineapple up front, turmeric and toasted mustard seed underneath. The heat builds slowly and stays for a while, hence the name.',
    notes: ['Tropical', 'Earthy', 'Slow'],
    leads: ['Scotch bonnet', 'Charred pineapple', 'Turmeric', 'Toasted mustard seed'],
    ingredients:
      'Scotch bonnet chillies (34%), charred pineapple, cider vinegar, water, carrot, turmeric, mustard seed, lime juice, allspice, sea salt.',
    pairings: ['Jerk chicken', 'Fish tacos', 'Grilled halloumi', 'Rice and peas'],
    seed: 41,
  },
  {
    slug: 'white-hot',
    kind: 'sauce',
    no: '05',
    name: 'White Hot',
    reading: 99,
    level: 5,
    shu: '350,000',
    price: 16,
    volume: '150 ml',
    colour: '#F4EEE2',
    wax: '#ECE5D6',
    ink: '#16110F',
    sauce: '#8E0F0B',
    sauceDeep: '#3A0403',
    heat: 0.97,
    chilli: 'reaper',
    tagline: 'Use it by the drop.',
    description:
      'Carolina Reaper with black lime, umeboshi plum and smoked salt. Sour, salty and genuinely savage. Hotter than red is white, so this one wears white wax. We mean the drop.',
    notes: ['Sour', 'Salty', 'Savage'],
    leads: ['Carolina Reaper', 'Black lime', 'Umeboshi plum', 'Smoked salt'],
    ingredients:
      'Carolina Reaper chillies (30%), rice vinegar, water, umeboshi plum, black lime, garlic, smoked sea salt.',
    pairings: ['One drop in ramen', 'A spoon of chilli con carne', 'Bone broth', 'A dare'],
    seed: 59,
  },
];

export const bundle: Bundle = {
  slug: 'full-spectrum',
  kind: 'bundle',
  name: 'The Full Spectrum',
  price: 64,
  compareAt: 73,
  volume: '5 x 150 ml',
  tagline: 'All five readings, 18° to 99°.',
  description:
    'Every point on the Ironbow scale in one box, ordered from coolest to hottest. Start at Cold Open, work your way up, and find out where you stop.',
  contains: sauces.map((s) => s.slug),
};

export const products: Product[] = [...sauces, bundle];

export const bySlug = (slug: string): Product | undefined => products.find((p) => p.slug === slug);
export const sauceBySlug = (slug: string): Sauce | undefined => sauces.find((s) => s.slug === slug);

export const money = (n: number) => `$${n.toFixed(n % 1 ? 2 : 0)}`;

// Purchase options. "3 pack" is three of the same sauce at a small saving.
export const options = [
  { id: 'single', label: '1 bottle', mult: 1, discount: 0 },
  { id: 'triple', label: '3 bottles', mult: 3, discount: 0.1 },
] as const;
export type OptionId = (typeof options)[number]['id'];

export const priceFor = (p: Product, opt: OptionId = 'single') => {
  if (p.kind === 'bundle') return p.price;
  const o = options.find((x) => x.id === opt)!;
  return Math.round(p.price * o.mult * (1 - o.discount) * 100) / 100;
};

// The ironbow colour map. Stops are positions 0..1 on the heat scale.
export const IRONBOW: [number, string][] = [
  [0.0, '#05030A'],
  [0.14, '#1C0B3A'],
  [0.3, '#5B2A86'],
  [0.46, '#A3246E'],
  [0.62, '#E0412B'],
  [0.76, '#F2A01E'],
  [0.9, '#FFE9A8'],
  [1.0, '#FFFFFF'],
];
