'use strict';
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.resolve(process.argv[2] || '.');
const forbidden = /عطار/g;
const textExtensions = new Set([
  '.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.scss', '.json',
  '.md', '.txt', '.xml', '.svg', '.yml', '.yaml', '.ts', '.tsx',
  '.vue', '.svelte', '.properties', '.ini', '.conf', '.toml'
]);
const skippedDirectories = new Set(['node_modules', '.git', 'dist', 'build-cache']);
let changed = 0;
let checked = 0;

function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name)) visit(path.join(directory, entry.name));
      continue;
    }
    if (!entry.isFile() || !textExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    const file = path.join(directory, entry.name);
    const stat = fs.statSync(file);
    if (stat.size > 12 * 1024 * 1024) continue;
    const original = fs.readFileSync(file, 'utf8');
    checked++;
    if (!forbidden.test(original)) {
      forbidden.lastIndex = 0;
      continue;
    }
    forbidden.lastIndex = 0;
    const updated = original.replace(forbidden, '');
    fs.writeFileSync(file, updated, 'utf8');
    changed++;
    if (forbidden.test(updated)) throw new Error('Forbidden Arabic brand word remains in ' + path.relative(appRoot, file));
    forbidden.lastIndex = 0;
  }
}
visit(appRoot);

const leftovers = [];
function verify(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name)) verify(path.join(directory, entry.name));
    } else if (entry.isFile() && textExtensions.has(path.extname(entry.name).toLowerCase())) {
      const file = path.join(directory, entry.name);
      if (fs.statSync(file).size <= 12 * 1024 * 1024 && forbidden.test(fs.readFileSync(file, 'utf8'))) {
        leftovers.push(path.relative(appRoot, file));
      }
      forbidden.lastIndex = 0;
    }
  }
}
verify(appRoot);
if (leftovers.length) throw new Error('Forbidden Arabic brand word remains: ' + leftovers.join(', '));
console.log('AMAAK Arabic branding cleanup passed. Scanned ' + checked + ' text files, updated ' + changed + ', forbidden word occurrences remaining: 0.');
