import type { PublicationBinding } from "../../lib/content/publication";
import type {
  AssetFile,
  SearchTaxon,
  TaxonRecord,
} from "../../lib/content/schemas";

export function makeAssetFile(overrides: Partial<AssetFile> = {}): AssetFile {
  return {
    id: "trex-exterior-v1",
    url: "/specimens/tyrannosaurus-rex/exterior.glb",
    format: "glb",
    sha256: "a".repeat(64),
    sourceUrl: "https://example.org/source-record",
    license: "CC BY 4.0",
    attribution: "Test fixture",
    ...overrides,
  };
}

export function makeValidTaxonRecord(): TaxonRecord {
  return {
    slug: "tyrannosaurus-rex",
    scientificName: "Tyrannosaurus rex",
    commonName: "T. rex",
    aliases: ["T-Rex"],
    status: "reconstruction_available",
    taxonomicStatus: "valid",
    acceptedSlug: null,
    summary: "A large-bodied tyrannosaurid from the latest Cretaceous of western North America.",
    classification: ["Dinosauria", "Theropoda", "Tyrannosauridae"],
    temporalRange: { minMa: 66, maxMa: 68, label: "Late Cretaceous" },
    localities: ["Western North America"],
    diet: "Carnivore",
    measurements: [{ label: "Adult mass", value: "6,000–8,000 kg", confidence: "medium" }],
    discovery: "Named by Henry Fairfield Osborn in 1905.",
    fossilBasis: "Multiple partial skeletons, including several comparatively complete individuals.",
    claims: [
      {
        id: "trex-horizontal-posture",
        topic: "Posture",
        claim: "The torso was balanced approximately horizontally over the hips.",
        evidenceClass: "biomechanical_inference",
        confidence: "high",
        referenceIds: ["smithsonian-nations-trex"],
        reviewedAt: "2026-08-11",
      },
    ],
    referenceIds: ["smithsonian-nations-trex"],
    reviewedAt: "2026-08-11",
    recordVersion: "1.0.0",
    assets: {
      exterior: { ...makeAssetFile(), briefVersion: "1.0.0" },
      skeleton: null,
      evidenceSkeleton: null,
      colorVariants: [],
      hotspots: [],
      reviewedAgainstBrief: true,
    },
  };
}

export const reconstructionApprovalFixture: PublicationBinding = {
  speciesSlug: "tyrannosaurus-rex",
  dossierVersion: "1.0.0",
  briefVersion: "1.0.0",
  candidateId: "trex-exterior-v1",
  webPath: "/specimens/tyrannosaurus-rex/exterior.glb",
  sha256: "a".repeat(64),
};

export const trexResearchOnlyFixture: TaxonRecord = {
  ...makeValidTaxonRecord(),
  status: "research_available",
  assets: {
    exterior: null,
    skeleton: null,
    evidenceSkeleton: null,
    colorVariants: [],
    hotspots: [],
    reviewedAgainstBrief: false,
  },
};

export const fixtureTaxa: SearchTaxon[] = [
  trexResearchOnlyFixture,
  {
    slug: "velociraptor-mongoliensis",
    scientificName: "Velociraptor mongoliensis",
    commonName: "Velociraptor",
    aliases: ["velocirapter"],
    status: "index_only",
    taxonomicStatus: "valid",
    acceptedSlug: null,
  },
  {
    slug: "apatosaurus-ajax",
    scientificName: "Apatosaurus ajax",
    commonName: "Apatosaurus",
    aliases: [],
    status: "index_only",
    taxonomicStatus: "valid",
    acceptedSlug: null,
  },
];
