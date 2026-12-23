import {beforeEach} from 'node:test';
import assert from 'node:assert/strict';

export {default} from 'node:test';

// Tests replace these globals, including properties absent in a normal Node process.
const browserGlobals=[
  'chrome','indexedDB','fetch','window','document','location','history',
  'innerWidth','innerHeight','onresize','getComputedStyle','setTimeout','clearTimeout'
];

beforeEach(t=>{
  const original=browserGlobals.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]);
  let unexpectedRequests=0;
  t.after(()=>{
    // Unwrap method mocks first. Otherwise Node can restore a temporary fetch
    // or timer installed by a fixture after we've restored the original globals.
    t.mock.reset();
    for(const [name,descriptor] of original){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
    assert.equal(unexpectedRequests,0,'Unexpected network request without a mock');
  });
  globalThis.fetch=async()=>{
    unexpectedRequests++;
    throw Error('Network access disabled in tests');
  };
});
