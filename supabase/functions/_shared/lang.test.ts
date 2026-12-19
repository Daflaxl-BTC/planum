import { assertEquals } from "jsr:@std/assert@1";
import { diseaseNameDe, looksGerman } from "./lang.ts";

Deno.test("Wikipedia-Beschreibung deutsch", () => {
  assertEquals(looksGerman("Dracaena fragrans ist eine Pflanzenart aus der Gattung der Drachenbäume (Dracaena) in der Familie der Spargelgewächse."), true);
});
Deno.test("Englische Beschreibung erkannt", () => {
  assertEquals(looksGerman("Dracaena fragrans is a flowering plant species that is native throughout tropical Africa, from Sudan south to Mozambique."), false);
  assertEquals(looksGerman("Watering this plant properly is crucial for its health. It prefers to be kept in moderately moist soil."), false);
});
Deno.test("Kurze Namen", () => {
  assertEquals(looksGerman("Grauschimmel"), true);
  assertEquals(looksGerman("Wurzelfäule"), true);
  assertEquals(looksGerman("water deficiency"), false);
  assertEquals(looksGerman("root rot"), false);
});
Deno.test("Krankheiten auf Deutsch", () => {
  assertEquals(diseaseNameDe("water excess or uneven watering", "water excess or uneven watering"), "Zu viel oder ungleichmäßig gegossen");
  assertEquals(diseaseNameDe("Fungi"), "Pilzbefall");
  assertEquals(diseaseNameDe("Pseudococcidae", "mealybugs"), "Wollläuse");
  assertEquals(diseaseNameDe("Xylella fastidiosa", "Xylella"), "Weitere Auffälligkeit");
  assertEquals(diseaseNameDe("Botrytis cinerea", "Grauschimmel"), "Grauschimmel");
  assertEquals(diseaseNameDe("Leaf spot", "Blattflecken durch Pilze"), "Blattflecken durch Pilze");
});
