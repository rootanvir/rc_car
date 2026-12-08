/* Post-build: inline the JS + CSS into index.html so dist/index.html works
   from file:// by double-clicking (ES module files are blocked by CORS on
   file://, inline modules are not). */
import fs from 'node:fs';

const dir = 'dist';
let html = fs.readFileSync(`${dir}/index.html`, 'utf8');

const script = html.match(/<script\b[^>]*\bsrc="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/);
const style = html.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="\.\/(assets\/[^"]+\.css)"[^>]*>/);

if (script) {
  const code = fs.readFileSync(`${dir}/${script[1]}`, 'utf8').replace(/<\/script>/gi, '<\\/script>');
  html = html.replace(script[0], () => `<script type="module">\n${code}\n</script>`);
}
if (style) {
  const css = fs.readFileSync(`${dir}/${style[1]}`, 'utf8');
  html = html.replace(style[0], () => `<style>\n${css}\n</style>`);
}

fs.writeFileSync(`${dir}/index.html`, html);

if (script || style) {
  fs.rmSync(`${dir}/assets`, { recursive: true, force: true });
}
console.log(`inlined -> dist/index.html (${(html.length / 1024).toFixed(0)} kB, single file)`);
