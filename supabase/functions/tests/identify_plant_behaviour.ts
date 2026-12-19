// Verhaltenstest für identify-plant mit nachgestellten Diensten (Plant.id, Anthropic, Supabase).
// Aufruf aus dem Repo-Wurzelverzeichnis:
//   deno run --no-config --allow-env --allow-read --allow-net=sb.local,plant.id,api.anthropic.com \\
//     supabase/functions/tests/identify_plant_behaviour.ts "file://$PWD/supabase/functions/identify-plant/index.ts"
const SB = "http://sb.local";
Deno.env.set("KINDWISE_API_KEY", "test-key");
Deno.env.set("ANTHROPIC_API_KEY", "test-key");
Deno.env.set("SUPABASE_URL", SB);
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");

type Scenario = { plantid: "ok" | "400" | "throw"; claude: "ok" | "401" | "unsicher" };
let scenario: Scenario = { plantid: "ok", claude: "ok" };
let calls: Record<string, number> = {};
let plantIdBody: any = null;
const hit = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
const J = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = async (input: any, init?: any) => {
  const req = input instanceof Request ? input : new Request(input, init);
  const url = new URL(req.url);
  if (url.hostname === "plant.id") {
    hit("plantid"); plantIdBody = JSON.parse(await req.text());
    if (scenario.plantid === "throw") throw new TypeError("network down");
    if (scenario.plantid === "400") return new Response("Unknown modifier: similar_images=false.", { status: 400 });
    return J({ result: { classification: { suggestions: [
      { name: "Monstera deliciosa", probability: 0.93, details: { common_names: ["Fensterblatt"], watering: { min: 2, max: 2 } } },
      { name: "Epipremnum aureum", probability: 0.04, details: { common_names: ["Efeutute"] } } ] } } });
  }
  if (url.hostname === "api.anthropic.com") {
    hit("claude");
    if (scenario.claude === "401") return J({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401);
    const scan = { source: "pflanze", scientific_name: "Ficus elastica Roxb.", cultivar: null, common_name_de: "Gummibaum", ean: null, label_text: null,
      confidence: scenario.claude === "unsicher" ? 0.35 : 0.82, alternatives: [{ scientific_name: "Ficus lyrata", confidence: 0.1 }, { scientific_name: "ficus elastica", confidence: 0.05 }] };
    return J({ id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text: JSON.stringify(scan) }], usage: { input_tokens: 900, output_tokens: 120 } });
  }
  if (url.origin === SB) {
    const p = url.pathname;
    if (p === "/auth/v1/user") return J({ id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "t@example.org" });
    if (p === "/rest/v1/rpc/consume_ai_quota") { hit("reserve"); return J([{ allowed: true, usage_id: 7, used: 1, quota: 50, resets_at: "2027-01-01T00:00:00Z", tier: "free" }]); }
    if (p === "/rest/v1/rpc/finish_ai_usage") { hit("finish"); return new Response(null, { status: 204 }); }
    if (p === "/rest/v1/rpc/release_ai_usage") { hit("release"); return new Response(null, { status: 204 }); }
    if (p === "/rest/v1/plant_species") {
      if (req.method === "POST") { hit("species_insert"); const row = JSON.parse(await req.text()); return J({ id: "sp-new", common_name_de: row.common_name_de, emoji: null }, 201); }
      const q = url.searchParams.get("scientific_name") ?? "";
      if (/monstera deliciosa/i.test(q)) return J({ id: "sp-monstera", common_name_de: "Fensterblatt", emoji: null, scientific_name: "Monstera deliciosa" });
      return new Response("null", { status: 200, headers: { "content-type": "application/json" } });
    }
  }
  throw new Error("unerwarteter Aufruf: " + req.method + " " + req.url);
};

let handler: (req: Request) => Promise<Response> = async () => new Response();
(Deno as any).serve = (h: any) => { handler = h; return { finished: Promise.resolve() }; };
await import(Deno.args[0]);

const img = await Deno.readTextFile(new URL("./img.b64", import.meta.url));
async function run(s: Scenario) {
  scenario = s; calls = {}; plantIdBody = null;
  const res = await handler(new Request("http://fn.local/identify-plant", { method: "POST",
    headers: { Authorization: "Bearer jwt", "content-type": "application/json" }, body: JSON.stringify({ image_base64: img }) }));
  return { status: res.status, body: await res.json() };
}
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, info: unknown = "") => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", name, cond ? "" : JSON.stringify(info)); };

let r = await run({ plantid: "ok", claude: "ok" });
ok("Plant.id antwortet: Vorschlag Monstera", r.body.suggestions?.[0]?.scientific_name === "Monstera deliciosa" && r.body.best_match_species_id === "sp-monstera", r.body);
ok("Anfrage ohne similar_images", plantIdBody && !("similar_images" in plantIdBody) && plantIdBody.classification_level === "species", plantIdBody && Object.keys(plantIdBody));
ok("kein Claude-Aufruf, Kontingent einmal verbucht", !calls.claude && calls.finish === 1 && !calls.release, calls);

r = await run({ plantid: "400", claude: "ok" });
ok("Plant.id 400: Claude übernimmt", r.status === 200 && !r.body.diag_error && r.body.suggestions?.[0]?.scientific_name === "Ficus elastica", r.body);
ok("Art angelegt und als bester Treffer", r.body.best_match_species_id === "sp-new" && calls.species_insert === 1, [r.body.best_match_species_id, calls]);
ok("Alternative ohne Dublette", r.body.suggestions.length === 2 && r.body.suggestions[1].scientific_name === "Ficus lyrata", r.body.suggestions.map((s: any) => s.scientific_name));
ok("Kontingent verbucht, nicht freigegeben", calls.claude === 1 && calls.finish === 1 && !calls.release, calls);

r = await run({ plantid: "throw", claude: "ok" });
ok("Plant.id nicht erreichbar: Claude übernimmt", !r.body.diag_error && r.body.suggestions.length > 0, r.body);

r = await run({ plantid: "400", claude: "unsicher" });
ok("unsichere Bestimmung legt keine Art an", !calls.species_insert && r.body.suggestions[0].species_id === null && r.body.best_match_species_id === null, [r.body, calls]);

r = await run({ plantid: "400", claude: "401" });
ok("beide Dienste gestört: verständlicher Fehler", r.status === 200 && typeof r.body.diag_error === "string" && r.body.suggestions.length === 0, r.body);
ok("Kontingent freigegeben", calls.release === 1 && !calls.finish, calls);

console.log(`${pass} bestanden, ${fail} fehlgeschlagen`);
Deno.exit(fail ? 1 : 0);
