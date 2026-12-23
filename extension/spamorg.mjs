import {spamOrgMinBytes} from './limits.mjs';
import {inspect,requestTimeout,validToken} from './core.mjs';

const endpoint = 'https://api.spam.org/v1/report';
export const orgAccess = {origins:['https://api.spam.org/*']};
export const orgReason = 'Not Subscribed';
const emptyBody = 'Empty request body. Post the raw message with Content-Type: message/rfc822.';

async function post(key, body){
  const headers = {'Content-Type':'message/rfc822',Authorization:'Bearer '+key};
  if(body)headers['X-Report-Reason'] = orgReason;
  const response = await fetch(endpoint,{
    method:'POST',headers,body,credentials:'omit',redirect:'error',cache:'no-store',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(requestTimeout)
  });
  return {status:response.status,data:await response.json().catch(()=>null)};
}

function accessError(status){
  if(status===401)return {authorizationDenied:true,label:'Invalid Spam.org key (401). Check Settings.'};
  if(status===403)return {authorizationDenied:true,label:'Spam.org account inactive or access denied (403).'};
  if(status===429)return {label:'Spam.org rate limit reached (429). Try again later.'};
}

// The public ping is anonymous. Only the specific observed empty-body rejection
// suggests the key passed authentication. Never submit a sample to check access.
export async function checkOrg(key){
  if(!validToken(key))return {label:'Enter a Spam.org key.'};
  try{
    const {status,data}=await post(key,'');
    if(status===400 && data?.success===false && data.message===emptyBody)
      return {ok:true,label:'Spam.org API key appears valid. No email sent.'};
    return accessError(status)||{label:'Unable to verify the key (HTTP '+status+'). No email sent.'};
  }catch{return {label:'Unable to verify the key. Check your connection and site access.'}}
}

export async function submitOrg(key,raw){
  if(!validToken(key))return {outcome:'paused',label:'Check your Spam.org API key.'};
  if(inspect(raw).bytes<spamOrgMinBytes)return {outcome:'rejected',label:'Spam.org requires at least '+spamOrgMinBytes+' bytes.'};
  try{
    const {status,data}=await post(key,raw);
    const result=data?.results;
    if(status===200 && data?.success===true && typeof result?.hash==='string' && result.hash.trim()){
      if(result.duplicate===true)return {outcome:'submitted',label:'Already reported'};
      if(result.duplicate===false && typeof result.report_id==='string' && result.report_id.trim())
        return {outcome:'submitted',label:'Submitted'};
    }
    const error=accessError(status);
    if(error)return {outcome:'paused',...error};
    if(status===400 || status===413)return {outcome:'rejected',label:'Spam.org rejected this message (HTTP '+status+'). Check the original.'};
  }catch{
    // Do not display raw server responses, exceptions or credentials.
  }
  return {outcome:'uncertain',label:'Delivery uncertain. Check Spam.org My Complaints before retrying.'};
}
