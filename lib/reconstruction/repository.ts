import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  productionDocumentSchema,
  type AnatomyReview,
  type CandidateTransformation,
  type GeneratorBenchmark,
  type ManualCandidateManifest,
  type ProductionDocument,
  type PublicationDecision,
  type ReconstructionBrief,
  type ReferenceInput,
} from "./schemas";

export type ProductionIssue = {
  code: string;
  path: string;
  message: string;
};

function duplicates(values: string[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }

  return [...repeated];
}

function documentId(document: ProductionDocument) {
  if (document.kind === "reconstruction_brief") return `brief:${document.version}`;
  if (document.kind === "publication_decision") return `decision:${document.decidedAt}`;
  if (document.kind === "manual_candidate_manifest") return `manual:${document.candidateId}`;
  return `${document.kind}:${document.id}`;
}

function descendsFrom(
  candidateId: string,
  sourceCandidateId: string,
  transformationsByOutput: Map<string, CandidateTransformation>,
) {
  let current = candidateId;
  const visited = new Set<string>();
  while (!visited.has(current)) {
    if (current === sourceCandidateId) return true;
    visited.add(current);
    const transformation = transformationsByOutput.get(current);
    if (!transformation) return false;
    current = transformation.sourceCandidateId;
  }
  return false;
}

