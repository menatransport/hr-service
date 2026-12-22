# Review checklist — hr-service

## สิทธิ์
- หน้าใหม่ใต้ `/desk` · `/recruitment/admin` · `/payroll` ต้องลงใน `lib/access/pages.ts`
- route ใหม่ใต้ `app/api` ต้องมีกฎใน `lib/access/api-map.ts` · คำสั่งเขียนต้องใช้ระดับ `:edit` ขึ้นไป
- ปุ่ม/ฟอร์มที่เขียนข้อมูลต้องอยู่ใน `EditOnly` หรือเช็ก `useCanEdit()`
- ข้อมูลอ่อนไหว (รายชื่อพนักงาน เบอร์ เอกสาร ค่าจ้าง) ใช้ `canAccessMenuStrict` — อ่านสิทธิ์ไม่ได้ = ปฏิเสธ

## ข้อมูลและ API
- หน้าที่อ่านฐานข้อมูลใช้ `loadPageData` ไม่ query ในหน้าโดยตรง
- แก้ `app/api` หรือ `lib` ที่ API ใช้ → ต้อง sync ไป `mena-backend-services` ด้วย (deploy backend ก่อน)
- เปลี่ยน collection แบบเพิ่มเท่านั้น และลงทะเบียนใน `lib/db/registry.mjs`

## ก่อน commit
- stage เฉพาะไฟล์ของงานนั้น — มีงานหลายชิ้นค้างใน working tree พร้อมกันได้
- `npm test` · `npx tsc --noEmit` · `npx eslint <ไฟล์ที่แก้>`
