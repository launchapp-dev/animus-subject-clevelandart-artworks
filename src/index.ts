import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-clevelandart-artworks";
const VERSION = "0.1.0";
const SUBJECT_KIND = "clevelandart.artwork";
const DEFAULT_API_URL = "https://openaccess-api.clevelandart.org/api";
const DEFAULT_QUERY = "monet";
const ARTWORK_FIELDS = [
  "id",
  "accession_number",
  "share_license_status",
  "tombstone",
  "title",
  "creation_date",
  "creation_date_earliest",
  "creation_date_latest",
  "creators",
  "culture",
  "technique",
  "department",
  "collection",
  "type",
  "measurements",
  "creditline",
  "copyright",
  "description",
  "did_you_know",
  "url",
  "images",
  "updated_at",
].join(",");

interface Config {
  apiUrl: string;
  query: string;
  localQuery?: string;
  limit: number;
  hasImage: boolean;
  cc0: boolean;
  department?: string;
  type?: string;
}

interface CmaImageAsset {
  url?: string | null;
  width?: string | number | null;
  height?: string | number | null;
  filesize?: string | number | null;
  filename?: string | null;
}

interface CmaImages {
  web?: CmaImageAsset | null;
  print?: CmaImageAsset | null;
  full?: CmaImageAsset | null;
}

interface CmaCreator {
  id?: number;
  description?: string | null;
  role?: string | null;
  biography?: string | null;
  name_in_original_language?: string | null;
  birth_year?: string | null;
  death_year?: string | null;
}

interface CmaArtwork {
  id?: number;
  accession_number?: string | null;
  share_license_status?: string | null;
  tombstone?: string | null;
  title?: string | null;
  creation_date?: string | null;
  creation_date_earliest?: number | null;
  creation_date_latest?: number | null;
  creators?: CmaCreator[] | null;
  culture?: string[] | null;
  technique?: string | null;
  department?: string | null;
  collection?: string | null;
  type?: string | null;
  measurements?: string | null;
  creditline?: string | null;
  copyright?: string | null;
  description?: string | null;
  did_you_know?: string | null;
  url?: string | null;
  images?: CmaImages | null;
  updated_at?: string | null;
}

interface CmaSearchResponse {
  info?: {
    total?: number;
    parameters?: Record<string, string>;
  };
  data?: CmaArtwork[];
}

