import { validateProductionRoot } from "../lib/reconstruction/repository";

const issues = await validateProductionRoot();

if (issues.length === 0) {
  console.log("Production validation passed");
} else {
  for (const issue of issues) {
    console.error(`[${issue.code}] ${issue.path}: ${issue.message}`);
  }
  process.exitCode = 1;
}
