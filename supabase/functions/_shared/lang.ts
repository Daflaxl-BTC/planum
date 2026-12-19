// supabase/functions/_shared/lang.ts
// Grobe Spracherkennung für Texte fremder Dienste (Plant.id). Die App zeigt nur Deutsch:
// Liefert ein Dienst trotz language=de Englisch, fällt der Text weg oder wird übersetzt.

const DE = new Set(("der die das und ist eine ein einer eines mit von für auf nicht sich auch wird werden " +
  "im in den dem des zu zum zur als bei aus nach oder wie wenn sie es sind wurde vor allem durch über unter").split(" "));
const EN = new Set(("the and is are with of for to on not this that it its be can from your should " +
  "which when while plant plants water soil light leaves may will").split(" "));

export function looksGerman(text: string | null | undefined): boolean {
  if (!text) return false;
  const words = text.toLowerCase().match(/[a-zäöüß]+/g) ?? [];
  let de = /[äöüß]/i.test(text) ? 2 : 0;
  let en = 0;
  for (const w of words) {
    if (DE.has(w)) de++;
    if (EN.has(w)) en++;
  }
  // Kurze Namen ohne Funktionswörter („Grauschimmel“, „Wurzelfäule“) zählen als deutsch,
  // solange kein englisches Funktionswort vorkommt.
  if (words.length <= 4) return en === 0 && (de > 0 || !/\b(deficiency|excess|damage|disease|rot|mites?|insects?|fungi|bacteria|virus|issue|mold|mildew|spot|burn)\b/i.test(text));
  return de > en;
}

// Krankheitsklassen von Plant.id (Gesundheitsanalyse) auf Deutsch. Plant.id liefert Namen und
// Details derzeit nur auf Englisch. Unbekannte Klassen zeigt die App neutral an.
const DISEASES: Record<string, string> = {
  "water excess or uneven watering": "Zu viel oder ungleichmäßig gegossen",
  "water excess": "Zu viel Wasser",
  "uneven watering": "Ungleichmäßig gegossen",
  "water deficiency": "Wassermangel",
  "water-related issue": "Problem mit der Wassergabe",
  "nutrient deficiency": "Nährstoffmangel",
  "nitrogen deficiency": "Stickstoffmangel",
  "iron deficiency": "Eisenmangel",
  "magnesium deficiency": "Magnesiummangel",
  "potassium deficiency": "Kaliummangel",
  "phosphorus deficiency": "Phosphormangel",
  "calcium deficiency": "Kalziummangel",
  "light excess": "Zu viel Licht",
  "light deficiency": "Zu wenig Licht",
  "sunburn": "Sonnenbrand",
  "sunscald": "Sonnenbrand",
  "cold damage": "Kälteschaden",
  "frost damage": "Frostschaden",
  "heat stress": "Hitzestress",
  "abiotic": "Umweltbedingter Schaden",
  "mechanical damage": "Mechanische Beschädigung",
  "senescence": "Natürliche Alterung",
  "dead plant": "Abgestorbene Pflanzenteile",
  "chlorosis": "Chlorose (Blattvergilbung)",
  "fungi": "Pilzbefall",
  "fungus": "Pilzbefall",
  "fungal disease": "Pilzkrankheit",
  "powdery mildew": "Echter Mehltau",
  "downy mildew": "Falscher Mehltau",
  "gray mold": "Grauschimmel",
  "grey mold": "Grauschimmel",
  "botrytis cinerea": "Grauschimmel",
  "rust": "Rost",
  "pucciniales": "Rost",
  "leaf spot": "Blattflecken",
  "leaf spots": "Blattflecken",
  "anthracnose": "Brennfleckenkrankheit",
  "root rot": "Wurzelfäule",
  "stem rot": "Stängelfäule",
  "oomycetes": "Eipilze",
  "chromista": "Eipilze",
  "bacteria": "Bakterienbefall",
  "bacterial disease": "Bakterienkrankheit",
  "virus": "Virusbefall",
  "viral disease": "Viruskrankheit",
  "animalia": "Tierische Schädlinge",
  "pests": "Schädlinge",
  "insecta": "Insektenbefall",
  "insects": "Insektenbefall",
  "mites": "Milben",
  "acari": "Milben",
  "spider mites": "Spinnmilben",
  "tetranychidae": "Spinnmilben",
  "aphids": "Blattläuse",
  "aphidoidea": "Blattläuse",
  "mealybugs": "Wollläuse",
  "pseudococcidae": "Wollläuse",
  "scale insects": "Schildläuse",
  "coccoidea": "Schildläuse",
  "thrips": "Thripse",
  "thysanoptera": "Thripse",
  "whiteflies": "Weiße Fliegen",
  "aleyrodidae": "Weiße Fliegen",
  "fungus gnats": "Trauermücken",
  "sciaridae": "Trauermücken",
  "slugs and snails": "Schnecken",
  "gastropoda": "Schnecken",
  "nematodes": "Fadenwürmer",
};

// Nur eindeutig deutsche Namen übernehmen (Umlaut, ß oder deutsches Funktionswort): Lateinische
// Gattungsnamen wie „Xylella“ sähen für looksGerman sonst deutsch aus.
function clearlyGerman(text: string): boolean {
  const words = text.toLowerCase().match(/[a-zäöüß]+/g) ?? [];
  return /[äöüß]/i.test(text) || words.some((w) => DE.has(w));
}

export function diseaseNameDe(name: string | null | undefined, localName?: string | null): string {
  if (localName && clearlyGerman(localName) && looksGerman(localName)) return localName.trim();
  const key = (name ?? "").toLowerCase().trim();
  return DISEASES[key] ?? (localName ? DISEASES[localName.toLowerCase().trim()] : undefined) ?? "Weitere Auffälligkeit";
}
