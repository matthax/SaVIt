// A node:test reporter for scripts/skips.mjs: one JSON line for each skipped test (file, name, reason), and a last line
// with the totals. node --test --test-reporter=./scripts/skip-reporter.mjs "test/sg/*.test.mjs"
export default async function* skipReporter(source) {
  let pass = 0, fail = 0, skipped = 0;
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    if (data.details?.type === 'suite') continue;
    if (type === 'test:fail') { fail++; continue; }
    if (data.skip === undefined || data.skip === false) { pass++; continue; }
    skipped++;
    yield `${JSON.stringify({ file: data.file, name: data.name, reason: data.skip === true ? '' : String(data.skip) })}\n`;
  }
  yield `${JSON.stringify({ totals: { pass, fail, skipped } })}\n`;
}
