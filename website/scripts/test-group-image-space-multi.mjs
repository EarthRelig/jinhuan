import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './group-image-space-job-fixture.mjs'

test('按群独立启用成员空间，不要求配对公开群，未共享服务时不排队', async t => {
  const {DB,visit} = fixture(t)
  DB.sqlite.exec(`
    DELETE FROM image_spaces;
    INSERT OR IGNORE INTO chat_groups(id,name,created_at) VALUES (1,'匿名群',1),(103,'当日群',1);
    INSERT INTO chat_group_policy(group_id,kind,updated_at) VALUES(101,'internal',1),(103,'abyss',1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(1,604,unixepoch()),(103,604,unixepoch());
  `)
  const set = (id,enabled,policy='members_only') => visit(601,'/admin/image-spaces/'+id,'PUT',{policy,enabled})
  const caps = async id => (await visit(604,'/chat/groups/'+id+'/image-space')).json()
  assert.equal((await visit(604,'/admin/image-spaces/1','PUT',{policy:'members_only',enabled:true})).status,403)
  for (const id of [1,101,103]) {
    assert.equal((await set(id,true,'public_media')).status,400)
    assert.equal((await set(id,true)).status,200)
    assert.equal((await (await set(id,true)).json()).space.version,1)
    const state = await caps(id)
    assert.equal(state.enabled,true)
    assert.equal(state.media_public,false)
    assert.equal(state.anonymous,id===1)
    assert.equal(state.daily_reset,id===103)
    assert.equal(state.has_channel,false)
    assert.equal((await visit(604,'/chat/groups/'+id+'/image-jobs','POST',{prompt:'试画'})).status,409)
    assert.equal((await visit(601,'/chat/groups/'+id+'/image-space')).status,404)
  }
  assert.equal(DB.sqlite.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
  await set(101,false)
  assert.equal((await caps(101)).enabled,false)
  assert.equal((await caps(1)).enabled,true)
  assert.equal((await caps(103)).enabled,true)
})
