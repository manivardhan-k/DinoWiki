import { validateContent } from "../content/repository";
import type { PublicationBinding } from "../content/publication";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  productionDocumentSchema,
  twoViewExperimentSchema,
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

function inspectProductionDocuments(documents: ProductionDocument[]) {
  const inputs: { speciesSlug: string; file: string; sha256: string; path: string }[] = [];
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
      const primary = references.get(benchmark.inputReferenceId);
      if (!primary) {
        issues.push({
          code: "missing_reference_input",
          path: `${speciesSlug}/benchmarks/${benchmark.id}`,
          message: `Unknown reference input ${benchmark.inputReferenceId}`,
        });
      }

      const config = benchmark.config;
      if (!benchmark.id.includes("two-view") && !("secondaryReferenceId" in config) &&
          !("fusionMode" in config) && !("inputs" in config)) continue;

      const run = twoViewExperimentSchema.safeParse(benchmark);
      const runPath = `${speciesSlug}/benchmarks/${benchmark.id}`;
      if (!run.success) {
        for (const issue of run.error.issues) {
          issues.push({ code: "invalid_multiview", path: `${runPath}/${issue.path.join(".")}`, message: issue.message });
        }
        continue;
      }
      const { secondaryReferenceId, experimentalPatchCommit, inputs: [front, rear] } = run.data.config;
      const secondary = references.get(secondaryReferenceId);
      if (!secondary) {
        issues.push({ code: "missing_reference_input", path: runPath, message: `Unknown secondary reference ${secondaryReferenceId}` });
        continue;
      }
      if (!primary) continue;
      if (primary.sha256 === secondary.sha256 || front === rear ||
          primary.role !== "generator_input" || secondary.role !== "generator_input") {
        issues.push({ code: "invalid_multiview", path: runPath, message: "Two distinct generator references and input files are required" });
      }
      if (!benchmark.codeRevision.endsWith(`+${experimentalPatchCommit}`)) {
        issues.push({ code: "invalid_multiview", path: runPath, message: "Patch commit does not match the code revision" });
      }
      // The reference records pin the ordered input bytes, including the copies stored with each run.
      inputs.push(
        { speciesSlug, file: front, sha256: primary.sha256, path: `${runPath}/inputs/0` },
        { speciesSlug, file: rear, sha256: secondary.sha256, path: `${runPath}/inputs/1` },
      );
    }

    const outputs = [
      ...[...benchmarks.values()].flatMap((benchmark) => benchmark.output ? [benchmark.output] : []),
      ...transformations.map((item) => item.output),
      ...manualCandidates.map((item) => item.output),
    ];
    const outputsById = new Map(outputs.map((output) => [output.candidateId, output]));
    if (outputsById.size !== outputs.length) {
      issues.push({ code: "duplicate_candidate", path: speciesSlug, message: "Candidate IDs must identify unique artifacts" });
    }
    for (const transformation of transformations) {
      if (!outputsById.has(transformation.sourceCandidateId)) {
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

    if (decisions.length !== 1) {
      issues.push({
        code: decisions.length ? "duplicate_publication_decision" : "missing_publication_decision",
        path: speciesSlug,
        message: "Each production packet requires exactly one publication decision",
      });
    }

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

      const manual = manualCandidates.find((candidate) => candidate.candidateId === decision.manualCandidateId);
      if (decision.manualCandidateId) {
        // Historical drafts can lack provenance. They cannot be selected until it is supplied.
        if (decision.selectedBenchmarkId || !manual || manual.sourceBriefVersion !== decision.briefVersion ||
            manual.tool.name !== "Blender" || !manual.tool.scriptSha256 ||
            !manual.inputReferenceIds?.length || manual.inputReferenceIds.some((id) => !references.has(id))) {
          issues.push({
            code: "invalid_manual_origin",
            path: `${speciesSlug}/publication/${decision.decidedAt}`,
            message: "Manual origin needs the matching brief, Blender script digest and known reference inputs",
          });
        }
      } else if (!benchmark || benchmark.status !== "selected" || !benchmark.output) {
        issues.push({
          code: "invalid_selected_benchmark",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "Publishable decision does not resolve to a selected completed benchmark",
        });
      }

      const signoff = decision.humanScientificReview;
      if (!review || review.status !== "pass" || review.reviewer.type !== "human_scientific" ||
          review.briefVersion !== decision.briefVersion || review.reviewer.name !== signoff?.reviewerName ||
          review.reviewer.qualification !== signoff?.qualification || review.reviewedAt !== signoff?.reviewedAt) {
        issues.push({
          code: "invalid_anatomy_review",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "Publishable decision does not resolve to a passing human scientific review",
        });
      }

      const final = decision.finalArtifact;
      const output = final && outputsById.get(final.candidateId);
      const origin = manual?.candidateId ?? benchmark?.output?.candidateId;
      if (
        !final || !origin || !output ||
        !descendsFrom(final.candidateId, origin, transformationsByOutput) ||
        briefs.get(decision.briefVersion)?.dossierVersion !== decision.dossierVersion ||
        review?.candidateId !== final.candidateId || review.candidateSha256 !== final.sha256 ||
        output.file !== final.file || output.sha256 !== final.sha256 ||
        output.fileSizeBytes !== final.fileSizeBytes || decision.performanceReview.fileSizeBytes !== final.fileSizeBytes ||
        !final.webPath.startsWith(`/specimens/${speciesSlug}/`)
      ) {
        issues.push({
          code: "candidate_mismatch",
          path: `${speciesSlug}/publication/${decision.decidedAt}`,
          message: "Final artifact, origin, dossier, brief and reviewed bytes must agree",
        });
      }
    }
  }

  return { issues, inputs };
}

