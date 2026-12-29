#!/usr/bin/env node

const scenarios = [
  { label: "small gallery", files: 10 },
  { label: "500 photos", files: 500 },
  { label: "1500 photos + 500 videos", files: 2000 },
];

const ASSUMED_MS_PER_LEGACY_CALL = 25;

for (const scenario of scenarios) {
  const legacyCalls = scenario.files * 2;
  const legacyMs = legacyCalls * ASSUMED_MS_PER_LEGACY_CALL;
  const batchCalls = Math.max(1, Math.ceil(scenario.files / 1000));
  const batchMs = batchCalls * ASSUMED_MS_PER_LEGACY_CALL;
  console.log(
    `${scenario.label}: legacy≈${legacyMs}ms (${legacyCalls} R2 calls) → batch≈${batchMs}ms (${batchCalls} DeleteObjects requests)`,
  );
}