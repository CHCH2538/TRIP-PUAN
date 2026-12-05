/**
 * A Trip's 3-letter code, shown big on its poster and tile. It is suggested from the destination's
 * main airport (Mumbai → BOM) and follows the destination until the Trip creator types their own.
 * Used in the browser (live suggestion) and on the server (validation), so no server-only imports.
 */
import type { Locale } from "@/strings/locale";

export function isTripCode(value: string): boolean {
  return /^[A-Z]{3}$/.test(value);
}

/**
 * Places Thai groups often travel to, with English and Thai names, and their main airport.
 * A city with no airport of its own uses the one travellers fly into (Kyoto → KIX).
 */
export const PLACES: ReadonlyArray<[code: string, names: ReadonlyArray<string>]> = [
  // Thailand
  ["BKK", ["bangkok", "กรุงเทพ", "กทม"]],
  ["CNX", ["chiang mai", "เชียงใหม่"]],
  ["CEI", ["chiang rai", "เชียงราย"]],
  ["HKT", ["phuket", "ภูเก็ต"]],
  ["KBV", ["krabi", "กระบี่", "phi phi", "พีพี", "ao nang", "อ่าวนาง"]],
  ["USM", ["samui", "สมุย", "koh tao", "เกาะเต่า", "phangan", "พะงัน"]],
  ["HDY", ["hat yai", "หาดใหญ่", "songkhla", "สงขลา"]],
  ["UTH", ["udon thani", "อุดร"]],
  ["KKC", ["khon kaen", "ขอนแก่น"]],
  ["UBP", ["ubon", "อุบล"]],
  ["URT", ["surat thani", "สุราษฎร์"]],
  ["TST", ["trang", "ตรัง"]],
  ["NST", ["nakhon si thammarat", "นครศรีธรรมราช"]],
  ["NNT", ["nan", "น่าน"]],
  ["PHS", ["phitsanulok", "พิษณุโลก"]],
  ["LOE", ["loei", "เลย"]],
  ["HHQ", ["hua hin", "หัวหิน"]],
  ["UTP", ["pattaya", "พัทยา"]],
  ["HGN", ["mae hong son", "แม่ฮ่องสอน", "pai", "ปาย"]],
  ["THS", ["sukhothai", "สุโขทัย"]],
  ["LPT", ["lampang", "ลำปาง"]],
  ["UNN", ["ranong", "ระนอง"]],
  ["BFV", ["buriram", "บุรีรัมย์"]],
  ["KOP", ["nakhon phanom", "นครพนม"]],
  ["SNO", ["sakon nakhon", "สกลนคร"]],
  ["PRH", ["phrae", "แพร่"]],
  ["TDX", ["trat", "ตราด", "koh chang", "เกาะช้าง", "koh kood", "เกาะกูด"]],
  ["CJM", ["chumphon", "ชุมพร"]],
  // East Asia
  ["HND", ["tokyo", "โตเกียว", "japan", "ญี่ปุ่น"]],
  ["KIX", ["osaka", "โอซากะ", "โอซาก้า", "kyoto", "เกียวโต", "nara", "นารา"]],
  ["CTS", ["sapporo", "ซัปโปโร", "hokkaido", "ฮอกไกโด"]],
  ["FUK", ["fukuoka", "ฟุกุโอกะ"]],
  ["NGO", ["nagoya", "นาโงยะ", "นาโกย่า"]],
  ["OKA", ["okinawa", "โอกินาวะ", "โอกินาว่า"]],
  ["ICN", ["seoul", "โซล", "korea", "เกาหลี"]],
  ["PUS", ["busan", "ปูซาน"]],
  ["CJU", ["jeju", "เชจู"]],
  ["TPE", ["taipei", "ไทเป", "taiwan", "ไต้หวัน"]],
  ["KHH", ["kaohsiung", "เกาสง"]],
  ["HKG", ["hong kong", "ฮ่องกง"]],
  ["MFM", ["macau", "macao", "มาเก๊า"]],
  ["PVG", ["shanghai", "เซี่ยงไฮ้"]],
  ["PEK", ["beijing", "ปักกิ่ง", "china", "จีน"]],
  ["TFU", ["chengdu", "เฉิงตู"]],
  ["KMG", ["kunming", "คุนหมิง"]],
  ["CAN", ["guangzhou", "กวางโจว"]],
  ["SZX", ["shenzhen", "เซินเจิ้น"]],
  ["XIY", ["xi'an", "xian", "ซีอาน"]],
  ["CKG", ["chongqing", "ฉงชิ่ง"]],
  ["UBN", ["ulaanbaatar", "อูลานบาตอร์", "mongolia", "มองโกเลีย"]],
  // Southeast Asia
  ["SIN", ["singapore", "สิงคโปร์"]],
  ["KUL", ["kuala lumpur", "กัวลาลัมเปอร์", "malaysia", "มาเลเซีย"]],
  ["PEN", ["penang", "ปีนัง"]],
  ["LGK", ["langkawi", "ลังกาวี"]],
  ["BKI", ["kota kinabalu", "โกตากินาบาลู"]],
  ["DPS", ["bali", "บาหลี"]],
  ["CGK", ["jakarta", "จาการ์ตา"]],
  ["HAN", ["hanoi", "ฮานอย", "sapa", "ซาปา"]],
  ["SGN", ["ho chi minh", "saigon", "โฮจิมินห์", "ไซ่ง่อน"]],
  ["DAD", ["da nang", "danang", "ดานัง", "hoi an", "ฮอยอัน"]],
  ["PQC", ["phu quoc", "ฟูก๊วก"]],
  ["CXR", ["nha trang", "ญาจาง"]],
  ["VTE", ["vientiane", "เวียงจันทน์"]],
  ["LPQ", ["luang prabang", "หลวงพระบาง"]],
  // Phnom Penh's flights moved from PNH to the new Techo airport in 2025.
  ["KTI", ["phnom penh", "พนมเปญ"]],
  ["SAI", ["siem reap", "เสียมราฐ", "angkor", "นครวัด"]],
  ["RGN", ["yangon", "ย่างกุ้ง"]],
  ["MNL", ["manila", "มะนิลา"]],
  ["CEB", ["cebu", "เซบู"]],
  ["MPH", ["boracay", "โบราไกย์"]],
  // South Asia and the Middle East
  ["BOM", ["mumbai", "มุมไบ"]],
  ["DEL", ["delhi", "เดลี", "agra", "อักรา"]],
  ["BLR", ["bangalore", "bengaluru", "บังกาลอร์"]],
  ["CCU", ["kolkata", "โกลกาตา"]],
  ["MAA", ["chennai", "เจนไน"]],
  ["GOI", ["goa", "กัว"]],
  ["IXL", ["leh", "ladakh", "เลห์", "ลาดักห์"]],
  ["KTM", ["kathmandu", "กาฐมาณฑุ", "nepal", "เนปาล"]],
  ["PBH", ["bhutan", "ภูฏาน", "paro", "พาโร"]],
  ["CMB", ["colombo", "โคลัมโบ", "sri lanka", "ศรีลังกา"]],
  ["MLE", ["maldives", "มัลดีฟส์", "male"]],
  ["DXB", ["dubai", "ดูไบ"]],
  ["AUH", ["abu dhabi", "อาบูดาบี"]],
  ["DOH", ["doha", "โดฮา", "qatar", "กาตาร์"]],
  ["IST", ["istanbul", "อิสตันบูล", "turkey", "ตุรกี"]],
  ["NAV", ["cappadocia", "คัปปาโดเกีย"]],
  ["CAI", ["cairo", "ไคโร", "egypt", "อียิปต์"]],
  ["ALA", ["almaty", "อัลมาตี", "kazakhstan", "คาซัคสถาน"]],
  ["TBS", ["tbilisi", "ทบิลิซี", "georgia", "จอร์เจีย"]],
  // Europe
  ["LHR", ["london", "ลอนดอน", "england", "อังกฤษ"]],
  ["CDG", ["paris", "ปารีส", "france", "ฝรั่งเศส"]],
  ["FCO", ["rome", "โรม", "italy", "อิตาลี"]],
  ["MXP", ["milan", "มิลาน"]],
  ["VCE", ["venice", "เวนิส"]],
  ["FLR", ["florence", "ฟลอเรนซ์"]],
  ["BCN", ["barcelona", "บาร์เซโลนา"]],
  ["MAD", ["madrid", "มาดริด", "spain", "สเปน"]],
  ["AMS", ["amsterdam", "อัมสเตอร์ดัม", "netherlands", "เนเธอร์แลนด์"]],
  ["BER", ["berlin", "เบอร์ลิน", "germany", "เยอรมนี"]],
  ["MUC", ["munich", "มิวนิก"]],
  ["FRA", ["frankfurt", "แฟรงก์เฟิร์ต"]],
  ["ZRH", ["zurich", "ซูริก", "switzerland", "สวิตเซอร์แลนด์", "สวิส"]],
  ["GVA", ["geneva", "เจนีวา"]],
  ["VIE", ["vienna", "เวียนนา", "austria", "ออสเตรีย"]],
  ["PRG", ["prague", "ปราก", "czech", "เช็ก"]],
  ["BUD", ["budapest", "บูดาเปสต์", "hungary", "ฮังการี"]],
  ["ATH", ["athens", "เอเธนส์", "greece", "กรีซ"]],
  ["JTR", ["santorini", "ซานโตรินี"]],
  ["LIS", ["lisbon", "ลิสบอน", "portugal", "โปรตุเกส"]],
  ["KEF", ["reykjavik", "เรคยาวิก", "iceland", "ไอซ์แลนด์"]],
  ["HEL", ["helsinki", "เฮลซิงกิ", "finland", "ฟินแลนด์"]],
  ["RVN", ["rovaniemi", "โรวาเนียมิ", "lapland", "แลปแลนด์"]],
  ["ARN", ["stockholm", "สตอกโฮล์ม", "sweden", "สวีเดน"]],
  ["CPH", ["copenhagen", "โคเปนเฮเกน", "denmark", "เดนมาร์ก"]],
  ["OSL", ["oslo", "ออสโล", "norway", "นอร์เวย์"]],
  ["TOS", ["tromso", "ทรอมโซ", "tromsø"]],
  // The Americas and Oceania
  ["JFK", ["new york", "นิวยอร์ก"]],
  ["LAX", ["los angeles", "ลอสแองเจลิส", "แอลเอ"]],
  ["SFO", ["san francisco", "ซานฟรานซิสโก"]],
  ["LAS", ["las vegas", "ลาสเวกัส"]],
  ["SEA", ["seattle", "ซีแอตเทิล"]],
  ["ORD", ["chicago", "ชิคาโก"]],
  ["HNL", ["honolulu", "hawaii", "ฮาวาย", "โฮโนลูลู"]],
  ["YVR", ["vancouver", "แวนคูเวอร์"]],
  ["YYZ", ["toronto", "โตรอนโต", "canada", "แคนาดา"]],
  ["SYD", ["sydney", "ซิดนีย์", "australia", "ออสเตรเลีย"]],
  ["MEL", ["melbourne", "เมลเบิร์น"]],
  ["PER", ["perth", "เพิร์ท"]],
  ["BNE", ["brisbane", "บริสเบน"]],
  ["AKL", ["auckland", "โอ๊คแลนด์", "new zealand", "นิวซีแลนด์"]],
  ["ZQN", ["queenstown", "ควีนส์ทาวน์"]],
  ["CHC", ["christchurch", "ไครสต์เชิร์ช"]],
];

