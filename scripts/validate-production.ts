import { existsSync } from "node:fs";
import { validateContent } from "../lib/content/repository";

// Public exports have no production packet and no scientific approvals.
const issues = validateContent([]);
for (const directory of ["production", "internal"]) {
  if (existsSync(directory)) {
    issues.push({ code: "private_material", path: directory, message: "Keep research inputs outside the export" });
  }
}
if (issues.length === 0) {
  console.log("Production validation passed (public export, zero approvals)");
} else {
  for (const issue of issues) {
    console.error(`[${issue.code}] ${issue.path}: ${issue.message}`);
  }
  process.exitCode = 1;
}