export function validateProductionDocuments(documents: ProductionDocument[]): ProductionIssue[] {
  const issues: ProductionIssue[] = [];
  const bySpecies = new Map<string, ProductionDocument[]>();
  for (const document of documents) {
    const speciesDocuments = bySpecies.get(document.speciesSlug) ?? [];
    speciesDocuments.push(document);
    bySpecies.set(document.speciesSlug, speciesDocuments);
  }

  for (const [speciesSlug, speciesDocuments] of bySpecies) {
    for (const id of duplicates(speciesDocuments.map(documentId))) {
      issues.push({
        code: "duplicate_document",
        path: `${speciesSlug}/${id}`,
        message: `Duplicate production document ${id}`,
      });
    }

    const briefs = new Map(
      speciesDocuments
        .filter((document): document is ReconstructionBrief => document.kind === "reconstruction_brief")
        .map((brief) => [brief.version, brief]),
    );
    const references = new Map(
      speciesDocuments
        .filter((document): document is ReferenceInput => document.kind === "reference_input")
        .map((reference) => [reference.id, reference]),
    );
    const benchmarks = new Map(
      speciesDocuments
        .filter((document): document is GeneratorBenchmark => document.kind === "generator_benchmark")
        .map((benchmark) => [benchmark.id, benchmark]),
    );
    const transformations = speciesDocuments.filter(
      (document): document is CandidateTransformation => document.kind === "candidate_transformation",
    );
    const manualCandidates = speciesDocuments.filter(
      (document): document is ManualCandidateManifest =>
        document.kind === "manual_candidate_manifest",
    );
    const transformationsByOutput = new Map(
      transformations.map((transformation) => [transformation.output.candidateId, transformation]),
    );
    const reviews = new Map(
      speciesDocuments
        .filter((document): document is AnatomyReview => document.kind === "anatomy_review")
        .map((review) => [review.id, review]),
    );

    for (const brief of briefs.values()) {
      for (const id of duplicates(brief.constraints.map((constraint) => constraint.id))) {
        issues.push({
          code: "duplicate_constraint",
          path: `${speciesSlug}/brief/${brief.version}/${id}`,
          message: `Duplicate reconstruction constraint ${id}`,
        });
      }
    }

    for (const benchmark of benchmarks.values()) {
      if (!references.has(benchmark.inputReferenceId)) {
        issues.push({
          code: "missing_reference_input",
          path: `${speciesSlug}/benchmarks/${benchmark.id}`,
          message: `Unknown reference input ${benchmark.inputReferenceId}`,
        });
      }
    }

    const knownCandidateIds = new Set([
      ...[...benchmarks.values()].flatMap((benchmark) =>
        benchmark.output ? [benchmark.output.candidateId] : [],
      ),
      ...transformations.map((transformation) => transformation.output.candidateId),
      ...manualCandidates.map((candidate) => candidate.candidateId),
    ]);
    for (const transformation of transformations) {
      if (!knownCandidateIds.has(transformation.sourceCandidateId)) {
        issues.push({
          code: "missing_source_candidate",
          path: `${speciesSlug}/transformations/${transformation.id}`,
          message: `Unknown source candidate ${transformation.sourceCandidateId}`,
        });
      }
    }

    for (const review of reviews.values()) {
      const brief = briefs.get(review.briefVersion);
      if (!brief) {
        issues.push({
          code: "missing_brief",
          path: `${speciesSlug}/reviews/${review.id}`,
          message: `Unknown reconstruction brief ${review.briefVersion}`,
        });
        continue;
      }

      const resultIds = new Set(review.results.map((result) => result.constraintId));
      for (const constraint of brief.constraints.filter((constraint) => constraint.mandatory)) {
        if (!resultIds.has(constraint.id)) {
          issues.push({
            code: "missing_constraint_review",
            path: `${speciesSlug}/reviews/${review.id}/${constraint.id}`,
            message: `Mandatory constraint ${constraint.id} was not reviewed`,
          });
        }
      }

      const constraintIds = new Set(brief.constraints.map((constraint) => constraint.id));
      for (const result of review.results) {
        if (!constraintIds.has(result.constraintId)) {
          issues.push({
            code: "unknown_constraint_review",
            path: `${speciesSlug}/reviews/${review.id}/${result.constraintId}`,
            message: `Review references unknown constraint ${result.constraintId}`,
          });
        }
      }
    }

    const decisions = speciesDocuments.filter(
      (document): document is PublicationDecision => document.kind === "publication_decision",
    );

    for (const decision of decisions) {
      if (!briefs.has(decision.briefVersion)) {
        issues.push({
          code: "missing_brief",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: `Publication decision references unknown brief ${decision.briefVersion}`,
        });
      }

      if (decision.status !== "publishable") continue;

      const benchmark = decision.selectedBenchmarkId
        ? benchmarks.get(decision.selectedBenchmarkId)
        : undefined;
      const review = decision.anatomyReviewId ? reviews.get(decision.anatomyReviewId) : undefined;

      if (!benchmark || benchmark.status !== "selected" || !benchmark.output) {
        issues.push({
          code: "invalid_selected_benchmark",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "Publishable decision does not resolve to a selected completed benchmark",
        });
      }

      if (!review || review.status !== "pass" || review.reviewer.type !== "human_scientific") {
        issues.push({
          code: "invalid_anatomy_review",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "Publishable decision does not resolve to a passing human scientific review",
        });
      }

      const reviewedCandidate = review?.candidateId;
      const finalCandidate = decision.finalArtifact?.candidateId;
      const benchmarkCandidate = benchmark?.output?.candidateId;
      if (
        !reviewedCandidate ||
        !finalCandidate ||
        reviewedCandidate !== finalCandidate ||
        !benchmarkCandidate ||
        !descendsFrom(finalCandidate, benchmarkCandidate, transformationsByOutput)
      ) {
        issues.push({
          code: "candidate_mismatch",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "The reviewed final artifact must descend from the selected benchmark candidate",
        });
      }
    }
  }

  return issues;
}

async function findJsonFiles(directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }

  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "candidates" ? [] : findJsonFiles(entryPath);
      }
      return entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
    }),
  );

  return files.flat().sort();
}

export async function loadProductionDocuments(root = process.cwd()) {
  const productionRoot = path.join(root, "production");
  const files = await findJsonFiles(productionRoot);
  const documents: ProductionDocument[] = [];
  const issues: ProductionIssue[] = [];

  for (const file of files) {
    const relativePath = path.relative(root, file);
    try {
      const json: unknown = JSON.parse(await readFile(file, "utf8"));
      const parsed = productionDocumentSchema.safeParse(json);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            code: "invalid_document",
            path: `${relativePath}:${issue.path.join(".")}`,
            message: issue.message,
          });
        }
        continue;
      }
      documents.push(parsed.data);
    } catch (error) {
      issues.push({
        code: "unreadable_document",
        path: relativePath,
        message: error instanceof Error ? error.message : "Unable to read production document",
      });
    }
  }

  return { documents, issues };
}

