# 天上人间成员管理

站长和站点管理员在群管理的「群成员」中查看首次拉入人或首次审批人。注册邀请人另列。首次来源跨退群、移出和拉回保留。升级前已在群或留有退群记录的账号标为未记录，无法从注册邀请人推断拉人者。

移出时默认不追加处罚。也可从「移出与申请」的「被踢出」名单再次选择处罚。全站禁言永久限制评论、发帖和群聊，可在用户管理分别解除。封禁账号会撤销会话和 API 令牌，站长可恢复账号。主动退群、自动清退或已经回群的成员不适用。

发布前按序应用 [0272 迁移](../migrations/0272_autumn_members.sql)。自托管发布使用现有发布脚本，D1 在 website 下运行 npx wrangler d1 migrations apply DB --remote。核对 d1_migrations 中该文件仅一条，PRAGMA foreign_key_check 返回零行。autumn_admissions 保留首次来源，autumn_moderation 记录操作者、对象、操作和时间。