/**
 * The Thai name of an airport, where travellers know it by a name other than its city's (Tokyo →
 * ฮาเนดะ). Any other airport is called by its city's Thai name, the first Thai name in PLACES.
 * A city's second airport (DMK, NRT, ITM, GMP) is only named here, for the destination search.
 */
export const AIRPORT_NAMES: Readonly<Record<string, string>> = {
  BKK: "สุวรรณภูมิ",
  DMK: "ดอนเมือง",
  UTP: "อู่ตะเภา",
  HND: "ฮาเนดะ",
  NRT: "นาริตะ",
  KIX: "คันไซ",
  ITM: "อิตามิ",
  CTS: "นิวชิโตเสะ",
  NGO: "ชูบุ",
  OKA: "นาฮะ",
  ICN: "อินชอน",
  GMP: "กิมโป",
  PUS: "กิมแฮ",
  TPE: "เถาหยวน",
  PVG: "ผู่ตง",
  TFU: "เทียนฝู่",
  KMG: "ฉางสุ่ย",
  CAN: "ไป๋หยุน",
  SZX: "เป่าอัน",
  XIY: "เสียนหยาง",
  CKG: "เจียงเป่ย",
  UBN: "เจงกิสข่าน",
  SIN: "ชางงี",
  DPS: "งูระห์ไร",
  CGK: "ซูการ์โน-ฮัตตา",
  HAN: "โหน่ยบ่าย",
  SGN: "เตินเซินเญิ้ต",
  CXR: "กามรัญ",
  VTE: "วัดไต",
  MNL: "นินอย อากีโน",
  CEB: "มักตัน-เซบู",
  MPH: "กาติกลัน",
  BOM: "ฉัตรปติ ศิวาจี",
  DEL: "อินทิรา คานธี",
  KTM: "ตรีภูวัน",
  PBH: "พาโร",
  CMB: "บันดารนายเก",
  MLE: "เวลานา",
  DOH: "ฮาหมัด",
  NAV: "เนฟเชฮีร์",
  LHR: "ฮีทโธรว์",
  CDG: "ชาร์ล เดอ โกล",
  FCO: "ฟีอูมีชีโน",
  MXP: "มัลเปนซา",
  VCE: "มาร์โค โปโล",
  AMS: "สคิปโฮล",
  KEF: "เคฟลาวิก",
  ARN: "อาร์ลันดา",
  JFK: "เจเอฟเค",
  ORD: "โอแฮร์",
  YYZ: "เพียร์สัน",
};

