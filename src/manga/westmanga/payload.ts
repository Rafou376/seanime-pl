import { WEBSITE } from "virtual:website";
import { fetchJson } from "../../_shared/core/http";
import { absUrl, withQuery } from "../../_shared/core/url";
import { sortChapters } from "../../_shared/manga/provider-helpers";

type ContentsResponse = {
    data?: { title: string; slug: string; cover?: string | null }[];
};

type ComicResponse = {
    data?: {
        chapters: { slug: string; number: string; updated_at: { time: number } }[];
    };
};

type PagesResponse = {
    data?: { images: string[] };
};

type VisitTokenResponse = {
    status?: boolean;
    token?: string | null;
    expires_at: number;
};

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

export class Provider implements MangaProvider {
    private visitToken: { value: string; expiresAt: number } | null = null;

    getSettings(): Settings {
        return {};
    }

    async search(opts: QueryOptions): Promise<SearchResult[]> {
        const url = withQuery(`${WEBSITE}/api/contents`, {
            page: "1",
            per_page: "20",
            type: "Comic",
            ...(opts.query ? { q: opts.query } : {}),
        });

        const json = await this.fetchApi<ContentsResponse>(url);

        return (json?.data ?? []).map((manga) => ({
            id: manga.slug,
            title: manga.title,
            image: manga.cover ? absUrl(manga.cover, WEBSITE) : undefined,
        }));
    }

    async findChapters(id: string): Promise<ChapterDetails[]> {
        const json = await this.fetchApi<ComicResponse>(`${WEBSITE}/api/comic/${id}`);

        return sortChapters(
            (json?.data?.chapters ?? []).map((chapter) => ({
                id: chapter.slug,
                url: `${WEBSITE}/view/${chapter.slug}`,
                title: `Chapter ${chapter.number}`,
                chapter: chapter.number,
                updatedAt: new Date(chapter.updated_at.time * 1000).toISOString(),
            })),
        );
    }

    async findChapterPages(id: string): Promise<ChapterPage[]> {
        const json = await this.fetchApi<PagesResponse>(`${WEBSITE}/api/v/${id}`);

        return (json?.data?.images ?? []).map((image, index) => ({
            url: absUrl(image, WEBSITE),
            index,
            headers: { Referer: `${WEBSITE}/` },
        }));
    }

    private async fetchApi<T>(url: string): Promise<T | null> {
        return (await this.requestApi<T>(url, false)) ?? this.requestApi<T>(url, true);
    }

    private async requestApi<T>(url: string, refreshToken: boolean): Promise<T | null> {
        const token = await this.getVisitToken(refreshToken);

        return fetchJson<T>(url, {
            headers: {
                "User-Agent": USER_AGENT,
                "Sec-Fetch-Site": "same-origin",
                ...(token ? { "X-WM-Visit": token } : {}),
            },
        });
    }

    private async getVisitToken(refresh: boolean): Promise<string | null> {
        if (!refresh && this.visitToken && Date.now() < this.visitToken.expiresAt) return this.visitToken.value;

        const json = await fetchJson<VisitTokenResponse>(`${WEBSITE}/api/visit-token`, { headers: { "User-Agent": USER_AGENT } });

        this.visitToken = json?.status && json.token ? { value: json.token, expiresAt: json.expires_at * 1000 } : null;

        return this.visitToken?.value ?? null;
    }
}
