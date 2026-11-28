import * as esbuild from "esbuild";
import { posix } from "path";
import { domainForDir } from "../lib/domains";
import { Manifest, declaredIds } from "../lib/manifest";
import { extractorsMapModule } from "./extractors-map";
import { postProcess } from "./post-process";
import { VirtualModule, virtualModulesPlugin } from "./virtual-modules";

export async function buildPayload(dir: string, manifest: Manifest): Promise<string> {
    const domain = domainForDir(dir);

    const modules: Record<string, VirtualModule> = {
        "virtual:website": { contents: `export const WEBSITE = ${JSON.stringify(manifest.website)};` },
    };
    const extractors = declaredIds(manifest, "extractors");
    if (extractors.length > 0) modules["virtual:extractors-map"] = extractorsMapModule(domain, extractors);

    const result = await esbuild.build({
        entryPoints: [posix.join(dir, "payload.ts")],
        bundle: true,
        write: false,
        target: "es2020",
        platform: "neutral",
        charset: "utf8",
        plugins: [virtualModulesPlugin(modules)],
    });

    return postProcess(result.outputFiles[0]!.text);
}
