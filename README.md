# Study Quest Arena

Website game trắc nghiệm multiplayer tối đa 10 người/phòng. Giao diện phong cách xanh băng theo hình mẫu. Có phòng bằng mã, phòng chờ, 10 câu/trận, đồng hồ, bảng xếp hạng và kỹ năng ngẫu nhiên.

## Cần làm trước khi chạy multiplayer

Dự án dùng Firebase Realtime Database để đồng bộ nhiều thiết bị. Firebase chưa được cấu hình sẵn vì cần project thuộc tài khoản của bạn.

1. Vào https://console.firebase.google.com và tạo project.
2. Thêm ứng dụng Web (biểu tượng `</>`), sao chép cấu hình.
3. Trong **Authentication > Sign-in method**, bật **Anonymous**.
4. Trong **Realtime Database**, tạo database.
5. Dán cấu hình vào `firebase-config.js`.
6. Để thử nghiệm ban đầu, có thể dùng Rules sau (chỉ dùng trong lúc phát triển, không dùng khi triển khai công khai):
   ```json
   {
     "rules": {
       ".read": true,
       ".write": true
     }
   }
   ```
   Trước khi chia sẻ rộng rãi cần siết rules và kiểm tra quyền ghi điểm ở phía máy chủ.
7. Mở thư mục bằng VS Code, cài extension **Live Server**, nhấn chuột phải `index.html` > **Open with Live Server**.

## Ngân hàng câu hỏi và đáp án

`questions.js` hiện có 110 mục: 86 câu trắc nghiệm và 24 nhận định Đúng/Sai. Mỗi câu đã được điền trường `correct` và `explanation`. Phần giải thích ngắn sẽ hiện sau khi người chơi trả lời.

**Lưu ý:** đáp án được biên soạn bằng cách đối chiếu nội dung câu hỏi với kiến thức lịch sử phổ thông, không phải đáp án chính thức do giáo viên cung cấp. Một số câu có cách diễn đạt chưa chặt chẽ hoặc có thể phụ thuộc tài liệu/đáp án của lớp; nên giáo viên kiểm tra lại trước khi dùng để tính điểm chính thức.

Câu Đúng/Sai được chuyển thành hai lựa chọn:
- `A`: Đúng
- `B`: Sai

## Kỹ năng hiện có

- Nhân đôi điểm: nhân đôi điểm câu đúng kế tiếp.
- Thêm thời gian: cộng 8 giây cho câu hiện tại.
- Gợi ý 50:50: ẩn hai phương án sai.
- Chuỗi tập trung: thưởng thêm 80 điểm nếu câu kế tiếp đúng.
- Khiên bảo toàn: bảo vệ điểm theo cơ chế kỹ năng trong câu.
- Vận may: thưởng ngẫu nhiên 30–100 điểm khi trả lời đúng.

## Cấu trúc

- `index.html`: giao diện.
- `style.css`: phong cách và hiệu ứng.
- `app.js`: logic phòng, trận đấu, điểm và kỹ năng.
- `questions.js`: ngân hàng câu hỏi.
- `firebase-config.js`: cấu hình Firebase.
