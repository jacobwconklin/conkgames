import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../labs/maze-solver/', import.meta.url);
const output = new URL('../public/labs/maze-solver/', import.meta.url);
export async function buildMaze() {
  await mkdir(new URL('runtime/', output), { recursive: true });
  const [ui, template, css] = await Promise.all([
    build({ entryPoints: [fileURLToPath(new URL('app.mjs', source))], bundle: true, write: false, format: 'iife', target: 'es2022', minify: true, legalComments: 'inline' }),
    readFile(new URL('template.html', source), 'utf8'),
    readFile(new URL('style.css', source), 'utf8'),
  ]);
  await build({ entryPoints: [fileURLToPath(new URL('worker.mjs', source))], outfile: fileURLToPath(new URL('worker.mjs', output)), bundle: true, format: 'esm', target: 'es2022', loader: { '.py': 'text' }, external: ['./runtime/pyodide.mjs'] });
  const runtimeFiles = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];
  await Promise.all(runtimeFiles.map(name => copyFile(new URL('../node_modules/pyodide/' + name, import.meta.url), new URL('runtime/' + name, output))));
  const html = template.replace('/* LAB_STYLES */', () => css).replace('/* LAB_SCRIPTS */', () => ui.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
  await writeFile(new URL('../public/labs/maze-solver.html', import.meta.url), html);
  console.log('Built static Maze Solver lab with local Python runtime.');
}
await buildMaze();