export function validateProductionDocuments(documents: ProductionDocument[]) {
  return inspectProductionDocuments(documents).issues;
}

async function findJsonFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });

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
  let files: string[];
  try {
    files = await findJsonFiles(productionRoot);
  } catch (error) {
    return {
      documents: [],
      issues: [{ code: "missing_production", path: productionRoot, message: `Cannot read production directory: ${error}` }],
    };
  }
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
      if (path.relative(productionRoot, file).split(path.sep)[0] !== parsed.data.speciesSlug) {
        issues.push({ code: "wrong_species", path: relativePath, message: "Document belongs to a different species" });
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

async function checkPublications(root: string) {
  const { documents, issues } = await loadProductionDocuments(root);
  if (!documents.length && !issues.length) {
    issues.push({ code: "missing_production", path: "production", message: "No production documents found" });
  }
  const packet = inspectProductionDocuments(documents);
  issues.push(...packet.issues);
  for (const input of packet.inputs) {
    issues.push(...await validateFile(root, input.speciesSlug, input.file, input.sha256, input.path));
  }
  const approvals: PublicationBinding[] = [];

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
            document.source.promptSha256 ?? null,
            `${document.speciesSlug}/references/${document.id}/prompt`,
          )),
        );
        const chroma = document.source.chroma;
        if (chroma) {
          issues.push(...await validateFile(root, document.speciesSlug, chroma.file, chroma.sha256,
            `${document.speciesSlug}/references/${document.id}/chroma`));
        }
      }
    }

    if (document.kind === "generator_benchmark" && document.logPath) {
      issues.push(...await validateFile(root, document.speciesSlug, document.logPath, document.logSha256 ?? null,
        `${document.speciesSlug}/benchmarks/${document.id}/log`));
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
      if (document.tool.scriptSha256) {
        const script = resolveInside(path.join(root, "scripts/reconstruction"), path.resolve(root, document.tool.script));
        const issuePath = `${document.speciesSlug}/manual/${document.candidateId}/script`;
        if (!script || !document.tool.script.startsWith("scripts/reconstruction/")) {
          issues.push({ code: "unsafe_path", path: issuePath, message: "Invalid reconstruction script path" });
        } else if (await digestFile(script).catch(() => null) !== document.tool.scriptSha256) {
          issues.push({ code: "invalid_script", path: issuePath, message: "Missing Blender script or SHA-256 mismatch" });
        }
      }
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
      const { candidateId, webPath, sha256 } = document.finalArtifact;
      const { speciesSlug, briefVersion, dossierVersion } = document;
      approvals.push({ speciesSlug, briefVersion, dossierVersion, candidateId, webPath, sha256 });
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

  issues.push(...validateContent(approvals));
  return { issues, approvals };
}

export async function validateProductionRoot(root = process.cwd()) {
  return (await checkPublications(root)).issues;
}

export async function getPublicationApproval(slug: string) {
  const { issues, approvals } = await checkPublications(process.cwd());
  const approval = approvals.find((item) => item.speciesSlug === slug);
  if (issues.length || !approval) throw new Error(`Invalid publication for ${slug}: ${issues[0]?.message ?? "missing approval"}`);
  return approval;
}
