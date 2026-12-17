// Called only after the Worker has verified the publisher signature.
export function fieldsFor(stage,content){
  const progress=/^update[1-8]$/.test(stage);
  const keys=stage==='evidence'?['summary']:stage==='review'?['Gemini','Claude','Astra']:
    progress||['decision','outcome'].includes(stage)?['action','status','why']:null;
  const limit=stage==='evidence'?2500:stage==='review'?800:1200;
  if(!keys||!keys.every(k=>typeof content?.[k]==='string'&&content[k].trim()&&content[k].length<=limit))return null;
  if(progress&&content.status!=='Progress')return null;
  if(content.status?.length>50)return null;
  const fields=Object.fromEntries(keys.map(k=>[k,content[k]]));
  if(content.tables!==undefined){
    const valid=(x,max)=>typeof x==='string'&&x.trim()&&x.length<=max;
    const cell=x=>Number.isFinite(x)||valid(x,100);
    const tables=content.tables;
    if(!Array.isArray(tables)||tables.length>4||JSON.stringify(tables).length>12000)return null;
    fields.tables=[];
    for(const t of tables){
      if(!valid(t?.caption,360)||!Array.isArray(t.columns)||!t.columns.length||t.columns.length>8||
        !t.columns.every(k=>valid(k,70))||!Array.isArray(t.rows)||!t.rows.length||t.rows.length>20||
        !t.rows.every(r=>Array.isArray(r)&&r.length===t.columns.length&&r.every(cell)))return null;
      fields.tables.push({caption:t.caption,columns:t.columns,rows:t.rows});
    }
  }
  return fields;
}
