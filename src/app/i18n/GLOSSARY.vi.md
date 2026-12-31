# Vietnamese glossary

Use these words in `lang/vi.json`, in the emails (`supabase/functions/server/lib/emailVi.ts`) and in the guides (`carlosGuide.vi.ts`, `joshGuide.vi.ts`). Tone: formal, always *quý vị* (the form Vietnamese readers in the US expect), no pronoun on buttons. Only the first word of a label is capitalized.

| English | Vietnamese |
|---|---|
| vault | kho bảo mật (kho, once it is clear) |
| Legacy Vault | Kho Di sản |
| Secret Vault | Kho Bí mật |
| Continuation Vault | Kho Duy trì |
| Legacy Contact | Người liên hệ thừa kế |
| Guardian Contact | Người liên hệ giám hộ |
| Digital File Cabinet / File Cabinet | Tủ hồ sơ số / Tủ hồ sơ |
| vault passphrase / password | cụm mật khẩu / mật khẩu |
| verification code / backup codes | mã xác minh / mã dự phòng |
| two-step verification / 2FA | xác minh hai bước / xác thực hai yếu tố |
| legacy claim / claimant | yêu cầu thừa kế / người yêu cầu |
| identity check, verify | xác minh danh tính, xác minh |
| photo ID | giấy tờ tùy thân có ảnh |
| Emergency Recovery | Khôi phục khẩn cấp |
| Disaster Protection | Bảo vệ trước thảm họa |
| Disaster Recovery Protection | Bảo vệ khôi phục sau thảm họa |
| Activate Legacy Access | Kích hoạt quyền truy cập thừa kế |
| Legacy Continuation Fee | Phí duy trì di sản |
| Usage & Billing | Mức sử dụng & Thanh toán |
| overage | phần vượt mức (phí vượt mức) |
| plan / White Label package | gói / gói nhãn trắng |
| complimentary (comped) plan / waived | gói tặng / được miễn |
| waiver (the document) | văn bản ủy quyền |
| view-only | chỉ xem |
| delete / remove | xóa / gỡ |
| suspend | tạm ngưng |
| partner / Partner Program | đối tác / Chương trình Đối tác |
| affiliate program / an affiliate | chương trình tiếp thị liên kết / cộng tác viên |
| commission / payout | hoa hồng / khoản chi trả |
| White Label | nhãn trắng |
| concierge / specialist | dịch vụ hỗ trợ riêng / chuyên viên |
| session (White Glove / sign-in) | buổi hỗ trợ / phiên đăng nhập |
| final wishes / obituary | di nguyện / cáo phó |
| will / living will / trust | di chúc / chúc thư y tế / quỹ tín thác |
| power of attorney / advance directive | giấy ủy quyền / chỉ thị y tế trước |
| passed away | qua đời |
| messages to loved ones / SMS | lời nhắn cho người thân / tin nhắn SMS |
| reminder | lời nhắc |
| audit log | nhật ký kiểm tra |
| dashboard | bảng điều khiển |

Not translated: Final Pass Down, White Glove, plan names, Didit, Stripe, Plaid, Vital Clone, Carlos, Josh, and words people must type (DELETE, ROTATE).

Signs: “ ” for quotes, no space before a sign, " — " with spaces. Money and numbers stay as in the US ($1,200.50).

Legal documents and consent wording stay in English until the client's lawyer approves a translation. `npm run build` stops when a sentence on the site or in an email has no Vietnamese.
