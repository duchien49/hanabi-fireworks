export function parseLyrics(text, filename='') {
  let lines=[];
  if(filename.toLowerCase().endsWith('.json') || (!filename.toLowerCase().endsWith('.lrc') && /^\s*(?:\{|\[\s*(?:\{|\]))/.test(text))) {
    const json=JSON.parse(text);
    lines=(Array.isArray(json)?json:json.lyrics || []).map(v=>({time:Number(v.time),text:String(v.text??'').trim()}));
  } else {
    const offset=Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000;
    for(const line of text.split(/\r?\n/)) {
      const tags=[...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      const value=line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g,'').trim();
      for(const t of tags) lines.push({time:Number(t[1])*60+Number(t[2])+Number('0.'+(t[3]||'0'))+offset,text:value});
    }
  }
  return lines.filter(v=>Number.isFinite(v.time)&&v.text).map(v=>({...v,time:Math.max(0,v.time)})).sort((a,b)=>a.time-b.time);
}
export function lyricIndex(lines,time) {
  let lo=0,hi=lines.length;
  while(lo<hi) { const mid=(lo+hi)>>>1; if(lines[mid].time<=time) lo=mid+1; else hi=mid; }
  return lo-1;
}