function resolveInside(base: string, relativePath: string) {
  const resolved = path.resolve(base, relativePath);
  const prefix = `${path.resolve(base)}${path.sep}`;
  return resolved.startsWith(prefix) ? resolved : null;
}

async function digestFile(file: string) {
  const contents = await readFile(file);
  return createHash("sha256").update(contents).digest("hex");
}

async function validateFile(
  root: string,
  speciesSlug: string,
  relativePath: string,
  expectedDigest: string | null,
  issuePath: string,
): Promise<ProductionIssue[]> {
  const speciesRoot = path.join(root, "production", speciesSlug);
  const file = resolveInside(speciesRoot, relativePath);
  if (!file) {
    return [{ code: "unsafe_path", path: issuePath, message: `Path escapes the species directory: ${relativePath}` }];
  }

  try {
    if (expectedDigest && (await digestFile(file)) !== expectedDigest) {
      return [{ code: "digest_mismatch", path: issuePath, message: `SHA-256 mismatch for ${relativePath}` }];
    }
    if (!expectedDigest) await readFile(file);
    return [];
  } catch {
    return [{ code: "missing_file", path: issuePath, message: `Missing production file ${relativePath}` }];
  }
}

export async function validateProductionRoot(root = process.cwd()): Promise<ProductionIssue[]> {
  const { documents, issues } = await loadProductionDocuments(root);
  issues.push(...validateProductionDocuments(documents));

  for (const document of documents) {
    if (document.kind === "reference_input") {
      issues.push(
        ...(await validateFile(
          root,
          document.speciesSlug,
          document.file,
          document.sha256,
          `${document.speciesSlug}/references/${document.id}`,
        )),
      );

      if (document.source.type === "ai_generated") {
        issues.push(
          ...(await validateFile(
            root,
            document.speciesSlug,
            document.source.promptFile,
            null,
            `${document.speciesSlug}/references/${document.id}/prompt`,
          )),
        );
      }
    }

    if (document.kind === "generator_benchmark" && document.output) {
      issues.push(
        ...(await validateFile(
          root,
          document.speciesSlug,
          document.output.file,
          document.output.sha256,
          `${document.speciesSlug}/benchmarks/${document.id}/output`,
        )),
      );
    }


    if (document.kind === "candidate_transformation") {
      issues.push(
        ...(await validateFile(
          root,
          document.speciesSlug,
          document.output.file,
          document.output.sha256,
          `${document.speciesSlug}/transformations/${document.id}/output`,
        )),
      );
      if (document.workingFile) {
        issues.push(
          ...(await validateFile(
            root,
            document.speciesSlug,
            document.workingFile.file,
            document.workingFile.sha256,
            `${document.speciesSlug}/transformations/${document.id}/working-file`,
          )),
        );
      }
    }

    if (document.kind === "manual_candidate_manifest") {
      issues.push(
        ...(await validateFile(
          root,
          document.speciesSlug,
          document.output.file,
          document.output.sha256,
          `${document.speciesSlug}/manual/${document.candidateId}/output`,
        )),
      );
      issues.push(
        ...(await validateFile(
          root,
          document.speciesSlug,
          document.workingFile.file,
          document.workingFile.sha256,
          `${document.speciesSlug}/manual/${document.candidateId}/working-file`,
        )),
      );
    }

    if (document.kind === "publication_decision" && document.status === "publishable" && document.finalArtifact) {
      const publicFile = resolveInside(path.join(root, "public"), document.finalArtifact.webPath.replace(/^\/+/, ""));
      if (!publicFile) {
        issues.push({
          code: "unsafe_path",
          path: `${document.speciesSlug}/publication/${document.decidedAt}`,
          message: `Unsafe public artifact path ${document.finalArtifact.webPath}`,
        });
      } else {
        try {
          if ((await digestFile(publicFile)) !== document.finalArtifact.sha256) {
            issues.push({
              code: "digest_mismatch",
              path: `${document.speciesSlug}/publication/${document.decidedAt}`,
              message: `SHA-256 mismatch for ${document.finalArtifact.webPath}`,
            });
          }
        } catch {
          issues.push({
            code: "missing_file",
            path: `${document.speciesSlug}/publication/${document.decidedAt}`,
            message: `Missing public artifact ${document.finalArtifact.webPath}`,
          });
        }
      }
    }
  }

  return issues;
}