/** The same airports in English (SUC-30), where the name isn't the city's. */
const AIRPORT_NAMES_EN: Readonly<Record<string, string>> = {
  BKK: "Suvarnabhumi",
  UTP: "U-Tapao",
  HND: "Haneda",
  KIX: "Kansai",
  CTS: "New Chitose",
  NGO: "Chubu",
  OKA: "Naha",
  ICN: "Incheon",
  PUS: "Gimhae",
  TPE: "Taoyuan",
  PVG: "Pudong",
  TFU: "Tianfu",
  KMG: "Changshui",
  CAN: "Baiyun",
  SZX: "Bao'an",
  XIY: "Xianyang",
  CKG: "Jiangbei",
  UBN: "Chinggis Khaan",
  SIN: "Changi",
  DPS: "Ngurah Rai",
  CGK: "Soekarno-Hatta",
  HAN: "Noi Bai",
  SGN: "Tan Son Nhat",
  CXR: "Cam Ranh",
  VTE: "Wattay",
  MNL: "Ninoy Aquino",
  CEB: "Mactan-Cebu",
  MPH: "Caticlan",
  BOM: "Chhatrapati Shivaji",
  DEL: "Indira Gandhi",
  KTM: "Tribhuvan",
  PBH: "Paro",
  CMB: "Bandaranaike",
  MLE: "Velana",
  DOH: "Hamad",
  NAV: "Nevsehir",
  LHR: "Heathrow",
  CDG: "Charles de Gaulle",
  FCO: "Fiumicino",
  MXP: "Malpensa",
  VCE: "Marco Polo",
  AMS: "Schiphol",
  KEF: "Keflavik",
  ARN: "Arlanda",
  JFK: "JFK",
  ORD: "O'Hare",
  YYZ: "Pearson",
};

