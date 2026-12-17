import type { PageSeoMetadata } from './seoSchema.ts';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[${attr}="${key}"]`
  );
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(graph: Record<string, unknown>[]): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('seo-structured-data');
  if (graph.length === 0) {
    existing?.remove();
    return;
  }
  const el = existing || document.createElement('script');
  el.id = 'seo-structured-data';
  el.setAttribute('type', 'application/ld+json');
  el.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  });
  if (!existing) {
    document.head.appendChild(el);
  }
}

export function applyClientSeoMetadata(meta: PageSeoMetadata): void {
  if (typeof document === 'undefined') return;
  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.robots);
  if (meta.keywords.length > 0) {
    upsertMeta('name', 'keywords', meta.keywords.join(', '));
  }
  upsertCanonical(meta.canonicalUrl);

  upsertMeta('property', 'og:type', meta.ogType);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', meta.canonicalUrl);
  upsertMeta('property', 'og:image', meta.ogImage);
  upsertMeta('property', 'og:image:alt', meta.ogImageAlt);
  upsertMeta('property', 'og:site_name', 'Shiv Rajawat — Applied AI Engineer');

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', meta.ogImage);
  upsertMeta('name', 'twitter:image:alt', meta.ogImageAlt);

  upsertJsonLd(meta.jsonLdGraph);
}
