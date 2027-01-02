import assert from 'node:assert/strict';
import {applyShelf,chunks,taskIndex} from '../web/src/libraryState.ts';
assert.deepEqual(applyShelf(['Org/App','other/tool'],[{key:'a',ids:['org/app'],remove:true}]),['other/tool']);
assert.deepEqual(applyShelf([], [{key:'a',ids:['org/app'],remove:false},{key:'b',ids:['org/app'],remove:true}]),[]);
assert.deepEqual(chunks(Array.from({length:5001},(_,i)=>i)).map(x=>x.length),[5000,1]);
const a='a'.repeat(64),b='b'.repeat(64);
const index=taskIndex({'org/app':a},{},{key:b,id:'org/app',tag:'v2'});
assert.deepEqual(Object.keys(index),[a,b]);
console.log('frontend state regressions passed');
