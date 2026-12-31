// Rebuild the local LRC from the supplied text and the reviewed audio alignment.
import { readFile, writeFile } from 'node:fs/promises';

const source=await readFile('assets/lyrics/lyrics_uchiage_hanabi.md','utf8');
const sections=[];
for(const line of source.split(/\r?\n/).map(s=>s.trim())) {
  if(!line) continue;
  if(/^\[.*\]$/.test(line)) sections.push([]);
  else if(sections.length) sections.at(-1).push(line);
}
// Seconds from the supplied recording. Vocal boundaries were estimated using
// local Japanese transcription and the musical phrases in the outro.
const timing=[
  [22.62,27.94,32.8,37.7],
  [42.6,47.0,52.7,55.9],
  [62.7,68.0,72.9,77.9],
  [93.3,98.0,103.3,108.1,113.3,118.4,121.1],
  [140.4,145.3,150.4,155.8],
  [161.3,164.5,165.4,169.3,171.5,173.0,175.5],
  [190.7,195.1,200.2,205.3],
  [209.6,215.3,219.6,224.0],
  [231.0,236.0,241.0,246.0,251.0,256.0,261.0,266.0],
];
const clear=[41.4,61.6,81.7,131.1,159.1,179.6,209.5,229.4,269.0];
if(sections.length!==timing.length) throw Error('Unexpected lyric sections');
function stamp(time) {
  const centis=Math.round(time*100), minutes=Math.floor(centis/6000);
  return `[${String(minutes).padStart(2,'0')}:${String(Math.floor(centis/100)%60).padStart(2,'0')}.${String(centis%100).padStart(2,'0')}]`;
}
const out=['[ti:Uchiage Hanabi]'];
for(let i=0;i<sections.length;i++) {
  if(sections[i].length!==timing[i].length) throw Error(`Line count mismatch in section ${i+1}`);
  sections[i].forEach((line,j)=>out.push(stamp(timing[i][j])+line));
  out.push(stamp(clear[i]));
}
await writeFile('assets/lyrics/uchiage_hanabi.lrc',out.join('\n')+'\n','utf8');
