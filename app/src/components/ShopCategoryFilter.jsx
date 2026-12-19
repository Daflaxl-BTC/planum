import { SHOP_CATEGORIES } from '../lib/shopApi.js'

export default function ShopCategoryFilter({ active, onChange }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar px-6 pb-1">
      {SHOP_CATEGORIES.map(({ key, label }) => (
        <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={active === key}
          className={`flex-shrink-0 rounded-full px-4 h-10 text-sm font-semibold transition-colors border
            ${active === key ? 'bg-forest-800 text-paper-50 border-forest-800' : 'bg-paper-50 text-forest-700 border-forest-800/12'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}
