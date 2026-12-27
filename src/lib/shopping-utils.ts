export const SHOPPING_AISLE_ICONS: Record<string, string> = {
  Manav: '🥦',
  Kasap: '🥩',
  Fırın: '🥖',
  'Süt & Kahvaltılık': '🧀',
  'Temel Gıda': '🌾',
  Market: '🛒',
  Aktariye: '🌿',
  Temizlik: '🧼',
  'Kişisel Bakım': '🧴',
  Eczane: '💊',
  Diğer: '📦',
};

export const SHOPPING_AISLE_OPTIONS = [
  'Manav',
  'Kasap',
  'Fırın',
  'Süt & Kahvaltılık',
  'Temel Gıda',
  'Market',
  'Aktariye',
  'Temizlik',
  'Kişisel Bakım',
  'Eczane',
  'Diğer',
] as const;

export function normalizeTurkishText(value: string): string {
  return value.toLocaleLowerCase('tr-TR');
}

const MANAV_WORDS = [
  'domates',
  'salatalık',
  'biber',
  'patates',
  'soğan',
  'sarımsak',
  'marul',
  'havuç',
  'patlıcan',
  'kabak',
  'roka',
  'tere',
  'dereotu',
  'semizotu',
  'maydanoz',
  'ıspanak',
  'pazı',
  'brokoli',
  'karnabahar',
  'lahana',
  'pırasa',
  'kereviz',
  'enginar',
  'taze fasulye',
  'bezelye',
  'bamya',
  'turp',
  'pancar',
  'mantar',
  'avokado',
  'zencefil',
  'elma',
  'muz',
  'portakal',
  'mandalina',
  'limon',
  'greyfurt',
  'çilek',
  'üzüm',
  'armut',
  'şeftali',
  'kayısı',
  'kiraz',
  'vişne',
  'karpuz',
  'kavun',
  'nar',
  'kivi',
  'erik',
  'ayva',
  'incir',
];

const FIRIN_WORDS = [
  'ekmek',
  'simit',
  'poğaça',
  'börek',
  'pide',
  'lavaş',
  'baget',
  'yufka',
];

const KASAP_WORDS = [
  'kıyma',
  'kuşbaşı',
  'antrikot',
  'bonfile',
  'biftek',
  'tavuk',
  'hindi',
  'pirzola',
  'köfte',
  'sucuk',
  'sosis',
  'salam',
  'pastırma',
  'balık',
  'somon',
  'levrek',
  'çipura',
  'hamsi',
];

const SUT_WORDS = [
  'süt',
  'peynir',
  'yoğurt',
  'tereyağı',
  'yumurta',
  'zeytin',
  'kefir',
  'ayran',
  'kaymak',
  'kaşar',
  'labne',
  'lor',
  'tulum',
];

const TEMEL_GIDA_WORDS = [
  'pirinç',
  'bulgur',
  'makarna',
  'şehriye',
  'erişte',
  'glutensiz un',
  'tam buğday un',
  'badem unu',
  'nohut unu',
  'un',
  'mercimek',
  'nohut',
  'kuru fasulye',
  'barbunya',
  'bakliyat',
  'sıvı yağ',
  'zeytinyağı',
  'ayçiçek yağı',
  'salça',
  'şeker',
  'tuz',
  'sirke',
  'nar ekşisi',
  'çay',
  'kahve',
];

const TEMIZLIK_WORDS = [
  'deterjan',
  'çamaşır suyu',
  'bulaşık',
  'yumuşatıcı',
  'peçete',
  'kağıt havlu',
  'sünger',
  'çöp poşeti',
  'yüzey temizleyici',
];

const BAKIM_WORDS = [
  'şampuan',
  'saç kremi',
  'sabun',
  'diş macunu',
  'diş fırçası',
  'deodorant',
  'tuvalet kağıdı',
  'ıslak mendil',
  'tıraş',
  'duş jeli',
];

const AKTARIYE_WORDS = [
  'ceviz',
  'fındık',
  'badem',
  'fıstık',
  'kaju',
  'yulaf',
  'chia',
  'kinoa',
  'keten tohumu',
  'çörekotu',
  'çörek otu',
  'susam',
  'haşhaş',
  'baharat',
  'kekik',
  'nane',
  'kimyon',
  'karabiber',
  'kırmızı biber',
  'pul biber',
  'sumak',
  'zerdeçal',
  'tarçın',
  'karanfil',
  'ıhlamur',
  'adaçayı',
  'papatya',
];

const ECZANE_WORDS = [
  'vitamin',
  'aspirin',
  'parol',
  'şurup',
  'krem',
  'bandaj',
  'yara bandı',
  'takviye',
  'probiyotik',
  'magnezyum',
  'omega',
];

export function inferShoppingAisle(name: string): string {
  const nameLower = normalizeTurkishText(name.trim());
  if (!nameLower) return 'Market';

  if (MANAV_WORDS.some((w) => nameLower.includes(w))) return 'Manav';
  if (FIRIN_WORDS.some((w) => nameLower.includes(w))) return 'Fırın';
  if (KASAP_WORDS.some((w) => nameLower.includes(w))) return 'Kasap';
  if (SUT_WORDS.some((w) => nameLower.includes(w))) return 'Süt & Kahvaltılık';
  if (AKTARIYE_WORDS.some((w) => nameLower.includes(w))) return 'Aktariye';
  if (TEMEL_GIDA_WORDS.some((w) => nameLower.includes(w))) return 'Temel Gıda';
  if (TEMIZLIK_WORDS.some((w) => nameLower.includes(w))) return 'Temizlik';
  if (BAKIM_WORDS.some((w) => nameLower.includes(w))) return 'Kişisel Bakım';
  if (ECZANE_WORDS.some((w) => nameLower.includes(w))) return 'Eczane';

  return 'Market';
}

export function parseQuickShoppingItem(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let name = trimmed;
  let quantity = '1';
  let unit = 'adet';

  // Pattern matching: "Süt 2 litre", "Elma 1.5 kg", "Ekmek 3 adet", "Peynir 500 gr"
  const match = trimmed.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*(kg|kilo|gram|gr|g|litre|lt|l|adet|paket|kutu|demet|tane)?$/i);
  if (match) {
    name = match[1].trim();
    quantity = match[2].replace(',', '.');
    if (match[3]) {
      const u = normalizeTurkishText(match[3]);
      if (['kg', 'kilo'].includes(u)) unit = 'kg';
      else if (['gram', 'gr', 'g'].includes(u)) unit = 'gram';
      else if (['litre', 'lt', 'l'].includes(u)) unit = 'litre';
      else if (['paket'].includes(u)) unit = 'paket';
      else if (['kutu'].includes(u)) unit = 'kutu';
      else if (['demet'].includes(u)) unit = 'demet';
      else unit = 'adet';
    }
  }

  return {
    name,
    quantity,
    unit,
    category: inferShoppingAisle(name),
  };
}
