import assert from "node:assert/strict";
import test from "node:test";
import { buildAutoFieldMappings } from "./csv-field-detection.ts";

test("duplicate email headers assign email to one column and preserve order", () => {
  const mappings = buildAutoFieldMappings([
    "Email",
    "Email Address",
    "Notes",
  ]);

  assert.deepEqual(mappings, [
    { csvColumn: "Email", targetField: "email" },
    { csvColumn: "Email Address", targetField: "skip" },
    { csvColumn: "Notes", targetField: "skip" },
  ]);
});

test("reversed duplicate email headers still assign email once and preserve order", () => {
  const mappings = buildAutoFieldMappings([
    "Email Address",
    "Email",
    "Notes",
  ]);

  assert.deepEqual(mappings, [
    { csvColumn: "Email Address", targetField: "skip" },
    { csvColumn: "Email", targetField: "email" },
    { csvColumn: "Notes", targetField: "skip" },
  ]);
});
