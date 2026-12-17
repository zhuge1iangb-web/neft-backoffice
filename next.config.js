/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  // ใช้แค่โลโก้ local ไม่กี่ไฟล์ — ปิด Image Optimization API เพื่อตัดช่องโหว่
  // RCE/DoS ของ optimizer ใน Next 14 (แก้จริงต้องอัปเกรดเป็น Next 15.5+)
  images: { unoptimized: true },
}

module.exports = nextConfig
