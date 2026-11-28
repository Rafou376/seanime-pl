import { DOMAINS, findExtensionDirs } from "../lib/domains";
import { readManifest, writeManifest } from "../lib/manifest";
import { buildPayload } from "./payload";

async function buildExtension(dir: string) {
    const manifest = readManifest(dir);

    manifest.language = "javascript";
    manifest.payload = await buildPayload(dir, manifest);

    writeManifest(dir, manifest);

    console.log(`✓ built ${dir}`);
}

async function main() {
    const requested = process.argv.slice(2).filter(Boolean);
    const dirs = requested.length > 0 ? requested : DOMAINS.flatMap((domain) => findExtensionDirs(domain.root));

    if (dirs.length === 0) {
        console.log(`No extensions found (no payload.ts under ${DOMAINS.map((d) => d.root).join(", ")}).`);
        return;
    }

    const results = await Promise.allSettled(dirs.map(buildExtension));
    const failures = results.flatMap((result, index) => (result.status === "rejected" ? [{ dir: dirs[index], reason: result.reason }] : []));

    for (const { dir, reason } of failures) console.error(`✗ failed ${dir}`, reason);
    if (failures.length > 0) process.exit(1);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
