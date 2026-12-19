import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { fetchShopProducts, fetchShopSettings } from '../lib/shopApi.js'
import { activeAmazonTag, partnerUrl, earnsCommission } from '../lib/partnerLinks.js'
import ShopCategoryFilter from '../components/ShopCategoryFilter.jsx'
import ShopProductCard from '../components/ShopProductCard.jsx'
import { PageHeader } from '../components/ui.jsx'

export default function Shop() {
  const [category, setCategory] = useState('all')
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [settings, setSettings] = useState(null)

  useEffect(() => {
    let active = true
    fetchShopSettings().then((data) => { if (active) setSettings(data) }).catch(() => {})
    return () => { active = false }
  }, [])

  const tag = activeAmazonTag(settings, Capacitor.isNativePlatform())
  const commission = products.some((p) => earnsCommission(p, tag))
  const amazonPartner = !!tag && products.some((p) => p.affiliate_network === 'amazon')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    fetchShopProducts(category)
      .then((data) => { if (active) setProducts(data) })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [category])

  return (
    <div>
      <PageHeader title="Zubehör">
        <p className="text-sage-600 mt-2">Erde, Dünger und Töpfe, die wir selbst empfehlen würden.</p>
      </PageHeader>

      <ShopCategoryFilter active={category} onChange={setCategory} />

      <div className="px-6 mt-5">
        {loading ? (
          <div className="grid grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[3/4] rounded-3xl bg-forest-800/5 animate-pulse" />)}
          </div>
        ) : error ? (
          <div className="card p-6 text-center"><p className="text-sage-700">Die Empfehlungen konnten nicht geladen werden.</p></div>
        ) : products.length === 0 ? (
          <div className="card p-6 text-center"><p className="text-sage-700">In dieser Kategorie gibt es gerade keine Empfehlung.</p></div>
        ) : (
          <div className="grid grid-cols-2 gap-4">{products.map((p) => <ShopProductCard key={p.id} product={p} href={partnerUrl(p.affiliate_url, tag)} />)}</div>
        )}

        <p className="text-xs text-sage-500 mt-8 leading-relaxed">
          {commission
            ? 'Die Empfehlungen sind Affiliate-Links und öffnen die Seite des Händlers. Kaufst du dort, erhalten wir eine Provision; am Preis ändert sich für dich nichts. '
            : 'Die Empfehlungen öffnen die Seite des Händlers. '}
          {amazonPartner && 'Als Amazon-Partner verdiene ich an qualifizierten Verkäufen. '}
          Mehr dazu in der{' '}
          <a href="https://www.planumplants.de/datenschutz" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Datenschutzerklärung</a>.
        </p>
      </div>
    </div>
  )
}
