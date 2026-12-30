import "dotenv/config";
import { getAllSchemes } from "../server/schemeLoader.ts";
import {
  translateSchemeCardsBatchWithGemini,
  translateSchemeDetailsWithGemini,
} from "../server/gemini.ts";
import {
  flushTranslationsSync,
  getSchemeTranslation,
  hasDominantScript,
  saveCardTranslation,
  saveFullTranslation,
} from "../server/schemeTranslations.ts";

/**
 * Resumable batch translation CLI for all schemes in schemes.json.
 *
 * Usage:
 *   GEMINI_API_KEY=... npx tsx scripts/translate-schemes.ts --mode=cards --lang=hi,bn
 *   GEMINI_API_KEY=... npx tsx scripts/translate-schemes.ts --mode=full --lang=hi,bn --limit=200
 *
 * Progress is checkpointed directly to data/scheme_translations.json after each batch so
 * interrupted runs resume seamlessly without re-translating completed records.
 */
function parseArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : fallback;
}

async function runWithRetry<T>(fn: () => Promise<T>, label: string, retries = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const delayMs = 1500 * attempt;
      console.warn(`[retry ${attempt}/${retries}] ${label}: ${err instanceof Error ? err.message : err}`);
      if (attempt < retries) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

async function main() {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.error("ERROR: GEMINI_API_KEY is required in environment to run batch translation.");
    process.exit(1);
  }

  const mode = parseArg("mode", "cards") === "full" ? "full" : "cards";
  const langArg = parseArg("lang", "hi,bn");
  const langs: ("hi" | "bn")[] =
    langArg === "all"
      ? ["hi", "bn"]
      : langArg
          .split(",")
          .map((l) => l.trim().toLowerCase())
          .filter((l): l is "hi" | "bn" => l === "hi" || l === "bn");
  const limit = Number(parseArg("limit", "0")) || 0;
  const batchSize = Math.max(1, Math.min(20, Number(parseArg("batch", "15")) || 15));

  if (langs.length === 0) {
    console.error("ERROR: --lang must include hi, bn, or all.");
    process.exit(1);
  }

  const schemes = getAllSchemes().filter((s) => s.active);
  console.log(`Loaded ${schemes.length} active schemes. Mode=${mode}, langs=${langs.join(",")}, limit=${limit || "all"}`);

  for (const lang of langs) {
    const pending = schemes.filter((s) => {
      const existing = getSchemeTranslation(s.slug, lang);
      if (mode === "full") {
        return !(existing?.full_translated && hasDominantScript(existing.title, lang) && hasDominantScript(existing.details_full, lang));
      }
      return !(existing?.title && hasDominantScript(existing.title, lang));
    });

    const target = limit > 0 ? pending.slice(0, limit) : pending;
    console.log(`[${lang}] Pending: ${pending.length}, Processing this run: ${target.length}`);

    if (mode === "cards") {
      for (let i = 0; i < target.length; i += batchSize) {
        const chunk = target.slice(i, i + batchSize);
        const label = `${lang} cards ${i + 1}-${i + chunk.length}/${target.length}`;
        try {
          const translated = await runWithRetry(
            () => translateSchemeCardsBatchWithGemini({ schemes: chunk, lang }),
            label
          );
          let saved = 0;
          for (const [slug, data] of Object.entries(translated)) {
            if (hasDominantScript(data.title, lang)) {
              saveCardTranslation(slug, lang, data);
              saved += 1;
            }
          }
          flushTranslationsSync();
          console.log(`[ok] ${label} -> saved ${saved}/${chunk.length}`);
        } catch (err) {
          console.error(`[fail] ${label}:`, err instanceof Error ? err.message : err);
        }
      }
    } else {
      let okCount = 0;
      for (let i = 0; i < target.length; i++) {
        const s = target[i];
        const label = `${lang} full ${i + 1}/${target.length} (${s.slug})`;
        try {
          const data = await runWithRetry(
            () => translateSchemeDetailsWithGemini({ scheme: s, lang }),
            label
          );
          if (hasDominantScript(data.title, lang)) {
            saveFullTranslation(s.slug, lang, data);
            okCount += 1;
          }
          if ((i + 1) % 5 === 0 || i === target.length - 1) {
            flushTranslationsSync();
            console.log(`[ok] ${label} -> saved ${okCount}/${i + 1}`);
          }
        } catch (err) {
          console.error(`[fail] ${label}:`, err instanceof Error ? err.message : err);
        }
      }
    }
  }

  flushTranslationsSync();
  console.log("Done. Translations saved to data/scheme_translations.json.");
}

main().catch((err) => {
  flushTranslationsSync();
  console.error("Fatal batch translation error:", err);
  process.exit(1);
});
