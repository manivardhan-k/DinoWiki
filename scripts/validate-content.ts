import { validateContent } from "../lib/content/repository";

const issues = validateContent([]);

if (issues.length === 0) {
  console.log("Content validation passed");
} else {
  for (const issue of issues) {
    console.error(`[${issue.code}] ${issue.path}: ${issue.message}`);
  }
  process.exitCode = 1;
}
