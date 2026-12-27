# AGENTS.md

## Kết nối GitHub & Tự động cập nhật Firebase

- **GitHub Repository:** `https://github.com/thanh-abaii/apogee-slingshot` (remote `origin`, nhánh chính `main`) — đã được kết nối sẵn với workspace.
- **Tích hợp GitHub ↔ Firebase:** GitHub và Firebase đã được nối với nhau để **tự động cập nhật (auto-deploy)** lên Firebase khi có thay đổi mới được push lên GitHub.

## Thông tin Firebase & Cấu trúc dự án

- **Firebase Project ID:** `gen-lang-client-01461576-236c9` (`.firebaserc`, `firebase-applet-config.json`)
- **URL triển khai:** `https://gen-lang-client-01461576-236c9.web.app`
- **Firebase Hosting:** phục vụ thư mục build tĩnh `dist/` (`firebase.json`). Thư mục `dist/` hiện được theo dõi (commit) trong Git.
- **Cloud Firestore:** database `(default)`, cấu hình rules tại `firestore.rules` và schema tại `firebase-blueprint.json`.

## Quy trình cập nhật cho Agent

1. Khi chỉnh sửa mã nguồn (`src/`, `index.html`, v.v.), chạy:
   - `npm run verify:levels` (nếu thay đổi logic game hoặc level)
   - `npm run build` để cập nhật lại thư mục `dist/`
2. Nếu chỉnh sửa `firestore.rules`, chạy `npm run lint:rules` để kiểm tra trước khi phát hành.
3. Sau khi kiểm tra xong (và khi được người dùng yêu cầu triển khai/đẩy code), commit và push lên nhánh `main` của `https://github.com/thanh-abaii/apogee-slingshot` để kích hoạt cập nhật tự động sang Firebase.
