// The score reacts to measured features. Timed cues only shape the finale.
export class Choreography {
  constructor() { this.reset(); }
  reset() { this.next=0; this.last=-Infinity; this.lastFinale=-Infinity; this.lastBuild=-Infinity; this.index=0; }
  update(time,features,event,duration,aspect) {
    const cues=[];
    const place=(type,palette,power,x,y)=>cues.push({
      type,palette,power,x:x??aspect*(.12+Math.random()*.76),y:y??(.43+Math.random()*.39)
    });
    const trigger=event?.enabled && Number.isFinite(event.triggerTime)?event.triggerTime:null;
    const inFinal=trigger!==null && time>=trigger && time<trigger+event.duration;
    const building=trigger!==null && time>=trigger-(event.buildUp||5) && time<trigger;
    const outro=Number.isFinite(duration) && time>duration-4 && !inFinal && !building;
    if(inFinal) {
      if(time-this.lastFinale>.72) {
        this.lastFinale=time;
        for(let i=0;i<3;i++) place(i===1?1:0,[1,4,0][i],1.12,aspect*(.19+i*.31),i===1?.83:.55+Math.random()*.24);
      }
      return {cues,showTitle:true};
    }
    if(building && time-this.lastBuild>.95) {
      this.lastBuild=time; place(4,1,.8); place(3,4,.9);
    }
    const state=features?.state||'calm';
    const interval=outro?2.4:({calm:2.3,'build-up':1.45,rising:1.05,climax:.85}[state]||2.3);
    const beat=features?.beat && time-this.last>.48;
    if(time>=this.next || beat) {
      const energy=features?.energy||0;
      const type=outro?2:beat && features.bass>.48?5:
        features?.treble>.54?3:[0,1,2,0,3,1,4][this.index++%7];
      const palette=outro?1:beat && features?.bass>.42?1:Math.floor(Math.random()*5);
      place(type,palette,.66+energy*.65+(beat?.12:0));
      this.last=time; this.next=time+interval*(.8+Math.random()*.4);
    }
    return {cues,showTitle:false};
  }
}
