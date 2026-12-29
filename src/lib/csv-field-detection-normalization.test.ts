import assert from "node:assert/strict";
import test from "node:test";
import { buildAutoFieldMappings } from "./csv-field-detection.ts";

test("normalizes E-mail and Email variants to email", () => {
  assert.deepEqual(buildAutoFieldMappings(["E-mail", ""]), [
    { csvColumn: "E-mail", targetField: "email" },
    { csvColumn: "", targetField: "skip" },
  ]);

  assert.deepEqual(buildAutoFieldMappings(["Email", "   "]), [
    { csvColumn: "Email", targetField: "email" },
    { csvColumn: "   ", targetField: "skip" },
  ]);
});

test("normalizes Job Title and jobTitle variants to job_title", () => {
  assert.deepEqual(buildAutoFieldMappings(["Job Title", ""]), [
    { csvColumn: "Job Title", targetField: "job_title" },
    { csvColumn: "", targetField: "skip" },
  ]);

  assert.deepEqual(buildAutoFieldMappings(["jobTitle", "   "]), [
    { csvColumn: "jobTitle", targetField: "job_title" },
    { csvColumn: "   ", targetField: "skip" },
  ]);
});
