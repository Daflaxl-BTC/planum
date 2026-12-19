// Partnerlinks für den Reiter „Zubehör“.
//
// Die Amazon-Partner-ID steht in public.shop_settings, nicht im Code: Sie lässt sich ohne neuen Build
// setzen und für die native App getrennt freischalten. Hintergrund: Amazon vergütet Käufe aus einer
// mobilen App nur, wenn die App im Partnerkonto freigegeben ist (Mobile Application Policy).

const AMAZON_HOSTS = new Set(['www.amazon.de', 'amazon.de'])
const TAG_FORMAT = /^[a-z0-9][a-z0-9-]{0,60}-21$/

// Liefert die Partner-ID, die an dieser Stelle gelten darf, oder null.
export function activeAmazonTag(settings, isNative) {
  const tag = settings?.amazon_partner_tag
  if (typeof tag !== 'string' || !TAG_FORMAT.test(tag)) return null
  if (isNative && settings.amazon_tag_in_app !== true) return null
  return tag
}

// Hängt die Partner-ID an Links zu amazon.de. Fremde Adressen und Links, die schon einen
// tag-Parameter tragen (etwa Amazon Attribution), bleiben unverändert.
export function partnerUrl(url, tag) {
  if (!tag || typeof url !== 'string') return url
  let u
  try { u = new URL(url) } catch { return url }
  if (u.protocol !== 'https:' || !AMAZON_HOSTS.has(u.hostname)) return url
  if (u.searchParams.has('tag')) return url
  u.searchParams.set('tag', tag)
  return u.toString()
}

// Trägt der Link eine Vergütung? Davon hängt der Hinweistext unter den Empfehlungen ab.
export function earnsCommission(product, tag) {
  if (product.affiliate_network !== 'amazon') return true
  if (tag) return partnerUrl(product.affiliate_url, tag) !== product.affiliate_url || hasOwnTag(product.affiliate_url)
  return hasOwnTag(product.affiliate_url)
}

function hasOwnTag(url) {
  try { return new URL(url).searchParams.has('tag') } catch { return false }
}
