export const assertReportSet = (actual, expected, description) => {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  const missing = expected.filter((name) => !actualSet.has(name));
  const unexpected = actual.filter((name) => !expectedSet.has(name));
  if (actualSet.size !== actual.length) unexpected.push("duplicate report names");
  if (missing.length || unexpected.length) {
    const details = [
      ...(missing.length ? [`missing: ${missing.join(", ")}`] : []),
      ...(unexpected.length ? [`unexpected: ${unexpected.join(", ")}`] : []),
    ];
    throw new Error(`Incomplete ${description} (${details.join("; ")})`);
  }
};
