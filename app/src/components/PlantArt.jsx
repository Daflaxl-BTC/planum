// Gezeichnete Pflanzen als Platzhalter, solange kein Foto vorliegt.
// Die Wuchsform folgt der Art, der Hintergrund dem Namen (stabil je Pflanze).

const LEAF = 'M0 0C9 -7 11 -24 0 -34C-11 -24 -9 -7 0 0Z'
const WIDE = 'M0 0C17 -5 21 -27 0 -40C-21 -27 -17 -5 0 0Z'
const BLADE = 'M0 0C5 -14 4 -40 0 -54C-4 -40 -5 -14 0 0Z'
const FROND = 'M0 0C7 -18 5 -42 0 -58C-3 -42 -4 -18 0 0Z'
const CHUB = 'M0 0C9 -4 9 -17 0 -24C-9 -17 -9 -4 0 0Z'

const FORMS = {
  sprout: [[LEAF, 60, 80, -32, 1.05], [LEAF, 60, 80, 30, 1.2], [LEAF, 60, 78, 0, 0.9]],
  monstera: [[WIDE, 60, 82, -42, 0.95, 1], [WIDE, 60, 82, 38, 1.05, 1], [WIDE, 60, 80, -4, 1.2, 1]],
  blades: [[BLADE, 60, 82, -22, 0.85], [BLADE, 60, 82, 20, 0.95], [BLADE, 60, 82, -9, 1.1], [BLADE, 60, 82, 8, 1.2], [BLADE, 60, 82, 0, 0.95]],
  palm: [[FROND, 60, 82, -58, 0.9], [FROND, 60, 82, 56, 0.95], [FROND, 60, 82, -30, 1.05], [FROND, 60, 82, 28, 1.1], [FROND, 60, 82, 0, 1.15]],
  tree: [[LEAF, 60, 46, -70, 0.7], [LEAF, 60, 46, 70, 0.7], [LEAF, 60, 56, -55, 0.8], [LEAF, 60, 56, 55, 0.8], [LEAF, 60, 40, -25, 0.8], [LEAF, 60, 40, 25, 0.8], [LEAF, 60, 36, 0, 0.75]],
  herb: [[CHUB, 48, 72, -40, 0.9], [CHUB, 72, 72, 40, 0.9], [CHUB, 54, 62, -25, 1], [CHUB, 66, 62, 25, 1], [CHUB, 60, 76, 0, 1], [CHUB, 60, 56, -8, 1.05], [CHUB, 50, 52, -30, 0.8], [CHUB, 70, 52, 30, 0.8]],
  fruit: [[LEAF, 60, 60, -60, 0.75], [LEAF, 60, 60, 58, 0.8], [LEAF, 60, 48, -35, 0.8], [LEAF, 60, 48, 35, 0.75], [LEAF, 60, 40, 0, 0.75]],
  succulent: [[CHUB, 60, 84, -72, 1.1], [CHUB, 60, 84, 72, 1.1], [CHUB, 60, 84, -46, 1.3], [CHUB, 60, 84, 46, 1.3], [CHUB, 60, 84, -20, 1.45], [CHUB, 60, 84, 20, 1.45], [CHUB, 60, 84, 0, 1.3]],
  vine: [[CHUB, 60, 80, -30, 1], [CHUB, 60, 80, 30, 1], [CHUB, 60, 78, 0, 1.1]],
}

const RULES = [
  [/monstera|philodendron|fensterblatt|alocasia|calathea|maranta|korbmarante|anthuri|spathiphyllum|einblatt/i, 'monstera'],
  [/sansevieria|dracaena trifasciata|bogenhanf|aloe|yucca|schwertlilie|chlorophytum|grünlilie|zamioculcas|glücksfeder|lauch|allium/i, 'blades'],
  [/palm|strelitzia|chamaedorea|howea|areca|dracaena|drachenbaum|farn|nephrolepis|cyperus/i, 'palm'],
  [/ficus|gummibaum|geigenfeige|schefflera|olea|olive|laurus|lorbeer|pachira|coffea|avocado|persea/i, 'tree'],
  [/ocimum|basilikum|mentha|minze|petroselinum|petersilie|thymus|thymian|salvia|salbei|rosmarin|salvia rosmarinus|coriandrum|origanum|melissa|pilea|ufopflanze|peperomia|kräuter/i, 'herb'],
  [/solanum|tomate|capsicum|paprika|chili|fragaria|erdbeer|citrus|zitrone|limette|orange|physalis|vaccinium|heidelbeer|gurke|cucumis|zucchini|aubergine/i, 'fruit'],
  [/echeveria|crassula|sedum|kaktus|cactus|opuntia|mammillaria|haworthia|sukkulent|sempervivum|kalanchoe|lithops|euphorbia/i, 'succulent'],
  [/epipremnum|efeutute|hedera|efeu|tradescantia|ceropegia|leuchterblume|hoya|scindapsus|senecio|erbsenpflanze|ampel/i, 'vine'],
]

