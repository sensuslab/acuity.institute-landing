import fs from 'node:fs';
const brands = JSON.parse(fs.readFileSync(new URL('../src/data/brandIcons.json', import.meta.url), 'utf8'));

const LIBRARY_PWA_META = [
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="Acuity.Library" />',
];

export function withBrandIcons(html, brand) {
  const links = brands[brand];
  if (!links) return html;
  const cleaned = html
    .replace(/<link\b[^>]*\brel="(?:icon|apple-touch-icon|manifest)"[^>]*>\s*/g, '')
    .replace(/<meta\b[^>]*\bname="(?:apple-mobile-web-app-capable|mobile-web-app-capable|apple-mobile-web-app-status-bar-style|apple-mobile-web-app-title)"[^>]*>\s*/g, '');
  const headAdditions = [
    ...links.map(attributes => '<link ' + Object.entries(attributes).map(([key, value]) => key + '="' + value + '"').join(' ') + ' />'),
    ...(brand === 'library' ? LIBRARY_PWA_META : []),
  ].join('\n');
  return cleaned.replace('</head>', headAdditions + '\n</head>');
}