const isLatin = (name: string) => /^[a-z' ]+$/.test(name);
const isThai = (name: string) => /[฀-๿]/.test(name);
const titleCase = (name: string) => name.replace(/(^|[ '-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Names of whole countries. A country says less than a city, so it only counts when the text has no
 * city (SUC-68: "Munich, Germany" is MUC, not BER). A region such as Lapland or Hawaii is not one.
 */
export const COUNTRY_NAMES: ReadonlySet<string> = new Set([
  "japan", "ญี่ปุ่น", "korea", "เกาหลี", "taiwan", "ไต้หวัน", "china", "จีน", "mongolia", "มองโกเลีย",
  "malaysia", "มาเลเซีย", "nepal", "เนปาล", "bhutan", "ภูฏาน", "sri lanka", "ศรีลังกา", "maldives", "มัลดีฟส์",
  "qatar", "กาตาร์", "turkey", "ตุรกี", "egypt", "อียิปต์", "kazakhstan", "คาซัคสถาน", "georgia", "จอร์เจีย",
  "england", "อังกฤษ", "france", "ฝรั่งเศส", "italy", "อิตาลี", "spain", "สเปน", "netherlands", "เนเธอร์แลนด์",
  "germany", "เยอรมนี", "switzerland", "สวิตเซอร์แลนด์", "สวิส", "austria", "ออสเตรีย", "czech", "เช็ก",
  "hungary", "ฮังการี", "greece", "กรีซ", "portugal", "โปรตุเกส", "iceland", "ไอซ์แลนด์", "finland", "ฟินแลนด์",
  "sweden", "สวีเดน", "denmark", "เดนมาร์ก", "norway", "นอร์เวย์", "canada", "แคนาดา", "australia", "ออสเตรเลีย",
  "new zealand", "นิวซีแลนด์",
]);

/** Every name: cities before countries, then longest first, so "chiang rai" wins over a name inside it. */
const MATCHERS = PLACES.flatMap(([code, names]) =>
  names.map((name) => ({
    code,
    country: COUNTRY_NAMES.has(name),
    length: name.length,
    test: isLatin(name)
      ? (text: string) => new RegExp(`(^|[^a-z])${escape(name)}([^a-z]|$)`).test(text)
      : (text: string) => text.includes(name),
  })),
).sort((a, b) => Number(a.country) - Number(b.country) || b.length - a.length);

const normalized = (destination: string) => destination.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const airportIn = (text: string) => (text ? (MATCHERS.find((m) => m.test(text))?.code ?? null) : null);

/** The suggested code for a destination, or null when there is nothing sensible to suggest. */
export function suggestTripCode(destination: string): string | null {
  const text = normalized(destination);
  if (!text) return null;
  const code = airportIn(text);
  if (code) return code;
  const letters = text.replace(/[^a-z]/g, "");
  return letters.length >= 3 ? letters.slice(0, 3).toUpperCase() : null;
}

/**
 * Where suggestTripCode's code comes from: the airport and the city it serves, in Thai
 * (โตเกียว → ฮาเนดะ, โตเกียว) or English (Haneda, Tokyo). Null when the code is not an airport's (the
 * first three letters).
 */
export function tripCodeAirport(destination: string, locale: Locale = "th"): { airport: string; city: string } | null {
  const code = airportIn(normalized(destination));
  const names = PLACES.find(([c]) => c === code)?.[1];
  if (!code || !names) return null;
  if (locale === "en") {
    const english = names.find((name) => !isThai(name));
    if (!english) return null;
    const city = titleCase(english);
    return { airport: AIRPORT_NAMES_EN[code] ?? city, city };
  }
  const city = names.find((name) => !isLatin(name));
  if (!city) return null;
  return { airport: AIRPORT_NAMES[code] ?? city, city };
}

export type CodeState = { code: string; typed: boolean };

/**
 * The code after the destination changes: it follows the suggestion until the creator types
 * their own; a typed code stays. When nothing can be suggested, the last code stays.
 */
export function followDestination(state: CodeState, destination: string): CodeState {
  if (state.typed) return state;
  return { code: suggestTripCode(destination) ?? state.code, typed: false };
}
