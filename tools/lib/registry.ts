import { readFileSync } from "fs";
import { Domain } from "./domains";

export type Registry = Record<string, { version?: number; file?: string; export?: string; aliases?: string[] }>;

export function readRegistry(domain: Domain): Registry {
    const text = readFileSync(domain.registryPath, "utf-8");

    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON in ${domain.registryPath}: ${error instanceof Error ? error.message : error}`);
    }
}
