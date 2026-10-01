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
  "SAGE Euphoria 2026 — SAGE University's flagship annual festival of culture, innovation, and sport.";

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
 * Main generator entry point.
 */
export async function generateEventMeta() {
  console.log("==================================================");
  console.log("EUPHORIA 2026: GENERATING EVENT SEO HTML SHELLS");
  console.log("==================================================");

  // 1. Verify dist/index.html exists
  if (!fs.existsSync(INDEX_HTML_PATH)) {
    throw new Error(
      `Cannot find dist/index.html at "${INDEX_HTML_PATH}". Ensure "vite build" runs before this script.`
    );
  }

  const templateHtml = fs.readFileSync(INDEX_HTML_PATH, "utf8");

  // 2. Collect all valid events
  const combined = [...staticEvents, ...EXTRA_FALLBACK_EVENTS];
  const publishedEvents = combined.filter(
    (e) => e.status !== "DRAFT" && e.id !== "cultural-6"
  );

  console.log(`✓ Loaded ${publishedEvents.length} active/published event records.`);

  // 3. Validation checks
  const slugToEvent = new Map();
  const canonicalEntries = [];

  for (const event of publishedEvents) {
    // Validate required fields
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

    // Check collision with category routes
    if (VALID_CATEGORIES.includes(canonicalSlug.toLowerCase())) {
      throw new Error(
        `Event validation failed: Event "${event.id}" slug "${canonicalSlug}" collides with category route.`
      );
    }

    // Check collision across different events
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

    // Validate poster URL format if present
    if (event.poster) {
      const p = event.poster.trim();
      if (!p.startsWith("/") && !p.startsWith("http://") && !p.startsWith("https://")) {
        throw new Error(
          `Event validation failed: Event "${event.id}" has malformed poster URL: "${event.poster}".`
        );
      }
    }

    canonicalEntries.push({ slug: canonicalSlug, event, isCanonical: true });
  }

  console.log(`✓ Slug validation passed for all ${canonicalEntries.length} canonical slugs.`);

  // 4. Also collect known recognized aliases that map to these events
  const aliasEntries = [];
  for (const [alias, targetId] of Object.entries(CANONICAL_ALIASES)) {
    if (VALID_CATEGORIES.includes(alias.toLowerCase())) {
      throw new Error(`Alias collision: "${alias}" collides with category route.`);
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

  // 5. Generate HTML files
  const allTargets = [...canonicalEntries, ...aliasEntries];
  let writtenCount = 0;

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
    const absoluteImage = toAbsoluteImageUrl(event.poster);

    const escapedTitle = escapeHtml(titleText);
    const escapedDesc = escapeHtml(descText);
    const escapedImage = escapeHtml(absoluteImage);
    const escapedUrl = escapeHtml(eventUrl);
    const escapedCanonical = escapeHtml(canonicalUrl);

    // Build the injected metadata block
    const metaBlock = `  <title>${escapedTitle}</title>
  <meta name="description" content="${escapedDesc}" />
  <link rel="canonical" href="${escapedCanonical}" />

  <!-- Open Graph / Facebook / WhatsApp -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapedUrl}" />
  <meta property="og:title" content="${escapedTitle}" />
  <meta property="og:description" content="${escapedDesc}" />
  <meta property="og:image" content="${escapedImage}" />
  <meta property="og:site_name" content="SAGE Euphoria 2026" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content="${escapedUrl}" />
  <meta name="twitter:title" content="${escapedTitle}" />
  <meta name="twitter:description" content="${escapedDesc}" />
  <meta name="twitter:image" content="${escapedImage}" />`;

    // First, strip out existing <title> and <meta name="description"> from template
    let baseHtml = templateHtml
      .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
      .replace(/<meta\s+name=["']description["'][\s\S]*?\/?>\s*/i, "");

    // Inject GTM head snippet as high as possible inside <head> if not already present
    if (!baseHtml.includes("GTM-NN33DQT")) {
      baseHtml = baseHtml.replace(/<head(\s*[^>]*)>/i, `<head$1>\n  ${GTM_HEAD_SNIPPET}`);
    }

    // Inject GTM noscript snippet immediately after opening <body> if not already present
    if (!baseHtml.includes("https://www.googletagmanager.com/ns.html?id=GTM-NN33DQT")) {
      baseHtml = baseHtml.replace(/<body(\s*[^>]*)>/i, `<body$1>\n  ${GTM_BODY_SNIPPET}`);
    }

    const injectedHtml = baseHtml.replace("</head>", `${metaBlock}\n</head>`);

    // Target directory: dist/events/<slug>/index.html
    const targetDir = path.join(DIST_DIR, "events", slug);
    fs.mkdirSync(targetDir, { recursive: true });
    const targetFile = path.join(targetDir, "index.html");
    fs.writeFileSync(targetFile, injectedHtml, "utf8");
    writtenCount++;
  }

  console.log(`\n✨ Successfully generated ${writtenCount} event SEO HTML shells in dist/events/!`);

  // 6. Generate Festival Pass SEO static shell (dist/passes/index.html & dist/pass/index.html)
  const passTitle = "Festival Passes | SAGE Euphoria 2026";
  const passDesc =
    "Get your SAGE Euphoria 2026 Festival Pass. Experience 3 electrifying days of celebrity Pro Nights, star concerts, cultural showcases, and competitions.";
  const passCanonicalUrl = `${BASE_URL}/passes`;
  const passImage = DEFAULT_POSTER;

  const passMetaBlock = `  <title>${escapeHtml(passTitle)}</title>
  <meta name="description" content="${escapeHtml(passDesc)}" />
  <link rel="canonical" href="${escapeHtml(passCanonicalUrl)}" />

  <!-- Open Graph / Facebook / WhatsApp -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(passCanonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(passTitle)}" />
  <meta property="og:description" content="${escapeHtml(passDesc)}" />
  <meta property="og:image" content="${escapeHtml(passImage)}" />
  <meta property="og:site_name" content="SAGE Euphoria 2026" />

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content="${escapeHtml(passCanonicalUrl)}" />
  <meta name="twitter:title" content="${escapeHtml(passTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(passDesc)}" />
  <meta name="twitter:image" content="${escapeHtml(passImage)}" />`;

  let passBaseHtml = templateHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name=["']description["'][\s\S]*?\/?>\s*/i, "");

  if (!passBaseHtml.includes("GTM-NN33DQT")) {
    passBaseHtml = passBaseHtml.replace(/<head(\s*[^>]*)>/i, `<head$1>\n  ${GTM_HEAD_SNIPPET}`);
  }
  if (!passBaseHtml.includes("https://www.googletagmanager.com/ns.html?id=GTM-NN33DQT")) {
    passBaseHtml = passBaseHtml.replace(/<body(\s*[^>]*)>/i, `<body$1>\n  ${GTM_BODY_SNIPPET}`);
  }

  const passInjectedHtml = passBaseHtml.replace("</head>", `${passMetaBlock}\n</head>`);

  for (const passSlug of ["passes", "pass"]) {
    const passDir = path.join(DIST_DIR, passSlug);
    fs.mkdirSync(passDir, { recursive: true });
    fs.writeFileSync(path.join(passDir, "index.html"), passInjectedHtml, "utf8");
  }
  console.log(`✓ Generated Festival Pass SEO HTML shells for /passes and /pass.`);
  console.log(`✓ Original dist/index.html preserved for homepage & category routes.`);
  console.log("==================================================\n");
}

// Execute if run directly
generateEventMeta().catch((err) => {
  console.error("\n❌ Fatal error during event SEO HTML generation:", err.message);
  process.exit(1);
});
