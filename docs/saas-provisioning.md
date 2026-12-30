# คู่มือเปิดคลินิกใหม่ (SaaS Provisioning) และแนวทาง Multi-Tenant

เอกสารนี้สรุปขั้นตอนติดตั้ง **Zervy Vet** สำหรับคลินิกใหม่แบบแยกฐานข้อมูลต่อคลินิก (**Single-Tenant per Clinic**) ซึ่งเป็นรูปแบบที่ปลอดภัยที่สุดกับระบบจริงในปัจจุบัน และวางโครงสำหรับรองรับ Multi-Tenant ในอนาคตโดยไม่เสี่ยงกระทบข้อมูลคลินิกที่เปิดใช้งานอยู่

---

## 1. รูปแบบปัจจุบัน: แยก 1 คลินิก ต่อ 1 โปรเจกต์ Supabase (แนะนำตอนนี้)

**ข้อดี**
- ข้อมูลคนไข้ ใบกำกับภาษี และคลังยาแยกขาดระดับ Database ไม่มีโอกาสข้อมูลรั่วข้ามคลินิก
- Backup / Restore / ส่งมอบข้อมูลให้คลินิกแต่ละแห่งทำได้อิสระ
- รองรับหลายสาขาภายใต้คลินิกเดียวกันผ่านตาราง `branches` อยู่แล้ว

**ขั้นตอนเปิดคลินิกใหม่ (ใช้เวลาประมาณ 15 นาที)**
1. **สร้างโปรเจกต์ Supabase ใหม่** (Region: `ap-southeast-1` สิงคโปร์ เพื่อ latency ต่ำจากประเทศไทย)
2. **สร้างไฟล์ SQL ชุดเต็ม** ด้วยคำสั่ง:
   ```bash
   node scripts/build-full-schema.mjs
   ```
   จะได้ไฟล์ `supabase/combined_full_setup.sql` ซึ่งรวมสคริปต์ตามลำดับต่อไปนี้โดยอัตโนมัติ:
   1. `supabase/schema.sql`
   2. `supabase/migration_phase1_enterprise_security.sql`
   3. `supabase/migration_phase2_clinic_experience.sql`
   4. `supabase/migration_phase3_growth_and_compliance.sql`
   5. `supabase/migration_phase4_final_upgrades.sql`
   6. `supabase/migration_phase5_sync_and_hardening.sql`
   7. `supabase/migration_phase6_clinical_safety_and_import.sql`
   8. `supabase/migration_phase7_storage_and_indexes.sql`
   9. `supabase/migration_phase8_security_lockdown.sql`
   10. `supabase/migration_phase9_pdpa_dsr.sql`
3. **รัน SQL ใน Supabase SQL Editor** ของโปรเจกต์ใหม่ (ไม่ควรรัน `demo_full_seed.sql` กับฐานข้อมูลลูกค้าจริง ให้ใช้เฉพาะเครื่องทดสอบเท่านั้น)
4. **ตั้งค่า Cloudflare Worker / Environment Variables** ตามตารางด้านล่าง
5. **Deploy โปรเจกต์** (`npm run build:vinext` และ `npm run deploy:vinext`)
6. **สร้างบัญชี Admin คนแรก** และกรอกข้อมูลคลินิก (ชื่อคลินิก เลขผู้เสียภาษี โลโก้ เลขบัญชี PromptPay และสาขา) ในหน้า `/settings`
7. **ตรวจสอบหน้าใช้งานหลัก**
   - `/login` เข้าใช้งานได้
   - `/book` จองคิวออนไลน์แล้วขึ้นเรียลไทม์ที่หน้าเคาน์เตอร์
   - `/queue-tv` เรียกคิวและอ่านออกเสียงได้
   - `/accounting` กรอก Tax ID 13 หลักของลูกค้าแล้วเปิดจากอีกเครื่องต้องเห็นค่าตรงกัน
   - `/billing` พักบิลขายหน้าร้าน (F11) แล้วเปิดจากเคาน์เตอร์อื่นต้องเห็นบิลพักตรงกัน

---

## 2. Environment Variables (อ้างอิงจากโค้ดจริงใน `src/`)

