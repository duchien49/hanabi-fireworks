import { mkdir, cp, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const output=resolve(process.argv[2] || 'build/share-site');
await mkdir(dirname(output),{recursive:true});
// Refuse an existing directory so an export cannot overwrite other files.
await mkdir(output);
const files=[
  'index.html','src/css/style.css',
  'src/js/app.js','src/js/audio.js','src/js/choreography.js','src/js/engine.js',
  'src/js/lyrics.js','src/js/renderer.js',
  'public/hanabi.svg','public/wasm/engine.mjs','public/wasm/engine.wasm',
  'config/experience.json','assets/music/Uchiage_Hanabi.m4a','assets/lyrics/uchiage_hanabi.lrc'
];
for(const file of files) {
  const destination=resolve(output,file);
  await mkdir(dirname(destination),{recursive:true});
  await cp(resolve(file),destination);
}
await writeFile(resolve(output,'_headers'),`/public/wasm/engine.wasm
  Content-Type: application/wasm
/public/wasm/engine.mjs
  Content-Type: text/javascript; charset=utf-8
/assets/music/Uchiage_Hanabi.m4a
  Content-Type: audio/mp4
/assets/lyrics/uchiage_hanabi.lrc
  Content-Type: text/plain; charset=utf-8
`);
console.log(`Static website exported to ${output}`);
