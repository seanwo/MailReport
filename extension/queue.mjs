// Compare temporary strings only. Webmail, the clipboard and .eml files
// can represent line breaks and header continuations differently.
function comparisonSource(raw){
  const text=raw.replace(/\r\n?/g,'\n').trimEnd();
  const split=text.indexOf('\n\n');
  if(split<0)return text;
  const headers=text.slice(0,split).replace(/\n[ \t]+/g,' ').replace(/[ \t]+/g,' ');
  return headers+text.slice(split);
}

export function findDuplicate(rows,raw){
  if(!rows.length)return;
  const exact=rows.find(row=>row.raw===raw);
  if(exact)return exact;
  const source=comparisonSource(raw);
  return rows.find(row=>comparisonSource(row.raw)===source);
}

// Each row has one Spamhaus state and an optional Spam.org state.
// The visible counts are messages, whereas the confirmation counts service calls.
export function status(row){
  if(row.haus==='failed'||row.org==='failed')return 'failed';
  if(row.haus==='submitted' && (!row.org||row.org==='submitted'))return 'submitted';
  return 'pending';
}

export function plan(rows,orgReady){
  const work=[];
  const counts={pending:0,submitted:0,failed:0};
  const haus={fresh:0,retry:0},org={fresh:0,retry:0};
  let waiting=0,paused=0,retries=0;
  for(const row of rows){
    const state=status(row);
    counts[state]++;
    if(state==='submitted')continue;
    const sendHaus=row.haus!=='submitted';
    const wantsOrg=!!row.org && row.org!=='submitted';
    const sendOrg=wantsOrg && orgReady;
    if(wantsOrg&&!orgReady)paused++;
    if(!sendHaus&&!sendOrg)continue;
    if(sendHaus)haus[row.haus==='failed'?'retry':'fresh']++;
    if(sendOrg)org[row.org==='failed'?'retry':'fresh']++;
    if(sendHaus&&sendOrg)waiting++;
    if(state==='failed')retries++;
    work.push({row,sendHaus,sendOrg});
  }
  return {work,counts,haus,org,waiting,paused,retries};
}

export function submitButton(batch,hausReady,sending){
  if(sending)return {label:'Submitting…',disabled:true};
  if(batch.work.length&&hausReady)return {label:'Submit Reports',disabled:false};
  if(batch.work.length||batch.paused)return {label:'Review Settings',disabled:false,settings:true};
  return {label:batch.counts.submitted?'All Reports Submitted':'Submit Reports',disabled:true};
}
