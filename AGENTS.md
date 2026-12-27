# AGENTS.md

## Kết nối GitHub & Tự động cập nhật Firebase

- **GitHub Repository:** `https://github.com/thanh-abaii/apogee-slingshot` (remote `origin`, nhánh chính `main`) — đã được kết nối sẵn với workspace.
- **Tích hợp GitHub ↔ Firebase:** Workflow `.github/workflows/firebase-hosting-merge.yml` chỉ **tự động cập nhật (auto-deploy) Firebase Hosting (`dist/`)** khi push lên nhánh `main` — **không** tự động deploy `firestore.rules`.

## Thông tin Firebase & Cấu trúc dự án

- **Firebase Project ID:** `gen-lang-client-01461576-236c9` (`.firebaserc`, `firebase-applet-config.json`)
- **URL triển khai:** `https://gen-lang-client-01461576-236c9.web.app`
- **Firebase Hosting:** phục vụ thư mục build tĩnh `dist/` (`firebase.json`). Thư mục `dist/` hiện được theo dõi (commit) trong Git.
- **Cloud Firestore:** database `(default)`, cấu hình rules tại `firestore.rules` và schema tại `firebase-blueprint.json`.

## Quy trình cập nhật cho Agent

1. Khi chỉnh sửa mã nguồn (`src/`, `index.html`, v.v.), chạy:
   - `npm run verify:levels` (nếu thay đổi logic game hoặc level)
   - `npm run build` để cập nhật lại thư mục `dist/`
2. Nếu chỉnh sửa `firestore.rules`:
   - Chạy `npm run lint:rules` và audit bảo mật rules trước khi phát hành.
   - Do GitHub Actions **không** deploy Firestore rules, **`firestore.rules` bắt buộc phải được deploy độc lập** lên database `(default)` của project `gen-lang-client-01461576-236c9` bằng `gcloud` (khi dùng token auth, truyền kèm `--billing-project="gen-lang-client-01461576-236c9"`):
     ```bash
     gcloud alpha firebase security-rules release "cloud.firestore/(default)" \
       --source=firestore.rules \
       --project="gen-lang-client-01461576-236c9" \
       --billing-project="gen-lang-client-01461576-236c9" \
       --quiet
     ```
   - Kiểm tra release đang hoạt động trước và sau khi phát hành bằng `gcloud alpha firebase security-rules get "cloud.firestore/(default)" --project="gen-lang-client-01461576-236c9" --format="json" --quiet` để tránh ghi đè rules ngoài ý muốn và xác nhận `rulesetName` mới.
3. Sau khi kiểm tra xong (và khi được người dùng yêu cầu triển khai/đẩy code), commit và push lên nhánh `main` của `https://github.com/thanh-abaii/apogee-slingshot` để kích hoạt auto-deploy Firebase Hosting (và nhớ deploy `firestore.rules` độc lập theo bước 2 nếu có thay đổi rules).
