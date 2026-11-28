import { existsSync } from "fs";
import { basename, join } from "path";
import { Script } from "vm";
import { buildPayload } from "../build/payload";
import { DOMAINS, findExtensionDirs } from "../lib/domains";
import { declaredIds, isValidWebsite, manifestFile, readManifest } from "../lib/manifest";
import { readRegistry } from "../lib/registry";

let failed = false;

function fail(file: string, message: string) {
    console.error(`::error file=${file}::${message}`);
    failed = true;
}

function asString(value: unknown): string {
    return typeof value === "string" ? value : "";
}

async function main() {
    for (const domain of DOMAINS) {
        const registry = readRegistry(domain);
        const aliasOwners = new Map<string, string>();

        for (const [id, entry] of Object.entries(registry)) {
            for (const alias of entry.aliases ?? []) {
                if (typeof alias !== "string" || alias === "" || alias !== alias.toLowerCase()) {
                    fail(domain.registryPath, `has entry "${id}" with invalid alias ${JSON.stringify(alias)}`);
                } else if (registry[alias] || aliasOwners.has(alias)) {
                    fail(domain.registryPath, `has entry "${id}" with alias "${alias}" already used by "${registry[alias] ? alias : aliasOwners.get(alias)}"`);
                } else {
                    aliasOwners.set(alias, id);
                }
            }
        }

        for (const dir of findExtensionDirs(domain.root)) {
            const manifestPath = manifestFile(dir);
            const manifest = readManifest(dir);
            const payload = asString(manifest.payload);

            if (payload.trim() === "") {
                fail(manifestPath, "contains an empty payload");
                continue;
            }

            if (/^\s*(import|export)\s/m.test(payload)) {
                fail(manifestPath, "contains a payload with import/export");
            }

            try {
                new Script(payload, { filename: manifestPath });
            } catch (error) {
                fail(manifestPath, `contains a payload with invalid syntax: ${error instanceof Error ? error.message : error}`);
            }

            if (/^\/\/ .+\.tsx?$/m.test(payload)) {
                fail(manifestPath, "contains a payload with file-path comments");
            }
            if (manifest.language !== "javascript") {
                fail(manifestPath, `has language "${asString(manifest.language)}" instead of "javascript"`);
            }
            if (!/^(?:class\s+Provider\b|(?:var|let|const)\s+Provider\s*=\s*class\b)/m.test(payload)) {
                fail(manifestPath, "contains a payload without a top-level class Provider");
            }

            const folder = basename(dir);
            if (manifest.id !== folder) {
                fail(manifestPath, `has id "${asString(manifest.id)}" which differs from its folder name "${folder}"`);
            }
            if (!/^\d+\.\d+\.\d+$/.test(asString(manifest.version))) {
                fail(manifestPath, `has version "${asString(manifest.version)}" which is not a valid MAJOR.MINOR.PATCH version`);
            }

            if (!isValidWebsite(manifest.website)) {
                fail(manifestPath, `has website "${asString(manifest.website)}" which is not a valid origin without trailing slash`);
            } else if (!payload.includes(JSON.stringify(manifest.website))) {
                fail(manifestPath, "contains a payload that does not embed its website");
            }

            for (const id of declaredIds(manifest, domain.manifestField)) {
                if (!registry[id]) fail(manifestPath, `declares unknown ${domain.manifestField} "${id}"`);
            }

            try {
                if ((await buildPayload(dir, manifest)) !== payload) {
                    fail(manifestPath, "contains a payload that is out of date with its sources");
                }
            } catch (error) {
                fail(manifestPath, `contains a payload that cannot be rebuilt: ${error instanceof Error ? error.message : error}`);
            }

            const manifestSuffix = `/${dir}/manifest.json`;
            const manifestUri = asString(manifest.manifestURI);

            if (!/^https:\/\//.test(manifestUri) || !manifestUri.endsWith(manifestSuffix)) {
                fail(manifestPath, `has manifestURI "${manifestUri}" which does not end with "${manifestSuffix}"`);
                continue;
            }

            const iconPrefix = `${manifestUri.slice(0, -manifestSuffix.length)}/${dir}/`;
            const icon = asString(manifest.icon);

            if (icon !== `${iconPrefix}icon.ico`) {
                fail(manifestPath, `has icon "${icon}" instead of "${iconPrefix}icon.ico"`);
            } else if (!existsSync(join(dir, "icon.ico"))) {
                fail(manifestPath, `references icon file "icon.ico" which does not exist in ${dir}`);
            }
        }
    }

    if (failed) {
        process.exit(1);
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