| ตัวแปร | จำเป็น | หน้าที่ |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | จำเป็น | URL โปรเจกต์ Supabase ของคลินิก |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | จำเป็น | Publishable / Anon Key สำหรับ client |
| `SUPABASE_SERVICE_ROLE_KEY` | จำเป็น (server) | ใช้เฉพาะ API Route ฝั่งเซิร์ฟเวอร์ (ห้ามเปิดเผยฝั่ง browser) |
| `NEXT_PUBLIC_APP_URL` | แนะนำ | โดเมนจริงของคลินิก เช่น `https://clinic.example.com` |
| `CRON_SECRET` | แนะนำ | ยืนยันตัวตนสำหรับ Cron ส่งแจ้งเตือนอัตโนมัติ |
| `LAB_WEBHOOK_SECRET` | เมื่อต่อเครื่องแล็บ | ยืนยันตัวตนสำหรับ `POST /api/lab/ingest` (HL7/ASTM/JSON) |
| `LINE_CHANNEL_ACCESS_TOKEN` | เมื่อใช้ LINE OA | ส่งข้อความและ Flex Message ผ่าน LINE OA |
| `LINE_CHANNEL_SECRET` | เมื่อใช้ LINE OA | ตรวจสอบลายเซ็น Webhook ของ LINE |
| `QUEUE_TV_TTS_SECRET` | เมื่อใช้ TTS เสียเงิน | กุญแจสำหรับจอ TV ที่ไม่ได้ล็อกอิน (`?tts_key=...`) ให้เรียก `POST /api/tts` ได้อย่างปลอดภัย |
| `ELEVENLABS_API_KEY` | ตัวเลือก | เปิดเสียงพูด ElevenLabs บน `/queue-tv` (ถ้าไม่ใส่ ระบบจะส่ง `204` และใช้เสียง Neural ของเบราว์เซอร์แทน) |
| `ELEVENLABS_VOICE_TH` | ตัวเลือก | Voice ID ภาษาไทยของ ElevenLabs |
| `ELEVENLABS_VOICE_EN` | ตัวเลือก | Voice ID ภาษาอังกฤษของ ElevenLabs |
| `OPENAI_API_KEY` | ตัวเลือก | ใช้สำหรับ `POST /api/ai/soap` และตัวสำรอง TTS |
| `GEMINI_API_KEY` | ตัวเลือก | ใช้สำหรับ `POST /api/ai/soap` (แนะนำเพราะค่าใช้จ่ายต่ำและเข้าใจภาษาไทยดี) |
| `ALLOW_DEMO_DB_RESET` | เฉพาะโปรเจกต์ Demo | ตั้ง `true` เฉพาะ Supabase Demo Project เพื่อเปิดใช้ `POST /api/cron/reset-demo` (**ห้ามเปิดบนฐานข้อมูลคลินิกจริง**) |
| `DEMO_RESET_SECRET` | เฉพาะโปรเจกต์ Demo | กุญแจยืนยันสำหรับ Cron รีเซ็ตฐานข้อมูล Demo ทุกวัน (เช่น 03:00 น.) |
| `TURNSTILE_SECRET_KEY` | ตัวเลือก | เปิดยืนยัน Cloudflare Turnstile บน `POST /api/public/book` กันบอทจองคิว |
| `ERROR_WEBHOOK_URL` | ตัวเลือก | Webhook แจ้งเตือนเมื่อเกิดข้อผิดพลาดบนหน้าจอคลินิกผ่าน `POST /api/monitoring/error` |

### การใช้งาน `/queue-tv` กับเสียง TTS ฝั่งเซิร์ฟเวอร์
- `POST /api/tts` มีระบบป้องกัน 3 ชั้น:
  1. หากไม่ตั้ง `ELEVENLABS_API_KEY` หรือ `OPENAI_API_KEY` จะตอบ `204 No Content` ทันทีโดยไม่เสียเครดิต
  2. บนฐานข้อมูลจริง ต้องแนบ Supabase JWT (`Authorization: Bearer <token>`) ของพนักงานที่ล็อกอินอยู่ **หรือ** header `x-tv-tts-key` ที่ตรงกับ `QUEUE_TV_TTS_SECRET`
  3. จำกัดอัตรา 25 คำขอ/นาที ต่อผู้ใช้หรือ IP (`429 Too Many Requests`)
- สำหรับจอ TV ที่เปิดค้างโดยไม่ล็อกอินพนักงาน ให้เปิด URL รูปแบบ `/queue-tv?tts_key=<ค่าเดียวกับ QUEUE_TV_TTS_SECRET>` (และสามารถระบุ `&branch=<branch_id>` ได้)

