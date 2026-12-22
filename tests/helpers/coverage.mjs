// Reloaded windows have distinct module identities but share one source file.
// Give V8 a stable filename for coverage without changing the import cache key.
import {registerHooks} from 'node:module';

const root=new URL('../../extension/',import.meta.url).href;
registerHooks({
  load(url,context,nextLoad){
    const loaded=nextLoad(url,context);
    if(!url.startsWith(root)||!url.includes('?'))return loaded;
    return {...loaded,source:loaded.source+'\n//# sourceURL='+url.split('?')[0]};
  }
});
