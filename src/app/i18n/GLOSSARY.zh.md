# Simplified Chinese glossary

Use these words in `lang/zh.json`, in the emails (`supabase/functions/server/lib/emailZh.ts`) and in the guides (`carlosGuide.zh.ts`, `joshGuide.zh.ts`). Tone: formal, always 您. Mainland wording, simplified characters.

| English | Chinese |
|---|---|
| vault | 保险库 |
| Legacy Vault | 传承保险库 |
| Secret Vault | 秘密保险库 |
| Continuation Vault | 延续保险库 |
| Legacy Contact | 传承联系人 |
| Guardian Contact (a guardian of children) | 守护联系人（监护人） |
| Digital File Cabinet / File Cabinet | 数字文件柜 / 文件柜 |
| vault passphrase / password | 口令 / 密码 |
| verification code / backup codes | 验证码 / 备用验证码 |
| two-step verification / 2FA | 两步验证 / 双重验证 |
| claim / claimant | 申领 / 申领人 |
| identity check, verify | 身份验证，验证 |
| photo ID | 带照片的证件 |
| Emergency Recovery | 紧急恢复 |
| Disaster Protection | 灾难保护 |
| Disaster Recovery Protection | 灾难恢复保护 |
| Activate Legacy Access | 激活传承访问 |
| Legacy Continuation Fee | 传承延续费 |
| Usage & Billing | 用量与账单 |
| overage | 超额用量（超额费用、超额费率） |
| plan / White Label package | 套餐 / 方案 |
| complimentary (comped) plan / waived | 赠送套餐 / 已免除 |
| waiver (the document) | 豁免书 |
| view-only | 仅可查看 |
| delete / remove | 删除 / 移除 |
| suspend | 停用 |
| partner / Partner Program | 合作伙伴 / 合作伙伴计划 |
| affiliate program / an affiliate | 推广联盟计划 / 推广联盟成员 |
| commission / payout | 佣金 / 付款 |
| White Label | 白标 |
| concierge / specialist | 礼宾 / 专员 |
| session (White Glove / sign-in) | 会谈 / 会话 |
| final wishes / obituary | 最终心愿 / 讣告 |
| will / living will / trust | 遗嘱 / 生前预嘱 / 信托 |
| power of attorney / advance directive | 授权委托书 / 预先医疗指示 |
| passed away / deceased | 离世 / 已故 |
| messages to loved ones | 给亲人的留言 |
| audit log | 审计日志 |

Not translated: Final Pass Down, White Glove, plan names, Didit, Stripe, Plaid, Vital Clone, Carlos, Josh, and words people must type (DELETE, ROTATE).

Signs: “ ” for quotes, full-width ，。；：？！（）, " — " with spaces, "/" without. A space between Chinese and Latin letters or numbers, none inside a date (2027年5月1日). `match.ts` writes the dates and closes the gaps around bold words.

Legal documents and consent wording stay in English until the client's lawyer approves a translation. `npm run build` stops when a sentence on the site or in an email has no Chinese.
