import {
  FlaskIcon,
  RepotIcon,
  DropletIcon,
  ShoppingBagIcon,
  SparklesIcon,
  SunIcon,
} from './Icons.jsx'

const CATEGORY_ICON = {
  duenger:      FlaskIcon,
  erde:         RepotIcon,
  toepfe:       RepotIcon,
  bewaesserung: DropletIcon,
  werkzeug:     ShoppingBagIcon,
  sonstiges:    SunIcon,
}

export default function ShopProductCard({ product, href }) {
  const Icon = CATEGORY_ICON[product.category] || SparklesIcon
  // Preise zu Amazon-Produkten zeigt die App nicht: Das Partnerprogramm erlaubt sie nur aus der
  // Amazon-Schnittstelle, und ein gepflegter Hinweis wäre schnell falsch.
  const priceHint = product.affiliate_network === 'amazon' ? null : product.price_hint

  return (
    <article className="card p-3 flex flex-col">
      <div className="relative aspect-[4/3] rounded-2xl bg-paper-300/60 overflow-hidden mb-3 flex items-center justify-center">
        {product.image_url
          ? <img src={product.image_url} alt={product.title} loading="lazy" className="w-full h-full object-cover" />
          : <Icon className="w-12 h-12 text-sage-400" />}
        <span className="absolute top-2 left-2 chip bg-paper-50/90 text-sage-700 !py-1 !text-[10px] uppercase tracking-wider">Anzeige</span>
        {product.badge && <span className="absolute top-2 right-2 chip bg-forest-800 text-paper-50 !py-1 !text-[10px] uppercase tracking-wider">{product.badge}</span>}
      </div>
      <h3 className="font-semibold text-forest-900 leading-tight px-1">{product.title}</h3>
      {product.subtitle && <p className="text-sm text-sage-600 mt-0.5 px-1">{product.subtitle}</p>}
      {priceHint && <p className="text-xs text-sage-500 mt-1 px-1">{priceHint}</p>}
      <a href={href || product.affiliate_url} target="_blank" rel="sponsored noopener nofollow" className="btn-secondary btn-sm mt-3">
        Beim Händler ansehen
      </a>
    </article>
  )
}
