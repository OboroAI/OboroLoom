import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHistory} from '../src/history.mjs'
import {smartQueue} from '../src/smart-queue.mjs'
import {recordingExclusionKeys} from '../src/providers/recording-identity.mjs'
import {openHistory} from '../src/history/database.mjs'

const track={id:'a',artist:'First',title:'Tone',duration:180,genre:'ambient',canPreview:true,audioSource:'open-audio',audioSourceId:'sample'}
test('a late rating preserves its search, source rights and embedding revision across restart',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'oboro-history-'));t.after(()=>rm(directory,{force:true,recursive:true}))
  let now=1
  const open=(owner='a')=>createHistory({directory,owner,now:()=>now})
  const h=open(),request={referenceId:'ref',fragment:{startSeconds:2,endSeconds:6},preferences:{vocals:'instrumental'},model:'clap',depth:'deep'}
  const embedding={clap:{modelId:'clap',revision:'v1',embeddingVersion:'1',vector:[1,0]}}
  await h.recordSearch({id:'first',request,results:[track],feedbackVectors:new Map([['a',embedding]])})
  now++
  await open().recordSearch({id:'second',request:{text:'different'},results:[track]})
  await h.rate({searchId:'first',trackId:'a',rating:'like'})
  const again=open()
  assert.deepEqual((await again.likes())[0].request,request)
  assert.deepEqual((await again.feedback('clap'))[0].embeddings,embedding)
  assert.equal((await again.likes())[0].track.audioSourceId,'sample')
  assert.deepEqual(await open('b').likes(),[])
  await assert.rejects(open('b').rate({searchId:'first',trackId:'a',rating:'like'}))
  const db=openHistory(directory,'a')
  db.exec("CREATE TRIGGER fail_remove BEFORE DELETE ON ratings BEGIN SELECT RAISE(ABORT,'disk write failed'); END")
  await assert.rejects(again.removeRating({searchId:'first',trackId:'a'}),/disk write failed/)
  assert.equal((await again.likes()).length,1)
  db.exec('DROP TRIGGER fail_remove');db.close()
  await again.removeRating({searchId:'first',trackId:'a'})
  assert.equal((await h.likes()).length,0)
  assert.deepEqual(await h.exclusions({hideSeen:true}),recordingExclusionKeys(track))
  now+=31*86400000
  assert.deepEqual(await h.exclusions({hideSeen:true}),[])
  await h.rate({searchId:'second',trackId:'a',rating:'known'})
  assert.deepEqual(await h.exclusions({hideKnown:true}),recordingExclusionKeys(track))
})
test('queue uses library matches, mixes artists and marks exploratory tracks after confirmed recommendations',()=>{
  const ref={...track,id:'seed'}
  const tracks=[track,{...track,id:'b',album:'different'},{id:'c',artist:'Second',title:'Moon',genre:'jazz'},
    {id:'d',artist:'Third',title:'Sun',genre:'folk'},{id:'x',artist:'Forbidden',title:'X'}]
  const list=smartQueue({reference:ref,tracks,similar:['c'],queued:['b'],excluded:recordingExclusionKeys(tracks[4])})
  assert.deepEqual(list.map(item=>item.track.id),['c','a','d'])
  assert.deepEqual(list.map(item=>item.source),['similar','similar','library'])
})
