// deno test supabase/functions/_shared/claude.test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { checkImage, costMicros, isValidGtin, sniffImage } from "./claude.ts";
import { sanitizeProfile } from "./speciesProfile.ts";

Deno.test("costMicros Haiku: 1000 in, 200 out, 800 cache read", () => {
  // 1000*0.10 + 200*0.50 + 800*0.01 = 100 + 100 + 8
  assertEquals(costMicros("claude-haiku-5-5", { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 800 }), 208);
});

Deno.test("costMicros Sonnet: Diagnose mit Bild", () => {
  // 2000*2 + 600*10 = 10000 Mikro-Dollar = 1 Cent
  assertEquals(costMicros("claude-sonnet-5-5", { input_tokens: 2000, output_tokens: 600 }), 10000);
});

Deno.test("costMicros Cache-Write zählt 1,25x", () => {
  assertEquals(costMicros("claude-haiku-5-5", { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 800 }), 100);
});

Deno.test("sniffImage erkennt JPEG/PNG/WebP, lehnt Rest ab", () => {
  assertEquals(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assertEquals(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "image/png");
  assertEquals(
    sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])),
    "image/webp",
  );
  assertEquals(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});

Deno.test("checkImage: zu kurz, kein Bild, ok", () => {
  assertEquals("error" in checkImage("abc"), true);
  const gif = btoa("GIF89a" + "x".repeat(200));
  assertEquals("error" in checkImage(gif), true);
  const jpeg = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0) + "x".repeat(200));
  const ok = checkImage(`data:image/jpeg;base64,${jpeg}`);
  assertEquals("error" in ok ? ok.error : ok.mediaType, "image/jpeg");
});

Deno.test("isValidGtin", () => {
  assertEquals(isValidGtin("4006381333931"), true); // EAN-13
  assertEquals(isValidGtin("4006381333932"), false);
  assertEquals(isValidGtin("96385074"), true); // EAN-8
  assertEquals(isValidGtin("12345"), false);
});

Deno.test("sanitizeProfile begrenzt Faktoren und filtert Regionen", () => {
  const p = sanitizeProfile({
    common_name_de: "Fensterblatt",
    native_regions: ["79", "80", "Mexiko", "999"],
    origin_summary: "Regenwälder Mittelamerikas",
    climate: { temp_min_c: 18 },
    care_profile: {
      water_days_base: 90,
      season_factor: { winter: 9, spring: 1, summer: 0.1, autumn: 1.2 },
      heating_factor: 0.2,
      light: "bright",
      humidity_need: "hoch",
      winter_rest_note: "",
      fertilize_note: "",
      common_mistakes: [],
    },
    confidence: 1.4,
  });
  assertEquals(p.native_regions, ["79", "80"]);
  assertEquals(p.care_profile.water_days_base, 30);
  assertEquals(p.care_profile.season_factor.winter, 3);
  assertEquals(p.care_profile.season_factor.summer, 0.4);
  assertEquals(p.care_profile.heating_factor, 0.6);
  assertEquals(p.ai_confidence, 1);
});
