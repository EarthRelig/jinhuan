-- 群聊回应提醒：别人给我的群消息点表情或挂短语。一条消息一行，记在消息作者名下，由点表情、挂短语的接口在同一批里刷新（见 services/chat-rx）。
-- at 只在有人新加时前进，撤掉不会让看过的又变回未读；people、val 每次按当前的表情和短语重算，一个都不剩时删除这一行。
-- seen_at：作者进群、在铃铛里点开或全部已读的时间，at 大于它才算没看过。fresh：上次推送之后新加的次数；pushed_at 为空表示还没推过。
-- 上线前已有的表情和短语不补记。
CREATE TABLE chat_rx (
  message_id INTEGER PRIMARY KEY REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL,
  actor_id INTEGER NOT NULL,
  people INTEGER NOT NULL DEFAULT 0,
  val TEXT NOT NULL DEFAULT '{}',
  at INTEGER NOT NULL,
  fresh INTEGER NOT NULL DEFAULT 0,
  seen_at INTEGER NOT NULL DEFAULT 0,
  pushed_at INTEGER
);
CREATE INDEX idx_chat_rx_notice_user ON chat_rx(user_id, at);
CREATE INDEX idx_chat_rx_notice_unseen ON chat_rx(user_id, group_id) WHERE at > seen_at;
CREATE INDEX idx_chat_rx_notice_push ON chat_rx(at) WHERE pushed_at IS NULL;
