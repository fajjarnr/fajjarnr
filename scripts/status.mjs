// Generates assets/status.svg from public GitHub data.
// Run: node scripts/status.mjs  (GITHUB_TOKEN optional, raises the rate limit)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const USER = "fajjarnr";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// The credential table in README.md is the source of truth for this count.
function countCertifications() {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  const section = readme.split(/^## Certifications$/m)[1]?.split(/^## /m)[0] ?? "";
  const rows = section.split("\n").filter((line) => line.trim().startsWith("|"));
  const count = rows.length - 2; // header + separator
  if (count < 1) throw new Error("Could not read the certification table in README.md");
  return count;
}

const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": "fajjarnr-profile-status",
  "X-GitHub-Api-Version": "2022-11-28",
};
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function get(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} / ${path}`);
  return res.json();
}

const pad = (n) => String(n).padStart(2, "0");
const longDate = (d) => `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const shortDate = (d) => `${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;

function daysAgo(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

async function collect() {
  const user = await get(`/users/${USER}`);
  let stars = 0;
  let lastPush = 0;
  let repos = 0;
  for (let page = 1; page <= 10; page++) {
    const batch = await get(`/users/${USER}/repos?per_page=100&page=${page}&sort=pushed`);
    repos += batch.length;
    for (const r of batch) {
      stars += r.stargazers_count;
      lastPush = Math.max(lastPush, Date.parse(r.pushed_at || 0) || 0);
    }
    if (batch.length < 100) break;
  }
  const search = await get(
    `/search/commits?q=${encodeURIComponent(`author:${USER} committer-date:>=${daysAgo(365)}`)}&per_page=1`,
  );
  if (!repos) throw new Error("GitHub returned no repositories");
  return {
    repositories: user.public_repos ?? repos,
    stars,
    commits: search.total_count ?? 0,
    certifications: countCertifications(),
    lastPush: lastPush ? shortDate(new Date(lastPush)) : "NONE",
    since: new Date(user.created_at).getUTCFullYear(),
  };
}

function board(data) {
  const fontPath = (f) => {
    const p = join(ROOT, "assets/fonts", f);
    if (!existsSync(p)) throw new Error(`Missing ${p}`);
    return readFileSync(p).toString("base64");
  };
  const display = fontPath("redhat-display-700.woff2");
  const text = fontPath("redhat-text-400.woff2");
  const now = new Date();
  const generated = `${longDate(now)} / ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} UTC`;

  const fields = [
    ["REPOSITORIES", data.repositories],
    ["STARS", data.stars],
    ["COMMITS / 12 MONTHS", data.commits.toLocaleString("en-US")],
    ["RH CERTIFICATIONS", pad(data.certifications)],
    ["LAST PUSH", data.lastPush],
    ["PROFILE SINCE", data.since],
  ];
  const cols = [64, 243, 421, 599, 777, 955, 1136];

  const cells = fields
    .map(([label, value], i) => {
      const x = cols[i] + 16;
      return `  <text x="${x}" y="158" font-family="RHD" font-size="30" fill="#F2EEE6">${esc(value)}</text>
  <text x="${x}" y="188" font-family="RHT" font-size="10" letter-spacing="1.6" fill="#8B8880">${esc(label)}</text>`;
    })
    .join("\n");

  const rules = cols
    .slice(1, -1)
    .map((x) => `<path d="M${x} 108V206" stroke="#1F2228"/>`)
    .join("");

  const desc = `Public GitHub status for Fajar Nur Rohman: ${data.repositories} repositories, ${data.stars} stars, ${data.commits} public commits in the last 12 months, ${data.certifications} Red Hat certifications, last push ${data.lastPush}, profile since ${data.since}. Generated ${generated}.`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 280" width="1200" height="280" role="img" aria-labelledby="title desc">
<title id="title">Operating record</title>
<desc id="desc">${esc(desc)}</desc>
<style>
  @font-face { font-family: "RHD"; src: url(data:font/woff2;base64,${display}) format("woff2"); font-weight: 700; font-display: block; }
  @font-face { font-family: "RHT"; src: url(data:font/woff2;base64,${text}) format("woff2"); font-weight: 400; font-display: block; }
</style>
<defs>
  <pattern id="minor" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#15171B"/></pattern>
  <pattern id="major" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#1F2228"/></pattern>
</defs>
<rect width="1200" height="280" fill="#08090B"/>
<rect x="20" y="20" width="1160" height="240" fill="url(#minor)"/>
<rect x="20" y="20" width="1160" height="240" fill="url(#major)"/>
<rect x="20.5" y="20.5" width="1159" height="239" fill="none" stroke="#2B2D32"/>
<text x="64" y="70" font-family="RHD" font-size="12" letter-spacing="3" fill="#F2EEE6">OPERATING RECORD</text>
<text x="1136" y="69" font-family="RHT" font-size="9" letter-spacing="1.5" fill="#8B8880" text-anchor="end">PUBLIC GITHUB DATA / REFRESHED DAILY</text>
<path d="M120 86H1136" stroke="#2B2D32"/><path d="M64 85.5H112" stroke="#EE0000" stroke-width="2"/>
${rules}
${cells}
<path d="M64 214H1136" stroke="#2B2D32"/>
<text x="64" y="238" font-family="RHT" font-size="9" letter-spacing="1.2" fill="#8B8880">GENERATED ${esc(generated)}</text>
<text x="1136" y="238" font-family="RHT" font-size="9" letter-spacing="1.2" fill="#8B8880" text-anchor="end">SOURCE GITHUB.COM/${USER.toUpperCase()}</text>
<path d="M28 20H20V28" fill="none" stroke="#4A4C52"/><path d="M1172 20H1180V28" fill="none" stroke="#4A4C52"/>
<path d="M20 252V260H28" fill="none" stroke="#4A4C52"/><path d="M1180 252V260H1172" fill="none" stroke="#4A4C52"/>
</svg>
`;
}

