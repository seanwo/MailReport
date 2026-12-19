import test from 'node:test';
import assert from 'node:assert/strict';
import {readKey,saveKey,forgetKey} from '../extension/keys.mjs';
import {setupStorage} from './helpers/storage-mock.mjs';

test('session default leaves no persistent credential',async()=>{
 const state=setupStorage();
 await saveKey('session-only',false);
 assert.equal(state.record,undefined);
 assert.deepEqual(await readKey(),{apiKey:'session-only',remember:false});
 delete state.session.apiKey;
 assert.deepEqual(await readKey(),{remember:false});
});
test('opt in, reload and restore via a non-extractable key',async()=>{
 const state=setupStorage();
 await saveKey('first',false);
 await saveKey('saved-for-tests',true);
 assert.deepEqual(state.session,{});
 assert.equal(state.record.key.extractable,false);
 assert.deepEqual(Object.keys(state.record).sort(),['data','iv','key']);
 const reopened=await import('../extension/keys.mjs?after-reload');
 assert.deepEqual(await reopened.readKey(),{apiKey:'saved-for-tests',remember:true});
 await saveKey('new',true);
 assert.equal((await readKey()).apiKey,'new');
});
test('session mode removes remembered token',async()=>{
 const state=setupStorage();
 await saveKey('saved',true);
 await saveKey('temporary',false);
 assert.equal(state.record,undefined);
 assert.equal((await readKey()).apiKey,'temporary');
});
test('Forget removes both stores and reports failed deletion',async()=>{
 const state=setupStorage();
 await saveKey('saved',true);
 state.session.apiKey='temporary';
 state.failDelete=true;
 await assert.rejects(forgetKey());
 assert.deepEqual(state.session,{});
 state.failDelete=false;
 await forgetKey();
 assert.deepEqual(await readKey(),{remember:false});
});
test('failed save never silently persists an unencrypted token',async()=>{
 const state=setupStorage();
 state.failWrite=true;
 await assert.rejects(saveKey('private',true));
 assert.equal(state.record,undefined);
 assert.deepEqual(state.session,{});
});
