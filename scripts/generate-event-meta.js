import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { events as staticEvents } from "../src/data/events.ts";
import {
  getEventSlug,
  EXTRA_FALLBACK_EVENTS,
  VALID_CATEGORIES,
  CANONICAL_ALIASES,
  toEventSlug,
} from "../src/lib/event-slugs.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const INDEX_HTML_PATH = path.join(DIST_DIR, "index.html");
const BASE_URL = "https://euphoria.sageuniversity.in";
const DEFAULT_POSTER = `${BASE_URL}/assets/Sage_euphoria_logp.png`;
const DEFAULT_DESCRIPTION =
  "SAGE Euphoria 2026 — SAGE University's flagship annual festival of culture, innovation, and sport. 3 electrifying days of celebrity Pro Nights, concerts, competitions, and experiences.";

const GTM_HEAD_SNIPPET = `<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-NN33DQT');</script>
<!-- End Google Tag Manager -->`;

const GTM_BODY_SNIPPET = `<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-NN33DQT"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->`;

const CATEGORY_SEO_DATA = {
  cultural: {
    label: "Cultural Events",
    description:
      "Explore Cultural Events at SAGE Euphoria 2026: Battle of Bands, Move & Groove Dance, Swar Fiesta Singing, Fashion Fiesta, and Model Hunt.",
    poster: "/assets/Cultural Category.jpg",
  },
  "literary-management": {
    label: "Literary & Management Events",
    description:
      "Explore Literary & Management Events at SAGE Euphoria 2026: The Great Debate, Battle of Brands, Bid To Win IPL Auction, Meme Battle, and Idea Verse.",
    poster: "/assets/Literary & Management Category.jpg",
  },
  "science-tech": {
    label: "Science & Technology Events",
    description:
      "Explore Science & Tech Events at SAGE Euphoria 2026: Robo Race, Coding Mania, LAN Gaming, Junkyard Wars, IdeaSpark, and Bridge Making.",
    poster: "/assets/Science & Technology Category.jpg",
  },
  sports: {
    label: "Sports Events",
    description:
      "Explore Sports Events at SAGE Euphoria 2026: Cricket, Football 7-a-side, Basketball 3v3, Badminton, Power Lifting, Table Tennis, and Chess.",
    poster: "/assets/Sport Category.jpg",
  },
};

/**
 * Escapes characters for safe inclusion in HTML attribute content and tags.
 */
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/**
 * Constructs a fully qualified absolute URL for poster images with proper percent-encoding.
 */
function toAbsoluteImageUrl(posterPath) {
  if (!posterPath || typeof posterPath !== "string") {
    return DEFAULT_POSTER;
  }
  const trimmed = posterPath.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const encodedPath = cleanPath
    .split("/")
    .map((seg) => encodeURIComponent(decodeURIComponent(seg)))
    .join("/");
  return `${BASE_URL}${encodedPath}`;
}

/**
 * Prepares base HTML by removing default title/meta tags to prevent duplicates,
 * while ensuring GTM head & body snippets are present.
 */