function boardMobile(data) {
  const fontPath = (f) => readFileSync(join(ROOT, "assets/fonts", f)).toString("base64");
  const display = fontPath("redhat-display-700.woff2");
  const text = fontPath("redhat-text-400.woff2");
  const now = new Date();
  const generated = `${longDate(now)} / ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} UTC`;

  const fields = [
    ["REPOSITORIES", data.repositories],
    ["STARS", data.stars],
    ["COMMITS / 12 MONTHS", data.commits.toLocaleString("en-US")],
    ["RH CERTIFICATIONS", pad(data.certifications)],
    ["LAST PUSH", data.lastPush],
    ["PROFILE SINCE", data.since],
  ];
  const cells = fields
    .map(([label, value], i) => {
      const x = 40 + (i % 2) * 280;
      const y = 150 + Math.floor(i / 2) * 120;
      return `  <text x="${x}" y="${y}" font-family="RHD" font-size="44" fill="#F2EEE6">${esc(value)}</text>
  <text x="${x}" y="${y + 26}" font-family="RHT" font-size="15" letter-spacing="1.2" fill="#8B8880">${esc(label)}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 520" width="600" height="520" role="img" aria-labelledby="title desc">
<title id="title">Operating record</title>
<desc id="desc">${esc(`Public GitHub status: ${data.repositories} repositories, ${data.stars} stars, ${data.commits} public commits in the last 12 months, ${data.certifications} Red Hat certifications, last push ${data.lastPush}, profile since ${data.since}. Generated ${generated}.`)}</desc>
<style>
  @font-face { font-family: "RHD"; src: url(data:font/woff2;base64,${display}) format("woff2"); font-weight: 700; font-display: block; }
  @font-face { font-family: "RHT"; src: url(data:font/woff2;base64,${text}) format("woff2"); font-weight: 400; font-display: block; }
</style>
<defs>
  <pattern id="minor" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#15171B"/></pattern>
  <pattern id="major" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#1F2228"/></pattern>
</defs>
<rect width="600" height="520" fill="#08090B"/>
<rect x="16" y="16" width="568" height="488" fill="url(#minor)"/>
<rect x="16" y="16" width="568" height="488" fill="url(#major)"/>
<rect x="16.5" y="16.5" width="567" height="487" fill="none" stroke="#2B2D32"/>
<text x="40" y="68" font-family="RHD" font-size="18" letter-spacing="2.5" fill="#F2EEE6">OPERATING RECORD</text>
<text x="560" y="67" font-family="RHT" font-size="10" letter-spacing="1.2" fill="#8B8880" text-anchor="end">REFRESHED DAILY</text>
<path d="M88 88H560" stroke="#2B2D32"/><path d="M40 87.5H84" stroke="#EE0000" stroke-width="2"/>
<path d="M300 108V426" stroke="#1F2228"/>
<path d="M40 212H560" stroke="#1F2228"/><path d="M40 332H560" stroke="#1F2228"/>
${cells}
<path d="M40 444H560" stroke="#2B2D32"/>
<text x="40" y="476" font-family="RHT" font-size="10" letter-spacing="1" fill="#8B8880">GENERATED ${esc(generated)}</text>
<path d="M24 16H16V24" fill="none" stroke="#4A4C52"/><path d="M576 16H584V24" fill="none" stroke="#4A4C52"/>
<path d="M16 496V504H24" fill="none" stroke="#4A4C52"/><path d="M584 496V504H576" fill="none" stroke="#4A4C52"/>
</svg>
`;
}

const data = await collect();
const outputs = [
  ["status.svg", board(data)],
  ["status-mobile.svg", boardMobile(data)],
];
let changed = false;
for (const [name, svg] of outputs) {
  const out = join(ROOT, "assets", name);
  const previous = existsSync(out) ? readFileSync(out, "utf8") : "";
  if (previous === svg) {
    console.log(`${name} unchanged`);
  } else {
    writeFileSync(out, svg);
    changed = true;
    console.log(`${name} updated`);
  }
}
if (changed) {
  console.log(`data: ${data.repositories} repos, ${data.stars} stars, ${data.commits} commits, last push ${data.lastPush}`);
}
