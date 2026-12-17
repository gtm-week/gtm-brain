// Run with Node from any directory. Each row describes a stop and the arrow leaving it.
import { readFileSync, writeFileSync } from 'node:fs';

const diagrams = {
  people: [
    'How Jo learns who reached Nolan',
    [
      'Casey in the browser',
      'Three introductions went out.',
      'Casey records the conversation.',
      'Call report and callback time',
    ],
    [
      'Company service · shared',
      'Postgres holds the report.',
      'A worker routes new signups.',
      'Permitted account activity',
    ],
    [
      'Local plugin · private reviews',
      'Jo’s project links to Nolan’s account.',
      'Review notes stay on this device.',
      'Current facts and citations',
    ],
    ['Jo in Codex', 'Jo owns the deal.', 'Casey owes Nolan a call.'],
  ],
  retry: [
    'One callback after a lost response',
    [
      'Casey saves the call',
      'Nolan asked for a callback.',
      'Casey picks Friday at 10 in Vienna.',
      'Report, work revision and key',
    ],
    [
      'Postgres · shared',
      'One commit saves the report,',
      'callback and receipt together.',
      'Reply lost after commit',
    ],
    [
      'Casey chooses Retry save',
      'The browser keeps the exact words',
      'and the key for the first save.',
      'Same key and unchanged report',
    ],
    [
      'Service checks access again',
      'The receipt identifies one callback.',
      'Feedback and the CRM task stay open.',
    ],
  ],
  correction: [
    'How a correction changes Nolan’s brief',
    [
      'Original claim · shared',
      'Nolan’s pilot covers two teams.',
      'The source is the original rep note.',
      'Claim revision and source ID',
    ],
    [
      'Casey chooses Correct',
      '“We want to try this with',
      'three teams.”',
      'New wording and prior revision',
    ],
    [
      'Postgres · shared',
      'The current claim says three.',
      'The first version and note remain.',
      'Current claim with source link',
    ],
    ['Jo asks for a brief', 'The brief says three teams.', 'A comment cannot change that.'],
  ],
};

function escapeText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function render([title, ...rows]) {
  const height = rows.length * 140 - 32;
  const desc = rows
    .map(([heading, a, b, label]) => `${heading}. ${a} ${b}${label ? ' ' + label + '.' : ''}`)
    .join(' ');
  const stops = rows.map(([heading, a, b, label], index) => {
    const local = heading.includes('private');
    return `  <g transform="translate(12 ${10 + index * 140})">
    <rect width="320" height="88" rx="10" stroke="${local ? '#aa92d0' : '#81bbb5'}" fill="${local ? '#f6f1ff' : '#e5f6f2'}"/>
    <text x="14" y="25" font-size="18" font-weight="bold">${escapeText(heading)}</text>
    <text x="14" y="51">${escapeText(a)}</text>
    <text x="14" y="72">${escapeText(b)}</text>${
      label
        ? `
    <path d="M22 89 V133 M16 126 L22 133 L28 126" fill="none" stroke="#14685f" stroke-width="2.5"/>
    <text x="40" y="119" fill="#115951">${escapeText(label)}</text>`
        : ''
    }
  </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="344" height="${height}" viewBox="0 0 344 ${height}"
  role="img" aria-labelledby="title description" font-family="Arial, sans-serif" font-size="16" fill="#152e3b">
  <title id="title">${escapeText(title)}</title>
  <desc id="description">${escapeText(desc)}</desc>
  <rect width="344" height="${height}" rx="14" fill="#ffffff"/>
${stops.join('\n')}
</svg>
`;
}

for (const [name, content] of Object.entries(diagrams)) {
  const file = new URL(`./${name}.svg`, import.meta.url);
  const svg = render(content);
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== svg) throw Error(`Rebuild ${name}.svg with render.mjs`);
  } else writeFileSync(file, svg);
}