function prepareCleanBaseHtml(templateHtml) {
  let baseHtml = templateHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, "")
    .replace(/<meta\s+name=["']description["'][\s\S]*?\/?>\s*/gi, "")
    .replace(/<link\s+rel=["']canonical["'][\s\S]*?\/?>\s*/gi, "")
    .replace(/<meta\s+property=["']og:[^"']*["'][\s\S]*?\/?>\s*/gi, "")
    .replace(/<meta\s+name=["']twitter:[^"']*["'][\s\S]*?\/?>\s*/gi, "")
    .replace(/<!--\s*Open Graph[\s\S]*?-->\s*/gi, "")
    .replace(/<!--\s*Twitter[\s\S]*?-->\s*/gi, "");

  // Inject GTM head snippet if not already present
  if (!baseHtml.includes("GTM-NN33DQT")) {
    baseHtml = baseHtml.replace(/<head(\s*[^>]*)>/i, `<head$1>\n  ${GTM_HEAD_SNIPPET}`);
  }

  // Inject GTM noscript snippet immediately after opening <body> if not already present
  if (!baseHtml.includes("https://www.googletagmanager.com/ns.html?id=GTM-NN33DQT")) {
    baseHtml = baseHtml.replace(/<body(\s*[^>]*)>/i, `<body$1>\n  ${GTM_BODY_SNIPPET}`);
  }

  return baseHtml;
}

/**
 * Constructs an SEO metadata block for injection into <head>.
 */
function buildMetaBlock({ title, description, canonicalUrl, pageUrl, imageUrl }) {
  const escapedTitle = escapeHtml(title);
  const escapedDesc = escapeHtml(description);
  const escapedCanonical = escapeHtml(canonicalUrl);
  const escapedPageUrl = escapeHtml(pageUrl || canonicalUrl);
  const escapedImage = escapeHtml(imageUrl || DEFAULT_POSTER);

  return `  <title>${escapedTitle}</title>
  <meta name="description" content="${escapedDesc}" />
  <link rel="canonical" href="${escapedCanonical}" />

  <!-- Open Graph / Facebook / WhatsApp -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapedPageUrl}" />
  <meta property="og:title" content="${escapedTitle}" />
  <meta property="og:description" content="${escapedDesc}" />
  <meta property="og:image" content="${escapedImage}" />
  <meta property="og:site_name" content="SAGE Euphoria 2026" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content="${escapedPageUrl}" />
  <meta name="twitter:title" content="${escapedTitle}" />
  <meta name="twitter:description" content="${escapedDesc}" />
  <meta name="twitter:image" content="${escapedImage}" />`;
}

/**
 * Main generator entry point.
 */
export async function generateEventMeta() {
  console.log("==================================================");
  console.log("EUPHORIA 2026: GENERATING EVENT & PUBLIC SEO HTML SHELLS");
  console.log("==================================================");

  // 1. Verify dist/index.html exists
  if (!fs.existsSync(INDEX_HTML_PATH)) {
    throw new Error(
      `Cannot find dist/index.html at "${INDEX_HTML_PATH}". Ensure "vite build" runs before this script.`
    );
  }

  const templateHtml = fs.readFileSync(INDEX_HTML_PATH, "utf8");
  const cleanBaseHtml = prepareCleanBaseHtml(templateHtml);

  // 2. Collect all valid published events
  const combined = [...staticEvents, ...EXTRA_FALLBACK_EVENTS];
  const publishedEvents = combined.filter(
    (e) => e.status !== "DRAFT" && e.id !== "cultural-6"
  );

  console.log(`✓ Loaded ${publishedEvents.length} active/published event records.`);

  // 3. Validation checks & canonical mapping
  const slugToEvent = new Map();
  const canonicalEntries = [];

  for (const event of publishedEvents) {
    if (!event.id || !event.id.trim()) {
      throw new Error(`Event validation failed: Found event with missing id.`);
    }
    if (!event.name || !event.name.trim()) {
      throw new Error(`Event validation failed: Event "${event.id}" is missing a required name.`);
    }

    const canonicalSlug = getEventSlug(event);
    if (!canonicalSlug || !canonicalSlug.trim()) {
      throw new Error(
        `Event validation failed: Event "${event.id}" (${event.name}) produced an empty slug.`
      );
    }

    if (VALID_CATEGORIES.includes(canonicalSlug.toLowerCase())) {
      throw new Error(
        `Event validation failed: Event "${event.id}" slug "${canonicalSlug}" collides with category route.`
      );
    }

    if (slugToEvent.has(canonicalSlug)) {
      const existing = slugToEvent.get(canonicalSlug);
      if (existing.id !== event.id) {
        throw new Error(
          `Slug collision detected: "${canonicalSlug}" is produced by both [${existing.id}] "${existing.name}" and [${event.id}] "${event.name}".`
        );
      }
    } else {
      slugToEvent.set(canonicalSlug, event);
    }

    canonicalEntries.push({ slug: canonicalSlug, event, isCanonical: true });
  }

  console.log(`✓ Slug validation passed for all ${canonicalEntries.length} canonical slugs.`);

  // 4. Collect known routing aliases
  const aliasEntries = [];
  for (const [alias, targetId] of Object.entries(CANONICAL_ALIASES)) {
    if (VALID_CATEGORIES.includes(alias.toLowerCase())) {
      continue; // Skip category collisions
    }
    const targetEvent = publishedEvents.find(
      (e) => e.id.toLowerCase() === targetId.toLowerCase()
    );
    if (targetEvent) {
      if (!slugToEvent.has(alias)) {
        aliasEntries.push({ slug: alias, event: targetEvent, isCanonical: false });
        slugToEvent.set(alias, targetEvent);
      }
    }
  }

  console.log(`✓ Alias resolution registered ${aliasEntries.length} friendly routing aliases.`);

  // 5. Generate Event HTML shells (both /events/:slug and /events/:category/:slug)
  const allTargets = [...canonicalEntries, ...aliasEntries];
  let writtenEventCount = 0;

  for (const entry of allTargets) {
    const { slug, event } = entry;
    const canonicalSlug = getEventSlug(event);
    const eventUrl = `${BASE_URL}/events/${slug}`;
    const canonicalUrl = `${BASE_URL}/events/${canonicalSlug}`;

    const titleText = `${event.name} | SAGE Euphoria 2026`;
    const descText =
      event.description && event.description.trim()
        ? event.description.trim()
        : DEFAULT_DESCRIPTION;
    const absoluteImage = toAbsoluteImageUrl(event.posterUrl || event.poster);

    const metaBlock = buildMetaBlock({
      title: titleText,
      description: descText,
      canonicalUrl,
      pageUrl: eventUrl,
      imageUrl: absoluteImage,
    });

    const injectedHtml = cleanBaseHtml.replace("</head>", `${metaBlock}\n</head>`);

    // A. Write flat route: dist/events/<slug>/index.html
    const targetDirFlat = path.join(DIST_DIR, "events", slug);
    fs.mkdirSync(targetDirFlat, { recursive: true });
    fs.writeFileSync(path.join(targetDirFlat, "index.html"), injectedHtml, "utf8");
    writtenEventCount++;

    // B. Write nested category route: dist/events/<category>/<slug>/index.html
    if (event.category) {
      const targetDirNested = path.join(DIST_DIR, "events", event.category, slug);
      fs.mkdirSync(targetDirNested, { recursive: true });
      fs.writeFileSync(path.join(targetDirNested, "index.html"), injectedHtml, "utf8");
      writtenEventCount++;
    }
  }

  console.log(`✨ Successfully generated ${writtenEventCount} event SEO HTML shells.`);

  // 6. Generate Category Pages (dist/events/<category>/index.html)
  let writtenCategoryCount = 0;
  for (const [categoryKey, catData] of Object.entries(CATEGORY_SEO_DATA)) {
    const catCanonicalUrl = `${BASE_URL}/events/${categoryKey}`;
    const catTitle = `${catData.label} | SAGE Euphoria 2026`;
    const catImage = toAbsoluteImageUrl(catData.poster);

    const catMetaBlock = buildMetaBlock({
      title: catTitle,
      description: catData.description,
      canonicalUrl: catCanonicalUrl,
      pageUrl: catCanonicalUrl,
      imageUrl: catImage,
    });

    const catInjectedHtml = cleanBaseHtml.replace("</head>", `${catMetaBlock}\n</head>`);
    const catDir = path.join(DIST_DIR, "events", categoryKey);
    fs.mkdirSync(catDir, { recursive: true });
    fs.writeFileSync(path.join(catDir, "index.html"), catInjectedHtml, "utf8");
    writtenCategoryCount++;
  }
  console.log(`✓ Generated ${writtenCategoryCount} public Category SEO HTML shells.`);

  // 6b. Generate Main Events Page (dist/events/index.html)
  const eventsRootTitle = "Events | SAGE Euphoria 2026";
  const eventsRootDesc =
    "Explore all official events and competitions at SAGE Euphoria 2026: Cultural, Literary & Management, Science & Technology, and Sports. Register now to showcase your talent.";
  const eventsRootCanonicalUrl = `${BASE_URL}/events`;
  const eventsRootImage = toAbsoluteImageUrl("/assets/Cultural Category.jpg");

  const eventsRootMetaBlock = buildMetaBlock({
    title: eventsRootTitle,
    description: eventsRootDesc,
    canonicalUrl: eventsRootCanonicalUrl,
    pageUrl: eventsRootCanonicalUrl,
    imageUrl: eventsRootImage,
  });

  const eventsRootInjectedHtml = cleanBaseHtml.replace("</head>", `${eventsRootMetaBlock}\n</head>`);
  const eventsRootDir = path.join(DIST_DIR, "events");
  fs.mkdirSync(eventsRootDir, { recursive: true });
  fs.writeFileSync(path.join(eventsRootDir, "index.html"), eventsRootInjectedHtml, "utf8");
  console.log(`✓ Generated main Events SEO HTML shell for /events.`);

  // 7. Generate Festival Pass SEO static shells (dist/passes/index.html & dist/pass/index.html)
  const passTitle = "Festival Passes | SAGE Euphoria 2026";
  const passDesc =
    "Get your SAGE Euphoria 2026 Festival Pass. Experience 3 electrifying days of celebrity Pro Nights, star concerts, cultural showcases, and competitions.";
  const passCanonicalUrl = `${BASE_URL}/passes`;
  const passImage = DEFAULT_POSTER;

  const passMetaBlock = buildMetaBlock({
    title: passTitle,
    description: passDesc,
    canonicalUrl: passCanonicalUrl,
    pageUrl: passCanonicalUrl,
    imageUrl: passImage,
  });

  const passInjectedHtml = cleanBaseHtml.replace("</head>", `${passMetaBlock}\n</head>`);

  for (const passSlug of ["passes", "pass"]) {
    const passDir = path.join(DIST_DIR, passSlug);
    fs.mkdirSync(passDir, { recursive: true });
    fs.writeFileSync(path.join(passDir, "index.html"), passInjectedHtml, "utf8");
  }
  console.log(`✓ Generated Festival Pass SEO HTML shells for /passes and /pass.`);

  // 7b. Generate Pro Night SEO static shell (dist/pro-night/index.html)
  const proNightTitle = "Pro Night & Celebrity Concerts | SAGE Euphoria 2026";
  const proNightDesc =
    "Experience electrifying Pro Nights at SAGE Euphoria 2026: Live celebrity performance by Madhur Sharma, Red Bull DJ Night, standup comedy, magic illusion showcases, and star concerts.";
  const proNightCanonicalUrl = `${BASE_URL}/pro-night`;
  const proNightImage = toAbsoluteImageUrl("/assets/MS.jpeg");

  const proNightMetaBlock = buildMetaBlock({
    title: proNightTitle,
    description: proNightDesc,
    canonicalUrl: proNightCanonicalUrl,
    pageUrl: proNightCanonicalUrl,
    imageUrl: proNightImage,
  });

  const proNightInjectedHtml = cleanBaseHtml.replace("</head>", `${proNightMetaBlock}\n</head>`);
  const proNightDir = path.join(DIST_DIR, "pro-night");
  fs.mkdirSync(proNightDir, { recursive: true });
  fs.writeFileSync(path.join(proNightDir, "index.html"), proNightInjectedHtml, "utf8");
  console.log(`✓ Generated Pro Night SEO HTML shell for /pro-night.`);

  // 8. Generate XML Sitemap (dist/sitemap.xml)
  const today = new Date().toISOString().split("T")[0];
  const sitemapUrls = [
    { loc: `${BASE_URL}/`, priority: "1.0", changefreq: "daily" },
    { loc: `${BASE_URL}/passes`, priority: "0.9", changefreq: "daily" },
    ...Object.keys(CATEGORY_SEO_DATA).map((cat) => ({
      loc: `${BASE_URL}/events/${cat}`,
      priority: "0.8",
      changefreq: "daily",
    })),
    ...canonicalEntries.map((e) => ({
      loc: `${BASE_URL}/events/${e.slug}`,
      priority: "0.7",
      changefreq: "weekly",
    })),
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

  fs.writeFileSync(path.join(DIST_DIR, "sitemap.xml"), sitemapXml, "utf8");
  console.log(`✓ Generated sitemap.xml with ${sitemapUrls.length} canonical URLs.`);

  // 9. Ensure robots.txt in dist
  const robotsSrc = path.join(ROOT_DIR, "public", "robots.txt");
  if (fs.existsSync(robotsSrc)) {
    fs.copyFileSync(robotsSrc, path.join(DIST_DIR, "robots.txt"));
    console.log(`✓ Synchronized robots.txt in dist/`);
  }

  console.log("==================================================\n");
}

// Execute if run directly
generateEventMeta().catch((err) => {
  console.error("\n❌ Fatal error during event SEO HTML generation:", err.message);
  process.exit(1);
});
