import { CameraIcon, DropletIcon, FlaskIcon, MistIcon, RepotIcon, ScissorsIcon } from '../components/Icons.jsx'

export const CARE = {
  water:     { verb: 'Gießen',    done: 'gegossen',     past: 'Gegossen',     icon: DropletIcon,  tint: 'bg-water-100 text-water-700', lastField: 'last_watered_at',    dueField: 'next_water_due_at' },
  fertilize: { verb: 'Düngen',    done: 'gedüngt',      past: 'Gedüngt',      icon: FlaskIcon,    tint: 'bg-ochre-100 text-ochre-700', lastField: 'last_fertilized_at', dueField: 'next_fertilize_due_at' },
  mist:      { verb: 'Besprühen', done: 'besprüht',     past: 'Besprüht',     icon: MistIcon,     tint: 'bg-water-100 text-water-700' },
  repot:     { verb: 'Umtopfen',  done: 'umgetopft',    past: 'Umgetopft',    icon: RepotIcon,    tint: 'bg-earth-100 text-earth-700', lastField: 'last_repotted_at',   dueField: 'next_repot_due_at' },
  prune:     { verb: 'Schneiden', done: 'geschnitten',  past: 'Geschnitten',  icon: ScissorsIcon, tint: 'bg-moss-100 text-moss-700' },
  photo:     { verb: 'Foto',      done: 'fotografiert', past: 'Foto',         icon: CameraIcon,   tint: 'bg-sage-100 text-sage-700' },
}

export const LIGHT = {
  low:    { label: 'Schatten',     hint: 'Nordfenster, weit im Raum' },
  medium: { label: 'Halbschatten', hint: 'hell, aber ohne Sonne' },
  bright: { label: 'Hell',         hint: 'Ost- oder Westfenster' },
  direct: { label: 'Volle Sonne',  hint: 'Südfenster, Balkon' },
}

export const ROOMS = ['Wohnzimmer', 'Küche', 'Schlafzimmer', 'Bad', 'Büro', 'Flur', 'Balkon', 'Terrasse']

export function seasonOf(date = new Date()) {
  const m = date.getMonth() + 1
  const season = m <= 2 || m === 12 ? 'Winter' : m <= 5 ? 'Frühling' : m <= 8 ? 'Sommer' : 'Herbst'
  const md = (date.getMonth() + 1) * 100 + date.getDate()
  const heating = md >= 1015 || md <= 415
  return { season, heating }
}
