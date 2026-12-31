import { ESLint } from "eslint";
import assert from "node:assert/strict";
import { test } from "node:test";

test("the shared preset and Legends React rules lint TSX together", async () => {
  const eslint = new ESLint();
  const lint = async (source) => {
    const [result] = await eslint.lintText(source, { filePath: "src/Example.tsx" });
    return result.messages.map(({ ruleId }) => ruleId);
  };

  assert.deepEqual(
    await lint(`import { useState } from "react";

export function List({ items }: { items: string[] }) {
  const [active] = useState(true);
  return active && items.map((item) => <span key={item}>{item}</span>);
}
`),
    [],
  );

  const messages = await lint(`import { useState } from "react";

export function List({ items }: { items: string[] }) {
  if (items.length) useState(true);
  return items.map((item) => (
    <a href="https://example.org" target="_blank" id="a" id="b" class="link">{item}</a>
  ));
}
`);
  for (const rule of [
    "react-hooks/rules-of-hooks",
    "react/jsx-key",
    "react/jsx-no-duplicate-props",
    "react/jsx-no-target-blank",
    "react/no-unknown-property",
  ]) {
    assert.ok(messages.includes(rule), rule);
  }
});
