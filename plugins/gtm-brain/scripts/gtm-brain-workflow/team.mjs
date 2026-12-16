import { companyWorkflow } from "../../lib/company-workflow.mjs";
try {
  console.log(await companyWorkflow(process.argv[2], JSON.parse(process.argv[3])));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