const SCENES = [
  { bg: '#22302A', leaf: '#B9C8BC', leaf2: '#95A27E', pot: '#CB7748', rim: '#DD9C76' },
  { bg: '#E2D7C0', leaf: '#3A5146', leaf2: '#4A6455', pot: '#B9562F', rim: '#CB7748' },
  { bg: '#DCE4DD', leaf: '#2C3D35', leaf2: '#4A6455', pot: '#B9562F', rim: '#CB7748' },
  { bg: '#3A5146', leaf: '#DCE4DD', leaf2: '#B9C8BC', pot: '#DD9C76', rim: '#EBC2A8' },
]

function hash(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0
  return h
}

export function plantForm(text) {
  const t = text || ''
  for (const [re, form] of RULES) if (re.test(t)) return form
  return 'sprout'
}

export default function PlantArt({ name = '', species = '', className = '', rounded = 'rounded-2xl', hero = false }) {
  const form = plantForm(`${species} ${name}`)
  const scene = SCENES[hash(name || species || 'x') % SCENES.length]
  const leaves = FORMS[form]
  return (
    <div className={`${rounded} ${className} overflow-hidden flex items-end justify-center`} style={{ backgroundColor: scene.bg }} aria-hidden="true">
      <svg viewBox="0 6 120 114" className={hero ? 'h-[86%] w-auto mb-8' : 'w-full h-full'} preserveAspectRatio="xMidYMax meet">
        {form === 'vine' && (
          <g fill="none" stroke={scene.leaf2} strokeWidth="2" strokeLinecap="round">
            <path d="M46 82C30 84 26 96 30 112" /><path d="M74 82c16 2 20 14 16 30" />
          </g>
        )}
        {form === 'vine' && [[31, 92, -100], [28, 104, -80], [89, 92, 100], [92, 104, 80], [36, 86, -60], [84, 86, 60]].map(([x, y, a], i) => (
          <path key={`v${i}`} d={CHUB} fill={i % 2 ? scene.leaf : scene.leaf2} transform={`translate(${x} ${y}) rotate(${a}) scale(.62)`} />
        ))}
        {(form === 'tree' || form === 'fruit' || form === 'sprout') && (
          <path d={`M60 82V${form === 'sprout' ? 60 : 38}`} stroke={scene.leaf2} strokeWidth="2.6" strokeLinecap="round" />
        )}
        {leaves.map(([d, x, y, a, s, slit], i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${a}) scale(${s})`}>
            <path d={d} fill={i % 2 ? scene.leaf2 : scene.leaf} />
            {slit && (
              <g stroke={scene.bg} strokeWidth="2.4" strokeLinecap="round">
                <path d="M9 -16L17 -19" /><path d="M-9 -16L-17 -19" /><path d="M8 -26L14 -30" /><path d="M-8 -26L-14 -30" />
              </g>
            )}
          </g>
        ))}
        {form === 'fruit' && [[47, 62, 5.5], [72, 58, 6.5], [58, 70, 5]].map(([x, y, r], i) => (
          <circle key={`f${i}`} cx={x} cy={y} r={r} fill={i === 1 ? '#B9562F' : '#CB7748'} stroke={scene.bg} strokeWidth="1.2" />
        ))}
        <path d="M43 86h34l-3.6 21.5a4 4 0 0 1-4 3.5H50.6a4 4 0 0 1-4-3.5L43 86Z" fill={scene.pot} />
        <rect x="39.5" y="80" width="41" height="8" rx="3" fill={scene.rim} />
      </svg>
    </div>
  )
}

// Foto oder Zeichnung, je nachdem was vorliegt.
export function PlantImage({ plant, className = '', rounded = 'rounded-2xl', hero = false }) {
  const speciesText = `${plant?.species?.scientific_name ?? ''} ${plant?.species?.common_name_de ?? ''} ${plant?.detected_species_name ?? ''}`
  if (plant?.photo_url) {
    return <img src={plant.photo_url} alt={plant.nickname ?? 'Pflanze'} loading="lazy" className={`object-cover ${rounded} ${className}`} />
  }
  return <PlantArt name={plant?.nickname ?? ''} species={speciesText} className={className} rounded={rounded} hero={hero} />
}