interface CmaDetailResponse {
  data?: CmaArtwork;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("CLEVELANDART_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("CLEVELANDART_QUERY") ?? DEFAULT_QUERY,
    localQuery: optionalEnv("CLEVELANDART_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("CLEVELANDART_LIMIT"), 10, 50),
    hasImage: readBoolean(optionalEnv("CLEVELANDART_HAS_IMAGE"), true),
    cc0: readBoolean(optionalEnv("CLEVELANDART_CC0"), true),
    department: optionalEnv("CLEVELANDART_DEPARTMENT"),
    type: optionalEnv("CLEVELANDART_TYPE"),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function artworkId(record: CmaArtwork): string {
  return record.id === undefined ? "" : String(record.id);
}

function artworkSubjectId(id: string | number): string {
  return `${SUBJECT_KIND}:${encodePart(String(id))}`;
}

function parseArtworkSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!/^\d+$/.test(value) && !/^[A-Za-z0-9_.-]+$/.test(value)) throw new Error(`expected id '${SUBJECT_KIND}:<artwork-id-or-accession-number>', got '${id}'`);
  return value;
}

function titleFromRecord(record: CmaArtwork): string {
  return record.title || record.accession_number || artworkId(record);
}

function primaryCreator(record: CmaArtwork): string | undefined {
  return record.creators?.find((creator) => creator.role?.toLowerCase() === "artist")?.description ?? record.creators?.[0]?.description ?? undefined;
}

function imageUrlFromRecord(record: CmaArtwork): string | undefined {
  return record.images?.web?.url ?? record.images?.print?.url ?? record.images?.full?.url ?? undefined;
}

function nativeStatus(record: CmaArtwork): string {
  const isCc0 = record.share_license_status?.toUpperCase() === "CC0";
  if (isCc0 && imageUrlFromRecord(record)) return "cc0-image";
  if (isCc0) return "cc0";
  if (imageUrlFromRecord(record)) return "image";
  return "artwork";
}

function statusFromRecord(record: CmaArtwork): SubjectStatus {
  return record.id !== undefined && titleFromRecord(record) ? "done" : "ready";
}

function priorityFromRecord(record: CmaArtwork): number {
  if (nativeStatus(record) === "cc0-image") return 2;
  if (imageUrlFromRecord(record)) return 3;
  if (record.share_license_status?.toUpperCase() === "CC0") return 4;
  return 5;
}

function updatedAtFromRecord(record: CmaArtwork, fetchedAt: string): string {
  if (!record.updated_at) return fetchedAt;
  const normalized = record.updated_at.includes("T") ? record.updated_at : `${record.updated_at.replace(" ", "T")}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? fetchedAt : parsed.toISOString();
}

function labelsFromRecord(record: CmaArtwork): string[] {
  const labels = new Set<string>(["clevelandart", "cleveland-museum-of-art", "artwork", nativeStatus(record)]);
  if (record.department) labels.add(`department:${normalizeLabelValue(record.department)}`);
  if (record.type) labels.add(`type:${normalizeLabelValue(record.type)}`);
  if (record.collection) labels.add(`collection:${normalizeLabelValue(record.collection)}`);
  for (const culture of record.culture ?? []) labels.add(`culture:${normalizeLabelValue(culture)}`);
  if (record.share_license_status) labels.add(`license:${normalizeLabelValue(record.share_license_status)}`);
  if (record.share_license_status?.toUpperCase() === "CC0") labels.add("cc0");
  if (imageUrlFromRecord(record)) labels.add("image");
  return [...labels];
}

function descriptionFromRecord(record: CmaArtwork): string {
  return [primaryCreator(record), record.creation_date, record.technique, record.department].filter(Boolean).join(" | ");
}

function subjectFromRecord(_config: Config, record: CmaArtwork, fetchedAt = new Date().toISOString()): Subject {
  return {
    id: artworkSubjectId(artworkId(record)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: fetchedAt,
    updated_at: updatedAtFromRecord(record, fetchedAt),
    labels: labelsFromRecord(record),
    assignee: primaryCreator(record) || record.department || undefined,
    url: record.url ?? undefined,
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      artwork_id: record.id,
      accession_number: record.accession_number,
      share_license_status: record.share_license_status,
      tombstone: record.tombstone,
      creator: primaryCreator(record),
      creation_date: record.creation_date,
      creation_date_earliest: record.creation_date_earliest,
      creation_date_latest: record.creation_date_latest,
      culture: record.culture,
      technique: record.technique,
      department: record.department,
      collection: record.collection,
      type: record.type,
      measurements: record.measurements,
      creditline: record.creditline,
      copyright: record.copyright,
      image_url: imageUrlFromRecord(record),
      image_width: record.images?.web?.width,
      image_height: record.images?.web?.height,
      updated_at_source: record.updated_at,
      raw: record,
    },
  };
}

function recordsFromSearchResponse(response: CmaSearchResponse, limit: number): CmaArtwork[] {
  return (response.data ?? []).slice(0, limit);
}

function matchesConfiguredFilters(config: Config, record: CmaArtwork): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    artworkId(record),
    record.accession_number,
    titleFromRecord(record),
    primaryCreator(record),
    record.creation_date,
    record.technique,
    record.department,
    record.collection,
    record.type,
    record.measurements,
    record.creditline,
    record.description,
    record.did_you_know,
    record.culture?.join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: CmaArtwork, params: SubjectListParams): boolean {
  if (!artworkId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class ClevelandArtArtworksClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Cleveland Museum of Art API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async search(): Promise<CmaSearchResponse> {
    return this.requestJson<CmaSearchResponse>("/artworks/", (url) => {
      url.searchParams.set("q", this.config.query);
      url.searchParams.set("limit", String(this.config.limit));
      url.searchParams.set("fields", ARTWORK_FIELDS);
      if (this.config.hasImage) url.searchParams.set("has_image", "1");
      if (this.config.cc0) url.searchParams.set("cc0", "");
      if (this.config.department) url.searchParams.set("department", this.config.department);
      if (this.config.type) url.searchParams.set("type", this.config.type);
    });
  }

  async get(id: string | number): Promise<CmaDetailResponse> {
    return this.requestJson<CmaDetailResponse>(`/artworks/${encodePart(String(id))}`, (url) => {
      url.searchParams.set("fields", ARTWORK_FIELDS);
    });
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: ClevelandArtArtworksClient; config: Config } | null = null;
  const runtime = (): { client: ClevelandArtArtworksClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new ClevelandArtArtworksClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const response = await client.search();
      const fetchedAt = new Date().toISOString();
      return {
        subjects: recordsFromSearchResponse(response, config.limit)
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(config, record, fetchedAt)),
        next_cursor: null,
        fetched_at: fetchedAt,
      };
    },
    async get(params) {
      const { client, config } = runtime();
      const response = await client.get(parseArtworkSubjectId(params.id));
      if (!response.data) throw new Error(`Cleveland Museum of Art artwork not found: ${params.id}`);
      return subjectFromRecord(config, response.data);
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["artwork", "image", "cc0", "cc0-image"],
        status_dispatch_hints: [{ native_status: "cc0-image", status: "done" }],
        custom_fields: [
          "artwork_id",
          "accession_number",
          "share_license_status",
          "tombstone",
          "creator",
          "creation_date",
          "creation_date_earliest",
          "creation_date_latest",
          "culture",
          "technique",
          "department",
          "collection",
          "type",
          "measurements",
          "creditline",
          "copyright",
          "image_url",
          "image_width",
          "image_height",
          "updated_at_source",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.search();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  ClevelandArtArtworksClient,
  artworkId,
  artworkSubjectId,
  descriptionFromRecord,
  imageUrlFromRecord,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseArtworkSubjectId,
  primaryCreator,
  priorityFromRecord,
  recordsFromSearchResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
  updatedAtFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Cleveland Museum of Art artwork subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "CLEVELANDART_QUERY", description: `Optional Cleveland Museum of Art artwork search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "CLEVELANDART_API_URL", description: `Optional Cleveland Museum of Art API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "CLEVELANDART_LOCAL_QUERY", description: "Optional local text query applied to artworks after fetch.", required: false },
    { name: "CLEVELANDART_LIMIT", description: "Optional maximum artwork count from 1 to 50. Defaults to 10.", required: false },
    { name: "CLEVELANDART_HAS_IMAGE", description: "Optional boolean for requiring artworks with a web image asset. Defaults to true.", required: false },
    { name: "CLEVELANDART_CC0", description: "Optional boolean for filtering to CC0 Open Access artworks. Defaults to true.", required: false },
    { name: "CLEVELANDART_DEPARTMENT", description: "Optional Cleveland Museum of Art department filter.", required: false },
    { name: "CLEVELANDART_TYPE", description: "Optional Cleveland Museum of Art artwork type filter.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