---

## 3. แนวทางอัปเกรดคลินิกเดิมให้เป็น Phase 5

คลินิกที่เปิดใช้งานอยู่ก่อนหน้า ไม่จำเป็นต้องล้างฐานข้อมูลใหม่:
1. เปิด **Supabase SQL Editor** ของโปรเจกต์นั้น
2. รันไฟล์ `supabase/migration_phase5_sync_and_hardening.sql` (ออกแบบแบบ idempotent รันซ้ำได้ปลอดภัย)
3. ตรวจสอบ 3 สิ่งที่เพิ่มเข้ามา:
   - คอลัมน์ `public.owners.tax_id` (เก็บ Tax ID 13 หลักของลูกค้า)
   - คอลัมน์ `public.clinic_settings.hidden_modules` (ซิงก์เมนู Sidebar ข้ามเครื่อง)
   - ตาราง `public.pos_parked_bills` พร้อม RLS และเปิด Realtime (ซิงก์บิลพัก POS ข้ามเคาน์เตอร์)

หมายเหตุ: โค้ดฝั่งหน้าเว็บมี fallback รองรับฐานข้อมูลก่อน Phase 5 ชั่วคราว (ไม่พังหน้าขาว) แต่ควรรัน migration เพื่อให้ข้อมูลซิงก์ข้ามทุกเครื่องได้สมบูรณ์

### อัปเกรด Phase 6 (ข.ย. 9/10/11/13 + โหมดคลินิกกะทัดรัด)
1. รันไฟล์ `supabase/migration_phase6_clinical_safety_and_import.sql` (idempotent)
2. เพิ่มคอลัมน์ `products.drug_control_class`, `products.fda_reg_no` และ `clinic_settings.clinic_mode`
3. ตรวจสอบความสอดคล้องของตาราง Demo กับ SQL ได้ด้วย:
   ```bash
   node scripts/check-demo-schema.mjs
   ```

### ลดภาระดูแล Demo Database ระยะยาว (แนะนำใช้ Supabase Demo จริง 1 ตัว)
- สร้างโปรเจกต์ Supabase แยกเฉพาะสำหรับสาธิตลูกค้า ตั้งค่า `ALLOW_DEMO_DB_RESET=true` และ `DEMO_RESET_SECRET=<random>` แล้วตั้ง Cron ยิง `POST /api/cron/reset-demo` (พร้อม header `Authorization: Bearer <DEMO_RESET_SECRET>`) ทุกตี 3 จากนั้นรัน `supabase/demo_full_seed.sql` เติมชุดข้อมูลมาตรฐาน เพื่อลดภาระดูแลไฟล์จำลองฝั่งหน้าเว็บระยะยาว

---

## 4. แผนระยะถัดไปสำหรับ Multi-Tenant ในฐานข้อมูลเดียว

เมื่อมีคลินิกมากกว่า ~20-30 แห่งและต้องการลดต้นทุนค่า Supabase โปรเจกต์ต่อคลินิก สามารถวางแผนย้ายไป Multi-Tenant ในโปรเจกต์ใหม่ดังนี้:
1. เพิ่มตาราง `tenants (id uuid, slug text unique, name text, plan text, is_active boolean)`
2. เพิ่มคอลัมน์ `tenant_id uuid not null references public.tenants(id)` ในทุกตารางหลัก (`branches`, `clinic_settings`, `staff_profiles`, `owners`, `pets`, `products`, `visits`, `invoices`, `pos_parked_bills`, ฯลฯ)
3. ผูก `app_metadata.tenant_id` บน Supabase Auth JWT และแก้ RLS ทุก policy ให้ตรวจ `tenant_id = (auth.jwt() -> 'app_metadata' ->> 'tenant_id')::uuid`
4. เพิ่มดัชนีผสม `(tenant_id, ...)` และทดสอบแยก tenant ด้วย integration test แบบ cross-tenant read/write denial ก่อนย้ายคลินิกใดๆ
5. ปรับ API Route ที่ใช้ `SUPABASE_SERVICE_ROLE_KEY` และ `nextDocNo` ให้แยกเลขเอกสารตาม `tenant_id`

**ข้อควรระวัง:** ห้ามแก้ตาราง `tenant_id` แบบเร่งด่วนทับฐานข้อมูลจริงของคลินิกที่เปิดใช้งานอยู่โดยไม่มี staging test และ backup เต็มรูปแบบ
