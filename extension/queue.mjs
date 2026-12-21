// Compare temporary strings only. Webmail, the clipboard and .eml files
// can represent line breaks and header continuations differently.
function multipartMarker(headers){
  const type=headers.match(/^content-type:[ \t]*multipart\/[^\n]*/im)?.[0];
  const boundary=type?.match(/;[ \t]*boundary[ \t]*=[ \t]*(?:"([^"]+)"|([^; \t]+))/i);
  return boundary?'--'+(boundary[1]||boundary[2]):null;
}

function comparisonSource(raw){
  const text=raw.replace(/\r\n?/g,'\n').trimEnd();
  const split=text.indexOf('\n\n');
  if(split<0)return text;
  const headers=text.slice(0,split).replace(/\n[ \t\u00a0]+/g,' ').replace(/[ \t]+/g,' ');
  const marker=multipartMarker(headers);
  if(!marker)return headers+text.slice(split);

  // A folded attachment header may be pasted with spaces instead of a tab.
  // Only unfold headers after a declared MIME boundary, never the part payload.
  const lines=text.slice(split+2).split('\n'),markers=[marker];
  const result=[headers,''];
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    result.push(line);
    if(!markers.length)continue;
    if(line===markers.at(-1)+'--'){markers.pop();continue}
    if(line!==markers.at(-1))continue;
    const start=i+1;
    let end=start;
    while(end<lines.length&&/^(?:[\w-]+:|[ \t\u00a0])/.test(lines[end]))end++;
    if(end===start||lines[end]!=='')continue;
    const part=lines.slice(start,end).join('\n').replace(/\n[ \t\u00a0]+/g,' ');
    result.push(part,'');
    const nested=multipartMarker(part);
    if(nested)markers.push(nested);
    i=end;
  }
  return result.join('\n');
}

export function findDuplicate(rows,raw,input){
  if(!rows.length)return;
  const exact=rows.find(row=>row.raw===raw);
  if(exact)return exact;
  const source=comparisonSource(raw);
  // Outlook's clipboard can substitute a regular space for a nonbreaking
  // space. Allow that one-for-one difference only between Capture and Paste.
  const other=input==='capture'?'paste':input==='paste'?'capture':null;
  const clipboard=other&&source.replaceAll('\u00a0',' ');
  let alternate;
  for(const row of rows){
    const prior=comparisonSource(row.raw);
    if(prior===source)return row;
    if(other&&row.input===other&&!alternate&&prior.replaceAll('\u00a0',' ')===clipboard)alternate=row;
  }
  return alternate;
}

// Each row has one Spamhaus state and an optional Spam.org state.
// The visible counts are messages, whereas the confirmation counts service calls.
export function status(row){
  if(row.haus==='failed'||row.org==='failed')return 'failed';
  if(row.haus==='submitted' && (!row.org||row.org==='submitted'))return 'submitted';
  return 'pending';
}

// A paused second step still has a pending or failed state for retry planning.
// Count it only once in the result shown after delivery.
export function queueSummary(rows,orgReady){
  const counts={submitted:0,failed:0,paused:0,pending:0};
  for(const row of rows){
    const paused=!orgReady&&row.haus==='submitted'&&row.org&&row.org!=='submitted';
    counts[paused?'paused':status(row)]++;
  }
  if(counts.submitted===rows.length){
    return {text:rows.length===1?'✓ Report submitted.':'✓ All '+rows.length+' reports submitted.',tone:'ok'};
  }
  const text=Object.entries(counts).filter(([,n])=>n).map(([label,n])=>n+' '+label).join(' · ');
  return {text,tone:counts.failed?'error':''};
}

// A new Spam.org step depends on Spamhaus. A previously accepted row does not.
export function eligible({sendHaus,sendOrg,row},paused){
  return (sendHaus&&!paused.haus)||(sendOrg&&!paused.org&&row.haus==='submitted');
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
