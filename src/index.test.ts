import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://openaccess-api.clevelandart.org/api",
  query: "monet",
  limit: 10,
  hasImage: true,
  cc0: true,
};

const artwork = {
  id: 135382,
  accession_number: "1958.39",
  share_license_status: "CC0",
  tombstone: "The Red Kerchief, c. 1868-73. Claude Monet.",
  title: "The Red Kerchief",
  creation_date: "c. 1868-73",
  creation_date_earliest: 1868,
  creation_date_latest: 1873,
  creators: [{ description: "Claude Monet (French, 1840-1926)", role: "artist" }],
  culture: ["France, 19th century"],
  technique: "oil on fabric",
  department: "Modern European Painting and Sculpture",
  collection: "MODERN - Painting",
  type: "Painting",
  measurements: "Overall: 90 x 72.7 cm",
  creditline: "Gift of the Hanna Fund",
  copyright: null,
  description: "A figure outside a window.",
  did_you_know: null,
  url: "https://clevelandart.org/art/1958.39",
  images: {
    web: {
      url: "https://openaccess-cdn.clevelandart.org/1958.39/1958.39_web.jpg",
      width: "723",
      height: "900",
    },
  },
  updated_at: "2026-05-29 06:55:07.487000",
};

describe("Cleveland Museum artwork helpers", () => {
  it("builds ids", () => {
    expect(artworkSubjectId(135382)).toBe("clevelandart.artwork:135382");
    expect(parseArtworkSubjectId("clevelandart.artwork:135382")).toBe("135382");
    expect(parseArtworkSubjectId("clevelandart.artwork:1958.39")).toBe("1958.39");
    expect(() => parseArtworkSubjectId("clevelandart.artwork:not valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, artwork, "2026-05-30T13:45:00Z");
    expect(subject.id).toBe("clevelandart.artwork:135382");
    expect(subject.kind).toBe("clevelandart.artwork");
    expect(subject.title).toBe("The Red Kerchief");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("cc0-image");
    expect(subject.assignee).toBe("Claude Monet (French, 1840-1926)");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://clevelandart.org/art/1958.39");
    expect(subject.updated_at).toBe("2026-05-29T06:55:07.487Z");
    expect(subject.custom?.artwork_id).toBe(135382);
    expect(subject.custom?.image_url).toBe("https://openaccess-cdn.clevelandart.org/1958.39/1958.39_web.jpg");
  });

  it("extracts artwork fields", () => {
    expect(artworkId(artwork)).toBe("135382");
    expect(titleFromRecord(artwork)).toBe("The Red Kerchief");
    expect(primaryCreator(artwork)).toBe("Claude Monet (French, 1840-1926)");
    expect(imageUrlFromRecord(artwork)).toBe("https://openaccess-cdn.clevelandart.org/1958.39/1958.39_web.jpg");
    expect(descriptionFromRecord(artwork)).toBe("Claude Monet (French, 1840-1926) | c. 1868-73 | oil on fabric | Modern European Painting and Sculpture");
    expect(nativeStatus({ ...artwork, share_license_status: "Copyrighted" })).toBe("image");
    expect(nativeStatus({ ...artwork, images: null })).toBe("cc0");
    expect(statusFromRecord({})).toBe("ready");
    expect(priorityFromRecord({ ...artwork, share_license_status: "Other", images: null })).toBe(5);
    expect(updatedAtFromRecord({ updated_at: "bad-date" }, "2026-05-30T13:45:00Z")).toBe("2026-05-30T13:45:00Z");
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(artwork)).toEqual([
      "clevelandart",
      "cleveland-museum-of-art",
      "artwork",
      "cc0-image",
      "department:modern-european-painting-and-sculpture",
      "type:painting",
      "collection:modern-painting",
      "culture:france-19th-century",
      "license:cc0",
      "cc0",
      "image",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "monet" }, artwork)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, artwork)).toBe(false);
    expect(matchesFilters(config, artwork, { labels_all: ["clevelandart", "image"] })).toBe(true);
  });

  it("normalizes API responses", () => {
    expect(recordsFromSearchResponse({ data: [artwork, { ...artwork, id: 130707 }] }, 1)).toEqual([artwork]);
    expect(recordsFromSearchResponse({}, 10)).toEqual([]);
  });
});
