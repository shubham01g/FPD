// The Simplified Chinese of every email members, their contacts and partners
// receive (emailLanguage.ts explains how it is used; emailTranslations.test.ts
// renders them all and fails when a sentence is missing). Formal "您", same
// terms as the website's src/app/i18n/lang/zh.json.
//
// {name}, {x}… are names or a person's words and stay as they are. {date},
// {role}, {how}, {mode}, {product}, {period}, {scope} and {kind} are ours and
// go through `values` below. <1>…</1> is bold text or a link.
import type { EmailLanguage } from "./emailLanguage.ts";

const DAYS: Record<string, string> = { Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六", Sun: "周日" };
const month = (s: string) => ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(s.slice(0, 3).toLowerCase()) + 1;

/** "Jan 5, 2027", "Mon, Jan 5" or "Tue, 05 Jan 2027 15:00:00 UTC" in Chinese. */
export function zhDate(s: string): string | null {
  let m = /^(?:([A-Z][a-z]{2}), )?([A-Z][a-z]+) (\d{1,2})(?:, (\d{4}))?$/.exec(s);
  if (m && month(m[2])) return `${m[4] ? `${m[4]}年` : ""}${month(m[2])}月${Number(m[3])}日${m[1] ? DAYS[m[1]] : ""}`;
  m = /^([A-Z][a-z]{2}), (\d{1,2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}:\d{2}):\d{2} (?:GMT|UTC)$/.exec(s);
  return m && month(m[3]) ? `${m[4]}年${month(m[3])}月${Number(m[2])}日${DAYS[m[1]]} ${m[5]}（UTC）` : null;
}

export const ZH_ID_TYPES: Record<string, string> = {
  "Driver's License": "驾驶执照", "Passport": "护照", "Social Security Card": "社会安全卡",
  "Birth Certificate": "出生证明", "Military ID": "军人证", "Medicare Card": "Medicare 卡",
  "Medicaid Card": "Medicaid 卡", "Health Insurance Card": "医疗保险卡", "Dental Insurance Card": "牙科保险卡",
  "Vision Insurance Card": "视力保险卡", "Work / Employee ID": "工作证/员工证",
  "Student ID": "学生证", "Green Card / Permanent Resident": "绿卡/永久居民",
  "Voter Registration": "选民登记", "Vehicle Registration": "车辆登记证", "Concealed Carry Permit": "隐蔽持枪许可证",
  "Professional License": "专业执照", "Other": "其他证件",
};

const pick = (list: Record<string, string>) => (s: string) => list[s] ?? null;
const SCOPE: Record<string, string> = {
  "Upload and organize documents in my Digital File Cabinet": "在您的数字文件柜中上传和整理文档",
  "Enter and update records (assets, contacts, medical, financial) on my behalf": "代您录入和更新记录（资产、联系人、医疗、财务）",
  "Help set up my Legacy and Guardian Contacts": "协助您设置传承联系人和守护联系人",
};
const HOW = pick({ "a video call": "视频通话", "a phone call": "电话通话", "an in-person visit": "当面会谈" });

/** The calendar file a White Glove client gets. */
export const ZH_CALENDAR = { title: "Final Pass Down — White Glove 会谈", phone: "电话", about: (name: string, url: string | null) => `专员：${name}。${url ? `会议链接：${url}` : ""}` };

export const ZH_EMAIL_FRAME = {
  questions: (link: string) => `有疑问？请直接回复此邮件，或写信至 ${link}。`,
  englishBelow: "English version below.",
};

export const ZH_EMAIL: EmailLanguage = {
  values: {
    date: zhDate,
    role: pick({ "Legacy Contact": "传承联系人", "Guardian Contact": "守护联系人" }),
    mode: HOW,
    how: HOW,
    kind: pick({ "a video message": "一段视频留言", "a voice message": "一段语音留言", "a letter": "一封信" }),
    period: (s) => { const m = /^([A-Z][a-z]+) (\d{4})$/.exec(s); return m && month(m[1]) ? `${m[2]}年${month(m[1])}月` : null; },
    product: (s) => {
      if (s === "Disaster Recovery Protection") return "灾难恢复保护";
      const m = /^[Yy]our (.*?) ?plan$/.exec(s);
      return m ? `您的${m[1] ? ` ${m[1]} ` : ""}套餐` : null;
    },
    scope: (s) => { const all = s.split("; ").map((x) => SCOPE[x]); return all.every(Boolean) ? all.join("；") : null; },
  },
  rules: [
    // Every email
    ["Dear there,", "您好："],
    ["Hi there,", "您好："],
    ["Dear {name},", "尊敬的 {name}："],
    ["Hi {name},", "{name}，您好："],
    ["Or open this link: {link}", "或打开此链接：{link}"],
    ["Questions? Reply to this email.", "有疑问？请直接回复此邮件。"],
    ["If you did not ask for this, reply to this email straight away.", "如果这不是您本人的请求，请立即回复此邮件。"],
    ["Open Final Pass Down", "打开 Final Pass Down"],
    ["<1>Reason:</1> {x}", "<1>原因：</1>{x}"],

    // Sign-in code
    ["{code} is your Final Pass Down verification code", "{code} 是您的 Final Pass Down 验证码"],
    ["Your verification code", "您的验证码"],
    ["Enter this code in Final Pass Down to confirm it's you.", "请在 Final Pass Down 中输入此验证码，以确认是您本人。"],
    ["This code expires in {n} minutes and can only be used once.", "此验证码将在 {n} 分钟后过期，且只能使用一次。"],
    ["If you didn't try to sign in, someone may know your password. Change it right away.", "如果您没有尝试登录，可能有人知道了您的密码。请立即更改密码。"],

    // Vault passphrase reset
    ["Reset your vault passphrase", "重置您的保险库口令"],
    ["Someone — hopefully you — asked to reset the vault passphrase on your Final Pass Down account.", "有人（希望是您本人）请求重置您 Final Pass Down 账户的保险库口令。"],
    ["Resetting permanently erases the passwords saved in Password Manager and Auto Pay &amp; Subs. Nobody can recover them, including us. Titles, usernames, amounts and dates are kept, and you will choose a new passphrase.",
      "重置会永久清除保存在“密码管理器”和“自动付款与订阅”中的密码。任何人（包括我们）都无法恢复这些密码。标题、用户名、金额和日期会保留，您需要设置新的口令。"],
    ["Reset vault passphrase", "重置保险库口令"],
    ["This link works once, expires in {n} minutes, and only works while you are signed in to Final Pass Down. If you didn't ask for this, ignore this email — nothing changes.",
      "此链接只能使用一次，将在 {n} 分钟后过期，且仅在您已登录 Final Pass Down 时有效。如果这不是您本人的请求，请忽略此邮件，不会有任何更改。"],

    // Contact invitations
    ["{name} named you as their {role}: please accept or decline", "{name} 指定您担任其{role}：请接受或拒绝"],
    ["You've been named a {role}", "您被指定为{role}"],
    ["{name} has named you as their {role} on Final Pass Down.", "{name} 在 Final Pass Down 上指定您担任其{role}。"],
    ["A Legacy Contact is the person trusted to receive access to their vault after their passing. Nothing is shared with you today.",
      "传承联系人是账户持有人信任的人，将在其离世后获得其保险库的访问权限。目前不会与您共享任何内容。"],
    ["A Guardian Contact is someone trusted with view-only access to the folders they choose to share, such as medical or household records.",
      "守护联系人是账户持有人信任的人，可以查看（仅可查看）其选择共享的文件夹，例如医疗或家庭记录。"],
    ["Do you accept this invitation?", "您接受此邀请吗？"],
    ["Yes, I accept", "是，我接受"],
    ["No, I decline", "否，我拒绝"],
    ["<1>If you accept:</1> we put security first. After pressing Yes you sign in (or create a free sign-in) with this email address and verify your identity with a quick scan of your photo ID (passport, driving licence or national ID card) and a selfie, through our verification partner Didit. If we verified you before, it's only the selfie. Then you confirm that you accept. Please verify right away: you have <2>{n} days</2> from this email to finish, or the invitation is cancelled. You must be 18 or older to accept.",
      "<1>如果您接受：</1>我们把安全放在首位。点击“是，我接受”后，请使用此电子邮箱地址登录（或免费创建登录账户），并通过我们的验证合作伙伴 Didit 验证身份：快速扫描带照片的证件（护照、驾驶执照或国民身份证），并拍摄一张自拍照。如果我们之前已验证过您，则只需自拍。然后确认您接受邀请。请尽快完成验证：自收到此邮件起，您有 <2>{n} 天</2>时间完成，否则邀请会被取消。您必须年满 18 岁才能接受。"],
    ["Either way, {name} is told your answer, and it is kept on record.", "无论您如何选择，{name} 都会得知您的答复，且答复会记录存档。"],
    ["These buttons work for {n} days. If you don't know {name}, choose \"No, I decline\" or ignore this email.", "这些按钮在 {n} 天内有效。如果您不认识 {name}，请选择“否，我拒绝”或忽略此邮件。"],
    ["Accept link: {link}", "接受链接：{link}"],

    ["{name} accepted your {role} invitation", "{name} 接受了您的{role}邀请"],
    ["{name} declined your {role} invitation", "{name} 拒绝了您的{role}邀请"],
    ["{name} withdrew from your {role} invitation", "{name} 退出了您的{role}邀请"],
    ["{name} accepted your invitation", "{name} 接受了您的邀请"],
    ["{name} declined your invitation", "{name} 拒绝了您的邀请"],
    ["{name} withdrew from your invitation", "{name} 退出了您的邀请"],
    ["{name} accepted your invitation to be your {role} on {date}.", "{name} 已于{date}接受您的邀请，担任您的{role}。"],
    ["{name} declined your invitation to be your {role} on {date}.", "{name} 已于{date}拒绝担任您的{role}的邀请。"],
    ["{name} withdrew from your invitation to be your {role} on {date}.", "{name} 已于{date}退出担任您的{role}的邀请。"],
    ["They verified their identity with Didit before accepting, so they are now your verified {role}.", "对方在接受之前已通过 Didit 验证身份，因此现在是您已验证的{role}。"],
    ["Their answer is saved on the contact, and they are now linked to your account.", "对方的答复已保存在该联系人的信息中，对方现已与您的账户关联。"],
    ["They now have {n} days to verify their identity with a photo ID and selfie. We'll tell you when they've finished, or if the invitation is cancelled because they didn't.",
      "对方现在有 {n} 天时间，使用带照片的证件和自拍照验证身份。对方完成后，或因未完成而导致邀请取消时，我们都会通知您。"],
    ["You can name someone else, or send the invitation again if they change their mind.", "您可以指定其他人；如果对方改变主意，也可以重新发送邀请。"],
    ["Open Legacy Contacts", "打开传承联系人"],
    ["Open Guardian Contacts", "打开守护联系人"],
    ["Every answer is kept in your contact's history.", "每次答复都会保存在该联系人的历史记录中。"],

    ["{name} is verified as your {role}", "{name} 已通过验证，成为您的{role}"],
    ["{name} is verified", "{name} 已通过验证"],
    ["{name} passed the identity check and is now your verified {role}.", "{name} 已通过身份验证，现在是您已验证的{role}。"],

    ["Your invitation to {name} was cancelled", "您给 {name} 的邀请已取消"],
    ["Invitation cancelled", "邀请已取消"],
    ["{name} didn't verify their identity and accept your invitation to be your {role} within {n} days, so the invitation was cancelled.",
      "{name} 未在 {n} 天内验证身份并接受担任您的{role}的邀请，因此邀请已取消。"],
    ["You can send the invitation again from your contacts, or name someone else.", "您可以在联系人页面重新发送邀请，或指定其他人。"],

    ["Reminder: verify your identity", "提醒：请验证您的身份"],
    ["Please finish your identity check", "请完成您的身份验证"],
    ["You accepted {name}'s invitation to be their {role}. To finish, verify your identity with a photo ID and a selfie, or only the selfie if we verified you before. It takes about two minutes.",
      "您已接受 {name} 的邀请，担任其{role}。最后一步是使用带照片的证件和自拍照验证您的身份（如果我们之前已验证过您，则只需自拍），大约需要两分钟。"],
    ["{name} named you as their {role}. To accept, sign in, verify your identity with a photo ID and a selfie (about two minutes), or only the selfie if we verified you before, then confirm. This link replaces the one in the first email.",
      "{name} 指定您担任其{role}。如要接受，请登录，使用带照片的证件和自拍照验证您的身份（大约两分钟；如果我们之前已验证过您，则只需自拍），然后确认。此链接取代第一封邮件中的链接。"],
    ["This is the last day. If it isn't done by tomorrow, the invitation is cancelled.", "今天是最后一天。如果到明天仍未完成，邀请会被取消。"],
    ["You have {n} days left. After that the invitation is cancelled.", "您还有 {n} 天时间。逾期后邀请会被取消。"],
    ["Verify my identity", "验证我的身份"],

    // ID reviewed by our team
    ["Your ID was verified", "您的证件已通过验证"],
    ["Your identity check as a contact for {name} on Final Pass Down was approved.", "您作为 {name} 的联系人在 Final Pass Down 上的身份验证已获批准。"],
    ["Nothing else is needed from you right now.", "目前您无需再做任何事情。"],
    ["Your ID could not be verified", "您的证件未能通过验证"],
    ["We couldn't verify the ID you submitted as a contact for {name} on Final Pass Down.", "我们无法验证您作为 {name} 的联系人在 Final Pass Down 上提交的证件。"],
    ["Reply to this email or write to {email} to try again.", "如需重试，请回复此邮件或写信至 {email}。"],
    ["Identity check approved", "身份验证已获批准"],
    ["Identity check not approved", "身份验证未获批准"],
    ["We reviewed your identity check for Emergency Recovery and approved it.", "我们已审核您用于紧急恢复的身份验证，并予以批准。"],
    ["We reviewed your identity check for your contact invitation and approved it.", "我们已审核您用于联系人邀请的身份验证，并予以批准。"],
    ["We reviewed your identity check for your monthly security check and approved it.", "我们已审核您用于每月安全检查的身份验证，并予以批准。"],
    ["We reviewed your identity check on your account and approved it.", "我们已审核您账户的身份验证，并予以批准。"],
    ["We reviewed your identity check for Emergency Recovery and couldn't approve it.", "我们已审核您用于紧急恢复的身份验证，但无法批准。"],
    ["We reviewed your identity check for your contact invitation and couldn't approve it.", "我们已审核您用于联系人邀请的身份验证，但无法批准。"],
    ["We reviewed your identity check for your monthly security check and couldn't approve it.", "我们已审核您用于每月安全检查的身份验证，但无法批准。"],
    ["We reviewed your identity check on your account and couldn't approve it.", "我们已审核您账户的身份验证，但无法批准。"],
    ["Your Emergency Recovery window opens from now; Disaster Protection shows how long it lasts.", "您的紧急恢复时限从现在开始；您可以在“灾难保护”中查看剩余时间。"],
    ["One step left: if you haven't accepted the invitation yet, open the link in your latest invitation email again and press \"Yes, I accept\".",
      "还差一步：如果您尚未接受邀请，请再次打开最新一封邀请邮件中的链接，然后点击“是，我接受”。"],
    ["You don't need to do anything else.", "您无需再做任何事情。"],
    ["This type of document isn't accepted. Please use a passport, driving licence or national ID card.", "不接受此类证件。请使用护照、驾驶执照或国民身份证。"],
    ["You can try again with a valid passport, driving licence or national ID card, or reply to this email if you think this is a mistake.",
      "您可以使用有效的护照、驾驶执照或国民身份证重试；如果您认为这是误会，请回复此邮件。"],

    // Legacy claims
    ["Your secure claim link", "您的安全申领链接"],
    ["Legacy access claim", "传承访问申领"],
    ["More documents needed for claim {ref}", "申领 {ref} 需要补充文件"],
    ["More documents needed", "需要补充文件"],
    ["We are sorry for your loss. You were named as a legacy contact on {name}'s Final Pass Down account. Use the secure link below to submit the documents needed to claim access.",
      "对您失去亲人，我们深表哀悼。您是 {name} 的 Final Pass Down 账户指定的传承联系人。请使用下方的安全链接提交申领访问权限所需的文件。"],
    ["Our team needs additional documents to continue reviewing your claim ({ref}) on {name}'s Final Pass Down account.",
      "我们的团队需要更多文件，才能继续审核您对 {name} 的 Final Pass Down 账户的申领（{ref}）。"],
    ["Open the claim portal", "打开申领门户"],
    ["Add documents", "添加文件"],
    ["This link is unique to you and expires on {date}. Do not share it.", "此链接为您专属，将于{date}过期。请勿与他人分享。"],
    ["Claim reference: {ref}", "申领编号：{ref}"],
    ["Your legacy claim was approved", "您的传承申领已获批准"],
    ["We reviewed your claim for {name}'s Final Pass Down vault and approved it.", "我们已审核您对 {name} 的 Final Pass Down 保险库的申领，并予以批准。"],
    ["Access opens once the Legacy Continuation Fee is settled and activated. We'll email you again with your sign-in details then.",
      "传承延续费付清并激活后，访问权限即会开放。届时我们会再次给您发送电子邮件，提供登录信息。"],
    ["Questions? Reply to this email to reach our claims team.", "有疑问？请回复此邮件，联系我们的申领团队。"],
    ["Your legacy claim was not approved", "您的传承申领未获批准"],
    ["We reviewed your claim for {name}'s Final Pass Down vault and could not approve it.", "我们已审核您对 {name} 的 Final Pass Down 保险库的申领，但无法批准。"],
    ["If you think this is a mistake, reply to this email and our claims team will look at it again.", "如果您认为这是误会，请回复此邮件，我们的申领团队会重新审核。"],
    ["A legacy claim was started on your account", "有人对您的账户发起了传承申领"],
    ["{name}, one of your Legacy Contacts, has told Final Pass Down of your passing and started a claim for access to your vault.",
      "您的传承联系人之一 {name} 已告知 Final Pass Down 您已离世，并发起了访问您保险库的申领。"],
    ["Nothing is shared until our team has reviewed official documents.", "在我们的团队审核官方文件之前，不会共享任何内容。"],
    ["If you are reading this, please reply to this email or write to {email} straight away so we can stop the claim.",
      "如果您正在阅读此邮件，请立即回复此邮件或写信至 {email}，以便我们停止该申领。"],

    ["Your Legacy Vault access is open", "您的传承保险库访问权限已开放"],
    ["Your Legacy Contact access to {name}'s Final Pass Down vault is now open. You can view what they left for you until {date}.",
      "您作为传承联系人访问 {name} 的 Final Pass Down 保险库的权限现已开放。您可以在{date}之前查看其留给您的内容。"],
    ["Open the link below, then sign in to Final Pass Down or create a sign-in. That connects your access to your sign-in, and from then on it is under \"Shared with me\".",
      "请打开下方链接，然后登录 Final Pass Down 或创建登录账户。这样您的访问权限就会与您的登录账户关联，此后可在“与我共享”中找到。"],
    ["Sign in to Final Pass Down with your usual sign-in and open \"Shared with me\".", "请使用您平时的登录账户登录 Final Pass Down，然后打开“与我共享”。"],
    ["Open the Legacy Vault", "打开传承保险库"],
    ["Saved passwords stay encrypted with the owner's own passphrase and can't be shown yet. Everything else is view-only.",
      "已保存的密码仍使用账户持有人自己的口令加密，目前无法显示。其他所有内容仅可查看。"],

    // Messages to loved ones
    ["{name}, a message from {x}", "{name}，您收到一条来自 {x} 的留言"],
    ["a message from {x}", "您收到一条来自 {x} 的留言"],
    ["A message for you", "给您的留言"],
    ["{name} recorded {kind} for you before they passed, and asked Final Pass Down to deliver it to you now.",
      "{name} 在离世之前为您留下了{kind}，并委托 Final Pass Down 在此时转交给您。"],
    ["{name} left {kind} for you with Final Pass Down, to be delivered today.", "{name} 通过 Final Pass Down 为您留下了{kind}，并指定在今天送达。"],
    ["Open the message", "打开留言"],
    ["This private link works for {n} days. Please don't forward this email: anyone with the link can open the message.",
      "此私密链接在 {n} 天内有效。请勿转发此邮件：任何拥有此链接的人都可以打开留言。"],

    // Receipts for an accountant
    ["{period} receipts from {name}", "{name} 的{period}收据"],
    ["{period} receipts", "{period}收据"],
    ["{name} shared their {period} receipts with you through Final Pass Down: 1 receipt, {x} in total.", "{name} 通过 Final Pass Down 与您共享了{period}的收据：1 张收据，总计 {x}。"],
    ["{name} shared their {period} receipts with you through Final Pass Down: {n} receipts, {x} in total.", "{name} 通过 Final Pass Down 与您共享了{period}的收据：{n} 张收据，总计 {x}。"],
    ["A spreadsheet (CSV) of every receipt is attached.", "附件是包含所有收据的电子表格（CSV）。"],
    ["The receipt images below can be opened for {n} days.", "下方的收据图片在 {n} 天内可以打开。"],
    ["{a} · {b} · ${c}", "{a} · {b} · ${c}"],
    ["Questions about these receipts? Reply to this email to reach {email}.", "对这些收据有疑问？请回复此邮件联系 {email}。"],

    // Billing
    ["Payment failed for {product}", "付款失败：{product}"],
    ["Your payment didn't go through", "您的付款未成功"],
    ["We couldn't take the {x} payment for {product}. Your account stays open while we retry the card over the next few days.",
      "我们无法收取{product}的 {x} 款项。未来几天我们会重新尝试扣款，在此期间您的账户仍可正常使用。"],
    ["Please update your card so nothing is interrupted.", "请更新您的银行卡，以免服务中断。"],
    ["Update payment method", "更新付款方式"],
    ["Storage overage payment failed", "存储超额付款失败"],
    ["We couldn't take the {x} storage overage payment. Until it's paid, new uploads are limited to your plan's included storage. Everything already stored is safe.",
      "我们无法收取 {x} 的存储超额费用。付清之前，新上传的内容仅限于您套餐包含的存储空间。已存储的所有内容都是安全的。"],
    ["Pay or update card", "付款或更新银行卡"],
    ["{product} renews on {date}", "{product}将于{date}续订"],
    ["Upcoming renewal", "即将续订"],
    ["{product} renews on {date}, and your card will be charged {x}.", "{product}将于{date}续订，届时将从您的银行卡扣款 {x}。"],
    ["If you'd like to cancel, you can do it any time before then in Usage &amp; Billing → Manage billing. Cancelling stops the renewal; your plan stays active until the end of the current year.",
      "如需取消，您可以在此之前随时前往“用量与账单 → 管理账单”操作。取消后将不再续订；您的套餐在当前年度结束之前仍然有效。"],
    ["Manage billing", "管理账单"],
    ["Final notice: your Final Pass Down vault will be deleted tomorrow", "最后通知：您的 Final Pass Down 保险库将于明天删除"],
    ["Final notice: your vault will be deleted tomorrow", "最后通知：您的保险库将于明天删除"],
    ["Your Final Pass Down vault will be deleted on {date}", "您的 Final Pass Down 保险库将于{date}删除"],
    ["Your vault is scheduled for deletion", "您的保险库已安排删除"],
    ["Your Final Pass Down plan has ended, and your vault has been locked since {date}. As our Privacy Policy explains, a vault that isn't renewed is permanently deleted after a grace period.",
      "您的 Final Pass Down 套餐已结束，保险库自{date}起已锁定。正如我们的隐私政策所述，未续订的保险库会在宽限期后被永久删除。"],
    ["Your vault and everything in it will be permanently deleted on {date} (tomorrow). This can't be undone.", "您的保险库及其中的所有内容将于{date}（明天）永久删除。此操作无法撤销。"],
    ["Your vault and everything in it will be permanently deleted on {date} (in {n} days). This can't be undone.", "您的保险库及其中的所有内容将于{date}（{n} 天后）永久删除。此操作无法撤销。"],
    ["Everything is still there. To keep it, choose a plan before then.", "所有内容仍然都在。如需保留，请在此之前选择套餐。"],
    ["Keep my vault", "保留我的保险库"],

    // White Glove
    ["Your White Glove session is booked", "您的 White Glove 会谈已预约"],
    ["{x}, your Final Pass Down specialist, has booked {how} with you for {date} ({n} minutes).", "您的 Final Pass Down 专员 {x} 已与您预约{how}，时间为{date}，时长 {n} 分钟。"],
    ["Join the session", "加入会谈"],
    ["Your specialist will call the phone number on your account.", "您的专员会拨打您账户中的电话号码。"],
    ["The calendar invite is attached.", "附件是日历邀请。"],
    ["Sessions are billed per 30 minutes to the card saved during White Glove setup. Reply to this email to reach your specialist.",
      "会谈按每 30 分钟计费，从您在 White Glove 设置时保存的银行卡扣款。如需联系您的专员，请回复此邮件。"],
    ["Your White Glove session was moved", "您的 White Glove 会谈已改期"],
    ["{x}, your Final Pass Down specialist, has moved {mode} with you to {date} ({n} minutes).", "您的 Final Pass Down 专员 {x} 已将与您的{mode}改期至{date}，时长 {n} 分钟。"],
    ["The updated calendar invite is attached.", "附件是更新后的日历邀请。"],
    ["Your White Glove session was cancelled", "您的 White Glove 会谈已取消"],
    ["{x} cancelled {mode} that was planned for {date}.", "{x} 已取消原定于{date}的{mode}。"],
    ["Reply to this email to pick a new time.", "如需另选时间，请回复此邮件。"],
    ["Sent by {x}, your Final Pass Down White Glove specialist. Reply to this email to reach them.", "由您的 Final Pass Down White Glove 专员 {x} 发送。如需联系对方，请回复此邮件。"],
    ["Please review your White Glove authorization", "请查看您的 White Glove 授权书"],
    ["Before {x} can upload documents or update records in your Final Pass Down vault, we need your written permission.",
      "在 {x} 为您的 Final Pass Down 保险库上传文档或更新记录之前，我们需要您的书面许可。"],
    ["It covers: {scope}. You can withdraw it at any time by contacting us.", "授权范围包括：{scope}。您可以随时联系我们撤回授权。"],
    ["Review and sign", "查看并签署"],
    ["This link works for {n} days.", "此链接在 {n} 天内有效。"],

    // Emergency Recovery
    ["Verify your identity to open Emergency Recovery", "请验证您的身份以开启紧急恢复"],
    ["A Final Pass Down administrator approved temporary emergency access to your vault.", "Final Pass Down 管理员已批准临时紧急访问您的保险库。"],
    ["Before it opens, please confirm it's you with a quick identity check: a photo ID and a short selfie, or just a selfie if you've verified before. The access window starts once the check passes.",
      "在开启之前，请通过快速身份验证确认是您本人：使用带照片的证件和简短的自拍；如果您之前已验证过，只需自拍。验证通过后，访问时限即开始计算。"],
    ["Emergency vault access opened", "保险库紧急访问已开启"],
    ["A Final Pass Down administrator opened a temporary emergency access window on your vault. It is open until an administrator closes it.",
      "Final Pass Down 管理员已为您的保险库开启临时紧急访问，在管理员关闭之前一直有效。"],
    ["A Final Pass Down administrator opened a temporary emergency access window on your vault. It is open until {date}.",
      "Final Pass Down 管理员已为您的保险库开启临时紧急访问，有效期至{date}。"],
    ["During this window you can download a full copy of your vault from Disaster Protection, even without the add-on.",
      "在此期间，您可以从“灾难保护”下载保险库的完整副本，即使没有购买附加服务也可以。"],
    ["Open my vault", "打开我的保险库"],
    ["Emergency vault access closed", "保险库紧急访问已关闭"],
    ["The temporary emergency access window on your vault has been closed by a Final Pass Down administrator.", "Final Pass Down 管理员已关闭您保险库的临时紧急访问。"],
    ["Emergency Recovery is open", "紧急恢复已开启"],
    ["Your identity check passed, so your Emergency Recovery window is now open until {date}.", "您已通过身份验证，紧急恢复现已开启，有效期至{date}。"],
    ["During this window you can download a full copy of your vault from Disaster Protection.", "在此期间，您可以从“灾难保护”下载保险库的完整副本。"],
    ["Open Disaster Protection", "打开灾难保护"],

    // Reminders and storage
    ["A reminder from your vault", "来自您保险库的提醒"],
    ["{n} reminders from your vault", "来自您保险库的 {n} 条提醒"],
    ["Here's what's coming up:", "以下是即将到来的事项："],
    ["Open your calendar", "打开您的日历"],
    ["You get these because Email notifications are on. Turn them off in Account Settings → Notifications.",
      "您收到这些邮件是因为已开启电子邮件通知。您可以在“账户设置 → 通知”中关闭。"],
    ["Your vault storage is {n}% full", "您的保险库存储空间已使用 {n}%"],
    ["You're using {a} GB of the {b} GB your plan includes.", "您的套餐包含 {b} GB，目前已使用 {a} GB。"],
    ["You can free space by removing files you no longer need, or move to a plan with more storage.", "您可以移除不再需要的文件以释放空间，或改用存储空间更大的套餐。"],
    ["See your storage", "查看您的存储空间"],
    ["You get these because Storage Alerts are on. Turn them off in Account Settings → Notifications.",
      "您收到这些邮件是因为已开启存储提醒。您可以在“账户设置 → 通知”中关闭。"],
    ["You can turn these emails off in Account Settings → Notifications → Marketing &amp; Product Updates.",
      "您可以在“账户设置 → 通知 → 营销与产品动态”中关闭这些邮件。"],

    // Partners
    ["Your Final Pass Down partner dashboard is ready", "您的 Final Pass Down 合作伙伴仪表板已就绪"],
    ["Your partner dashboard is ready", "您的合作伙伴仪表板已就绪"],
    ["{x} is now a Final Pass Down partner. You start on Tier {a}: {b}% of what every member you refer pays for their plan, for as long as they stay subscribed. Your tier rises automatically at 51 and 101 active accounts.",
      "{x} 现已成为 Final Pass Down 合作伙伴。您从第 {a} 级开始：您推荐的每位会员在订阅期间支付的套餐费用，您都可获得 {b}%。有效账户达到 51 个和 101 个时，您的等级会自动提升。"],
    ["Your partner dashboard has your referral link, the accounts you've referred, your earnings, your payouts and your company profile.",
      "您的合作伙伴仪表板中有您的推荐链接、您推荐的账户、您的收益、付款和公司资料。"],
    ["Your login", "您的登录信息"],
    ["Email: <1>{x}</1>", "电子邮箱：<1>{x}</1>"],
    ["Temporary password: <1>{x}</1>", "临时密码：<1>{x}</1>"],
    ["You'll choose your own password the first time you sign in. Keep this email private.", "首次登录时，您将设置自己的密码。请妥善保管此邮件，勿与他人分享。"],
    ["Sign in with <1>{x}</1> and the password you already use for Final Pass Down.", "请使用 <1>{x}</1> 和您现有的 Final Pass Down 密码登录。"],
    ["Open my partner dashboard", "打开我的合作伙伴仪表板"],
    ["You don't need a member account: this sign-in opens your partner dashboard only.", "您无需会员账户：此登录账户仅用于打开您的合作伙伴仪表板。"],
    ["Your Partner Program invitation", "您的合作伙伴计划邀请"],
    ["You're invited to join the Final Pass Down Partner Program on behalf of {x}.", "诚邀您代表 {x} 加入 Final Pass Down 合作伙伴计划。"],
    ["Open the link below to see how the program works, confirm your organization's details and pay the one-time setup fee. As soon as it's paid we'll email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account.",
      "请打开下方链接，了解计划的运作方式，确认贵机构的信息，并支付一次性设置费。付款后，我们会立即将合作伙伴仪表板的登录信息发送至此邮箱：一个链接和一个临时密码。您无需注册账户。"],
    ["Your one-time setup fee has been waived. Open the link below and confirm your organization's details. We'll then email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account.",
      "您的一次性设置费已免除。请打开下方链接，确认贵机构的信息。随后我们会将合作伙伴仪表板的登录信息发送至此邮箱：一个链接和一个临时密码。您无需注册账户。"],
    ["Open my invitation", "打开我的邀请"],
    ["Your {x} White Label setup", "您的 {x} 白标设置"],
    ["You've been invited to set up a {x} White Label partnership with Final Pass Down.", "诚邀您与 Final Pass Down 建立 {x} 白标合作。"],
    ["Open the link below to choose your branding and complete setup.", "请打开下方链接，选择您的品牌样式并完成设置。"],
    ["Start setup", "开始设置"],
  ],
};
